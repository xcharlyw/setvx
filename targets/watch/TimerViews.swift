import SwiftUI

/// Page 1: the big countdown. Page 2: current/next track (gigs with a
/// plan). Last page: controls (kept off the countdown page so a stray tap on
/// the timer can never change it).
struct TimerPager: View {
  @EnvironmentObject private var store: TimerStore

  var body: some View {
    if let run = store.run {
      TabView {
        CountdownView(run: run)
        if !store.tracks.isEmpty {
          TrackPage()
        }
        ControlsView(run: run)
      }
      .tabViewStyle(.verticalPage)
    }
  }
}

// MARK: - Tracks

/// Current and next track of the gig's plan, advanced by hand.
struct TrackPage: View {
  @EnvironmentObject private var store: TimerStore

  var body: some View {
    let tracks = store.tracks
    let colors = store.palette
    let i = min(store.trackIndex, max(0, tracks.count - 1))
    VStack(alignment: .leading, spacing: 4) {
      Text("NOW \(i + 1)/\(tracks.count)")
        .font(.system(size: 12, weight: .semibold))
        .foregroundColor(colors.label)
      if tracks.indices.contains(i) {
        let t = tracks[i]
        Text(t.t)
          .font(.system(size: 17, weight: .bold))
          .foregroundColor(colors.full)
          .lineLimit(2)
          .minimumScaleFactor(0.8)
        if !t.a.isEmpty {
          Text(t.a).font(.system(size: 13)).foregroundColor(.white).lineLimit(1)
        }
        Text(trackDetail(t))
          .font(.system(size: 12, weight: .medium))
          .foregroundColor(colors.label)
          .lineLimit(1)
      }
      Spacer(minLength: 2)
      if tracks.indices.contains(i + 1) {
        let n = tracks[i + 1]
        Text("NEXT").font(.system(size: 11, weight: .semibold)).foregroundColor(colors.label)
        Text(n.a.isEmpty ? n.t : "\(n.t) · \(n.a)")
          .font(.system(size: 13, weight: .medium))
          .foregroundColor(.white.opacity(0.8))
          .lineLimit(1)
      } else {
        Text("LAST TRACK").font(.system(size: 11, weight: .semibold)).foregroundColor(colors.label)
      }
      HStack(spacing: 6) {
        Button {
          store.previousTrack()
        } label: {
          Image(systemName: "chevron.left").frame(maxWidth: .infinity)
        }
        .disabled(i == 0)
        Button {
          store.nextTrack()
        } label: {
          Text("Next").bold().frame(maxWidth: .infinity)
        }
        .tint(colors.full)
        .disabled(i >= tracks.count - 1)
      }
    }
    .padding(.horizontal, 4)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .background(Color.black.ignoresSafeArea())
  }
}

func trackDetail(_ t: SyncTrack) -> String {
  var parts: [String] = []
  if let bpm = t.bpm { parts.append("\(Int(bpm.rounded())) BPM") }
  if let key = t.key, !key.isEmpty { parts.append(key) }
  if let d = t.d { parts.append(String(format: "%d:%02d", d / 60, d % 60)) }
  return parts.joined(separator: " · ")
}

/// Sync messages and the "new gig from iPhone" offer, shown on the
/// controls page and the home screen.
struct SyncBanner: View {
  @EnvironmentObject private var store: TimerStore
  @State private var confirmSwitch = false

  var body: some View {
    VStack(spacing: 6) {
      if let notice = store.syncNotice {
        Text(notice)
          .font(.footnote)
          .foregroundColor(Color(hex: store.colorHex))
          .multilineTextAlignment(.center)
      }
      if let pending = store.pendingGig {
        VStack(spacing: 4) {
          Text("iPhone sent \(pending.title)")
            .font(.footnote.bold())
            .multilineTextAlignment(.center)
          HStack(spacing: 6) {
            Button("Later") { store.dismissPendingGig() }
            Button("Switch") { confirmSwitch = true }
              .tint(Color(hex: store.colorHex))
          }
        }
        .confirmationDialog("End the current timer and switch to \(pending.title)?", isPresented: $confirmSwitch, titleVisibility: .visible) {
          Button("Switch", role: .destructive) { store.acceptPendingGig() }
          Button("Cancel", role: .cancel) {}
        }
      }
    }
  }
}

