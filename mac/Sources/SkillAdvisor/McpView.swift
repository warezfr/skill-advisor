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
    @State private var removing = false
    @State private var keep = true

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
        Page(title: tr("Serveurs MCP"), detail: mine.list.count.of("installé", "installés") + (total.map { tr(", \($0.grouped) au catalogue") } ?? "")) {
        } content: {
            HStack {
                Filters(options: [(false, tr("Installés \(mine.list.count)")), (true, tr("Catalogue") + (total.map { " \($0.grouped)" } ?? ""))], pick: $catalog)
                if !catalog { Filters(options: Filter.allCases.compactMap { f in f == .all || f == filter || mine.list.contains(where: f.keeps) ? (f, tr(any: f.rawValue)) : nil }, pick: $filter) }
                Spacer()
                SearchField(prompt: tr("Chercher un serveur"), text: $query).frame(minWidth: 150, maxWidth: 240)
            }
            Split(pinned: (catalog ? entry : open) != nil) {
                LazyVStack(alignment: .leading, spacing: 2) {
                    if catalog { catalogList } else { installedList }
                }
                .card(10)
                if !catalog, !selection.isEmpty { bulk }
            } detail: {
                if catalog {
                    if let e = model.mcpCatalog?.servers.first(where: { $0.id == entry }) { McpInstallCard(entry: e).id(e.id) } else { hint(tr("Installer un serveur"), tr("Choisissez un serveur pour voir sa commande exacte, ses variables et les agents où l’installer.")) }
                } else if let s = mine.list.first(where: { $0.id == open }) { McpDetail(server: s).id(s.id) } else {
                    hint(tr("Un serveur, en détail"), tr("Ouvrez un serveur pour voir ce qu’il lance, chez quels agents, et quelles variables il lit."))
                }
            }
        }
        .onChange(of: model.planner.openServer, initial: true) { arrive() }
        .onChange(of: query) { limit = 40 }
        .onChange(of: model.state.mcp) { picked.formIntersection(mine.list.map(\.id)); removing = false }
    }

    private var selection: [McpServer] { mine.list.filter { picked.contains($0.id) } }

    /// Les gestes sur plusieurs serveurs à la fois.
    private var bulk: some View {
        VStack(alignment: .leading, spacing: 10) {
            if removing {
                ConfirmBox(text: tr("\(selection.map(\.name).listed) : retirés de tous vos agents."), keep: (tr("Garder une sauvegarde"), $keep), verb: tr("Retirer"), destructive: true) {
                    removing = false; model.perform(.removeServers(selection.map(\.ref), backup: keep))
                } cancel: { removing = false }
            } else {
                HStack(spacing: 8) {
                    Text(selection.count.of("serveur choisi", "serveurs choisis")).font(.title(14.5)).foregroundStyle(Color.ink)
                    Spacer()
                    Button(tr("Sauvegarder")) { model.perform(.backupServers(selection.map(\.ref), secrets: false)) }.buttonStyle(Pill(quiet: true))
                    let on = selection.filter(\.isOn)
                    if on.isEmpty { Button(tr("Réactiver")) { model.perform(.switchServers(selection.map(\.ref), on: true)) }.buttonStyle(Pill(quiet: true)) } else {
                        Button(tr("Désactiver")) { model.perform(.switchServers(on.map(\.ref), on: false)) }.buttonStyle(Pill(quiet: true))
                    }
                    Button(tr("Retirer…")) { keep = true; removing = true }.buttonStyle(Pill(quiet: true, danger: true))
                }
                .disabled(model.busy != nil)
            }
        }
        .card(14)
    }

    /// Arrivée depuis une recommandation du Conseil, ou depuis un agent.
    private func arrive() {
        guard let id = model.planner.openServer else { return }
        model.planner.openServer = nil
        if mine.list.contains(where: { $0.id == id }) { catalog = false; filter = .all; query = ""; open = id; return }
        catalog = true; entry = id
        query = model.mcpCatalog?.servers.first { $0.id == id }?.name ?? ""
    }

    @ViewBuilder private var installedList: some View {
        if let error = mine.error { Small(error).padding(12) }
        ForEach(mine.broken) { h in Text(tr("\(h.name) : \(h.error ?? tr("réglages illisibles")). Rien n’y est écrit.")).font(.body(13.5)).foregroundStyle(Tone.warn.ink).wraps().padding(12) }
        ForEach(servers) { s in
            PickRow(title: s.name, text: s.target, on: open == s.id, dim: !s.isOn, minTitle: 120) { open = open == s.id ? nil : s.id } leading: {
                Toggle(tr("Choisir \(s.name)"), isOn: Binding(get: { picked.contains(s.id) }, set: { if $0 { picked.insert(s.id) } else { picked.remove(s.id) } })).labelsHidden().toggleStyle(.checkbox)
            } trailing: {
                if s.scope == "project" { Tag(tr("Projet"), .info) }
                if s.differs == true { Tag(tr("Réglages différents"), .warn) }
                if let n = s.secrets, n > 0 { Tag(n.of("masqué", "masqués"), symbol: "key") }
                Text((s.ag ?? [:]).keys.sorted().map(model.state.agentName).joined(separator: ", ")).font(.body(13)).foregroundStyle(Color.inkSoft).lineLimit(1).frame(maxWidth: 150, alignment: .trailing)
                Switch(label: tr("Actif : \(s.name)"), on: s.isOn) { model.perform(.switchServer(s.ref, on: $0)) }.disabled(model.busy != nil)
            }
        }
        if servers.isEmpty { Empty(mine.list.isEmpty ? model.mcpCatalog.map { tr("Aucun serveur MCP. Le catalogue en propose \($0.servers.count.grouped).") } ?? tr("Aucun serveur MCP.") : tr("Aucun serveur ne correspond.")) }
    }

    @ViewBuilder private var catalogList: some View {
        if model.mcpCatalog == nil {
            if let error = model.mcpError { CatalogError(text: error) } else { ProgressView().frame(maxWidth: .infinity, minHeight: 200) }
        }
        let list = entries
        ForEach(list.prefix(limit)) { e in
            PickRow(title: e.name, text: e.description ?? e.command, on: entry == e.id) { entry = entry == e.id ? nil : e.id } leading: { ScoreTile(score: e.score?.total) } trailing: {
                if e.vulns?.isEmpty == false { Tag(tr("Vulnérabilité"), .bad) }
                Tag(e.sourceText, e.verified == "domain" || e.verified == "github" ? .ok : .plain)
            }
        }
        if list.count > limit { Button(tr("Afficher plus")) { limit += 40 }.buttonStyle(Pill(quiet: true)).padding(12) }
        if list.isEmpty, model.mcpCatalog != nil { Empty(tr("Aucun serveur ne correspond.")) }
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
    private enum Ask: Equatable { case remove, removeFrom(String), backup, copy, edit }

    /// Agents où ce serveur n'est pas encore.
    private var others: [McpInventory.Host] { (model.state.mcp.agents ?? []).filter { $0.error == nil && $0.scope != "project" && server.ag?[$0.id] == nil } }

    var body: some View {
        if asking == .edit {
            // Le formulaire prend toute la place : il défile seul.
            ScrollView { McpEditor(server: server) { asking = nil }.padding(.bottom, 26) }.scrollBounceBehavior(.basedOnSize).disabled(model.busy != nil)
        } else { Pinned { about } foot: { foot }.disabled(model.busy != nil) }
    }

    private var about: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack { Heading(server.name); Spacer(); Tag(server.isOn ? tr("Actif") : tr("Désactivé"), server.isOn ? .ok : .plain) }
            Small(server.url == nil ? tr("Ce que l’agent lance") : tr("Ce que l’agent appelle"))
            CodeBox(server.target)
            Small(tr("Chez vos agents"))
            ForEach(hosts, id: \.self) { host($0) }
            if !server.variables.isEmpty { Small(tr("Variables lues")); Flow { ForEach(server.variables, id: \.self) { Tag($0, symbol: "key") } } }
        }
        .card(18)
    }

    @ViewBuilder private var foot: some View {
        switch asking {
        case .remove:
            ConfirmBox(text: tr("\(server.name) sera retiré de : \((server.ag ?? [:]).keys.sorted().map(model.state.agentName).listed)."), keep: (tr("Garder une sauvegarde"), $keep), verb: tr("Retirer"), destructive: true) { asking = nil; model.perform(.removeServer(server.ref, backup: keep)) } cancel: { asking = nil }
        case .removeFrom(let id):
            ConfirmBox(text: tr("\(server.name) sera retiré de \(model.state.agentName(id)). Les autres agents le gardent."), keep: (tr("Garder une sauvegarde"), $keep), verb: tr("Retirer"), destructive: true) { asking = nil; model.perform(.removeServer(server.ref, backup: keep, agents: [id])) } cancel: { asking = nil }
        case .edit: EmptyView()
        case .backup:
            ConfirmBox(text: secrets ? tr("Le fichier contiendra vos valeurs secrètes. Gardez-le pour vous.") : tr("Les valeurs secrètes sont remplacées par le nom de leur variable."), keep: (tr("Inclure les valeurs secrètes"), $secrets), verb: tr("Sauvegarder")) { asking = nil; model.perform(.backupServers([server.ref], secrets: secrets)) } cancel: { asking = nil }
        case .copy: copy
        case nil:
            Flow(spacing: 8) {
                Button(tr("Modifier…")) { asking = .edit }.buttonStyle(Pill())
                if !others.isEmpty { Button(tr("Copier vers un autre agent")) { secrets = false; agents = []; asking = .copy }.buttonStyle(Pill(quiet: true)) }
                Button(tr("Sauvegarder")) { secrets = false; asking = .backup }.buttonStyle(Pill(quiet: true))
                Button(hosts.count > 1 ? tr("Retirer partout…") : tr("Retirer…")) { keep = true; asking = .remove }.buttonStyle(Pill(quiet: true, danger: true))
            }
        }
    }

    private var hosts: [String] { (server.ag ?? [:]).keys.sorted() }

    /// Un agent : interrupteur, fichier de réglages, retrait chez lui seul.
    private func host(_ id: String) -> some View {
        let places = server.ag?[id] ?? [], path = places.compactMap(\.path).first
        return HStack(alignment: .top, spacing: 6) {
            VStack(alignment: .leading, spacing: 1) {
                Text(model.state.agentName(id)).font(.title(14)).foregroundStyle(Color.ink)
                Small(path.map(model.tilde) ?? "")
                if places.contains(where: { $0.same == false }) { Small(tr("Réglages différents des autres")) }
            }
            Spacer(minLength: 4)
            if let path { SmallButton(title: tr("Ouvrir les réglages de \(model.state.agentName(id))"), symbol: "doc.text") { Panels.edit(path) } }
            if hosts.count > 1 { SmallButton(title: tr("Retirer de \(model.state.agentName(id))"), symbol: "minus") { keep = true; asking = .removeFrom(id) } }
            Switch(label: tr("Actif chez \(model.state.agentName(id))"), on: server.isOn(id)) { model.perform(.switchServer(server.ref, on: $0, agents: [id])) }.padding(.top, 2)
        }
    }

    private var copy: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(others) { h in CheckRow(title: h.name, on: Binding(get: { agents.contains(h.id) }, set: { if $0 { agents.insert(h.id) } else { agents.remove(h.id) } })) }
            ConfirmBox(text: tr("Une sauvegarde de \(server.name) est créée, puis copiée chez ces agents.") + ((server.secrets ?? 0) > 0 && !secrets ? tr(" Sans la valeur secrète, l’agent lira la variable du même nom.") : ""), keep: (server.secrets ?? 0) > 0 ? (tr("Inclure les valeurs secrètes"), $secrets) : nil, verb: tr("Copier"), ready: !agents.isEmpty) {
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
    @State private var card = UUID()

    private var hosts: [McpInventory.Host] { (model.state.mcp.agents ?? []).filter { $0.error == nil && ($0.scope == "project") == project } }
    private var chosen: Set<String> { agents ?? Set(hosts.first { $0.id == "claude-code" }.map { [$0.id] } ?? hosts.prefix(1).map(\.id)) }

    var body: some View {
        Pinned { about } foot: { foot }.disabled(model.busy != nil)
            .onAppear { model.shownCard = card }
            // La carte suivante peut apparaître avant que celle-ci ne parte : elle garde son nom.
            .onDisappear { if model.shownCard == card { model.shownCard = nil } }
    }

    private var about: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top) { ScoreTile(score: entry.score?.total, size: 44); VStack(alignment: .leading, spacing: 1) { Heading(entry.name); Small(entry.sourceText + (entry.stars.map { tr(" · \($0.grouped) étoiles") } ?? "")) } }
            if let d = entry.description { Text(d).font(.body(14)).foregroundStyle(Color.ink).wraps() }
            if let score = entry.score { ScoreBars(score: score) }
            Small(entry.install.type == "remote" ? tr("Adresse appelée") : tr("Commande exacte, version fixée"))
            CodeBox(entry.command)
            if let v = entry.vulns, !v.isEmpty { Text(tr("Vulnérabilité connue : \(v.joined(separator: ", ")).")).font(.body(13.5)).foregroundStyle(Tone.bad.ink).wraps() }
            if entry.isFloating { Text(tr("Cette image Docker n’a pas de version fixée : son contenu peut changer sans prévenir.")).font(.body(13.5)).foregroundStyle(Tone.warn.ink).wraps() }
            Small(tr("Dans quels agents"))
            ForEach(hosts, id: \.id) { h in CheckRow(title: h.name, on: Binding(get: { chosen.contains(h.id) }, set: { on in var s = chosen; if on { s.insert(h.id) } else { s.remove(h.id) }; agents = s })) }
            if hosts.isEmpty { Small(tr("Aucun agent trouvé pour cette portée.")) }
            if model.state.project != nil { Toggle(tr("Seulement dans le projet ouvert"), isOn: $project).toggleStyle(.checkbox).font(.body(14)).foregroundStyle(Color.ink).onChange(of: project) { agents = nil } }
            ForEach(entry.variables) { v in
                InputField(label: v.name + (v.required == true ? "" : tr(", facultatif")), prompt: v.secret == true ? tr("Valeur secrète") : tr("Valeur"), text: Binding(get: { values[v.name] ?? "" }, set: { values[v.name] = $0 }), secret: v.secret == true)
                if let d = v.description, !d.isEmpty { Small(d) }
            }
            if !entry.variables.isEmpty { Small(tr("Laissé vide, l’agent lira la variable du même nom. Une valeur saisie est écrite dans les réglages de l’agent, sur cette machine.")) }
        }
        .card(18)
    }

    @ViewBuilder private var foot: some View {
        if let reply { Text(reply.text).font(.title(14)).foregroundStyle(reply.done ? Tone.ok.ink : Tone.warn.ink).wraps().textSelection(.enabled).announced(reply.text) }
        if let busy = model.busy { Working(text: busy.text) } else {
            Flow(spacing: 8) {
                if reply?.held != nil { Button(tr("Installer malgré tout")) { install(force: true) }.buttonStyle(Pill(danger: true)) } else if reply?.isPresent == true { Button(tr("Remplacer")) { install(replace: true) }.buttonStyle(Pill(quiet: true)) } else {
                    Button(tr("Installer dans ") + chosen.count.of("agent", "agents")) { install() }.buttonStyle(Pill()).disabled(chosen.isEmpty)
                }
                if let link = entry.page { Button(tr("Voir la source"), systemImage: "arrow.up.right") { openURL(link) }.buttonStyle(Pill(quiet: true)) }
            }
        }
    }

    private func install(replace: Bool = false, force: Bool = false) {
        let order = McpOrder(id: entry.id, agents: chosen.sorted(), project: project, replace: replace, force: force, values: values)
        reply = nil
        let (from, name) = (card, entry.name)
        model.job(tr("Installation de \(name)…")) { client in
            do {
                let r = try await client.install(order)
                reply = r
                // Une valeur saisie ne reste pas à l'écran une fois écrite.
                if r.done { values = [:] }
                model.adopt(r.state)
                // La carte n'est plus là (autre entrée, autre écran) : le résultat se dit en haut. Sinon elle seule l'écrit.
                if model.shownCard != from { model.notice = .init(text: pair(name, r.text), failed: !r.done) }
            } catch let error as EngineError { throw EngineError(code: error.code, message: pair(name, error.message)) }
        }
    }
}

