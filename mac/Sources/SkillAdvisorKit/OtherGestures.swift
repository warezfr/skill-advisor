import Foundation

/// Un serveur, un plugin ou une partie, chez un agent : ce qu'une route rend pour chaque écriture.
struct Place: Decodable, Sendable {
    var name: String?
    var agent: String?
    var part: String?
    var message: String?
    var reason: String?
}

/// Réponse des routes qui rendent une ligne par agent. Chaque route ne remplit que ses champs.
struct PlacesReply: Decodable, Sendable {
    var done: [Place]?
    var removed: [Place]?
    var applied: [Place]?
    var skipped: [Place]?
    var failed: [Place]?
    var backup: Backup?
    var backups: [Backup]?
    var warnings: [String]?
    var state: MachineState?
}

/// Réponse de `/api/agents/reset` : les skills et les serveurs, chacun avec ses sauvegardes et ses échecs.
private struct ResetReply: Decodable { var skills: Reply, mcp: Reply, state: MachineState? }

/// Réponse de `/api/plugins/install`.
private struct PluginReply: Decodable { var installed: Bool?, state: MachineState? }

extension EngineClient {
    func runOther(_ gesture: MachineGesture) async throws -> Outcome {
        switch gesture {
        // MARK: Plusieurs skills
        case .disableAll(let rows):
            let r = try await post("/api/skills/disable", ["names": .list(try rows.map { try name($0.folder) })])
            let done = r.done ?? []
            guard !done.isEmpty else { return failure(r, tr("Aucun skill n’a été désactivé.")) }
            return outcome(r, done.count.of("skill désactivé", "skills désactivés") + tr(". Rien n’est effacé."), undo: Undo(label: tr("Annuler¦défaire"), gesture: .enableAll(folders: done)))

        case .enableAll(let folders):
            let r = try await post("/api/skills/enable", ["names": .list(folders)])
            guard r.done?.isEmpty == false else { return failure(r, tr("Aucun skill n’a été réactivé.")) }
            return outcome(r, (r.done ?? []).count.of("skill réactivé", "skills réactivés") + ".", undo: Undo(label: tr("Annuler¦défaire"), gesture: .disableFolders(r.done ?? [])))

        case .uninstallAll(let rows, let backup):
            let r = try await post("/api/skills/remove", ["names": .list(try rows.map { try name($0.folder) }), "backup": .bool(backup)])
            let gone = r.removed ?? [], ids = (r.backups ?? []).map(\.id)
            guard !gone.isEmpty else { return failure(r, tr("Aucun skill n’a été désinstallé.")) }
            return outcome(r, gone.count.of("skill désinstallé", "skills désinstallés") + (ids.isEmpty ? tr(", sans sauvegarde.") : tr(". Une sauvegarde est gardée.")),
                           undo: ids.isEmpty ? nil : Undo(label: tr("Restaurer"), gesture: .restore(ids: ids, name: gone.joined(separator: ", "), overLink: false, force: [])))

        case .backupSkills(let rows, let label):
            var body: [String: JSON] = ["names": .list(try rows.map { try name($0.folder) })]
            if let label, !label.isEmpty { body["label"] = .string(label) }
            return report(try await post("/api/backups/create", body, as: PlacesReply.self), tr("Sauvegarde créée : ") + rows.count.of("skill", "skills") + ".")

        case .applySkills(let id, let name, let agents, let replace, let force):
            var body: [String: JSON] = ["id": .string(id), "agents": .list(agents), "conflict": replace ? "replace" : "skip"]
            if !force.isEmpty { body["force"] = .list(force) }
            return applied(try await post("/api/backups/apply", body, as: PlacesReply.self), name)

        // MARK: Serveurs MCP
        case .switchServer(let ref, let on, let agents):
            let r = try await post(on ? "/api/mcp/enable" : "/api/mcp/disable", body(ref, agents), as: PlacesReply.self)
            guard r.done?.isEmpty == false else { return report(r, tr("\(ref.name) n’a pas changé."), failed: true) }
            let at = place(agents, r.state)
            return report(r, on ? tr("\(ref.name) est réactivé\(at). Relancez l’agent pour le charger.") : tr("\(ref.name) est désactivé\(at). Ses réglages sont gardés."),
                          undo: Undo(label: tr("Annuler¦défaire"), gesture: .switchServer(ref, on: !on, agents: agents)))

        case .editServer(let ref, let patch, let agents, let backup):
            let r = try await post("/api/mcp/edit", body(ref, agents).merging(["set": .object(patch.fields), "backup": .bool(backup)]) { $1 }, as: PlacesReply.self)
            let done = r.done ?? [], ids = (r.backups ?? []).map(\.id)
            guard !done.isEmpty else { return report(r, tr("\(ref.name) avait déjà ces réglages."), failed: r.failed?.isEmpty == false) }
            return report(r, tr("\(ref.name) est modifié chez ") + done.compactMap(\.agent).uniqued().map { r.state?.agentName($0) ?? $0 }.listed + tr(". Relancez l’agent pour en tenir compte."),
                          undo: ids.isEmpty ? nil : Undo(label: tr("Remettre comme avant"), gesture: .restoreServers(ids: ids, name: ref.name, replace: true)))

        case .switchServers(let refs, let on):
            return try await each(refs, on ? tr("réactivé") : tr("désactivé"), undo: { done, _ in Undo(label: tr("Annuler¦défaire"), gesture: .switchServers(done, on: !on)) }) {
                try await self.post(on ? "/api/mcp/enable" : "/api/mcp/disable", self.body($0, nil), as: PlacesReply.self)
            }

        case .removeServers(let refs, let backup):
            return try await each(refs, tr("retiré"), note: backup ? tr(" Une sauvegarde de chacun est gardée.") : tr(" Sans sauvegarde."), undo: { done, ids in
                ids.isEmpty ? nil : Undo(label: tr("Restaurer"), gesture: .restoreServers(ids: ids, name: done.count.of("serveur", "serveurs"), replace: false))
            }) { try await self.post("/api/mcp/remove", self.body($0, nil).merging(["backup": .bool(backup)]) { $1 }, as: PlacesReply.self) }

        case .removeServer(let ref, let backup, let agents):
            let r = try await post("/api/mcp/remove", body(ref, agents).merging(["backup": .bool(backup)]) { $1 }, as: PlacesReply.self)
            guard r.removed?.isEmpty == false else { return report(r, tr("\(ref.name) n’a pas été retiré."), failed: true) }
            let ids = (r.backups ?? []).map(\.id)
            return report(r, tr("\(ref.name) est retiré de ") + (r.removed ?? []).count.of("agent", "agents") + (ids.isEmpty ? tr(", sans sauvegarde.") : tr(". Une sauvegarde est gardée.")),
                          undo: ids.isEmpty ? nil : Undo(label: tr("Restaurer"), gesture: .restoreServers(ids: ids, name: ref.name, replace: false)))

        case .backupServers(let refs, let secrets):
            let servers = refs.map { JSON.object(["name": .string($0.name), "scope": .string($0.scope)]) }
            let r = try await post("/api/mcp/backup", ["servers": .array(servers), "secrets": .bool(secrets)], as: PlacesReply.self)
            return report(r, tr("Sauvegarde créée : ") + refs.count.of("serveur MCP", "serveurs MCP") + (secrets ? tr(", valeurs secrètes comprises.") : tr(", sans valeur secrète.")))

        case .applyServers(let id, let name, let agents, let replace):
            return applied(try await post("/api/mcp/apply", ["id": .string(id), "agents": .list(agents), "conflict": replace ? "replace" : "skip"], as: PlacesReply.self), name)

        case .restoreServers(let ids, let name, let replace):
            var last = Outcome(text: "", failed: true)
            for id in ids {
                last = applied(try await post("/api/mcp/restore", ["id": .string(id), "conflict": replace ? "replace" : "skip"], as: PlacesReply.self), name, verb: tr("restauré"))
                if last.failed { break }
            }
            return last

        // MARK: Plugins
        case .plugin(let name, let title, let verb):
            let r = try await post("/api/plugins/action", ["name": .string(name), "verb": .string(verb.rawValue)], as: PlacesReply.self)
            guard r.done?.isEmpty == false else { return report(r, tr("\(title) n’a pas changé."), failed: true) }
            let back: PluginVerb? = verb == .enable ? .disable : verb == .disable ? .enable : nil
            return report(r, tr("\(title) \(verb.done). Relancez l’agent pour en tenir compte."), undo: back.map { Undo(label: tr("Annuler¦défaire"), gesture: .plugin(name: name, title: title, verb: $0)) })

        case .installPlugin(let id, let title, let project, let force):
            let r = try await post("/api/plugins/install", ["id": .string(id), "scope": project ? "project" : "global", "force": .bool(force)], as: PluginReply.self)
            guard r.installed == true else {
                return Outcome(text: tr("\(title) porte un motif à risque. Il n’a pas été installé."), failed: true,
                               undo: Undo(label: tr("Installer malgré tout"), gesture: .installPlugin(id: id, title: title, project: project, force: true)), state: r.state)
            }
            return Outcome(text: tr("\(title) installé. Relancez l’agent pour le charger."), state: r.state)

        // MARK: Agents
        case .addAgent(let name, let folder):
            return outcome(try await post("/api/agents/custom", ["name": .string(name), "dir": .string(folder)]), tr("\(name) est ajouté."))

        case .removeAgent(let id, let name):
            let r: Reply = try await send("DELETE", "/api/agents/custom/" + id)
            return outcome(r, tr("\(name) n’est plus suivi. Son dossier n’a pas changé."))

        case .showAgent(let id, let name, let shown):
            return outcome(try await post(shown ? "/api/agents/show" : "/api/agents/hide", ["id": .string(id)]), shown ? tr("\(name) est affiché.") : tr("\(name) est masqué. Rien n’a changé dans son dossier."),
                           undo: Undo(label: tr("Annuler¦défaire"), gesture: .showAgent(id: id, name: name, shown: !shown)))

        case .setTargets(let ids):
            return outcome(try await post("/api/agents/targets", ["ids": .list(ids)]), tr("Choix enregistré pour les prochaines installations."))

        case .emptyAgent(let id, let name, let backup):
            let r = try await post("/api/agents/empty", ["id": .string(id), "backup": .bool(backup)])
            let gone = r.removed ?? [], ids = (r.backups ?? []).map(\.id)
            guard !gone.isEmpty else { return failure(r, tr("Aucun skill à désinstaller chez \(name).")) }
            return outcome(r, gone.count.of("skill désinstallé", "skills désinstallés") + tr(" de \(name)") + (ids.isEmpty ? tr(", sans sauvegarde.") : tr(". Une sauvegarde est gardée.")),
                           undo: ids.isEmpty ? nil : Undo(label: tr("Restaurer"), gesture: .restore(ids: ids, name: tr("Les skills de \(name)"), overLink: false, force: [])))

        case .resetAgent(let id, let name, let skills, let servers, let backup):
            let r = try await post("/api/agents/reset", ["id": .string(id), "skills": .bool(skills), "mcp": .bool(servers), "backup": .bool(backup)], as: ResetReply.self)
            let gone = r.skills.removed ?? [], off = r.mcp.removed ?? []
            let saved = (r.skills.backups ?? []).map(\.id), copies = (r.mcp.backups ?? []).map(\.id)
            var trouble = [r.skills.failureText, r.mcp.failureText].compactMap { $0 }
            // Un lien cassé n'a plus de contenu : il est retiré, mais aucune sauvegarde ne peut le garder.
            let kept = Set((r.skills.backups ?? []).flatMap { ($0.items ?? []).map(\.name) }), empty = backup ? gone.filter { !kept.contains($0) } : []
            if !empty.isEmpty { trouble.append(pair(empty.listed, empty.count == 1 ? tr("lien cassé, sans contenu à sauvegarder") : tr("liens cassés, sans contenu à sauvegarder")) + ".") }
            guard !gone.isEmpty || !off.isEmpty else {
                return Outcome(text: trouble.isEmpty ? tr("\(name) était déjà vide.") : trouble.joined(separator: " "), failed: !trouble.isEmpty, state: r.state)
            }
            let what = [gone.isEmpty ? nil : gone.count.of("skill", "skills"), off.isEmpty ? nil : off.count.of("serveur MCP", "serveurs MCP")].compactMap { $0 }.listed
            let none = saved.isEmpty && copies.isEmpty
            return Outcome(text: ([tr("\(name) est remis à zéro : \(what) en moins") + (none ? tr(", sans sauvegarde.") : tr(". Une sauvegarde est gardée."))] + trouble).joined(separator: " "),
                           undo: none ? nil : Undo(label: tr("Restaurer"), gesture: .restoreAgent(name: name, skills: saved, servers: copies)), state: r.state)

        case .restoreAgent(let name, let skills, let servers):
            // Les serveurs d'abord : un skill à risque peut demander un second accord, qui ne porte que sur lui.
            var first: Outcome?
            if !servers.isEmpty { first = await perform(.restoreServers(ids: servers, name: tr("Ses serveurs MCP"), replace: false)) }
            guard !skills.isEmpty else { return first ?? Outcome(text: tr("Rien à restaurer.")) }
            var out = await perform(.restore(ids: skills, name: tr("Les skills de \(name)"), overLink: false, force: []))
            if let first {
                out.text = first.text + " " + out.text
                out.failed = out.failed || first.failed
                out.state = out.state ?? first.state
            }
            return out

        case .switchSkill(let title, let folder, let agent, let on):
            let r = try await post(on ? "/api/skills/enable" : "/api/skills/disable", ["names": .list([folder]), "agents": .list([agent])])
            guard r.done?.isEmpty == false else { return failure(r, tr("\(title) n’a pas changé.")) }
            return outcome(r, tr("\(title) est \(on ? tr("réactivé") : tr("désactivé"))\(place([agent], r.state))."), undo: Undo(label: tr("Annuler¦défaire"), gesture: .switchSkill(name: title, folder: folder, agent: agent, on: !on)))

        case .emptyShared(let rows, let backup):
            let r = try await post("/api/skills/remove", ["names": .list(try rows.map { try name($0.folder) }), "agents": ["shared"], "backup": .bool(backup)])
            let gone = r.removed ?? [], ids = (r.backups ?? []).map(\.id)
            guard !gone.isEmpty else { return failure(r, tr("Aucun skill à désinstaller dans le dossier partagé.")) }
            return outcome(r, gone.count.of("skill désinstallé", "skills désinstallés") + tr(" du dossier partagé") + (ids.isEmpty ? tr(", sans sauvegarde.") : tr(". Une sauvegarde est gardée.")),
                           undo: ids.isEmpty ? nil : Undo(label: tr("Restaurer"), gesture: .restore(ids: ids, name: tr("Les skills du dossier partagé"), overLink: false, force: [])))

        case .openProject(let folder):
            return outcome(try await post("/api/project", ["dir": folder.map { .string($0) } ?? .null]), folder == nil ? tr("Projet fermé.") : tr("Projet ouvert."))

        // MARK: Sauvegarde complète et fichiers
        case .backupMachine(let label, let parts, let secrets):
            var body: [String: JSON] = ["parts": .list(parts), "secrets": .bool(secrets)]
            if let label, !label.isEmpty { body["label"] = .string(label) }
            return report(try await post("/api/config/create", body, as: PlacesReply.self), tr("Sauvegarde complète créée."))

        case .importBackup(let file):
            guard let data = try? Data(contentsOf: file) else { throw EngineError(code: "FILE", message: tr("Le fichier n’a pas pu être lu.")) }
            let r: PlacesReply = try await send("POST", "/api/backups/import", body: .archive(data))
            return report(r, tr("\(r.backup?.title ?? tr("Sauvegarde")) importée. Rien n’est encore restauré."))

        case .disableFolders(let folders):
            let r = try await post("/api/skills/disable", ["names": .list(folders)])
            guard r.done?.isEmpty == false else { return failure(r, tr("Aucun skill n’a été désactivé.")) }
            return outcome(r, (r.done ?? []).count.of("skill désactivé", "skills désactivés") + ".", undo: Undo(label: tr("Annuler¦défaire"), gesture: .enableAll(folders: r.done ?? [])))

        default: throw EngineError(code: "GESTURE", message: tr("Geste inconnu."))
        }
    }

