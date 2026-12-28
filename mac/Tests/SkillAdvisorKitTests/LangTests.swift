import Foundation
import Testing
@testable import SkillAdvisorKit

// La langue en cours est commune à tout le programme : ces tests passent la leur, sans jamais la changer.
@Suite("Langue") struct LangTests {
    @Test("une phrase garde ses valeurs dans les deux langues")
    func phrase() {
        let name = "pdf", p: Phrase = "Installation de \(name)…"
        #expect(p.text(in: .fr) == "Installation de pdf…")
        #expect(p.text(in: .en) == "Installing pdf…")
        // Une valeur n'est jamais relue comme un repère.
        let odd: Phrase = "Installation de \("{0} {1}")…"
        #expect(odd.text(in: .en) == "Installing {0} {1}…")
    }

    @Test("sans anglais, le français reste ; la précision n'est jamais montrée")
    func missing() {
        #expect(Phrase(stringLiteral: "Texte inconnu").text(in: .en) == "Texte inconnu")
        let undo: Phrase = "Annuler¦défaire"
        #expect(undo.text(in: .fr) == "Annuler" && undo.text(in: .en) == "Undo")
    }

    @Test("langue du Mac, pluriels et nombres")
    func choice() {
        #expect(["fr-CA", "FR", "en-US", "de-DE", nil].map(Lang.of) == [.fr, .fr, .en, .en, .en])
        #expect([0, 1, 2].map(Lang.fr.many) == [false, false, true])
        #expect([0, 1, 2].map(Lang.en.many) == [true, false, true])
        #expect(1234567.formatted(.number.locale(Lang.en.locale)) == "1,234,567")
    }

    @Test("le conseil : textes anglais, mêmes propositions dans le même ordre")
    func advice() async throws {
        let folder = mac.deletingLastPathComponent().appending(path: "prototype/src")
        let fr = try Advisor(folder: folder, lang: .fr), en = try Advisor(folder: folder, lang: .en)
        let books = (try await fr.book(), try await en.book())
        #expect(books.0.goals.map(\.id) == books.1.goals.map(\.id))
        #expect(books.0.goals.map(\.title) != books.1.goals.map(\.title))
        #expect(books.0.categories.map(\.label) != books.1.categories.map(\.label))
        let s = try #require(books.0.scenarios.first { $0.id == "landing-page" })
        let a = try await fr.advice(goal: s.goal, answers: s.answers, scenario: s.id, installed: [], limit: 40)
        let b = try await en.advice(goal: s.goal, answers: s.answers, scenario: s.id, installed: [], limit: 40)
        #expect(a.skills.map(\.id) == b.skills.map(\.id) && a.preselected == b.preselected && a.own == b.own)
        #expect(a.skills.compactMap(\.weak) != b.skills.compactMap(\.weak))
    }
}
