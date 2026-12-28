import Foundation
import Testing
@testable import SkillAdvisorKit

/// Ce que l'application promet avant d'écrire : confirmer, garder une copie, ne jamais bloquer.
/// Vrai moteur et dossier jetable, sauf la table des confirmations.
@Suite("Garanties")
struct GuaranteeTests {
    @Test("Confirmation : chaque action dit si elle demande un accord et si elle détruit")
    func confirmations() {
        for action in Action.allCases {
            // Sans `default` : une action ajoutée ne compile pas tant qu'elle n'a pas sa ligne ici.
            let expected: (confirm: Bool, destructive: Bool) = switch action {
            case .disable: (true, false)
            case .uninstall: (true, true)
            case .keepRisk: (false, false)
            case .relink: (true, false)
            case .unlink: (true, true)
            case .align: (true, true)
            case .keepCopy: (false, false)
            case .updateAll: (true, false)
            case .regain: (false, false)
            }
            #expect(action.needsConfirmation == expected.confirm, "\(action)")
            #expect(action.isDestructive == expected.destructive, "\(action)")
            #expect(!action.isDestructive || action.needsConfirmation, "\(action) détruit sans confirmation")
        }
    }

    @Test("Supprimer une sauvegarde n’efface que celle visée")
    func deleteOneBackup() async throws {
        try await withEngine { client, _ in
            let s = try await client.state()
            func row(_ name: String) throws -> Row { try #require(s.mine.first { $0.name == name }) }
            let first = await client.perform(.backupSkills([try row("frontend-design")], label: "Première"))
            let second = await client.perform(.backupSkills([try row("systematic-debugging")], label: "Seconde"))
            #expect(!first.failed && !second.failed, "\(first.text) \(second.text)")
            let before = try #require(second.state).backups
            let target = try #require(before.first { $0.label == "Première" })

            let gone = await client.perform(.deleteBackup(id: target.id, name: target.title))
            #expect(!gone.failed, "\(gone.text)")
            #expect(try #require(gone.state).backups.map(\.id) == before.map(\.id).filter { $0 != target.id })
            // Celle qui reste est entière : son archive s'exporte encore, l'autre non.
            let kept = try #require(before.first { $0.label == "Seconde" })
            #expect(try await !client.export(backup: kept.id).isEmpty)
            await #expect(throws: EngineError.self) { try await client.export(backup: target.id) }
        }
    }

    @Test("Appliquer à un autre agent n’écrase rien sans remplacement, et garde l’ancienne copie avec")
    func applyBackup() async throws {
        try await withEngine { client, home in
            let folder = home + "/autre-agent/skills", own = folder + "/frontend-design"
            let local = "---\nname: frontend-design\ndescription: Version locale.\n---\n\nTexte propre à cet agent.\n"
            try FileManager.default.createDirectory(atPath: own, withIntermediateDirectories: true)
            try local.write(toFile: own + "/SKILL.md", atomically: true, encoding: .utf8)
            func onDisk() throws -> String { try String(contentsOfFile: own + "/SKILL.md", encoding: .utf8) }
            let shared = try String(contentsOfFile: home + "/.agents/skills/frontend-design/SKILL.md", encoding: .utf8)

            let added = await client.perform(.addAgent(name: "Autre agent", folder: folder))
            let agent = try #require(added.state?.agents.first { $0.custom == true }, "\(added.text)")
            // La sauvegarde est prise sur la copie commune, pas sur celle de cet agent.
            let row = try #require(added.state?.mine.first { $0.name == "frontend-design" && $0.isShared })
            let saved = await client.perform(.backupSkills([row], label: "Commune"))
            let backup = try #require(saved.state?.backups.first { $0.label == "Commune" }, "\(saved.text)")

            let skipped = await client.perform(.applySkills(id: backup.id, name: "frontend-design", agents: [agent.id], replace: false, force: []))
            #expect(skipped.text.contains("déjà présent"), "\(skipped.text)")
            #expect(try onDisk() == local)

            let replaced = await client.perform(.applySkills(id: backup.id, name: "frontend-design", agents: [agent.id], replace: true, force: []))
            #expect(!replaced.failed, "\(replaced.text)")
            #expect(try onDisk() == shared)
            let old = try #require(replaced.state?.backups.first { $0.origin == "replace" }, "aucune copie de l’ancienne version")
            // Restaurer par-dessus est refusé : le moteur demande de désinstaller d'abord. L'ancienne version revient ensuite.
            let emptied = await client.perform(.emptyAgent(id: agent.id, name: agent.name, backup: false))
            #expect(!emptied.failed, "\(emptied.text)")
            let back = await client.perform(.restore(ids: [old.id], name: "frontend-design", overLink: false, force: []))
            #expect(!back.failed, "\(back.text)")
            #expect(try onDisk() == local)
        }
    }

    @Test("Mise à jour à risque : retenue sans rien changer, puis forcée avec une sauvegarde à restaurer")
    func riskyUpdate() async throws {
        try await withEngine("--risky-update") { client, home in
            let file = home + "/.agents/skills/outil-exemple/SKILL.md"
            func onDisk() throws -> String { try String(contentsOfFile: file, encoding: .utf8) }
            let before = try onDisk()
            try await client.checkUpdates()
            var found: Row?
            #expect(try await waitUntil {
                found = try await client.state().mine.first { $0.name == "outil-exemple" && $0.hasUpdate }
                return found != nil
            })
            let row = try #require(found)

            let held = await client.perform(.update([row], backup: true))
            #expect(held.failed && held.held == ["outil-exemple"] && held.undo == nil, "\(held.text)")
            #expect(held.text.contains("motif à risque"), "\(held.text)")
            #expect(try onDisk() == before)
            #expect(held.state?.backups.isEmpty == true)

            let forced = await client.perform(.update([row], backup: true, force: true))
            #expect(!forced.failed && forced.held.isEmpty, "\(forced.text)")
            #expect(try onDisk().contains("example.test"))
            #expect(forced.state?.backups.isEmpty == false)
            let back = await client.perform(try #require(forced.undo, "pas de sauvegarde à restaurer").gesture)
            #expect(!back.failed, "\(back.text)")
            #expect(try onDisk() == before)
        }
    }

