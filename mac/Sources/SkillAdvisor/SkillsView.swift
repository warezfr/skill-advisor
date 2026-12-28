import SkillAdvisorKit
import SwiftUI

/// Mes skills : la liste à gauche, le skill ouvert à droite, et les gestes sur plusieurs à la fois.
struct SkillsView: View {
    @Environment(AppModel.self) private var model
    @State private var query = ""
    @State private var filter = Filter.all
    @State private var picked: Set<String> = []
    @State private var removing = false
    @State private var keep = true

    enum Filter: String, CaseIterable {
        case all = "Tous", review = "À voir", updates = "Mises à jour", off = "Désactivés"
        func keeps(_ row: Row) -> Bool {
            switch self {
            case .all: true
            case .review: row.isOn && (row.needsReview || row.hasBrokenLink || row.hasOtherCopy)
            case .updates: row.hasUpdate
            case .off: !row.isOn
            }
        }
    }

    private var rows: [Row] {
        model.state.mine
            .filter { row in model.skillsOf.map { row.ag?[$0] != nil || row.offAgents?.contains($0) == true } ?? true }
            .filter { filter.keeps($0) && (query.isEmpty || $0.name.localizedStandardContains(query) || ($0.desc ?? "").localizedStandardContains(query)) }
            .sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }
    private var selection: [Row] { model.state.mine.filter { picked.contains($0.id) && $0.isWritable } }
    private var open: Row? { model.state.mine.first { $0.id == model.openSkill } }

    var body: some View {
        Page(title: tr("Mes skills"), detail: tr("\(model.state.mine.count.of("skill", "skills")) dans \(model.state.presentAgents.count.of("agent", "agents"))")) {
            Button(tr("Chercher des mises à jour"), systemImage: "arrow.triangle.2.circlepath") { model.checkUpdates() }.buttonStyle(Pill()).disabled(model.busy != nil)
        } content: {
            HStack {
                Filters(options: Filter.allCases.compactMap { f in
                    let n = model.state.mine.count(where: f.keeps)
                    return f == .all || n > 0 || f == filter ? (f, "\(tr(any: f.rawValue)) \(n)") : nil
                }, pick: $filter)
                if let id = model.skillsOf { Button(tr("Chez \(model.state.agentName(id))"), systemImage: "xmark") { model.skillsOf = nil }.buttonStyle(Pill()).help(tr("Montrer les skills de tous les agents")) }
                Spacer()
                SearchField(prompt: tr("Chercher un skill"), text: $query).frame(width: 250)
            }
            Split(pinned: open != nil) {
                LazyVStack(alignment: .leading, spacing: 2) {
                    ForEach(rows) { row($0) }
                    if rows.isEmpty { Empty(model.state.mine.isEmpty ? tr("Aucun skill sur cette machine. Le conseil vous aide à choisir le premier.") : tr("Aucun skill ne correspond.")) }
                }
                .card(10)
                if !selection.isEmpty { bulk }
            } detail: {
                if let open { SkillDetail(row: open).id(open.id) } else {
                    VStack(alignment: .leading, spacing: 8) { Heading(tr("Un skill, en détail")); Small(tr("Ouvrez un skill pour voir où il est, ce que le contrôle a relevé et ce qu’une mise à jour changerait.")) }.card(18)
                }
            }
        }
        .onChange(of: model.state) { picked.formIntersection(model.state.mine.map(\.id)); removing = false }
        .onAppear { if open?.isOn == false { filter = .all } }
    }

    private func row(_ row: Row) -> some View {
        PickRow(title: row.name, text: row.desc ?? tr("Sans description"), on: model.openSkill == row.id, dim: !row.isOn) { model.openSkill = model.openSkill == row.id ? nil : row.id } leading: {
            Toggle(tr("Choisir \(row.name)"), isOn: Binding(get: { picked.contains(row.id) }, set: { if $0 { picked.insert(row.id) } else { picked.remove(row.id) } }))
                .labelsHidden().toggleStyle(.checkbox).disabled(!row.isWritable)
        } trailing: {
            let tag = row.tag
            Tag(tag.0, tag.1)
            Switch(label: tr("Actif : \(row.name)"), on: row.isOn) { on in
                guard let folder = row.folder else { return }
                model.perform(on ? .enable(name: row.name, folder: folder, agents: nil) : .disable(row))
            }
            .disabled(!row.isWritable || model.busy != nil)
        }
    }

