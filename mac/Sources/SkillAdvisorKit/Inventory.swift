import Foundation

public struct CatalogInfo: Decodable, Sendable, Equatable {
    public var source: String?
    public var generatedAt: String?
}

// MARK: - Serveurs MCP

public struct McpInventory: Decodable, Sendable, Equatable {
    public struct Host: Decodable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var path: String?
        public var error: String?
        public var scope: String?
        public var count: Int?
    }
    public var agents: [Host]?
    public var servers: [McpServer]?
    public var error: String?

    public init(error: String? = nil) { self.error = error }
    public var list: [McpServer] { servers ?? [] }
    /// Fichiers de réglages illisibles : leur agent est nommé, rien n'y est écrit.
    public var broken: [Host] { (agents ?? []).filter { $0.error != nil } }
}

/// Un serveur, désigné comme les routes l'attendent.
public struct ServerRef: Sendable, Equatable, Hashable {
    public var name: String
    public var scope: String
    public init(name: String, scope: String) { self.name = name; self.scope = scope }
}

public struct McpServer: Decodable, Sendable, Equatable, Identifiable {
    public struct Place: Decodable, Sendable, Equatable {
        public var path: String?
        public var on: Bool?
        public var same: Bool?
        /// Réglages de cet agent quand ils diffèrent des autres, masqués eux aussi.
        public var view: McpSettings?
    }
    public var name: String
    public var scope: String?
    public var kind: String?
    public var command: String?
    public var args: [String]?
    public var url: String?
    /// Valeurs déjà masquées par le moteur : seuls les noms servent ici.
    public var env: [String: String]?
    public var headers: [String: String]?
    public var secrets: Int?
    public var on: Bool?
    public var differs: Bool?
    public var ag: [String: [Place]]?

    public var id: String { ref.scope + "|" + name }
    public var ref: ServerRef { ServerRef(name: name, scope: scope ?? "global") }
    public var isOn: Bool { on != false }
    /// Ce que l'agent lance ou appelle.
    public var target: String { url ?? ([command].compactMap { $0 } + (args ?? [])).joined(separator: " ") }
    /// Réglages montrés pour un agent : les siens s'ils diffèrent, sinon ceux de la ligne.
    public func settings(of agent: String?) -> McpSettings {
        agent.flatMap { ag?[$0]?.lazy.compactMap(\.view).first } ?? McpSettings(command: command, args: args, url: url, env: env, headers: headers)
    }
    public func isOn(_ agent: String) -> Bool { ag?[agent]?.contains { $0.on != false } == true }
    public var variables: [String] { ((env ?? [:]).keys.sorted() + (headers ?? [:]).keys.sorted()) }
}

/// Le catalogue de serveurs fourni avec Skill Advisor.
public struct McpCatalog: Decodable, Sendable {
    public var generatedAt: String?
    /// « bundled » : le fichier livré avec l'application ; sinon la version publiée depuis.
    public var source: String?
    public var servers: [McpEntry]
}

public struct Score: Decodable, Sendable, Equatable {
    public var total: Int?
    public var popularite: Int?, source: Int?, fraicheur: Int?, securite: Int?
    /// Les quatre parties de la note, avec leur maximum.
    public var parts: [(name: String, value: Int, max: Int)] {
        [(tr("Popularité"), popularite, 40), (tr("Source"), source, 25), (tr("Fraîcheur"), fraicheur, 15), (tr("Sécurité"), securite, 20)].compactMap { n, v, m in v.map { (n, $0, m) } }
    }
}

public struct McpEntry: Decodable, Sendable, Equatable, Identifiable {
    public struct Variable: Decodable, Sendable, Equatable, Identifiable {
        public var name: String
        public var secret: Bool?
        public var required: Bool?
        public var description: String?
        public var id: String { name }
    }
    public struct Install: Decodable, Sendable, Equatable {
        public var type: String
        public var id: String?
        public var version: String?
        public var env: [Variable]?
        public var url: String?
        public var headers: [Variable]?
    }
    public var id: String
    public var title: String?
    public var description: String?
    public var repo: String?
    public var website: String?
    public var install: Install
    public var cats: [String]?
    public var stars: Int?
    public var verified: String?
    public var vulns: [String]?
    public var verdict: String?
    public var score: Score?

    public var name: String { title.flatMap { $0.isEmpty ? nil : $0 } ?? id.split(separator: "/").last.map(String.init) ?? id }
    public var variables: [Variable] { (install.env ?? []) + (install.headers ?? []) }
    /// Une image Docker sans version fixée peut changer sans prévenir : le moteur demande un accord de plus.
    public var isFloating: Bool {
        guard install.type == "oci", let image = install.id, !image.contains("@sha256:") else { return false }
        let tag = image.split(separator: "/").last.map(String.init) ?? image
        return !tag.contains(":") || tag.hasSuffix(":latest")
    }
    public var command: String {
        let id = install.id ?? "", version = install.version ?? ""
        return switch install.type {
        case "npm": "npx -y \(id)@\(version)"
        case "pypi": "uvx \(id)@\(version)"
        case "oci": "docker run -i --rm \(id)"
        default: install.url ?? ""
        }
    }
    public var sourceText: String { verified == "domain" ? tr("Domaine vérifié") : verified == "github" ? tr("Dépôt GitHub") : tr("Non vérifiée") }
}

