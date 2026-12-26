import Foundation
import Testing
@testable import SkillAdvisorKit

private func state(_ denied: String, mine: String = "") throws -> MachineState {
    try JSONDecoder().decode(MachineState.self, from: Data(#"{"agents":[{"id":"cursor","name":"Cursor","detected":true}],"mine":[\#(mine)],"backups":[],"denied":[\#(denied)]}"#.utf8))
}

@Suite("Accès aux dossiers et aux disques")
struct AccessTests {
    @Test("Lieu refusé : un seul point, jamais « lien cassé », aucun geste qui retire")
    func deniedPoint() throws {
        let row = #"{"id":"a","name":"loin","path":"/h/.cursor/skills/loin","ag":{"cursor":"denied"},"fix":{}}"#
        let s = try state(#"{"path":"/Volumes/Travail","names":["loin","autre"],"agents":["cursor"]}"#, mine: row)
        let p = s.points()
        #expect(p.map(\.kind) == [.denied])
        #expect(p[0].title == "« Travail » illisible" && p[0].place == "/Volumes/Travail")
        #expect(p[0].text == "2 skills y sont liés. Ils ne sont pas cassés : ne les retirez pas.")
        #expect(p[0].actions == [.regain])
        #expect(!Action.regain.needsConfirmation && !Action.regain.isDestructive)
        #expect(s.mine[0].isUnreadable && !s.mine[0].hasBrokenLink)
    }

    @Test("Projet refusé, dossier sans skill connu, état sans le champ")
    func wording() throws {
        #expect(try state(#"{"path":"/h/Documents/site","names":[],"agents":[],"project":true}"#).points()[0].text == "Le projet ouvert ne se lit plus : ses skills ne sont pas montrés.")
        #expect(try state(#"{"path":"/h/.cursor","names":[],"agents":["cursor"]}"#).points()[0].text == "Les skills rangés ici ne sont pas montrés.")
        #expect(try state(#"{"path":"/Volumes/X","names":["a"],"agents":[]}"#).points()[0].text == "1 skill y est lié. Il n’est pas cassé : ne le retirez pas.")
        let old = try JSONDecoder().decode(MachineState.self, from: Data(#"{"agents":[],"mine":[],"backups":[]}"#.utf8))
        #expect(old.denied.isEmpty)
    }

    private let disk = Volume(path: "/Volumes/Projets", name: "Projets", network: false, size: 2_000_000_000_000)

    @Test("Rien n’est vérifié d’avance : les lieux proposés attendent un clic")
    func untouched() {
        let l = Location.list(volumes: [disk], known: [], home: "/h", denied: [])
        #expect(l.map(\.path) == ["/Volumes/Projets", "/h/Documents", "/h/Desktop"])
        #expect(l.map(\.title) == ["Disque externe « Projets »", "Documents", "Bureau"])
        #expect(l.allSatisfy { $0.status == .new })
    }

    @Test("Accès donné, refusé, perdu, disque débranché, dossier disparu")
    func status() {
        let known = [Known(path: "/Volumes/Projets", access: .ok), Known(path: "/h/Documents", access: .denied), Known(path: "/h/Desktop", access: .ok),
                     Known(path: "/Volumes/Archives", access: .ok), Known(path: "/h/Sites", access: .absent)]
        let l = Location.list(volumes: [disk], known: known, home: "/h", denied: [Denied(path: "/h/Desktop/boutique")])
        let by = Dictionary(uniqueKeysWithValues: l.map { ($0.path, $0.status) })
        #expect(by == ["/Volumes/Projets": .ok, "/h/Documents": .refused, "/h/Desktop": .lost, "/Volumes/Archives": .away, "/h/Sites": .missing])
        #expect(l.first { $0.path == "/h/Sites" }?.title == "Dossier « Sites »")
        // Un lieu refusé que personne n'avait ajouté apparaît aussi. « /Volumes/Pro » n'est pas dans « /Volumes/Projets ».
        let more = Location.list(volumes: [disk], known: [Known(path: "/Volumes/Projets", access: .ok)], home: "/h", denied: [Denied(path: "/Volumes/Pro")])
        #expect(more.first { $0.path == "/Volumes/Projets" }?.status == .ok)
        #expect(more.first { $0.path == "/Volumes/Pro" }?.status == .away)
    }

    @Test("Le disque de démarrage et l’image disque de l’application ne sont pas proposés")
    func volumes() {
        #expect(Volume.mounted().allSatisfy { $0.path.hasPrefix("/Volumes/") })
    }
}

@Suite("Nouveautés")
struct NewsTests {
    private func news() throws -> News {
        try JSONDecoder().decode(News.self, from: Data(#"""
        {"source":"online","since":"2026-12-26","generatedAt":"2027-01-03","updated":{"mcp":2},"gone":[{"k":"plugin","id":"p@m","at":"2027-01-02"},{"k":"skill","id":"a/b/c","at":null}],
         "entries":[{"k":"skill","id":"a/b/n","name":"n","d":"","src":"a/b","note":80,"v":0,"cats":["frontend"],"at":"2027-01-03"},
                    {"k":"mcp","id":"x/y","name":"y","d":"","src":"x","note":60,"v":2,"cats":["devops"],"at":"2027-01-01"},
                    {"k":"plugin","id":"q@m","name":"q","d":"","src":"m","note":50,"v":null,"cats":["ux"],"at":"2027-01-01"}]}
        """#.utf8))
    }

    @Test("Filtre « Pour mes projets », nombre depuis la dernière visite, verdict jamais inventé")
    func filter() throws {
        let n = try news()
        #expect(n.entries(for: .mine, ["frontend"]).map(\.id) == ["skill:a/b/n"])
        // Sans skill installé, aucune préférence à deviner : tout est montré.
        #expect(n.entries(for: .mine, []).count == 3)
        #expect(n.entries(for: .all, ["frontend"]).count == 3 && n.entries(for: .none, []).isEmpty)
        #expect(News.unseen(n.entries, since: "2027-01-02").count == 1 && News.unseen(n.entries, since: nil).count == 3)
        #expect(n.entries.map(\.check.text) == ["Rien de suspect", "Motif à risque", "Non contrôlé"])
    }

    @Test("Les vôtres : départs d’un skill ou d’un plugin installé seulement")
    func gone() throws {
        #expect(try news().gone(skills: ["a/b/c"], plugins: ["autre@m"]).map(\.id) == ["a/b/c"])
        #expect(try news().gone(skills: [], plugins: ["p@m"]).map(\.id) == ["p@m"])
    }

    @Test("Catégories préférées : les plus fréquentes parmi les skills installés")
    func favourites() {
        #expect(News.favourites([["a", "b"], ["a"], ["a", "c"], ["c"]]) == ["a", "c"])
        #expect(News.favourites([["a", "b"]]) == ["a", "b"])
        #expect(News.favourites([]).isEmpty)
    }
}
