import SkillAdvisorKit
import SwiftUI

/// Plugins : chaque geste passe par la commande de l'agent, montrée avant de confirmer.
struct PluginsView: View {
    @Environment(AppModel.self) private var model
    @State private var catalog = false
    @State private var filter = Filter.all
    @State private var query = ""
    @State private var open: String?
    @State private var entry: String?
    @State private var limit = 40
    @State private var asked: PluginVerb?

    enum Filter: String, CaseIterable {
        case all = "Tous", on = "Actifs", off = "Désactivés", hooks = "Avec hooks"
        func keeps(_ p: Plugin) -> Bool {
            switch self { case .all: true; case .on: p.isOn; case .off: !p.isOn; case .hooks: p.contents?.hooks?.isEmpty == false }
        }
    }

    private var mine: PluginInventory { model.state.plugins }
    private var plugins: [Plugin] { mine.list.filter { filter.keeps($0) && (query.isEmpty || $0.label.localizedStandardContains(query) || ($0.contents?.description ?? "").localizedStandardContains(query)) } }
    private var entries: [PluginEntry] {
        (model.pluginCatalog?.plugins ?? []).filter { query.isEmpty || $0.label.localizedStandardContains(query) || $0.id.localizedStandardContains(query) || ($0.description ?? "").localizedStandardContains(query) }
            .sorted { ($0.score?.total ?? -1, $1.label) > ($1.score?.total ?? -1, $0.label) }
    }

    var body: some View {
        let total = model.pluginCatalog?.plugins.count
        Page(title: tr("Plugins"), detail: mine.list.count.of("installé", "installés") + (total.map { tr(", \($0.grouped) au catalogue") } ?? "")) {} content: {
            HStack {
                Filters(options: [(false, tr("Installés \(mine.list.count)")), (true, tr("Catalogue") + (total.map { " \($0.grouped)" } ?? ""))], pick: $catalog)
                if !catalog { Filters(options: Filter.allCases.compactMap { f in f == .all || f == filter || mine.list.contains(where: f.keeps) ? (f, tr(any: f.rawValue)) : nil }, pick: $filter) }
                Spacer()
                SearchField(prompt: tr("Chercher un plugin"), text: $query).frame(minWidth: 150, maxWidth: 240)
            }
            Split(pinned: (catalog ? entry : open) != nil) {
                LazyVStack(alignment: .leading, spacing: 2) { if catalog { catalogList } else { installedList } }.card(10)
            } detail: {
                if catalog {
                    if let e = model.pluginCatalog?.plugins.first(where: { $0.id == entry }) { PluginInstallCard(entry: e).id(e.id) } else { hint(tr("Installer un plugin"), tr("Choisissez un plugin pour voir sa note, sa source et la commande qui l’installera.")) }
                } else if let p = mine.list.first(where: { $0.id == open }) { PluginDetail(plugin: p, asked: $asked).id(p.id) } else {
                    hint(tr("Un plugin, en détail"), tr("Ouvrez un plugin pour voir ce qu’il apporte : skills, commandes, agents, serveurs MCP et hooks."))
                }
            }
        }
        .onChange(of: model.planner.openPlugin, initial: true) {
            guard let id = model.planner.openPlugin else { return }
            model.planner.openPlugin = nil
            catalog = true; entry = id
            query = model.pluginCatalog?.plugins.first { $0.id == id }?.label ?? ""
        }
        .onChange(of: query) { limit = 40 }
    }

