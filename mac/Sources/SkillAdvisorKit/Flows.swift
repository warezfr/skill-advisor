import Foundation

// Les parcours en plusieurs temps : le moteur peut retenir un élément et demander un second accord.

/// Un skill à installer : dépôt et nom.
public struct SkillOrder: Sendable, Equatable, Identifiable {
    public var id: String, source: String, name: String
    public init(id: String, source: String, name: String) { self.id = id; self.source = source; self.name = name }
    public init(_ pick: Pick) { self.init(id: pick.id, source: pick.source, name: pick.name) }
}

public struct InstallReply: Decodable, Sendable {
    public struct Held: Decodable, Sendable, Equatable { public var name: String, verdict: String?, findings: [Row.Finding]? }
    public struct Conflict: Decodable, Sendable, Equatable { public var name: String, kind: String?, src: String? }
    public struct Note: Decodable, Sendable, Equatable { public var name: String?, message: String?, reason: String?, code: String?, available: [String]? }
    public var installed: [String]?
    public var held: [Held]?
    public var conflicts: [Conflict]?
    public var skipped: [Note]?
    public var failed: [Note]?
    public var warnings: [String]?
    public var state: MachineState?
}

/// Ce qu'il est advenu d'un skill demandé.
public enum InstallFate: Sendable, Equatable {
    case installed
    case already
    /// Retenu par le contrôle : rien n'est écrit sans un second accord.
    case held(verdict: Verdict, findings: [Row.Finding])
    /// Un skill du même nom est déjà là, d'une autre source ou copié à la main.
    case conflict(String)
    case failed(InstallFailure)

    public var isDone: Bool { self == .installed || self == .already }
}

/// Pourquoi un skill n'a pas été installé, et ce qui peut aider.
public struct InstallFailure: Sendable, Equatable {
    public enum Cause: Sendable, Equatable {
        /// Le dépôt répond, mais ne contient plus ce skill.
        case gone
        /// Le dépôt n'existe plus, ou il est privé.
        case repository
        case network
        /// GitHub limite les téléchargements anonymes.
        case limit
        case other
    }
    public var message: String
    public var cause: Cause
    /// Skills trouvés dans le dépôt, quand celui demandé n'y est pas.
    public var available: [String]
    /// Texte brut de l'outil, tel que le moteur l'a noté.
    public var detail: String?
    /// Code d'erreur du moteur.
    public var code: String?

    public init(_ message: String, cause: Cause = .other, available: [String] = [], detail: String? = nil) {
        self.message = message; self.cause = cause; self.available = available; self.detail = detail
    }
    init(code: String?, message: String?, available: [String] = []) {
        let cause: Cause = switch code { case "SKILL_NOT_FOUND": .gone; case "SOURCE_NOT_FOUND": .repository; case "NETWORK": .network; case "GITHUB_LIMIT": .limit; default: .other }
        // L'application n'a pas de terminal : le détail s'affiche sous l'erreur.
        let text = (message ?? tr("Échec de l’installation.")).replacing(tr(" Le détail est dans le terminal de Skill Advisor."), with: "")
        self.init(text, cause: cause, available: available)
        self.code = code
    }
    /// Réessayer a un sens : rien ne dit que le skill a disparu.
    public var canRetry: Bool { cause != .gone && cause != .repository }
    /// Les skills suivants échoueraient de la même façon.
    var stopsAll: Bool { cause == .network || cause == .limit }
}

/// Les skills d'un même dépôt : le moteur ne le télécharge qu'une fois.
public struct InstallBatch: Sendable, Equatable {
    public var source: String
    public var orders: [SkillOrder]
    /// Skills déjà traités avant celui-ci, et total demandé.
    public var done: Int
    public var total: Int
}

extension [SkillOrder] {
    /// Un lot par dépôt, dans l'ordre des choix.
    public var batches: [InstallBatch] {
        var done = 0
        return map(\.source).uniqued().map { source in
            let orders = filter { $0.source == source }
            defer { done += orders.count }
            return InstallBatch(source: source, orders: orders, done: done, total: count)
        }
    }
}