    @Test("Sauvegarde de serveurs MCP : les valeurs secrètes ne sont écrites que sur demande", arguments: [false, true])
    func serverSecrets(keep: Bool) async throws {
        try await withEngine { client, home in
            let fm = FileManager.default, fake = "faux-secret-pour-essai"
            func files() -> Set<String> { Set(fm.enumerator(atPath: home)?.compactMap { $0 as? String } ?? []) }
            func settings() throws -> String { try String(contentsOfFile: home + "/.claude.json", encoding: .utf8) }
            let ref = ServerRef(name: "github", scope: "global")
            let before = files()

            let saved = await client.perform(.backupServers([ref], secrets: keep))
            #expect(!saved.failed, "\(saved.text)")
            let written = files().subtracting(before).compactMap { try? Data(contentsOf: URL(filePath: home + "/" + $0)) }
            #expect(!written.isEmpty)
            #expect(written.contains { String(decoding: $0, as: UTF8.self).contains(fake) } == keep)
            let backup = try #require(saved.state?.backups.first { $0.family == .mcp })
            #expect(backup.items?.first?.secrets == (keep ? "kept" : "vars"))

            // Et ce qui revient à la restauration suit : la valeur, ou une variable à sa place.
            let removed = await client.perform(.removeServer(ref, backup: false))
            #expect(!removed.failed, "\(removed.text)")
            #expect(try !settings().contains("github-mcp-server"))
            let restored = await client.perform(.restoreServers(ids: [backup.id], name: "github", replace: false))
            #expect(!restored.failed, "\(restored.text)")
            #expect(try settings().contains("github-mcp-server"))
            #expect(try settings().contains(fake) == keep)
        }
    }

