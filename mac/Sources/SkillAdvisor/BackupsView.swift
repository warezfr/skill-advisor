import SkillAdvisorKit
import SwiftUI

/// Sauvegardes : les retrouver, les restaurer, les copier ailleurs, les échanger entre machines.
struct BackupsView: View {
    @Environment(AppModel.self) private var model
    @State private var filter = Filter.all
    @State private var open: String?

    enum Filter: String, CaseIterable {
        case all = "Toutes", skills = "Skills", mcp = "Serveurs MCP", config = "Complètes"
        func keeps(_ b: Backup) -> Bool {
            switch self { case .all: true; case .skills: b.family == .skills; case .mcp: b.family == .mcp; case .config: b.family == .config }
        }
    }

    var body: some View {
        let all = model.state.backups, list = all.filter(filter.keeps)
        Page(title: tr("Sauvegardes"), detail: all.count.of("gardée", "gardées") + tr(" sur cette machine")) {
            Button(tr("Importer un fichier"), systemImage: "square.and.arrow.down") { if let url = Panels.archive() { model.perform(.importBackup(url)) } }.buttonStyle(Pill()).disabled(model.busy != nil)
        } content: {
            Filters(options: Filter.allCases.compactMap { f in let n = all.count(where: f.keeps); return f == .all || n > 0 || f == filter ? (f, "\(tr(any: f.rawValue)) \(n)") : nil }, pick: $filter)
            Split {
                LazyVStack(alignment: .leading, spacing: 2) {
                    ForEach(list) { b in
                        PickRow(title: b.title, text: b.summary, on: open == b.id) { open = open == b.id ? nil : b.id } leading: {
                            Image(systemName: b.symbol).font(.system(size: 14, weight: .medium)).foregroundStyle(b.tone.ink).frame(width: 36, height: 36).background(b.tone.fill, in: .rect(cornerRadius: 11)).accessibilityHidden(true)
                        } trailing: {
                            if let d = b.date { Text(Dates.day(d)).font(.body(13)).foregroundStyle(Color.inkSoft).lineLimit(1).fixedSize() }
                        }
                    }
                    if list.isEmpty { Empty(tr("Aucune sauvegarde ici. Vous pouvez en garder une avant chaque désinstallation, ou tout sauvegarder à droite.")) }
                }
                .card(10)
            } detail: {
                if let b = all.first(where: { $0.id == open }) {
                    if b.family == .config { ConfigDetail(backup: b).id(b.id) } else { BackupDetail(backup: b).id(b.id) }
                }
                CreateCard()
            }
        }
        .onChange(of: all.map(\.id)) { old, new in
            // Une sauvegarde créée ou importée s'ouvre : c'est elle que l'on veut voir.
            if let fresh = new.first(where: { !old.contains($0) }) { open = fresh }
        }
    }
}

extension Backup {
    var symbol: String { switch family { case .skills: "square.stack.3d.up"; case .mcp: "server.rack"; case .config: "archivebox" } }
    var tone: Tone { switch family { case .skills: .warn; case .mcp: .link; case .config: .info } }
    var summary: String {
        var out: [String] = []
        if family == .config {
            if let n = parts?.skills?.count { out.append(n.of("skill", "skills")) }
            if let n = parts?.mcp?.count { out.append("\(n) MCP") }
            if let n = parts?.plugins?.count { out.append(n.of("plugin", "plugins")) }
        } else if names.count > 1 { out.append(family == .mcp ? names.count.of("serveur", "serveurs") : names.count.of("skill", "skills")) } else { out.append(family == .mcp ? 1.of("serveur", "serveurs") : 1.of("skill", "skills")) }
        if let size { out.append(size.formatted(.byteCount(style: .file).locale(Lang.current.locale))) }
        return out.joined(separator: " · ")
    }
    /// Variables que la sauvegarde ne contient pas : à définir avant d'utiliser les serveurs.
    var variables: [String] { Array(Set((items ?? []).flatMap { $0.vars ?? [] } + (parts?.mcp?.vars ?? []))).sorted() }
}

/// Exporter et supprimer : communs à toutes les sauvegardes.
private struct FileActions: View {
    @Environment(AppModel.self) private var model
    var backup: Backup
    @Binding var deleting: Bool

    var body: some View {
        if deleting {
            ConfirmBox(text: tr("La sauvegarde de \(backup.title) sera supprimée pour de bon."), verb: tr("Supprimer"), destructive: true) { deleting = false; model.perform(.deleteBackup(id: backup.id, name: backup.title)) } cancel: { deleting = false }
        } else {
            Flow(spacing: 8) {
                Button(tr("Exporter…")) {
                    let id = backup.id
                    guard let url = Panels.save(id + ".tgz") else { return }
                    model.job(tr("Export…")) { [model] client in
                        let data = try await client.export(backup: id)
                        do { try data.write(to: url, options: .atomic) } catch { throw EngineError(code: "FILE", message: tr("Le fichier n’a pas pu être écrit.")) }
                        model.notice = .init(text: tr("Exportée dans \(url.lastPathComponent)."))
                    }
                }
                .buttonStyle(Pill(quiet: true))
                Button(tr("Supprimer")) { deleting = true }.buttonStyle(Pill(quiet: true, danger: true))
            }
        }
    }
}

