import SwiftUI

/// Step 2: the "empty" watch app. It proves the target builds, installs with
/// the iPhone app, and that DSEG7 loads on the physical watch. The big
/// countdown replaces this in step 3.
struct ContentView: View {
  private let lime = Color(red: 0xD4 / 255, green: 0xFF / 255, blue: 0x1A / 255)
  private let fontOK = SegmentFont.isAvailable

  private var versionText: String {
    let info = Bundle.main.infoDictionary
    let version = info?["CFBundleShortVersionString"] as? String ?? "?"
    let build = info?["CFBundleVersion"] as? String ?? "?"
    return "v\(version) (\(build))"
  }

  var body: some View {
    GeometryReader { geo in
      // "88:88" in DSEG7 is 3.464 em wide. 0.26 x width makes it ~90% of the
      // screen width on every case size (44 mm SE: 184 pt -> 48 pt font,
      // 166 pt of digits), leaving a margin instead of touching the bezel.
      let size = geo.size.width * 0.26
      VStack(spacing: 6) {
        Text("SetVX")
          .font(.headline)
          .foregroundStyle(lime)

        ZStack {
          Text("88:88")
            .foregroundStyle(lime.opacity(0.12))
          Text("12:34")
            .foregroundStyle(lime)
        }
        .font(SegmentFont.font(size: size))
        .lineLimit(1)
        .minimumScaleFactor(0.5)

        if fontOK {
          Text("Font: DSEG7 OK")
            .font(.footnote)
            .foregroundStyle(.secondary)
        } else {
          Text("FONT MISSING")
            .font(.footnote.bold())
            .foregroundStyle(.white)
            .padding(.horizontal, 6)
            .background(Color.red, in: Capsule())
        }

        Text(versionText)
          .font(.caption2)
          .foregroundStyle(.secondary)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
    .background(Color.black.ignoresSafeArea())
  }
}

#Preview {
  ContentView()
}
