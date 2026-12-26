import SkillAdvisorKit
import SwiftUI

/// Serveurs MCP : ceux de la machine, et le catalogue.
struct McpView: View {
    @Environment(AppModel.self) private var model
    @State private var catalog = false
    @State private var filter = Filter.all
    @State private var query = ""
    @State private var open: String?
    @State private var entry: String?
    @State private var picked: Set<String> = []
    @State private var limit = 40

    enum Filter: String, CaseIterable {
        case all = "Tous", on = "Actifs", off = "Désactivés", differs = "Réglages différents"
        func keeps(_ s: McpServer) -> Bool {
            switch self { case .all: true; case .on: s.isOn; case .off: !s.isOn; case .differs: s.differs == true }
        }
    }

    private var mine: McpInventory { model.state.mcp }
    private var servers: [McpServer] { mine.list.filter { filter.keeps($0) && (query.isEmpty || $0.name.localizedStandardContains(query) || $0.target.localizedStandardContains(query)) } }
    private var entries: [McpEntry] {
        (model.mcpCatalog?.servers ?? []).filter { query.isEmpty || $0.name.localizedStandardContains(query) || $0.id.localizedStandardContains(query) || ($0.description ?? "").localizedStandardContains(query) }
            .sorted { ($0.score?.total ?? -1, $1.name) > ($1.score?.total ?? -1, $0.name) }
    }

    var body: some View {
        let total = model.mcpCatalog?.servers.count
        Page(title: "Serveurs MCP", detail: mine.list.count.of("installé", "installés") + (total.map { ", \($0.grouped) au catalogue" } ?? "")) {
            if !catalog, !picked.isEmpty {
                Button("Sauvegarder la sélection", systemImage: "archivebox") { model.perform(.backupServers(mine.list.filter { picked.contains($0.id) }.map(\.ref), secrets: false)) }.buttonStyle(Pill()).disabled(model.busy != nil)
            }
        } content: {
            HStack {
                Filters(options: [(false, "Installés \(mine.list.count)"), (true, "Catalogue" + (total.map { " \($0.grouped)" } ?? ""))], pick: $catalog)
                if !catalog { Filters(options: Filter.allCases.compactMap { f in f == .all || f == filter || mine.list.contains(where: f.keeps) ? (f, f.rawValue) : nil }, pick: $filter) }
                Spacer()
                SearchField(prompt: "Chercher un serveur", text: $query).frame(minWidth: 150, maxWidth: 240)
            }
            Split {
                LazyVStack(alignment: .leading, spacing: 2) {
                    if catalog { catalogList } else { installedList }
                }
                .card(10)
            } detail: {
                if catalog {
                    if let e = model.mcpCatalog?.servers.first(where: { $0.id == entry }) { McpInstallCard(entry: e).id(e.id) } else { hint("Installer un serveur", "Choisissez un serveur pour voir sa commande exacte, ses variables et les agents où l’installer.") }
                } else if let s = mine.list.first(where: { $0.id == open }) { McpDetail(server: s).id(s.id) } else {
                    hint("Un serveur, en détail", "Ouvrez un serveur pour voir ce qu’il lance, chez quels agents, et quelles variables il lit.")
                }
            }
        }
        .onChange(of: model.planner.openServer, initial: true) { arrive() }
        .onChange(of: query) { limit = 40 }
        .onChange(of: model.state.mcp) { picked.formIntersection(mine.list.map(\.id)) }
    }

    /// Arrivée depuis une recommandation du Conseil.
    private func arrive() {
        guard let id = model.planner.openServer else { return }
        model.planner.openServer = nil
        catalog = true; entry = id
        query = model.mcpCatalog?.servers.first { $0.id == id }?.name ?? ""
    }

    @ViewBuilder private var installedList: some View {
        if let error = mine.error { Small(error).padding(12) }
        ForEach(mine.broken) { h in Text("\(h.name) : \(h.error ?? "réglages illisibles"). Rien n’y est écrit.").font(.body(13.5)).foregroundStyle(Tone.warn.ink).wraps().padding(12) }
        ForEach(servers) { s in
            PickRow(title: s.name, text: s.target, on: open == s.id, dim: !s.isOn) { open = open == s.id ? nil : s.id } leading: {
                Toggle("Choisir \(s.name)", isOn: Binding(get: { picked.contains(s.id) }, set: { if $0 { picked.insert(s.id) } else { picked.remove(s.id) } })).labelsHidden().toggleStyle(.checkbox)
            } trailing: {
                if s.scope == "project" { Tag("Projet", .info) }
                if s.differs == true { Tag("Réglages différents", .warn) }
                if let n = s.secrets, n > 0 { Tag(n.of("masqué", "masqués"), symbol: "key") }
                Text((s.ag ?? [:]).keys.sorted().map(model.state.agentName).joined(separator: ", ")).font(.body(13)).foregroundStyle(Color.inkSoft).lineLimit(1).frame(maxWidth: 150, alignment: .trailing)
                Switch(label: "Actif : \(s.name)", on: s.isOn) { model.perform(.switchServer(s.ref, on: $0)) }.disabled(model.busy != nil)
            }
        }
        if servers.isEmpty { Empty(mine.list.isEmpty ? "Aucun serveur MCP. Le catalogue en propose \(model.mcpCatalog?.servers.count.grouped ?? "")." : "Aucun serveur ne correspond.") }
    }