private struct BackupDetail: View {
    @Environment(AppModel.self) private var model
    var backup: Backup
    @State private var deleting = false
    @State private var copying = false
    @State private var replace = false
    @State private var agents: Set<String> = []

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Heading(backup.title)
            Small([backup.date.map { tr("Créée le ") + Dates.day($0) }, backup.summary].compactMap { $0 }.joined(separator: " · "))
            Flow { ForEach(Array((backup.items ?? []).enumerated()), id: \.offset) { _, i in Tag(i.name, i.verdict == Verdict.risk.rawValue ? .bad : .plain) } }
            if let from = backup.agents, !from.isEmpty { Small(tr("Vient de : ") + from.map(model.state.agentName).listed) }
            if !backup.variables.isEmpty { Small(tr("Variables à définir : ") + backup.variables.listed) }
            if copying {
                ForEach(places, id: \.0) { id, name in CheckRow(title: name, on: Binding(get: { agents.contains(id) }, set: { if $0 { agents.insert(id) } else { agents.remove(id) } })) }
                ConfirmBox(text: tr("Copie le contenu de cette sauvegarde chez ces agents. Ce qui existe déjà est gardé, sauf si vous cochez la case."), keep: (tr("Remplacer ce qui existe, avec sauvegarde"), $replace), verb: tr("Copier"), ready: !agents.isEmpty) {
                    guard !agents.isEmpty else { return }
                    copying = false
                    model.perform(backup.family == .mcp ? .applyServers(id: backup.id, name: backup.title, agents: agents.sorted(), replace: replace) : .applySkills(id: backup.id, name: backup.title, agents: agents.sorted(), replace: replace, force: []))
                } cancel: { copying = false }
            } else {
                Flow(spacing: 8) {
                    Button(tr("Restaurer")) {
                        model.perform(backup.family == .mcp ? .restoreServers(ids: [backup.id], name: backup.title, replace: false) : .restore(ids: [backup.id], name: backup.title, overLink: backup.origin == "replace", force: []))
                    }
                    .buttonStyle(Pill())
                    Button(tr("Copier vers d’autres agents")) { agents = []; replace = false; copying = true }.buttonStyle(Pill(quiet: true))
                }
                FileActions(backup: backup, deleting: $deleting)
            }
        }
        .disabled(model.busy != nil)
        .card(18)
    }

    private var places: [(String, String)] {
        backup.family == .mcp ? (model.state.mcp.agents ?? []).filter { $0.error == nil && $0.scope != "project" }.map { ($0.id, $0.name) } : model.targets(project: false).map { ($0.id, $0.name) }
    }
}

