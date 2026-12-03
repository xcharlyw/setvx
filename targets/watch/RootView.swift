import SwiftUI

struct RootView: View {
  @EnvironmentObject private var store: TimerStore

  var body: some View {
    if store.run != nil {
      TimerPager()
    } else {
      NavigationStack {
        HomeView()
      }
    }
  }
}