public struct McpOrder: Sendable {
    public var id: String, agents: [String], project: Bool, replace: Bool, force: Bool
    /// Valeurs saisies : envoyées au moteur local et nulle part ailleurs, jamais affichées ni notées.
    public var values: [String: String]
    public init(id: String, agents: [String], project: Bool = false, replace: Bool = false, force: Bool = false, values: [String: String] = [:]) {
        self.id = id; self.agents = agents; self.project = project; self.replace = replace; self.force = force; self.values = values
    }
}

public struct McpInstallReply: Decodable, Sendable {
    public struct Held: Decodable, Sendable, Equatable { public var verdict: String?, vulns: [String]?, reason: String? }
    struct Spot: Decodable, Sendable { var agent: String?, reason: String?, message: String? }
    var installed: [Spot]?, skipped: [Spot]?, failed: [Spot]?
    public var held: Held?
    public var name: String?
    public var warnings: [String]?
    public var state: MachineState?

    public var done: Bool { installed?.isEmpty == false }
    public var isPresent: Bool { !done && skipped?.isEmpty == false }
    public var text: String {
        if let held {
            let why = held.reason ?? (held.vulns?.isEmpty == false ? tr("Vulnérabilité connue : \(held.vulns!.joined(separator: ", ")).") : tr("Le contrôle a relevé un motif à risque."))
            return tr("Rien n’a été écrit. ") + why
        }
        let agents = (installed ?? []).compactMap(\.agent).map { state?.agentName($0) ?? $0 }
        var parts = agents.isEmpty ? [] : [tr("\(name ?? tr("Serveur")) installé chez \(agents.joined(separator: ", ")).")]
        parts += (skipped ?? []).compactMap(\.reason).uniqued() + (failed ?? []).compactMap(\.message) + (warnings ?? [])
        return parts.isEmpty ? tr("Rien n’a été écrit.") : parts.joined(separator: " ")
    }
}

/// « Ce qui change » dans une mise à jour, calculé sans rien installer.
public struct UpdatePreview: Decodable, Sendable, Equatable {
    public struct File: Decodable, Sendable, Equatable {
        /// Le moteur rend soit un nombre de lignes, soit les lignes elles-mêmes.
        public enum Lines: Decodable, Sendable, Equatable {
            case count(Int), text([String])
            public init(from decoder: any Decoder) throws {
                let c = try decoder.singleValueContainer()
                if let n = try? c.decode(Int.self) { self = .count(n) } else { self = .text((try? c.decode([String].self)) ?? []) }
            }
            public var count: Int { switch self { case .count(let n): n; case .text(let l): l.count } }
        }
        public var path: String, status: String?, added: Lines?, removed: Lines?
    }
    public var name: String
    public var hash: String?
    public var files: [File]
    public var scan: Row.Scan?
    public var same: Bool?
    public var isRisky: Bool { scan?.verdict == Verdict.risk.rawValue }
}

/// Aperçu d'une sauvegarde complète, avant de restaurer.
public struct ConfigPreview: Decodable, Sendable, Equatable {
    public struct Folder: Decodable, Sendable, Equatable { public var name: String, dir: String?, status: String? }
    public struct Settings: Decodable, Sendable, Equatable { public var custom: [Folder]? }
    public struct Skill: Decodable, Sendable, Equatable { public var name: String, verdict: String?, status: String? }
    public struct Server: Decodable, Sendable, Equatable {
        public var name: String, agent: String?, status: String?
        /// Ce que le serveur lancera ou appellera une fois restauré.
        public var runs: String?
    }
    public struct Servers: Decodable, Sendable, Equatable { public var items: [Server]?, vars: [String]? }
    public struct Step: Decodable, Sendable, Equatable, Identifiable {
        public var index: Int, agent: String?, name: String, market: String?, repo: String?, hooks: Lossy?, why: String?, status: String?
        public var id: Int { index }
    }
    public var settings: Settings?
    public var skills: [Skill]?
    public var mcp: Servers?
    public var plugins: [Step]?

    public var risky: [String] { (skills ?? []).filter { $0.verdict == Verdict.risk.rawValue && $0.status != "absent" }.map(\.name) }
}

