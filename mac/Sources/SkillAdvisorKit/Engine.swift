import Foundation
import os

/// Ce qu'il faut pour lancer le moteur.
public struct EngineSetup: Sendable {
    public var node: URL
    /// Dossier qui contient `app/server.mjs`.
    public var root: URL
    /// Petit module chargé avant le moteur : il l'arrête quand l'application disparaît.
    public var guardian: URL
    /// Dossier personnel de remplacement (essais). `nil` : le vrai.
    public var home: String?
    /// Variables ajoutées à celles de l'application.
    public var extra: [String: String]

    public init(node: URL, root: URL, guardian: URL, home: String?, extra: [String: String] = [:]) {
        self.node = node
        self.root = root
        self.guardian = guardian
        self.home = home
        self.extra = extra
    }
}

/// Le moteur : `node app/server.mjs`, processus enfant de l'application.
public actor Engine {
    private var process: Process?
    /// Le moteur lit la fin de ce tuyau : il se ferme avec l'application, même après un plantage, et le moteur s'arrête.
    private var lifeline: Pipe?
    /// Fin du journal du moteur : le détail brut d'un échec s'y trouve, jamais dans ses réponses.
    private let journal = OSAllocatedUnfairLock(initialState: "")

    public init() {}

    public func start(_ setup: EngineSetup, onExit: @escaping @Sendable () -> Void) async throws -> EngineClient {
        stop()
        let p = Process(), life = Pipe(), out = Pipe(), err = Pipe()
        p.executableURL = setup.node
        p.arguments = ["--import", setup.guardian.absoluteString, setup.root.appending(path: "app/server.mjs").path, "--no-open"]
            + (setup.home.map { ["--home", $0] } ?? [])
        p.currentDirectoryURL = setup.root
        p.environment = Self.environment(node: setup.node).merging(["SA_LANG": Lang.current.rawValue]) { $1 }.merging(setup.extra) { $1 }
        p.standardInput = life
        p.standardOutput = out
        p.standardError = err

        // Les deux sorties sont vidées sans arrêt : un tuyau plein bloquerait le moteur.
        let (chunks, feed) = AsyncStream<Data>.makeStream(bufferingPolicy: .bufferingOldest(64))
        out.fileHandleForReading.readabilityHandler = { handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil; feed.finish() } else { feed.yield(data) }
        }
        let trouble = journal
        trouble.withLock { $0 = "" }
        let (errorEnd, errorDone) = AsyncStream<Never>.makeStream()
        err.fileHandleForReading.readabilityHandler = { handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil; errorDone.finish(); return }
            trouble.withLock { $0 = String(($0 + String(decoding: data, as: UTF8.self)).suffix(20_000)) }
        }
        p.terminationHandler = { _ in onExit() }
        do { try p.run() } catch {
            throw EngineError(code: "START", message: tr("Impossible de lancer Node.js (\(setup.node.path))."))
        }
        process = p
        lifeline = life

        // Sans réponse après 30 secondes, le moteur est arrêté : la lecture se termine et l'erreur s'affiche.
        let timeout = Task { try await Task.sleep(for: .seconds(30)); p.terminate() }
        defer { timeout.cancel() }
        var buffer = Data()
        for await chunk in chunks {
            buffer.append(chunk)
            if let end = buffer.firstIndex(of: UInt8(ascii: "\n")) {
                return try await EngineClient.open(readyLine: String(decoding: buffer[..<end], as: UTF8.self))
            }
        }
        // La sortie d'erreur est lue jusqu'au bout, puis la ligne qui dit la cause : Node finit par sa propre version.
        // Deux secondes au plus : un sous-processus resté ouvert ne doit pas retenir l'erreur.
        let patience = Task { try await Task.sleep(for: .seconds(2)); errorDone.finish() }
        for await _ in errorEnd {}
        patience.cancel()
        let lines = trouble.withLock { $0 }.split(separator: "\n")
        let detail = (lines.last { $0.prefixMatch(of: /\w*Error\b/) != nil } ?? lines.last).map(String.init)
        throw EngineError(code: "START", message: tr("Le moteur de Skill Advisor n’a pas démarré.") + (detail.map { " " + $0 } ?? ""))
    }

    /// Détail technique du dernier échec noté pour ce skill, ou sous ce code d'erreur.
    public func detail(for key: String) -> String? { Self.detail(for: key, in: journal.withLock { $0 }) }

    /// Le moteur écrit « [serveur] nom : texte brut », sur une ou plusieurs lignes.
    static func detail(for key: String, in journal: String) -> String? {
        guard let start = journal.range(of: "[serveur] \(key) : ", options: .backwards) else { return nil }
        let rest = journal[start.upperBound...]
        let text = rest[..<(rest.range(of: "\n[serveur] ")?.lowerBound ?? rest.endIndex)].trimmingCharacters(in: .whitespacesAndNewlines)
        return text.isEmpty ? nil : String(text.prefix(1500))
    }

    public func stop() {
        process?.terminationHandler = nil
        try? lifeline?.fileHandleForWriting.close()
        process?.terminate()
        process = nil
        lifeline = nil
    }

    /// Une application lancée depuis le Finder n'a pas le PATH du terminal : git et les CLI des agents y sont ajoutés.
    static func environment(node: URL, base: [String: String] = ProcessInfo.processInfo.environment) -> [String: String] {
        var env = base
        let home = base["HOME"] ?? NSHomeDirectory()
        let known = [node.deletingLastPathComponent().path, "/opt/homebrew/bin", "/usr/local/bin", home + "/.local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"]
        env["PATH"] = ((base["PATH"] ?? "").split(separator: ":").map(String.init) + known).uniqued().joined(separator: ":")
        // Variables qui changeraient le comportement de Node lui-même.
        env["NODE_OPTIONS"] = nil
        return env
    }
}

