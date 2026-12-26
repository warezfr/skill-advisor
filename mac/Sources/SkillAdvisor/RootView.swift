import SkillAdvisorKit
import SwiftUI

struct RootView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var motion = MascotMotion()

    var body: some View {
        ZStack(alignment: .topTrailing) {
            // Vert quand tout est en ordre, jaune sinon.
            (calm ? Color.mint : .butter).ignoresSafeArea()
            Group {
                switch model.phase {
                case .ready where model.screen == .skills: SkillsView()
                case .ready where model.screen == .backups: BackupsView()
                default: MachineView(motion: motion)
                }
            }
            .padding(.top, 70)
            Confetti(cheers: model.cheers)
            if model.phase == .ready { ScreenTabs().padding(.top, 16).padding(.trailing, 20) }
        }
        .ignoresSafeArea()
        .animation(still ? nil : .easeInOut(duration: 0.7), value: calm)
        .onGeometryChange(for: CGSize.self, of: \.size) { size in windowSize = size }
        .onContinuousHover(coordinateSpace: .local) { phase in
            guard case .active(let p) = phase, windowSize.width > 0 else { motion.pointer = .zero; return }
            // Les yeux suivent le pointeur depuis le visage, en haut à gauche de la fenêtre.
            motion.pointer = CGPoint(x: max(-1, min(1, (p.x / windowSize.width - 0.25) * 2)), y: max(-1, min(1, (p.y / windowSize.height - 0.4) * 2)))
        }
    }

    @State private var windowSize = CGSize.zero
    private var calm: Bool { model.phase == .ready && model.pending == 0 && !model.state.mine.isEmpty }
}

struct ScreenTabs: View {
    @Environment(AppModel.self) private var model
    @Namespace private var space
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        HStack(spacing: 4) {
            ForEach(AppModel.Screen.allCases) { screen in
                let on = model.screen == screen
                Button {
                    withAnimation(still ? nil : .spring(duration: 0.4, bounce: 0.25)) { model.screen = screen }
                } label: {
                    Text(screen.title)
                        .font(.round(15, .semibold))
                        .foregroundStyle(on ? .white : .ink)
                        .padding(.horizontal, 15)
                        .frame(height: 36)
                        .background { if on { Capsule().fill(Color.ink).matchedGeometryEffect(id: "tab", in: space) } }
                        .contentShape(.capsule)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }
}
