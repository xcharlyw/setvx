import Security
import SwiftUI
import WidgetKit

// Watch-face complication: the countdown on the watch face, tap to open
// SetVX. The watch app writes a snapshot into a shared keychain item and
// reloads the timeline on every change (start, ±5, late start, stop, sync).
// Between reloads the digits run by themselves (Text(timerInterval:)).

/// Copy of ComplicationData.Snapshot in the watch app — keep in step.
struct ComplicationSnapshot: Codable {
  var title: String
  var kind: String
  var startMs: Int64?
  var endMs: Int64?
  var stoppedAtMs: Int64?
  var hourLayout: Bool
  var colorHex: String
  var nextTitle: String?
  var nextStartMs: Int64?

  static func load() -> ComplicationSnapshot? {
    guard let data = SharedSnapshotStore.load() else { return nil }
    return try? JSONDecoder().decode(ComplicationSnapshot.self, from: data)
  }

  static let sample = ComplicationSnapshot(
    title: "TRESOR", kind: "gig",
    startMs: Int64(Date().timeIntervalSince1970 * 1000) - 600_000,
    endMs: Int64(Date().timeIntervalSince1970 * 1000) + 4_800_000,
    stoppedAtMs: nil, hourLayout: true, colorHex: "#FF3B30", nextTitle: nil, nextStartMs: nil)
}

enum ComplicationPhase {
  case idle, upcoming, running, overtime, stopped
}

struct ComplicationEntry: TimelineEntry {
  let date: Date
  let snapshot: ComplicationSnapshot?
  let phase: ComplicationPhase
}

private func date(_ ms: Int64) -> Date {
  Date(timeIntervalSince1970: Double(ms) / 1000)
}

struct ComplicationProvider: TimelineProvider {
  func placeholder(in context: Context) -> ComplicationEntry {
    ComplicationEntry(date: Date(), snapshot: .sample, phase: .running)
  }

  func getSnapshot(in context: Context, completion: @escaping (ComplicationEntry) -> Void) {
    if context.isPreview {
      completion(placeholder(in: context))
    } else {
      completion(Self.entries(now: Date()).first!)
    }
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<ComplicationEntry>) -> Void) {
    completion(Timeline(entries: Self.entries(now: Date()), policy: .never))
  }

  /// One entry per phase change: now, the start, the end.
  static func entries(now: Date) -> [ComplicationEntry] {
    guard let snap = ComplicationSnapshot.load(), snap.kind != "none",
      let startMs = snap.startMs, let endMs = snap.endMs
    else {
      return [ComplicationEntry(date: now, snapshot: ComplicationSnapshot.load(), phase: .idle)]
    }
    if snap.stoppedAtMs != nil {
      return [ComplicationEntry(date: now, snapshot: snap, phase: .stopped)]
    }
    let start = date(startMs)
    let end = date(endMs)
    var entries: [ComplicationEntry] = []
    if now < start {
      entries.append(ComplicationEntry(date: now, snapshot: snap, phase: .upcoming))
      entries.append(ComplicationEntry(date: start, snapshot: snap, phase: .running))
      entries.append(ComplicationEntry(date: end, snapshot: snap, phase: .overtime))
    } else if now < end {
      entries.append(ComplicationEntry(date: now, snapshot: snap, phase: .running))
      entries.append(ComplicationEntry(date: end, snapshot: snap, phase: .overtime))
    } else {
      entries.append(ComplicationEntry(date: now, snapshot: snap, phase: .overtime))
    }
    return entries
  }
}

private func color(_ hex: String) -> Color {
  var s = hex.trimmingCharacters(in: .whitespaces)
  if s.hasPrefix("#") { s.removeFirst() }
  guard s.count == 6, let n = UInt32(s, radix: 16) else { return .red }
  return Color(red: Double((n >> 16) & 0xFF) / 255, green: Double((n >> 8) & 0xFF) / 255, blue: Double(n & 0xFF) / 255)
}

private func segment(_ size: CGFloat) -> Font {
  .custom("DSEG7Classic-Bold", fixedSize: size)
}

private func clock(_ d: Date) -> String {
  d.formatted(date: .omitted, time: .shortened)
}

/// The live time text for a phase (counts by itself on the watch face).
@ViewBuilder
private func timerText(_ entry: ComplicationEntry) -> some View {
  if let snap = entry.snapshot, let s = snap.startMs, let e = snap.endMs {
    switch entry.phase {
    case .upcoming:
      Text(timerInterval: entry.date...date(s), countsDown: true)
    case .running:
      Text(timerInterval: date(s)...date(e), countsDown: true)
    case .overtime:
      Text(date(e), style: .timer)
    case .stopped:
      Text("STOP")
    case .idle:
      Text("")
    }
  } else {
    Text("")
  }
}

private func label(_ entry: ComplicationEntry) -> String {
  switch entry.phase {
  case .upcoming: return "STARTS IN"
  case .running: return (entry.snapshot?.title ?? "SET").uppercased()
  case .overtime: return "+ OVERTIME"
  case .stopped: return "STOPPED"
  case .idle: return "SETVX"
  }
}

struct ComplicationView: View {
  @Environment(\.widgetFamily) private var family
  let entry: ComplicationEntry

  private var tint: Color { color(entry.snapshot?.colorHex ?? "#FF3B30") }

  var body: some View {
    content
      .containerBackground(for: .widget) { Color.black }
  }

