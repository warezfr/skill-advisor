import SkillAdvisorKit
import SwiftUI

// Pièces communes à tous les écrans.

/// Un écran : titre, phrase de décompte, actions à droite, message du dernier geste, puis le contenu.
struct Page<Actions: View, Content: View>: View {
    @Environment(AppModel.self) private var model
    var title: String
    var detail: String
    @ViewBuilder var actions: Actions
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .bottom, spacing: 8) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.title(31)).tracking(-0.5).foregroundStyle(Color.ink).accessibilityAddTraits(.isHeader)
                    HStack(spacing: 8) {
                        if let busy = model.busy { Working(text: busy.text) } else { Text(detail).font(.body(14.5)).foregroundStyle(Color.ink.opacity(0.85)) }
                    }
                }
                Spacer(minLength: 12)
                actions
            }
            if let notice = model.notice { NoticeView(notice: notice) }
            content
        }
        .padding(.leading, 26)
        .padding(.trailing, 26)
        .padding(.top, 26)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
}

/// Liste à gauche, détail à droite. Chaque côté défile seul.
struct Split<Main: View, Side: View>: View {
    var side: CGFloat = 316
    /// Le détail règle lui-même son défilement (voir Pinned).
    var pinned = false
    @ViewBuilder var main: Main
    @ViewBuilder var detail: Side

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Scroller { main }
            Group { if pinned { detail } else { Scroller { detail } } }.frame(width: side)
        }
    }
}

/// Un détail dont l'action reste toujours visible : le texte défile, le bas ne bouge pas.
struct Pinned<Content: View, Foot: View>: View {
    @ViewBuilder var content: Content
    @ViewBuilder var foot: Foot
    /// Hauteur du texte : un texte court ne repousse pas l'action en bas de la fenêtre.
    @State private var height: CGFloat?

    var body: some View {
        VStack(spacing: 12) {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) { content }
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }
            }
            .scrollIndicators(.never)
            .scrollBounceBehavior(.basedOnSize)
            .frame(maxHeight: height)
            .clipShape(.rect(cornerRadius: 26, style: .continuous))
            VStack(alignment: .leading, spacing: 10) { foot }.card(14).layoutPriority(1)
        }
        .padding(.bottom, 26)
        .frame(maxHeight: .infinity, alignment: .top)
    }
}

/// Un travail en cours, et ce qu'il fait.
struct Working: View {
    var text: String
    var body: some View {
        HStack(spacing: 8) {
            ProgressView().controlSize(.small)
            Text(text).font(.title(14.5)).foregroundStyle(Color.ink).lineLimit(1).truncationMode(.middle)
        }
        .accessibilityElement(children: .combine)
    }
}

struct Scroller<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        ScrollView { VStack(alignment: .leading, spacing: 12) { content }.padding(.bottom, 26) }
            .scrollIndicators(.never)
            .scrollBounceBehavior(.basedOnSize)
    }
}

/// Filtres en capsules, un seul actif.
struct Filters<Value: Hashable>: View {
    var options: [(value: Value, title: String)]
    @Binding var pick: Value
    var fill = Color.card