/// Un catalogue illisible : la raison, et de quoi relancer la lecture.
struct CatalogError: View {
    @Environment(AppModel.self) private var model
    var text: String
    var body: some View {
        VStack(spacing: 0) {
            Empty(text).announced(text)
            Button(tr("Réessayer")) { model.reloadCatalogs() }.buttonStyle(Pill(quiet: true)).padding(.bottom, 24)
        }
        .frame(maxWidth: .infinity)
    }
}

/// Modifier un serveur sur place. Une valeur secrète reste cachée : un champ laissé vide la garde.
private struct McpEditor: View {
    @Environment(AppModel.self) private var model
    var server: McpServer
    var close: () -> Void
    /// Un agent, ou tous.
    @State private var agent: String?
    @State private var draft: McpDraft
    @State private var keep = true

    init(server: McpServer, close: @escaping () -> Void) {
        self.server = server
        self.close = close
        // Des réglages différents se modifient un agent à la fois : les mêmes arguments partout effaceraient l'écart.
        let first = server.differs == true ? server.ag?.keys.sorted().first : nil
        _agent = State(initialValue: first)
        _draft = State(initialValue: McpDraft(server.settings(of: first)))
    }

    var body: some View {
        let ids = (server.ag ?? [:]).keys.sorted()
        VStack(alignment: .leading, spacing: 12) {
            Heading(tr("Modifier \(server.name)"))
            if ids.count > 1 {
                Small(tr("Modifier chez"))
                Flow {
                    if server.differs != true { Chip(text: tr("Tous"), on: agent == nil) { pick(nil) } }
                    ForEach(ids, id: \.self) { id in Chip(text: model.state.agentName(id), on: agent == id) { pick(id) } }
                }
            }
            if draft.isRemote { InputField(label: tr("Adresse"), prompt: "https://", text: $draft.url) } else {
                InputField(label: tr("Commande"), prompt: "npx", text: $draft.command)
                if draft.canEditArgs {
                    VStack(alignment: .leading, spacing: 5) {
                        Text(tr("Arguments, un par ligne")).font(.body(13)).foregroundStyle(Color.inkSoft)
                        TextField(tr("Arguments"), text: $draft.args, prompt: Text(tr("Aucun")).foregroundStyle(Color.inkSoft), axis: .vertical)
                            .textFieldStyle(.plain).labelsHidden().font(.code()).foregroundStyle(Color.ink).lineLimit(2...12)
                            .padding(12).background(Color.soft, in: .rect(cornerRadius: 14, style: .continuous))
                        if draft.args.contains(McpSettings.mask) { Small(tr("•••• cache une valeur secrète. Laissez-le pour la garder.")) }
                    }
                } else { Small(tr("Les arguments de ce serveur se modifient dans son fichier de réglages.")) }
            }
            Small(draft.isRemote ? tr("En-têtes") : tr("Variables"))
            ForEach($draft.lines) { $line in
                HStack(alignment: .bottom, spacing: 6) {
                    if line.isNew {
                        VStack(spacing: 6) {
                            InputField(label: tr("Nom"), prompt: draft.isRemote ? "X-Api-Key" : "API_KEY", text: $line.name)
                            InputField(label: tr("Valeur"), prompt: tr("Valeur"), text: $line.value)
                        }
                    } else { InputField(label: line.name, prompt: line.isSecret ? tr("Valeur gardée") : tr("Vide"), text: $line.value, secret: line.isSecret) }
                    SmallButton(title: tr("Retirer \(line.name)"), symbol: "minus") { draft.lines.removeAll { $0.id == line.id } }.padding(.bottom, 5)
                }
            }
            Button(draft.isRemote ? tr("Ajouter un en-tête") : tr("Ajouter une variable"), systemImage: "plus") { draft.addLine() }.buttonStyle(Pill(quiet: true, height: 32))
            Toggle(tr("Garder une sauvegarde"), isOn: $keep).toggleStyle(.checkbox).font(.body(14)).foregroundStyle(Color.ink)
            Flow(spacing: 8) {
                Button(tr("Enregistrer")) {
                    guard let patch = draft.patch else { return }
                    model.perform(.editServer(server.ref, patch, agents: agent.map { [$0] }, backup: keep))
                    close()
                }
                .buttonStyle(Pill()).disabled(draft.patch == nil)
                Button(tr("Annuler"), action: close).buttonStyle(Pill(quiet: true)).keyboardShortcut(.cancelAction)
            }
        }
        .card(18)
    }

    private func pick(_ id: String?) {
        agent = id
        draft = McpDraft(server.settings(of: id))
    }
}