// MARK: - Node.js

public enum NodeFinder {
    /// Version minimale demandée par le moteur (package.json, « engines »).
    public static let minimum = [22, 20, 0]

    /// Node fourni dans l'application, sinon celui de la machine aux endroits habituels.
    public static func find(bundled: URL?, home: String = NSHomeDirectory()) async throws -> URL {
        var found: String?
        for url in candidates(bundled: bundled, home: home) where FileManager.default.isExecutableFile(atPath: url.path) {
            guard let version = await version(of: url) else { continue }
            if isRecent(version) { return url }
            found = found ?? version
        }
        let need = tr("Skill Advisor a besoin de Node.js 22.20 ou plus récent. ")
        throw EngineError(code: "NODE", message: need + (found.map { tr("La version trouvée est \($0).") } ?? tr("Installez-le depuis nodejs.org, puis réessayez.")))
    }

    static func candidates(bundled: URL?, home: String) -> [URL] {
        let fixed = ["/opt/homebrew/bin/node", "/usr/local/bin/node", home + "/.volta/bin/node", home + "/.local/bin/node"]
        // Gestionnaires de versions : la plus récente d'abord.
        let managed = [(home + "/.nvm/versions/node", "bin/node"), (home + "/.local/share/fnm/node-versions", "installation/bin/node"), (home + "/.local/share/mise/installs/node", "bin/node")]
            .flatMap { dir, tail in
                ((try? FileManager.default.contentsOfDirectory(atPath: dir)) ?? [])
                    .sorted { $0.compare($1, options: .numeric) == .orderedDescending }
                    .map { "\(dir)/\($0)/\(tail)" }
            }
        return [bundled].compactMap { $0 } + (fixed + managed).map { URL(filePath: $0) }
    }

    static func isRecent(_ version: String) -> Bool {
        let parts = version.drop { $0 == "v" }.split(separator: ".").map { Int($0.prefix { $0.isNumber }) ?? 0 }
        guard parts.count >= 3 else { return false }
        return !parts.lexicographicallyPrecedes(minimum)
    }

    public static func version(of url: URL) async -> String? {
        await withCheckedContinuation { done in
            let p = Process(), out = Pipe()
            p.executableURL = url
            p.arguments = ["--version"]
            p.standardOutput = out
            p.standardError = FileHandle.nullDevice
            p.standardInput = FileHandle.nullDevice
            p.terminationHandler = { p in
                let text = String(decoding: out.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
                done.resume(returning: p.terminationStatus == 0 && text.hasPrefix("v") ? text : nil)
            }
            do { try p.run() } catch { done.resume(returning: nil) }
        }
    }
}
