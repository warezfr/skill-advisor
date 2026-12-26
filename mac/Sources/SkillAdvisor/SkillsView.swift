import SkillAdvisorKit
import SwiftUI

struct SkillsView: View {
    @Environment(AppModel.self) private var model
    @State private var query = ""
    @State private var filter = Filter.all

    enum Filter: String, CaseIterable, Identifiable {
        case all = "Tous", review = "À voir", updates = "Mises à jour", off = "Désactivés"
        var id: Self { self }
        func keeps(_ row: Row) -> Bool {
            switch self {
            case .all: true
            case .review: row.isOn && row.needsReview
            case .updates: row.hasUpdate
            case .off: !row.isOn
            }
        }
    }

    private var rows: [Row] {
        model.state.mine
            .filter { filter.keeps($0) && (query.isEmpty || $0.name.localizedStandardContains(query) || ($0.desc ?? "").localizedStandardContains(query)) }
            .sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 14) {
                Text("Mes skills").font(.round(34, .heavy)).tracking(-0.6).foregroundStyle(Color.ink).accessibilityAddTraits(.isHeader)
                Spacer()
                SearchField(text: $query)
            }
            HStack(spacing: 6) {
                ForEach(Filter.allCases) { f in
                    let count = model.state.mine.count(where: f.keeps)
                    if f == .all || count > 0 || f == filter {
                        Button { filter = f } label: {
                            Text("\(f.rawValue) \(count)")
                                .font(.round(14, .bold)).monospacedDigit()
                                .foregroundStyle(f == filter ? .white : Color.ink)
                                .padding(.horizontal, 14).frame(height: 32)
                                .background(f == filter ? Color.ink : .white.opacity(0.45), in: .capsule)
                                .contentShape(.capsule)
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(f == filter ? .isSelected : [])
                    }
                }
            }
            if let notice = model.notice { NoticeView(notice: notice) }
            if rows.isEmpty {
                Text(model.state.mine.isEmpty ? "Aucun skill sur cette machine." : "Aucun skill ne correspond.")
                    .font(.round(17, .semibold)).foregroundStyle(Color.ink)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(spacing: 8) { ForEach(rows) { SkillRow(row: $0) } }.padding(.bottom, 24)
                    }
                    .scrollIndicators(.never)
                    .onAppear { if let id = model.openSkill { proxy.scrollTo(id, anchor: .center) } }
                }
            }
        }
        .padding(.horizontal, 48)
        .padding(.top, 8)
        .frame(maxWidth: 1080)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
}

struct SearchField: View {
    @Binding var text: String
    @FocusState private var focused: Bool

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(Color.inkSoft).accessibilityHidden(true)
            TextField("Chercher un skill", text: $text)
                .textFieldStyle(.plain)
                .focused($focused)
                .foregroundStyle(Color.ink)
                .onExitCommand { text = "" }
        }
        .font(.round(15))
        .padding(.horizontal, 15)
        .frame(width: 270, height: 40)
        .background(.white, in: .capsule)
        .overlay { if focused { Capsule().strokeBorder(Color.ink, lineWidth: 2) } }
        // ⌘F, comme partout sur Mac.
        .background { Button("Chercher") { focused = true }.keyboardShortcut("f").opacity(0).accessibilityHidden(true) }
    }
}

struct SkillRow: View {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityReduceMotion) private var still
    var row: Row
    @State private var removing = false
    @State private var keep = true

    private var open: Bool { model.openSkill == row.id }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 14) {
                Button {
                    withAnimation(still ? nil : .spring(duration: 0.35, bounce: 0.15)) { model.openSkill = open ? nil : row.id }
                    removing = false
                } label: {
                    HStack(spacing: 14) {
                        Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold)).rotationEffect(.degrees(open ? 90 : 0)).foregroundStyle(Color.inkSoft).accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(row.name).font(.round(16.5, .bold)).foregroundStyle(Color.ink).lineLimit(1)
                            Text(row.desc ?? "Sans description").font(.round(14)).foregroundStyle(Color.inkSoft).lineLimit(open ? 6 : 1).multilineTextAlignment(.leading)
                        }
                        Spacer(minLength: 12)
                        if let (text, color) = tag {
                            Text(text).font(.round(13, .bold)).foregroundStyle(color)
                        }
                    }
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityValue(open ? "ouvert" : "fermé")
                if model.busy?.key == "screen" && open { ProgressView().controlSize(.small) }
                Toggle("Actif : \(row.name)", isOn: Binding(get: { row.isOn }, set: toggle))
                    .labelsHidden()
                    .toggleStyle(.switch)
                    .tint(.leaf)
                    .disabled(!row.isWritable || model.busy != nil)
            }
            if open { details.transition(.opacity) }
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 12)
        .background(.white.opacity(row.isOn ? 1 : 0.6), in: .rect(cornerRadius: 22, style: .continuous))
    }

    private func toggle(_ on: Bool) {
        guard let folder = row.folder else { return }
        model.perform(on ? .enable(name: row.name, folder: folder, agents: nil) : .disable(row))
    }

    private var tag: (String, Color)? {
        if !row.isOn { return ("Désactivé", .inkSoft) }
        if row.isRisky { return row.needsReview ? ("Motif à risque", .alarm) : ("Relu", .inkSoft) }
        if row.hasUpdate { return ("Mise à jour", Color(hex: 0x1F5FD1)) }
        if row.warn == 1 { return ("À regarder", Color(hex: 0x9A5200)) }
        return nil
    }

    private var details: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(places).font(.round(14)).foregroundStyle(Color.inkSoft)
            Text(verbatim: row.path).font(.system(size: 12.5, design: .monospaced)).foregroundStyle(Color.inkSoft).lineLimit(1).truncationMode(.middle).textSelection(.enabled)
            if row.scan?.findings?.isEmpty == false { FindingList(row: row) }
            if removing {
                ConfirmBox(text: model.uninstallText(row), keep: ("Garder une sauvegarde", $keep), verb: "Désinstaller", destructive: true) {
                    removing = false
                    model.perform(.uninstall(row, backup: keep))
                } cancel: { removing = false }
            } else {
                HStack(spacing: 8) {
                    if row.isRisky, row.needsReview, row.mark?.risk != nil, row.isWritable {
                        Button("Relu, je le garde") { model.perform(.keepRisk(row)) }.buttonStyle(Pill())
                    }
                    Button("Montrer dans le Finder") { NSWorkspace.shared.activateFileViewerSelecting([URL(filePath: row.path)]) }.buttonStyle(Pill(quiet: true))
                    if row.isWritable { Button("Désinstaller") { keep = true; removing = true }.buttonStyle(Pill(tint: .alarm, quiet: true)) }
                }
                .disabled(model.busy != nil)
            }
        }
        .padding(.leading, 26)
        .padding(.bottom, 4)
    }

    private var places: String {
        let names = (row.ag ?? [:]).keys.sorted().map(model.state.agentName)
        let place = row.scope == "project" ? "Skill de projet" : names.isEmpty ? "Aucun agent ne le charge" : "Dans " + names.joined(separator: ", ")
        return [place, row.src == "local" || row.src == nil ? "copié à la main" : "depuis " + row.src!].joined(separator: " · ")
    }
}
