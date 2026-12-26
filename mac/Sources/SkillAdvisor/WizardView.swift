import SkillAdvisorKit
import SwiftUI

/// Assistant du premier lancement : six étapes, à passer d'un clic. Rien n'est installé, et aucun lieu protégé n'est lu sans clic.
struct WizardView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityReduceMotion) private var still
    var wizard: Wizard
    var motion: MascotMotion

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                HStack(spacing: 7) {
                    ForEach(Wizard.Step.allCases, id: \.self) { s in
                        Capsule().fill(Color.ink.opacity(s.rawValue <= wizard.step.rawValue ? 1 : 0.28)).frame(width: s == wizard.step ? 34 : 10, height: 10)
                    }
                }
                .accessibilityHidden(true)
                Spacer()
                Text("\(wizard.step.name), étape \(wizard.step.rawValue + 1) sur \(Wizard.Step.allCases.count)").font(.title(15)).foregroundStyle(Color.ink)
            }
            // Les boutons de la fenêtre restent au-dessus des points.
            .padding(.top, 18)
            HStack(alignment: .center, spacing: 40) {
                VStack(alignment: .leading, spacing: 12) {
                    MascotView(mood: mood, cheers: wizard.step == .summary ? 1 : 0, motion: motion).frame(maxWidth: 260, maxHeight: 270)
                    Text(title).font(.title(35)).tracking(-0.7).foregroundStyle(Color.ink).wraps().accessibilityAddTraits(.isHeader)
                    Text(detail).font(.body(16.5)).foregroundStyle(Color.ink.opacity(0.88)).wraps()
                    if let trouble { Callout(text: trouble, tone: .bad) }
                }
                .frame(minWidth: 300, idealWidth: 360, maxWidth: 380, alignment: .leading)
                // Centrée tant qu'elle tient dans la fenêtre, défilante ensuite.
                GeometryReader { box in
                    ScrollView { VStack(alignment: .leading, spacing: 0) { card }.card(24).frame(maxWidth: .infinity, minHeight: box.size.height) }
                        .scrollBounceBehavior(.basedOnSize)
                }
                .frame(minWidth: 480, maxWidth: 720)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            HStack(spacing: 10) {
                if wizard.step != .summary { bare("Passer la configuration") { model.finishWizard() }.padding(.leading, -8) }
                Spacer()
                if let working = wizard.working { Working(text: working) }
                if wizard.step != .welcome { bare("Retour") { model.move(-1) }.disabled(wizard.working != nil) }
                Button(next) { model.advance() }.buttonStyle(Pill(height: 48)).keyboardShortcut(.defaultAction).disabled(wizard.working != nil || (wizard.step == .needs && wizard.node == .looking))
            }
        }
        .padding(.horizontal, 34).padding(.top, 26).padding(.bottom, 24)
        .animation(still ? nil : .spring(duration: 0.45, bounce: 0.15), value: wizard.step)
        .onChange(of: wizard.step) { AccessibilityNotification.Announcement("\(wizard.step.name), étape \(wizard.step.rawValue + 1) sur \(Wizard.Step.allCases.count)").post() }
    }

    private func bare(_ text: String, act: @escaping () -> Void) -> some View {
        Button(action: act) { Text(text).font(.title(15)).foregroundStyle(Color.ink).padding(.horizontal, 8).frame(height: 44).contentShape(.rect) }.buttonStyle(.plain)
    }

    // MARK: Textes

    private var nodeMissing: Bool { if case .missing = wizard.node { true } else { false } }
    private var refused: Bool { model.locations.contains { $0.status == .refused } }
    private var next: String {
        switch wizard.step {
        case .welcome: "Commencer"
        case .needs where nodeMissing: "Revérifier"
        case .summary: "Voir ma machine"
        default: "Continuer"
        }
    }
    private var mood: Mood {
        if wizard.working != nil { return .thinking }
        return (wizard.step == .needs && nodeMissing) || (wizard.step == .places && refused) || wizard.trouble != nil ? .sad : .happy
    }
    private var title: String { ["Bienvenue dans Skill Advisor", "Voyons si tout est là", "Où sont vos projets ?", "Qui équipe-t-on ?", "Gardons la base fraîche", "C’est prêt"][wizard.step.rawValue] }
    private var detail: String {
        ["Je regarde les skills, plugins et serveurs MCP de vos agents. Je signale ce qui cloche et je vous aide à choisir.",
         "Deux outils et un bon emplacement. Je vérifie seul, vous corrigez si besoin.",
         "macOS protège certains endroits. Vérifiez seulement ceux où vous rangez des projets.",
         "Voici les agents trouvés. Ceux qui sont allumés recevront les skills que vous installerez.",
         "De nouveaux skills, plugins et serveurs MCP sortent chaque jour.",
         "Tout se change plus tard dans Réglages."][wizard.step.rawValue]
    }
    private var trouble: String? {
        if let t = wizard.trouble { return t }
        switch wizard.step {
        case .needs: if case .missing(let why) = wizard.node { return why + " Au retour, je revérifie seul." }
        case .places where refused: return "macOS a noté votre refus et ne reposera peut-être pas la question. Ouvrez Réglages Système, allumez Skill Advisor dans Fichiers et dossiers, puis revenez : je revérifie seul."
        default: break
        }
        return nil
    }

    // MARK: Cartes

    @ViewBuilder private var card: some View {
        switch wizard.step {
        case .welcome:
            SetupRow("square.stack.3d.up", "Vos skills, plugins et serveurs MCP au même endroit", "Avec les doublons, les liens cassés et les risques signalés.")
            SetupRow("folder", "Vos fichiers restent sur ce Mac", "Rien n’est envoyé. Seules les listes publiques sont téléchargées.")
            SetupRow("key", "Aucun accès demandé sans votre clic", "Vous choisissez chaque dossier et chaque disque.")
            SetupRow("checkmark", "Aucun skill n’est installé pendant ces étapes", "Je regarde, vous décidez ensuite.", last: true)
        case .needs: needs
        case .places: LocationRows(setup: true)
        case .agents: AgentRows()
        case .base: base
        case .summary: summary
        }
    }

    @ViewBuilder private var needs: some View {
        SetupRow("server.rack", "Node.js", "Version 22.20 ou plus. C’est le moteur de l’application.") {
            switch wizard.node {
            case .looking: ProgressView().controlSize(.small)
            case .found(let v): Tag("Trouvé, \(v)", .ok)
            case .missing: Tag("Absent", .bad); Button("Ouvrir nodejs.org") { NSWorkspace.shared.open(URL(string: "https://nodejs.org/fr/download")!) }.buttonStyle(Pill(quiet: true))
            }
        }
        SetupRow("link", "Git", wizard.git == .asked ? "L’installateur d’Apple est ouvert. Je revérifie à votre retour." : "Sert à installer des skills depuis GitHub.") {
            switch wizard.git {
            case .looking: ProgressView().controlSize(.small)
            case .found: Tag("Trouvé", .ok)
            case .missing, .asked: Tag("Absent", .warn); Button("Installer") { model.installGit() }.buttonStyle(Pill(quiet: true)).help("Ouvre l’installateur des outils d’Apple").disabled(wizard.git == .asked)
            }
        }
        SetupRow("archivebox", "Emplacement", spot, last: true) {
            switch wizard.spot {
            case .applications: Tag("Dans Applications", .ok)
            case .elsewhere: Tag("Hors d’Applications", .info)
            case .image, .failed: Button("Déplacer dans Applications") { model.moveToApplications() }.buttonStyle(Pill(quiet: true))
            case .other: Button("Montrer") { Panels.reveal("/Applications/Skill Advisor.app") }.buttonStyle(Pill(quiet: true))
            case .moving: ProgressView().controlSize(.small)
            }
        }
        if wizard.git == .missing || wizard.git == .asked { Callout(text: "Sans Git, vous pouvez continuer. Seules les installations depuis GitHub attendront.", tone: .warn).padding(.top, 14) }
    }

    private var spot: String {
        switch wizard.spot {
        case .applications: "L’application gardera ses accès."
        case .elsewhere: "Rangez-la dans Applications quand vous voudrez."
        case .image: "Lancée depuis l’image disque, l’application perdrait ses accès."
        case .other(let v): "La version \(v) est déjà dans Applications. Ouvrez-la, ou remplacez-la depuis le Finder."
        case .moving: "Copie en cours, je me rouvre ensuite."
        case .failed(let why): why
        }
    }

    @ViewBuilder private var base: some View {
        @Bindable var model = model
        SetupRow("arrow.clockwise", "Mettre la base à jour chaque jour", "Au lancement, puis une fois par jour si l’application reste ouverte.") {
            Switch(label: "Mettre la base à jour chaque jour", on: model.base?.daily ?? true) { model.setBase(daily: $0) }
        }
        SetupRow("square.stack.3d.up", "Contenu de la base", content) { BaseCheck() }
        choice("Signaler les nouveautés") { Filters(options: NewsChoice.allCases.map { ($0, $0.title) }, pick: Binding(get: { model.base?.news ?? .mine }, set: { model.setBase(news: $0) }), fill: .soft) }
        Divider().overlay(Color.line)
        choice("Apparence") { Filters(options: [(Look.system, "Comme le Mac"), (.light, "Claire"), (.dark, "Sombre")], pick: $model.look, fill: .soft) }
    }
    private func choice(_ title: String, @ViewBuilder _ picker: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 9) { Text(title).font(.title(15.5)).foregroundStyle(Color.ink); picker() }.padding(.vertical, 13)
    }
    private var content: String {
        guard let b = model.base, let s = b.catalog("skills"), let p = b.catalog("plugins"), let m = b.catalog("mcp") else { return "Lecture…" }
        let text = "\((s.rated ?? 0).grouped) skills notés, \(p.count.grouped) plugins, \(m.count.grouped) serveurs MCP"
        return model.baseFailed ? "Copie du \(Dates.day(s.generatedAt) ?? "?") utilisée en attendant. " + text : text
    }

    @ViewBuilder private var summary: some View {
        let places = model.locations, ok = places.count { $0.status == .ok }, on = model.state.presentAgents.count { $0.target == true }
        SetupRow("folder", ok == 0 ? "Aucun dossier de projets ajouté" : ok.of("endroit accessible", "endroits accessibles") + ", en plus de vos agents",
                 places.contains { $0.status == .refused || $0.status == .lost } ? "Un accès est refusé : ses skills ne seront pas lus." : ok == 0 ? "Vous pourrez en ajouter plus tard dans Réglages." : "Un disque débranché sera relu à son retour.") {
            if ok == 0 || refused { Button("Y revenir") { wizard.step = .places }.buttonStyle(Pill(quiet: true)) }
        }
        SetupRow("cpu", on.of("agent allumé", "agents allumés"), "Ils recevront vos prochaines installations.")
        SetupRow("arrow.clockwise", model.base?.daily == false ? "Base mise à jour à la main" : "Base mise à jour chaque jour", "Rien ne s’installe tout seul, je signale seulement.")
        SetupRow("exclamationmark.shield", model.pending == 0 ? "Rien à regarder" : model.pending.of("point à regarder", "points à regarder"), model.pending == 0 ? "Vos skills sont en ordre." : kinds, last: true)
    }
    private var kinds: String {
        let names: [Point.Kind: (String, String)] = [.risk: ("skill à contrôler", "skills à contrôler"), .link: ("lien cassé", "liens cassés"), .copy: ("copie différente", "copies différentes"), .updates: ("groupe de mises à jour", "groupes de mises à jour"),
                                                    .denied: ("accès refusé", "accès refusés"), .unchecked: ("copie non comparée", "copies non comparées"), .held: ("version retenue", "versions retenues"), .long: ("description trop longue", "descriptions trop longues")]
        let all = Dictionary(grouping: model.pendingPoints, by: \.kind)
        return model.pendingPoints.map(\.kind).uniqued().compactMap { k in names[k].map { all[k]!.count.of($0.0, $0.1) } }.listed + "."
    }
}

