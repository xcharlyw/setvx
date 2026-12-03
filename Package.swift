// swift-tools-version:5.9
// Only for testing the watch's Foundation-only core (targets/watch/Core) with
// `swift test` in CI, against the same golden vectors as the TypeScript
// domain. The watch app itself is built by Xcode/EAS, not by this package.
import PackageDescription

let package = Package(
  name: "SetVXCore",
  platforms: [.macOS(.v13)],
  targets: [
    .target(name: "SetVXCore", path: "targets/watch/Core"),
    .testTarget(name: "SetVXCoreTests", dependencies: ["SetVXCore"], path: "swift-tests"),
  ]
)
