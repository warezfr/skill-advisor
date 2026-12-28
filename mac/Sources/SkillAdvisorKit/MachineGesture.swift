import Foundation

/// Un geste sur la machine. Chaque cas correspond à une route du moteur, avec les mêmes corps que l'interface web.
public indirect enum MachineGesture: Sendable, Equatable {
    case disable(Row)
    case enable(name: String, folder: String, agents: [String]?)
    case uninstall(Row, backup: Bool)
    case repair(Repair, Row, agent: String)
    case keepRisk(Row)
    case keepCopy(Row, agent: String)
    case forget(kind: String, name: String, folder: String, agent: String?)
    /// `force` : installer aussi une version retenue pour motif à risque, après l'avoir montrée.
    case update([Row], backup: Bool, force: Bool = false)
    /// Garder la version installée : ce point ne revient qu'avec une version plus récente. `hash` vient de l'aperçu.
    case keepVersion(Row, hash: String)
    case undoLink(name: String, folder: String, agent: String)
    case restore(ids: [String], name: String, overLink: Bool, force: [String])
    case deleteBackup(id: String, name: String)

    // Plusieurs skills à la fois.
    case disableAll([Row])
    case enableAll(folders: [String])
    case disableFolders([String])
    case uninstallAll([Row], backup: Bool)
    case backupSkills([Row], label: String?)
    case applySkills(id: String, name: String, agents: [String], replace: Bool, force: [String])

    // Serveurs MCP.
    /// `agents` : seulement chez eux ; sans liste, partout où le serveur est réglé.
    case switchServer(ServerRef, on: Bool, agents: [String]? = nil)
    case removeServer(ServerRef, backup: Bool, agents: [String]? = nil)
    case editServer(ServerRef, McpPatch, agents: [String]?, backup: Bool)
    case switchServers([ServerRef], on: Bool)
    case removeServers([ServerRef], backup: Bool)
    case backupServers([ServerRef], secrets: Bool)
    case applyServers(id: String, name: String, agents: [String], replace: Bool)
    case restoreServers(ids: [String], name: String, replace: Bool)

    // Plugins, par la commande de leur agent.
    case plugin(name: String, title: String, verb: PluginVerb)
    case installPlugin(id: String, title: String, project: Bool, force: Bool)

    // Agents, projet, sauvegarde complète.
    case addAgent(name: String, folder: String)
    case removeAgent(id: String, name: String)
    case showAgent(id: String, name: String, shown: Bool)
    case setTargets([String])
    case emptyAgent(id: String, name: String, backup: Bool)
    /// Retire les skills, les serveurs MCP, ou les deux. Le programme, ses plugins et ses autres réglages restent.
    case resetAgent(id: String, name: String, skills: Bool, servers: Bool, backup: Bool)
    case restoreAgent(name: String, skills: [String], servers: [String])
    /// Un skill, chez un seul agent.
    case switchSkill(name: String, folder: String, agent: String, on: Bool)
    /// Retire des skills du dossier partagé, donc de tous les agents qui le lisent.
    case emptyShared([Row], backup: Bool)
    case openProject(String?)
    case backupMachine(label: String?, parts: [String], secrets: Bool)
    case importBackup(URL)

    public enum Repair: String, Sendable { case relink, unlink, align }

    /// Skill visé, à rappeler quand le résultat s'affiche loin de sa ligne.
    public var subject: String? {
        switch self {
        case .disable(let row), .uninstall(let row, _), .keepRisk(let row), .keepCopy(let row, _), .repair(_, let row, _), .keepVersion(let row, _): row.name
        default: nil
        }
    }

    public var progress: String {
        switch self {
        case .disable, .disableAll, .disableFolders: tr("Désactivation…")
        case .enable, .enableAll: tr("Réactivation…")
        case .uninstall, .uninstallAll: tr("Désinstallation…")
        case .repair: tr("Réparation…")
        case .keepRisk, .keepCopy, .keepVersion, .forget, .addAgent, .removeAgent, .showAgent, .setTargets, .openProject: tr("Enregistrement…")
        case .update: tr("Mise à jour…")
        case .undoLink: tr("Annulation…")
        case .restore, .restoreServers, .restoreAgent: tr("Restauration…")
        case .deleteBackup: tr("Suppression…")
        case .backupSkills, .backupServers, .backupMachine: tr("Sauvegarde…")
        case .applySkills, .applyServers: tr("Copie vers d’autres agents…")
        case .switchServer(_, let on, _), .switchServers(_, let on), .switchSkill(_, _, _, let on): on ? tr("Réactivation…") : tr("Désactivation…")
        case .removeServer, .removeServers: tr("Retrait…")
        case .editServer: tr("Modification…")
        case .resetAgent: tr("Remise à zéro…")
        case .plugin(_, _, let verb): verb.progress
        case .installPlugin: tr("Installation…")
        case .emptyAgent, .emptyShared: tr("Désinstallation…")
        case .importBackup: tr("Import…")
        }
    }
}