    @ViewBuilder private var installedList: some View {
        if let error = mine.error { Small(error).padding(12) }
        ForEach(plugins) { p in
            PickRow(title: p.label, text: p.contents?.description ?? tr("Sans description"), on: open == p.id, dim: !p.isOn) { asked = nil; open = open == p.id ? nil : p.id } leading: {
                Image(systemName: "powerplug").font(.system(size: 14, weight: .medium)).foregroundStyle(Tone.link.ink).frame(width: 36, height: 36).background(Tone.link.fill, in: .rect(cornerRadius: 11)).accessibilityHidden(true)
            } trailing: {
                if let hooks = p.contents?.hooks, !hooks.isEmpty { Tag(hooks.count == 1 ? hooks[0] : hooks.count.of("hook", "hooks"), .warn) }
                if p.otherOnly == true { Tag(tr("Autre projet")) }
                Text((p.ag ?? [:]).keys.sorted().map(model.state.agentName).joined(separator: ", ")).font(.body(13)).foregroundStyle(Color.inkSoft).lineLimit(1)
                // L'interrupteur ouvre la confirmation : la commande se lit avant de partir.
                Switch(label: tr("Actif : \(p.label)"), on: p.isOn) { on in open = p.id; asked = on ? .enable : .disable }
                    .disabled(model.busy != nil || !mine.verbs(for: p).contains(p.isOn ? .disable : .enable))
            }
        }
        if plugins.isEmpty { Empty(mine.list.isEmpty ? tr("Aucun plugin sur cette machine.") : tr("Aucun plugin ne correspond.")) }
    }

    @ViewBuilder private var catalogList: some View {
        if model.pluginCatalog == nil {
            if let error = model.pluginError { CatalogError(text: error) } else { ProgressView().frame(maxWidth: .infinity, minHeight: 200) }
        }
        let list = entries, here = Set(mine.list.flatMap { ($0.ag ?? [:]).values.flatMap { $0 }.compactMap(\.pluginId) })
        ForEach(list.prefix(limit)) { e in
            PickRow(title: e.label, text: e.description ?? e.id, on: entry == e.id) { entry = entry == e.id ? nil : e.id } leading: { ScoreTile(score: e.score?.total) } trailing: {
                if here.contains(e.id) { Tag(tr("Déjà installé"), .info) } else if let v = e.verdict.flatMap(Verdict.init) { Tag(v.text, v.tone) }
                Small(model.state.agentName(e.agent)).fixedSize()
            }
        }
        if list.count > limit { Button(tr("Afficher plus")) { limit += 40 }.buttonStyle(Pill(quiet: true)).padding(12) }
        if list.isEmpty, model.pluginCatalog != nil { Empty(tr("Aucun plugin ne correspond.")) }
    }

    private func hint(_ title: String, _ text: String) -> some View { VStack(alignment: .leading, spacing: 8) { Heading(title); Small(text) }.card(18) }
}

private struct PluginDetail: View {
    @Environment(AppModel.self) private var model
    var plugin: Plugin
    @Binding var asked: PluginVerb?

    var body: some View { Pinned { about } foot: { foot }.disabled(model.busy != nil) }

    private var about: some View {
        let c = plugin.contents
        return VStack(alignment: .leading, spacing: 12) {
            HStack { Heading(plugin.label); Spacer(); Tag(plugin.isOn ? tr("Actif") : tr("Désactivé"), plugin.isOn ? .ok : .plain) }
            Text(c?.description ?? tr("Sans description")).font(.body(14)).foregroundStyle(Color.ink).wraps()
            Small([c?.author, c?.version.map { tr("version \($0)") }].compactMap { $0 }.joined(separator: " · "))
            Small(tr("Ce qu’il apporte"))
            Flow {
                if let n = c?.skills, n > 0 { Tag(n.of("skill", "skills"), .info) }
                if let n = c?.commands, n > 0 { Tag(n.of("commande", "commandes"), .info) }
                if let n = c?.agents, n > 0 { Tag(n.of("sous-agent", "sous-agents"), .info) }
                ForEach(c?.mcp ?? [], id: \.self) { Tag("MCP \($0)", .link) }
                ForEach(c?.hooks ?? [], id: \.self) { Tag(tr("Hook \($0)"), .warn) }
            }
            if c?.hooks?.isEmpty == false { Small(tr("Un hook s’exécute seul, sans vous demander, au moment indiqué.")) }
        }
        .card(18)
    }

