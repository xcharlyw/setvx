import Foundation

// Swift twin of src/domain/alerts.ts — checked against test-vectors/alerts.json.
// Change both together. See the TS file for the rules.

enum AlertKind: String, Codable {
  case preStart
  case timeLeft
}

struct PlannedAlert: Codable, Equatable {
  var id: String
  var kind: AlertKind
  var offsetMin: Int
  var fireAtMs: Int64

  var title: String {
    kind == .preStart ? "Set starts in \(offsetMin) min" : "\(offsetMin) min left"
  }
}

func alertId(_ kind: AlertKind, _ offsetMin: Int) -> String {
  return "\(kind == .preStart ? "pre" : "left")-\(offsetMin)"
}

private func uniqueSortedDesc(_ offsets: [Int]) -> [Int] {
  return Array(Set(offsets.filter { $0 > 0 })).sorted(by: >)
}

func planAlerts(_ run: TimerRun, nowMs: Int64) -> [PlannedAlert] {
  if run.stoppedAtMs != nil { return [] }
  var alerts: [PlannedAlert] = []

  if run.kind == .gig, let planned = run.plannedStartMs, run.actualStartMs == nil {
    for offset in uniqueSortedDesc(run.preStartOffsetsMin) {
      let fireAt = planned - Int64(offset) * TimerConst.minuteMs
      if fireAt > nowMs {
        alerts.append(PlannedAlert(id: alertId(.preStart, offset), kind: .preStart, offsetMin: offset, fireAtMs: fireAt))
      }
    }
  }

  let start = run.effectiveStartMs
  let length = run.setLengthMs
  let end = run.endMs
  for offset in uniqueSortedDesc(run.timeLeftOffsetsMin) {
    if Int64(offset) * TimerConst.minuteMs >= length { continue }
    let fireAt = end - Int64(offset) * TimerConst.minuteMs
    if fireAt <= start { continue }
    if fireAt > nowMs {
      alerts.append(PlannedAlert(id: alertId(.timeLeft, offset), kind: .timeLeft, offsetMin: offset, fireAtMs: fireAt))
    }
  }

  return alerts.sorted { a, b in
    a.fireAtMs != b.fireAtMs ? a.fireAtMs < b.fireAtMs : a.id < b.id
  }
}

/// id -> the fireAt instant it last fired for.
typealias FiredLog = [String: Int64]

/// How late an in-app alert may still fire.
let alertGraceMs: Int64 = 5_000

/// Alerts to fire in the app now: once per (id, instant), never late by
/// more than the grace period.
func dueAlerts(_ plan: [PlannedAlert], nowMs: Int64, fired: FiredLog) -> [PlannedAlert] {
  return plan.filter { a in
    a.fireAtMs <= nowMs && nowMs - a.fireAtMs <= alertGraceMs && fired[a.id] != a.fireAtMs
  }
}

func markFired(_ fired: FiredLog, _ alerts: [PlannedAlert]) -> FiredLog {
  var next = fired
  for a in alerts { next[a.id] = a.fireAtMs }
  return next
}