// MARK: - Countdown

struct CountdownView: View {
  @EnvironmentObject private var store: TimerStore
  @Environment(\.isLuminanceReduced) private var isLuminanceReduced
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  let run: TimerRun

  /// Ticks aligned to whole seconds (instants are whole seconds), so digit
  /// changes and the half-second blink land exactly on time.
  private static func alignedStart() -> Date {
    Date(timeIntervalSince1970: Date().timeIntervalSince1970.rounded(.down))
  }

  var body: some View {
    GeometryReader { geo in
      let colors = store.palette
      Group {
        if isLuminanceReduced {
          AlwaysOnCountdown(run: run, colors: colors, width: geo.size.width)
        } else {
          TimelineView(.periodic(from: Self.alignedStart(), by: 0.25)) { context in
            CountdownFace(
              run: run,
              display: run.display(at: context.date.epochMs, reduceMotion: reduceMotion),
              colors: colors,
              width: geo.size.width
            )
          }
        }
      }
      .frame(width: geo.size.width, height: geo.size.height)
    }
    .background(Color.black.ignoresSafeArea())
  }
}

func phaseLabel(_ run: TimerRun, _ phase: TimerPhase) -> String {
  switch phase {
  case .upcoming: return "STARTS IN"
  case .running: return (run.title ?? "SET").uppercased()
  case .overtime: return "OVERTIME"
  case .stopped: return "STOPPED"
  }
}

func clockText(_ ms: Int64) -> String {
  Date(epochMs: ms).formatted(date: .omitted, time: .shortened)
}

/// One fixed layout for every state: label row, digits, progress, end time.
/// Only colors change (full ↔ dim while blinking); nothing moves.
struct CountdownFace: View {
  let run: TimerRun
  let display: TimerDisplay
  let colors: TimerColorsSwiftUI
  let width: CGFloat

