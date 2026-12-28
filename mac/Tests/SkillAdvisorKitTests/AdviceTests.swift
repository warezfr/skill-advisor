import Foundation
import Testing
@testable import SkillAdvisorKit

@Suite("Conseil")
struct AdviceTests {
    private func advisor() throws -> Advisor { try Advisor(folder: mac.deletingLastPathComponent().appending(path: "prototype/src")) }

    @Test("Les scénarios, objectifs et questions de l’interface web sont tous là")
    func book() async throws {
        let b = try await advisor().book()
        #expect(b.scenarios.count >= 112 && b.families.count == 16 && b.goals.count >= 16)
        #expect(b.families.reduce(0) { $0 + $1.count } == b.scenarios.count)
        let goals = Dictionary(uniqueKeysWithValues: b.goals.map { ($0.id, $0) })
        #expect(b.groups.flatMap(\.goals).allSatisfy { goals[$0] != nil })
        // Chaque réponse d'un scénario existe parmi les options de son objectif.
        for s in b.scenarios {
            for (q, values) in s.answers {
                let question = try #require(goals[s.goal]?.questions.first { $0.id == q }, "\(s.id) : \(q)")
                #expect(values.allSatisfy { v in question.options.contains { $0.id == v } }, "\(s.id) : \(q)")
            }
        }
    }

    @Test("« landing page » mène au bon scénario et à une présélection prudente")
    func landing() async throws {
        let a = try advisor(), b = try await a.book()
        let found = try await a.scenarios(matching: "landing page")
        #expect(found.first == "landing-page")
        let s = try #require(b.scenarios.first { $0.id == "landing-page" })
        let r = try await a.advice(goal: s.goal, answers: s.answers, scenario: s.id, installed: [], limit: 12)
        #expect(r.skills.count == 12 && r.total > 12 && (1..<r.total).contains(r.own) && !r.dropped && !r.servers.isEmpty)
        #expect((1...3).contains(r.preselected.count))
        let first = try #require(r.preselected.first)
        // Déjà installé : plus jamais coché d'avance.
        let again = try await a.advice(goal: s.goal, answers: s.answers, scenario: s.id, installed: [first], limit: 12)
        #expect(!again.preselected.contains(first))
    }

    @Test("Recherche : mots, filtres et tris, et une saisie n’est jamais exécutée")
    func search() async throws {
        let a = try advisor()
        var q = SearchQuery()
        q.text = "frontend design"
        let r = try await a.search(q, limit: 20)
        #expect(r.rows.contains { $0.id == "anthropics/skills/frontend-design" })
        q.warnings = .none; q.official = true; q.minimum = 100_000; q.sort = .installs; q.text = ""
        let strict = try await a.search(q, limit: 50)
        #expect(!strict.rows.isEmpty && strict.rows.allSatisfy { $0.official && $0.warn == 0 && $0.installs >= 100_000 })
        #expect(strict.rows.map(\.installs) == strict.rows.map(\.installs).sorted(by: >))
        q = SearchQuery(); q.text = "\"}); SA = null; //"
        #expect(try await a.search(q, limit: 5).total == 0)
        let report = try #require(try await a.report("anthropics/skills/frontend-design"))
        #expect(report.score?.parts.count == 4 && !report.audits.isEmpty)
        #expect(try await a.report("inconnu/inconnu/inconnu") == nil)
    }
}
