import Foundation
import Testing
@testable import SkillAdvisorKit

/// Un état fabriqué à partir de JSON : le même chemin que les réponses du moteur.
private func state(_ rows: String...) throws -> MachineState {
    let json = """
    {"version":"1","agents":[{"id":"claude-code","name":"Claude Code","detected":true},{"id":"zed","name":"Zed","detected":false}],"mine":[\(rows.joined(separator: ","))],"backups":[]}
    """
    return try JSONDecoder().decode(MachineState.self, from: Data(json.utf8))
}
private let hash = String(repeating: "a", count: 64)

@Suite("Points à voir")
struct PointsTests {
    @Test("Skill sain, désactivé ou déjà relu : aucun point")
    func quiet() throws {
        let s = try state(
            #"{"id":"a","name":"sain","path":"/h/.agents/skills/sain","ag":{"claude-code":"ok"},"warn":0}"#,
            #"{"id":"b","name":"éteint","path":"/h/éteint","warn":2,"on":false}"#,
            #"{"id":"c","name":"relu","path":"/h/relu","warn":2,"reviewed":{"risk":true}}"#,
            #"{"id":"d","name":"gardé","path":"/h/gardé","ag":{"claude-code":"div"},"reviewed":{"copy":["claude-code"]}}"#)
        #expect(s.points().isEmpty)
    }

    @Test("Le plus grave passe devant")
    func order() throws {
        let s = try state(
            #"{"id":"a","name":"maj","path":"/h/maj","st":"maj"}"#,
            #"{"id":"b","name":"lien","path":"/h/lien","ag":{"claude-code":"ko"},"fix":{"claude-code":"unlink"}}"#,
            #"{"id":"c","name":"risque","path":"/h/risque","warn":2,"mark":{"risk":"\#(hash)"}}"#)
        #expect(s.points().map(\.kind) == [.risk, .link, .updates])
        #expect(s.points().map(\.actions) == [[.disable, .uninstall, .keepRisk], [.unlink], [.updateAll]])
    }

    @Test("Sans empreinte, ni « Relu » ni « Garder cette copie »")
    func noMark() throws {
        let s = try state(
            #"{"id":"a","name":"r","path":"/h/r","warn":2,"mark":{"risk":null}}"#,
            #"{"id":"b","name":"c","path":"/h/c","ag":{"claude-code":"div"},"mark":{"copy":{"claude-code":null}}}"#)
        #expect(s.points().map(\.actions) == [[.disable, .uninstall], [.align]])
    }

    @Test("Copie différente à risque : jamais gardée en un clic, et un seul point")
    func riskyCopy() throws {
        let s = try state(#"{"id":"a","name":"x","path":"/h/x","warn":2,"ag":{"claude-code":"div"},"risks":[{"agent":"claude-code"}],"mark":{"copy":{"claude-code":"\#(hash)"}}}"#)
        let points = s.points()
        #expect(points.map(\.kind) == [.copy])
        #expect(points[0].actions == [.align, .disable, .uninstall])
    }

    @Test("Projet, plugin, homonyme, lien étranger : une phrase, aucun bouton", arguments: [
        #"{"id":"a","name":"x","path":"/h/x","warn":2,"scope":"project"}"#,
        #"{"id":"a","name":"x","path":"/h/x","warn":2,"kind":"plugin"}"#,
        #"{"id":"a","name":"x","path":"/h/x","warn":2,"ambiguous":true}"#,
        #"{"id":"a","name":"x","path":"/h/x","ag":{"claude-code":"ko"},"fix":{}}"#,
    ])
    func readOnly(row: String) throws {
        let p = try #require(try state(row).points().first)
        #expect(p.actions.isEmpty)
        #expect(p.note != nil)
    }

    @Test("Mises à jour groupées : version gardée, homonyme et version retenue restent de côté")
    func grouped() throws {
        let s = try state(
            #"{"id":"a","name":"a","path":"/h/a","st":"maj"}"#,
            #"{"id":"b","name":"b","path":"/h/b","st":"maj","reviewed":{"update":"\#(hash)"}}"#,
            #"{"id":"c","name":"c","path":"/h/c","st":"maj","ambiguous":true}"#,
            #"{"id":"d","name":"d","path":"/h/d","st":"maj"}"#)
        #expect(s.groupedUpdates(held: ["d"]).map(\.name) == ["a"])
        let points = s.points(held: ["d"])
        #expect(points.map(\.kind) == [.held, .updates])
        #expect(points[1].text.contains("2 autres sont laissées de côté"))
    }

    @Test("Nom de dossier : espaces et accents acceptés, réparation plus stricte, noms dangereux refusés")
    func folders() throws {
        let rows = try state(#"{"id":"a","name":"n","path":"/h/Mes notes é/"}"#, #"{"id":"b","name":"n","path":"/h/.caché"}"#, #"{"id":"c","name":"n","path":"/h/a\u202eb"}"#).mine
        #expect(rows.map(\.folder) == ["Mes notes é", nil, nil])
        #expect(rows[0].strictFolder == nil)
    }

    @Test("Désactiver ne change pas l’identité d’un skill ; deux homonymes restent distincts")
    func identity() throws {
        let rows = try state(#"{"id":"a","name":"a","path":"/h/.agents/skills/a"}"#, #"{"id":"a","name":"a","path":"/h/.skill-advisor/disabled/universal/a","on":false}"#,
                             #"{"id":"t","name":"t","path":"/h/x/t","ambiguous":true}"#, #"{"id":"t","name":"t","path":"/h/y/t","ambiguous":true}"#).mine
        #expect(rows[0].id == rows[1].id)
        #expect(rows[2].id != rows[3].id)
    }

    @Test("Une carte réglée garde sa place, puis redevient un point si le geste est annulé")
    func cards() throws {
        let s = try state(#"{"id":"a","name":"a","path":"/h/a","warn":2}"#, #"{"id":"b","name":"b","path":"/h/b","warn":2}"#)
        let all = s.points()
        let start = [Card]().merged(with: all)
        let solved = Card.Solved(id: all[0].id, title: "a", text: "Désactivé.", undo: nil)
        let after = start.merged(with: [all[1]], solving: solved)
        #expect(after == [.solved(solved), .point(all[1])])
        #expect(after.merged(with: [all[1]]) == after)
        #expect(after.merged(with: all) == start)
    }
}

@Suite("Node.js")
struct NodeTests {
    @Test("Description coupée par le catalogue : jamais au milieu d’un mot")
    func wholeWords() {
        let cut = String(repeating: "mot ", count: 45) + "seulement ce qu"
        #expect(cut.wholeWords.hasSuffix("mot seulement ce…"))
        #expect("Court, sans point".wholeWords == "Court, sans point")
        let whole = String(repeating: "mot ", count: 45) + "fini."
        #expect(whole.wholeWords == whole)
    }

    @Test("Version minimale", arguments: [("v22.20.0", true), ("v26.1.0", true), ("v22.19.9", false), ("v9.99.99", false), ("bizarre", false)])
    func versions(text: String, ok: Bool) { #expect(NodeFinder.isRecent(text) == ok) }

    @Test("PATH complété, sans doublon ; NODE_OPTIONS retiré")
    func path() {
        let env = Engine.environment(node: URL(filePath: "/opt/x/node"), base: ["PATH": "/usr/bin:/bin", "HOME": "/h", "NODE_OPTIONS": "--inspect"])
        #expect(env["PATH"] == "/usr/bin:/bin:/opt/x:/opt/homebrew/bin:/usr/local/bin:/h/.local/bin:/usr/sbin:/sbin")
        #expect(env["NODE_OPTIONS"] == nil)
    }
}
