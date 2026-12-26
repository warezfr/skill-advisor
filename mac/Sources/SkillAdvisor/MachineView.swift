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
                    .font(.round(37, .heavy))
                    .tracking(-0.7)
                    .foregroundStyle(Color.ink)
                    .lineLimit(3)
                    .minimumScaleFactor(0.7)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentTransition(.opacity)
                    .accessibilityAddTraits(.isHeader)
                Text(detail)
                    .font(.round(16, .semibold))
                    .foregroundStyle(Color.ink.opacity(0.78))
                    .fixedSize(horizontal: false, vertical: true)
                if model.phase == .ready, !model.state.mine.isEmpty {
                    Button("Chercher des mises à jour", systemImage: "arrow.triangle.2.circlepath") { model.checkUpdates() }
                        .buttonStyle(Pill(quiet: true))
                        .disabled(model.busy != nil)
                }
                Spacer(minLength: 0)
                MascotView(mood: model.mood, cheers: model.cheers, motion: motion)
                    .frame(maxWidth: 420, maxHeight: 460)
                    .frame(maxWidth: .infinity)
            }
            .frame(minWidth: 330, idealWidth: 480, maxWidth: 500)

            VStack(spacing: 14) {
                switch model.phase {
                case .starting: Spacer()
                case .failed(let message), .stopped(let message): FailureCard(message: message); Spacer()
                case .ready:
                    if let notice = model.notice { NoticeView(notice: notice) }
                    CardList()
                    WeekStrip()
                }
            }
            .frame(minWidth: 500, idealWidth: 526, maxWidth: 640)
        }
        .padding(.leading, 58)
        .padding(.trailing, 44)
        .padding(.top, 16)
        .padding(.bottom, 38)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var detail: String {
        if let busy = model.busy { return busy.text }
        switch model.phase {
        case .starting: return "Cela prend quelques secondes."
        case .failed: return "Rien n’a été modifié."
        case .stopped: return "Relancez-moi pour revoir l’état de la machine."
        case .ready: break
        }
        let agents = model.state.presentAgents.count, skills = model.state.mine.count
        if agents == 0 && skills == 0 { return "Installez Claude Code, Cursor ou un autre agent, puis actualisez." }
        if skills == 0 { return "Aucun skill dans \(agents) \(agents > 1 ? "agents" : "agent"). Ceux que vous installerez apparaîtront ici." }
        return "\(skills) \(skills > 1 ? "skills" : "skill") dans \(agents) \(agents > 1 ? "agents" : "agent")"
    }
}

