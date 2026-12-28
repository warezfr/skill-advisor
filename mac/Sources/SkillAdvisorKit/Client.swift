import Foundation

/// Refus ou échec du moteur. `message` est déjà en français et prêt à afficher.
public struct EngineError: Error, Sendable, Equatable, LocalizedError {
    public var code: String
    public var message: String
    public var names: [String] = []
    public var errorDescription: String? { message }

    public init(code: String, message: String, names: [String] = []) {
        self.code = code
        self.message = message
        self.names = names
    }
    static var offline: EngineError { EngineError(code: "OFFLINE", message: tr("Le moteur de Skill Advisor ne répond plus.")) }
}

/// Réponse d'une route d'écriture : chaque route ne remplit que ses champs.
public struct Reply: Decodable, Sendable {
    public struct Failure: Decodable, Sendable {
        public var name: String?
        public var message: String?
    }
    public struct Repaired: Decodable, Sendable { public var backup: String? }

    public var state: MachineState?
    public var failed: [Failure]?
    public var done: [String]?
    public var removed: [String]?
    public var updated: [String]?
    public var held: [String]?
    public var backups: [Backup]?
    public var repaired: Repaired?
    public var warnings: [String]?
    public var notes: [String]?

    var failureText: String? {
        let list = (failed ?? []).compactMap { f in f.message.map { text in f.name.map { pair($0, text) } ?? text } }
        return list.isEmpty ? nil : list.joined(separator: " ")
    }
}

/// Corps d'une réponse en erreur.
private struct Refusal: Decodable {
    var error: String?
    var message: String?
    var names: [String]?
    /// Agents qui lisent le dossier partagé, quand un geste ne peut pas viser l'un d'eux seul.
    var readers: [String]?
}

/// Une valeur JSON à envoyer.
public enum JSON: Encodable, Sendable, Equatable, ExpressibleByStringLiteral, ExpressibleByBooleanLiteral, ExpressibleByArrayLiteral {
    case string(String), bool(Bool), int(Int), list([String]), array([JSON]), object([String: JSON]), null

    public init(stringLiteral value: String) { self = .string(value) }
    public init(booleanLiteral value: Bool) { self = .bool(value) }
    public init(arrayLiteral elements: String...) { self = .list(elements) }

    public func encode(to encoder: any Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .string(let v): try c.encode(v)
        case .bool(let v): try c.encode(v)
        case .int(let v): try c.encode(v)
        case .array(let v): try c.encode(v)
        case .object(let v): try c.encode(v)
        case .null: try c.encodeNil()
        case .list(let v): try c.encode(v)
        }
    }
}

/// Dialogue avec le moteur local. Le jeton de session reste en mémoire : ni journal, ni fichier, ni adresse.
public struct EngineClient: Sendable {
    let base: URL
    let token: String
    let session: URLSession

    init(base: URL, token: String) {
        self.base = base
        self.token = token
        let config = URLSessionConfiguration.ephemeral
        // Une mise à jour groupée peut durer plusieurs minutes.
        config.timeoutIntervalForRequest = 900
        config.timeoutIntervalForResource = 1800
        // Jamais par un mandataire : le moteur n'écoute que sur 127.0.0.1.
        config.connectionProxyDictionary = [:]
        session = URLSession(configuration: config)
    }

    /// Ouvre la session : l'adresse imprimée par le moteur porte un code à usage unique, échangé ici contre le jeton.
    static func open(readyLine line: String) async throws -> EngineClient {
        let failure = EngineError(code: "START", message: tr("Le moteur de Skill Advisor a démarré, mais sa réponse n’est pas lisible."))
        guard let match = line.firstMatch(of: /^Skill Advisor: (http:\/\/127\.0\.0\.1:\d+)\/\?c=([0-9a-f]+)$/),
              let base = URL(string: String(match.1)), let first = URL(string: "\(match.1)/?c=\(match.2)") else { throw failure }
        let probe = EngineClient(base: base, token: "")
        guard let (data, _) = try? await probe.session.data(from: first),
              let token = String(decoding: data.prefix(4096), as: UTF8.self).firstMatch(of: /SA_LIVE=\{token:"([0-9a-f]{64})"\}/)
        else { throw failure }
        return EngineClient(base: base, token: String(token.1))
    }

    public func state() async throws -> MachineState { try await send("GET", "/api/state") }

    /// Demande au réseau si des mises à jour existent. Le résultat se lit ensuite dans l'état.
    public func checkUpdates() async throws {
        struct Ignored: Decodable {}
        let _: Ignored = try await send("GET", "/api/skills/check")
    }

    public func post(_ path: String, _ body: [String: JSON]) async throws -> Reply { try await post(path, body, as: Reply.self) }

    func post<T: Decodable>(_ path: String, _ body: [String: JSON], as type: T.Type) async throws -> T {
        try await send("POST", path, body: .json(body))
    }

    enum Body { case json([String: JSON]), archive(Data) }

    func send<T: Decodable>(_ method: String, _ path: String, query: [URLQueryItem] = [], body: Body? = nil) async throws -> T {
        let data = try await raw(method, path, query: query, body: body)
        do { return try JSONDecoder().decode(T.self, from: data) } catch {
            throw EngineError(code: "BAD_STATE", message: tr("Réponse inattendue du moteur de Skill Advisor."))
        }
    }

    /// Le corps de la réponse, tel quel : une archive, ou un texte JSON à remettre au moteur de conseil.
    func raw(_ method: String, _ path: String, query: [URLQueryItem] = [], body: Body? = nil) async throws -> Data {
        var url = base.appending(path: path)
        if !query.isEmpty { url.append(queryItems: query) }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue(token, forHTTPHeaderField: "X-SA-Token")
        request.setValue(Lang.current.rawValue, forHTTPHeaderField: "X-SA-Lang")
        switch body {
        case .json(let fields):
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONEncoder().encode(fields)
        case .archive(let data):
            request.setValue("application/gzip", forHTTPHeaderField: "Content-Type")
            request.httpBody = data
        case nil: break
        }
        let data: Data, response: URLResponse
        do { (data, response) = try await session.data(for: request) } catch is CancellationError { throw CancellationError() } catch { throw EngineError.offline }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else {
            let r = try? JSONDecoder().decode(Refusal.self, from: data)
            throw EngineError(code: r?.error ?? "HTTP", message: r?.message ?? tr("Le moteur a refusé la demande (code \(status))."), names: r?.names ?? r?.readers ?? [])
        }
        return data
    }
}
