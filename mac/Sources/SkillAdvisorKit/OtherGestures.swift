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

/// Réponse de `/api/plugins/install`.
private struct PluginReply: Decodable { var installed: Bool?, state: MachineState? }

extension EngineClient {
    func runOther(_ gesture: MachineGesture) async throws -> Outcome {
        switch gesture {
        // MARK: Plusieurs skills
        case .disableAll(let rows):
            let r = try await post("/api/skills/disable", ["names": .list(try rows.map { try name($0.folder) })])
            let done = r.done ?? []
            guard !done.isEmpty else { return failure(r, "Aucun skill n’a été désactivé.") }
            return outcome(r, done.count.of("skill désactivé", "skills désactivés") + ". Rien n’est effacé.", undo: Undo(label: "Annuler", gesture: .enableAll(folders: done)))

        case .enableAll(let folders):
            let r = try await post("/api/skills/enable", ["names": .list(folders)])
            guard r.done?.isEmpty == false else { return failure(r, "Aucun skill n’a été réactivé.") }
            return outcome(r, (r.done ?? []).count.of("skill réactivé", "skills réactivés") + ".", undo: Undo(label: "Annuler", gesture: .disableFolders(r.done ?? [])))

        case .uninstallAll(let rows, let backup):
            let r = try await post("/api/skills/remove", ["names": .list(try rows.map { try name($0.folder) }), "backup": .bool(backup)])
            let gone = r.removed ?? [], ids = (r.backups ?? []).map(\.id)
            guard !gone.isEmpty else { return failure(r, "Aucun skill n’a été désinstallé.") }
            return outcome(r, gone.count.of("skill désinstallé", "skills désinstallés") + (ids.isEmpty ? ", sans sauvegarde." : ". Une sauvegarde est gardée."),
                           undo: ids.isEmpty ? nil : Undo(label: "Restaurer", gesture: .restore(ids: ids, name: gone.joined(separator: ", "), overLink: false, force: [])))

        case .backupSkills(let rows, let label):
            var body: [String: JSON] = ["names": .list(try rows.map { try name($0.folder) })]
            if let label, !label.isEmpty { body["label"] = .string(label) }
            return report(try await post("/api/backups/create", body, as: PlacesReply.self), "Sauvegarde créée : " + rows.count.of("skill", "skills") + ".")

        case .applySkills(let id, let name, let agents, let replace, let force):
            var body: [String: JSON] = ["id": .string(id), "agents": .list(agents), "conflict": replace ? "replace" : "skip"]
            if !force.isEmpty { body["force"] = .list(force) }
            return applied(try await post("/api/backups/apply", body, as: PlacesReply.self), name)

        // MARK: Serveurs MCP
        case .switchServer(let ref, let on):
            let r = try await post(on ? "/api/mcp/enable" : "/api/mcp/disable", ["name": .string(ref.name), "scope": .string(ref.scope)], as: PlacesReply.self)
            guard r.done?.isEmpty == false else { return report(r, "\(ref.name) n’a pas changé.", failed: true) }
            return report(r, on ? "\(ref.name) est réactivé. Relancez l’agent pour le charger." : "\(ref.name) est désactivé. Ses réglages sont gardés.",
                          undo: Undo(label: "Annuler", gesture: .switchServer(ref, on: !on)))

        case .removeServer(let ref, let backup):
            let r = try await post("/api/mcp/remove", ["name": .string(ref.name), "scope": .string(ref.scope), "backup": .bool(backup)], as: PlacesReply.self)
            guard r.removed?.isEmpty == false else { return report(r, "\(ref.name) n’a pas été retiré.", failed: true) }
            let ids = (r.backups ?? []).map(\.id)
            return report(r, "\(ref.name) est retiré de " + (r.removed ?? []).count.of("agent", "agents") + (ids.isEmpty ? ", sans sauvegarde." : ". Une sauvegarde est gardée."),
                          undo: ids.isEmpty ? nil : Undo(label: "Restaurer", gesture: .restoreServers(ids: ids, name: ref.name, replace: false)))

        case .backupServers(let refs, let secrets):
            let servers = refs.map { JSON.object(["name": .string($0.name), "scope": .string($0.scope)]) }
            let r = try await post("/api/mcp/backup", ["servers": .array(servers), "secrets": .bool(secrets)], as: PlacesReply.self)
            return report(r, "Sauvegarde créée : " + refs.count.of("serveur MCP", "serveurs MCP") + (secrets ? ", valeurs secrètes comprises." : ", sans valeur secrète."))

        case .applyServers(let id, let name, let agents, let replace):
            return applied(try await post("/api/mcp/apply", ["id": .string(id), "agents": .list(agents), "conflict": replace ? "replace" : "skip"], as: PlacesReply.self), name)

        case .restoreServers(let ids, let name, let replace):
            var last = Outcome(text: "", failed: true)
            for id in ids {
                last = applied(try await post("/api/mcp/restore", ["id": .string(id), "conflict": replace ? "replace" : "skip"], as: PlacesReply.self), name, verb: "restauré")
                if last.failed { break }
            }
            return last

        // MARK: Plugins
        case .plugin(let name, let title, let verb):
            let r = try await post("/api/plugins/action", ["name": .string(name), "verb": .string(verb.rawValue)], as: PlacesReply.self)
            guard r.done?.isEmpty == false else { return report(r, "\(title) n’a pas changé.", failed: true) }
            let back: PluginVerb? = verb == .enable ? .disable : verb == .disable ? .enable : nil
            return report(r, "\(title) \(verb.done). Relancez l’agent pour en tenir compte.", undo: back.map { Undo(label: "Annuler", gesture: .plugin(name: name, title: title, verb: $0)) })

        case .installPlugin(let id, let title, let project, let force):
            let r = try await post("/api/plugins/install", ["id": .string(id), "scope": project ? "project" : "global", "force": .bool(force)], as: PluginReply.self)
            guard r.installed == true else {
                return Outcome(text: "\(title) porte un motif à risque. Il n’a pas été installé.", failed: true,
                               undo: Undo(label: "Installer malgré tout", gesture: .installPlugin(id: id, title: title, project: project, force: true)), state: r.state)
            }
            return Outcome(text: "\(title) installé. Relancez l’agent pour le charger.", state: r.state)

        // MARK: Agents
        case .addAgent(let name, let folder):
            return outcome(try await post("/api/agents/custom", ["name": .string(name), "dir": .string(folder)]), "\(name) est ajouté.")

        case .removeAgent(let id, let name):
            let r: Reply = try await send("DELETE", "/api/agents/custom/" + id)
            return outcome(r, "\(name) n’est plus suivi. Son dossier n’a pas changé.")

        case .showAgent(let id, let name, let shown):
            return outcome(try await post(shown ? "/api/agents/show" : "/api/agents/hide", ["id": .string(id)]), shown ? "\(name) est affiché." : "\(name) est masqué. Rien n’a changé dans son dossier.",
                           undo: Undo(label: "Annuler", gesture: .showAgent(id: id, name: name, shown: !shown)))

        case .setTargets(let ids):
            return outcome(try await post("/api/agents/targets", ["ids": .list(ids)]), "Choix enregistré pour les prochaines installations.")

        case .emptyAgent(let id, let name, let backup):
            let r = try await post("/api/agents/empty", ["id": .string(id), "backup": .bool(backup)])
            let gone = r.removed ?? [], ids = (r.backups ?? []).map(\.id)
            guard !gone.isEmpty else { return failure(r, "Aucun skill à désinstaller chez \(name).") }
            return outcome(r, gone.count.of("skill désinstallé", "skills désinstallés") + " de \(name)" + (ids.isEmpty ? ", sans sauvegarde." : ". Une sauvegarde est gardée."),
                           undo: ids.isEmpty ? nil : Undo(label: "Restaurer", gesture: .restore(ids: ids, name: "Les skills de \(name)", overLink: false, force: [])))

        case .emptyShared(let rows, let backup):
            let r = try await post("/api/skills/remove", ["names": .list(try rows.map { try name($0.folder) }), "agents": ["shared"], "backup": .bool(backup)])
            let gone = r.removed ?? [], ids = (r.backups ?? []).map(\.id)
            guard !gone.isEmpty else { return failure(r, "Aucun skill à désinstaller dans le dossier partagé.") }
            return outcome(r, gone.count.of("skill désinstallé", "skills désinstallés") + " du dossier partagé" + (ids.isEmpty ? ", sans sauvegarde." : ". Une sauvegarde est gardée."),
                           undo: ids.isEmpty ? nil : Undo(label: "Restaurer", gesture: .restore(ids: ids, name: "Les skills du dossier partagé", overLink: false, force: [])))

        case .openProject(let folder):
            return outcome(try await post("/api/project", ["dir": folder.map { .string($0) } ?? .null]), folder == nil ? "Projet fermé." : "Projet ouvert.")

        // MARK: Sauvegarde complète et fichiers
        case .backupMachine(let label, let parts, let secrets):
            var body: [String: JSON] = ["parts": .list(parts), "secrets": .bool(secrets)]
            if let label, !label.isEmpty { body["label"] = .string(label) }
            return report(try await post("/api/config/create", body, as: PlacesReply.self), "Sauvegarde complète créée.")

        case .importBackup(let file):
            guard let data = try? Data(contentsOf: file) else { throw EngineError(code: "FILE", message: "Le fichier n’a pas pu être lu.") }
            let r: PlacesReply = try await send("POST", "/api/backups/import", body: .archive(data))
            return report(r, "\(r.backup?.title ?? "Sauvegarde") importée. Rien n’est encore restauré.")

        case .disableFolders(let folders):
            let r = try await post("/api/skills/disable", ["names": .list(folders)])
            guard r.done?.isEmpty == false else { return failure(r, "Aucun skill n’a été désactivé.") }
            return outcome(r, (r.done ?? []).count.of("skill désactivé", "skills désactivés") + ".", undo: Undo(label: "Annuler", gesture: .enableAll(folders: r.done ?? [])))

        default: throw EngineError(code: "GESTURE", message: "Geste inconnu.")
        }
    }

