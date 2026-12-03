import SwiftUI

/// The big DSEG7 digits: faint unlit segments ("88:88" / "8:88:88") behind
/// the lit digits. Both strings have the same glyph count and DSEG7 is
/// monospaced (blank "!" = digit width), so digit positions never move.
struct SegmentDisplay: View {
  let digits: String
  let backdrop: String
  let litColor: Color
  let unlitColor: Color
  let width: CGFloat

  /// DSEG7 advance widths in em: digit/blank 0.816, colon 0.2.
  static func emWidth(_ s: String) -> CGFloat {
    s.reduce(0) { $0 + ($1 == ":" ? 0.2 : 0.816) }
  }

  var fontSize: CGFloat {
    width / Self.emWidth(backdrop)
  }

  var body: some View {
    ZStack {
      Text(backdrop).foregroundColor(unlitColor)
      Text(digits).foregroundColor(litColor)
    }
    .font(SegmentFont.font(size: fontSize))
    .lineLimit(1)
    .fixedSize()
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(digits.replacingOccurrences(of: "!", with: ""))
  }
}