/// Sauvegarde complète : on lit ce qui va changer avant de restaurer.
private struct ConfigDetail: View {
    @Environment(AppModel.self) private var model
    var backup: Backup
    @State private var preview: ConfigPreview?
    @State private var problem: String?
    @State private var asking: Bool?
    @State private var force = false
    @State private var deleting = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Heading(backup.title)
            Small([backup.date.map { tr("Créée le ") + Dates.day($0) }, backup.summary].compactMap { $0 }.joined(separator: " · "))
            if let p = preview { content(p) } else if let problem { Small(problem) } else { ProgressView().controlSize(.small) }
            FileActions(backup: backup, deleting: $deleting)
        }
        .disabled(model.busy != nil)
        .card(18)
        .task(id: model.state) {
            do { let id = backup.id; preview = try await model.read { try await $0.preview(config: id) } } catch { problem = (error as? EngineError)?.message ?? tr("L’aperçu n’a pas pu être lu.") }
        }
    }

    @ViewBuilder private func content(_ p: ConfigPreview) -> some View {
        Text(tr("Aperçu avant de restaurer")).font(.title(15)).foregroundStyle(Color.ink)
        if let s = p.skills { line(tr("Skills"), new: s.filter { $0.status == "new" }.map(\.name), kept: s.count { $0.status == "exists" }) }
        if let s = p.mcp?.items { line(tr("Serveurs MCP"), new: Array(Set(s.filter { $0.status == "new" }.map(\.name))).sorted(), kept: Set(s.filter { $0.status == "exists" }.map(\.name)).count) }
        if let runs = p.mcp?.items?.filter({ $0.status == "new" }).compactMap(\.runs), !runs.isEmpty { CodeBox(runs.uniqued().joined(separator: "\n")) }
        if let c = p.settings?.custom, !c.isEmpty { line(tr("Agents ajoutés"), new: c.filter { $0.status == "new" }.map(\.name), kept: c.count { $0.status == "same" }) }
        if let v = p.mcp?.vars, !v.isEmpty { Small(tr("Variables à définir : ") + v.listed) }
        if !p.risky.isEmpty { Text(tr("Motif à risque : \(p.risky.listed). Retenu, sauf si vous cochez la case.")).font(.body(13.5)).foregroundStyle(Tone.bad.ink).wraps() }
        if let replace = asking {
            let risky = p.risky
            ConfirmBox(text: replace ? tr("Ce qui existe déjà sera sauvegardé, puis remplacé.") : tr("Seul ce qui manque est ajouté. Ce qui existe déjà ne change pas."), keep: risky.isEmpty ? nil : (tr("Restaurer aussi les motifs à risque"), $force), verb: tr("Restaurer"), destructive: replace) {
                asking = nil
                let id = backup.id, names = force ? risky : []
                model.job(tr("Restauration…")) { [model] client in
                    let out = try await client.restore(config: id, replace: replace, force: names)
                    model.adopt(out.state)
                    model.notice = .init(text: out.text, failed: out.failed)
                }
            } cancel: { asking = nil }
        } else {
            Flow(spacing: 8) {
                Button(tr("Restaurer sans remplacer")) { force = false; asking = false }.buttonStyle(Pill())
                Button(tr("Remplacer, avec sauvegarde")) { force = false; asking = true }.buttonStyle(Pill(quiet: true))
            }
        }
        if let plugins = p.plugins, !plugins.isEmpty {
            Text(tr("Plugins, un par un")).font(.title(15)).foregroundStyle(Color.ink)
            ForEach(plugins) { step in
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(step.name).font(.title(14)).foregroundStyle(Color.ink)
                        Small([step.repo ?? step.market, step.hooks?.isSet == true ? tr("contient des hooks") : nil, step.why.flatMap { $0.isEmpty ? nil : $0 }].compactMap { $0 }.joined(separator: " · "))
                    }
                    Spacer(minLength: 6)
                    switch step.status {
                    case "installed": Tag(tr("Déjà là"), .ok)
                    case "auto":
                        Button(tr("Réinstaller")) {
                            let id = backup.id, index = step.index
                            model.job(tr("Installation de \(step.name)…")) { [model] client in
                                let out = try await client.reinstall(plugin: index, of: id)
                                model.adopt(out.state)
                                model.notice = .init(text: pair(step.name, out.text), failed: out.failed)
                            }
                        }
                        .buttonStyle(Pill(quiet: true, height: 32))
                    case "no-cli": Tag(tr("Agent absent"), .warn)
                    default: Tag(tr("À la main"))
                    }
                }
            }
        }
    }

    private func line(_ title: String, new: [String], kept: Int) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack { Text(title).font(.title(14)); Spacer(); Text([new.isEmpty ? nil : new.count.of("nouveau", "nouveaux"), tr("\(kept) déjà là")].compactMap { $0 }.joined(separator: ", ")).font(.body(13.5)) }.foregroundStyle(Color.ink)
            if !new.isEmpty { Small(new.listed) }
        }
    }
}

private struct CreateCard: View {
    @Environment(AppModel.self) private var model
    @State private var parts: Set<String> = ["settings", "skills", "mcp", "plugins"]
    @State private var secrets = false
    @State private var label = ""

    var body: some View {
        let s = model.state
        VStack(alignment: .leading, spacing: 11) {
            Heading(tr("Tout sauvegarder"))
            Small(tr("Une seule sauvegarde pour retrouver cette configuration ici ou sur une autre machine."))
            part("skills", tr("Skills"), s.mine.count.of("skill", "skills") + tr(", copies comprises"))
            part("mcp", tr("Serveurs MCP"), s.mcp.list.count.of("serveur", "serveurs") + (secrets ? "" : tr(", secrets remplacés par des variables")))
            part("plugins", tr("Plugins"), s.plugins.list.count.of("plugin", "plugins") + tr(", comme recette de réinstallation"))
            part("settings", tr("Réglages de Skill Advisor"), tr("Agents ajoutés, masqués et cibles"))
            CheckRow(title: tr("Inclure les valeurs secrètes"), note: secrets ? tr("Le fichier contiendra vos clés : gardez-le pour vous.") : nil, on: $secrets).disabled(!parts.contains("mcp"))
            InputField(label: tr("Nom"), prompt: tr("Configuration"), text: Binding(get: { label }, set: { label = String($0.prefix(80)) }))
            Button(tr("Créer la sauvegarde")) {
                model.perform(.backupMachine(label: label.trimmingCharacters(in: .whitespaces), parts: parts.sorted(), secrets: secrets && parts.contains("mcp")))
                label = ""; secrets = false
            }
            .buttonStyle(Pill(wide: true)).disabled(parts.isEmpty || model.busy != nil)
        }
        .card(18)
    }

    private func part(_ id: String, _ title: String, _ note: String) -> some View {
        CheckRow(title: title, note: note, on: Binding(get: { parts.contains(id) }, set: { if $0 { parts.insert(id) } else { parts.remove(id) } }))
    }
}