  var body: some View {
    VStack(spacing: 5) {
      HStack(spacing: 3) {
        // Small, separate overtime "+" — space is always reserved.
        Text("+")
          .font(.system(size: 16, weight: .heavy))
          .foregroundColor(colors.full)
          .opacity(display.overtime ? 1 : 0)
        Text(phaseLabel(run, display.phase))
          .font(.system(size: 13, weight: .semibold))
          .foregroundColor(colors.label)
          .lineLimit(1)
        Spacer(minLength: 0)
      }
      SegmentDisplay(
        digits: display.digits,
        backdrop: display.backdrop,
        litColor: display.dim ? colors.dim : colors.full,
        unlitColor: colors.unlit,
        width: width * 0.94
      )
      ProgressBar(progress: display.progress, fill: colors.full, track: colors.track)
        .frame(height: 3)
      Text("ENDS \(clockText(display.endMs))")
        .font(.system(size: 12, weight: .medium))
        .foregroundColor(colors.label)
        .lineLimit(1)
    }
    .padding(.horizontal, width * 0.03)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

struct ProgressBar: View {
  let progress: Double
  let fill: Color
  let track: Color

  var body: some View {
    GeometryReader { geo in
      ZStack(alignment: .leading) {
        Capsule().fill(track)
        Capsule().fill(fill).frame(width: geo.size.width * CGFloat(min(1, max(0, progress))))
      }
    }
  }
}

/// Always On (wrist down): watchOS refreshes this about once a minute, so
/// blinking can't run. Steady dimmed digits; the seconds come from the
/// system timer text (Text(timerInterval:)), set in DSEG7 and right-aligned
/// over the unlit segments, so the time stays correct.
/// Not testable on an Apple Watch SE (no Always On display).
struct AlwaysOnCountdown: View {
  let run: TimerRun
  let colors: TimerColorsSwiftUI
  let width: CGFloat

  var body: some View {
    TimelineView(.everyMinute) { context in
      let nowMs = context.date.epochMs
      let phase = run.phase(at: nowMs)
      let backdrop = run.usesHourLayout ? "8:88:88" : "88:88"
      let size = width * 0.94 / SegmentDisplay.emWidth(backdrop)
      VStack(spacing: 5) {
        HStack(spacing: 3) {
          Text("+")
            .font(.system(size: 16, weight: .heavy))
            .foregroundColor(colors.dim)
            .opacity(phase == .overtime ? 1 : 0)
          Text(phaseLabel(run, phase))
            .font(.system(size: 13, weight: .semibold))
            .foregroundColor(colors.dim)
          Spacer(minLength: 0)
        }
        ZStack(alignment: .trailing) {
          Text(backdrop).foregroundColor(colors.unlit)
          systemTimer(phase: phase, now: context.date).foregroundColor(colors.dim)
        }
        .font(SegmentFont.font(size: size))
        .lineLimit(1)
        .fixedSize()
        Text("ENDS \(clockText(run.endMs))")
          .font(.system(size: 12, weight: .medium))
          .foregroundColor(colors.dim)
      }
      .padding(.horizontal, width * 0.03)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }

  @ViewBuilder
  private func systemTimer(phase: TimerPhase, now: Date) -> some View {
    switch phase {
    case .upcoming:
      Text(timerInterval: now...Date(epochMs: run.effectiveStartMs), countsDown: true)
    case .running:
      Text(timerInterval: now...Date(epochMs: run.endMs), countsDown: true)
    case .overtime:
      Text(Date(epochMs: run.endMs), style: .timer)
    case .stopped:
      Text(run.display(at: now.epochMs, reduceMotion: true).digits)
    }
  }
}

// MARK: - Controls

struct ControlsView: View {
  @EnvironmentObject private var store: TimerStore
  let run: TimerRun
  @State private var confirmStop = false
  @State private var confirmLateStart = false

  private let step = TimerConst.adjustStepMs

  var body: some View {
    let colors = store.palette
    TimelineView(.periodic(from: .now, by: 1)) { context in
      let phase = run.phase(at: context.date.epochMs)
      ScrollView {
        VStack(spacing: 8) {
          SyncBanner()
          if phase != .stopped {
            HStack(spacing: 8) {
              HoldButton(title: "−5", tint: colors.full, enabled: store.canAdjust(-step)) {
                store.adjust(-step)
              }
              HoldButton(title: "+5", tint: colors.full, enabled: store.canAdjust(step)) {
                store.adjust(step)
              }
            }
            Text(phase == .upcoming ? "Hold: moves the end time" : "Hold to change")
              .font(.footnote)
              .foregroundColor(.secondary)
          }

          if let undo = store.undo {
            Button(undo.label) { store.undoLastAdjust() }
              .tint(colors.full)
          }

          if run.kind == .gig && phase != .stopped {
            Button(phase == .upcoming ? "Start now" : "Late start") {
              confirmLateStart = true
            }
          }

          if phase == .stopped {
            Button("Done") { store.finish() }
              .tint(colors.full)
          } else {
            HoldButton(title: "Stop", tint: .gray, enabled: true, duration: 1.0) {
              confirmStop = true
            }
            Text("Hold 1 s to stop")
              .font(.footnote)
              .foregroundColor(.secondary)
          }
        }
        .padding(.horizontal, 2)
      }
    }
    .confirmationDialog("End this set?", isPresented: $confirmStop, titleVisibility: .visible) {
      Button("End set", role: .destructive) { store.stop() }
      Button("Cancel", role: .cancel) {}
    }
    .confirmationDialog(
      "The set runs from now. Time-left alerts move with it.",
      isPresented: $confirmLateStart,
      titleVisibility: .visible
    ) {
      Button("Start now") { store.startNow() }
      Button("Cancel", role: .cancel) {}
    }
  }
}

/// Acts only after being held, to protect against accidental taps.
struct HoldButton: View {
  let title: String
  let tint: Color
  var enabled: Bool = true
  var duration: Double = 0.5
  let action: () -> Void
  @State private var pressing = false

  var body: some View {
    Text(title)
      .font(.system(size: 20, weight: .bold))
      .frame(maxWidth: .infinity, minHeight: 44)
      .foregroundColor(enabled ? .black : .gray)
      .background(
        RoundedRectangle(cornerRadius: 10)
          .fill(enabled ? tint.opacity(pressing ? 0.55 : 1) : Color.gray.opacity(0.25))
      )
      .onLongPressGesture(minimumDuration: duration, pressing: { pressing = $0 }) {
        if enabled { action() }
      }
      .accessibilityAddTraits(.isButton)
      .accessibilityAction {
        if enabled { action() }
      }
  }
}
