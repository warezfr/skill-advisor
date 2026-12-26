import Foundation

/// L'état de la machine, tel que `GET /api/state` le rend (voir app/CONTRACT.md, « Shapes »).
/// Seuls les champs utilisés ici sont lus ; les autres sont ignorés.
public struct MachineState: Decodable, Sendable, Equatable {
    public var version: String?
    public var agents: [Agent]
    public var mine: [Row]
    public var backups: [Backup]

    public init(version: String? = nil, agents: [Agent] = [], mine: [Row] = [], backups: [Backup] = []) {
        self.version = version
        self.agents = agents
        self.mine = mine
        self.backups = backups
    }

    /// Agents trouvés sur la machine, ou ajoutés à la main, et non masqués.
    public var presentAgents: [Agent] {
        agents.filter { ($0.detected || $0.custom == true) && $0.hidden != true }
    }

    public func agentName(_ id: String) -> String {
        if id == "shared" { return "Dossier partagé" }
        return agents.first { $0.id == id }?.name ?? id
    }
}

public struct Agent: Decodable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    public var detected: Bool
    public var custom: Bool?
    public var hidden: Bool?

    public init(id: String, name: String, detected: Bool = true, custom: Bool? = nil, hidden: Bool? = nil) {
        self.id = id
        self.name = name
        self.detected = detected
        self.custom = custom
        self.hidden = hidden
    }
}

/// Un skill installé.
public struct Row: Decodable, Sendable, Equatable, Identifiable {
    public struct Finding: Decodable, Sendable, Equatable {
        public var label: String?
        public var rule: String?
        public var file: String?
        public var line: Int?
        public var excerpt: String?
    }
    public struct Scan: Decodable, Sendable, Equatable {
        public var verdict: String?
        public var findings: [Finding]?
    }
    public struct Risk: Decodable, Sendable, Equatable {
        public var agent: String
        public var at: String?
    }
    public struct Reviewed: Decodable, Sendable, Equatable {
        public var risk: Bool?
        public var copy: [String]?
        public var update: String?
    }
    /// Empreintes à renvoyer pour marquer un contenu comme relu. Absente ou nulle : le contenu ne peut pas être marqué.
    public struct Mark: Decodable, Sendable, Equatable {
        public var risk: String?
        public var copy: [String: String?]?
    }

    public var skillID: String
    public var name: String
    public var src: String?
    public var st: String?
    public var on: Bool?
    public var ag: [String: String]?
    public var chars: Int?
    public var desc: String?
    public var warn: Int?
    public var scan: Scan?
    public var path: String
    public var scope: String?
    public var kind: String?
    public var ambiguous: Bool?
    public var fix: [String: String]?
    public var fixFrom: [String: String]?
    public var offline: [String]?
    public var risks: [Risk]?
    public var linked: [String]?
    public var lostLinks: [String]?
    public var cacheOnly: [String]?
    public var reviewed: Reviewed?
    public var mark: Mark?

    enum CodingKeys: String, CodingKey {
        case skillID = "id"
        case name, src, st, on, ag, chars, desc, warn, scan, path, scope, kind, ambiguous, fix, fixFrom, offline
        case risks, linked, lostLinks, cacheOnly, reviewed, mark
    }

    /// Projet, plugin et homonymes peuvent partager un `id` : le chemin les distingue. Ailleurs il n'entre pas
    /// dans l'identité, car il change quand le skill est désactivé.
    public var id: String {
        let shared = scope == "project" || kind == "plugin" || ambiguous == true
        return (scope ?? "global") + "|" + skillID + (shared ? "|" + path : "")
    }

    public var isOn: Bool { on != false }
    public var hasUpdate: Bool { st == "maj" }
    public var isRisky: Bool { warn == 2 }
    /// Un avertissement que l'utilisateur n'a pas encore relu.
    public var needsReview: Bool { warn == 1 || (warn == 2 && reviewed?.risk != true) }
    /// Les gestes d'écriture ne visent que les skills installés pour l'utilisateur, sans homonyme de dossier.
    public var isWritable: Bool { scope != "project" && kind != "plugin" && ambiguous != true && folder != nil }

    /// Nom du dossier sur le disque : c'est lui que les routes attendent, pas le nom écrit dans SKILL.md.
    public var folder: String? {
        guard let last = path.split(whereSeparator: { $0 == "/" || $0 == "\\" }).last.map(String.init) else { return nil }
        guard !last.hasPrefix("."), last.utf8.count <= 255 else { return nil }
        guard !last.unicodeScalars.contains(where: { $0.properties.generalCategory == .control || $0.properties.isBidiControl }) else { return nil }
        return last
    }

    /// Règle plus stricte des installations : mettre à jour et réparer la suivent.
    public var strictFolder: String? {
        guard let folder, folder.wholeMatch(of: /[A-Za-z0-9][A-Za-z0-9._\-]{0,127}/) != nil else { return nil }
        return folder
    }

    /// Agents pour lesquels ce skill est actif : à rendre tels quels si on annule une désactivation.
    public var activeAgents: [String]? {
        var ids = (ag ?? [:]).keys.sorted()
        if path.contains(/\/\.agents\/skills\/[^\/]+$/) { ids.append("shared") }
        return ids.isEmpty ? nil : ids
    }
}

public struct Backup: Decodable, Sendable, Equatable, Identifiable {
    public struct Item: Decodable, Sendable, Equatable {
        public var name: String
        public var verdict: String?
    }
    public var id: String
    public var label: String?
    public var name: String?
    public var origin: String?
    public var kind: String?
    public var at: String?
    public var size: Int?
    public var items: [Item]?

    public var title: String { [label, name].compactMap { $0 }.first { !$0.isEmpty } ?? id }
    public var names: [String] { items?.map(\.name) ?? [name].compactMap { $0 } }
    public var date: Date? {
        guard let at else { return nil }
        return (try? Date(at, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true))) ?? (try? Date(at, strategy: .iso8601))
    }
    /// Les sauvegardes MCP et complètes ont leurs propres routes : elles se gèrent dans l'interface web.
    public var isSkillBackup: Bool { kind == nil || kind == "skill" }
}
