import Foundation

// Swift twin of src/domain/timer.ts — checked against test-vectors/display.json
// by `swift test` (Package.swift at the repo root). Change both together.
//
// Foundation only (no SwiftUI) so it also compiles and tests on Linux.
// Every instant is epoch milliseconds (Int64) and is passed in; remaining
// time always comes from ONE absolute end instant.

enum TimerConst {
  static let secondMs: Int64 = 1_000
  static let minuteMs: Int64 = 60_000
  /// Blinking starts at 5:00 left and continues in overtime.
  static let blinkThresholdMs: Int64 = 5 * 60_000
  /// +5 / −5 step.
  static let adjustStepMs: Int64 = 5 * 60_000
  /// −5 never leaves less than this on the clock.
  static let minRemainingAfterMinusMs: Int64 = 60_000
  /// Longest set the display can show (H:MM:SS, one hour digit).
  static let maxSetMs: Int64 = (9 * 60 + 59) * 60_000
}

enum TimerKind: String, Codable {
  case quick
  case gig
}

enum TimerPhase: String, Codable {
  case upcoming
  case running
  case overtime
  case stopped
}

struct TimerRun: Codable, Equatable {
  var id: String
  var kind: TimerKind
  /// Small label on the timer screen (club name, "QUICK 90").
  var title: String?
  /// Gig: planned set start. Quick timer: nil.
  var plannedStartMs: Int64?
  /// When the set actually started (late/early start, quick timer start).
  var actualStartMs: Int64?
  var durationMs: Int64
  /// Sum of all +5 / −5 presses (moves the end only).
  var adjustMs: Int64
  var stoppedAtMs: Int64?
  var preStartOffsetsMin: [Int]
  var timeLeftOffsetsMin: [Int]
}

func floorToSecond(_ ms: Int64) -> Int64 {
  var q = ms / TimerConst.secondMs
  if ms < 0 && ms % TimerConst.secondMs != 0 { q -= 1 }
  return q * TimerConst.secondMs
}

/// Ceiling division for a positive dividend.
private func ceilDiv(_ a: Int64, _ b: Int64) -> Int64 {
  return (a + b - 1) / b
}

extension Date {
  var epochMs: Int64 { Int64((timeIntervalSince1970 * 1000).rounded(.down)) }
  init(epochMs: Int64) { self.init(timeIntervalSince1970: Double(epochMs) / 1000) }
}

extension TimerRun {
  var effectiveStartMs: Int64 { actualStartMs ?? plannedStartMs ?? 0 }
  var setLengthMs: Int64 { durationMs + adjustMs }
  var endMs: Int64 { effectiveStartMs + setLengthMs }

  func phase(at nowMs: Int64) -> TimerPhase {
    if stoppedAtMs != nil { return .stopped }
    if nowMs < effectiveStartMs { return .upcoming }
    if nowMs < endMs { return .running }
    return .overtime
  }

  static func quick(id: String, nowMs: Int64, minutes: Int, timeLeftOffsetsMin: [Int]) -> TimerRun {
    let wanted = Int64(minutes) * TimerConst.minuteMs
    let duration = min(max(wanted, TimerConst.minuteMs), TimerConst.maxSetMs)
    return TimerRun(
      id: id,
      kind: .quick,
      title: "QUICK \(minutes)",
      plannedStartMs: nil,
      actualStartMs: floorToSecond(nowMs),
      durationMs: duration,
      adjustMs: 0,
      stoppedAtMs: nil,
      preStartOffsetsMin: [],
      timeLeftOffsetsMin: timeLeftOffsetsMin
    )
  }

  /// Start now: early start, or late start after the planned time.
  func startedNow(_ nowMs: Int64) -> TimerRun {
    var copy = self
    copy.actualStartMs = floorToSecond(nowMs)
    copy.stoppedAtMs = nil
    return copy
  }

  func stopped(_ nowMs: Int64) -> TimerRun {
    var copy = self
    copy.stoppedAtMs = floorToSecond(nowMs)
    return copy
  }