/// Une valeur dont la forme n'est pas garantie : seule sa présence compte.
public struct Lossy: Decodable, Sendable, Equatable {
    public var isSet: Bool
    public init(from decoder: any Decoder) throws {
        let c = try decoder.singleValueContainer()
        isSet = ((try? c.decode(Bool.self)) ?? ((try? c.decode(Int.self)).map { $0 > 0 })) ?? !((try? c.decode([String].self)) ?? []).isEmpty
    }
}

private struct RestoreReply: Decodable {
    struct Part: Decodable { var added: [Named]?, restored: [Named]?, applied: [Named]?, skipped: [Named]?, held: [Named]?, failed: [Named]? }
    /// Une ligne est un nom, ou un objet qui porte un nom.
    struct Named: Decodable {
        var name: String, reason: String?, message: String?
        enum Keys: String, CodingKey { case name, reason, message }
        init(from decoder: any Decoder) throws {
            if let text = try? decoder.singleValueContainer().decode(String.self) { name = text; return }
            let c = try decoder.container(keyedBy: Keys.self)
            name = (try? c.decode(String.self, forKey: .name)) ?? ""
            reason = try? c.decode(String.self, forKey: .reason)
            message = try? c.decode(String.self, forKey: .message)
        }
    }
    var settings: Part?, skills: Part?, mcp: Part?, warnings: [String]?, state: MachineState?
}

extension EngineClient {
    public func install(_ orders: [SkillOrder], agents: [String], project: Bool, replace: Bool = false, force: Bool = false) async throws -> InstallReply {
        let names = orders.map(\.name)
        var body: [String: JSON] = ["items": .array(orders.map { .object(["source": .string($0.source), "skill": .string($0.name)]) }),
                                    "agents": .list(agents), "scope": project ? "project" : "global"]
        if replace { body["replace"] = .list(names) }
        if force { body["force"] = .list(names) }
        return try await post("/api/skills/install", body, as: InstallReply.self)
    }

    /// Installe dépôt par dépôt, pour dire où on en est. `begin` rend faux pour s'arrêter avant un dépôt ;
    /// `settle` reçoit le sort de chaque skill dès qu'il est connu. Un échec n'arrête pas les autres,
    /// sauf quand ils échoueraient tous : pas de réseau, ou limite de GitHub. Rend les skills jamais essayés.
    @MainActor
    public func install(_ orders: [SkillOrder], agents: [String], project: Bool, replace: Bool = false, force: Bool = false,
                        begin: (InstallBatch) -> Bool, settle: ([String: InstallFate], InstallReply?) -> Void) async throws -> [SkillOrder] {
        let batches = orders.batches
        for (i, batch) in batches.enumerated() {
            guard begin(batch) else { return batches[i...].flatMap(\.orders) }
            let fates: [String: InstallFate]
            do {
                let r = try await install(batch.orders, agents: agents, project: project, replace: replace, force: force)
                fates = r.fates(of: batch.orders)
                settle(fates, r)
            } catch let error as EngineError where error.code != EngineError.offline.code {
                let failure = InstallFailure(code: error.code, message: error.message)
                fates = Dictionary(batch.orders.map { ($0.id, .failed(failure)) }) { $1 }
                settle(fates, nil)
            }
            if fates.values.contains(where: { if case .failed(let f) = $0 { f.stopsAll } else { false } }) { return batches[(i + 1)...].flatMap(\.orders) }
        }
        return []
    }

    public func install(_ order: McpOrder) async throws -> McpInstallReply {
        // Un champ laissé vide n'est pas envoyé : le moteur écrit alors une référence à la variable.
        let values = order.values.filter { !$0.value.isEmpty }.mapValues { JSON.string($0) }
        return try await post("/api/mcp/install", ["id": .string(order.id), "agents": .list(order.agents), "scope": order.project ? "project" : "global",
                                                   "values": .object(values), "replace": .bool(order.replace), "force": .bool(order.force)], as: McpInstallReply.self)
    }

