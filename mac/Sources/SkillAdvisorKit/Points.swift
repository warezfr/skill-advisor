import Foundation

/// Un point de « Ce qui demande votre attention ». Mêmes règles que prototype/src/views/accueil.js (points)
/// et prototype/src/remedes.js (actions proposées), pour un état réel.
public struct Point: Sendable, Equatable, Identifiable {
    public enum Kind: String, Sendable { case risk, held, denied, link, copy, unchecked, updates, long }
    public enum Level: Int, Sendable { case bad, look, update, info }

    public var id: String
    public var kind: Kind
    public var level: Level
    public var title: String
    public var text: String
    public var row: Row?
    public var agent: String?
    /// Dossier ou disque à rouvrir.
    public var place: String?
    public var rows: [Row] = []
    /// Copie différente qui porte elle-même un motif à risque.
    public var risky = false
    /// Actions dans l'ordre : la première est la principale.
    public var actions: [Action] = []
    /// Pourquoi il n'y a pas de bouton, le cas échéant.
    public var note: String?
}

public enum Action: String, Sendable, CaseIterable {
    case disable, uninstall, keepRisk, relink, unlink, align, keepCopy, updateAll, regain

    public var label: String {
        switch self {
        case .disable: tr("Désactiver")
        case .uninstall: tr("Désinstaller")
        case .keepRisk: tr("Relu, je le garde")
        case .relink: tr("Réparer le lien")
        case .unlink: tr("Retirer le lien")
        case .align: tr("Aligner sur la version commune")
        case .keepCopy: tr("Garder cette copie")
        case .updateAll: tr("Tout mettre à jour")
        case .regain: tr("Redonner l’accès")
        }
    }
    /// Libellé court du bouton principal d'une carte.
    public var short: String {
        switch self {
        case .relink: tr("Réparer")
        case .unlink: tr("Retirer")
        case .align: tr("Aligner")
        case .keepRisk, .keepCopy: tr("Garder")
        case .updateAll: tr("Mettre à jour")
        default: label
        }
    }
    /// Ces gestes n'écrivent rien dans les skills : pas de confirmation.
    public var needsConfirmation: Bool { ![.keepRisk, .keepCopy, .regain].contains(self) }
    public var isDestructive: Bool { [.uninstall, .unlink, .align].contains(self) }
}

extension MachineState {
    /// Longueur à laquelle Claude Code coupe une description dans sa liste de skills.
    static let descriptionCut = 1536

    /// Mises à jour prises par le geste groupé. Une version gardée par l'utilisateur, un homonyme de dossier
    /// ou une version retenue par le moteur sont laissés de côté.
    public func groupedUpdates(held: Set<String> = []) -> [Row] {
        mine.filter { $0.hasUpdate && $0.isWritable && $0.strictFolder != nil && $0.reviewed?.update == nil && !held.contains($0.folder ?? "") }
    }

    public func points(held: Set<String> = []) -> [Point] {
        // Un seul point par lieu refusé, avant ceux de chaque skill.
        var out = denied.map { Point(id: "denied:" + $0.path, kind: .denied, level: .look, title: tr("« \(Location.last($0.path)) » illisible"), text: $0.text, place: $0.path) }

        for row in mine {
            let ag = row.ag ?? [:]
            let reviewedRisk = row.reviewed?.risk == true
            let labels = (row.scan?.findings ?? []).compactMap(\.title).uniqued().joined(separator: ", ")

            // Motif présent seulement dans des copies différentes : la ligne de chaque copie le dit déjà.
            let risks = row.risks ?? []
            let onlyInCopies = !risks.isEmpty && risks.allSatisfy { ag[$0.agent] == "div" }
            if row.isRisky, row.isOn, !reviewedRisk, !onlyInCopies {
                out.append(Point(id: "risk:" + row.id, kind: .risk, level: .bad, title: row.name,
                                 text: labels.isEmpty ? tr("Ce skill porte un motif à risque.") : labels + ".", row: row))
            }
            if row.hasUpdate, let folder = row.folder, held.contains(folder) {
                out.append(Point(id: "held:" + row.id, kind: .held, level: .bad, title: row.name,
                                 text: tr("La nouvelle version contient un motif à risque. Elle n’a pas été installée."), row: row))
            }
            for id in ag.keys.sorted() {
                let place = agentName(id)
                switch ag[id] {
                case "ko":
                    let unplugged = row.offline?.contains(id) == true
                    out.append(Point(id: "link:\(row.id):\(id)", kind: .link, level: .look, title: row.name,
                                     text: unplugged ? tr("Lien vers un disque débranché dans \(place).") : tr("Lien cassé dans \(place)."), row: row, agent: id))
                case "div":
                    let risky = !reviewedRisk && risks.contains { $0.agent == id }
                    if risky {
                        out.append(Point(id: "copy:\(row.id):\(id)", kind: .copy, level: .bad, title: row.name,
                                         text: tr("Copie différente dans \(place), avec un motif à risque."), row: row, agent: id, risky: true))
                    } else if row.reviewed?.copy?.contains(id) != true {
                        let cache = row.cacheOnly?.contains(id) == true
                        out.append(Point(id: "copy:\(row.id):\(id)", kind: .copy, level: .look, title: row.name,
                                         text: cache ? tr("\(place) a des fichiers __pycache__ en plus, créés par Python.") : tr("\(place) n’a pas la même copie que les autres agents."), row: row, agent: id))
                    }
                case "nc":
                    out.append(Point(id: "nc:\(row.id):\(id)", kind: .unchecked, level: .look, title: row.name,
                                     text: tr("Copie trop lourde pour être comparée dans \(place)."), row: row, agent: id))
                default: break
                }
            }
            if row.isOn, let chars = row.chars, chars > Self.descriptionCut {
                out.append(Point(id: "long:" + row.id, kind: .long, level: .info, title: row.name,
                                 text: tr("Description trop longue : Claude Code la coupe dans sa liste."), row: row))
            }
        }
        let updates = groupedUpdates(held: held)
        let others = mine.count { $0.hasUpdate && !held.contains($0.folder ?? "") } - updates.count
        let left = others == 0 ? "" : others == 1 ? tr(" Une autre est laissée de côté : gardée par vous, ou à gérer ailleurs.") : tr(" \(others) autres sont laissées de côté : gardées par vous, ou à gérer ailleurs.")
        if !updates.isEmpty {
            out.append(Point(id: "updates", kind: .updates, level: .update,
                             title: updates.count == 1 ? updates[0].name : tr("\(updates.count) mises à jour"),
                             text: tr("Nouvelle version, contrôlée avant d’être installée.") + left, rows: updates))
        }
        for i in out.indices { out[i].propose() }
        // Tri stable : du plus grave au moins grave.
        return out.enumerated().sorted { ($0.element.level.rawValue, $0.offset) < ($1.element.level.rawValue, $1.offset) }.map(\.element)
    }
}