    private func report(_ r: PlacesReply, _ text: String, failed: Bool = false, undo: Undo? = nil) -> Outcome {
        let trouble = (r.failed ?? []).compactMap { f in f.message.map { [f.name ?? f.part, r.state.flatMap { s in f.agent.map(s.agentName) }].compactMap { $0 }.joined(separator: ", ") + " : " + $0 } }
        return Outcome(text: (failed && !trouble.isEmpty ? trouble : [text] + (r.warnings ?? []) + trouble).joined(separator: " "), failed: failed, undo: undo, state: r.state)
    }

    /// Copie d'une sauvegarde vers des agents : ce qui est écrit, ce qui est laissé, et pourquoi.
    private func applied(_ r: PlacesReply, _ name: String, verb: String = "copié") -> Outcome {
        let done = r.applied ?? [], left = r.skipped ?? []
        let agents = done.compactMap(\.agent).uniqued().map { r.state?.agentName($0) ?? $0 }
        var parts: [String] = []
        if !done.isEmpty { parts.append("\(name) : \(verb) chez \(agents.joined(separator: ", ")).") }
        if !left.isEmpty { parts.append("Laissé : " + left.map { ($0.name ?? name) + " (" + Self.reason($0.reason) + ")" }.uniqued().joined(separator: ", ") + ".") }
        if parts.isEmpty { parts.append("Rien n’a été écrit.") }
        return report(r, parts.joined(separator: " "), failed: done.isEmpty && left.allSatisfy { $0.reason != "identical" })
    }

    static func reason(_ code: String?) -> String {
        switch code {
        case "exists": "déjà présent, gardé"
        case "identical", "already-installed", "same": "déjà identique"
        case "rouge": "motif à risque, retenu"
        case "missing-agent-directory": "le dossier de l’agent n’existe pas dans ce projet"
        case let text?: text
        case nil: "laissé de côté"
        }
    }
}

extension Int {
    public func of(_ one: String, _ many: String) -> String { formatted(.number.locale(Locale(identifier: "fr_FR"))) + " " + (self > 1 ? many : one) }
}
