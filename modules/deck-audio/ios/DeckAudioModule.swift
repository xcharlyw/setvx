import AVFoundation
import ExpoModulesCore

/// Two local-file decks on one AVAudioEngine:
/// player → time-pitch (tempo) → 3-band EQ → channel mixer (gain) → main mixer.
/// Gains already include channel volume × crossfader (computed in TypeScript,
/// src/domain/mixer.ts). Nothing here touches the network.
public class DeckAudioModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SetVXDeckAudio")
    Events("onEnded")

    OnCreate {
      DeckEngine.shared.onEnded = { [weak self] deck in
        self?.sendEvent("onEnded", ["deck": deck])
      }
    }

    /// Opens a file in a deck and analyses it: { durationSec, sampleRate, peaks, envelope, title, artist }.
    AsyncFunction("load") { (deck: Int, uri: String, promise: Promise) in
      Task.detached {
        do {
          promise.resolve(try await DeckEngine.shared.load(deck: deck, uri: uri))
        } catch {
          promise.reject("E_DECK_LOAD", error.localizedDescription)
        }
      }
    }
    Function("unload") { (deck: Int) in DeckEngine.shared.unload(deck: deck) }
    Function("play") { (deck: Int) in DeckEngine.shared.play(deck: deck) }
    Function("pause") { (deck: Int) in DeckEngine.shared.pause(deck: deck) }
    Function("seek") { (deck: Int, sec: Double) in DeckEngine.shared.seek(deck: deck, sec: sec) }
    Function("setRate") { (deck: Int, rate: Double) in DeckEngine.shared.setRate(deck: deck, rate: rate) }
    Function("setGain") { (deck: Int, gain: Double) in DeckEngine.shared.setGain(deck: deck, gain: gain) }
    Function("setEq") { (deck: Int, low: Double, mid: Double, high: Double) in
      DeckEngine.shared.setEq(deck: deck, low: low, mid: mid, high: high)
    }
    /// { positionSec, playing }
    Function("getState") { (deck: Int) -> [String: Any] in DeckEngine.shared.state(deck: deck) }
  }
}

struct DeckError: LocalizedError {
  let message: String
  var errorDescription: String? { message }
}

private final class Deck {
  let player = AVAudioPlayerNode()
  let pitch = AVAudioUnitTimePitch()
  let eq = AVAudioUnitEQ(numberOfBands: 3)
  let out = AVAudioMixerNode()
  var file: AVAudioFile?
  var length: AVAudioFramePosition = 0
  var startFrame: AVAudioFramePosition = 0
  var playing = false
  /// Bumped on every stop/seek so a stale "finished" callback is ignored.
  var generation = 0
}

final class DeckEngine {
  static let shared = DeckEngine()

  var onEnded: ((Int) -> Void)?

  private let engine = AVAudioEngine()
  private let queue = DispatchQueue(label: "app.soulvx.setvx.deck-audio")
  private let decks: [Deck] = [Deck(), Deck()]
  private static let peakBins = 1024
  private static let envelopeHz = 100.0

  private init() {
    for d in decks {
      engine.attach(d.player)
      engine.attach(d.pitch)
      engine.attach(d.eq)
      engine.attach(d.out)
      let bands = d.eq.bands
      bands[0].filterType = .lowShelf
      bands[0].frequency = 120
      bands[1].filterType = .parametric
      bands[1].frequency = 1000
      bands[1].bandwidth = 1.5
      bands[2].filterType = .highShelf
      bands[2].frequency = 8000
      for b in bands {
        b.gain = 0
        b.bypass = false
      }
      engine.connect(d.out, to: engine.mainMixerNode, format: nil)
    }
  }

  private func deck(_ i: Int) -> Deck? { decks.indices.contains(i) ? decks[i] : nil }

  private func fileURL(_ uri: String) -> URL {
    if let u = URL(string: uri), u.scheme != nil { return u }
    return URL(fileURLWithPath: uri)
  }

  // MARK: Loading and analysis

  func load(deck index: Int, uri: String) async throws -> [String: Any] {
    guard deck(index) != nil else { throw DeckError(message: "Unknown deck") }
    let url = fileURL(uri)
    let file = try AVAudioFile(forReading: url)
    guard file.length > 0 else { throw DeckError(message: "The file is empty.") }
    let analysis = try Self.analyse(file)
    let meta = await Self.metadata(url)

    try queue.sync {
      let d = decks[index]
      stopLocked(d)
      let format = file.processingFormat
      engine.disconnectNodeOutput(d.player)
      engine.disconnectNodeOutput(d.pitch)
      engine.disconnectNodeOutput(d.eq)
      engine.connect(d.player, to: d.pitch, format: format)
      engine.connect(d.pitch, to: d.eq, format: format)
      engine.connect(d.eq, to: d.out, format: format)
      d.file = try AVAudioFile(forReading: url)
      d.length = file.length
      d.startFrame = 0
      try startEngineLocked()
    }
    return [
      "durationSec": Double(file.length) / file.processingFormat.sampleRate,
      "sampleRate": file.processingFormat.sampleRate,
      "peaks": analysis.peaks,
      "envelope": analysis.envelope,
      "title": meta.title ?? "",
      "artist": meta.artist ?? "",
    ]
  }

