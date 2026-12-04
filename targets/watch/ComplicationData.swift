import Foundation
import WidgetKit

/// Shares the current timer with the SetVX watch-face complication
/// (targets/watch-widget). Both live on the watch, so they share a
/// watch-only App Group container; the iPhone ↔ Watch link stays
/// WatchConnectivity only.
///
/// The widget keeps its own copy of this struct (ComplicationSnapshot in
/// targets/watch-widget) — keep the fields in step.
enum ComplicationData {
  static let appGroup = "group.app.soulvx.setvx.watch"
  static let key = "setvx.complication"

  struct Snapshot: Codable {
    var title: String
    /// "quick", "gig" or "none".
    var kind: String
    var startMs: Int64?
    var endMs: Int64?
    var stoppedAtMs: Int64?
    var hourLayout: Bool
    var colorHex: String
    /// Synced gig shown when no timer runs.
    var nextTitle: String?
    var nextStartMs: Int64?
  }

  static func write(run: TimerRun?, colorHex: String, nextGig: SyncGig?) {
    guard let defaults = UserDefaults(suiteName: appGroup) else { return }
    let snapshot = Snapshot(
      title: run?.title ?? "SetVX",
      kind: run?.kind.rawValue ?? "none",
      startMs: run.map { $0.effectiveStartMs },
      endMs: run.map { $0.endMs },
      stoppedAtMs: run?.stoppedAtMs,
      hourLayout: run?.usesHourLayout ?? false,
      colorHex: colorHex,
      nextTitle: nextGig?.title,
      nextStartMs: nextGig?.plannedStartMs
    )
    if let data = try? JSONEncoder().encode(snapshot) {
      defaults.set(data, forKey: key)
    }
    WidgetCenter.shared.reloadAllTimelines()
  }
}