  func canAdjust(_ deltaMs: Int64, nowMs: Int64) -> Bool {
    let ph = phase(at: nowMs)
    if ph == .stopped { return false }
    let nextLength = setLengthMs + deltaMs
    if nextLength > TimerConst.maxSetMs { return false }
    if deltaMs >= 0 { return true }
    if ph == .upcoming { return nextLength >= TimerConst.adjustStepMs }
    if ph == .overtime { return false }
    let nextRemaining = effectiveStartMs + nextLength - nowMs
    return nextRemaining >= TimerConst.minRemainingAfterMinusMs
  }

  /// +5 / −5. Returns self unchanged when not allowed.
  func adjusted(_ deltaMs: Int64, nowMs: Int64) -> TimerRun {
    guard canAdjust(deltaMs, nowMs: nowMs) else { return self }
    var copy = self
    copy.adjustMs += deltaMs
    return copy
  }

  /// Fixed per run: H:MM:SS when the set is an hour or longer.
  var usesHourLayout: Bool { setLengthMs >= 60 * TimerConst.minuteMs }

  func display(at nowMs: Int64, reduceMotion: Bool) -> TimerDisplay {
    let ph = phase(at: nowMs)
    let start = effectiveStartMs
    let end = endMs
    let length = setLengthMs
    let at = ph == .stopped ? (stoppedAtMs ?? nowMs) : nowMs
    var hourLayout = usesHourLayout

    var shownSeconds: Int64
    var overtime = false
    var dim = false
    var progress: Double

    if ph == .upcoming {
      shownSeconds = ceilDiv(start - at, TimerConst.secondMs)
      if shownSeconds >= 3600 { hourLayout = true }
      progress = 0
    } else if at < end {
      let remaining = end - at
      shownSeconds = ceilDiv(remaining, TimerConst.secondMs)
      progress = min(1, max(0, Double(at - start) / Double(length)))
      if ph != .stopped && remaining <= TimerConst.blinkThresholdMs {
        let intoSecond = shownSeconds * TimerConst.secondMs - remaining
        dim = intoSecond >= 500
      }
    } else {
      let over = at - end
      shownSeconds = over / TimerConst.secondMs
      overtime = true
      progress = 1
      if ph != .stopped { dim = over % TimerConst.secondMs >= 500 }
      if shownSeconds >= 3600 { hourLayout = true }
    }

    if reduceMotion { dim = false }
    let digits = formatDigits(shownSeconds, hourLayout: hourLayout)
    return TimerDisplay(
      phase: ph,
      digits: digits,
      backdrop: digits.count > 5 ? "8:88:88" : "88:88",
      overtime: overtime,
      dim: dim,
      progress: progress,
      shownSeconds: shownSeconds,
      endMs: end
    )
  }
}

struct TimerDisplay: Equatable {
  var phase: TimerPhase
  /// Lit digits, padded with DSEG's digit-wide blank "!".
  var digits: String
  /// Unlit segments: "88:88" or "8:88:88".
  var backdrop: String
  var overtime: Bool
  /// Blink phase: draw the lit digits in the dim color.
  var dim: Bool
  var progress: Double
  var shownSeconds: Int64
  var endMs: Int64
}

private func pad2(_ v: Int64) -> String {
  return v < 10 ? "0\(v)" : "\(v)"
}

/// MM:SS, or H:MM:SS in the hour layout; an empty hour digit is DSEG's "!".
func formatDigits(_ totalSeconds: Int64, hourLayout: Bool) -> String {
  let s = max(0, totalSeconds)
  let hours = s / 3600
  let minutes = (s % 3600) / 60
  let seconds = s % 60
  if hourLayout || hours > 0 {
    let h = hours == 0 ? "!" : "\(min(hours, 9))"
    return "\(h):\(pad2(minutes)):\(pad2(seconds))"
  }
  return "\(pad2(minutes)):\(pad2(seconds))"
}
