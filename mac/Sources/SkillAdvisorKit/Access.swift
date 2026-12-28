import Foundation

// Accès aux dossiers et aux disques. macOS n'offre aucun moyen de demander si un accès est donné : seule une vraie lecture
// le dit, et c'est elle qui fait apparaître la demande du système. L'application ne lit donc un lieu qu'après un clic.

/// Réponse de `POST /api/access`.
public enum Access: String, Codable, Sendable { case ok, denied, absent }

/// Un lieu que le système ne laisse pas lire, avec ce qu'il cache (`State.denied`).
public struct Denied: Decodable, Sendable, Equatable, Identifiable {
    public var path: String
    public var names: [String]
    public var agents: [String]
    public var project: Bool?
    public var id: String { path }

    public init(path: String, names: [String] = [], agents: [String] = [], project: Bool? = nil) {
        self.path = path; self.names = names; self.agents = agents; self.project = project
    }

    /// « Disque « Travail » », ou le nom du dossier.
    public var title: String { Location.volume(of: path) == path ? tr("Disque « \(Location.last(path)) »") : tr("Dossier « \(Location.last(path)) »") }
    public var text: String {
        if project == true { return tr("Le projet ouvert ne se lit plus : ses skills ne sont pas montrés.") }
        switch names.count {
        case 0: return tr("Les skills rangés ici ne sont pas montrés.")
        case 1: return tr("1 skill y est lié. Il n’est pas cassé : ne le retirez pas.")
        case let n: return tr("\(n) skills y sont liés. Ils ne sont pas cassés : ne les retirez pas.")
        }
    }
}

/// Un disque branché, lu dans la table des volumes : aucun fichier n'est ouvert.
public struct Volume: Sendable, Equatable {
    public var path: String, name: String, network: Bool, size: Int?
    public init(path: String, name: String, network: Bool, size: Int?) { self.path = path; self.name = name; self.network = network; self.size = size }

    public static func mounted() -> [Volume] {
        let keys: Set<URLResourceKey> = [.volumeNameKey, .volumeIsLocalKey, .volumeTotalCapacityKey, .volumeIsReadOnlyKey]
        return (FileManager.default.mountedVolumeURLs(includingResourceValuesForKeys: Array(keys), options: [.skipHiddenVolumes]) ?? []).compactMap { url in
            let path = Location.trimmed(url.path(percentEncoded: false)), v = try? url.resourceValues(forKeys: keys)
            // En lecture seule : une image disque, comme celle de l'application.
            guard path.hasPrefix("/Volumes/"), v?.volumeIsReadOnly != true else { return nil }
            return Volume(path: path, name: v?.volumeName ?? Location.last(path), network: v?.volumeIsLocal == false, size: v?.volumeTotalCapacity)
        }
    }
}

/// Un lieu déjà vérifié, gardé d'une fois à l'autre.
public struct Known: Codable, Sendable, Equatable {
    public var path: String, access: Access, network: Bool, at: Date?
    public init(path: String, access: Access, network: Bool = false, at: Date? = nil) { self.path = path; self.access = access; self.network = network; self.at = at }
}

public struct Location: Sendable, Equatable, Identifiable {
    public enum Status: Sendable, Equatable {
        /// Jamais lu : seul un clic le vérifie.
        case new
        case ok, refused
        /// L'accès avait été donné, le système le refuse maintenant.
        case lost
        /// Disque débranché.
        case away
        case missing
    }
    public var path: String, title: String, status: Status
    public var volume: Volume?
    public var at: Date?
    public var id: String { path }

    /// Les disques branchés, Documents, le Bureau, puis les lieux déjà vérifiés ou refusés.
    public static func list(volumes: [Volume], known: [Known], home: String, denied: [Denied]) -> [Location] {
        let base = volumes.map(\.path) + [home + "/Documents", home + "/Desktop"] + known.map(\.path)
        let extra = denied.map(\.path).filter { d in !base.contains { touches($0, d) } }
        let plugged = Set(volumes.map(\.path))
        return (base + extra).uniqued().map { path in
            let volume = volumes.first { $0.path == path }, old = known.first { $0.path == path }
            let status: Status = if let v = Self.volume(of: path), !plugged.contains(v) { .away }
                else if denied.contains(where: { touches(path, $0.path) }) { old?.access == .ok || old == nil ? .lost : .refused }
                else { switch old?.access { case nil: .new; case .ok: .ok; case .denied: .refused; case .absent: .missing } }
            return Location(path: path, title: title(path, home: home, network: volume?.network ?? old?.network ?? false), status: status, volume: volume, at: old?.at)
        }
    }

    static func title(_ path: String, home: String, network: Bool) -> String {
        if path == home + "/Documents" { return tr("Documents") }
        if path == home + "/Desktop" { return tr("Bureau") }
        if volume(of: path) == path { return network ? tr("Disque réseau « \(last(path)) »") : tr("Disque externe « \(last(path)) »") }
        return tr("Dossier « \(last(path)) »")
    }

    /// L'un contient l'autre, ou c'est le même.
    static func touches(_ a: String, _ b: String) -> Bool { a == b || a.hasPrefix(b + "/") || b.hasPrefix(a + "/") }
    /// « /Volumes/X » pour tout chemin rangé sur ce disque.
    static func volume(of path: String) -> String? {
        let parts = path.split(separator: "/")
        return parts.count >= 2 && parts[0] == "Volumes" ? "/Volumes/" + parts[1] : nil
    }
    static func last(_ path: String) -> String { path.split(separator: "/").last.map(String.init) ?? path }
    public static func trimmed(_ path: String) -> String { path.count > 1 && path.hasSuffix("/") ? String(path.dropLast()) : path }
}

extension EngineClient {
    /// Lit vraiment ce dossier. La réponse attend que la personne ait répondu à macOS.
    public func access(_ path: String) async throws -> Access {
        struct Answer: Decodable { var access: Access }
        return try await post("/api/access", ["path": .string(path)], as: Answer.self).access
    }
}