    /// Corps commun aux routes d'un serveur.
    private func body(_ ref: ServerRef, _ agents: [String]?) -> [String: JSON] {
        var body: [String: JSON] = ["name": .string(ref.name), "scope": .string(ref.scope)]
        if let agents { body[tr("agents")] = .list(agents) }
        return body
    }
    private func place(_ agents: [String]?, _ state: MachineState?) -> String {
        agents.map { tr(" chez \($0.map { state?.agentName($0) ?? $0 }.listed)") } ?? ""
    }

    /// Le même geste sur plusieurs serveurs. Un échec est dit, et n'arrête pas les suivants.
    private func each(_ refs: [ServerRef], _ verb: String, note: String = "", undo: ([ServerRef], [String]) -> Undo?, _ go: (ServerRef) async throws -> PlacesReply) async throws -> Outcome {
        var done: [ServerRef] = [], ids: [String] = [], trouble: [String] = [], state: MachineState?
        for ref in refs {
            do {
                let r = try await go(ref)
                state = r.state ?? state
                ids += (r.backups ?? []).map(\.id)
                if (r.done ?? r.removed)?.isEmpty == false { done.append(ref) }
                trouble += (r.failed ?? []).compactMap(\.message).uniqued().map { pair(ref.name, $0) }
            } catch let error as EngineError where error.code != EngineError.offline.code { trouble.append(pair(ref.name, error.message)) }
        }
        guard !done.isEmpty else { return Outcome(text: trouble.isEmpty ? tr("Rien n’a changé.") : trouble.joined(separator: " "), failed: true, state: state) }
        return Outcome(text: ([done.count.of("serveur \(verb)", "serveurs \(verb)s") + "." + note] + trouble).joined(separator: " "), undo: undo(done, ids), state: state)
    }

