import SwiftUI
import UIKit

/// DSEG7 Classic Bold, bundled in this target and registered via UIAppFonts.
///
/// There is deliberately no silent fallback: `isAvailable` is checked at
/// launch and the UI shows a red "FONT MISSING" banner when the font did not
/// register, so a broken bundle is visible on the physical watch.
enum SegmentFont {
  static let postScriptName = "DSEG7Classic-Bold"

  static var isAvailable: Bool {
    UIFont(name: postScriptName, size: 12) != nil
  }

  static func font(size: CGFloat) -> Font {
    .custom(postScriptName, fixedSize: size)
  }
}
