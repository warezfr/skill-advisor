import Foundation
import os
import Testing
@testable import SkillAdvisorKit

/// Vrai moteur, vrais fichiers, dossier personnel jetable créé par Tests/fixture.mjs. Aucun réseau.
let mac = URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

/// Node des essais : celui de SA_TEST_NODE (intégration continue), sinon celui que l'application trouverait.
func testNode() async throws -> URL {
    let asked = ProcessInfo.processInfo.environment["SA_TEST_NODE"].map { URL(filePath: $0) }
    let node = try await NodeFinder.find(bundled: asked)
    if let asked { try #require(node == asked, "SA_TEST_NODE n’est pas utilisable : \(asked.path)") }
    return node
}

/// Attend qu'un état soit atteint, avec une limite de temps. Rend `false` si elle est dépassée.
func waitUntil(_ limit: Duration = .seconds(20), isolation: isolated (any Actor)? = #isolation, _ done: () async throws -> Bool) async throws -> Bool {
    let end = ContinuousClock.now + limit
    while try await !done() {
        if ContinuousClock.now >= end { return false }
        try await Task.sleep(for: .milliseconds(50))
    }
    return true
}

func fixture(_ args: String...) async throws -> String {
    let p = Process(), out = Pipe(), err = Pipe()
    p.executableURL = try await testNode()
    p.arguments = [mac.appending(path: "Tests/fixture.mjs").path] + args
    p.standardOutput = out
    p.standardError = err
    try p.run()
    // Un script bloqué est arrêté : ses tuyaux se ferment et la lecture se termine.
    let watchdog = DispatchWorkItem { p.terminate() }
    DispatchQueue.global().asyncAfter(deadline: .now() + 90, execute: watchdog)
    defer { watchdog.cancel() }
    let data = out.fileHandleForReading.readDataToEndOfFile()
    let trouble = String(decoding: err.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
    p.waitUntilExit()
    try #require(p.terminationStatus == 0, "fixture.mjs a échoué : \(trouble)")
    return String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
}

func withEngine(_ args: String..., isolation: isolated (any Actor)? = #isolation, body: (EngineClient, String) async throws -> Void) async throws {
    let home = args.isEmpty ? try await fixture() : try await fixture(args[0])
    // Garde-fou : jamais le vrai dossier personnel.
    try #require(home.contains("/sa-test-") && home != NSHomeDirectory())
    let engine = Engine()
    let setup = EngineSetup(node: try await testNode(), root: mac.deletingLastPathComponent(), guardian: mac.appending(path: "Support/parent-watch.mjs"), home: home, extra: ["SA_CATALOG_DATA": "off", "SA_PLUGIN_CLI": "off"])
    do {
        let client = try await engine.start(setup) {}
        try await body(client, home)
    } catch {
        await engine.stop()
        _ = try? await fixture("--remove", home)
        throw error
    }
    await engine.stop()
    _ = try await fixture("--remove", home)
}

@Suite("Moteur réel")
struct EngineTests {
    @Test("Les quatre points se règlent, et chaque geste s’annule")
    func everyGesture() async throws {
        try await withEngine { client, home in
            let fm = FileManager.default
            try await client.checkUpdates()
            // Le moteur enregistre le résultat juste après sa réponse.
            var s = try await client.state()
            #expect(try await waitUntil { s = try await client.state(); return s.mine.contains(where: \.hasUpdate) })
            #expect(s.points().map(\.kind) == [.risk, .link, .copy, .updates])

            func row(_ name: String) throws -> Row { try #require(s.mine.first { $0.name == name }) }
            /// Fait le geste, vérifie que le point part, annule, vérifie qu'il revient, puis refait le geste.
            func roundTrip(_ kind: Point.Kind, _ gesture: MachineGesture) async throws {
                let done = await client.perform(gesture)
                #expect(!done.failed, "\(kind) : \(done.text)")
                s = try #require(done.state)
                #expect(!s.points().contains { $0.kind == kind })
                let undo = try #require(done.undo, "\(kind) : pas d’annulation")
                let back = await client.perform(undo.gesture)
                #expect(!back.failed, "annuler \(kind) : \(back.text)")
                s = try #require(back.state)
                #expect(s.points().contains { $0.kind == kind }, "\(kind) ne revient pas")
            }

            let shared = home + "/.agents/skills/", claude = home + "/.claude/skills/"
            try await roundTrip(.risk, .disable(try row("risky-installer")))
            #expect(fm.fileExists(atPath: claude + "risky-installer/SKILL.md"))
            try await roundTrip(.risk, .keepRisk(try row("risky-installer")))
            // Désinstaller avec sauvegarde : revenir demande une seconde confirmation, car le motif est à risque.
            let gone = await client.perform(.uninstall(try row("risky-installer"), backup: true))
            #expect(!gone.failed, "\(gone.text)")
            #expect(!fm.fileExists(atPath: shared + "risky-installer"))
            let refused = await client.perform(try #require(gone.undo).gesture)
            #expect(refused.failed && refused.undo?.label == "Restaurer malgré tout")
            #expect(!fm.fileExists(atPath: shared + "risky-installer"))
            let forced = await client.perform(try #require(refused.undo).gesture)
            #expect(!forced.failed, "\(forced.text)")
            #expect(fm.fileExists(atPath: shared + "risky-installer/SKILL.md"))
            s = try await client.state()

            let broken = try fm.destinationOfSymbolicLink(atPath: claude + "docx")
            try await roundTrip(.link, .repair(.relink, try row("docx"), agent: "claude-code"))
            #expect(try fm.destinationOfSymbolicLink(atPath: claude + "docx") == broken)
            try await roundTrip(.copy, .repair(.align, try row("safe-notes"), agent: "claude-code"))
            #expect(try String(contentsOfFile: claude + "safe-notes/SKILL.md", encoding: .utf8).contains("archivées"))
            try await roundTrip(.copy, .keepCopy(try row("safe-notes"), agent: "claude-code"))
            let before = try String(contentsOfFile: shared + "pdf/SKILL.md", encoding: .utf8)
            let up = await client.perform(.update(s.groupedUpdates(), backup: true))
            #expect(!up.failed, "\(up.text)")
            #expect(up.state?.points().contains { $0.kind == .updates } == false)
            #expect(try String(contentsOfFile: shared + "pdf/SKILL.md", encoding: .utf8).contains("signer"))
            let back = await client.perform(try #require(up.undo).gesture)
            #expect(!back.failed, "\(back.text)")
            #expect(try String(contentsOfFile: shared + "pdf/SKILL.md", encoding: .utf8) == before)
        }
    }

    @Test("Désinstaller sans sauvegarde : aucune sauvegarde n’est faite")
    func noBackup() async throws {
        try await withEngine { client, home in
            let s = try await client.state()
            let out = await client.perform(.uninstall(try #require(s.mine.first { $0.name == "frontend-design" }), backup: false))
            #expect(!out.failed && out.undo == nil)
            #expect(out.state?.backups.isEmpty == true)
        }
    }

    @Test("Interrupteur de Mes skills : éteindre, rallumer sans préciser les agents, désinstaller un skill éteint")
    func switchOffAndOn() async throws {
        try await withEngine { client, home in
            func row(_ s: MachineState) throws -> Row { try #require(s.mine.first { $0.name == "frontend-design" }) }
            let before = try row(try await client.state())
            let off = await client.perform(.disable(before))
            let dark = try row(try #require(off.state))
            #expect(!off.failed && !dark.isOn && dark.id == before.id && dark.isWritable)
            let on = await client.perform(.enable(name: dark.name, folder: try #require(dark.folder), agents: nil))
            #expect(!on.failed, "\(on.text)")
            let again = try row(try #require(on.state))
            #expect(again.isOn && again.ag == before.ag)

            let offAgain = await client.perform(.disable(again))
            let gone = await client.perform(.uninstall(try row(try #require(offAgain.state)), backup: true))
            #expect(!gone.failed, "\(gone.text)")
            #expect(gone.state?.mine.contains { $0.name == "frontend-design" } == false)
            let back = await client.perform(try #require(gone.undo).gesture)
            #expect(!back.failed, "\(back.text)")
            #expect(back.state?.mine.contains { $0.name == "frontend-design" } == true)
        }
    }

    @Test("Accès, base et nouveautés : les routes du moteur répondent comme l’application les lit")
    func accessAndBase() async throws {
        try await withEngine { client, home in
            let fm = FileManager.default, shut = home + "/disque"
            try fm.createDirectory(atPath: shut, withIntermediateDirectories: true)
            #expect(try await client.access(home) == .ok)
            #expect(try await client.access(home + "/rien") == .absent)
            try fm.setAttributes([.posixPermissions: 0], ofItemAtPath: shut)
            let refused = try await client.access(shut)
            try fm.setAttributes([.posixPermissions: 0o755], ofItemAtPath: shut)
            #expect(refused == .denied)
            var base = try await client.base()
            #expect(base.daily && base.news == .mine && base.catalogs.map(\.name) == ["skills", "plugins", "mcp"] && base.catalogs.allSatisfy { $0.count > 100 })
            base = try await client.setBase(daily: false, news: .all)
            #expect(!base.daily && base.news == .all)
            #expect(try await client.refreshBase(force: true).ok == false)
            // Sans réseau : la copie fournie, jamais un écran vide.
            #expect(try await !client.news().entries.isEmpty)
            // Nouvelle version : sans réseau, la version installée est dite et rien n'est annoncé.
            var release = try await client.release()
            #expect(!release.current.isEmpty && release.offer == nil && !release.isPushed && release.ok)
            release = try await client.release(now: true)
            #expect(!release.ok && release.offer == nil)
            try await client.skipRelease("9.9.9")
            await #expect(throws: EngineError.self) { try await client.skipRelease("neuf") }
        }
    }

    @Test("Machine sans skill : aucun point")
    func empty() async throws {
        try await withEngine("--empty") { client, _ in
            let s = try await client.state()
            #expect(s.mine.isEmpty && s.points().isEmpty && !s.presentAgents.isEmpty)
        }
    }

    @Test("Le moteur s’arrête quand le tuyau de l’application se ferme")
    func diesWithParent() async throws {
        let home = try await fixture("--empty")
        let p = Process(), life = Pipe(), out = Pipe()
        p.executableURL = try await testNode()
        p.arguments = ["--import", mac.appending(path: "Support/parent-watch.mjs").absoluteString, mac.deletingLastPathComponent().appending(path: "app/server.mjs").path, "--no-open", "--home", home]
        p.environment = ProcessInfo.processInfo.environment.merging(["SA_CATALOG_DATA": "off", "SA_PLUGIN_CLI": "off"]) { $1 }
        p.standardInput = life
        p.standardOutput = out
        try p.run()
        let spoke = OSAllocatedUnfairLock(initialState: false)
        out.fileHandleForReading.readabilityHandler = { handle in
            if handle.availableData.isEmpty { handle.readabilityHandler = nil } else { spoke.withLock { $0 = true } }
        }
        #expect(try await waitUntil { spoke.withLock { $0 } }, "le moteur n’a rien dit")
        try life.fileHandleForWriting.close()
        #expect(try await waitUntil { !p.isRunning }, "le moteur tourne encore")
        if p.isRunning { p.terminate() }
        _ = try await fixture("--remove", home)
    }
}