  private static func analyse(_ file: AVAudioFile) throws -> (peaks: [Float], envelope: [Float]) {
    let total = Int(file.length)
    let sr = file.processingFormat.sampleRate
    let window = max(1, Int(sr / envelopeHz))
    var peaks = [Float](repeating: 0, count: peakBins)
    var envelope = [Float](repeating: 0, count: total / window + 1)
    var sumSq = [Double](repeating: 0, count: total / window + 1)
    let chunk: AVAudioFrameCount = 65536
    guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: chunk) else {
      throw DeckError(message: "Not enough memory to read the file.")
    }
    let channels = Int(file.processingFormat.channelCount)
    var index = 0
    file.framePosition = 0
    while file.framePosition < file.length {
      try file.read(into: buffer, frameCount: chunk)
      let n = Int(buffer.frameLength)
      if n == 0 { break }
      guard let data = buffer.floatChannelData else { break }
      for i in 0..<n {
        var mono: Float = 0
        for c in 0..<channels { mono += data[c][i] }
        mono /= Float(channels)
        let a = abs(mono)
        let pb = min(peakBins - 1, index * peakBins / total)
        if a > peaks[pb] { peaks[pb] = a }
        sumSq[index / window] += Double(mono * mono)
        index += 1
      }
    }
    for i in 0..<envelope.count { envelope[i] = Float((sumSq[i] / Double(window)).squareRoot()) }
    file.framePosition = 0
    return (peaks, envelope)
  }

  private static func metadata(_ url: URL) async -> (title: String?, artist: String?) {
    let asset = AVURLAsset(url: url)
    guard let items = try? await asset.load(.commonMetadata) else { return (nil, nil) }
    func text(_ id: AVMetadataIdentifier) async -> String? {
      guard let item = AVMetadataItem.metadataItems(from: items, filteredByIdentifier: id).first else { return nil }
      return try? await item.load(.stringValue)
    }
    return (await text(.commonIdentifierTitle), await text(.commonIdentifierArtist))
  }

  // MARK: Transport

  private func startEngineLocked() throws {
    if engine.isRunning { return }
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playback, mode: .default, options: [])
    try session.setActive(true)
    engine.prepare()
    try engine.start()
  }

  private func positionLocked(_ d: Deck) -> AVAudioFramePosition {
    guard d.playing, let nt = d.player.lastRenderTime, let pt = d.player.playerTime(forNodeTime: nt) else { return d.startFrame }
    return min(d.length, max(0, d.startFrame + pt.sampleTime))
  }

  private func stopLocked(_ d: Deck) {
    d.generation += 1
    d.player.stop()
    d.playing = false
  }

  private func playLocked(_ d: Deck, index: Int) {
    guard let file = d.file else { return }
    if d.startFrame >= d.length { d.startFrame = 0 }
    d.generation += 1
    let generation = d.generation
    d.player.stop()
    d.player.scheduleSegment(
      file,
      startingFrame: d.startFrame,
      frameCount: AVAudioFrameCount(d.length - d.startFrame),
      at: nil,
      completionCallbackType: .dataPlayedBack
    ) { [weak self, weak d] _ in
      self?.queue.async {
        guard let self, let d, d.generation == generation, d.playing else { return }
        d.playing = false
        d.startFrame = d.length
        d.player.stop()
        self.onEnded?(index)
      }
    }
    d.player.play()
    d.playing = true
  }

  func play(deck index: Int) {
    queue.sync {
      guard let d = deck(index) else { return }
      if !d.playing { playLocked(d, index: index) }
    }
  }

  func pause(deck index: Int) {
    queue.sync {
      guard let d = deck(index), d.playing else { return }
      d.startFrame = positionLocked(d)
      stopLocked(d)
    }
  }

  func seek(deck index: Int, sec: Double) {
    queue.sync {
      guard let d = deck(index), let file = d.file else { return }
      let frame = AVAudioFramePosition(max(0, sec) * file.processingFormat.sampleRate)
      d.startFrame = min(d.length, frame)
      if d.playing { playLocked(d, index: index) }
    }
  }

  func unload(deck index: Int) {
    queue.sync {
      guard let d = deck(index) else { return }
      stopLocked(d)
      d.file = nil
      d.length = 0
      d.startFrame = 0
    }
  }

  func state(deck index: Int) -> [String: Any] {
    queue.sync {
      guard let d = deck(index), let file = d.file else { return ["positionSec": 0.0, "playing": false] }
      return ["positionSec": Double(positionLocked(d)) / file.processingFormat.sampleRate, "playing": d.playing]
    }
  }

  // MARK: Mixing

  func setRate(deck index: Int, rate: Double) {
    guard let d = deck(index) else { return }
    d.pitch.rate = Float(min(4, max(0.25, rate)))
  }

  func setGain(deck index: Int, gain: Double) {
    guard let d = deck(index) else { return }
    d.out.outputVolume = Float(min(1, max(0, gain)))
  }

  func setEq(deck index: Int, low: Double, mid: Double, high: Double) {
    guard let d = deck(index) else { return }
    let bands = d.eq.bands
    func clamp(_ v: Double) -> Float { Float(min(6, max(-26, v))) }
    bands[0].gain = clamp(low)
    bands[1].gain = clamp(mid)
    bands[2].gain = clamp(high)
  }
}
