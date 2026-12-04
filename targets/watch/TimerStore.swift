import Foundation
import SwiftUI

/// The watch's single source of truth: the current run (quick timer or gig),
/// its alert plan, the fired log, the timer color, the gig synced from the
/// iPhone (with its track plan) and the live-change timestamp used to
/// resolve edits made on both devices. Persisted in the watch's own
/// UserDefaults so it survives relaunches and works offline after a sync.
@MainActor
final class TimerStore: ObservableObject {
  static let shared = TimerStore()

  @Published private(set) var run: TimerRun?
  @Published var colorHex: String {
    didSet {
      defaults.set(colorHex, forKey: Keys.color)
      publishComplication()
    }
  }
  /// Last +5 / −5, undoable for a few seconds.
  @Published private(set) var undo: UndoState?
  @Published private(set) var isPlayingTest = false
  /// The gig (and its track plan) last sent from the iPhone.
  @Published private(set) var syncedGig: SyncGig?
  /// A gig the iPhone sent while another set was in progress on the watch.
  @Published private(set) var pendingGig: SyncGig?
  /// Short message after a sync ("Updated from iPhone · your +5 kept").
  @Published private(set) var syncNotice: String?
  @Published private(set) var trackIndex: Int = 0

  /// Quick timer and default time-left offsets (minutes).
  let defaultTimeLeftOffsets = [10, 5]
  let defaultPreStartOffsets = [20, 10]

  struct UndoState: Equatable {
    var previous: TimerRun
    var previousEditedAt: Int64
    var deltaMs: Int64
    var expiresAt: Date
    var label: String { deltaMs > 0 ? "Undo +5" : "Undo −5" }
  }

  private enum Keys {
    static let run = "setvx.run"
    static let plan = "setvx.plan"
    static let fired = "setvx.fired"
    static let color = "setvx.color"
    static let gig = "setvx.syncedGig"
    static let pending = "setvx.pendingGig"
    static let pendingLive = "setvx.pendingLive"
    static let liveEditedAt = "setvx.liveEditedAt"
    static let rev = "setvx.lastRev"
    static let track = "setvx.trackIndex"
  }

  private let defaults = UserDefaults.standard
  private var plan: [PlannedAlert] = []
  private var fired: FiredLog = [:]
  private var ticker: Timer?
  private var playing = false
  private var liveEditedAtMs: Int64
  private var lastRev: Int64
  private var pendingLive: LiveState?
  private var noticeTask: Task<Void, Never>?

  private init() {
    colorHex = defaults.string(forKey: Keys.color) ?? TimerColors.defaultHex
    run = Self.load(TimerRun.self, defaults.data(forKey: Keys.run))
    plan = Self.load([PlannedAlert].self, defaults.data(forKey: Keys.plan)) ?? []
    fired = Self.load(FiredLog.self, defaults.data(forKey: Keys.fired)) ?? [:]
    syncedGig = Self.load(SyncGig.self, defaults.data(forKey: Keys.gig))
    pendingGig = Self.load(SyncGig.self, defaults.data(forKey: Keys.pending))
    pendingLive = Self.load(LiveState.self, defaults.data(forKey: Keys.pendingLive))
    liveEditedAtMs = (defaults.object(forKey: Keys.liveEditedAt) as? NSNumber)?.int64Value ?? 0
    lastRev = (defaults.object(forKey: Keys.rev) as? NSNumber)?.int64Value ?? 0
    trackIndex = defaults.integer(forKey: Keys.track)
  }

  var palette: TimerColorsSwiftUI { TimerColorsSwiftUI(hex: colorHex) }

  /// Tracks of the running gig (empty for quick timers).
  var tracks: [SyncTrack] {
    guard let run, let gig = syncedGig, gig.id == run.id else { return [] }
    return gig.tracks
  }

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

  /// Opens the synced gig again (after "Done", or after a quick timer).
  func openSyncedGig() {
    guard let gig = syncedGig else { return }
    let ownLive = run?.id == gig.id ? run.map { liveOf($0, editedAtMs: liveEditedAtMs) } : nil
    setRun(runForGig(gig, live: ownLive))
  }

  /// Early start, or late start after the planned time: the set runs from now.
  func startNow() {
    guard let run else { return }
    setRun(run.startedNow(Date().epochMs))
    liveChanged()
  }

  func stop() {
    guard let run else { return }
    undo = nil
    setRun(run.stopped(Date().epochMs))
    liveChanged()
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
    undo = UndoState(previous: run, previousEditedAt: liveEditedAtMs, deltaMs: deltaMs, expiresAt: Date().addingTimeInterval(6))
    setRun(run.adjusted(deltaMs, nowMs: now))
    liveChanged()
    Haptics.click()
  }