  @ViewBuilder
  private var content: some View {
    switch family {
    case .accessoryRectangular: rectangular
    case .accessoryInline: inline
    case .accessoryCorner: corner
    default: circular
    }
  }

  // Rectangular: label, big digits, end time.
  @ViewBuilder
  private var rectangular: some View {
    if entry.phase == .idle {
      VStack(alignment: .leading, spacing: 1) {
        Text("SetVX").font(.headline).foregroundColor(tint).widgetAccentable()
        if let next = entry.snapshot?.nextTitle, let ms = entry.snapshot?.nextStartMs, date(ms) > entry.date {
          Text(next).font(.footnote).lineLimit(1)
          Text(date(ms).formatted(.dateTime.weekday(.abbreviated).hour().minute())).font(.footnote).foregroundColor(.secondary)
        } else {
          Text("Tap to start a timer").font(.footnote).foregroundColor(.secondary)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    } else {
      VStack(alignment: .leading, spacing: 1) {
        Text(label(entry))
          .font(.system(size: 12, weight: .semibold))
          .foregroundColor(tint.opacity(0.8))
          .lineLimit(1)
        timerText(entry)
          .font(segment(24))
          .foregroundColor(tint)
          .lineLimit(1)
          .minimumScaleFactor(0.6)
          .widgetAccentable()
        if let e = entry.snapshot?.endMs {
          Text("ENDS \(clock(date(e)))")
            .font(.system(size: 11, weight: .medium))
            .foregroundColor(tint.opacity(0.8))
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }

  @ViewBuilder
  private var circular: some View {
    if entry.phase == .idle || entry.phase == .stopped {
      ZStack {
        AccessoryWidgetBackground()
        Text(entry.phase == .stopped ? "STOP" : "VX")
          .font(.system(size: 16, weight: .heavy))
          .foregroundColor(tint)
          .widgetAccentable()
      }
    } else if entry.phase == .running, let s = entry.snapshot?.startMs, let e = entry.snapshot?.endMs {
      ProgressView(timerInterval: date(s)...date(e), countsDown: true) {
        Text("")
      } currentValueLabel: {
        Text(timerInterval: date(s)...date(e), countsDown: true)
          .font(.system(size: 11, weight: .semibold).monospacedDigit())
      }
      .progressViewStyle(.circular)
      .tint(tint)
      .widgetAccentable()
    } else {
      ZStack {
        AccessoryWidgetBackground()
        VStack(spacing: 0) {
          Text(entry.phase == .overtime ? "+" : "IN").font(.system(size: 9, weight: .bold))
          timerText(entry)
            .font(.system(size: 11, weight: .semibold).monospacedDigit())
            .multilineTextAlignment(.center)
        }
        .foregroundColor(tint)
        .widgetAccentable()
      }
    }
  }

  @ViewBuilder
  private var inline: some View {
    if entry.phase == .idle {
      Text("SetVX")
    } else {
      HStack(spacing: 4) {
        Text(entry.phase == .overtime ? "+" : (entry.snapshot?.title ?? "SetVX"))
        timerText(entry)
      }
    }
  }

  @ViewBuilder
  private var corner: some View {
    if entry.phase == .running, let s = entry.snapshot?.startMs, let e = entry.snapshot?.endMs {
      Text(timerInterval: date(s)...date(e), countsDown: true)
        .font(.system(size: 14, weight: .semibold).monospacedDigit())
        .foregroundColor(tint)
        .widgetCurvesContent()
        .widgetLabel {
          ProgressView(timerInterval: date(s)...date(e), countsDown: true)
            .tint(tint)
        }
    } else if entry.phase == .idle {
      Text("VX")
        .font(.system(size: 16, weight: .heavy))
        .foregroundColor(tint)
        .widgetLabel { Text("SetVX") }
    } else {
      timerText(entry)
        .font(.system(size: 14, weight: .semibold).monospacedDigit())
        .foregroundColor(tint)
        .widgetLabel { Text(label(entry)) }
    }
  }
}

@main
struct SetVXComplication: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "SetVXComplication", provider: ComplicationProvider()) { entry in
      ComplicationView(entry: entry)
    }
    .configurationDisplayName("SetVX")
    .description("Your set countdown on the watch face. Tap to open SetVX.")
    .supportedFamilies([.accessoryRectangular, .accessoryCircular, .accessoryCorner, .accessoryInline])
  }
}

/// One small keychain item shared by the watch app and the complication
/// (keychain-access-groups entitlement; the default group is the shared one).
/// Same code in targets/watch/ComplicationData.swift and
/// targets/watch-widget/SetVXComplication.swift — keep in step.
enum SharedSnapshotStore {
  static let service = "app.soulvx.setvx.complication"
  static let account = "snapshot"

  private static var query: [String: Any] {
    [kSecClass as String: kSecClassGenericPassword,
     kSecAttrService as String: service,
     kSecAttrAccount as String: account]
  }

  static func load() -> Data? {
    var q = query
    q[kSecReturnData as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    var out: AnyObject?
    guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess else { return nil }
    return out as? Data
  }

  static func save(_ data: Data) {
    let attrs: [String: Any] = [kSecValueData as String: data,
                                kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock]
    if SecItemUpdate(query as CFDictionary, attrs as CFDictionary) == errSecItemNotFound {
      var add = query
      add.merge(attrs) { _, new in new }
      SecItemAdd(add as CFDictionary, nil)
    }
  }
}