    @Test("Retirer un lien cassé : le lien part, la copie commune et les autres liens restent")
    func unlink() async throws {
        try await withEngine { client, home in
            let fm = FileManager.default, link = home + "/.claude/skills/docx", other = home + "/.claude/skills/frontend-design"
            func target(_ path: String) -> String? { try? fm.destinationOfSymbolicLink(atPath: path) }
            let common = home + "/.agents/skills/docx/SKILL.md"
            let content = try String(contentsOfFile: common, encoding: .utf8)
            let broken = try #require(target(link)), working = try #require(target(other))
            let s = try await client.state()
            func row(_ name: String) throws -> Row { try #require(s.mine.first { $0.name == name }) }

            let gone = await client.perform(.repair(.unlink, try row("docx"), agent: "claude-code"))
            #expect(!gone.failed, "\(gone.text)")
            // `fileExists` suit les liens : seul le lien lui-même dit s'il est encore là.
            #expect((try? fm.attributesOfItem(atPath: link)) == nil)
            #expect(try String(contentsOfFile: common, encoding: .utf8) == content)
            #expect(target(other) == working)
            let back = await client.perform(try #require(gone.undo).gesture)
            #expect(!back.failed, "\(back.text)")
            #expect(target(link) == broken)

            // Un lien qui mène à un dossier n'est jamais retiré par ce geste.
            let refused = await client.perform(.repair(.unlink, try row("frontend-design"), agent: "claude-code"))
            #expect(refused.failed, "\(refused.text)")
            #expect(target(other) == working && fm.fileExists(atPath: other + "/SKILL.md"))
        }
    }

    @Test("Racine sans moteur : une erreur qui dit la cause, sans attendre", .timeLimit(.minutes(1)))
    func noServer() async throws {
        try await withHome { home in
            let root = FileManager.default.temporaryDirectory.appending(path: "sa-racine-\(UUID().uuidString)")
            try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
            let engine = Engine()
            let setup = EngineSetup(node: try await testNode(), root: root, guardian: mac.appending(path: "Support/parent-watch.mjs"), home: home, extra: ["SA_CATALOG_DATA": "off", "SA_PLUGIN_CLI": "off"])
            let start = ContinuousClock.now
            let failure = await #expect(throws: EngineError.self) { _ = try await engine.start(setup) {} }
            #expect(ContinuousClock.now - start < .seconds(20))
            #expect(failure?.code == "START")
            #expect(failure?.message.contains("server.mjs") == true, "\(failure?.message ?? "")")
            await engine.stop()
            try FileManager.default.removeItem(at: root)
        }
    }

    @Test("Mauvais jeton : refus 403, et rien n’est écrit", .timeLimit(.minutes(1)))
    func badToken() async throws {
        try await withEngine { client, home in
            let stranger = EngineClient(base: client.base, token: String(repeating: "0", count: 64))
            let read = await #expect(throws: EngineError.self) { _ = try await stranger.state() }
            #expect(read?.code == "forbidden" && read?.message.contains("403") == true, "\(read?.message ?? "")")
            let row = try #require(try await client.state().mine.first { $0.name == "frontend-design" })
            let out = await stranger.perform(.uninstall(row, backup: false))
            #expect(out.failed && out.text.contains("403"), "\(out.text)")
            #expect(FileManager.default.fileExists(atPath: home + "/.agents/skills/frontend-design/SKILL.md"))
        }
    }

    @Test("Moteur arrêté : chaque appel finit en erreur claire", .timeLimit(.minutes(1)))
    func afterStop() async throws {
        try await withHome { home in
            let engine = Engine()
            let setup = EngineSetup(node: try await testNode(), root: mac.deletingLastPathComponent(), guardian: mac.appending(path: "Support/parent-watch.mjs"), home: home, extra: ["SA_CATALOG_DATA": "off", "SA_PLUGIN_CLI": "off"])
            let client = try await engine.start(setup) {}
            _ = try await client.state()
            await engine.stop()
            // `stop` n'attend pas la fin du processus : une dernière demande peut encore passer.
            var failure: EngineError?
            #expect(try await waitUntil {
                do { _ = try await client.state() } catch let error as EngineError { failure = error }
                return failure != nil
            })
            #expect(failure == EngineError.offline, "\(failure?.message ?? "")")
            let out = await client.perform(.setTargets(["claude-code"]))
            #expect(out.failed && out.text == EngineError.offline.message, "\(out.text)")
        }
    }
}

/// Dossier jetable sans moteur lancé d'avance, retiré même si l'essai échoue.
private func withHome(isolation: isolated (any Actor)? = #isolation, _ body: (String) async throws -> Void) async throws {
    let home = try await fixture("--empty")
    do { try await body(home) } catch {
        _ = try? await fixture("--remove", home)
        throw error
    }
    _ = try await fixture("--remove", home)
}
