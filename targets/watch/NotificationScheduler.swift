import Foundation
import UserNotifications

/// Local notifications for the screen-off alerts. Scheduled on the watch
/// itself as soon as a run exists, so they fire without opening the app.
///
/// watchOS limits (also in README):
/// - The haptic is the system notification haptic, not a custom pattern;
///   the two kinds differ by title, text and category.
/// - At most 64 pending notifications per app (SetVX uses up to ~6).
/// - They are Time Sensitive (entitlement + interruptionLevel), so Focus
///   lets them through unless the user turned Time Sensitive off for SetVX.
///   Sleep and Theater mode can still silence them.
/// - With the screen on and SetVX frontmost, the app plays its own
///   pattern instead (the banner is suppressed in AppDelegate).
enum NotificationScheduler {
  static let categoryPreStart = "SETVX_PRE_START"
  static let categoryTimeLeft = "SETVX_TIME_LEFT"
  static let idPrefix = "setvx."

  static func requestAuthorization() {
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
  }

  /// Replaces all pending SetVX notifications with `plan`. Stable ids mean
  /// a reschedule can never leave a duplicate behind.
  static func reschedule(_ plan: [PlannedAlert], run: TimerRun?) {
    let center = UNUserNotificationCenter.current()
    center.getPendingNotificationRequests { pending in
      let ours = pending.map(\.identifier).filter { $0.hasPrefix(idPrefix) }
      center.removePendingNotificationRequests(withIdentifiers: ours)

      let now = Date()
      for alert in plan {
        let interval = Date(epochMs: alert.fireAtMs).timeIntervalSince(now)
        guard interval > 1 else { continue }
        let content = UNMutableNotificationContent()
        content.title = alert.title
        content.body = run?.title ?? "SetVX"
        content.sound = .default
        content.categoryIdentifier = alert.kind == .preStart ? categoryPreStart : categoryTimeLeft
        content.threadIdentifier = "setvx.timer"
        content.interruptionLevel = .timeSensitive
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: interval, repeats: false)
        center.add(UNNotificationRequest(identifier: idPrefix + alert.id, content: content, trigger: trigger))
      }
    }
  }
}
