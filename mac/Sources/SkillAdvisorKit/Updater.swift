import CryptoKit
import Foundation
import Security

/// Remplace l'application par une version plus récente, après accord : téléchargement, contrôle, échange, réouverture.
/// Rien n'est touché avant la fin des contrôles, et un échange raté remet l'ancienne version en place.
public struct Updater: Sendable {
    public enum Stage: Sendable, Equatable { case download(Double), check, swap }

    /// Le .dmg de la version ; son empreinte est publiée à côté, sous le même nom suivi de .sha256.
    var file: URL
    var version: String
    /// L'application en marche, à remplacer.
    var app: URL
    var identifier: String

    public init(file: URL, version: String, app: URL, identifier: String) {
        self.file = file; self.version = version; self.app = app; self.identifier = identifier
    }

    /// Faux depuis une image disque, la copie temporaire de macOS, ou un dossier que ce compte ne peut pas modifier.
    public static func canReplace(_ app: URL) -> Bool {
        app.pathExtension == "app" && !app.path.contains("/AppTranslocation/")
            && FileManager.default.isWritableFile(atPath: app.deletingLastPathComponent().path) && FileManager.default.isWritableFile(atPath: app.path)
    }

    /// Une nouvelle version contrôlée, prête à prendre la place de l'ancienne.
    public struct Ready: Sendable {
        var folder: URL
        var new: URL { folder.appending(path: "new.app") }
        var old: URL { folder.appending(path: "old.app") }
        public func discard() { try? FileManager.default.removeItem(at: folder) }
    }

    @concurrent public func prepare(_ stage: @escaping @Sendable (Stage) -> Void) async throws -> Ready {
        // Sur le même disque que l'application : l'échange est alors un simple changement de nom.
        let ready = Ready(folder: try FileManager.default.url(for: .itemReplacementDirectory, in: .userDomainMask, appropriateFor: app, create: true))
        do {
            stage(.download(0))
            let image = ready.folder.appending(path: "update.dmg")
            async let published = fingerprint()
            try await Download(to: image) { stage(.download($0)) }.run(file)
            let expected = try await published
            stage(.check)
            guard try Self.sha256(image) == expected else {
                throw EngineError(code: "UPDATE", message: tr("Le fichier reçu ne correspond pas à l’empreinte publiée. Rien n’a été installé."))
            }
            try await unpack(image, into: ready)
            try Task.checkCancellation()
            try inspect(ready.new)
            return ready
        } catch {
            ready.discard()
            throw error
        }
    }

    /// Échange les deux applications. Si la nouvelle ne peut pas prendre la place, l'ancienne la reprend.
    public func swap(_ ready: Ready) throws {
        let files = FileManager.default
        do {
            try files.moveItem(at: app, to: ready.old)
            do { try files.moveItem(at: ready.new, to: app) } catch {
                try files.moveItem(at: ready.old, to: app)
                throw error
            }
        } catch {
            // Sans son ancienne version à sa place, le dossier de travail est la seule copie : il reste.
            if files.fileExists(atPath: app.path) { ready.discard() }
            throw EngineError(code: "UPDATE", message: tr("macOS n’a pas laissé Skill Advisor se remplacer. Téléchargez le fichier et installez-le à la main."))
        }
    }

    /// Attend la fin de ce processus, puis ouvre la nouvelle version. Si macOS refuse de l'ouvrir, l'ancienne revient.
    static let relay = """
    while /bin/kill -0 "$1" 2>/dev/null; do /bin/sleep 0.2; done
    if /usr/bin/open -n ${4:+--env "SA_HOME=$4"} "$2" --args --updated; then /bin/rm -rf "$3"
    else /bin/mv "$2" "$3/refused.app" && /bin/mv "$3/old.app" "$2" && /usr/bin/open -n ${4:+--env "SA_HOME=$4"} "$2" && /bin/rm -rf "$3"; fi
    """
    public func reopen(_ ready: Ready, after pid: Int32 = ProcessInfo.processInfo.processIdentifier, home: String?) throws {
        let p = Process()
        p.executableURL = URL(filePath: "/bin/sh")
        // Les chemins passent en arguments, jamais dans le texte de la commande.
        p.arguments = ["-c", Self.relay, "sh", String(pid), app.path, ready.folder.path, home ?? ""]
        p.standardInput = FileHandle.nullDevice; p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
        try p.run()
    }

    // MARK: Contrôles

    private func fingerprint() async throws -> String {
        let (data, response) = try await URLSession.shared.data(from: file.appendingPathExtension("sha256"))
        guard (response as? HTTPURLResponse)?.statusCode == 200, let found = Self.fingerprint(in: data) else {
            throw EngineError(code: "UPDATE", message: tr("L’empreinte de cette version est introuvable. Rien n’a été installé."))
        }
        return found
    }

