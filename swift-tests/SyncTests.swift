import Foundation
import XCTest

@testable import SetVXCore

// test-vectors/sync.json: the iPhone's payload decodes on the watch, and the
// watch applies incoming gigs without overwriting a set in progress.

private let syncURL = URL(fileURLWithPath: #filePath)
  .deletingLastPathComponent()
  .deletingLastPathComponent()
  .appendingPathComponent("test-vectors/sync.json")

private func iso(_ s: String) -> Int64 {
  ISO8601DateFormatter().date(from: s)!.epochMs
}

private func optIso(_ v: Any?) -> Int64? {
  (v as? String).map(iso)
}

private func live(_ v: Any?) throws -> LiveState? {
  guard let dict = v as? [String: Any] else { return nil }
  return try JSONDecoder().decode(LiveState.self, from: JSONSerialization.data(withJSONObject: dict))
}

final class SyncTests: XCTestCase {
  private func root() throws -> [String: Any] {
    try JSONSerialization.jsonObject(with: Data(contentsOf: syncURL)) as! [String: Any]
  }

  func testPhoneStateDecodes() throws {
    let data = try JSONSerialization.data(withJSONObject: root()["phoneState"]!)
    let state = try JSONDecoder().decode(PhoneState.self, from: data)
    XCTAssertEqual(state.gig?.id, "gig-7")
    XCTAssertEqual(state.gig?.title, "Tresor & Friends")
    XCTAssertEqual(state.gig?.tracks.count, 2)
    XCTAssertEqual(state.gig?.tracks[0].a, "Jürgen Ö")
    XCTAssertNil(state.gig?.tracks[1].bpm)
    let run = runForGig(state.gig!, live: state.live)
    XCTAssertEqual(run.endMs, 1_773_527_400_000 + 5_400_000 + 300_000)
    XCTAssertEqual(run.title, "Tresor & Friends")
    // Round trip
    let again = try JSONDecoder().decode(PhoneState.self, from: JSONEncoder().encode(state))
    XCTAssertEqual(again, state)
  }

  func testDecisions() throws {
    let r = try root()
    let gig = try JSONDecoder().decode(PhoneState.self, from: JSONSerialization.data(withJSONObject: r["phoneState"]!)).gig!
    let cases = r["decisions"] as! [[String: Any]]
    XCTAssertGreaterThanOrEqual(cases.count, 8)
    for c in cases {
      let name = c["name"] as! String
      var current: TimerRun?
      if let cur = c["current"] as? [String: Any] {
        current = TimerRun(
          id: cur["id"] as! String,
          kind: TimerKind(rawValue: cur["kind"] as! String)!,
          title: nil,
          plannedStartMs: optIso(cur["plannedStart"]),
          actualStartMs: optIso(cur["actualStart"]),
          durationMs: Int64((cur["durationMin"] as! NSNumber).intValue) * TimerConst.minuteMs,
          adjustMs: Int64((cur["adjustMin"] as! NSNumber).intValue) * TimerConst.minuteMs,
          stoppedAtMs: optIso(cur["stoppedAt"]),
          preStartOffsetsMin: [],
          timeLeftOffsetsMin: []
        )
      }
      let decision = decideIncoming(
        current: current, watchLive: try live(c["watchLive"]), gig: gig, phoneLive: try live(c["phoneLive"]), nowMs: iso(c["now"] as! String))
      let expect = c["expect"] as! String
      switch decision {
      case .pending:
        XCTAssertEqual(expect, "pending", name)
      case let .replace(run, _):
        XCTAssertEqual(expect, "replace", name)
        XCTAssertEqual(run.id, gig.id, name)
        XCTAssertEqual(run.adjustMs, Int64((c["adjustMin"] as! NSNumber).intValue) * TimerConst.minuteMs, name)
        XCTAssertEqual(run.actualStartMs, optIso(c["actualStart"]), name)
      case let .merge(run, _, kept):
        XCTAssertEqual(expect, "merge", name)
        XCTAssertEqual(run.adjustMs, Int64((c["adjustMin"] as! NSNumber).intValue) * TimerConst.minuteMs, name)
        XCTAssertEqual(run.actualStartMs, optIso(c["actualStart"]), name)
        XCTAssertEqual(kept, c["kept"] as! Bool, name)
      }
    }
  }
}
