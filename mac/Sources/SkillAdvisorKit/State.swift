import Foundation

/// L'état de la machine, tel que `GET /api/state` le rend (voir app/CONTRACT.md, « Shapes »).
/// Seuls les champs utilisés ici sont lus ; les autres sont ignorés.
public struct MachineState: Decodable, Sendable, Equatable {
    public var version: String?
    public var agents: [Agent]
    public var mine: [Row]
    public var backups: [Backup]
    public var mcp = McpInventory()
    public var plugins = PluginInventory()
    /// Dossier du projet ouvert, choisi par l'utilisateur.
    public var project: String?
    public var catalog: CatalogInfo?
    /// Lieux que le système ne laisse pas lire. Leurs skills ne sont ni cassés ni absents.
    public var denied: [Denied] = []

    public init(version: String? = nil, agents: [Agent] = [], mine: [Row] = [], backups: [Backup] = []) {
        self.version = version
        self.agents = agents
        self.mine = mine
        self.backups = backups
    }

    enum CodingKeys: String, CodingKey { case version, agents, mine, backups, mcp, plugins, project, catalog, denied }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        version = try c.decodeIfPresent(String.self, forKey: .version)
        agents = try c.decode([Agent].self, forKey: .agents)
        mine = try c.decode([Row].self, forKey: .mine)
        backups = try c.decode([Backup].self, forKey: .backups)
        // Une surprise dans ces parties ne doit pas cacher les skills : l'écran concerné dit qu'il n'a pas pu lire.
        mcp = (try? c.decodeIfPresent(McpInventory.self, forKey: .mcp)) ?? McpInventory(error: tr("Les serveurs MCP n’ont pas pu être lus."))
        plugins = (try? c.decodeIfPresent(PluginInventory.self, forKey: .plugins)) ?? PluginInventory(error: tr("Les plugins n’ont pas pu être lus."))
        project = (try? c.decodeIfPresent(String.self, forKey: .project)) ?? nil
        catalog = (try? c.decodeIfPresent(CatalogInfo.self, forKey: .catalog)) ?? nil
        denied = (try? c.decodeIfPresent([Denied].self, forKey: .denied)) ?? []
    }

    /// Cibles après un clic sur l'interrupteur d'un agent. Ceux qui lisent le dossier partagé vont ensemble : une copie y sert à tous.
    /// Rien si plus aucun agent ne resterait : le moteur lirait une liste vide comme « tous ».
    public func targets(switching agent: Agent, on: Bool) -> [String]? {
        let moved = agent.universal == true ? presentAgents.filter { $0.universal == true }.map(\.id) : [agent.id]
        let now = Set(presentAgents.filter { $0.target == true }.map(\.id))
        let next = on ? now.union(moved) : now.subtracting(moved)
        return next.isEmpty ? nil : next.sorted()
    }

    /// Agents trouvés sur la machine, ou ajoutés à la main, et non masqués.
    public var presentAgents: [Agent] {
        agents.filter { ($0.detected || $0.custom == true) && $0.hidden != true }
    }

    public func agentName(_ id: String) -> String {
        if id == "shared" { return tr("Dossier partagé") }
        return agents.first { $0.id == id }?.name ?? id
    }
}

public struct Agent: Decodable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    public var detected: Bool
    public var custom: Bool?
    public var hidden: Bool?
    /// Lit le dossier partagé `~/.agents/skills`.
    public var universal: Bool?
    public var globalDir: String?
    public var projectDir: String?
    /// Coché d'avance pour les installations.
    public var target: Bool?
    public var count: Int?
    public var mcp: Int?
    public var plugins: Int?
    /// Son dossier ne se lit pas : son nombre de skills est inconnu.
    public var denied: Bool?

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
        /// Ce que le contrôle a vu, dans la langue en cours. Le moteur le garde en français.
        public var title: String? { label.map { tr(any: $0) } ?? rule }
        public var label: String?
        public var rule: String?
        public var file: String?
        public var line: Int?
        public var excerpt: String?
        public init(label: String? = nil, rule: String? = nil, file: String? = nil, line: Int? = nil, excerpt: String? = nil) {
            self.label = label; self.rule = rule; self.file = file; self.line = line; self.excerpt = excerpt
        }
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
    /// Agents chez qui ce skill est désactivé, alors qu'il reste actif ailleurs.
    public var offAgents: [String]?
    public var risks: [Risk]?
    public var linked: [String]?
    public var lostLinks: [String]?
    public var cacheOnly: [String]?
    public var reviewed: Reviewed?
    public var mark: Mark?

    enum CodingKeys: String, CodingKey {
        case skillID = "id"
        case name, src, st, on, ag, chars, desc, warn, scan, path, scope, kind, ambiguous, fix, fixFrom, offline, offAgents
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

    /// Lien cassé chez au moins un agent.
    public var hasBrokenLink: Bool { ag?.values.contains("ko") == true }
    /// Illisible chez au moins un agent : accès refusé par le système, à ne pas confondre avec un lien cassé.
    public var isUnreadable: Bool { ag?.values.contains("denied") == true }
    /// Copie différente chez un agent, que l'utilisateur n'a pas choisi de garder.
    public var hasOtherCopy: Bool { ag?.contains { $0.value == "div" && reviewed?.copy?.contains($0.key) != true } == true }

    /// Dans le dossier que plusieurs agents lisent.
    public var isShared: Bool { scope != "project" && path.contains(/\/\.agents\/skills\/[^\/]+$/) }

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
        public var agents: [String]?
        /// Serveurs MCP : « vars » quand les valeurs secrètes ont été remplacées par des variables.
        public var secrets: String?
        public var vars: [String]?
    }
    /// Contenu d'une sauvegarde complète.
    public struct Parts: Decodable, Sendable, Equatable {
        public struct Part: Decodable, Sendable, Equatable { public var count: Int?, vars: [String]? }
        public var skills: Part?, mcp: Part?, plugins: Part?, settings: Part?
    }
    public var parts: Parts?
    public var agents: [String]?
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
    public enum Family: Sendable { case skills, mcp, config }
    /// Chaque sorte de sauvegarde a ses propres routes.
    public var family: Family { kind == "mcp" ? .mcp : kind == "config" ? .config : .skills }
}