// MARK: Pièces partagées avec Réglages

/// Une ligne : icône, titre, note, puis l'état ou l'action.
struct SetupRow<Trailing: View>: View {
    var symbol: String, title: String, note: String, last: Bool
    @ViewBuilder var trailing: Trailing
    init(_ symbol: String, _ title: String, _ note: String, last: Bool = false, @ViewBuilder trailing: () -> Trailing = { EmptyView() }) {
        self.symbol = symbol; self.title = title; self.note = note; self.last = last; self.trailing = trailing()
    }
    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 13) {
                Image(systemName: symbol).font(.system(size: 16, weight: .medium)).foregroundStyle(Color.ink).frame(width: 40, height: 40).background(Color.soft, in: .rect(cornerRadius: 13, style: .continuous)).accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(.title(15.5)).foregroundStyle(Color.ink).wraps()
                    Text(note).font(.body(13.5)).foregroundStyle(Color.inkSoft).wraps()
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                HStack(spacing: 8) { trailing }.fixedSize()
            }
            .padding(.vertical, 10)
            if !last { Divider().overlay(Color.line) }
        }
        .accessibilityElement(children: .contain)
    }
}

struct Callout: View {
    var text: String
    var tone: Tone
    var body: some View {
        Text(text).font(.body(14)).foregroundStyle(tone.ink).wraps().textSelection(.enabled)
            .padding(.horizontal, 16).padding(.vertical, 12).frame(maxWidth: .infinity, alignment: .leading)
            .background(tone.fill, in: .rect(cornerRadius: 18, style: .continuous))
    }
}