    var body: some View {
        HStack(spacing: 2) {
            ForEach(options, id: \.value) { option in
                let on = option.value == pick
                Button { pick = option.value } label: {
                    Text(option.title).font(.title(13.5)).monospacedDigit().lineLimit(1).fixedSize()
                        .foregroundStyle(on ? Color.accentInk : .ink)
                        .padding(.horizontal, 13).frame(height: 30)
                        .background(on ? Color.accent : .clear, in: .capsule)
                        .contentShape(.capsule)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(4)
        .background(fill, in: .capsule)
    }
}

struct Tag: View {
    var text: String
    var tone = Tone.plain
    var symbol: String?
    init(_ text: String, _ tone: Tone = .plain, symbol: String? = nil) { self.text = text; self.tone = tone; self.symbol = symbol }

    var body: some View {
        HStack(spacing: 5) {
            if let symbol { Image(systemName: symbol).font(.system(size: 10, weight: .semibold)).accessibilityHidden(true) }
            Text(text).font(.title(12.5)).lineLimit(1)
        }
        .foregroundStyle(tone.ink)
        .padding(.horizontal, 10).frame(height: 24)
        .background(tone.fill, in: .capsule)
        .fixedSize()
    }
}

/// Note sur 100, ou un tiret quand rien n'a été noté.
struct ScoreTile: View {
    var score: Int?
    var size: CGFloat = 40
    var body: some View {
        Text(score.map(String.init) ?? "–").font(.title(size * 0.42)).monospacedDigit().foregroundStyle(Color.ink)
            .frame(width: size, height: size)
            .background(Color.picked, in: .rect(cornerRadius: size * 0.3, style: .continuous))
            .accessibilityLabel(score.map { tr("Note \($0) sur 100") } ?? tr("Sans note"))
    }
}

struct SearchField: View {
    var prompt: String
    @Binding var text: String
    var fill = Color.card
    @FocusState private var focused: Bool

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").font(.system(size: 13, weight: .medium)).foregroundStyle(Color.inkSoft).accessibilityHidden(true)
            TextField(prompt, text: $text, prompt: Text(prompt).foregroundStyle(Color.inkSoft))
                .textFieldStyle(.plain).focused($focused).foregroundStyle(Color.ink)
                .onExitCommand { text = "" }
        }
        .font(.body(14.5))
        .padding(.horizontal, 14)
        .frame(height: 38)
        .background(fill, in: .capsule)
        .overlay { if focused { Capsule().strokeBorder(Color.accent, lineWidth: 2) } }
        // ⌘F, comme partout sur Mac.
        .background { Button(tr("Chercher")) { focused = true }.keyboardShortcut("f").opacity(0).accessibilityHidden(true) }
    }
}

/// Champ de saisie d'une valeur. `secret` : la valeur n'est jamais affichée.
struct InputField: View {
    var label: String
    var prompt: String
    @Binding var text: String
    var secret = false
    var fill = Color.soft

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(label).font(.body(13)).foregroundStyle(Color.inkSoft)
            Group {
                if secret { SecureField(label, text: $text, prompt: Text(prompt).foregroundStyle(Color.inkSoft)) } else { TextField(label, text: $text, prompt: Text(prompt).foregroundStyle(Color.inkSoft)) }
            }
            .textFieldStyle(.plain).labelsHidden().font(.body(14)).foregroundStyle(Color.ink)
            .padding(.horizontal, 13).frame(height: 36)
            .background(fill, in: .rect(cornerRadius: 14, style: .continuous))
        }
    }
}

/// Case à cocher avec sa phrase d'explication.
struct CheckRow: View {
    var title: String
    var note: String?
    @Binding var on: Bool

    var body: some View {
        Toggle(isOn: $on) {
            VStack(alignment: .leading, spacing: 1) {
                Text(title).font(.title(14.5)).foregroundStyle(Color.ink)
                if let note { Text(note).font(.body(13)).foregroundStyle(Color.inkSoft).wraps() }
            }
            .padding(.leading, 4)
        }
        .toggleStyle(.checkbox)
    }
}

/// Petit bouton rond, avec son nom en bulle d'aide et pour VoiceOver.
struct SmallButton: View {
    var title: String
    var symbol: String
    var fill = Color.soft
    var act: () -> Void
    var body: some View {
        Button(title, systemImage: symbol, action: act).labelStyle(.iconOnly).buttonStyle(.plain)
            .font(.system(size: 11, weight: .bold)).foregroundStyle(Color.inkSoft)
            .frame(width: 26, height: 26).background(fill, in: .circle).contentShape(.circle).help(title)
    }
}

/// Titre d'une carte, avec un nombre.
struct Heading: View {
    var text: String
    var count: Int?
    init(_ text: String, _ count: Int? = nil) { self.text = text; self.count = count }
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 7) {
            Text(text).font(.title(17)).foregroundStyle(Color.ink).accessibilityAddTraits(.isHeader)
            if let count { Text(count, format: .number).font(.body(14)).foregroundStyle(Color.inkSoft) }
        }
    }
}

struct Small: View {
    var text: String
    init(_ text: String) { self.text = text }
    var body: some View { Text(text).font(.body(13.5)).foregroundStyle(Color.inkSoft).wraps() }
}

