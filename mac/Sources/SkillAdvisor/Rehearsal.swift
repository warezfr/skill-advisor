#if DEBUG
import AppKit
import SkillAdvisorKit

/// Répétition pour les essais à l'écran, absente de la version publiée. SA_REHEARSE décrit une suite d'étapes :
///   wait:1.5 · shot:/chemin.png · screen:skills · ask:risk:disable · do:risk:disable · undo · open:pdf · updates · size:980x660 · click:120x80 · film:/dossier · look:0.5x-0.4 · theme:dark · lang:en · scenario:landing-page · goal:site · step:3 · server:id · plugin:id · say:texte · quit
///   wizard:3 (en premier : demande l'assistant) · finish · again (relance l'assistant) · tell · news:plugin (« Voir » du premier) · node:message · verify:/chemin · basecheck · release:check · release:later
/// « do » fait le geste comme le bouton de confirmation, avec une sauvegarde quand le geste en propose une.
enum Rehearsal {
    static let ask = Notification.Name("SARehearsalAsk")

    static func runIfAsked() {
        guard let script = ProcessInfo.processInfo.environment["SA_REHEARSE"] else { return }
        Task {
            let model = AppModel.shared
            for step in script.split(separator: ";") {
                // « ! » devant une étape : ne pas attendre la fin du geste en cours (voir un avancement).
                let part = step.drop { $0 == "!" }.split(separator: ":", maxSplits: 1).map(String.init), value = part.count > 1 ? part[1] : ""
                if !step.hasPrefix("!") { await model.work?.value }
                switch part[0] {
                case "wait": try? await Task.sleep(for: .seconds(Double(value) ?? 1))
                case "shot": shoot(value)
                case "screen": model.screen = .init(rawValue: value) ?? .machine
                // Assistant : « wizard:3 » avance jusqu'à la troisième étape, comme le bouton « Continuer ».
                case "wizard":
                    for _ in 0..<200 {
                        guard let w = model.wizard, w.step.rawValue + 1 < Int(value) ?? 1 else { break }
                        if w.working == nil, w.node != .looking { let from = w.step; model.advance(); if w.trouble != nil { print(w.trouble!); break }; if case .missing = w.node, from == .needs { break } }
                        try? await Task.sleep(for: .milliseconds(100))
                    }
                case "finish": model.finishWizard()
                case "again": model.restartWizard()
                case "tell": print("assistant \(model.wizard?.step.rawValue ?? -1), lieux \(model.known.map(\.path.count).count), vues \(model.newsSeen ?? "-"), base \(model.base?.catalogs.map { $0.name + "=" + $0.source } ?? []), nouveautés \(model.news?.entries.count ?? -1)")
                case "news": if let e = model.news?.entries.first(where: { $0.kind.rawValue == value }) { NewsView.see(e, model) }
                case "node": model.wizard?.node = .missing(value)
                case "verify": await model.verify(value)
                case "basecheck": model.updateBase(force: true)
                case "release": if value == "later" { model.postponeRelease() } else { model.checkRelease(now: true) }
                // Mise à jour : « update:<version>|<.dmg servi sur cette machine> » l'annonce, puis « updateask », « updatego ».
                case "update":
                    let u = value.split(separator: "|").map(String.init)
                    guard u.count == 2, let url = URL(string: u[1]), url.host() == "127.0.0.1" else { print("adresse refusée"); continue }
                    update = url
                    model.release = try? JSONDecoder().decode(Release.self, from: Data(#"{"current":"\#(model.state.version ?? "")","latest":"\#(u[0])","available":true,"later":false,"url":"","ok":true}"#.utf8))
                case "updateask": model.askUpdate()
                case "updatego": model.startUpdate()
                case "updatecancel": model.cancelUpdate()
                case "updateend": await model.updateTask?.value; print("mise à jour :", model.updateFailed, model.releaseNote ?? "-")
                case "open": if let row = model.state.mine.first(where: { $0.name == value }) { model.show(row) }
                case "updates": model.checkUpdates()
                case "undo":
                    if case .solved(let s)? = model.cards.last(where: { if case .solved = $0 { true } else { false } }), let undo = s.undo { model.perform(undo.gesture, card: .solved(s)) }
                case "ask", "do":
                    let want = value.split(separator: ":").map(String.init)
                    guard want.count == 2, let action = Action(rawValue: want[1]),
                          let point = model.cards.lazy.compactMap({ if case .point(let p) = $0, p.kind.rawValue == want[0] { p } else { nil } }).first else { print("introuvable : \(step)"); continue }
                    if part[0] == "ask" { NotificationCenter.default.post(name: ask, object: (point.id, action)) } else if let g = point.gesture(action) { model.perform(g, card: .point(point)) }
                case "size":
                    let s = value.split(separator: "x").compactMap { Double($0) }
                    if s.count == 2 { window?.setContentSize(NSSize(width: s[0], height: s[1])) }
                case "click":
                    let c = value.split(separator: "x").compactMap { Double($0) }
                    if c.count == 2 { click(NSPoint(x: c[0], y: c[1])) }
                case "lang": model.tongue = Speech(rawValue: value) ?? .system
                case "theme": model.look = Look(rawValue: value) ?? .light
                case "find": model.planner.query = value
                case "search":
                    // Même appel que l'écran, chronométré : la base peut compter des dizaines de milliers de skills.
                    model.planner.search.text = value
                    let clock = ContinuousClock(), start = clock.now, found = try? await model.advisor?.search(model.planner.search, limit: 30)
                    print("recherche \(value) : \(found?.total ?? -1) en \(clock.now - start)")
                case "report": model.planner.openReport = value
                case "scenario": if let s = model.book?.scenarios.first(where: { $0.id == value }) { model.start(s) }
                case "goal": if let g = model.book?.goals.first(where: { $0.id == value }) { model.start(g) }
                case "step": model.planner.step = .init(rawValue: Int(value) ?? 0) ?? .goal
                case "server": model.planner.openServer = value; model.screen = .mcp
                case "plugin": model.planner.openPlugin = value; model.screen = .plugins
                case "fates":
                    // Trois issues possibles d'une installation, sans rien télécharger.
                    model.rehearseFates()
                case "basket": model.rehearseBasket(value)
                case "go": model.install(model.planner.remaining)
                case "backup": model.perform(.backupMachine(label: value, parts: ["settings", "skills", "mcp", "plugins"], secrets: false))
                case "project": model.perform(.openProject(value.isEmpty ? nil : value))
                case "print": print(value, model.notice?.text ?? "", model.planner.basket.map(\.name), model.planner.fates.count, model.state.mine.count)
                case "film": film(value)
                case "look":
                    let c = value.split(separator: "x").compactMap { Double($0) }
                    if c.count == 2 { gaze = CGPoint(x: c[0], y: c[1]) }
                case "menus":
                    for menu in NSApp.mainMenu?.items ?? [] {
                        print("menu", menu.title, menu.submenu?.items.filter { !$0.isSeparatorItem }.map { "\($0.title)[\($0.keyEquivalent)]" } ?? [])
                    }
                    for w in NSApp.windows where w.className.contains("StatusBar") { print("barre des menus", w.frame.size, w.contentView.map { "\($0.subviews.map { ($0 as? NSButton)?.title ?? $0.className })" } ?? "") }
                case "key":
                    // Un raccourci, remis au menu comme le clavier le ferait.
                    if let e = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: .command, timestamp: 0, windowNumber: window?.windowNumber ?? 0, context: nil, characters: value, charactersIgnoringModifiers: value, isARepeat: false, keyCode: 0) {
                        print("⌘\(value)", NSApp.mainMenu?.performKeyEquivalent(with: e) == true || window?.performKeyEquivalent(with: e) == true)
                    }
                case "say": print(value); fflush(stdout)
                case "quit": NSApp.terminate(nil)
                default: print("étape inconnue : \(step)")
                }
            }
        }
    }

    /// Fichier de remplacement pour l'essai de mise à jour, servi par cette machine seulement.
    static var update: URL?

    private static var window: NSWindow? { NSApp.windows.first { $0.identifier?.rawValue.contains("main") == true } ?? NSApp.windows.first { $0.contentView != nil && $0.isVisible && $0.styleMask.contains(.titled) } }

    /// Un vrai clic, remis à la fenêtre : il passe par les mêmes contrôles que la souris. Origine en haut à gauche.
    private static func click(_ point: NSPoint) {
        guard let window, let view = window.contentView?.superview else { return }
        // Une fenêtre à l'arrière-plan prend le premier clic pour elle.
        NSApp.activate(); window.makeKeyAndOrderFront(nil)
        let place = NSPoint(x: point.x, y: view.bounds.height - point.y)
        for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
            if let event = NSEvent.mouseEvent(with: type, location: place, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1) {
                NSApp.postEvent(event, atStart: false)
            }
        }
    }

    /// Regard imposé à la mascotte, puisqu'aucun pointeur ne passe sur la fenêtre.
    static var gaze: CGPoint?

    /// Vingt images par seconde, numérotées, jusqu'à la fin.
    private static func film(_ folder: String) {
        Task {
            var n = 0
            let start = ContinuousClock.now
            while !Task.isCancelled {
                shoot(folder + String(format: "/%04d.png", n), quiet: true)
                n += 1
                try? await Task.sleep(until: start + .milliseconds(50 * n), clock: .continuous)
            }
        }
    }

    /// La fenêtre se dessine elle-même dans une image : aucune autorisation d'enregistrement d'écran.
    private static func shoot(_ path: String, quiet: Bool = false) {
        guard let view = window?.contentView?.superview, let rep = view.bitmapImageRepForCachingDisplay(in: view.bounds) else { print("pas de fenêtre"); return }
        view.cacheDisplay(in: view.bounds, to: rep)
        try? rep.representation(using: .png, properties: [:])?.write(to: URL(filePath: path))
        if !quiet { print("image : \(path)") }
    }
}
#endif
