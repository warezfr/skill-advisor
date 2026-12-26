import Foundation
import Observation
import SkillAdvisorKit
import SwiftUI

@Observable
final class AppModel {
    static let shared = AppModel()

    enum Phase: Equatable {
        case starting, ready
        /// Le moteur n'a pas démarré : rien n'a pu être touché.
        case failed(String)
        /// Le moteur s'est arrêté en route.
        case stopped(String)
    }

    enum Screen: String, CaseIterable, Identifiable {
        case machine, skills, backups
        var id: Self { self }
        var title: String {
            switch self {
            case .machine: "Ma machine"
            case .skills: "Mes skills"
            case .backups: "Sauvegardes"
            }
        }
        var key: KeyboardShortcut {
            switch self {
            case .machine: KeyboardShortcut("1")
            case .skills: KeyboardShortcut("2")
            case .backups: KeyboardShortcut("3")
            }
        }
    }

    /// Message d'un geste fait hors des cartes (Mes skills, Sauvegardes) ou d'une annulation.
    struct Notice: Equatable {
        var text: String
        var failed = false
        var undo: Undo?
    }

    private(set) var phase = Phase.starting
    private(set) var state = MachineState()
    private(set) var cards: [Card] = []
    /// Échec d'un geste, écrit dans sa carte.
    private(set) var cardErrors: [String: Notice] = [:]
    private(set) var busy: (key: String, text: String)?
    private(set) var history = MoodHistory()
    /// Augmente à chaque point réglé : la mascotte saute.
    private(set) var cheers = 0
    var notice: Notice?
    var screen = Screen.machine
    /// Skill ouvert dans « Mes skills ».
    var openSkill: String?

    /// Démarrage ou geste en cours : l'application l'attend avant de quitter.
    @ObservationIgnored private(set) var work: Task<Void, Never>?
    /// Relecture silencieuse en cours.
    @ObservationIgnored private var reading: Task<Void, Never>?
    @ObservationIgnored private let engine = Engine()
    @ObservationIgnored private var client: EngineClient?
    @ObservationIgnored private var held: Set<String> = []
    @ObservationIgnored private var lastRead = Date.distantPast

    // MARK: Ce que la mascotte montre

    /// Points encore à voir. Une simple information ne la rend pas triste.
    var pending: Int { open.count }
    private var open: [Point] {
        cards.compactMap { if case .point(let p) = $0, p.level != .info { p } else { nil } }
    }

    var mood: Mood {
        switch phase {
        case .starting: .thinking
        case .failed, .stopped: .worried
        case .ready: busy != nil ? .thinking : Mood(pending: pending)
        }
    }

    var speech: String {
        switch phase {
        case .starting: return "Je regarde votre machine…"
        case .failed: return "Je n’arrive pas à démarrer."
        case .stopped: return "J’ai perdu le fil."
        case .ready: break
        }
        if state.presentAgents.isEmpty && state.mine.isEmpty { return "Je ne trouve aucun agent ici." }
        if state.mine.isEmpty { return "Rien à surveiller ici." }
        let risky = open.count { $0.level == .bad }, other = open.count - risky
        switch (risky, other) {
        case (0, 0): return "Tout est en ordre.\nOn construit quoi ?"
        case (0, 1), (1, 0): return risky == 1 ? "J’ai trouvé un skill louche." : "Plus qu’un, et je respire."
        // « Mieux ! » se mérite : seulement après un point réglé.
        case (0, 2) where cheers > 0: return "Encore deux petites choses."
        case (0, let n): return cheers > 0 ? "Mieux ! Il en reste \(n.spelled)." : "J’ai trouvé \(n.spelled) petites choses."
        case (1, 1): return "J’ai trouvé un skill louche et une bricole."
        case (1, let n): return "J’ai trouvé un skill louche et \(n.spelled) bricoles."
        case (let r, 0): return "J’ai trouvé \(r.spelled) skills louches."
        case (let r, let n): return "J’ai trouvé \(r.spelled) skills louches et \(n.spelled) \(n == 1 ? "bricole" : "bricoles")."
        }
    }