    /// « <64 chiffres hexadécimaux>  nom du fichier », comme l'écrit shasum.
    static func fingerprint(in data: Data) -> String? {
        let word = String(decoding: data.prefix(200), as: UTF8.self).prefix { !$0.isWhitespace }.lowercased()
        return word.count == 64 && word.allSatisfy { "0123456789abcdef".contains($0) } ? word : nil
    }

    static func sha256(_ file: URL) throws -> String {
        let handle = try FileHandle(forReadingFrom: file)
        defer { try? handle.close() }
        var hash = SHA256()
        while let part = try handle.read(upToCount: 1 << 20), !part.isEmpty { hash.update(data: part) }
        return hash.finalize().map { String(format: "%02x", $0) }.joined()
    }

    private func unpack(_ image: URL, into ready: Ready) async throws {
        let mount = ready.folder.appending(path: "image")
        try FileManager.default.createDirectory(at: mount, withIntermediateDirectories: false)
        try await Self.tool("/usr/bin/hdiutil", ["attach", image.path, "-nobrowse", "-readonly", "-noautoopen", "-mountpoint", mount.path])
        var failure: Error?
        do { try await Self.tool("/usr/bin/ditto", [mount.appending(path: "Skill Advisor.app").path, ready.new.path]) } catch { failure = error }
        // Toujours démontée : sinon le dossier de travail ne pourrait pas être retiré.
        do { try await Self.tool("/usr/bin/hdiutil", ["detach", mount.path]) } catch { try await Self.tool("/usr/bin/hdiutil", ["detach", mount.path, "-force"]) }
        if let failure { throw failure }
    }

    /// Bien Skill Advisor, à la version annoncée, intacte, et que ce Mac sait ouvrir.
    func inspect(_ new: URL) throws {
        let wrong = EngineError(code: "UPDATE", message: tr("La version reçue n’est pas celle attendue. Rien n’a été installé."))
        guard let info = NSDictionary(contentsOf: new.appending(path: "Contents/Info.plist")),
              info["CFBundleIdentifier"] as? String == identifier, info["CFBundleShortVersionString"] as? String == version else { throw wrong }
        var code: SecStaticCode?
        let flags = SecCSFlags(rawValue: kSecCSStrictValidate | kSecCSCheckAllArchitectures | kSecCSCheckNestedCode)
        guard SecStaticCodeCreateWithPath(new as CFURL, [], &code) == errSecSuccess, let code, SecStaticCodeCheckValidity(code, flags, nil) == errSecSuccess else { throw wrong }
        let need = (info["LSMinimumSystemVersion"] as? String ?? "").split(separator: ".").map { Int($0) ?? 0 } + [0, 0, 0]
        guard ProcessInfo.processInfo.isOperatingSystemAtLeast(.init(majorVersion: need[0], minorVersion: need[1], patchVersion: need[2])) else {
            throw EngineError(code: "UPDATE", message: tr("Cette version demande macOS \(need[0]).\(need[1]) ou plus récent."))
        }
    }

    private static func tool(_ path: String, _ arguments: [String]) async throws {
        let ok = await withCheckedContinuation { (done: CheckedContinuation<Bool, Never>) in
            let p = Process()
            p.executableURL = URL(filePath: path); p.arguments = arguments
            p.standardInput = FileHandle.nullDevice; p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
            p.terminationHandler = { done.resume(returning: $0.terminationStatus == 0) }
            do { try p.run() } catch { done.resume(returning: false) }
        }
        guard ok else { throw EngineError(code: "UPDATE", message: tr("Le fichier reçu n’a pas pu être ouvert. Rien n’a été installé.")) }
    }
}

/// Téléchargement vers un fichier, avec son avancement (0 à 1). Annuler la tâche l'arrête.
private final class Download: NSObject, URLSessionDownloadDelegate, @unchecked Sendable {
    private let target: URL, progress: @Sendable (Double) -> Void
    // Écrits par la file de la session seulement, sauf `done`, posé avant le départ.
    private var done: CheckedContinuation<Void, Error>?
    private var failure: Error?

    init(to target: URL, _ progress: @escaping @Sendable (Double) -> Void) { self.target = target; self.progress = progress }

    func run(_ url: URL) async throws {
        let session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }
        let task = session.downloadTask(with: url)
        try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { done = $0; task.resume() }
        } onCancel: { task.cancel() }
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        if totalBytesExpectedToWrite > 0 { progress(Double(totalBytesWritten) / Double(totalBytesExpectedToWrite)) }
    }
    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        do {
            guard (downloadTask.response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
            try FileManager.default.moveItem(at: location, to: target)
        } catch { failure = error }
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if let error = error ?? failure { done?.resume(throwing: error) } else { done?.resume() }
        done = nil
    }
}
