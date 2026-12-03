import Foundation
import XCTest

@testable import SetVXCore

// Runs the golden vectors in test-vectors/ against the Swift core — the same
// files the TypeScript tests (test/*.test.ts) use.

private let vectorsDir = URL(fileURLWithPath: #filePath)
  .deletingLastPathComponent()
  .deletingLastPathComponent()
  .appendingPathComponent("test-vectors")

private func loadCases(_ file: String) throws -> [[String: Any]] {
  let data = try Data(contentsOf: vectorsDir.appendingPathComponent(file))
  let root = try JSONSerialization.jsonObject(with: data) as! [String: Any]
  return root["cases"] as! [[String: Any]]
}

private func parseISO(_ s: String) -> Int64 {
  let withFraction = ISO8601DateFormatter()
  withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
  if let d = withFraction.date(from: s) { return d.epochMs }
  let plain = ISO8601DateFormatter()
  return plain.date(from: s)!.epochMs
}

private func optISO(_ v: Any?) -> Int64? {
  guard let s = v as? String else { return nil }
  return parseISO(s)
}

private func ints(_ v: Any?) -> [Int] {
  return (v as? [Any] ?? []).map { ($0 as! NSNumber).intValue }
}

private func toRun(_ v: [String: Any]) -> TimerRun {
  return TimerRun(
    id: "vector",
    kind: TimerKind(rawValue: v["kind"] as! String)!,
    title: nil,
    plannedStartMs: optISO(v["plannedStart"]),
    actualStartMs: optISO(v["actualStart"]),
    durationMs: Int64((v["durationMin"] as! NSNumber).intValue) * TimerConst.minuteMs,
    adjustMs: Int64((v["adjustMin"] as! NSNumber).intValue) * TimerConst.minuteMs,
    stoppedAtMs: optISO(v["stoppedAt"]),
    preStartOffsetsMin: ints(v["preStartOffsetsMin"]),
    timeLeftOffsetsMin: ints(v["timeLeftOffsetsMin"])
  )
}

final class VectorTests: XCTestCase {
  func testAlertVectors() throws {
    let cases = try loadCases("alerts.json")
    XCTAssertGreaterThan(cases.count, 10)
    for c in cases {
      let name = c["name"] as! String
      let run = toRun(c["run"] as! [String: Any])
      XCTAssertEqual(run.endMs, parseISO(c["end"] as! String), name)
      let got = planAlerts(run, nowMs: parseISO(c["now"] as! String)).map { "\($0.id)@\($0.fireAtMs)" }
      let want = (c["alerts"] as! [[String]]).map { "\($0[0])@\(parseISO($0[1]))" }
      XCTAssertEqual(got, want, name)
    }
  }

  func testDisplayVectors() throws {
    let cases = try loadCases("display.json")
    XCTAssertGreaterThan(cases.count, 10)
    for c in cases {
      let name = c["name"] as! String
      let run = toRun(c["run"] as! [String: Any])
      let d = run.display(at: parseISO(c["now"] as! String), reduceMotion: c["reduceMotion"] as! Bool)
      XCTAssertEqual(d.phase.rawValue, c["phase"] as! String, name)
      XCTAssertEqual(d.digits, c["digits"] as! String, name)
      XCTAssertEqual(d.backdrop, c["backdrop"] as! String, name)
      XCTAssertEqual(d.overtime, c["overtime"] as! Bool, name)
      XCTAssertEqual(d.dim, c["dim"] as! Bool, name)
      XCTAssertEqual(d.shownSeconds, Int64((c["shownSeconds"] as! NSNumber).intValue), name)
    }
  }

  func testColorVectors() throws {
    let cases = try loadCases("colors.json")
    for c in cases {
      let hex = c["hex"] as! String
      let rgb = RGB(hex: hex)!
      let contrast = (rgb.contrastOnBlack * 100).rounded() / 100
      XCTAssertEqual(contrast, (c["contrast"] as! NSNumber).doubleValue, accuracy: 0.0001, hex)
      XCTAssertEqual(checkColor(hex).rawValue, c["check"] as! String, hex)
      let p = c["palette"] as! [String: String]
      let palette = TimerPalette(hex: hex)
      XCTAssertEqual(palette.full, p["full"], hex)
      XCTAssertEqual(palette.dim, p["dim"], hex)
      XCTAssertEqual(palette.unlit, p["unlit"], hex)
      XCTAssertEqual(palette.label, p["label"], hex)
      XCTAssertEqual(palette.track, p["track"], hex)
    }
  }
}

final class BehaviourTests: XCTestCase {
  private let t0 = parseISO("2026-12-05T22:00:00Z")
  private let min = TimerConst.minuteMs

  func testFiresOnceAndReArmsAfterPlusFive() {
    var run = TimerRun.quick(id: "q", nowMs: t0, minutes: 60, timeLeftOffsetsMin: [10, 5])
    var fired: FiredLog = [:]
    let firstAt = t0 + 50 * min
    let first = dueAlerts(planAlerts(run, nowMs: t0), nowMs: firstAt, fired: fired)
    XCTAssertEqual(first.map(\.id), ["left-10"])
    fired = markFired(fired, first)
    XCTAssertEqual(dueAlerts(planAlerts(run, nowMs: t0), nowMs: firstAt + 1000, fired: fired), [])

    let now = t0 + 52 * min
    run = run.adjusted(5 * min, nowMs: now)
    let plan = planAlerts(run, nowMs: now)
    XCTAssertEqual(dueAlerts(plan, nowMs: now, fired: fired), [])
    XCTAssertEqual(dueAlerts(plan, nowMs: t0 + 55 * min, fired: fired).map(\.id), ["left-10"])
  }

  func testMinusFiveLimits() {
    let run = TimerRun.quick(id: "q", nowMs: t0, minutes: 30, timeLeftOffsetsMin: [])
    XCTAssertTrue(run.canAdjust(-5 * min, nowMs: t0 + 23 * min))
    XCTAssertFalse(run.canAdjust(-5 * min, nowMs: t0 + 25 * min))
    XCTAssertTrue(run.canAdjust(5 * min, nowMs: t0 + 31 * min))
    XCTAssertFalse(run.canAdjust(-5 * min, nowMs: t0 + 31 * min))
  }

  func testQuickTimerHasNoPreStartAlerts() {
    let run = TimerRun.quick(id: "q", nowMs: t0, minutes: 90, timeLeftOffsetsMin: [10, 5])
    XCTAssertTrue(planAlerts(run, nowMs: t0).allSatisfy { $0.kind == .timeLeft })
    XCTAssertEqual(run.title, "QUICK 90")
  }
}
