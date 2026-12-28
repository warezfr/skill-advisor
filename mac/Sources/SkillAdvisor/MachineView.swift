import SkillAdvisorKit
import SwiftUI

/// Écran principal : la mascotte dit l'état de la machine, les cartes disent quoi faire.
struct MachineView: View {
    @Environment(AppModel.self) private var model
    var motion: MascotMotion

    var body: some View {
        HStack(alignment: .top, spacing: 32) {
            VStack(alignment: .leading, spacing: 10) {
                Text(model.speech)
                    .font(.title(36))
                    .tracking(-0.8)
                    .foregroundStyle(Color.ink)
                    .lineLimit(3)
                    .minimumScaleFactor(0.7)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentTransition(.opacity)
                    .accessibilityAddTraits(.isHeader)
                Text(detail)
                    .font(.title(15.5))
                    .foregroundStyle(Color.ink.opacity(0.78))
                    .fixedSize(horizontal: false, vertical: true)
                if model.phase == .ready, !model.state.mine.isEmpty {
                    Flow(spacing: 8) {
                        Button(tr("Chercher des mises à jour"), systemImage: "arrow.triangle.2.circlepath") { model.checkUpdates() }
                            .buttonStyle(Pill())
                            .disabled(model.busy != nil)
                        Button(model.freshNews == 0 ? tr("Nouveautés") : model.freshNews.of("nouveauté", "nouveautés"), systemImage: "sparkles") { model.screen = .news }.buttonStyle(Pill(paper: true))
                    }
                }
                Spacer(minLength: 0)
                MascotView(mood: model.mood, cheers: model.cheers, motion: motion)
                    .frame(maxWidth: 420, maxHeight: 460)
                    .frame(maxWidth: .infinity)
            }
            .frame(minWidth: 330, idealWidth: 480, maxWidth: 500)

            VStack(spacing: 12) {
                switch model.phase {
                case .starting: Spacer()
                case .failed(let message), .stopped(let message): FailureCard(message: message); Spacer()
                case .ready:
                    ReleaseBanner()
                    if let notice = model.notice { NoticeView(notice: notice) }
                    CardList()
                    Tiles()
                    BuildBar()
                }
            }
            .frame(minWidth: 500, idealWidth: 526, maxWidth: 640)
        }
        .padding(.leading, 34)
        .padding(.trailing, 26)
        .padding(.top, 34)
        .padding(.bottom, 26)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var detail: String {
        if let busy = model.busy { return busy.text }
        switch model.phase {
        case .starting: return tr("Cela prend quelques secondes.")
        case .failed: return tr("Rien n’a été modifié.")
        case .stopped: return tr("Relancez-moi pour revoir l’état de la machine.")
        case .ready: break
        }
        let agents = model.state.presentAgents.count, skills = model.state.mine.count
        if agents == 0 && skills == 0 { return tr("Installez Claude Code, Cursor ou un autre agent, puis actualisez.") }
        if skills == 0 { return tr("Aucun skill dans \(agents.of("agent", "agents")). Ceux que vous installerez apparaîtront ici.") }
        return tr("\(skills.of("skill", "skills")) dans \(agents.of("agent", "agents"))")
    }
}

struct FailureCard: View {
    @Environment(AppModel.self) private var model
    var message: String

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(message).font(.title(16)).foregroundStyle(Color.ink).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
            Button(tr("Relancer")) { model.launch() }.buttonStyle(Pill())
        }
        .padding(24)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.card, in: .rect(cornerRadius: 26))
    }
}

struct CardList: View {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityReduceMotion) private var still
    /// Une seule question ouverte à la fois.
    @State private var question: Question?

    struct Question: Equatable { var card: String, action: Action }

    var body: some View {
        if model.cards.isEmpty {
            Spacer()
        } else {
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(spacing: 12) {
                        ForEach(model.cards) { card in
                            switch card {
                            case .point(let point):
                                PointCard(point: point, question: $question) {
                                    // La carte vient de s'agrandir : ses boutons doivent rester visibles.
                                    withAnimation(still ? nil : .spring(duration: 0.35)) { proxy.scrollTo(card.id) }
                                }
                            case .solved(let solved): SolvedCard(solved: solved)
                            }
                        }
                        .transition(still ? .opacity : .scale(scale: 0.94).combined(with: .opacity))
                    }
                    .padding(8)
                }
                // La carte coupée en bas dit déjà qu'il y a une suite.
                .scrollIndicators(.never)
                .scrollBounceBehavior(.basedOnSize)
                .padding(.horizontal, -8)
                .padding(.top, -8)
            }
        }
    }
}

struct Badge: View {
    var symbol: String
    var color: Color
    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: 22, weight: .medium))
            .foregroundStyle(.white)
            .frame(width: 54, height: 54)
            .background(color, in: .rect(cornerRadius: 18, style: .continuous))
            .accessibilityHidden(true)
    }
}

