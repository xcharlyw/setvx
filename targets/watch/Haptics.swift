import WatchKit

/// The two alert patterns. They only play while SetVX is on screen; with the
/// screen off, the local notification's system haptic is used instead (a
/// watchOS limit: notifications can't carry a custom pattern).
enum AlertPattern {
  /// "Set starts soon": two quick double taps — da-da … da-da.
  case preStart
  /// "Time left": three strong buzzes — BUZZ … BUZZ … BUZZ.
  case timeLeft

  fileprivate var steps: [(WKHapticType, TimeInterval)] {
    switch self {
    case .preStart:
      return [(.start, 0.3), (.start, 1.0), (.start, 0.3), (.start, 0)]
    case .timeLeft:
      return [(.notification, 0.9), (.notification, 0.9), (.notification, 0)]
    }
  }
}

enum Haptics {
  @MainActor
  static func play(_ pattern: AlertPattern) async {
    for (type, pause) in pattern.steps {
      WKInterfaceDevice.current().play(type)
      if pause > 0 {
        try? await Task.sleep(nanoseconds: UInt64(pause * 1_000_000_000))
      }
    }
  }

  static func click() {
    WKInterfaceDevice.current().play(.click)
  }
}
