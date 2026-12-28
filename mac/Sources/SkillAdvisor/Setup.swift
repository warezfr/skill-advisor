import AppKit
import Observation
import SkillAdvisorKit
import SwiftUI

// Premier lancement, accès aux dossiers et base du jour : la partie « configuration » de l'application.

/// Ce que l'application garde d'une fois à l'autre. Un essai (SA_HOME) n'écrit jamais dans les vraies préférences.
enum Keep {
    static let home = ProcessInfo.processInfo.environment["SA_HOME"].flatMap { $0.isEmpty ? nil : $0 }
    static let store: UserDefaults? = {
        #if DEBUG
        // SA_KEEP : essayer la mémoire d'un lancement à l'autre, dans les préférences de l'application d'essai.
        if ProcessInfo.processInfo.environment["SA_KEEP"] != nil { return .standard }
        #endif
        return home == nil ? .standard : nil
    }()

    static var known: [Known] {
        get { store?.data(forKey: "places").flatMap { try? JSONDecoder().decode([Known].self, from: $0) } ?? [] }
        set { store?.set(try? JSONEncoder().encode(newValue), forKey: "places") }
    }
    static var welcomed: Bool {
        #if DEBUG
        // Une répétition demande l'assistant par sa première étape ; sans répétition, un dossier d'essai est un premier lancement.
        if store == nil, let script = ProcessInfo.processInfo.environment["SA_REHEARSE"] { return !script.hasPrefix("wizard") }
        #endif
        return store?.bool(forKey: "welcomed") ?? false
    }
}

@Observable
final class Wizard {
    enum Step: Int, CaseIterable {
        case welcome, needs, places, agents, base, summary
        var name: String { [tr("Bienvenue"), tr("Le nécessaire"), tr("Vos dossiers"), tr("Vos agents"), tr("La base"), tr("Bilan")][rawValue] }
    }
    enum Node: Equatable { case looking, found(String), missing(String) }
    enum Git { case looking, found, missing, asked }
    enum Spot: Equatable { case applications, elsewhere, image, other(String), moving, failed(String) }

    var step = Step.welcome
    var node = Node.looking
    var git = Git.looking
    var spot = Spot.elsewhere
    /// Le passage à l'étape suivante est en cours.
    var working: String?
    var trouble: String?
}

// MARK: Assistant

extension AppModel {
    /// Vérifie Node.js, Git et l'emplacement. Rien de protégé n'est lu.
    func lookAround() {
        guard let wizard else { return }
        wizard.spot = Self.spot()
        // À part : un disque lent ne retarde pas la vérification des outils.
        Task { await readVolumes() }
        Task {
            if case .missing = wizard.node { wizard.node = .looking }
            do {
                let url = try await NodeFinder.find(bundled: Bundle.main.resourceURL?.appending(path: "node/bin/node"))
                wizard.node = .found((await NodeFinder.version(of: url) ?? "").trimmingCharacters(in: CharacterSet(charactersIn: "v")))
            } catch { wizard.node = .missing((error as? EngineError)?.message ?? tr("Node.js est introuvable.")) }
            wizard.git = await Self.hasGit() ? .found : wizard.git == .asked ? .asked : .missing
        }
    }

    func advance() {
        guard let wizard, wizard.working == nil else { return }
        wizard.trouble = nil
        switch wizard.step {
        case .needs:
            guard case .found = wizard.node else { if case .missing = wizard.node { lookAround() }; return }
            pass(tr("Je démarre le moteur…")) { _ = try await self.connect() }
        case .places:
            // Première lecture de la machine : jamais avant cette étape, car elle suit les liens jusqu'aux disques.
            pass(tr("Je regarde votre machine…")) { try await self.readMachine() }
        case .agents:
            pass(tr("Je lis la base…")) { self.base = try await self.read { try await $0.base() } }
        case .summary: finishWizard()
        case .welcome, .base: move(1)
        }
    }

    func move(_ by: Int) {
        guard let wizard, let next = Wizard.Step(rawValue: wizard.step.rawValue + by) else { return }
        wizard.trouble = nil
        wizard.step = next
    }