/// Texte exact : commande, chemin, extrait.
struct CodeBox: View {
    var text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(verbatim: text).font(.code()).foregroundStyle(Color.ink).textSelection(.enabled).wraps()
            .padding(12).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.soft, in: .rect(cornerRadius: 14, style: .continuous))
    }
}

/// Une ligne cliquable d'une liste : elle ouvre son détail à droite.
struct PickRow<Leading: View, Trailing: View>: View {
    var title: String
    var text: String
    var on: Bool
    var dim = false
    /// Largeur gardée au nom quand la fin de ligne est chargée : elle se serre avant lui.
    var minTitle: CGFloat?
    /// Sans action, la ligne n'est pas un bouton.
    var open: (() -> Void)?
    @ViewBuilder var leading: Leading
    @ViewBuilder var trailing: Trailing
    @State private var over = false

    var body: some View {
        HStack(spacing: 11) {
            // Seuls la tête et le nom s'atténuent : à 0,78 le texte reste à 4,68 au moins ; la fin de ligne reste pleine.
            leading.opacity(faded)
            Group {
                if let open {
                    Button(action: open) { name }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(on ? .isSelected : [])
                } else { name.accessibilityElement(children: .combine) }
            }
            .opacity(faded)
            .layoutPriority(minTitle == nil ? 0 : -1)
            trailing
        }
        .padding(.horizontal, 12).padding(.vertical, 7)
        .background(on ? Color.picked : over ? .soft : .clear, in: .rect(cornerRadius: 16, style: .continuous))
        .onHover { over = $0 }
    }

    private var faded: Double { dim ? 0.78 : 1 }

    private var name: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(title).font(.title(15)).foregroundStyle(Color.ink).lineLimit(1).truncationMode(.middle)
            Text(text).font(.body(13)).foregroundStyle(Color.inkSoft).lineLimit(1)
        }
        .frame(minWidth: minTitle, maxWidth: .infinity, alignment: .leading)
        .frame(minHeight: 40)
        .contentShape(.rect)
    }
}

struct Empty: View {
    var text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text).font(.body(15)).foregroundStyle(Color.inkSoft).multilineTextAlignment(.center)
            .frame(maxWidth: 420).frame(maxWidth: .infinity).padding(.vertical, 36)
    }
}

/// Capsules qui passent à la ligne.
struct Flow: Layout {
    var spacing: CGFloat = 6
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = place(subviews, width: proposal.width ?? .infinity)
        return CGSize(width: proposal.width ?? rows.width, height: rows.height)
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (view, spot) in zip(subviews, place(subviews, width: bounds.width).spots) { view.place(at: CGPoint(x: bounds.minX + spot.x, y: bounds.minY + spot.y), proposal: .unspecified) }
    }
    private func place(_ views: Subviews, width: CGFloat) -> (spots: [CGPoint], width: CGFloat, height: CGFloat) {
        var spots: [CGPoint] = [], x: CGFloat = 0, y: CGFloat = 0, line: CGFloat = 0, widest: CGFloat = 0
        for view in views {
            let size = view.sizeThatFits(.unspecified)
            if x > 0, x + size.width > width { x = 0; y += line + spacing; line = 0 }
            spots.append(CGPoint(x: x, y: y))
            x += size.width + spacing
            line = max(line, size.height)
            widest = max(widest, x - spacing)
        }
        return (spots, widest, y + line)
    }
}

