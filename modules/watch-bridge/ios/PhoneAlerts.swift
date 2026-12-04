import AudioToolbox
import Foundation
import UserNotifications

/// Set alerts on the iPhone itself: local notifications (sound + vibration,
/// also when SetVX is closed or the phone is locked), the same instants the
/// Watch uses. Scheduled from JavaScript (src/lib/phoneAlerts.ts). No push,
/// no server.
final class PhoneAlerts: NSObject, UNUserNotificationCenterDelegate {
  static let shared = PhoneAlerts()
  static let idPrefix = "setvx.phone."

  struct Item: Decodable {
    let id: String
    let fireAtMs: Double
    let title: String
    let body: String
  }

  private var center: UNUserNotificationCenter { .current() }

  /// Shows SetVX alerts with sound while the app is open too (booth mode).
  func installDelegate() {
    if center.delegate == nil { center.delegate = self }
  }

  func requestPermission(_ done: @escaping (Bool) -> Void) {
    center.requestAuthorization(options: [.alert, .sound]) { granted, _ in done(granted) }
  }

  func permissionStatus(_ done: @escaping (String) -> Void) {
    center.getNotificationSettings { s in
      switch s.authorizationStatus {
      case .authorized, .provisional, .ephemeral: done("granted")
      case .denied: done("denied")
      default: done("undetermined")
      }
    }
  }

  /// Replaces every pending SetVX iPhone alert with `items` (JSON array).
  func replaceAll(json: String) {
    let items = (try? JSONDecoder().decode([Item].self, from: Data(json.utf8))) ?? []
    center.getPendingNotificationRequests { [weak self] pending in
      guard let self else { return }
      let old = pending.map(\.identifier).filter { $0.hasPrefix(Self.idPrefix) }
      self.center.removePendingNotificationRequests(withIdentifiers: old)
      let now = Date().timeIntervalSince1970
      for item in items.prefix(60) {
        let interval = item.fireAtMs / 1000 - now
        guard interval > 1 else { continue }
        let content = UNMutableNotificationContent()
        content.title = item.title
        content.body = item.body
        content.sound = .default
        content.threadIdentifier = "setvx.timer"
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: interval, repeats: false)
        self.center.add(UNNotificationRequest(identifier: Self.idPrefix + item.id, content: content, trigger: trigger))
      }
    }
  }

  /// Alert sound + vibration now (test button). Follows the ring/silent switch.
  func playSound(kind: String) {
    AudioServicesPlayAlertSound(kind == "preStart" ? 1005 : 1007)
  }

  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    completionHandler([.banner, .list, .sound])
  }
}