    @ViewBuilder private var foot: some View {
        let verbs = model.state.plugins.verbs(for: plugin)
        if let verb = asked {
            let lines = model.state.plugins.commands(for: plugin, verb)
            Small(lines.count > 1 ? tr("Commandes lancées") : tr("Commande lancée"))
            CodeBox(lines.joined(separator: "\n"))
            ConfirmBox(text: question(verb), verb: word(verb), destructive: verb == .uninstall) { asked = nil; model.perform(.plugin(name: plugin.name, title: plugin.label, verb: verb)) } cancel: { asked = nil }
        } else if verbs.isEmpty {
            Small(tr("Ce plugin se gère depuis son agent : aucune commande ne permet de le changer d’ici."))
        } else {
            Flow(spacing: 8) {
                if verbs.contains(.update) { Button(tr("Mettre à jour…")) { asked = .update }.buttonStyle(Pill()) }
                if plugin.isOn, verbs.contains(.disable) { Button(tr("Désactiver…")) { asked = .disable }.buttonStyle(Pill(quiet: true)) }
                if !plugin.isOn, verbs.contains(.enable) { Button(tr("Réactiver…")) { asked = .enable }.buttonStyle(Pill(quiet: true)) }
                if verbs.contains(.uninstall) { Button(tr("Désinstaller…")) { asked = .uninstall }.buttonStyle(Pill(quiet: true, danger: true)) }
            }
        }
    }

    private func word(_ v: PluginVerb) -> String { switch v { case .enable: tr("Réactiver"); case .disable: tr("Désactiver"); case .update: tr("Mettre à jour"); case .uninstall: tr("Désinstaller") } }
    private func question(_ v: PluginVerb) -> String {
        switch v {
        case .enable: tr("\(plugin.label) sera chargé à la prochaine session") + (plugin.contents?.hooks?.isEmpty == false ? tr(", hooks compris.") : ".")
        case .disable: tr("\(plugin.label) ne sera plus chargé. Rien n’est effacé.")
        case .update: tr("La nouvelle version vient de sa source. Son contenu n’est pas contrôlé ici.")
        case .uninstall: tr("\(plugin.label) est retiré de l’agent. Aucune sauvegarde n’est faite : vous pourrez le réinstaller depuis sa source.")
        }
    }
}

private struct PluginInstallCard: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    var entry: PluginEntry
    @State private var asking = false
    @State private var project = false

    var body: some View {
        Pinned { about } foot: { foot }.disabled(model.busy != nil)
    }

    private var about: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top) { ScoreTile(score: entry.score?.total, size: 44); VStack(alignment: .leading, spacing: 1) { Heading(entry.label); Small([entry.author, entry.market].compactMap { $0 }.joined(separator: " · ")) } }
            Text(entry.description ?? tr("Sans description")).font(.body(14)).foregroundStyle(Color.ink).wraps()
            if let score = entry.score { ScoreBars(score: score) }
            if let v = entry.verdict.flatMap(Verdict.init) { HStack { Small(tr("Contrôle du contenu")); Spacer(); Tag(v.text, v.tone) } }
            Small(tr("Commande lancée"))
            CodeBox(entry.command + (entry.agent == "claude-code" ? " --scope " + (project ? "project" : "user") : ""))
            if model.state.project != nil, entry.agent == "claude-code" { Toggle(tr("Seulement dans le projet ouvert"), isOn: $project).toggleStyle(.checkbox).font(.body(14)).foregroundStyle(Color.ink) }
        }
        .card(18)
    }

    @ViewBuilder private var foot: some View {
        if let busy = model.busy { Working(text: busy.text) } else if asking {
            ConfirmBox(text: tr("Un plugin peut contenir des hooks, qui s’exécutent sans vous demander. Installer \(entry.label) pour \(model.state.agentName(entry.agent)) ?"), verb: tr("Installer")) { asking = false; model.perform(.installPlugin(id: entry.id, title: entry.label, project: project, force: false)) } cancel: { asking = false }
        } else {
            Flow(spacing: 8) {
                Button(tr("Installer…")) { asking = true }.buttonStyle(Pill())
                if let link = entry.page { Button(tr("Voir la source"), systemImage: "arrow.up.right") { openURL(link) }.buttonStyle(Pill(quiet: true)) }
            }
        }
    }
}