    private func report(_ r: PlacesReply, _ text: String, failed: Bool = false, undo: Undo? = nil) -> Outcome {
        let trouble = (r.failed ?? []).compactMap { f in f.message.map { pair([f.name ?? f.part, r.state.flatMap { s in f.agent.map(s.agentName) }].compactMap { $0 }.joined(separator: ", "), $0) } }
        return Outcome(text: (failed && !trouble.isEmpty ? trouble : [text] + (r.warnings ?? []) + trouble).joined(separator: " "), failed: failed, undo: undo, state: r.state)
    }

    /// Copie d'une sauvegarde vers des agents : ce qui est écrit, ce qui est laissé, et pourquoi.
    private func applied(_ r: PlacesReply, _ name: String, verb: String = tr("copié")) -> Outcome {
        let done = r.applied ?? [], left = r.skipped ?? []
        let agents = done.compactMap(\.agent).uniqued().map { r.state?.agentName($0) ?? $0 }
        var parts: [String] = []
        if !done.isEmpty { parts.append(tr("\(name) : \(verb) chez \(agents.joined(separator: ", ")).")) }
        if !left.isEmpty { parts.append(tr("Laissé : ") + left.map { ($0.name ?? name) + " (" + Self.reason($0.reason) + ")" }.uniqued().joined(separator: ", ") + ".") }
        if parts.isEmpty { parts.append(tr("Rien n’a été écrit.")) }
        return report(r, parts.joined(separator: " "), failed: done.isEmpty && left.allSatisfy { $0.reason != "identical" })
    }

    static func reason(_ code: String?) -> String {
        switch code {
        case "exists": tr("déjà présent, gardé")
        case "identical", "already-installed", "same": tr("déjà identique")
        case "rouge": tr("motif à risque, retenu")
        case "missing-agent-directory": tr("le dossier de l’agent n’existe pas dans ce projet")
        case let text?: text
        case nil: tr("laissé de côté")
        }
    }
}

extension [String] {
    /// « a, b et c »
    public var listed: String { count < 2 ? joined() : tr("\(dropLast().joined(separator: ", ")) et \(last!)") }
}

extension Int {
    /// « 3 skills » : le nombre et le mot, dans la langue en cours.
    public func of(_ one: Phrase, _ many: Phrase) -> String { formatted(.number.locale(Lang.current.locale)) + " " + tr(Lang.current.many(self) ? many : one) }
}
