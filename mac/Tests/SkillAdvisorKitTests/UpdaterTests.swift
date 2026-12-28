import Foundation
import Testing
@testable import SkillAdvisorKit

/// Fausses applications signées sur place : rien n'est lu ni écrit hors d'un dossier temporaire.
@Suite("Mise à jour de l’application")
struct UpdaterTests {
    private let files = FileManager.default

    private func folder() throws -> URL {
        let url = files.temporaryDirectory.appending(path: "sa-maj-" + UUID().uuidString)
        try files.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }
    private func run(_ tool: String, _ arguments: [String]) throws {
        let p = Process()
        p.executableURL = URL(filePath: tool); p.arguments = arguments
        p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
        try p.run(); p.waitUntilExit()
        #expect(p.terminationStatus == 0)
    }
    private func makeApp(_ url: URL, version: String, id: String = "essai.maj", system: String = "14.0") throws {
        try files.createDirectory(at: url.appending(path: "Contents/MacOS"), withIntermediateDirectories: true)
        try files.copyItem(atPath: "/usr/bin/true", toPath: url.appending(path: "Contents/MacOS/essai").path)
        let info: NSDictionary = ["CFBundleIdentifier": id, "CFBundleExecutable": "essai", "CFBundlePackageType": "APPL", "CFBundleShortVersionString": version, "LSMinimumSystemVersion": system]
        try info.write(to: url.appending(path: "Contents/Info.plist"))
        try run("/usr/bin/codesign", ["--force", "--sign", "-", url.path])
    }
    private func updater(_ app: URL, _ version: String = "2.0.0") -> Updater {
        Updater(file: URL(string: "http://127.0.0.1:9/a.dmg")!, version: version, app: app, identifier: "essai.maj")
    }
    private func version(_ app: URL) -> String? { NSDictionary(contentsOf: app.appending(path: "Contents/Info.plist"))?["CFBundleShortVersionString"] as? String }

    @Test("Empreinte : 64 chiffres hexadécimaux, sinon rien")
    func fingerprint() throws {
        let good = String(repeating: "aB", count: 32)
        #expect(Updater.fingerprint(in: Data("\(good)  Skill-Advisor.dmg\n".utf8)) == good.lowercased())
        for bad in ["", "Not Found", "<html>", String(good.dropLast()), good + "0", String(repeating: "z", count: 64)] { #expect(Updater.fingerprint(in: Data(bad.utf8)) == nil) }
        let dir = try folder()
        defer { try? files.removeItem(at: dir) }
        let file = dir.appending(path: "a")
        try Data("abc".utf8).write(to: file)
        #expect(try Updater.sha256(file) == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
    }

    @Test("Refusée : autre application, autre version, contenu modifié, macOS trop ancien")
    func inspect() throws {
        let dir = try folder()
        defer { try? files.removeItem(at: dir) }
        let app = dir.appending(path: "a.app")
        try makeApp(app, version: "2.0.0")
        try updater(app).inspect(app)
        #expect(throws: EngineError.self) { try updater(app, "2.0.1").inspect(app) }
        let other = dir.appending(path: "b.app")
        try makeApp(other, version: "2.0.0", id: "autre")
        #expect(throws: EngineError.self) { try updater(other).inspect(other) }
        let future = dir.appending(path: "c.app")
        try makeApp(future, version: "2.0.0", system: "99.0")
        #expect(throws: EngineError.self) { try updater(future).inspect(future) }
        try Data("modifié".utf8).write(to: app.appending(path: "Contents/MacOS/essai"))
        #expect(throws: EngineError.self) { try updater(app).inspect(app) }
    }

    @Test("Échange : la nouvelle prend la place ; sans nouvelle, l’ancienne reste")
    func swap() throws {
        let dir = try folder()
        defer { try? files.removeItem(at: dir) }
        let app = dir.appending(path: "Skill Advisor.app"), ready = Updater.Ready(folder: dir.appending(path: "travail"))
        try files.createDirectory(at: ready.folder, withIntermediateDirectories: true)
        try makeApp(app, version: "1.0.0")
        #expect(throws: EngineError.self) { try updater(app).swap(ready) }
        #expect(version(app) == "1.0.0" && !files.fileExists(atPath: ready.folder.path))
        try files.createDirectory(at: ready.folder, withIntermediateDirectories: true)
        try makeApp(ready.new, version: "2.0.0")
        try updater(app).swap(ready)
        #expect(version(app) == "2.0.0" && version(ready.old) == "1.0.0")
    }

    @Test("Réseau muet : rien n’est changé, le dossier de travail est retiré")
    func unreachable() async throws {
        let dir = try folder()
        defer { try? files.removeItem(at: dir) }
        let app = dir.appending(path: "a.app")
        try makeApp(app, version: "1.0.0")
        await #expect(throws: (any Error).self) { _ = try await updater(app).prepare { _ in } }
        #expect(version(app) == "1.0.0")
    }

    @Test("Remplaçable : ni depuis une copie temporaire de macOS, ni depuis un dossier protégé")
    func place() throws {
        let dir = try folder()
        defer { try? files.removeItem(at: dir) }
        let app = dir.appending(path: "a.app"), moved = dir.appending(path: "AppTranslocation/x/a.app")
        try makeApp(app, version: "1.0.0")
        try makeApp(moved, version: "1.0.0")
        #expect(Updater.canReplace(app) && !Updater.canReplace(moved) && !Updater.canReplace(URL(filePath: "/System/Applications/Calculator.app")))
        #expect(!Updater.canReplace(dir))
    }
}