/// Les lieux et leur accès. `setup` : dans l'assistant ; sinon dans Réglages.
struct LocationRows: View {
    @Environment(AppModel.self) private var model
    var setup = false

    var body: some View {
        SetupRow("cpu", "Dossiers de vos agents", setup ? "Pas d’autorisation à donner pour ceux-là." : "Pas d’autorisation à donner") { Tag("Accessible", .ok) }
        ForEach(model.locations) { place in
            SetupRow(place.volume?.network == true ? "externaldrive.connected.to.line.below" : place.volume != nil || place.status == .away ? "externaldrive" : "folder", place.title, note(place)) {
                if model.checking.contains(place.path) { Working(text: "Je vérifie…") } else { state(place) }
            }
            .help(model.tilde(place.path))
        }
        HStack(spacing: 8) {
            Button("Ajouter un dossier…") { model.addFolder() }.buttonStyle(Pill(quiet: true))
            if !setup { Button("Relancer l’assistant") { model.restartWizard() }.buttonStyle(Pill(quiet: true)).disabled(model.busy != nil) }
        }
        .padding(.top, 14)
        .onAppear { model.volumes = Volume.mounted() }
    }

    @ViewBuilder private func state(_ place: Location) -> some View {
        switch place.status {
        case .new: Button("Vérifier l’accès") { Task { await model.verify(place.path) } }.buttonStyle(Pill(quiet: true))
        case .ok: Tag("Accessible", .ok)
        case .refused: Tag("Refusé", .bad); Button("Ouvrir Réglages") { model.openPrivacy(place.path) }.buttonStyle(Pill(quiet: true))
        case .lost: Tag("À redonner", .warn); Button("Redonner l’accès") { model.regain(place.path) }.buttonStyle(Pill(quiet: true))
        case .away: Tag("Non branché", .info)
        case .missing: Tag("Introuvable", .plain); Button("Revérifier") { Task { await model.verify(place.path) } }.buttonStyle(Pill(quiet: true))
        }
    }

