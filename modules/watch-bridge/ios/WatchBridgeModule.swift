import ExpoModulesCore
import WatchConnectivity

/// SetVX ↔ Apple Watch over WatchConnectivity. No App Groups, no network:
/// the iPhone sends its state as the application context (latest wins,
/// delivered when the watch wakes); the watch answers with user-info
/// transfers (queued, in order). Test vibration uses a live message.
public class WatchBridgeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SetVXWatchBridge")

    Events("onStatus", "onWatchState")

    OnCreate {
      let session = WatchSessionBridge.shared
      session.onStatus = { [weak self] status in
        self?.sendEvent("onStatus", status)
      }
      session.onWatchState = { [weak self] json in
        self?.sendEvent("onWatchState", ["json": json])
      }
      session.activate()
      PhoneAlerts.shared.installDelegate()
    }

    /// iPhone set alerts (local notifications). See PhoneAlerts.swift.
    AsyncFunction("requestAlertPermission") { (promise: Promise) in
      PhoneAlerts.shared.requestPermission { promise.resolve($0) }
    }

    AsyncFunction("getAlertPermission") { (promise: Promise) in
      PhoneAlerts.shared.permissionStatus { promise.resolve($0) }
    }

    Function("scheduleAlerts") { (json: String) in
      PhoneAlerts.shared.replaceAll(json: json)
    }

    Function("playAlertSound") { (kind: String) in
      PhoneAlerts.shared.playSound(kind: kind)
    }

    Function("getStatus") { () -> [String: Any] in
      WatchSessionBridge.shared.status()
    }

    /// The last state the watch reported (JSON), also when it arrived while
    /// the app's JavaScript was not running.
    Function("getLastWatchState") { () -> String? in
      WatchSessionBridge.shared.lastWatchState
    }

    /// Replaces the application context. Returns { ok, reason? }.
    Function("sendState") { (json: String) -> [String: Any] in
      WatchSessionBridge.shared.sendState(json)
    }

    /// Live message; needs the watch app reachable (on screen or recently
    /// active). Resolves with the watch's reply (JSON).
    AsyncFunction("sendMessage") { (json: String, promise: Promise) in
      WatchSessionBridge.shared.sendMessage(json, promise: promise)
    }
  }
}

final class WatchSessionBridge: NSObject, WCSessionDelegate {
  static let shared = WatchSessionBridge()
  private static let lastStateKey = "setvx.watchBridge.lastWatchState"

  var onStatus: (([String: Any]) -> Void)?
  var onWatchState: ((String) -> Void)?

  private var session: WCSession? { WCSession.isSupported() ? WCSession.default : nil }

  var lastWatchState: String? {
    UserDefaults.standard.string(forKey: Self.lastStateKey)
  }

  func activate() {
    guard let session else { return }
    if session.delegate == nil { session.delegate = self }
    if session.activationState != .activated { session.activate() }
  }

  func status() -> [String: Any] {
    guard let session else {
      return ["supported": false, "activated": false, "paired": false, "installed": false, "reachable": false]
    }
    let activated = session.activationState == .activated
    return [
      "supported": true,
      "activated": activated,
      "paired": activated && session.isPaired,
      "installed": activated && session.isWatchAppInstalled,
      "reachable": activated && session.isReachable,
      "complicationEnabled": activated && session.isComplicationEnabled,
    ]
  }

  func sendState(_ json: String) -> [String: Any] {
    guard let session else { return ["ok": false, "reason": "unsupported"] }
    guard session.activationState == .activated else {
      activate()
      return ["ok": false, "reason": "notActivated"]
    }
    guard session.isPaired else { return ["ok": false, "reason": "notPaired"] }
    guard session.isWatchAppInstalled else { return ["ok": false, "reason": "notInstalled"] }
    do {
      try session.updateApplicationContext(["p": json])
      return ["ok": true]
    } catch {
      return ["ok": false, "reason": "error", "message": error.localizedDescription]
    }
  }

  func sendMessage(_ json: String, promise: Promise) {
    guard let session, session.activationState == .activated, session.isReachable else {
      promise.reject("E_NOT_REACHABLE", "Open SetVX on the watch and try again.")
      return
    }
    session.sendMessage(
      ["m": json],
      replyHandler: { reply in promise.resolve(reply["r"] as? String ?? "") },
      errorHandler: { error in promise.reject("E_WATCH", error.localizedDescription) }
    )
  }

  private func emitStatus() {
    onStatus?(status())
  }

  private func received(_ info: [String: Any]) {
    guard let json = info["w"] as? String else { return }
    UserDefaults.standard.set(json, forKey: Self.lastStateKey)
    onWatchState?(json)
  }

  // MARK: WCSessionDelegate

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    emitStatus()
  }

  func sessionDidBecomeInactive(_ session: WCSession) {
    emitStatus()
  }

  func sessionDidDeactivate(_ session: WCSession) {
    // The user switched to another watch: activate for the new one.
    session.activate()
    emitStatus()
  }

  func sessionWatchStateDidChange(_ session: WCSession) {
    emitStatus()
  }

  func sessionReachabilityDidChange(_ session: WCSession) {
    emitStatus()
  }

  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    received(userInfo)
  }

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    received(applicationContext)
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
    received(message)
    replyHandler([:])
  }
}
