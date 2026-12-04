import Foundation
import WatchConnectivity

/// Watch side of WatchConnectivity. Receives the iPhone's state (gig, track
/// plan, live state, timer color) as the application context and reports
/// the watch's live state back with user-info transfers. No App Groups are
/// involved in the iPhone ↔ Watch link.
final class WatchSync: NSObject, WCSessionDelegate {
  static let shared = WatchSync()

  func activate() {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    if session.delegate == nil { session.delegate = self }
    if session.activationState != .activated { session.activate() }
  }

  /// Queues the watch's state for the iPhone; older queued states are
  /// dropped because only the latest matters.
  func send(_ state: WatchState) {
    guard WCSession.isSupported(), WCSession.default.activationState == .activated,
      let data = try? JSONEncoder().encode(state), let json = String(data: data, encoding: .utf8)
    else { return }
    let session = WCSession.default
    session.outstandingUserInfoTransfers.forEach { $0.cancel() }
    session.transferUserInfo(["w": json])
  }

  private func handle(_ context: [String: Any]) {
    guard let json = context["p"] as? String, let data = json.data(using: .utf8),
      let state = try? JSONDecoder().decode(PhoneState.self, from: data), state.v == 1
    else { return }
    Task { @MainActor in TimerStore.shared.applyPhoneState(state) }
  }

  // MARK: WCSessionDelegate

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    guard activationState == .activated else { return }
    // Catch up on a context that arrived while SetVX was not running.
    if !session.receivedApplicationContext.isEmpty { handle(session.receivedApplicationContext) }
    Task { @MainActor in TimerStore.shared.reportState() }
  }

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    handle(applicationContext)
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
    guard let json = message["m"] as? String, let data = json.data(using: .utf8),
      let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    else {
      replyHandler(["r": "{\"ok\":false}"])
      return
    }
    if obj["type"] as? String == "testVibration" {
      Task { @MainActor in TimerStore.shared.playTestVibration { _ in } }
      replyHandler(["r": "{\"ok\":true}"])
    } else {
      replyHandler(["r": "{\"ok\":false}"])
    }
  }
}