struct PointCard: View {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityReduceMotion) private var still
    var point: Point
    @Binding var question: CardList.Question?
    var reveal: () -> Void
    @State private var keep = true

    private var asking: Action? { question?.card == point.id ? question?.action : nil }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 16) {
                Badge(symbol: symbol, color: color)
                VStack(alignment: .leading, spacing: 2) {
                    Text(point.title).font(.title(18.5)).foregroundStyle(Color.ink).lineLimit(1).truncationMode(.middle)
                    Text(point.text).font(.body(14.5)).foregroundStyle(Color.inkSoft).fixedSize(horizontal: false, vertical: true)
                    if let note = point.note { Text(note).font(.body(13.5)).foregroundStyle(Color.inkSoft).fixedSize(horizontal: false, vertical: true) }
                }
                Spacer(minLength: 8)
                if model.busy?.key == point.id || point.place.map(model.checking.contains) == true {
                    ProgressView().controlSize(.small).frame(width: 40, height: 40)
                } else if asking == nil {
                    controls
                }
            }
            if let asking { confirmation(asking) }
            if let error = model.cardErrors[point.id] {
                HStack(spacing: 10) {
                    Text(error.text).font(.title(14)).foregroundStyle(Tone.bad.ink).fixedSize(horizontal: false, vertical: true).announced(error.text)
                    if let undo = error.undo { Button(undo.label) { model.perform(undo.gesture) }.buttonStyle(Pill(quiet: true)) }
                }
            }
        }
        .padding(16)
        .frame(minHeight: 86)
        .background(Color.card, in: .rect(cornerRadius: 26, style: .continuous))
        .modifier(Lift())
        .accessibilityElement(children: .contain)
        .accessibilityLabel(point.title)
        .disabled(model.busy != nil)
        .onChange(of: point) { if asking != nil { question = nil } }
        .task(id: asking) {
            guard asking != nil else { return }
            try? await Task.sleep(for: .milliseconds(60))
            reveal()
        }
        #if DEBUG
        .onReceive(NotificationCenter.default.publisher(for: Rehearsal.ask)) { note in
            if let (id, action) = note.object as? (String, Action), id == point.id { ask(action) }
        }
        #endif
    }

    @ViewBuilder private var controls: some View {
        if let first = point.actions.first {
            Button(first.short) { ask(first) }
                .buttonStyle(Pill(height: 40))
                .accessibilityLabel(pair(first.label, point.title))
        }
        if point.actions.count > 1 || point.row != nil {
            Menu {
                ForEach(point.actions.dropFirst(), id: \.self) { action in
                    Button(action.label, role: action.isDestructive ? .destructive : nil) { ask(action) }
                }
                if let row = point.row {
                    Divider()
                    Button(tr("Voir dans Mes skills")) { model.show(row) }
                }
            } label: {
                Image(systemName: "ellipsis")
                    .font(.system(size: 15, weight: .bold))
                    .foregroundStyle(Color.ink)
                    .frame(width: 40, height: 40)
                    .background(Color.soft, in: .circle)
                    .contentShape(.circle)
            }
            .menuStyle(.button)
            .buttonStyle(.plain)
            .menuIndicator(.hidden)
            .fixedSize()
            .accessibilityLabel(tr("Autres actions : \(point.title)"))
        }
    }

    private func ask(_ action: Action) {
        guard action.needsConfirmation else { go(action); return }
        keep = true
        withAnimation(still ? nil : .spring(duration: 0.35, bounce: 0.2)) { question = .init(card: point.id, action: action) }
    }

    private func go(_ action: Action) {
        question = nil
        if action == .regain, let place = point.place { model.regain(place); return }
        guard let gesture = point.gesture(action, backup: keep) else { return }
        model.perform(gesture, card: .point(point))
    }

    private func confirmation(_ action: Action) -> some View {
        let text = model.question(action, point)
        let box: (String, Binding<Bool>)? = switch action {
        case .uninstall: (tr("Garder une sauvegarde"), $keep)
        case .updateAll: (tr("Garder une copie de la version actuelle"), $keep)
        default: nil
        }
        return VStack(alignment: .leading, spacing: 10) {
            // Le passage en cause, avant de décider.
            if point.kind == .risk, let row = point.row { FindingList(row: row) }
            ConfirmBox(text: text, keep: box, verb: action.short, destructive: action.isDestructive) { go(action) } cancel: { question = nil }
        }
    }

    private var symbol: String {
        switch point.kind {
        case .risk, .held: "exclamationmark.shield"
        case .copy, .unchecked: "square.on.square"
        case .updates: "arrow.up"
        case .link: "link"
        case .denied: "lock"
        case .long: "text.alignleft"
        }
    }
    private var color: Color {
        if point.level == .bad { return Color(hex: 0xF0503C) }
        return switch point.kind {
        case .copy, .unchecked: Color(hex: 0xF07A12)
        case .updates: Color(hex: 0x2F7DE0)
        case .link: Color(hex: 0x8A5BD1)
        case .denied: Color(hex: 0xF07A12)
        default: Color(hex: 0x66708A)
        }
    }
}

