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
        case machine, advice, search, skills, mcp, plugins, agents, backups, settings, news
        /// « Nouveautés » s'ouvre depuis « Ma machine » : le dock garde neuf écrans, ⌘1 à ⌘9.
        static let docked = allCases.filter { $0 != .news }
        var id: Self { self }
        var title: String {
            switch self {
            case .machine: tr("Ma machine")
            case .advice: tr("Conseil")
            case .search: tr("Recherche")
            case .skills: tr("Mes skills")
            case .mcp: tr("Serveurs MCP")
            case .plugins: tr("Plugins")
            case .agents: tr("Agents")
            case .backups: tr("Sauvegardes")
            case .settings: tr("Réglages")
            case .news: tr("Nouveautés")
            }
        }
        /// Nom court, sous l'icône du dock.
        var short: String {
            switch self {
            case .machine: tr("Machine")
            case .skills: tr("Skills")
            case .mcp: "MCP"
            case .backups: tr("Sauvegardes")
            default: title
            }
        }
        var symbol: String {
            switch self {
            case .machine: "house"
            case .advice: "lightbulb"
            case .search: "magnifyingglass"
            case .skills: "square.stack.3d.up"
            case .mcp: "server.rack"
            case .plugins: "powerplug"
            case .agents: "cpu"
            case .backups: "archivebox"
            case .settings: "slider.horizontal.3"
            case .news: "sparkles"
            }
        }
        var key: KeyboardShortcut { KeyboardShortcut(KeyEquivalent(Character(String(Self.allCases.firstIndex(of: self)! + 1)))) }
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
    /// Augmente à chaque point réglé : la mascotte saute.
    private(set) var cheers = 0
    var notice: Notice?
    /// Le message du dernier geste ne suit pas d'un écran à l'autre.
    /// « Mes skills » réduit à un agent, depuis l'écran Agents.
    var skillsOf: String?
    var screen = Screen.machine { didSet { if screen != oldValue, busy == nil { notice = nil } } }
    var look = AppModel.savedLook { didSet { applyLook() } }
    /// Langue de l'application. Fixée ici, avant le premier texte ; la fenêtre est redessinée quand elle change.
    var tongue: Speech = { let saved = Speech.saved; Lang.current = saved.lang; return saved }() { didSet { if tongue != oldValue { applyTongue() } } }
    /// Skill ouvert dans « Mes skills ».
    var openSkill: String?

    /// Conseil et recherche, avec leur sélection.
    let planner = Planner()
    private(set) var book: AdviceBook?
    /// Le conseil n'a pas pu être chargé : le reste de l'application marche.
    /// Vrai si une version publiée depuis a remplacé celle livrée avec l'application.
    private(set) var bookIsFresh = false
    private(set) var bookError: String?
    private(set) var mcpCatalog: McpCatalog?
    private(set) var pluginCatalog: PluginCatalog?
    /// Échec de la lecture d'un catalogue, effacé dès qu'elle réussit.
    private(set) var mcpError: String?
    private(set) var pluginError: String?
    @ObservationIgnored private(set) var advisor: Advisor?
    /// Carte d'installation MCP à l'écran : ailleurs, le résultat passe par un message.
    @ObservationIgnored var shownCard: UUID?

    /// Assistant du premier lancement. Tant qu'il est là, il remplace tous les écrans.
    var wizard: Wizard?
    @ObservationIgnored var welcomed = Keep.welcomed

    /// Lieux vérifiés, disques branchés, vérifications en cours.
    var known = Keep.known { didSet { Keep.known = known } }
    var volumes: [Volume] = []
    @ObservationIgnored var volumeRead: Task<[Volume], Never>?
    var checking: Set<String> = []
    /// Lieux refusés pour lesquels la personne est partie dans Réglages Système.
    @ObservationIgnored var awaited: Set<String> = []

    /// Base du jour et nouveautés.
    var base: BaseStatus?
    var baseBusy = false
    var baseFailed = false
    var news: News?
    var favourites: Set<String> = []
    var newsSeen = Keep.store?.string(forKey: "newsSeen")
    /// Nouvelle version de Skill Advisor, et ce que la dernière recherche a donné.
    var release: Release?
    var releaseBusy = false
    var releaseNote: String?
    /// Mise à jour de l'application : confirmation affichée, étape en cours, dernier essai raté.
    var updateAsked = false
    var updating: Updater.Stage?
    var updateFailed = false
    @ObservationIgnored var saidUpdated = false
    @ObservationIgnored var updateTask: Task<Void, Never>?
    @ObservationIgnored var releaseAsked = false
    @ObservationIgnored var daily: Task<Void, Never>?

    /// Démarrage ou geste en cours : l'application l'attend avant de quitter.
    @ObservationIgnored private(set) var work: Task<Void, Never>?
    /// Relecture silencieuse en cours.
    @ObservationIgnored private var reading: Task<Void, Never>?
    @ObservationIgnored private let engine = Engine()
    @ObservationIgnored private(set) var client: EngineClient?
    @ObservationIgnored private var held: Set<String> = []
    @ObservationIgnored private var lastRead = Date.distantPast

    // MARK: Ce que la mascotte montre

    /// Points encore à voir. Une simple information ne la rend pas triste.
    var pending: Int { pendingPoints.count }
    var pendingPoints: [Point] {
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
        case .starting: return tr("Je regarde votre machine…")
        case .failed: return tr("Je n’arrive pas à démarrer.")
        case .stopped: return tr("J’ai perdu le fil.")
        case .ready: break
        }
        let open = pendingPoints
        if !state.denied.isEmpty, !open.contains(where: { $0.level == .bad }) { return state.denied.count == 1 ? tr("macOS me cache un dossier.") : tr("macOS me cache des dossiers.") }
        if state.presentAgents.isEmpty && state.mine.isEmpty { return tr("Je ne trouve aucun agent ici.") }
        if state.mine.isEmpty { return tr("Rien à surveiller ici.") }
        let risky = open.count { $0.level == .bad }, other = open.count - risky
        switch (risky, other) {
        case (0, 0): return tr("Tout est en ordre.\nOn construit quoi ?")
        case (0, 1), (1, 0): return risky == 1 ? tr("J’ai trouvé un skill louche.") : tr("Plus qu’un, et je respire.")
        // « Mieux ! » se mérite : seulement après un point réglé.
        case (0, 2) where cheers > 0: return tr("Encore deux petites choses.")
        case (0, let n): return cheers > 0 ? tr("Mieux ! Il en reste \(n.spelled).") : tr("J’ai trouvé \(n.spelled) petites choses.")
        case (1, 1): return tr("J’ai trouvé un skill louche et une bricole.")
        case (1, let n): return tr("J’ai trouvé un skill louche et \(n.spelled) bricoles.")
        case (let r, 0): return tr("J’ai trouvé \(r.spelled) skills louches.")
        case (let r, let n): return tr("J’ai trouvé \(r.spelled) skills louches et \(n.spelled) \(n == 1 ? tr("bricole") : tr("bricoles")).")
        }
    }

    // MARK: Démarrage

    func launch() {
        guard work == nil, wizard == nil else { return }
        if welcomed { open() } else { restartWizard() }
    }

    func open() {
        guard work == nil else { return }
        phase = .starting
        work = Task {
            defer { work = nil }
            do {
                try await readMachine()
                if CommandLine.arguments.contains("--updated") && !saidUpdated { saidUpdated = true; notice = Notice(text: tr("Skill Advisor est à jour : version \(state.version ?? "")."), failed: false) }
                follow()
            } catch {
                await engine.stop()
                client = nil
                phase = .failed((error as? EngineError)?.message ?? tr("Le moteur de Skill Advisor n’a pas démarré."))
            }
        }
    }

    /// Démarre le moteur, sans lire la machine.
    func connect() async throws -> EngineClient {
        if let client { return client }
        let new = try await engine.start(try await setup()) {
            Task { @MainActor in self.engineStopped() }
        }
        client = new
        return new
    }

    func readMachine() async throws {
        apply(try await connect().state(), fresh: true)
        phase = .ready
    }

    private func setup() async throws -> EngineSetup {
        let env = ProcessInfo.processInfo.environment
        let home = env["SA_HOME"].flatMap { $0.isEmpty ? nil : $0 }
        #if DEBUG
        // Une version de développement n'ouvre jamais le vrai dossier personnel.
        guard home != nil else {
            throw EngineError(code: "DEBUG", message: tr("Version de développement : indiquez un dossier d’essai dans SA_HOME."))
        }
        #endif
        guard let resources = Bundle.main.resourceURL else { throw EngineError(code: "START", message: tr("Application incomplète. Téléchargez-la à nouveau.")) }
        let node = try await NodeFinder.find(bundled: resources.appending(path: "node/bin/node"))
        var extra: [String: String] = [:]
        #if DEBUG
        // Les commandes des agents liraient les vrais réglages : jamais dans un essai.
        extra = ["SA_PLUGIN_CLI": "off", "SA_CATALOG_DATA": ProcessInfo.processInfo.environment["SA_CATALOG_DATA_URL"]?.hasPrefix("http://127.0.0.1:") == true ? "" : "off"]
        #endif
        return EngineSetup(node: node, root: resources.appending(path: "engine"), guardian: resources.appending(path: "parent-watch.mjs"), home: home, extra: extra)
    }

    /// Le conseil vient avec la copie fournie, puis passe à la base du jour si le moteur en a une plus récente.
    func loadAdvice(_ client: EngineClient) async {
        // La langue peut changer pendant une attente : ce chargement est alors périmé, un autre le remplace.
        let lang = Lang.current
        if advisor == nil {
            guard let folder = Bundle.main.resourceURL?.appending(path: "engine/prototype/src") else { return }
            do {
                let advisor = try await Task.detached { try Advisor(folder: folder, lang: lang) }.value
                let new = try await advisor.book()
                guard lang == Lang.current else { return }
                book = new
                self.advisor = advisor
                bookError = nil
            } catch {
                guard lang == Lang.current else { return }
                bookError = (error as? EngineError)?.message ?? tr("Le conseil n’a pas pu être chargé.")
            }
        }
        async let data = client.searchData()
        await loadCatalogs(client)
        guard lang == Lang.current else { return }
        if let advisor, let data = try? await data, (try? await advisor.use(searchData: data)) == true, let new = try? await advisor.book(), lang == Lang.current { book = new; bookIsFresh = true }
        guard lang == Lang.current else { return }
        await loadNews(client)
    }

    private func loadCatalogs(_ client: EngineClient) async {
        let lang = Lang.current
        async let servers = client.mcpCatalog(), plugins = client.pluginCatalog()
        do {
            let new = try await servers
            if lang == Lang.current { mcpCatalog = new; mcpError = nil }
        } catch {
            if lang == Lang.current { mcpError = (error as? EngineError)?.message ?? tr("Le catalogue n’a pas pu être lu.") }
        }
        do {
            let new = try await plugins
            if lang == Lang.current { pluginCatalog = new; pluginError = nil }
        } catch {
            if lang == Lang.current { pluginError = (error as? EngineError)?.message ?? tr("Le catalogue n’a pas pu être lu.") }
        }
    }

    /// « Réessayer » : relit les catalogues, avec la roue en attendant.
    func reloadCatalogs() {
        guard let client else { return }
        mcpError = nil; pluginError = nil
        Task { await loadCatalogs(client) }
    }

    private func engineStopped() {
        client = nil
        guard phase == .ready else { return }
        phase = .stopped(busy == nil ? tr("Le moteur de Skill Advisor s’est arrêté.") : tr("Le moteur de Skill Advisor s’est arrêté pendant une opération. Elle est peut-être incomplète."))
    }

    // MARK: Lecture

    func refresh() {
        guard phase == .ready else { launch(); return }
        run(key: "refresh", tr("Je regarde votre machine…")) { client in
            self.apply(try await client.state(), fresh: true)
        }
    }

    func checkUpdates() {
        run(key: "updates", tr("Je cherche des mises à jour…")) { client in
            try await client.checkUpdates()
            // Le moteur enregistre le résultat juste après avoir répondu.
            try await Task.sleep(for: .milliseconds(400))
            self.apply(try await client.state(), fresh: true)
            if !self.state.mine.contains(where: \.hasUpdate) { self.notice = Notice(text: tr("Aucune mise à jour trouvée.")) }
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
    }

    // MARK: Gestes

    /// `card` : la carte d'où part le geste. Son résultat s'écrit alors dans la carte.
    func perform(_ gesture: MachineGesture, card: Card? = nil) {
        run(key: card?.id ?? "screen", gesture.progress) { client in
            var out = await client.perform(gesture)
            if card == nil, let name = gesture.subject, !out.failed { out.text = pair(name, out.text.prefix(1).lowercased() + out.text.dropFirst()) }
            self.held.formUnion(out.held)
            let undoing = if case .solved = card { true } else { false }
            withAnimation(NSWorkspace.shared.accessibilityDisplayShouldReduceMotion ? nil : .spring(duration: 0.5, bounce: 0.3)) {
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
        // L'application va se fermer : aucun geste ne part pendant l'échange.
        guard phase == .ready, busy == nil, updating != .swap, let client else { return }
        // Le geste passe après la relecture en cours : elle n'effacera pas son résultat.
        let before = reading
        busy = (key, text)
        notice = nil
        work = Task {
            await before?.value
            defer { busy = nil; work = nil }
            do { try await body(client) } catch {
                notice = Notice(text: (error as? EngineError)?.message ?? tr("Opération interrompue."), failed: true)
            }
        }
    }

    /// Une lecture ou une écriture demandée par un écran, avec ses propres suites. Même file que les gestes.
    func job(_ text: String, _ body: @escaping (EngineClient) async throws -> Void) { run(key: "screen", text, body) }

    /// Détail technique d'un échec, dans le journal du moteur : noté sous le nom du skill, sinon sous le code d'erreur.
    func detail(of name: String, code: String?) async -> String? {
        if let text = await engine.detail(for: name) { return text }
        guard let code else { return nil }
        return await engine.detail(for: code)
    }

    /// Une lecture sans écriture : elle n'occupe pas l'application.
    func read<T: Sendable>(_ body: (EngineClient) async throws -> T) async throws -> T {
        guard let client else { throw EngineError(code: "STOPPED", message: tr("Le moteur de Skill Advisor s’est arrêté.")) }
        return try await body(client)
    }

    /// Deux gestes à la suite : le second part de l'état laissé par le premier, et seulement s'il a réussi.
    /// `Outcome` ne dit pas une réussite partielle : `next` la reconnaît à l'état et rend nil ; `otherwise` le dit alors.
    func chain(_ first: MachineGesture, keepUndo: Bool = true, saying: String? = nil, otherwise: String? = nil, then next: @escaping (MachineState) -> MachineGesture?) {
        job(first.progress) { [self] client in
            var out = await client.perform(first)
            adopt(out.state)
            if !out.failed, let gesture = next(state) {
                busy = ("screen", gesture.progress)
                let second = await client.perform(gesture)
                adopt(second.state)
                // Les deux résultats restent lisibles ; `saying` remplace le second quand il contredirait le premier.
                // L'annulation du premier rend le contenu : elle passe devant,
                // sauf si le second a réussi et l'a rendue impossible (`keepUndo` faux).
                out.text = [out.text, second.failed ? second.text : saying ?? second.text].filter { !$0.isEmpty }.joined(separator: " ")
                out.failed = second.failed
                out.undo = keepUndo || second.failed ? out.undo ?? second.undo : second.undo
            } else if !out.failed, let otherwise {
                out.text += " " + otherwise
                out.failed = true
            }
            notice = Notice(text: out.text, failed: out.failed, undo: out.undo)
        }
    }

    /// État rendu par le moteur au bout d'un parcours.
    func adopt(_ new: MachineState?) { if let new { apply(new, fresh: false) } }

    func show(_ row: Row) {
        skillsOf = nil
        openSkill = row.id
        screen = .skills
    }
}

// MARK: Apparence, chemins, destinations

extension AppModel {
    private static var home: String? { Keep.home }
    private static var savedLook: Look { UserDefaults.standard.string(forKey: "look").flatMap(Look.init) ?? .light }

    private func applyTongue() {
        tongue.save()
        guard tongue.lang != Lang.current else { return }
        Lang.current = tongue.lang
        notice = nil
        releaseNote = nil
        // Le conseil et le moteur écrivent eux aussi des phrases : elles sont relues dans la nouvelle langue.
        advisor = nil
        guard phase == .ready, let client else { return }
        Task {
            if let new = try? await client.state() { apply(new, fresh: true) }
            await loadAdvice(client)
            if planner.advice != nil { advise(then: planner.step, reselect: false) }
        }
    }

    func applyLook() {
        NSApp.appearance = look.appearance
        // Un essai ne change pas le choix de la vraie application.
        if Self.home == nil { UserDefaults.standard.set(look.rawValue, forKey: "look") }
    }

    /// Chemin court, avec « ~ » pour le dossier personnel.
    func tilde(_ path: String) -> String {
        for home in [Self.home, NSHomeDirectory()].compactMap({ $0 }) where path == home || path.hasPrefix(home + "/") { return "~" + path.dropFirst(home.count) }
        return path
    }

    struct Target: Identifiable { var id: String, name: String, note: String, folder: String }

    /// Où un skill peut être installé. Les agents qui lisent le dossier partagé forment une seule destination.
    func targets(project: Bool) -> [Target] {
        let here = state.presentAgents.filter { !project || $0.custom != true }
        let readers = here.filter { $0.universal == true }
        let base = project ? (state.project.map { tilde($0) + "/" } ?? "") : "~/"
        var out: [Target] = []
        if !readers.isEmpty { out.append(Target(id: "shared", name: tr("Dossier partagé"), note: tr("Une seule copie, lue par \(readers.map(\.name).listed)"), folder: base + ".agents/skills")) }
        for a in here where a.universal != true {
            let folder = project ? base + (a.projectDir ?? "") : tilde(a.globalDir ?? "")
            out.append(Target(id: a.id, name: a.name, note: folder, folder: folder))
        }
        return out
    }

    /// Destinations cochées d'avance : celles choisies dans l'écran Agents.
    func defaultTargets(project: Bool) -> Set<String> {
        let wanted = Set(state.presentAgents.filter { $0.target == true }.map { $0.universal == true ? "shared" : $0.id })
        let all = Set(targets(project: project).map(\.id))
        return wanted.intersection(all).isEmpty ? all : wanted.intersection(all)
    }

    var installedIDs: Set<String> { Set(state.mine.map(\.skillID)) }
}

/// Humeur de la mascotte.
enum Mood: Int {
    case happy, relieved, neutral, sad, worried, thinking
    init(pending: Int) { self = [.happy, .relieved, .neutral, .sad][min(pending, 3)]; if pending > 3 { self = .worried } }

    var spoken: String {
        switch self {
        case .happy: tr("contente")
        case .relieved: tr("presque contente")
        case .neutral: tr("neutre")
        case .sad: tr("un peu triste")
        case .worried: tr("inquiète")
        case .thinking: tr("elle réfléchit")
        }
    }
}

extension Int {
    /// « deux », « trois »… en toutes lettres jusqu'à seize, puis en chiffres.
    var spelled: String {
        let words = [tr("zéro"), tr("une"), tr("deux"), tr("trois"), tr("quatre"), tr("cinq"), tr("six"), tr("sept"), tr("huit"), tr("neuf"), tr("dix"), tr("onze"), tr("douze"), tr("treize"), tr("quatorze"), tr("quinze"), tr("seize")]
        return words.indices.contains(self) ? words[self] : String(self)
    }
}