/// Le geste qui défait le précédent.
public struct Undo: Sendable, Equatable {
    public var label: String
    public var gesture: MachineGesture
    public init(label: String, gesture: MachineGesture) {
        self.label = label
        self.gesture = gesture
    }
}

/// Résultat d'un geste, prêt à afficher.
public struct Outcome: Sendable {
    public var text: String
    public var failed = false
    public var undo: Undo?
    /// Le nouvel état, quand le moteur l'a rendu.
    public var state: MachineState?
    /// Dossiers dont la nouvelle version a été retenue pour motif à risque.
    public var held: [String] = []
}

extension EngineClient {
    /// Fait un geste. Un échec est un résultat comme un autre : il dit ce qui s'est passé, et rien n'est caché.
    public func perform(_ gesture: MachineGesture) async -> Outcome {
        do { return try await run(gesture) } catch let error as EngineError {
            var out = Outcome(text: error.message, failed: true)
            // Le contenu a changé depuis l'affichage : l'écran est relu pour montrer ce qui est vraiment là.
            if error.code == "CHANGED" || error.code == "AMBIGUOUS" { out.state = try? await state() }
            return out
        } catch { return Outcome(text: tr("Opération interrompue."), failed: true) }
    }

    func run(_ gesture: MachineGesture) async throws -> Outcome {
        switch gesture {
        case .disable(let row):
            let folder = try name(row.folder)
            let r = try await post("/api/skills/disable", ["names": [folder]])
            guard r.done?.isEmpty == false else { return failure(r, tr("\(row.name) n’a pas été désactivé.")) }
            return outcome(r, tr("Désactivé. Rien n’est effacé."), undo: Undo(label: tr("Annuler¦défaire"), gesture: .enable(name: row.name, folder: folder, agents: row.activeAgents)))

        case .enable(let name, let folder, let agents):
            var body: [String: JSON] = ["names": [folder]]
            if let agents { body[tr("agents")] = .list(agents) }
            let r = try await post("/api/skills/enable", body)
            guard r.done?.isEmpty == false else { return failure(r, tr("\(name) n’a pas été réactivé.")) }
            return outcome(r, tr("\(name) réactivé."))

        case .uninstall(let row, let backup):
            let r = try await post("/api/skills/remove", ["names": [try name(row.folder)], "backup": .bool(backup)])
            guard r.removed?.isEmpty == false else { return failure(r, tr("\(row.name) n’a pas été désinstallé.")) }
            let ids = (r.backups ?? []).map(\.id)
            return outcome(r, ids.isEmpty ? tr("Désinstallé, sans sauvegarde.") : tr("Désinstallé. Une sauvegarde est gardée."),
                           undo: ids.isEmpty ? nil : Undo(label: tr("Restaurer"), gesture: .restore(ids: ids, name: row.name, overLink: false, force: [])))

        case .repair(let mode, let row, let agent):
            let folder = try name(row.strictFolder)
            let r = try await post("/api/skills/repair", ["name": .string(folder), "agent": .string(agent), "mode": .string(mode.rawValue)])
            switch mode {
            case .relink, .unlink:
                return outcome(r, mode == .relink ? tr("Lien réparé.") : tr("Lien retiré."), undo: Undo(label: tr("Annuler¦défaire"), gesture: .undoLink(name: row.name, folder: folder, agent: agent)))
            case .align:
                let undo = r.repaired?.backup.map { Undo(label: tr("Restaurer"), gesture: .restore(ids: [$0], name: row.name, overLink: true, force: [])) }
                return outcome(r, tr("Même copie partout. L’ancienne est sauvegardée."), undo: undo)
            }

        case .keepRisk(let row):
            let folder = try name(row.folder)
            let r = try await post("/api/reviewed", ["kind": "risk", "name": .string(folder), "hash": .string(row.mark?.risk ?? ""), "on": true])
            return outcome(r, tr("Relu et gardé. Le point revient si le contenu change."), undo: Undo(label: tr("Annuler¦défaire"), gesture: .forget(kind: "risk", name: row.name, folder: folder, agent: nil)))

        case .keepCopy(let row, let agent):
            let folder = try name(row.folder)
            let hash = row.mark?.copy?[agent] ?? nil
            let r = try await post("/api/reviewed", ["kind": "copy", "name": .string(folder), "agent": .string(agent), "hash": .string(hash ?? ""), "on": true])
            return outcome(r, tr("Copie gardée. Le point revient si le contenu change."), undo: Undo(label: tr("Annuler¦défaire"), gesture: .forget(kind: "copy", name: row.name, folder: folder, agent: agent)))

        case .forget(let kind, let name, let folder, let agent):
            var body: [String: JSON] = ["kind": .string(kind), "name": .string(folder), "on": false]
            if let agent { body[tr("agent")] = .string(agent) }
            return outcome(try await post("/api/reviewed", body), tr("\(name) revient dans la liste."))

        case .undoLink(let name, let folder, let agent):
            return outcome(try await post("/api/skills/repair", ["name": .string(folder), "agent": .string(agent), "mode": "undo"]), tr("Lien d’avant remis pour \(name)."))

        case .keepVersion(let row, let hash):
            let folder = try name(row.folder)
            let r = try await post("/api/reviewed", ["kind": "update", "name": .string(folder), "hash": .string(hash), "on": true])
            return outcome(r, tr("Votre version est gardée. Le point revient avec une version plus récente."), undo: Undo(label: tr("Annuler¦défaire"), gesture: .forget(kind: "update", name: row.name, folder: folder, agent: nil)))

        case .update(let rows, let backup, let force):
            let folders = rows.compactMap(\.strictFolder)
            guard !folders.isEmpty else { throw EngineError(code: "BAD_NAME", message: tr("Aucun skill à mettre à jour.")) }
            var body: [String: JSON] = ["names": .list(folders), "backup": .bool(backup)]
            if force { body["force"] = .list(folders) }
            let r = try await post("/api/skills/update", body)
            let done = r.updated ?? [], held = r.held ?? [], ids = (r.backups ?? []).map(\.id)
            var parts: [String] = []
            if !done.isEmpty { parts.append(done.count == 1 ? tr("\(done[0]) est à jour.") : tr("\(done.count) skills sont à jour.")) }
            if !held.isEmpty { parts.append(tr("Non installé, car la nouvelle version contient un motif à risque : \(held.joined(separator: ", ")).")) }
            var out = outcome(r, parts.joined(separator: " "), undo: done.isEmpty || ids.isEmpty ? nil : Undo(label: tr("Restaurer"), gesture: .restore(ids: ids, name: done.joined(separator: ", "), overLink: true, force: [])))
            out.held = held
            if done.isEmpty { out.failed = true }
            if out.text.isEmpty { out.text = tr("Rien n’a été mis à jour.") }
            return out

        case .restore(let ids, let name, let overLink, let force):
            // Chaque sauvegarde est essayée : un skill retenu ou en échec n'empêche pas les autres de revenir.
            var last: Reply?, notes: [String] = [], held: [String] = [], risks: [String] = [], stuck: [String] = [], reasons: [String] = []
            for id in ids {
                var body: [String: JSON] = ["id": .string(id)]
                if overLink { body["over"] = "link" }
                if !force.isEmpty { body["force"] = .list(force) }
                do {
                    let r = try await post("/api/backups/restore", body)
                    notes += r.notes ?? []
                    last = r
                } catch let error as EngineError {
                    if error.code == "ROUGE", force.isEmpty {
                        held.append(id)
                        risks += error.names.isEmpty ? [name] : error.names
                    } else {
                        stuck.append(id)
                        reasons.append(error.message)
                    }
                }
            }
            let done = ids.count - held.count - stuck.count
            let text = ids.count == 1 ? tr("\(name) : restauré.") : done.of("skill restauré.", "skills restaurés.")
            if held.isEmpty, stuck.isEmpty { return Outcome(text: ([text] + notes).joined(separator: " "), state: last?.state) }
            // Un motif à risque ne revient jamais sans une seconde confirmation, qui ne porte que sur ce qui reste.
            let left = held + stuck, names = risks.uniqued()
            let risk = names.isEmpty ? nil : names.count == 1 ? tr("\(names[0]) porte un motif à risque. Il n’a pas été restauré.") : tr("\(names.listed) portent un motif à risque. Ils n’ont pas été restaurés.")
            return Outcome(text: ((done > 0 ? [text] : []) + notes + reasons.uniqued() + [risk].compactMap { $0 }).joined(separator: " "), failed: true,
                           undo: Undo(label: held.isEmpty ? tr("Réessayer") : tr("Restaurer malgré tout"),
                                      gesture: .restore(ids: left, name: left.count == 1 && names.count == 1 ? names[0] : name, overLink: overLink, force: force + names)),
                           state: last?.state)

        case .deleteBackup(let id, let name):
            return outcome(try await post("/api/backups/delete", ["id": .string(id)]), tr("Sauvegarde de \(name) supprimée."))

        default: return try await runOther(gesture)
        }
    }

    func name(_ folder: String?) throws -> String {
        guard let folder else { throw EngineError(code: "BAD_NAME", message: tr("Le nom du dossier de ce skill n’est pas valide.")) }
        return folder
    }
    func outcome(_ r: Reply, _ text: String, undo: Undo? = nil) -> Outcome {
        Outcome(text: ([text] + (r.warnings ?? []) + [r.failureText].compactMap { $0 }).filter { !$0.isEmpty }.joined(separator: " "), undo: undo, state: r.state)
    }
    func failure(_ r: Reply, _ text: String) -> Outcome {
        Outcome(text: r.failureText ?? text, failed: true, state: r.state)
    }
}