struct FailureCard: View {
    @Environment(AppModel.self) private var model
    var message: String

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(message).font(.round(17, .semibold)).foregroundStyle(Color.ink).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
            Button("Relancer") { model.launch() }.buttonStyle(Pill())
        }
        .padding(24)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.white, in: .rect(cornerRadius: 28))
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
            .font(.system(size: 26, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: 62, height: 62)
            .background(color, in: .rect(cornerRadius: 21, style: .continuous))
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
                    Text(point.title).font(.round(20, .heavy)).foregroundStyle(Color.ink).lineLimit(1).truncationMode(.middle)
                    Text(point.text).font(.round(15)).foregroundStyle(Color.inkSoft).fixedSize(horizontal: false, vertical: true)
                    if let note = point.note { Text(note).font(.round(13.5)).foregroundStyle(Color.inkSoft).fixedSize(horizontal: false, vertical: true) }
                }
                Spacer(minLength: 8)
                if model.busy?.key == point.id {
                    ProgressView().controlSize(.small).frame(width: 40, height: 40)
                } else if asking == nil {
                    controls
                }
            }
            if let asking { confirmation(asking) }
            if let error = model.cardErrors[point.id] {
                HStack(spacing: 10) {
                    Text(error.text).font(.round(14, .semibold)).foregroundStyle(Color.alarm).fixedSize(horizontal: false, vertical: true)
                    if let undo = error.undo { Button(undo.label) { model.perform(undo.gesture) }.buttonStyle(Pill(quiet: true)) }
                }
            }
        }
        .padding(18)
        .frame(minHeight: 104)
        .background(.white, in: .rect(cornerRadius: 28, style: .continuous))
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
                .buttonStyle(Pill(height: 44))
                .accessibilityLabel("\(first.label) : \(point.title)")
        }
        if point.actions.count > 1 || point.row != nil {
            Menu {
                ForEach(point.actions.dropFirst(), id: \.self) { action in
                    Button(action.label, role: action.isDestructive ? .destructive : nil) { ask(action) }
                }
                if let row = point.row {
                    Divider()
                    Button("Voir dans Mes skills") { model.show(row) }
                }
            } label: {
                Image(systemName: "ellipsis")
                    .font(.system(size: 15, weight: .bold))
                    .foregroundStyle(Color.ink)
                    .frame(width: 40, height: 40)
                    .background(Color.ink.opacity(0.08), in: .circle)
                    .contentShape(.circle)
            }
            .menuStyle(.button)
            .buttonStyle(.plain)
            .menuIndicator(.hidden)
            .fixedSize()
            .accessibilityLabel("Autres actions : \(point.title)")
        }
    }

    private func ask(_ action: Action) {
        guard action.needsConfirmation else { go(action); return }
        keep = true
        withAnimation(still ? nil : .spring(duration: 0.35, bounce: 0.2)) { question = .init(card: point.id, action: action) }
    }

    private func go(_ action: Action) {
        question = nil
        guard let gesture = gesture(action) else { return }
        model.perform(gesture, card: .point(point))
    }

    private func gesture(_ action: Action) -> MachineGesture? {
        if action == .updateAll { return .update(point.rows, backup: keep) }
        guard let row = point.row else { return nil }
        switch action {
        case .disable: return .disable(row)
        case .uninstall: return .uninstall(row, backup: keep)
        case .keepRisk: return .keepRisk(row)
        case .keepCopy: return point.agent.map { .keepCopy(row, agent: $0) }
        case .relink: return point.agent.map { .repair(.relink, row, agent: $0) }
        case .unlink: return point.agent.map { .repair(.unlink, row, agent: $0) }
        case .align: return point.agent.map { .repair(.align, row, agent: $0) }
        case .updateAll: return nil
        }
    }

    private func confirmation(_ action: Action) -> some View {
        let agent = point.agent.map(model.state.agentName) ?? ""
        let target = point.agent.flatMap { point.row?.fixFrom?[$0] }.map { " Il mène aujourd’hui à \($0)." } ?? ""
        let text = switch action {
        case .disable: "Vos agents ne chargeront plus \(point.title). Rien n’est effacé."
        case .uninstall: point.row.map { model.uninstallText($0) } ?? ""
        case .relink: "Le lien de \(agent) mènera à la copie commune. Aucun fichier n’est effacé." + target
        case .unlink: "Seul le lien cassé de \(agent) est retiré." + target
        case .align: "La copie de \(agent) est sauvegardée, puis remplacée par un lien vers la version commune."
        case .updateAll: "Nouvelle version de : \(point.rows.map(\.name).joined(separator: ", ")). Vos modifications dans ces dossiers seront remplacées. Une version qui ajoute un motif à risque n’est pas installée."
        case .keepRisk, .keepCopy: ""
        }
        let box: (String, Binding<Bool>)? = switch action {
        case .uninstall: ("Garder une sauvegarde", $keep)
        case .updateAll: ("Garder une copie de la version actuelle", $keep)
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
        case .long: "text.alignleft"
        }
    }
    private var color: Color {
        if point.level == .bad { return Color(hex: 0xF0503C) }
        return switch point.kind {
        case .copy, .unchecked: Color(hex: 0xF07A12)
        case .updates: Color(hex: 0x2F7DE0)
        case .link: Color(hex: 0x8A5BD1)
        default: Color(hex: 0x66708A)
        }
    }
}