    @ViewBuilder private var catalogList: some View {
        if model.mcpCatalog == nil { ProgressView().frame(maxWidth: .infinity, minHeight: 200) }
        let list = entries
        ForEach(list.prefix(limit)) { e in
            PickRow(title: e.name, text: e.description ?? e.command, on: entry == e.id) { entry = entry == e.id ? nil : e.id } leading: { ScoreTile(score: e.score?.total) } trailing: {
                if e.vulns?.isEmpty == false { Tag("Vulnérabilité", .bad) }
                Tag(e.sourceText, e.verified == "domain" || e.verified == "github" ? .ok : .plain)
            }
        }
        if list.count > limit { Button("Afficher plus") { limit += 40 }.buttonStyle(Pill(quiet: true)).padding(12) }
        if list.isEmpty, model.mcpCatalog != nil { Empty("Aucun serveur ne correspond.") }
    }

    private func hint(_ title: String, _ text: String) -> some View { VStack(alignment: .leading, spacing: 8) { Heading(title); Small(text) }.card(18) }
}

private struct McpDetail: View {
    @Environment(AppModel.self) private var model
    var server: McpServer
    @State private var asking: Ask?
    @State private var keep = true
    @State private var secrets = false
    @State private var agents: Set<String> = []
    private enum Ask { case remove, backup, copy }

    /// Agents où ce serveur n'est pas encore.
    private var others: [McpInventory.Host] { (model.state.mcp.agents ?? []).filter { $0.error == nil && $0.scope != "project" && server.ag?[$0.id] == nil } }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack { Heading(server.name); Spacer(); Tag(server.isOn ? "Actif" : "Désactivé", server.isOn ? .ok : .plain) }
            Small(server.url == nil ? "Ce que l’agent lance" : "Ce que l’agent appelle")
            CodeBox(server.target)
            ForEach((server.ag ?? [:]).keys.sorted(), id: \.self) { id in
                ForEach(Array((server.ag?[id] ?? []).enumerated()), id: \.offset) { _, place in
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 1) { Text(model.state.agentName(id)).font(.title(14)).foregroundStyle(Color.ink); Small(place.path.map(model.tilde) ?? "") }
                        Spacer(minLength: 4)
                        if place.same == false { Tag("Différent", .warn) }
                    }
                }
            }
            if !server.variables.isEmpty { Small("Variables lues"); Flow { ForEach(server.variables, id: \.self) { Tag($0, symbol: "key") } } }
            switch asking {
            case .remove:
                ConfirmBox(text: "\(server.name) sera retiré de : \((server.ag ?? [:]).keys.sorted().map(model.state.agentName).listed).", keep: ("Garder une sauvegarde", $keep), verb: "Retirer", destructive: true) { asking = nil; model.perform(.removeServer(server.ref, backup: keep)) } cancel: { asking = nil }
            case .backup:
                ConfirmBox(text: secrets ? "Le fichier contiendra vos valeurs secrètes. Gardez-le pour vous." : "Les valeurs secrètes sont remplacées par le nom de leur variable.", keep: ("Inclure les valeurs secrètes", $secrets), verb: "Sauvegarder") { asking = nil; model.perform(.backupServers([server.ref], secrets: secrets)) } cancel: { asking = nil }
            case .copy: copy
            case nil:
                Flow(spacing: 8) {
                    if !others.isEmpty { Button("Copier vers un autre agent") { secrets = false; agents = []; asking = .copy }.buttonStyle(Pill()) }
                    Button("Sauvegarder") { secrets = false; asking = .backup }.buttonStyle(Pill(quiet: true))
                    Button("Retirer") { keep = true; asking = .remove }.buttonStyle(Pill(quiet: true, danger: true))
                }
            }
        }
        .disabled(model.busy != nil)
        .card(18)
    }

    private var copy: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(others) { h in CheckRow(title: h.name, on: Binding(get: { agents.contains(h.id) }, set: { if $0 { agents.insert(h.id) } else { agents.remove(h.id) } })) }
            ConfirmBox(text: "Une sauvegarde de \(server.name) est créée, puis copiée chez ces agents." + ((server.secrets ?? 0) > 0 && !secrets ? " Sans la valeur secrète, l’agent lira la variable du même nom." : ""), keep: (server.secrets ?? 0) > 0 ? ("Inclure les valeurs secrètes", $secrets) : nil, verb: "Copier") {
                guard !agents.isEmpty else { return }
                let (ref, to, before) = (server.ref, agents.sorted(), Set(model.state.backups.map(\.id)))
                asking = nil
                model.chain(.backupServers([ref], secrets: secrets)) { state in
                    state.backups.first { !before.contains($0.id) && $0.family == .mcp }.map { .applyServers(id: $0.id, name: ref.name, agents: to, replace: false) }
                }
            } cancel: { asking = nil }
        }
    }
}