    private var bulk: some View {
        VStack(alignment: .leading, spacing: 10) {
            if removing {
                ConfirmBox(text: tr("\(selection.map(\.name).listed) : retirés de tous vos agents."), keep: (tr("Garder une sauvegarde"), $keep), verb: tr("Désinstaller"), destructive: true) {
                    removing = false; model.perform(.uninstallAll(selection, backup: keep))
                } cancel: { removing = false }
            } else {
                HStack(spacing: 8) {
                    Text(selection.count.of("skill choisi", "skills choisis")).font(.title(14.5)).foregroundStyle(Color.ink)
                    Spacer()
                    Button(tr("Sauvegarder")) { model.perform(.backupSkills(selection, label: nil)) }.buttonStyle(Pill(quiet: true))
                    if selection.contains(where: \.isOn) { Button(tr("Désactiver")) { model.perform(.disableAll(selection.filter(\.isOn))) }.buttonStyle(Pill(quiet: true)) } else {
                        Button(tr("Réactiver")) { model.perform(.enableAll(folders: selection.compactMap(\.folder))) }.buttonStyle(Pill(quiet: true))
                    }
                    Button(tr("Désinstaller")) { keep = true; removing = true }.buttonStyle(Pill(quiet: true, danger: true))
                }
                .disabled(model.busy != nil)
            }
        }
        .card(14)
    }
}

extension Row {
    var tag: (String, Tone) {
        if !isOn { return (tr("Désactivé"), .plain) }
        if isRisky { return needsReview ? (tr("Motif à risque"), .bad) : (tr("Relu"), .plain) }
        if hasBrokenLink { return (tr("Lien cassé"), .link) }
        if isUnreadable { return (tr("Accès refusé"), .warn) }
        if hasOtherCopy { return (tr("Copie différente"), .warn) }
        if hasUpdate { return (tr("Mise à jour"), .info) }
        if warn == 1 { return (tr("À regarder"), .warn) }
        return (tr("En ordre"), .ok)
    }
}

struct SkillDetail: View {
    @Environment(AppModel.self) private var model
    var row: Row
    @State private var removing = false
    @State private var forcing = false
    @State private var guide = false
    @State private var keep = true
    @State private var preview: UpdatePreview?
    @State private var problem: String?

    var body: some View {
        Pinned { about } foot: { foot }.disabled(model.busy != nil)
        .task(id: row.hasUpdate) {
            guard row.hasUpdate, let folder = row.folder else { return }
            do { preview = try await model.read { try await $0.preview(update: folder) } } catch { problem = (error as? EngineError)?.message ?? tr("L’aperçu n’a pas pu être lu.") }
        }
    }

