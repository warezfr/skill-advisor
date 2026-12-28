import SkillAdvisorKit
import SwiftUI

struct RootView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var motion = MascotMotion()
    @State private var windowSize = CGSize.zero

    var body: some View {
        ZStack(alignment: .topLeading) {
            // Vert quand tout est en ordre, jaune sinon.
            (calm ? Color.pageCalm : .page).ignoresSafeArea()
            if let wizard = model.wizard { WizardView(wizard: wizard, motion: motion) } else {
                HStack(spacing: 0) {
                    // Les boutons de la fenêtre restent au-dessus du dock.
                    Dock().padding(.leading, 14).padding(.top, 44).padding(.bottom, 16)
                    screen.frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            Confetti(cheers: model.cheers)
        }
        .ignoresSafeArea()
        .animation(still ? nil : .easeInOut(duration: 0.7), value: calm)
        .onGeometryChange(for: CGSize.self, of: \.size) { size in windowSize = size }
        .onContinuousHover(coordinateSpace: .local) { phase in
            guard case .active(let p) = phase, windowSize.width > 0 else { motion.pointer = .zero; return }
            // Les yeux suivent le pointeur depuis le visage, en haut à gauche de la fenêtre.
            motion.pointer = CGPoint(x: max(-1, min(1, (p.x / windowSize.width - 0.3) * 2)), y: max(-1, min(1, (p.y / windowSize.height - 0.4) * 2)))
        }
    }

    @ViewBuilder private var screen: some View {
        if model.phase != .ready { MachineView(motion: motion) } else {
            switch model.screen {
            case .machine: MachineView(motion: motion)
            case .advice: AdviceView()
            case .search: SearchView()
            case .skills: SkillsView()
            case .mcp: McpView()
            case .plugins: PluginsView()
            case .agents: AgentsView()
            case .backups: BackupsView()
            case .settings: SettingsView()
            case .news: NewsView()
            }
        }
    }

    private var calm: Bool { if let wizard = model.wizard { return wizard.step == .summary }; return model.phase == .ready && model.pending == 0 && !model.state.mine.isEmpty }
}

/// Le dock : le visage de la machine, les neuf écrans, et le passage clair ou sombre.
struct Dock: View {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.colorScheme) private var scheme
    @Namespace private var space

    var body: some View {
        VStack(spacing: 2) {
            MiniFace(mood: model.mood).padding(.top, 14).padding(.bottom, 8)
            ForEach(AppModel.Screen.docked) { item($0) }
            Spacer(minLength: 4)
            Button {
                model.look = scheme == .dark ? .light : .dark
            } label: {
                Image(systemName: scheme == .dark ? "sun.max" : "moon").font(.system(size: 14, weight: .medium)).foregroundStyle(.white)
                    .frame(width: 34, height: 34).background(Color.dockSoft, in: .circle).contentShape(.circle)
            }
            .buttonStyle(.plain)
            .help(scheme == .dark ? tr("Passer en clair") : tr("Passer en sombre"))
            .accessibilityLabel(scheme == .dark ? tr("Passer en clair") : tr("Passer en sombre"))
            .padding(.bottom, 12)
        }
        .frame(width: 80)
        .background(Color.dock, in: .rect(cornerRadius: 26, style: .continuous))
        .disabled(model.phase != .ready)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(tr("Écrans"))
    }

    private func item(_ screen: AppModel.Screen) -> some View {
        let on = model.screen == screen || (screen == .machine && model.screen == .news)
        return Button {
            withAnimation(still ? nil : .spring(duration: 0.35, bounce: 0.2)) { model.screen = screen }
        } label: {
            VStack(spacing: 3) {
                Image(systemName: screen.symbol).font(.system(size: 16, weight: .medium)).frame(height: 19)
                Text(screen.short).font(.title(11.5)).lineLimit(1).minimumScaleFactor(0.85)
            }
            .foregroundStyle(on ? Color.night : .white)
            .frame(maxWidth: .infinity, minHeight: 40, maxHeight: 54)
            .background { if on { RoundedRectangle(cornerRadius: 17, style: .continuous).fill(Color.butter).matchedGeometryEffect(id: "dock", in: space) } }
            .overlay(alignment: .top) {
                if screen == .machine, model.pending > 0 {
                    Text(model.pending, format: .number).font(.title(11)).monospacedDigit().foregroundStyle(.white)
                        .padding(.horizontal, 5).frame(minWidth: 17, minHeight: 17).background(Color.alarm, in: .capsule).offset(x: 14, y: 2)
                }
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .padding(.horizontal, 7)
        .help(screen.title)
        .accessibilityLabel(screen == .machine && model.pending > 0 ? tr("\(screen.title), \(model.pending.of("point", "points")) à voir") : screen.title)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// Le visage de la mascotte, en petit : son humeur se lit depuis tous les écrans.
struct MiniFace: View {
    var mood: Mood
    var body: some View {
        Canvas { ctx, size in
            ctx.fill(Path(roundedRect: CGRect(origin: .zero, size: size), cornerRadius: 11, style: .continuous), with: .color(.white))
            for x in [0.33, 0.67] { ctx.fill(Path(ellipseIn: CGRect(x: size.width * x - 2.5, y: 9, width: 5, height: 6.5)), with: .color(.night)) }
            let bend: Double = switch mood {
            case .happy: 7
            case .relieved: 4
            case .neutral, .thinking: 0
            case .sad: -4
            case .worried: -7
            }
            ctx.stroke(Path { p in
                p.move(to: CGPoint(x: size.width * 0.38, y: 20)); p.addQuadCurve(to: CGPoint(x: size.width * 0.62, y: 20), control: CGPoint(x: size.width / 2, y: 20 + bend))
            }, with: .color(.night), style: StrokeStyle(lineWidth: 2, lineCap: .round))
        }
        .frame(width: 42, height: 30)
        .accessibilityElement().accessibilityLabel(tr("Mascotte, \(mood.spoken)"))
    }
}
