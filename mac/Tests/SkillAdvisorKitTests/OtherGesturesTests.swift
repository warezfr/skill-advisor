import Foundation
import Testing
@testable import SkillAdvisorKit

/// Serveurs MCP, plugins, agents, projet et sauvegardes, sur le vrai moteur et un dossier jetable.
@Suite("Autres écrans, moteur réel")
struct OtherGesturesTests {
    @Test("Serveurs MCP : désactiver, réactiver, retirer, restaurer, copier vers un autre agent")
    func servers() async throws {
        try await withEngine { client, home in
            var s = try await client.state()
            #expect(s.mcp.list.map(\.name).sorted() == ["exa", "github", "playwright"])
            let github = try #require(s.mcp.list.first { $0.name == "github" })
            #expect(github.differs == true && github.secrets == 1)
            // Aucune valeur secrète n'arrive jusqu'à l'application.
            #expect(!github.env!.values.joined().contains("faux-secret"))
            let settings = home + "/.claude.json"
            func onDisk() throws -> String { try String(contentsOfFile: settings, encoding: .utf8) }

            let off = await client.perform(.switchServer(ServerRef(name: "exa", scope: "global"), on: false))
            #expect(!off.failed, "\(off.text)")
            #expect(try !onDisk().contains("mcp.exa.ai"))
            let on = await client.perform(try #require(off.undo).gesture)
            #expect(!on.failed, "\(on.text)")
            #expect(try onDisk().contains("mcp.exa.ai"))

            let gone = await client.perform(.removeServer(ServerRef(name: "github", scope: "global"), backup: true))
            #expect(!gone.failed, "\(gone.text)")
            #expect(try !onDisk().contains("github-mcp-server"))
            let back = await client.perform(try #require(gone.undo).gesture)
            #expect(!back.failed, "\(back.text)")
            s = try #require(back.state)
            #expect(s.mcp.list.contains { $0.name == "github" })

            let saved = await client.perform(.backupServers([ServerRef(name: "exa", scope: "global")], secrets: false))
            #expect(!saved.failed, "\(saved.text)")
            let backup = try #require(saved.state?.backups.first { $0.family == .mcp && $0.names == ["exa"] })
            let copied = await client.perform(.applyServers(id: backup.id, name: "exa", agents: ["codex"], replace: false))
            #expect(!copied.failed, "\(copied.text)")
            #expect(copied.state?.mcp.list.first { $0.name == "exa" }?.ag?["codex"] != nil)
        }
    }

    @Test("Installer un serveur du catalogue : la valeur saisie va dans les réglages, pas dans la réponse affichée")
    func installServer() async throws {
        try await withEngine { client, home in
            let entry = try #require(try await client.mcpCatalog().servers.first { $0.install.type == "npm" && $0.variables.contains { $0.secret == true } })
            let secret = try #require(entry.variables.first { $0.secret == true })
            let r = try await client.install(McpOrder(id: entry.id, agents: ["claude-code"], values: [secret.name: "faux-secret-saisi"]))
            #expect(r.done, "\(r.text)")
            #expect(!r.text.contains("faux-secret-saisi"))
            #expect(try String(contentsOfFile: home + "/.claude.json", encoding: .utf8).contains("faux-secret-saisi"))
            let twice = try await client.install(McpOrder(id: entry.id, agents: ["claude-code"]))
            #expect(twice.isPresent, "\(twice.text)")
        }
    }

    @Test("Agents, projet, sélection de skills et plugins")
    func agentsAndProject() async throws {
        try await withEngine { client, home in
            let folder = home + "/mon-agent/skills", project = home + "/projet"
            for d in [folder, project] { try FileManager.default.createDirectory(atPath: d, withIntermediateDirectories: true) }
            let added = await client.perform(.addAgent(name: "Mon agent", folder: folder))
            #expect(!added.failed, "\(added.text)")
            let mine = try #require(added.state?.agents.first { $0.custom == true })
            let removed = await client.perform(.removeAgent(id: mine.id, name: mine.name))
            #expect(!removed.failed && removed.state?.agents.contains { $0.custom == true } == false, "\(removed.text)")

            let hidden = await client.perform(.showAgent(id: "gemini-cli", name: "Gemini CLI", shown: false))
            #expect(hidden.state?.agents.first { $0.id == "gemini-cli" }?.hidden == true, "\(hidden.text)")
            let shown = await client.perform(try #require(hidden.undo).gesture)
            #expect(shown.state?.agents.first { $0.id == "gemini-cli" }?.hidden != true)
            let targets = await client.perform(.setTargets(["claude-code"]))
            #expect(targets.state?.agents.filter { $0.target == true }.map(\.id) == ["claude-code"], "\(targets.text)")
            // Cursor, Codex et Gemini lisent le même dossier : ils passent ensemble, et la dernière cible ne s'éteint pas.
            let only = try #require(targets.state), cursor = try #require(only.agents.first { $0.id == "cursor" }), claude = try #require(only.agents.first { $0.id == "claude-code" })
            let joined = try #require(only.targets(switching: cursor, on: true))
            #expect(Set(joined).isSuperset(of: ["claude-code", "cursor", "codex", "gemini-cli"]))
            #expect(only.targets(switching: claude, on: false) == nil)
            let both = await client.perform(.setTargets(joined))
            #expect(try #require(both.state).targets(switching: cursor, on: false) == ["claude-code"])

            // Cursor lit le dossier partagé : le vider toucherait d'autres agents, le moteur refuse.
            #expect(await client.perform(.emptyAgent(id: "cursor", name: "Cursor", backup: true)).failed)
            let emptied = await client.perform(.emptyAgent(id: "claude-code", name: "Claude Code", backup: true))
            #expect(!emptied.failed, "\(emptied.text)")
            let shared = try #require(emptied.state).mine.filter { $0.isWritable && $0.isOn && $0.isShared }
            #expect(shared.count > 2)
            let cleared = await client.perform(.emptyShared(shared, backup: true))
            #expect(!cleared.failed && cleared.state?.mine.contains { $0.isOn && $0.isShared } == false, "\(cleared.text)")
            // Un motif à risque ne revient pas tout seul : le reste, si.
            let returned = await client.perform(try #require(cleared.undo).gesture)
            #expect(returned.failed && returned.undo?.label == "Restaurer malgré tout", "\(returned.text)")
            let all = await client.perform(try #require(returned.undo).gesture)
            #expect(!all.failed, "\(all.text)")

            let open = await client.perform(.openProject(project))
            #expect(!open.failed && open.state?.project != nil, "\(open.text)")
            #expect(await client.perform(.openProject(nil)).state?.project == nil)

            let s = try await client.state(), pair = s.mine.filter { ["pdf", "docx"].contains($0.name) }
            #expect(pair.count == 2)
            let off = await client.perform(.disableAll(pair))
            #expect(off.state?.mine.count { !$0.isOn } == 2, "\(off.text)")
            let on = await client.perform(try #require(off.undo).gesture)
            #expect(on.state?.mine.allSatisfy(\.isOn) == true, "\(on.text)")
            let gone = await client.perform(.uninstallAll(pair, backup: true))
            #expect(gone.state?.mine.contains { pair.map(\.name).contains($0.name) } == false, "\(gone.text)")

            #expect(s.plugins.list.count == 3)
            let plugin = try #require(s.plugins.list.first { $0.name == "hookify" })
            #expect(s.plugins.verbs(for: plugin) == [.enable, .disable, .update, .uninstall] && plugin.contents?.hooks == ["PreToolUse", "Stop"])
            #expect(try await client.pluginCatalog().plugins.count > 100)
        }
    }

    @Test("Mise à jour : aperçu, garder sa version, et l’annuler")
    func preview() async throws {
        try await withEngine { client, _ in
            try await client.checkUpdates()
            var s = try await client.state()
            for _ in 0..<20 where !s.mine.contains(where: \.hasUpdate) { try await Task.sleep(for: .milliseconds(100)); s = try await client.state() }
            let pdf = try #require(s.mine.first { $0.name == "pdf" })
            let p = try await client.preview(update: "pdf")
            #expect(p.files.map(\.path) == ["SKILL.md"] && p.files[0].added?.count == 1 && !p.isRisky)
            let kept = await client.perform(.keepVersion(pdf, hash: try #require(p.hash)))
            #expect(!kept.failed, "\(kept.text)")
            #expect(kept.state?.points().contains { $0.kind == .updates } == false)
            let back = await client.perform(try #require(kept.undo).gesture)
            #expect(back.state?.points().contains { $0.kind == .updates } == true, "\(back.text)")
        }
    }

    @Test("Sauvegarde complète : créer, exporter, importer, prévisualiser, restaurer ailleurs")
    func machineBackup() async throws {
        var archive = Data()
        try await withEngine { client, _ in
            let made = await client.perform(.backupMachine(label: "Tout", parts: ["settings", "skills", "mcp", "plugins"], secrets: false))
            #expect(!made.failed, "\(made.text)")
            let b = try #require(made.state?.backups.first { $0.family == .config })
            #expect(b.parts?.skills?.count == 8 && b.parts?.mcp?.count == 3 && b.parts?.plugins?.count == 3)
            archive = try await client.export(backup: b.id)
        }
        #expect(archive.count > 500 && !String(decoding: archive, as: UTF8.self).contains("faux-secret"))
        let file = FileManager.default.temporaryDirectory.appending(path: "sa-test-\(UUID().uuidString).tgz")
        try archive.write(to: file)
        defer { try? FileManager.default.removeItem(at: file) }
        try await withEngine("--empty") { client, home in
            let read = await client.perform(.importBackup(file))
            #expect(!read.failed, "\(read.text)")
            let b = try #require(read.state?.backups.first { $0.family == .config })
            let p = try await client.preview(config: b.id)
            #expect(p.skills?.count == 8 && p.risky == ["risky-installer"] && p.plugins?.count == 3)
            let done = try await client.restore(config: b.id, replace: false, force: [])
            #expect(!done.failed, "\(done.text)")
            #expect(done.text.contains("risky-installer") && done.state?.mine.contains { $0.name == "risky-installer" } == false)
            #expect(done.state?.mine.contains { $0.name == "pdf" } == true)
        }
    }

    @Test("Installer un skill : un nom déjà pris attend une décision, un motif à risque est retenu")
    func fates() {
        let a = SkillOrder(id: "x/y/a", source: "x/y", name: "a"), b = SkillOrder(id: "x/y/b", source: "x/y", name: "b"), c = SkillOrder(id: "x/y/c", source: "x/y", name: "c")
        let r = try! JSONDecoder().decode(InstallReply.self, from: Data(#"{"installed":["a"],"held":[{"name":"b","verdict":"rouge","findings":[{"label":"curl vers sh"}]}],"conflicts":[{"name":"c","kind":"manual","src":null}],"skipped":[],"failed":[]}"#.utf8))
        let f = r.fates(of: [a, b, c])
        #expect(f["x/y/a"] == .installed && f["x/y/c"] == .conflict("copie faite à la main"))
        if case .held(let v, let findings) = f["x/y/b"] { #expect(v == .risk && findings.count == 1) } else { Issue.record("b devrait être retenu") }
    }
}
