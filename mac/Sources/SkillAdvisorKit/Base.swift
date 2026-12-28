import Foundation

/// La base du jour : ce que l'application propose, et ce qui vient d'y entrer (app/lib/base.mjs).
public struct BaseStatus: Decodable, Sendable, Equatable {
    public struct Catalog: Decodable, Sendable, Equatable, Identifiable {
        public var name: String, source: String, generatedAt: String?, count: Int, rated: Int?
        public var id: String { name }
        public var isOnline: Bool { source == "online" }
    }
    public var daily: Bool
    public var news: NewsChoice
    public var checkedAt: String?
    public var catalogs: [Catalog]
    /// Après « Vérifier maintenant » : faux si un catalogue n'a pas pu être lu en ligne.
    public var ok: Bool?
    public var failed: [String]?
    /// Au moins un des quatre fichiers a été lu.
    public var isPartial: Bool { (1..<4).contains(failed?.count ?? 0) }

    public func catalog(_ name: String) -> Catalog? { catalogs.first { $0.name == name } }
}

public enum NewsChoice: String, Decodable, Sendable, CaseIterable {
    case mine, all, none
    public var title: String {
        switch self {
        case .mine: tr("Pour mes projets")
        case .all: tr("Toutes")
        case .none: tr("Aucune")
        }
    }
}

public struct News: Decodable, Sendable, Equatable {
    public enum Kind: String, Decodable, Sendable { case skill, mcp, plugin }
    public struct Entry: Decodable, Sendable, Equatable, Identifiable {
        public var kind: Kind, target: String, name: String, about: String, source: String, note: Int?, level: Int?, categories: [String]
        /// Jour de première vue, « AAAA-MM-JJ ».
        public var at: String
        public var id: String { kind.rawValue + ":" + target }
        enum CodingKeys: String, CodingKey { case kind = "k", target = "id", name, about = "d", source = "src", note, level = "v", categories = "cats", at }

        public enum Check: Sendable { case clean, look, risk, unread
            public var text: String {
                switch self {
                case .clean: tr("Rien de suspect")
                case .look: tr("À regarder")
                case .risk: tr("Motif à risque")
                case .unread: tr("Non contrôlé")
                }
            }
        }
        public var check: Check { switch level { case 0: .clean; case 1: .look; case 2: .risk; default: .unread } }
    }
    public struct Gone: Decodable, Sendable, Equatable, Identifiable {
        public var kind: Kind, id: String, at: String?
        enum CodingKeys: String, CodingKey { case kind = "k", id, at }
    }
    /// Début du suivi : rien n'est daté avant.
    public var since: String?, generatedAt: String?
    public var entries: [Entry], gone: [Gone]

    /// « Pour mes projets » : au moins une catégorie commune avec les skills installés. Sans catégorie connue, tout.
    public func entries(for choice: NewsChoice, _ favourites: Set<String>) -> [Entry] {
        switch choice {
        case .none: []
        case .all: entries
        case .mine: favourites.isEmpty ? entries : entries.filter { !favourites.isDisjoint(with: $0.categories) }
        }
    }
    public static func unseen(_ entries: [Entry], since day: String?) -> [Entry] { day.map { d in entries.filter { $0.at > d } } ?? entries }

    /// Ceux de la personne qui ont quitté leur source.
    public func gone(skills: Set<String>, plugins: Set<String>) -> [Gone] {
        gone.filter { $0.kind == .skill ? skills.contains($0.id) : $0.kind == .plugin && plugins.contains($0.id) }
    }

    /// Catégories présentes chez au moins deux skills installés, six au plus ; sinon toutes celles rencontrées.
    public static func favourites(_ lists: [[String]]) -> Set<String> {
        let counts = Dictionary(lists.joined().map { ($0, 1) }, uniquingKeysWith: +)
        let often = counts.filter { $0.value > 1 }.sorted { ($1.value, $0.key) < ($0.value, $1.key) }.prefix(6).map(\.key)
        return Set(often.isEmpty ? Array(counts.keys) : often)
    }
}

extension EngineClient {
    public func base() async throws -> BaseStatus { try await send("GET", "/api/base") }
    public func refreshBase(force: Bool) async throws -> BaseStatus { try await post("/api/base/refresh", ["force": .bool(force)], as: BaseStatus.self) }
    public func setBase(daily: Bool? = nil, news: NewsChoice? = nil) async throws -> BaseStatus {
        var body: [String: JSON] = [:]
        if let daily { body["daily"] = .bool(daily) }
        if let news { body["news"] = .string(news.rawValue) }
        return try await post("/api/base/settings", body, as: BaseStatus.self)
    }
    public func news() async throws -> News { try await send("GET", "/api/news") }
}