// MARK: - Plugins

public enum PluginVerb: String, Sendable, Codable {
    case enable, disable, update, uninstall
    var progress: String {
        switch self {
        case .enable: tr("Activation…")
        case .disable: tr("Désactivation…")
        case .update: tr("Mise à jour…")
        case .uninstall: tr("Désinstallation…")
        }
    }
    var done: String {
        switch self {
        case .enable: tr("activé")
        case .disable: tr("désactivé")
        case .update: tr("mis à jour")
        case .uninstall: tr("désinstallé")
        }
    }
}

public struct PluginInventory: Decodable, Sendable, Equatable {
    public struct Host: Decodable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var error: String?
        public var verbs: [String]?
    }
    public var agents: [Host]?
    public var plugins: [Plugin]?
    public var error: String?

    public init(error: String? = nil) { self.error = error }
    public var list: [Plugin] { plugins ?? [] }

    /// Gestes que la commande d'au moins un agent sait faire pour ce plugin, ici ou pour tous les projets.
    public func verbs(for plugin: Plugin) -> Set<PluginVerb> {
        let hosts = (plugin.ag ?? [:]).filter { $0.value.contains { $0.other != true } }.keys
        return Set((agents ?? []).filter { hosts.contains($0.id) }.flatMap { $0.verbs ?? [] }.compactMap(PluginVerb.init))
    }

    /// Les commandes que le moteur lancera pour ce geste (table COMMANDS de app/lib/plugins-cli.mjs), à montrer avant de confirmer.
    public func commands(for plugin: Plugin, _ verb: PluginVerb) -> [String] {
        let able = Set((agents ?? []).filter { $0.verbs?.contains(verb.rawValue) == true }.map(\.id))
        return (plugin.ag ?? [:]).keys.sorted().filter(able.contains).flatMap { agent in
            (plugin.ag?[agent] ?? []).filter { $0.other != true }.map { place in
                let id = place.pluginId ?? plugin.name
                return switch agent {
                case "claude-code": "claude plugin \(verb.rawValue) \(id) --scope \(place.scope == "project" ? "project" : "user")"
                case "codex": "codex plugin remove \(id)"
                case "gemini-cli": "gemini extensions \(verb.rawValue) \(id)" + (verb == .enable || verb == .disable ? " --scope user" : "")
                case "github-copilot": "copilot plugin \(verb.rawValue) \(id)"
                case "antigravity": "agy plugin \(verb.rawValue) \(id)"
                default: "\(agent) plugin \(verb.rawValue) \(id)"
                }
            }
        }
    }
}

public struct Plugin: Decodable, Sendable, Equatable, Identifiable {
    public struct Place: Decodable, Sendable, Equatable {
        public var pluginId: String?
        public var scope: String?
        public var project: String?
        public var other: Bool?
        public var version: String?
        public var on: Bool?
    }
    public struct Contents: Decodable, Sendable, Equatable {
        public var description: String?
        public var version: String?
        public var author: String?
        public var skills: Int?, commands: Int?, agents: Int?
        public var hooks: [String]?
        public var mcp: [String]?
    }
    public var id: String
    public var name: String
    public var title: String?
    public var on: Bool?
    public var otherOnly: Bool?
    public var contents: Contents?
    public var ag: [String: [Place]]?

    public var label: String { title ?? name }
    public var isOn: Bool { on != false }
}

public struct PluginCatalog: Decodable, Sendable {
    public var generatedAt: String?
    /// « bundled » : le fichier livré avec l'application ; sinon la version publiée depuis.
    public var source: String?
    public var plugins: [PluginEntry]
}

public struct PluginEntry: Decodable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    public var market: String
    public var agent: String
    public var title: String?
    public var description: String?
    public var author: String?
    public var cats: [String]?
    public var homepage: String?
    public var repo: String?
    public var stars: Int?
    public var verdict: String?
    public var score: Score?

    public var label: String { title.flatMap { $0.isEmpty ? nil : $0 } ?? name }
    /// La commande que le moteur lancera, montrée avant de confirmer.
    public var command: String { (agent == "claude-code" ? "claude" : "copilot") + " plugin install " + id }
}

/// Page de la source : le catalogue donne « auteur/dépôt », ou une adresse.
private func sourcePage(_ repo: String?, _ site: String?) -> URL? {
    if let repo, repo.wholeMatch(of: /[\w.\-]+\/[\w.\-]+/) != nil { return URL(string: "https://github.com/" + repo) }
    return [repo, site].compactMap { $0 }.compactMap { URL(string: $0) }.first { $0.scheme == "https" }
}
extension McpEntry { public var page: URL? { sourcePage(repo, website) } }
extension Pick {
    /// La page du dépôt d'où vient ce skill.
    public var page: URL? { sourcePage(source, source) }
}
extension PluginEntry { public var page: URL? { sourcePage(repo, homepage) } }

// MARK: - Verdicts

public enum Verdict: String, Sendable {
    case none = "vert", notes = "vert-remarques", look = "orange", risk = "rouge"
    public var text: String {
        switch self {
        case .none: tr("Aucun motif connu")
        case .notes: tr("Remarques")
        case .look: tr("À regarder")
        case .risk: tr("Motif à risque")
        }
    }
}