    private func pass(_ text: String, _ body: @escaping () async throws -> Void) {
        guard let wizard else { return }
        wizard.working = text
        Task {
            do { try await body(); move(1) } catch { wizard.trouble = (error as? EngineError)?.message ?? tr("Je n’ai pas pu continuer. Réessayez.") }
            wizard.working = nil
        }
    }

    /// « Passer la configuration » et « Voir ma machine » mènent tous deux à l'écran principal.
    func finishWizard() {
        welcomed = true
        Keep.store?.set(true, forKey: "welcomed")
        wizard = nil
        notice = nil
        screen = .machine
        if phase == .ready { follow() } else { open() }
    }

    func restartWizard() {
        notice = nil
        wizard = Wizard()
        lookAround()
    }

    // MARK: Git et emplacement

    /// `/usr/bin/git` n'est qu'un relais : sans les outils d'Apple, le lancer ouvrirait leur installateur.
    private nonisolated static func hasGit() async -> Bool {
        if ["/opt/homebrew/bin/git", "/usr/local/bin/git"].contains(where: { FileManager.default.isExecutableFile(atPath: $0) }) { return true }
        return await run("/usr/bin/xcode-select", ["-p"])
    }
    private nonisolated static func run(_ tool: String, _ arguments: [String]) async -> Bool {
        await withCheckedContinuation { done in
            let p = Process()
            p.executableURL = URL(filePath: tool); p.arguments = arguments
            p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice; p.standardInput = FileHandle.nullDevice
            p.terminationHandler = { done.resume(returning: $0.terminationStatus == 0) }
            do { try p.run() } catch { done.resume(returning: false) }
        }
    }
    func installGit() {
        wizard?.git = .asked
        Task { _ = await Self.run("/usr/bin/xcode-select", ["--install"]) }
    }

    private static let installed = URL(filePath: "/Applications/Skill Advisor.app")
    private static func version(_ app: Bundle?) -> String? { app?.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String }
    private static func spot() -> Wizard.Spot {
        let here = Bundle.main.bundleURL.path
        if here.hasPrefix("/Applications/") || here.hasPrefix(NSHomeDirectory() + "/Applications/") { return .applications }
        // Image disque, ou copie temporaire que macOS fait d'une application téléchargée.
        guard here.hasPrefix("/Volumes/Skill Advisor") || here.contains("/AppTranslocation/") else { return .elsewhere }
        return FileManager.default.fileExists(atPath: installed.path) ? .other(version(Bundle(url: installed)) ?? "?") : .image
    }

    func moveToApplications() {
        guard let wizard else { return }
        #if DEBUG
        wizard.spot = .failed(tr("Version de développement : rien n’est copié dans Applications."))
        #else
        wizard.spot = .moving
        let from = Bundle.main.bundleURL, to = Self.installed
        Task {
            do {
                try await Task.detached { try FileManager.default.copyItem(at: from, to: to) }.value
                _ = try await NSWorkspace.shared.openApplication(at: to, configuration: { $0.createsNewApplicationInstance = true; return $0 }(NSWorkspace.OpenConfiguration()))
                NSApp.terminate(nil)
            } catch { wizard.spot = .failed(tr("La copie a échoué. Faites glisser Skill Advisor dans Applications depuis le Finder.")) }
        }
        #endif
    }
}

// MARK: Accès aux dossiers et aux disques

extension AppModel {
    var locations: [Location] { Location.list(volumes: volumes, known: known, home: Keep.home ?? NSHomeDirectory(), denied: state.denied) }

    /// Hors du fil principal : un partage réseau muet ne fige pas la fenêtre.
    /// Une seule lecture à la fois : les suivants attendent la même, un partage muet ne bloque qu'un fil.
    func readVolumes() async {
        let read = volumeRead ?? Task.detached { Volume.mounted() }
        volumeRead = read
        volumes = await read.value
        if volumeRead == read { volumeRead = nil }
    }