    private func note(_ place: Location) -> String {
        switch place.status {
        case .new: place.volume.map { v in v.size.map { "Branché, " + (($0 + 500_000_000) / 1_000_000_000 * 1_000_000_000).formatted(.byteCount(style: .file).locale(Locale(identifier: "fr_FR"))) } ?? "Branché" } ?? "Dossier protégé par macOS"
        case .ok: "Je peux y lire vos projets" + (setup ? "" : place.at.map { ", vérifié le " + Dates.day($0) } ?? "")
        case .refused: "macOS ne me laisse pas lire cet endroit"
        case .lost: "macOS ne me laisse plus lire cet endroit"
        case .away: "Je le vérifierai quand il sera là"
        case .missing: "Ce dossier n’existe pas"
        }
    }
}

private struct AgentRows: View {
    @Environment(AppModel.self) private var model
    @State private var adding = false

    var body: some View {
        let here = model.state.presentAgents
        ForEach(here) { a in
            SetupRow(a.custom == true ? "folder" : "cpu", a.name, a.contents) {
                Switch(label: a.name, on: a.target == true) { on in
                    if let ids = model.state.targets(switching: a, on: on) { model.perform(.setTargets(ids)) } else { model.wizard?.trouble = "Gardez au moins un agent allumé : sinon rien ne pourrait être installé." }
                }
                .disabled(model.busy != nil)
            }
        }
        if here.isEmpty { Empty("Aucun agent trouvé. Installez Claude Code, Cursor ou un autre agent, ou ajoutez un dossier ci-dessous.") }
        if here.count(where: { $0.universal == true }) > 1 { Small("Les agents qui lisent le dossier partagé s’activent ensemble : une seule copie leur sert à tous.").padding(.vertical, 10) }
        if let notice = model.notice, notice.failed { Callout(text: notice.text, tone: .bad).padding(.vertical, 8) }
        if adding { AddAgent().padding(.top, 12) } else { Button("Ajouter un agent…") { adding = true }.buttonStyle(Pill(quiet: true)).padding(.top, 14) }
    }
}

/// « Vérifier maintenant », son avancement et son résultat.
struct BaseCheck: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        if model.baseBusy { Working(text: "Mise à jour…") } else {
            if model.baseFailed { Tag(model.base?.isPartial == true ? "En partie à jour" : "Base injoignable", .warn) } else if model.base?.ok == true { Tag("À jour", .ok) }
            if model.base?.ok != true || model.baseFailed { Button(model.baseFailed ? "Réessayer" : "Vérifier maintenant") { model.updateBase(force: true) }.buttonStyle(Pill(quiet: true)) }
        }
    }
}
