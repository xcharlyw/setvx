import Foundation

// Swift twin of src/domain/color.ts — checked against test-vectors/colors.json.
// Change both together.

struct TimerColorPreset: Equatable {
  var id: String
  var name: String
  var hex: String
}

enum TimerColors {
  static let presets: [TimerColorPreset] = [
    TimerColorPreset(id: "red", name: "Red", hex: "#FF3B30"),
    // SoulVX lime — exact value from the SoulVX theme.
    TimerColorPreset(id: "lime", name: "SoulVX Lime", hex: "#D4FF1A"),
    TimerColorPreset(id: "white", name: "White", hex: "#FFFFFF"),
    TimerColorPreset(id: "lightBlue", name: "Light Blue", hex: "#5AC8FA"),
    TimerColorPreset(id: "amber", name: "Amber", hex: "#FFB000"),
    TimerColorPreset(id: "pink", name: "Pink", hex: "#FF5FA2"),
    TimerColorPreset(id: "purple", name: "Purple", hex: "#B05CFF"),
  ]
  static let defaultHex = "#FF3B30"

  static let dimFactor = 0.4
  static let unlitFactor = 0.14
  static let labelFactor = 0.75
  static let trackFactor = 0.22

  static let minContrast = 3.0
  static let warnContrast = 4.5
}

struct RGB: Equatable {
  var r: Double
  var g: Double
  var b: Double

  init(r: Double, g: Double, b: Double) {
    self.r = r
    self.g = g
    self.b = b
  }

  init?(hex: String) {
    var s = hex.trimmingCharacters(in: .whitespaces)
    if s.hasPrefix("#") { s.removeFirst() }
    guard s.count == 6, let n = UInt32(s, radix: 16) else { return nil }
    r = Double((n >> 16) & 0xFF)
    g = Double((n >> 8) & 0xFF)
    b = Double(n & 0xFF)
  }

  var hex: String {
    func c(_ v: Double) -> String {
      let i = Int(min(255, max(0, v)).rounded())
      let h = String(i, radix: 16, uppercase: true)
      return h.count == 1 ? "0" + h : h
    }
    return "#" + c(r) + c(g) + c(b)
  }

  func scaled(_ f: Double) -> RGB {
    return RGB(r: r * f, g: g * f, b: b * f)
  }

  /// WCAG relative luminance.
  var luminance: Double {
    func ch(_ v: Double) -> Double {
      let s = v / 255
      return s <= 0.03928 ? s / 12.92 : pow((s + 0.055) / 1.055, 2.4)
    }
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)
  }

  var contrastOnBlack: Double { (luminance + 0.05) / 0.05 }
}

enum ColorCheck: String {
  case ok
  case warn
  case tooDark
}

func checkColor(_ hex: String) -> ColorCheck {
  guard let rgb = RGB(hex: hex) else { return .tooDark }
  let c = rgb.contrastOnBlack
  if c < TimerColors.minContrast { return .tooDark }
  if c < TimerColors.warnContrast { return .warn }
  return .ok
}

struct TimerPalette: Equatable {
  var full: String
  var dim: String
  var unlit: String
  var label: String
  var track: String
  var background: String

  init(hex: String) {
    let rgb = RGB(hex: hex) ?? RGB(hex: TimerColors.defaultHex)!
    full = rgb.hex
    dim = rgb.scaled(TimerColors.dimFactor).hex
    unlit = rgb.scaled(TimerColors.unlitFactor).hex
    label = rgb.scaled(TimerColors.labelFactor).hex
    track = rgb.scaled(TimerColors.trackFactor).hex
    background = "#000000"
  }
}
