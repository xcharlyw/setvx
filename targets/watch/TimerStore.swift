import Foundation
import SwiftUI

/// The watch's single source of truth: the current run (quick timer or gig),
/// its alert plan, the fired log and the timer color. Persisted in the
/// watch's own UserDefaults so it survives relaunches and works offline.
@MainActor
final class TimerStore: ObservableObject {
  static let shared = TimerStore()

  @Published private(set) var run: TimerRun?
  @Published var colorHex: String {
    didSet { defaults.set(colorHex, forKey: Keys.color) }
  }
  /// Last +5 / −5, undoable for a few seconds.
  @Published private(set) var undo: UndoState?
  @Published private(set) var isPlayingTest = false

  /// Quick timer and default time-left offsets (minutes).
  let defaultTimeLeftOffsets = [10, 5]
  let defaultPreStartOffsets = [20, 10]

  struct UndoState: Equatable {
    var previous: TimerRun
    var deltaMs: Int64
    var expiresAt: Date
    var label: String { deltaMs > 0 ? "Undo +5" : "Undo −5" }
  }

  private enum Keys {
    static let run = "setvx.run"
    static let plan = "setvx.plan"
    static let fired = "setvx.fired"
    static let color = "setvx.color"
  }

  private let defaults = UserDefaults.standard
  private var plan: [PlannedAlert] = []
  private var fired: FiredLog = [:]
  private var ticker: Timer?
  private var playing = false

  private init() {
    colorHex = defaults.string(forKey: Keys.color) ?? TimerColors.defaultHex
    run = Self.load(TimerRun.self, defaults.data(forKey: Keys.run))
    plan = Self.load([PlannedAlert].self, defaults.data(forKey: Keys.plan)) ?? []
    fired = Self.load(FiredLog.self, defaults.data(forKey: Keys.fired)) ?? [:]
  }

  var palette: TimerColorsSwiftUI { TimerColorsSwiftUI(hex: colorHex) }

  // MARK: - Actions

  func startQuick(minutes: Int) {
    let now = Date().epochMs
    setRun(TimerRun.quick(id: UUID().uuidString, nowMs: now, minutes: minutes, timeLeftOffsetsMin: defaultTimeLeftOffsets))
  }

  /// A short gig for testing the pre-start alert without waiting long:
  /// starts in 11 min (the 10-min "set starts soon" alert fires after 1 min),
  /// 15-min set (10 and 5 min left fire 5 and 10 min into the set).
  func startTestGig() {
    let now = floorToSecond(Date().epochMs)
    setRun(
      TimerRun(
        id: UUID().uuidString,
        kind: .gig,
        title: "TEST GIG",
        plannedStartMs: now + 11 * TimerConst.minuteMs,
        actualStartMs: nil,
        durationMs: 15 * TimerConst.minuteMs,
        adjustMs: 0,
        stoppedAtMs: nil,
        preStartOffsetsMin: defaultPreStartOffsets,
        timeLeftOffsetsMin: defaultTimeLeftOffsets
      ))
  }

  /// Early start, or late start after the planned time: the set runs from now.
  func startNow() {
    guard let run else { return }
    setRun(run.startedNow(Date().epochMs))
  }

  func stop() {
    guard let run else { return }
    undo = nil
    setRun(run.stopped(Date().epochMs))
  }

  /// Back to the menu (after stopping, or to discard a run).
  func finish() {
    undo = nil
    setRun(nil)
  }

  func canAdjust(_ deltaMs: Int64) -> Bool {
    guard let run else { return false }
    return run.canAdjust(deltaMs, nowMs: Date().epochMs)
  }

  func adjust(_ deltaMs: Int64) {
    guard let run else { return }
    let now = Date().epochMs
    guard run.canAdjust(deltaMs, nowMs: now) else { return }
    undo = UndoState(previous: run, deltaMs: deltaMs, expiresAt: Date().addingTimeInterval(6))
    setRun(run.adjusted(deltaMs, nowMs: now))
    Haptics.click()
  }

  func undoLastAdjust() {
    guard let undo, undo.expiresAt > Date() else { return }
    self.undo = nil
    setRun(undo.previous)
    Haptics.click()
  }

  /// Plays both alert patterns, with the label of each on screen.
  func playTestVibration(onStep: @escaping (String) -> Void) {
    guard !isPlayingTest else { return }
    isPlayingTest = true
    Task { @MainActor in
      onStep("Set starts soon")
      await Haptics.play(.preStart)
      try? await Task.sleep(nanoseconds: 1_500_000_000)
      onStep("Time left")
      await Haptics.play(.timeLeft)
      try? await Task.sleep(nanoseconds: 800_000_000)
      onStep("")
      isPlayingTest = false
    }
  }

  // MARK: - Ticking (in-app alerts)

  func setActive(_ active: Bool) {
    ticker?.invalidate()
    ticker = nil
    guard active else { return }
    let timer = Timer(timeInterval: 0.25, repeats: true) { _ in
      Task { @MainActor in TimerStore.shared.tick() }
    }
    RunLoop.main.add(timer, forMode: .common)
    ticker = timer
    tick()
  }

  /// Fires due alerts once (per id and instant) and expires the undo.
  func tick() {
    let now = Date().epochMs
    if let undo, undo.expiresAt <= Date() { self.undo = nil }
    guard run != nil, !playing else { return }
    let due = dueAlerts(plan, nowMs: now, fired: fired)
    guard let first = due.first else { return }
    fired = markFired(fired, due)
    save(fired, Keys.fired)
    playing = true
    Task { @MainActor in
      await Haptics.play(first.kind == .preStart ? .preStart : .timeLeft)
      playing = false
    }
  }

  // MARK: - Private

  private func setRun(_ newRun: TimerRun?) {
    let now = Date().epochMs
    if newRun?.id != run?.id { fired = [:] }
    run = newRun
    plan = newRun.map { planAlerts($0, nowMs: now) } ?? []
    save(newRun, Keys.run)
    save(plan, Keys.plan)
    save(fired, Keys.fired)
    NotificationScheduler.reschedule(plan, run: newRun)
  }

  private func save<T: Encodable>(_ value: T?, _ key: String) {
    if let value, let data = try? JSONEncoder().encode(value) {
      defaults.set(data, forKey: key)
    } else {
      defaults.removeObject(forKey: key)
    }
  }

  private static func load<T: Decodable>(_ type: T.Type, _ data: Data?) -> T? {
    guard let data else { return nil }
    return try? JSONDecoder().decode(type, from: data)
  }
}
