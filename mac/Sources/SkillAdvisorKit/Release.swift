import Foundation

/// Nouvelle version de Skill Advisor, lue par le moteur (app/lib/release.mjs). Rien n'est téléchargé sans un clic.
public struct Release: Decodable, Sendable, Equatable {
    static let pages = "https://github.com/warezfr/skill-advisor/releases"

    public var current: String
    public var latest: String?
    public var available: Bool
    /// « Plus tard » a été choisi pour cette version.
    public var later: Bool
    var url: String
    var download: String?
    /// Plus récente, mais son fichier pour Mac n'est pas encore publié.
    public var noFile: Bool?
    /// Faux si la recherche demandée n'a pas abouti.
    public var ok: Bool
    /// Toute lecture en ligne est coupée (SA_CATALOG_DATA).
    public var off: Bool?

    /// Version à proposer, ou rien.
    public var offer: String? { available ? latest : nil }
    public var isPushed: Bool { offer != nil && !later }

    /// Réponse à une recherche demandée ; rien quand la proposition parle d'elle-même.
    public var answer: String? {
        if off == true { return tr("La lecture en ligne est coupée (SA_CATALOG_DATA).") }
        if !ok { return tr("GitHub ne répond pas. Réessayez plus tard.") }
        if noFile == true, let latest { return tr("La version \(latest) est publiée, mais pas encore son fichier pour Mac. Réessayez plus tard.") }
        return offer == nil ? tr("Vous avez la dernière version.") : nil
    }

    /// Seules les pages des versions de Skill Advisor sont ouvertes.
    public var page: URL { Self.safe(url) ?? URL(string: Self.pages)! }
    public var file: URL { download.flatMap(Self.safe) ?? page }

    private static func safe(_ text: String) -> URL? { text.hasPrefix(pages + "/") ? URL(string: text) : nil }
}

extension EngineClient {
    /// `now` : interroge GitHub tout de suite, même si la mise à jour automatique est éteinte.
    public func release(now: Bool = false) async throws -> Release {
        now ? try await post("/api/release/check", [:], as: Release.self) : try await send("GET", "/api/release")
    }
    public func skipRelease(_ version: String) async throws {
        struct Done: Decodable { var ok: Bool }
        _ = try await post("/api/release/later", ["version": .string(version)], as: Done.self)
    }
}