  func undoLastAdjust() {
    guard let undo, undo.expiresAt > Date() else { return }
    self.undo = nil
    setRun(undo.previous)
    // The undo itself is a new edit, so it wins over the undone one.
    liveChanged()
    Haptics.click()
  }

  func nextTrack() {
    guard !tracks.isEmpty else { return }
    setTrackIndex(min(trackIndex + 1, tracks.count - 1))
    Haptics.click()
  }

  func previousTrack() {
    guard !tracks.isEmpty else { return }
    setTrackIndex(max(trackIndex - 1, 0))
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

  // MARK: - Sync with the iPhone

  /// A state from the iPhone: timer color, and the gig with its plan.
  /// Never overwrites a set that is in progress, and keeps a live change
  /// made on the watch when it is newer than the iPhone's.
  func applyPhoneState(_ state: PhoneState) {
    guard state.rev > lastRev else { return }
    lastRev = state.rev
    defaults.set(NSNumber(value: state.rev), forKey: Keys.rev)

    if checkColor(state.colorHex) != .tooDark, state.colorHex.uppercased() != colorHex.uppercased() {
      colorHex = state.colorHex.uppercased()
    }

    if let gig = state.gig {
      let ownLive = run?.kind == .gig ? run.map { liveOf($0, editedAtMs: liveEditedAtMs) } : nil
      switch decideIncoming(current: run, watchLive: ownLive, gig: gig, phoneLive: state.live, nowMs: Date().epochMs) {
      case let .replace(newRun, live):
        if syncedGig?.id != gig.id { setTrackIndex(0) }
        setSyncedGig(gig)
        setPending(nil, live: nil)
        setLiveEditedAt(live?.editedAtMs ?? 0)
        undo = nil
        setRun(newRun)
        notice("\(gig.title) from iPhone")
      case let .merge(newRun, live, kept):
        setSyncedGig(gig)
        setPending(nil, live: nil)
        setLiveEditedAt(live?.editedAtMs ?? 0)
        setRun(newRun)
        if trackIndex >= gig.tracks.count { setTrackIndex(max(0, gig.tracks.count - 1)) }
        notice(kept ? "Updated from iPhone · your change kept" : "Updated from iPhone")
      case .pending:
        setPending(gig, live: state.live)
        notice("New gig from iPhone: \(gig.title)")
      }
    }
    publishComplication()
    reportState()
  }

  /// Switch to the gig the iPhone sent while another set was running.
  func acceptPendingGig() {
    guard let gig = pendingGig else { return }
    let live = pendingLive
    setPending(nil, live: nil)
    setSyncedGig(gig)
    setTrackIndex(0)
    setLiveEditedAt(live?.editedAtMs ?? 0)
    undo = nil
    setRun(runForGig(gig, live: live))
    reportState()
  }

  func dismissPendingGig() {
    setPending(nil, live: nil)
  }

  /// Tells the iPhone which state was applied and the watch's live state.
  func reportState() {
    let live = run.flatMap { $0.kind == .gig ? liveOf($0, editedAtMs: liveEditedAtMs) : nil }
    WatchSync.shared.send(WatchState(v: 1, ackRev: lastRev, live: live))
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

  private func liveChanged() {
    guard run?.kind == .gig else { return }
    setLiveEditedAt(Date().epochMs)
    reportState()
  }

  private func setRun(_ newRun: TimerRun?) {
    let now = Date().epochMs
    if newRun?.id != run?.id { fired = [:] }
    run = newRun
    plan = newRun.map { planAlerts($0, nowMs: now) } ?? []
    save(newRun, Keys.run)
    save(plan, Keys.plan)
    save(fired, Keys.fired)
    NotificationScheduler.reschedule(plan, run: newRun)
    publishComplication()
  }

  private func publishComplication() {
    ComplicationData.write(run: run, colorHex: colorHex, nextGig: syncedGig)
  }

  private func setSyncedGig(_ gig: SyncGig?) {
    syncedGig = gig
    save(gig, Keys.gig)
  }

  private func setPending(_ gig: SyncGig?, live: LiveState?) {
    pendingGig = gig
    pendingLive = live
    save(gig, Keys.pending)
    save(live, Keys.pendingLive)
  }

  private func setLiveEditedAt(_ ms: Int64) {
    liveEditedAtMs = ms
    defaults.set(NSNumber(value: ms), forKey: Keys.liveEditedAt)
  }

  private func setTrackIndex(_ i: Int) {
    trackIndex = i
    defaults.set(i, forKey: Keys.track)
  }

  private func notice(_ text: String) {
    syncNotice = text
    noticeTask?.cancel()
    noticeTask = Task { @MainActor in
      try? await Task.sleep(nanoseconds: 8_000_000_000)
      if !Task.isCancelled { syncNotice = nil }
    }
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