/// Un choix parmi d'autres, en capsule.
struct Chip: View {
    var text: String
    var on: Bool
    var act: () -> Void
    var body: some View {
        Button(action: act) {
            Text(text).font(.title(13.5)).lineLimit(1).fixedSize()
                .foregroundStyle(on ? Color.accentInk : .ink)
                .padding(.horizontal, 13).frame(height: 31)
                .background(on ? Color.accent : .soft, in: .capsule)
                .contentShape(.capsule)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// Les quatre parties d'une note, jamais un nombre seul.
struct ScoreBars: View {
    var score: Score
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            ForEach(score.parts, id: \.name) { part in
                VStack(spacing: 4) {
                    HStack { Text(part.name).font(.body(13)); Spacer(); Text(tr("\(part.value) sur \(part.max)")).font(.title(13)).monospacedDigit() }.foregroundStyle(Color.ink)
                    Capsule().fill(Color.soft).frame(height: 6).overlay(alignment: .leading) {
                        GeometryReader { g in Capsule().fill(Color(hex: 0x2F7DE0)).frame(width: g.size.width * Double(part.value) / Double(max(part.max, 1))) }
                    }
                }
                .accessibilityElement(children: .combine)
            }
        }
    }
}

/// Demande de confirmation, sur place : ce qui va se passer, puis deux boutons.
struct ConfirmBox: View {
    var text: String
    /// Case à cocher, quand le geste peut garder une copie.
    var keep: (label: String, value: Binding<Bool>)?
    var verb: String
    var destructive = false
    /// Faux tant que rien n'est coché : le bouton principal n'aurait rien à faire.
    var ready = true
    var confirm: () -> Void
    var cancel: () -> Void
    @AccessibilityFocusState private var spoken: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 11) {
            Text(text).font(.body(14)).foregroundStyle(Color.ink).wraps()
                .accessibilityFocused($spoken)
                // Un instant après l'apparition : avant, VoiceOver ne connaît pas encore le texte.
                .task { try? await Task.sleep(for: .milliseconds(100)); spoken = true }
            if let keep { Toggle(keep.label, isOn: keep.value).toggleStyle(.checkbox).font(.body(14)).foregroundStyle(Color.ink) }
            Flow(spacing: 8) {
                Button(verb, action: confirm).buttonStyle(Pill(danger: destructive)).disabled(!ready)
                Button(tr("Annuler"), action: cancel).buttonStyle(Pill(quiet: true)).keyboardShortcut(.cancelAction)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.soft, in: .rect(cornerRadius: 18, style: .continuous))
    }
}

/// Résultat d'un geste, avec son annulation.
struct NoticeView: View {
    @Environment(AppModel.self) private var model
    var notice: AppModel.Notice

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: notice.failed ? "exclamationmark.circle.fill" : "checkmark.circle.fill")
                .foregroundStyle(notice.failed ? Tone.bad.ink : Tone.ok.ink)
                .font(.system(size: 18, weight: .medium))
                .accessibilityHidden(true)
            Text(notice.text).font(.title(14.5)).foregroundStyle(Color.ink).wraps().textSelection(.enabled)
            Spacer(minLength: 0)
            if let undo = notice.undo {
                Button(undo.label) { model.perform(undo.gesture) }.buttonStyle(Pill(quiet: true)).disabled(model.busy != nil)
            }
            Button(tr("Fermer"), systemImage: "xmark") { model.notice = nil }
                .labelStyle(.iconOnly).buttonStyle(.plain)
                .font(.system(size: 12, weight: .bold)).foregroundStyle(Color.inkSoft)
                .frame(width: 28, height: 28).contentShape(.circle)
        }
        .padding(.leading, 16).padding(.trailing, 8).padding(.vertical, 8)
        .background(Color.card, in: .rect(cornerRadius: 22, style: .continuous))
        .accessibilityElement(children: .contain)
        .announced(notice.text)
    }
}

extension View {
    /// Lu par VoiceOver à l'apparition et à chaque nouveau texte, pas à chaque rendu.
    func announced(_ text: String) -> some View {
        onChange(of: text, initial: true) { AccessibilityNotification.Announcement(text).post() }
    }
}

/// Passages relevés par le contrôle : fichier, ligne, texte exact.
struct FindingList: View {
    var findings: [Row.Finding]
    init(_ findings: [Row.Finding]) { self.findings = findings }
    init(row: Row) { findings = row.scan?.findings ?? [] }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(Array(findings.prefix(6).enumerated()), id: \.offset) { _, f in
                VStack(alignment: .leading, spacing: 3) {
                    Text([f.title, f.file.map { file in f.line.map { tr("\(file), ligne \($0)") } ?? file }].compactMap { $0 }.joined(separator: " · "))
                        .font(.title(13)).foregroundStyle(Color.ink).wraps()
                    if let excerpt = f.excerpt, !excerpt.isEmpty {
                        Text(verbatim: excerpt).font(.code()).foregroundStyle(Color.ink).lineLimit(3).textSelection(.enabled)
                    }
                }
            }
            if findings.count > 6 { Small(tr("Et \((findings.count - 6).of("autre passage", "autres passages")).")) }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.picked, in: .rect(cornerRadius: 16, style: .continuous))
    }
}