struct McpInstallCard: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    var entry: McpEntry
    @State private var agents: Set<String>?
    @State private var values: [String: String] = [:]
    @State private var project = false
    @State private var reply: McpInstallReply?

    private var hosts: [McpInventory.Host] { (model.state.mcp.agents ?? []).filter { $0.error == nil && ($0.scope == "project") == project } }
    private var chosen: Set<String> { agents ?? Set(hosts.first { $0.id == "claude-code" }.map { [$0.id] } ?? hosts.prefix(1).map(\.id)) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top) { ScoreTile(score: entry.score?.total, size: 44); VStack(alignment: .leading, spacing: 1) { Heading(entry.name); Small(entry.sourceText + (entry.stars.map { " · \($0.grouped) étoiles" } ?? "")) } }
            if let d = entry.description { Text(d).font(.body(14)).foregroundStyle(Color.ink).wraps() }
            if let score = entry.score { ScoreBars(score: score) }
            Small(entry.install.type == "remote" ? "Adresse appelée" : "Commande exacte, version fixée")
            CodeBox(entry.command)
            if let v = entry.vulns, !v.isEmpty { Text("Vulnérabilité connue : \(v.joined(separator: ", ")).").font(.body(13.5)).foregroundStyle(Tone.bad.ink).wraps() }
            if entry.isFloating { Text("Cette image Docker n’a pas de version fixée : son contenu peut changer sans prévenir.").font(.body(13.5)).foregroundStyle(Tone.warn.ink).wraps() }
            Small("Dans quels agents")
            ForEach(hosts, id: \.id) { h in CheckRow(title: h.name, on: Binding(get: { chosen.contains(h.id) }, set: { on in var s = chosen; if on { s.insert(h.id) } else { s.remove(h.id) }; agents = s })) }
            if hosts.isEmpty { Small("Aucun agent trouvé pour cette portée.") }
            if model.state.project != nil { Toggle("Seulement dans le projet ouvert", isOn: $project).toggleStyle(.checkbox).font(.body(14)).foregroundStyle(Color.ink).onChange(of: project) { agents = nil } }
            ForEach(entry.variables) { v in
                InputField(label: v.name + (v.required == true ? "" : ", facultatif"), prompt: v.secret == true ? "Valeur secrète" : "Valeur", text: Binding(get: { values[v.name] ?? "" }, set: { values[v.name] = $0 }), secret: v.secret == true)
                if let d = v.description, !d.isEmpty { Small(d) }
            }
            if !entry.variables.isEmpty { Small("Laissé vide, l’agent lira la variable du même nom. Une valeur saisie est écrite dans les réglages de l’agent, sur cette machine.") }
            if let reply {
                Text(reply.text).font(.title(14)).foregroundStyle(reply.done ? Tone.ok.ink : Tone.warn.ink).wraps().textSelection(.enabled)
            }
            Flow(spacing: 8) {
                if reply?.held != nil { Button("Installer malgré tout") { install(force: true) }.buttonStyle(Pill(danger: true)) } else if reply?.isPresent == true { Button("Remplacer") { install(replace: true) }.buttonStyle(Pill(quiet: true)) } else {
                    Button("Installer dans " + chosen.count.of("agent", "agents")) { install() }.buttonStyle(Pill()).disabled(chosen.isEmpty)
                }
                if let link = entry.page { Button("Voir la source", systemImage: "arrow.up.right") { openURL(link) }.buttonStyle(Pill(quiet: true)) }
            }
        }
        .disabled(model.busy != nil)
        .card(18)
    }

    private func install(replace: Bool = false, force: Bool = false) {
        let order = McpOrder(id: entry.id, agents: chosen.sorted(), project: project, replace: replace, force: force, values: values)
        reply = nil
        model.job("Installation de \(entry.name)…") { client in
            let r = try await client.install(order)
            reply = r
            // Une valeur saisie ne reste pas à l'écran une fois écrite.
            if r.done { values = [:] }
            model.adopt(r.state)
        }
    }
}