    // MARK: Démarrage

    func launch() {
        guard work == nil else { return }
        phase = .starting
        work = Task {
            defer { work = nil }
            do {
                let client = try await engine.start(try await setup()) {
                    Task { @MainActor in self.engineStopped() }
                }
                self.client = client
                apply(try await client.state(), fresh: true)
                phase = .ready
            } catch {
                await engine.stop()
                phase = .failed((error as? EngineError)?.message ?? "Le moteur de Skill Advisor n’a pas démarré.")
            }
        }
    }

    private func setup() async throws -> EngineSetup {
        let env = ProcessInfo.processInfo.environment
        let home = env["SA_HOME"].flatMap { $0.isEmpty ? nil : $0 }
        #if DEBUG
        // Une version de développement n'ouvre jamais le vrai dossier personnel.
        guard home != nil else {
            throw EngineError(code: "DEBUG", message: "Version de développement : indiquez un dossier d’essai dans SA_HOME.")
        }
        #endif
        guard let resources = Bundle.main.resourceURL else { throw EngineError(code: "START", message: "Application incomplète. Téléchargez-la à nouveau.") }
        let node = try await NodeFinder.find(bundled: resources.appending(path: "node/bin/node"))
        return EngineSetup(node: node, root: resources.appending(path: "engine"), guardian: resources.appending(path: "parent-watch.mjs"), home: home)
    }

    private func engineStopped() {
        guard phase == .ready else { return }
        client = nil
        phase = .stopped(busy == nil ? "Le moteur de Skill Advisor s’est arrêté." : "Le moteur de Skill Advisor s’est arrêté pendant une opération. Elle est peut-être incomplète.")
    }

    // MARK: Lecture

    func refresh() {
        guard phase == .ready else { launch(); return }
        run(key: "refresh", "Je regarde votre machine…") { client in
            self.apply(try await client.state(), fresh: true)
        }
    }

    func checkUpdates() {
        run(key: "updates", "Je cherche des mises à jour…") { client in
            try await client.checkUpdates()
            // Le moteur enregistre le résultat juste après avoir répondu.
            try await Task.sleep(for: .milliseconds(400))
            self.apply(try await client.state(), fresh: true)
            if !self.state.mine.contains(where: \.hasUpdate) { self.notice = Notice(text: "Aucune mise à jour trouvée.") }
        }
    }

    /// Retour sur l'application : l'état est relu en silence, au plus toutes les cinq secondes.
    func refreshIfStale() {
        guard phase == .ready, work == nil, reading == nil, let client, Date.now.timeIntervalSince(lastRead) > 5 else { return }
        reading = Task {
            defer { reading = nil }
            if let new = try? await client.state() { apply(new, fresh: false) }
        }
    }

    private func apply(_ new: MachineState, fresh: Bool, solving solved: Card.Solved? = nil) {
        lastRead = .now
        state = new
        let points = new.points(held: held)
        cards = (fresh ? [] : cards).merged(with: points, solving: solved)
        cardErrors = fresh ? [:] : cardErrors.filter { key, _ in cards.contains { $0.id == key } }
        history.record(points.count { $0.level != .info })
    }

    // MARK: Gestes

    /// `card` : la carte d'où part le geste. Son résultat s'écrit alors dans la carte.
    func perform(_ gesture: MachineGesture, card: Card? = nil) {
        run(key: card?.id ?? "screen", gesture.progress) { client in
            var out = await client.perform(gesture)
            if card == nil, let name = gesture.subject, !out.failed { out.text = "\(name) : " + out.text.prefix(1).lowercased() + out.text.dropFirst() }
            self.held.formUnion(out.held)
            let undoing = if case .solved = card { true } else { false }
            withAnimation(.spring(duration: 0.5, bounce: 0.3)) {
                // Dans la même mise à jour que le résultat : une carte créée ici ne doit jamais naître « en attente ».
                self.busy = nil
                self.finish(out, card: card, undoing: undoing)
            }
        }
    }