/// Interrupteur seul, sans son libellé, mais lu par VoiceOver.
struct Switch: View {
    var label: String
    var on: Bool
    var act: (Bool) -> Void
    var body: some View {
        Toggle(label, isOn: Binding(get: { on }, set: { act($0) })).toggleStyle(SwitchStyle())
    }
}

/// L'interrupteur du système devient gris dès que la fenêtre passe à l'arrière-plan : « actif » se lisait « éteint ».
private struct SwitchStyle: ToggleStyle {
    @Environment(\.isEnabled) private var enabled
    @Environment(\.accessibilityReduceMotion) private var still

    func makeBody(configuration: Configuration) -> some View {
        Button { configuration.isOn.toggle() } label: {
            Capsule().fill(configuration.isOn ? Color.leaf : Color.inkSoft.opacity(0.45)).frame(width: 36, height: 22)
                .overlay(alignment: configuration.isOn ? .trailing : .leading) { Circle().fill(.white).padding(2.5) }
                .animation(still ? nil : .snappy(duration: 0.18), value: configuration.isOn)
                .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .opacity(enabled ? 1 : 0.45)
        .accessibilityRepresentation { Toggle(isOn: configuration.$isOn) { configuration.label } }
    }
}

/// Destinations d'une installation : le dossier partagé une seule fois, puis les agents qui ont leur propre dossier.
struct TargetPicker: View {
    @Environment(AppModel.self) private var model
    @Binding var picked: Set<String>
    var project = false

    var body: some View {
        VStack(alignment: .leading, spacing: 11) {
            ForEach(model.targets(project: project)) { t in
                CheckRow(title: t.name, note: t.note, on: Binding(get: { picked.contains(t.id) }, set: { if $0 { picked.insert(t.id) } else { picked.remove(t.id) } }))
            }
        }
    }
}

/// Choix d'un dossier ou d'un fichier, par la fenêtre du système.
enum Panels {
    static func folder(_ prompt: String, from start: String? = nil) -> String? {
        let p = NSOpenPanel()
        p.canChooseDirectories = true; p.canChooseFiles = false; p.canCreateDirectories = true
        p.prompt = prompt
        if let start { p.directoryURL = URL(filePath: start) }
        return p.runModal() == .OK ? p.url?.path(percentEncoded: false) : nil
    }
    static func archive() -> URL? {
        let p = NSOpenPanel()
        p.canChooseDirectories = false
        p.message = tr("Choisissez une sauvegarde exportée par Skill Advisor (.tgz).")
        p.prompt = tr("Importer")
        return p.runModal() == .OK ? p.url : nil
    }
    static func save(_ name: String) -> URL? {
        let p = NSSavePanel()
        p.nameFieldStringValue = name
        p.prompt = tr("Exporter")
        return p.runModal() == .OK ? p.url : nil
    }
    /// Ouvre un fichier de réglages dans l'éditeur habituel, sinon le montre dans le Finder.
    static func edit(_ path: String) { if !NSWorkspace.shared.open(URL(filePath: path)) { reveal(path) } }
    static func copy(_ text: String) { NSPasteboard.general.clearContents(); NSPasteboard.general.setString(text, forType: .string) }
    static func reveal(_ path: String) { NSWorkspace.shared.activateFileViewerSelecting([URL(filePath: path)]) }
}

enum Dates {
    static func day(_ iso: String?) -> String? {
        guard let iso, let d = (try? Date(iso, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true))) ?? (try? Date(iso, strategy: .iso8601)) ?? (try? Date(iso + "T00:00:00Z", strategy: .iso8601)) else { return nil }
        return day(d)
    }
    static func day(_ d: Date) -> String { d.formatted(.dateTime.day().month(.wide).year().locale(Lang.current.locale)) }
}

extension Int { var grouped: String { formatted(.number.locale(Lang.current.locale)) } }
