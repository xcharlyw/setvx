import SwiftUI

extension Color {
  /// Colors on timer screens always come from TimerPalette (ColorCore.swift).
  init(hex: String) {
    let rgb = RGB(hex: hex) ?? RGB(r: 255, g: 59, b: 48)
    self.init(red: rgb.r / 255, green: rgb.g / 255, blue: rgb.b / 255)
  }
}

struct TimerColorsSwiftUI {
  let full: Color
  let dim: Color
  let unlit: Color
  let label: Color
  let track: Color

  init(hex: String) {
    let p = TimerPalette(hex: hex)
    full = Color(hex: p.full)
    dim = Color(hex: p.dim)
    unlit = Color(hex: p.unlit)
    label = Color(hex: p.label)
    track = Color(hex: p.track)
  }
}