    private var about: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top) {
                Text(row.name).font(.title(19)).foregroundStyle(Color.ink).wraps().textSelection(.enabled)
                Spacer(minLength: 6)
                Tag(row.tag.0, row.tag.1)
            }
            Text(row.desc ?? tr("Sans description")).font(.body(14)).foregroundStyle(Color.ink).wraps()
            Small(places)
            if row.hasUpdate { update }
            perAgent
            ForEach(faults) { FaultLine(point: $0) }
            if row.scan?.findings?.isEmpty == false { Small(tr("Relevé par le contrôle")); FindingList(row: row) }
            if row.isRisky, row.needsReview, row.mark?.risk != nil, row.isWritable { Button(tr("Relu, je le garde")) { model.perform(.keepRisk(row)) }.buttonStyle(Pill(quiet: true)) }
            CodeBox(model.tilde(row.path))
            if guide { GuideLine(name: row.name); GuideText() }
        }
        .card(18)
    }

    @ViewBuilder private var foot: some View {
        if removing {
            ConfirmBox(text: model.uninstallText(row), keep: (tr("Garder une sauvegarde"), $keep), verb: tr("Désinstaller"), destructive: true) { removing = false; model.perform(.uninstall(row, backup: keep)) } cancel: { removing = false }
        } else {
            Flow(spacing: 8) {
                Button(tr("Ouvrir le dossier")) { Panels.reveal(row.path) }.buttonStyle(Pill(quiet: true))
                Button(guide ? tr("Fermer le guide") : tr("Guide")) { guide.toggle() }.buttonStyle(Pill(quiet: true))
                if row.isWritable {
                    Button(tr("Sauvegarder")) { model.perform(.backupSkills([row], label: nil)) }.buttonStyle(Pill(quiet: true))
                    Button(tr("Désinstaller")) { keep = true; removing = true }.buttonStyle(Pill(quiet: true, danger: true))
                }
            }
        }
    }

    /// Agents qui ont leur propre dossier : le skill s'y active ou s'y coupe sans toucher aux autres.
    @ViewBuilder private var perAgent: some View {
        let own = model.state.presentAgents.filter { $0.universal != true && (row.ag?[$0.id] != nil || row.offAgents?.contains($0.id) == true) }
        if row.isWritable, row.isOn, let folder = row.folder, (row.ag ?? [:]).count + (row.offAgents ?? []).count > 1, !own.isEmpty {
            ForEach(own) { a in
                HStack {
                    Text(tr("Actif chez \(a.name)")).font(.body(14)).foregroundStyle(Color.ink)
                    Spacer(minLength: 4)
                    Switch(label: tr("Actif chez \(a.name)"), on: row.ag?[a.id] != nil) { model.perform(.switchSkill(name: row.name, folder: folder, agent: a.id, on: $0)) }
                }
            }
        }
    }

    /// Liens et copies à régler : les mêmes points que sur l'accueil.
    private var faults: [Point] { model.state.points().filter { $0.row?.id == row.id && ($0.kind == .link || $0.kind == .copy) } }

    @ViewBuilder private var update: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(tr("Ce qui change")).font(.title(15)).foregroundStyle(Color.ink)
            if let p = preview {
                ForEach(p.files.prefix(8), id: \.path) { f in
                    HStack(spacing: 6) {
                        Text(verbatim: f.path).font(.code()).foregroundStyle(Color.ink).lineLimit(1).truncationMode(.middle)
                        Spacer(minLength: 4)
                        if let n = f.added?.count, n > 0 { Text("+\(n)").font(.code()).foregroundStyle(Tone.ok.ink) }
                        if let n = f.removed?.count, n > 0 { Text("−\(n)").font(.code()).foregroundStyle(Tone.bad.ink) }
                    }
                    .accessibilityElement(children: .combine)
                }
                if p.files.count > 8 { Small("Et \((p.files.count - 8).of("autre fichier", "autres fichiers")).") }
                HStack { Small(tr("Nouvelle version")); Spacer(); if let v = p.scan?.verdict.flatMap(Verdict.init) { Tag(v.text, v.tone) } }
                if p.isRisky, let f = p.scan?.findings { FindingList(f) }
                if forcing {
                    ConfirmBox(text: tr("La nouvelle version contient un motif à risque. Vos agents pourront suivre ces instructions."), keep: (tr("Garder une copie de la version actuelle"), $keep), verb: tr("Installer malgré tout"), destructive: true) { forcing = false; model.perform(.update([row], backup: keep, force: true)) } cancel: { forcing = false }
                } else {
                    Toggle(tr("Garder une copie de la version actuelle"), isOn: $keep).toggleStyle(.checkbox).font(.body(13.5)).foregroundStyle(Color.ink)
                    Flow(spacing: 8) {
                        Button(tr("Mettre à jour")) { if p.isRisky { forcing = true } else { model.perform(.update([row], backup: keep)) } }.buttonStyle(Pill())
                        if let hash = p.hash { Button(tr("Garder ma version")) { model.perform(.keepVersion(row, hash: hash)) }.buttonStyle(Pill(quiet: true)) }
                    }
                    Small(tr("Vos modifications dans ce dossier seront remplacées."))
                }
            } else if let problem { Small(problem) } else { ProgressView().controlSize(.small) }
        }
    }

    private var places: String {
        let names = (row.ag ?? [:]).keys.sorted().map(model.state.agentName)
        let place = row.scope == "project" ? tr("Skill de projet") : row.kind == "plugin" ? tr("Apporté par un plugin") : names.isEmpty ? tr("Aucun agent ne le charge") : tr("Dans ") + names.joined(separator: ", ")
        return [place, row.src == "local" || row.src == nil ? tr("copié à la main") : tr("depuis ") + row.src!].joined(separator: " · ")
    }
}

private struct FaultLine: View {
    @Environment(AppModel.self) private var model
    var point: Point
    @State private var asking: Action?

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(point.text).font(.title(14)).foregroundStyle(Color.ink).wraps()
            if let note = point.note { Small(note) }
            if let asking {
                ConfirmBox(text: model.question(asking, point), verb: asking.short, destructive: asking.isDestructive) { go(asking) } cancel: { self.asking = nil }
            } else {
                Flow(spacing: 8) {
                    ForEach(point.actions.filter { $0 != .disable && $0 != .uninstall }, id: \.self) { action in
                        Button(action.label) { if action == .keepCopy || action == .keepRisk { go(action) } else { asking = action } }.buttonStyle(Pill(quiet: action != point.actions.first))
                    }
                }
            }
        }
    }

    private func go(_ action: Action) {
        asking = nil
        if let gesture = point.gesture(action) { model.perform(gesture) }
    }
}