    private func finish(_ out: Outcome, card: Card?, undoing: Bool) {
        let notice = Notice(text: out.text, failed: out.failed, undo: out.undo)
        guard let card else {
            if let state = out.state { apply(state, fresh: false) }
            self.notice = notice
            return
        }
        if undoing {
            if let state = out.state { apply(state, fresh: false) }
            // Le point est revenu à la place de la carte cochée. S'il n'existe plus, la carte s'en va.
            if !out.failed { cards.removeAll { $0 == card } }
            self.notice = notice
            return
        }
        guard case .point(let point) = card else { return }
        if out.failed {
            if let state = out.state { apply(state, fresh: false) }
            cardErrors[card.id] = notice
        } else if let state = out.state {
            cardErrors[card.id] = nil
            apply(state, fresh: false, solving: Card.Solved(id: point.id, title: point.title, text: out.text, undo: out.undo))
            cheers += 1
        }
    }

    private func run(key: String, _ text: String, _ body: @escaping (EngineClient) async throws -> Void) {
        guard phase == .ready, busy == nil, let client else { return }
        // Le geste passe après la relecture en cours : elle n'effacera pas son résultat.
        let before = reading
        busy = (key, text)
        notice = nil
        work = Task {
            await before?.value
            defer { busy = nil; work = nil }
            do { try await body(client) } catch {
                notice = Notice(text: (error as? EngineError)?.message ?? "Opération interrompue.", failed: true)
            }
        }
    }

    func show(_ row: Row) {
        openSkill = row.id
        screen = .skills
    }
}

/// Humeur de la mascotte.
enum Mood: Int {
    case happy, relieved, neutral, sad, worried, thinking
    init(pending: Int) { self = [.happy, .relieved, .neutral, .sad][min(pending, 3)]; if pending > 3 { self = .worried } }

    var spoken: String {
        switch self {
        case .happy: "contente"
        case .relieved: "presque contente"
        case .neutral: "neutre"
        case .sad: "un peu triste"
        case .worried: "inquiète"
        case .thinking: "elle réfléchit"
        }
    }
}

/// Nombre de points par jour, noté à chaque lecture. Un jour sans lecture reste vide : rien n'est inventé.
struct MoodHistory {
    private let key: String
    private(set) var days: [String: Int]

    init(home: String? = ProcessInfo.processInfo.environment["SA_HOME"]) {
        // Un dossier d'essai ne se mélange pas à la vraie machine.
        key = home.map { "history " + $0 } ?? "history"
        days = UserDefaults.standard.dictionary(forKey: key) as? [String: Int] ?? [:]
    }

    static func name(_ date: Date) -> String { date.formatted(.iso8601.year().month().day().dateSeparator(.dash)) }

    mutating func record(_ count: Int, on date: Date = .now) {
        days[Self.name(date)] = count
        let recent = Set((0..<30).compactMap { Calendar.current.date(byAdding: .day, value: -$0, to: date) }.map(Self.name))
        days = days.filter { recent.contains($0.key) }
        UserDefaults.standard.set(days, forKey: key)
    }

    /// Les sept derniers jours, aujourd'hui à droite.
    var week: [(name: String, date: Date, count: Int?)] {
        (0..<7).reversed().compactMap { Calendar.current.date(byAdding: .day, value: -$0, to: .now) }.map { (Self.name($0), $0, days[Self.name($0)]) }
    }
}

extension Int {
    /// « deux », « trois »… en toutes lettres jusqu'à seize, puis en chiffres.
    var spelled: String {
        let words = ["zéro", "une", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize"]
        return words.indices.contains(self) ? words[self] : String(self)
    }
}
