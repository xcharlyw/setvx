import Foundation
import Security
import WidgetKit

/// Shares the current timer with the SetVX watch-face complication
/// (targets/watch-widget). Both live on the watch and share one keychain
/// item (no App Groups); the iPhone ↔ Watch link stays WatchConnectivity
/// only.
///
/// The widget keeps its own copy of this struct (ComplicationSnapshot in
/// targets/watch-widget) — keep the fields in step.
enum ComplicationData {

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
      SharedSnapshotStore.save(data)
    }
    WidgetCenter.shared.reloadAllTimelines()
  }
}

/// One small keychain item shared by the watch app and the complication
/// (keychain-access-groups entitlement; the default group is the shared one).
/// Same code in targets/watch/ComplicationData.swift and
/// targets/watch-widget/SetVXComplication.swift — keep in step.
enum SharedSnapshotStore {
  static let service = "app.soulvx.setvx.complication"
  static let account = "snapshot"

  private static var query: [String: Any] {
    [kSecClass as String: kSecClassGenericPassword,
     kSecAttrService as String: service,
     kSecAttrAccount as String: account]
  }

  static func load() -> Data? {
    var q = query
    q[kSecReturnData as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    var out: AnyObject?
    guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess else { return nil }
    return out as? Data
  }

  static func save(_ data: Data) {
    let attrs: [String: Any] = [kSecValueData as String: data,
                                kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock]
    if SecItemUpdate(query as CFDictionary, attrs as CFDictionary) == errSecItemNotFound {
      var add = query
      add.merge(attrs) { _, new in new }
      SecItemAdd(add as CFDictionary, nil)
    }
  }
}