    /// Vraie lecture du lieu, demandée par un clic : c'est elle qui fait apparaître la question de macOS.
    @discardableResult
    func verify(_ path: String) async -> Access? {
        guard !checking.contains(path) else { return nil }
        checking.insert(path)
        defer { checking.remove(path) }
        do {
            let access = try await read { try await $0.access(path) }
            await readVolumes()
            let network = volumes.first { $0.path == path }?.network ?? known.first { $0.path == path }?.network ?? false
            known = known.filter { $0.path != path } + [Known(path: path, access: access, network: network, at: .now)]
            if access == .ok { awaited.remove(path) }
            return access
        } catch {
            notice = Notice(text: (error as? EngineError)?.message ?? tr("Je n’ai pas pu vérifier ce dossier."), failed: true)
            return nil
        }
    }

    /// Une lecture d'abord, car macOS peut reposer la question. Encore refusé : Réglages Système, puis je revérifie au retour.
    func regain(_ path: String) {
        Task {
            switch await verify(path) {
            case .ok: if wizard == nil { refresh() }
            case .denied: openPrivacy(path)
            case .absent: notice = Notice(text: tr("Ce dossier n’est pas là. Branchez le disque, puis réessayez."), failed: true)
            case nil: break
            }
        }
    }

    func openPrivacy(_ path: String) {
        awaited.insert(path)
        if wizard == nil { notice = Notice(text: tr("macOS garde un refus. Allumez Skill Advisor dans Fichiers et dossiers, puis revenez : je revérifie seul."), failed: true) }
        NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders")!)
    }

    func addFolder() {
        guard let path = Panels.folder(tr("Choisir")) else { return }
        Task { if await verify(Location.trimmed(path)) == .denied { openPrivacy(Location.trimmed(path)) } }
    }

    /// Retour sur l'application : seulement les lieux pour lesquels la personne est partie dans Réglages.
    func comeBack() {
        Task {
            await readVolumes()
            if wizard?.step == .needs, wizard?.working == nil { lookAround() }
            guard !awaited.isEmpty else { return }
            var opened = false
            for path in awaited { if await verify(path) == .ok { opened = true } }
            if opened, wizard == nil { refresh() }
        }
    }
}

// MARK: Base du jour

extension AppModel {
    /// Après l'état de la machine : le conseil, puis la base du jour, relue chaque heure et téléchargée une fois par jour.
    func follow() {
        guard let client else { return }
        Task { await loadAdvice(client) }
        checkRelease(now: false)
        daily?.cancel()
        daily = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(3600))
                guard !Task.isCancelled, let self, self.phase == .ready else { continue }
                self.updateBase(force: false)
                self.checkRelease(now: false)
            }
        }
    }

    func updateBase(force: Bool) {
        guard !baseBusy else { return }
        baseBusy = true
        Task {
            defer { baseBusy = false }
            let before = base?.catalogs.map(\.generatedAt)
            guard let new = try? await read({ try await $0.refreshBase(force: force) }) else { baseFailed = force; return }
            base = new
            if force { baseFailed = new.ok != true }
            if wizard == nil, let client, before != new.catalogs.map(\.generatedAt) || news?.generatedAt == nil { await loadAdvice(client) }
        }
    }

    func setBase(daily: Bool? = nil, news: NewsChoice? = nil) {
        Task {
            do { base = try await read { try await $0.setBase(daily: daily, news: news) } } catch {
                notice = Notice(text: (error as? EngineError)?.message ?? tr("Ce réglage n’a pas été enregistré."), failed: true)
            }
        }
    }

    func loadNews(_ client: EngineClient) async {
        if let b = try? await client.base() { base = b }
        if let n = try? await client.news() { news = n }
        if let advisor, let picks = try? await advisor.picks(Array(installedIDs)) { favourites = News.favourites(picks.map(\.categories)) }
    }

    /// À signaler sur l'écran principal : ce qui est entré depuis la dernière visite de « Nouveautés ».
    var freshNews: Int { News.unseen(news?.entries(for: base?.news ?? .mine, favourites) ?? [], since: newsSeen).count }

    func markNewsSeen() {
        guard let day = news?.generatedAt, day != newsSeen else { return }
        newsSeen = day
        Keep.store?.set(day, forKey: "newsSeen")
    }
}