extension AppModel {
    func uninstallText(_ row: Row) -> String {
        let places = (row.ag ?? [:]).keys.sorted().map(state.agentName)
        var text = "\(row.name) est retiré de : \(places.isEmpty ? "tous vos agents" : places.joined(separator: ", "))."
        if let lost = row.lostLinks, !lost.isEmpty { text += " La sauvegarde ne contiendra pas ces liens : \(lost.joined(separator: ", "))." }
        return text
    }
}

/// Passages relevés par le contrôle : fichier, ligne, texte exact.
struct FindingList: View {
    var row: Row
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(Array((row.scan?.findings ?? []).prefix(4).enumerated()), id: \.offset) { _, f in
                VStack(alignment: .leading, spacing: 3) {
                    Text([f.label ?? f.rule, f.file.map { file in f.line.map { "\(file), ligne \($0)" } ?? file }].compactMap { $0 }.joined(separator: " · "))
                        .font(.round(13, .semibold)).foregroundStyle(Color.inkSoft)
                    if let excerpt = f.excerpt, !excerpt.isEmpty {
                        Text(verbatim: excerpt).font(.system(size: 13, design: .monospaced)).foregroundStyle(Color.ink).lineLimit(3).textSelection(.enabled)
                    }
                }
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(hex: 0xFFF1D6), in: .rect(cornerRadius: 18))
    }
}

struct SolvedCard: View {
    @Environment(AppModel.self) private var model
    var solved: Card.Solved

    var body: some View {
        HStack(spacing: 16) {
            Badge(symbol: "checkmark", color: .leaf)
            VStack(alignment: .leading, spacing: 2) {
                Text(solved.title).font(.round(20, .heavy)).foregroundStyle(Color.ink).lineLimit(1).truncationMode(.middle)
                Text(solved.text).font(.round(15)).foregroundStyle(Color.ink.opacity(0.8)).fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 8)
            if model.busy?.key == solved.id {
                ProgressView().controlSize(.small).frame(width: 40, height: 40)
            } else if let undo = solved.undo {
                Button(undo.label) { model.perform(undo.gesture, card: .solved(solved)) }
                    .buttonStyle(Pill(quiet: true, height: 44))
                    .accessibilityLabel("\(undo.label) : \(solved.title)")
                    .disabled(model.busy != nil)
            }
        }
        .padding(18)
        .frame(minHeight: 104)
        .background(.white.opacity(0.5), in: .rect(cornerRadius: 28, style: .continuous))
        .accessibilityElement(children: .contain)
        .onAppear { AccessibilityNotification.Announcement("\(solved.title) : \(solved.text)").post() }
    }
}

/// L'humeur des sept derniers jours, d'après ce qui a vraiment été relevé.
struct WeekStrip: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        HStack {
            Text("Cette semaine").font(.round(16, .bold)).fixedSize()
            Spacer()
            HStack(spacing: 11) {
                ForEach(model.history.week, id: \.name) { day in
                    VStack(spacing: 3) {
                        DayFace(count: day.count)
                        Text(day.date.formatted(.dateTime.weekday(.narrow).locale(Locale(identifier: "fr_FR")))).font(.round(13, .semibold)).fixedSize()
                    }
                    .accessibilityElement()
                    .accessibilityLabel(label(day))
                    .help(label(day))
                }
            }
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 24)
        .padding(.vertical, 15)
        .background(Color.ink, in: .rect(cornerRadius: 28, style: .continuous))
    }

    private func label(_ day: (name: String, date: Date, count: Int?)) -> String {
        let name = day.date.formatted(.dateTime.weekday(.wide).locale(Locale(identifier: "fr_FR")))
        guard let n = day.count else { return "\(name) : pas de relevé" }
        return n == 0 ? "\(name) : tout en ordre" : "\(name) : \(n) \(n > 1 ? "points" : "point") à voir"
    }
}
