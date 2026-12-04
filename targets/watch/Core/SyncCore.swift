import Foundation

// Swift twin of src/domain/sync.ts — the iPhone ↔ Watch JSON format and the
// rules for applying a gig that arrives from the iPhone. Checked against
// test-vectors/sync.json by `swift test`. Change both together.

struct SyncTrack: Codable, Equatable {
  var t: String
  var a: String
  var bpm: Double?
  var key: String?
  var d: Int?
}

struct SyncGig: Codable, Equatable {
  var id: String
  var title: String
  var plannedStartMs: Int64
  var durationMs: Int64
  var preStartOffsetsMin: [Int]
  var timeLeftOffsetsMin: [Int]
  var zone: String
  var tracks: [SyncTrack]
}

struct LiveState: Codable, Equatable {
  var gigId: String
  var actualStartMs: Int64?
  var adjustMs: Int64
  var stoppedAtMs: Int64?
  var editedAtMs: Int64

  var hasChanges: Bool { actualStartMs != nil || adjustMs != 0 || stoppedAtMs != nil }
}

/// iPhone → Watch (application context).
struct PhoneState: Codable, Equatable {
  var v: Int
  var rev: Int64
  var colorHex: String
  var gig: SyncGig?
  var live: LiveState?
}

/// Watch → iPhone (user info transfer).
struct WatchState: Codable, Equatable {
  var v: Int
  var ackRev: Int64
  var live: LiveState?
}

/// The newer of two live states for the same gig (ties keep `a`).
func newerLive(_ a: LiveState?, _ b: LiveState?) -> LiveState? {
  guard let a else { return b }
  guard let b else { return a }
  if a.gigId != b.gigId { return a }
  return b.editedAtMs > a.editedAtMs ? b : a
}

func liveOf(_ run: TimerRun, editedAtMs: Int64) -> LiveState {
  LiveState(gigId: run.id, actualStartMs: run.actualStartMs, adjustMs: run.adjustMs, stoppedAtMs: run.stoppedAtMs, editedAtMs: editedAtMs)
}

func runForGig(_ gig: SyncGig, live: LiveState?) -> TimerRun {
  let l = live?.gigId == gig.id ? live : nil
  return TimerRun(
    id: gig.id,
    kind: .gig,
    title: gig.title,
    plannedStartMs: gig.plannedStartMs,
    actualStartMs: l?.actualStartMs,
    durationMs: gig.durationMs,
    adjustMs: l?.adjustMs ?? 0,
    stoppedAtMs: l?.stoppedAtMs,
    preStartOffsetsMin: gig.preStartOffsetsMin,
    timeLeftOffsetsMin: gig.timeLeftOffsetsMin
  )
}

enum IncomingDecision: Equatable {
  /// Nothing live to lose: the gig becomes the watch's run.
  case replace(TimerRun, live: LiveState?)
  /// Same gig: the iPhone's plan with the newer live state.
  /// `keptWatchChange` = the watch's own live change won.
  case merge(TimerRun, live: LiveState?, keptWatchChange: Bool)
  /// Another set is running on the watch: keep it, offer the new gig.
  case pending
}

/// How the watch applies a gig from the iPhone without overwriting a set
/// that is in progress or a live change made on the wrist.
func decideIncoming(current: TimerRun?, watchLive: LiveState?, gig: SyncGig, phoneLive: LiveState?, nowMs: Int64) -> IncomingDecision {
  guard let current else {
    return .replace(runForGig(gig, live: phoneLive), live: phoneLive)
  }
  if current.id == gig.id {
    let ownLive = watchLive?.gigId == gig.id ? watchLive : nil
    let live = newerLive(ownLive, phoneLive?.gigId == gig.id ? phoneLive : nil)
    let kept = ownLive != nil && live == ownLive && ownLive!.hasChanges && (phoneLive?.editedAtMs ?? 0) < ownLive!.editedAtMs
    return .merge(runForGig(gig, live: live), live: live, keptWatchChange: kept)
  }
  let phase = current.phase(at: nowMs)
  let untouchedUpcomingGig = current.kind == .gig && phase == .upcoming && current.adjustMs == 0 && current.actualStartMs == nil
  if phase == .stopped || untouchedUpcomingGig {
    return .replace(runForGig(gig, live: phoneLive), live: phoneLive)
  }
  return .pending
}
