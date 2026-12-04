import SwiftUI

struct HomeView: View {
  @EnvironmentObject private var store: TimerStore
  private let fontOK = SegmentFont.isAvailable

  private var versionText: String {
    let info = Bundle.main.infoDictionary
    let version = info?["CFBundleShortVersionString"] as? String ?? "?"
    let build = info?["CFBundleVersion"] as? String ?? "?"
    return "SetVX \(version) (\(build))"
  }

  var body: some View {
    List {
      if !fontOK {
        Text("FONT MISSING: DSEG7 did not load")
          .font(.footnote.bold())
          .foregroundColor(.white)
          .listRowBackground(Color.red)
      }

      SyncBanner()
        .listRowBackground(Color.clear)

      if let gig = store.syncedGig, gig.plannedStartMs + gig.durationMs > Date().epochMs {
        Section("Gig from iPhone") {
          Button {
            store.openSyncedGig()
          } label: {
            VStack(alignment: .leading, spacing: 2) {
              Text(gig.title).font(.headline).foregroundColor(Color(hex: store.colorHex))
              Text(gigTimeText(gig)).font(.footnote).foregroundColor(.secondary)
              if !gig.tracks.isEmpty {
                Text("\(gig.tracks.count) tracks").font(.footnote).foregroundColor(.secondary)
              }
            }
          }
        }
      }

      Section("Quick timer") {
        ForEach([60, 90, 120], id: \.self) { minutes in
          Button {
            store.startQuick(minutes: minutes)
          } label: {
            HStack {
              Text("\(minutes)")
                .font(SegmentFont.font(size: 22))
                .foregroundColor(Color(hex: store.colorHex))
              Text("min").foregroundColor(.secondary)
            }
          }
        }
        NavigationLink("Custom…") { CustomDurationView() }
      }

      Section("Settings") {
        NavigationLink {
          ColorPickerView()
        } label: {
          HStack {
            Circle().fill(Color(hex: store.colorHex)).frame(width: 14, height: 14)
            Text("Timer color")
          }
        }
        NavigationLink("Test vibration") { TestVibrationView() }
      }

      Section {
        Button("Test gig (starts in 11 min)") { store.startTestGig() }
      } header: {
        Text("Testing")
      } footer: {
        Text("Send real gigs from the iPhone (gig › Send to Watch). The test gig fires \"set starts soon\" after 1 min, then a 15-min set.")
      }

      Text(versionText)
        .font(.footnote)
        .foregroundColor(.secondary)
        .listRowBackground(Color.clear)
    }
    .navigationTitle("SetVX")
  }
}

/// "Sat 23:30 · 90 min" in venue time (plus watch time when different).
func gigTimeText(_ gig: SyncGig) -> String {
  let date = Date(epochMs: gig.plannedStartMs)
  let venue = DateFormatter()
  venue.dateFormat = "EEE d MMM HH:mm"
  venue.timeZone = TimeZone(identifier: gig.zone) ?? .current
  var text = "\(venue.string(from: date)) · \(gig.durationMs / TimerConst.minuteMs) min"
  if let zone = TimeZone(identifier: gig.zone), zone.secondsFromGMT(for: date) != TimeZone.current.secondsFromGMT(for: date) {
    let local = DateFormatter()
    local.dateFormat = "HH:mm"
    text += " (here \(local.string(from: date)))"
  }
  return text
}

struct CustomDurationView: View {
  @EnvironmentObject private var store: TimerStore
  @State private var hours = 1
  @State private var minutes = 15

  var body: some View {
    VStack(spacing: 6) {
      HStack(spacing: 4) {
        Picker("Hours", selection: $hours) {
          ForEach(0..<10, id: \.self) { Text("\($0) h").tag($0) }
        }
        Picker("Minutes", selection: $minutes) {
          ForEach(0..<60, id: \.self) { Text("\($0) m").tag($0) }
        }
      }
      .pickerStyle(.wheel)
      .frame(height: 90)

      Button("Start") {
        store.startQuick(minutes: hours * 60 + minutes)
      }
      .disabled(hours * 60 + minutes < 1)
      .tint(Color(hex: store.colorHex))
    }
    .navigationTitle("Custom")
  }
}

struct ColorPickerView: View {
  @EnvironmentObject private var store: TimerStore

  var body: some View {
    List {
      ForEach(TimerColors.presets, id: \.id) { preset in
        Button {
          store.colorHex = preset.hex
        } label: {
          HStack {
            Text("88")
              .font(SegmentFont.font(size: 20))
              .foregroundColor(Color(hex: preset.hex))
            Text(preset.name)
            Spacer()
            if store.colorHex.uppercased() == preset.hex.uppercased() {
              Image(systemName: "checkmark").foregroundColor(Color(hex: preset.hex))
            }
          }
        }
      }
      Text("Custom colors are picked on the iPhone.")
        .font(.footnote)
        .foregroundColor(.secondary)
        .listRowBackground(Color.clear)
    }
    .navigationTitle("Timer color")
  }
}

struct TestVibrationView: View {
  @EnvironmentObject private var store: TimerStore
  @State private var step = ""

  var body: some View {
    VStack(spacing: 10) {
      Text(step.isEmpty ? "Plays both alert patterns" : step)
        .font(.headline)
        .foregroundColor(step.isEmpty ? .secondary : Color(hex: store.colorHex))
        .multilineTextAlignment(.center)
        .frame(minHeight: 44)
      Button(store.isPlayingTest ? "Playing…" : "Play") {
        store.playTestVibration { step = $0 }
      }
      .disabled(store.isPlayingTest)
      .tint(Color(hex: store.colorHex))
      Text("1: set starts soon (da-da … da-da)\n2: time left (buzz buzz buzz)")
        .font(.footnote)
        .foregroundColor(.secondary)
        .multilineTextAlignment(.center)
    }
    .navigationTitle("Test vibration")
  }
}
