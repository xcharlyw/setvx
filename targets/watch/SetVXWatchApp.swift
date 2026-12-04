import SwiftUI
import UserNotifications
import WatchKit

@main
struct SetVXWatchApp: App {
  @WKApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
  @StateObject private var store = TimerStore.shared
  @Environment(\.scenePhase) private var scenePhase

  var body: some Scene {
    WindowGroup {
      RootView()
        .environmentObject(store)
    }
    .onChange(of: scenePhase) { _, phase in
      store.setActive(phase == .active)
    }
  }
}

final class AppDelegate: NSObject, WKApplicationDelegate, UNUserNotificationCenterDelegate {
  func applicationDidFinishLaunching() {
    UNUserNotificationCenter.current().delegate = self
    NotificationScheduler.requestAuthorization()
    WatchSync.shared.activate()
  }

  /// While SetVX is on screen, the app plays its own haptic patterns
  /// (TimerStore.tick), so the system banner and sound are suppressed to
  /// avoid a double alert.
  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    completionHandler([])
  }
}