    public func preview(update folder: String) async throws -> UpdatePreview {
        try await send("GET", "/api/skills/preview", query: [URLQueryItem(name: "name", value: folder)])
    }
    public func mcpCatalog() async throws -> McpCatalog { try await send("GET", "/api/mcp/catalog") }
    public func pluginCatalog() async throws -> PluginCatalog { try await send("GET", "/api/plugins/catalog") }
    public func searchData() async throws -> Data { try await raw("GET", "/api/search-data") }
    /// Les mots cherchés partent vers SkillsMP et Skills Directory : seulement après un clic.
    public func elsewhere(_ text: String) async throws -> Elsewhere { try await post("/api/search/elsewhere", ["q": .string(text)], as: Elsewhere.self) }
    public func export(backup id: String) async throws -> Data { try await raw("GET", "/api/backups/export", query: [URLQueryItem(name: "id", value: id)]) }

    public func preview(config id: String) async throws -> ConfigPreview { try await post("/api/config/preview", ["id": .string(id)], as: ConfigPreview.self) }

    public func restore(config id: String, replace: Bool, force: [String]) async throws -> Outcome {
        var body: [String: JSON] = ["id": .string(id), "conflict": replace ? "replace" : "skip"]
        if !force.isEmpty { body["force"] = .list(force) }
        let r = try await post("/api/config/restore", body, as: RestoreReply.self)
        let skills = r.skills?.restored?.count ?? 0, servers = Set((r.mcp?.applied ?? []).map(\.name)).count
        var parts = [skills + servers == 0 ? tr("Rien de nouveau à restaurer.") : tr("Restauré : \(skills.of("skill", "skills")), \(servers.of("serveur MCP", "serveurs MCP")).")]
        if let held = r.skills?.held, !held.isEmpty { parts.append(tr("Retenu, motif à risque : \(held.map(\.name).joined(separator: ", ")).")) }
        let failed = [r.settings, r.skills, r.mcp].compactMap { $0?.failed }.flatMap { $0 }
        parts += failed.map { pair($0.name, $0.message ?? tr("échec")) + "." } + (r.warnings ?? [])
        return Outcome(text: parts.joined(separator: " "), failed: skills + servers == 0 && !failed.isEmpty, state: r.state)
    }

    /// Réinstalle un seul plugin de la sauvegarde : chaque clic vaut accord pour la source affichée.
    public func reinstall(plugin index: Int, of id: String) async throws -> Outcome {
        struct Step: Decodable { var status: String?, message: String?, state: MachineState? }
        let r = try await post("/api/config/plugin", ["id": .string(id), "index": .int(index)], as: Step.self)
        return Outcome(text: r.message.flatMap { $0.isEmpty ? nil : $0 } ?? (r.status == "installed" ? tr("Plugin réinstallé.") : tr("Ce plugin est à réinstaller à la main.")), failed: r.status == "manual", state: r.state)
    }
}

extension InstallReply {
    /// Le sort de chaque skill demandé, retrouvé par son nom.
    public func fates(of orders: [SkillOrder]) -> [String: InstallFate] {
        var out: [String: InstallFate] = [:]
        for order in orders {
            let n = order.name
            if let h = held?.first(where: { $0.name == n }) { out[order.id] = .held(verdict: Verdict(rawValue: h.verdict ?? "") ?? .risk, findings: h.findings ?? []) }
            else if let c = conflicts?.first(where: { $0.name == n }) { out[order.id] = .conflict(c.kind == "manual" ? tr("copie faite à la main") : c.src.map { tr("autre source : ") + $0 } ?? tr("autre source")) }
            else if let f = failed?.first(where: { $0.name == n }) { out[order.id] = .failed(InstallFailure(code: f.code, message: f.message, available: f.available ?? [])) }
            else if installed?.contains(n) == true { out[order.id] = .installed }
            else if let s = skipped?.first(where: { $0.name == n }) {
                out[order.id] = ["identical", "already-installed", "same"].contains(s.reason) ? .already : .failed(InstallFailure(tr("Non écrit : ") + EngineClient.reason(s.reason) + "."))
            } else { out[order.id] = .failed(InstallFailure(tr("Non écrit : le moteur n’a rien écrit pour ce skill."))) }
        }
        return out
    }
}