extension Point {
    mutating func propose() {
        guard let row else { actions = kind == .updates ? [.updateAll] : kind == .denied ? [.regain] : []; return }
        if row.scope == "project" { note = tr("Skill de projet : gérez-le depuis le dossier du projet."); return }
        if row.kind == "plugin" { note = tr("Skill de plugin : gérez-le depuis son plugin."); return }
        if row.ambiguous == true { note = tr("Deux skills portent ce nom de dossier : renommez l’un des deux."); return }
        guard row.folder != nil else { note = tr("Le nom du dossier de ce skill n’est pas valide."); return }

        switch kind {
        case .risk: actions = [.disable, .uninstall, .keepRisk]
        case .link:
            switch agent.flatMap({ row.fix?[$0] }) {
            case "relink": actions = [.relink, .unlink]
            case "unlink": actions = [.unlink]
            default: note = tr("Ce lien n’a pas été posé par Skill Advisor.")
            }
        case .copy:
            // Une entrée qui est un lien n'a rien à aligner ; une copie à risque ne se garde jamais en un clic.
            let linked = agent.map { row.linked?.contains($0) == true } ?? false
            actions = (linked ? [] : [.align]) + (risky ? [.keepRisk, .disable, .uninstall] : [.keepCopy])
        case .long: actions = [.disable]
        case .held: note = tr("Votre version actuelle reste en place.")
        case .unchecked, .updates, .denied: break
        }
        actions.removeAll { action in
            switch action {
            // Sans l'empreinte de ce qui est affiché, le moteur refuserait la marque.
            case .keepRisk: row.mark?.risk == nil
            case .keepCopy: agent.flatMap { row.mark?.copy?[$0] ?? nil } == nil
            case .relink, .unlink, .align: row.strictFolder == nil
            default: false
            }
        }
    }
}

// MARK: - Cartes

/// Ce que la liste montre : un point à voir, ou un point réglé pendant cette séance (il garde sa place).
public enum Card: Sendable, Equatable, Identifiable {
    case point(Point)
    case solved(Solved)

    public struct Solved: Sendable, Equatable {
        public var id: String
        public var title: String
        public var text: String
        public var undo: Undo?
        public init(id: String, title: String, text: String, undo: Undo?) {
            self.id = id
            self.title = title
            self.text = text
            self.undo = undo
        }
    }
    public var id: String {
        switch self {
        case .point(let p): p.id
        case .solved(let s): s.id
        }
    }
}

extension [Card] {
    /// Remet la liste à jour sans la faire sauter : chaque carte garde sa place, un point réglé reste coché,
    /// un point revenu (geste annulé, contenu changé) reprend la place de sa carte cochée.
    public func merged(with points: [Point], solving solved: Card.Solved? = nil) -> [Card] {
        var fresh = Dictionary(points.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        var out: [Card] = []
        for card in self {
            if let p = fresh.removeValue(forKey: card.id) { out.append(.point(p)) }
            else if let solved, solved.id == card.id { out.append(.solved(solved)) }
            else if case .solved = card { out.append(card) }
        }
        out += points.filter { fresh[$0.id] != nil }.map { .point($0) }
        return out
    }
}

extension Sequence where Element: Hashable {
    public func uniqued() -> [Element] {
        var seen = Set<Element>()
        return filter { seen.insert($0).inserted }
    }
}

extension String {
    /// Le catalogue coupe les longues descriptions n'importe où : on finit sur un mot entier, avec des points de suspension.
    public var wholeWords: String {
        let text = trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.count >= 150, let last = text.last, last.isLetter || last.isNumber || last == ",", let cut = text.lastIndex(of: " ") else { return text }
        return text[..<cut].trimmingCharacters(in: CharacterSet(charactersIn: " ,;:(-")) + "…"
    }
}