extension Point {
    func gesture(_ action: Action, backup: Bool = true) -> MachineGesture? {
        if action == .updateAll { return .update(rows, backup: backup) }
        guard let row else { return nil }
        return switch action {
        case .disable: .disable(row)
        case .uninstall: .uninstall(row, backup: backup)
        case .keepRisk: .keepRisk(row)
        case .keepCopy: agent.map { .keepCopy(row, agent: $0) }
        case .relink: agent.map { .repair(.relink, row, agent: $0) }
        case .unlink: agent.map { .repair(.unlink, row, agent: $0) }
        case .align: agent.map { .repair(.align, row, agent: $0) }
        case .updateAll, .regain: nil
        }
    }
}

extension AppModel {
    /// Ce que le geste va changer, dit avant de le faire.
    func question(_ action: Action, _ point: Point) -> String {
        let agent = point.agent.map(state.agentName) ?? ""
        let target = point.agent.flatMap { point.row?.fixFrom?[$0] }.map { tr(" Il mène aujourd’hui à \($0).") } ?? ""
        return switch action {
        case .disable: tr("Vos agents ne chargeront plus \(point.title). Rien n’est effacé.")
        case .uninstall: point.row.map { uninstallText($0) } ?? ""
        case .relink: tr("Le lien de \(agent) mènera à la copie commune. Aucun fichier n’est effacé.") + target
        case .unlink: tr("Seul le lien cassé de \(agent) est retiré.") + target
        case .align: tr("La copie de \(agent) est sauvegardée, puis remplacée par un lien vers la version commune.")
        case .updateAll: tr("Nouvelle version de : \(point.rows.map(\.name).joined(separator: ", ")). Vos modifications dans ces dossiers seront remplacées. Une version qui ajoute un motif à risque n’est pas installée.")
        case .keepRisk, .keepCopy, .regain: ""
        }
    }

    func uninstallText(_ row: Row) -> String {
        let places = (row.ag ?? [:]).keys.sorted().map(state.agentName)
        var text = tr("\(row.name) est retiré de : \(places.isEmpty ? tr("tous vos agents") : places.joined(separator: ", ")).")
        if let lost = row.lostLinks, !lost.isEmpty { text += tr(" La sauvegarde ne contiendra pas ces liens : \(lost.joined(separator: ", ")).") }
        return text
    }
}

struct SolvedCard: View {
    @Environment(AppModel.self) private var model
    var solved: Card.Solved

    var body: some View {
        HStack(spacing: 16) {
            Badge(symbol: "checkmark", color: .leaf)
            VStack(alignment: .leading, spacing: 2) {
                Text(solved.title).font(.title(18.5)).foregroundStyle(Color.ink).lineLimit(1).truncationMode(.middle)
                Text(solved.text).font(.body(14.5)).foregroundStyle(Color.ink.opacity(0.8)).fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 8)
            if model.busy?.key == solved.id {
                ProgressView().controlSize(.small).frame(width: 40, height: 40)
            } else if let undo = solved.undo {
                Button(undo.label) { model.perform(undo.gesture, card: .solved(solved)) }
                    .buttonStyle(Pill(quiet: true, height: 40))
                    .accessibilityLabel(pair(undo.label, solved.title))
                    .disabled(model.busy != nil)
            }
        }
        .padding(16)
        .frame(minHeight: 86)
        .background(Color.card.opacity(0.6), in: .rect(cornerRadius: 26, style: .continuous))
        .accessibilityElement(children: .contain)
        .onAppear { AccessibilityNotification.Announcement(pair(solved.title, solved.text)).post() }
    }
}

/// Le reste de la machine, d'un coup d'œil.
struct Tiles: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        HStack(spacing: 10) {
            tile(.mcp, model.state.mcp.list.count.of("serveur MCP", "serveurs MCP"))
            tile(.plugins, model.state.plugins.list.count.of("plugin", "plugins"))
            tile(.backups, model.state.backups.count.of("sauvegarde", "sauvegardes"))
        }
    }
    private func tile(_ screen: AppModel.Screen, _ text: String) -> some View {
        Button { model.screen = screen } label: {
            Label(text, systemImage: screen.symbol).font(.title(14)).foregroundStyle(Color.ink).lineLimit(1)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(Color.card.opacity(0.5), in: .rect(cornerRadius: 20, style: .continuous))
                .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }
}

/// Le chemin vers le conseil.
struct BuildBar: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        Button { model.screen = .advice } label: {
            HStack(spacing: 12) {
                Image(systemName: "lightbulb").font(.system(size: 17, weight: .medium)).foregroundStyle(Color.butter).accessibilityHidden(true)
                Text(tr("On construit quoi ?")).font(.title(16)).foregroundStyle(.white)
                Spacer()
                if let n = model.book?.scenarios.count { Text(n.of("scénario", "scénarios")).font(.body(14)).foregroundStyle(Color.dockInk) }
                Image(systemName: "chevron.right").font(.system(size: 12, weight: .semibold)).foregroundStyle(Color.dockInk).accessibilityHidden(true)
            }
            .padding(.horizontal, 22).frame(height: 58)
            .background(Color.dock, in: .rect(cornerRadius: 24, style: .continuous))
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }
}
