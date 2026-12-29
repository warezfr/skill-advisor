import SkillAdvisorKit
import SwiftUI

/// Conseil : de ce qu'on veut construire aux skills installés, en cinq étapes.
struct AdviceView: View {
    @Environment(AppModel.self) private var model
    private var plan: Planner { model.planner }

    var body: some View {
        Page(title: title, detail: detail) {
            // Pendant une installation, la sélection reste : elle est en train d'être écrite.
            if plan.step != .goal { Button(tr("Recommencer"), systemImage: "arrow.counterclockwise") { plan.restart() }.buttonStyle(Pill(quiet: true)).disabled(plan.run != nil) }
        } content: {
            StepBar()
            if let error = model.bookError { Empty(error).background(Color.card, in: .rect(cornerRadius: 26)) } else if model.book == nil { ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity) } else {
                switch plan.step {
                case .goal: GoalStep()
                case .questions: QuestionStep()
                case .picks: PickStep()
                case .install: InstallStep()
                case .guide: GuideStep()
                }
            }
        }
    }

    private var title: String {
        switch plan.step {
        case .goal: tr("Que voulez-vous construire ?")
        case .questions: model.goal?.title ?? tr("Vos réponses")
        case .picks: tr("Vos recommandations")
        case .install: plan.fates.isEmpty && plan.run == nil && !plan.remaining.isEmpty ? tr("Installer ") + plan.remaining.count.of("skill", "skills") : tr("Installation")
        case .guide: tr("C’est installé")
        }
    }
    private var detail: String {
        switch plan.step {
        case .goal: model.book.map { tr("\($0.scenarios.count.grouped) scénarios dans \($0.families.count) familles") } ?? tr("Chargement du conseil…")
        case .questions: tr("Chaque réponse est facultative et reste modifiable")
        case .picks: tr("\(model.scenario?.title ?? model.goal?.title ?? ""), classées par note et par réponses")
        case .install: plan.fates.isEmpty ? tr("Rien n’est écrit avant votre accord") : plan.settled.count.of("skill en place", "skills en place") + tr(" sur \(plan.basket.count)")
        case .guide: tr("Comment vous en servir maintenant")
        }
    }
}

struct StepBar: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        let plan = model.planner
        HStack(spacing: 6) {
            ForEach(Planner.Step.allCases) { step in
                let on = plan.step == step, past = step.rawValue < plan.step.rawValue && opens(step)
                Button { plan.step = step } label: {
                    HStack(spacing: 7) {
                        Group { if past { Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)) } else { Text(step.rawValue + 1, format: .number) } }
                        Text(step.title)
                    }
                    .font(.title(13.5)).lineLimit(1).fixedSize()
                    .foregroundStyle(on ? Color.accentInk : .ink)
                    .padding(.horizontal, 14).frame(height: 33)
                    .background(on ? Color.accent : Color.card.opacity(opens(step) ? 1 : 0.55), in: .capsule)
                    .contentShape(.capsule)
                }
                .buttonStyle(.plain)
                .disabled(!opens(step))
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }

    private func opens(_ step: Planner.Step) -> Bool {
        let plan = model.planner
        return switch step {
        case .goal: true
        case .questions: plan.goal != nil
        case .picks: plan.advice != nil
        case .install: !plan.basket.isEmpty
        case .guide: !plan.settled.isEmpty
        }
    }
}

// MARK: 1. Objectif

private struct GoalStep: View {
    @Environment(AppModel.self) private var model
    @State private var found: [String] = []

    var body: some View {
        @Bindable var plan = model.planner
        let book = model.book!
        Split {
            VStack(alignment: .leading, spacing: 10) {
                SearchField(prompt: tr("Page web, landing page, front, application macOS…"), text: $plan.query, fill: .soft)
                if !plan.query.trimmingCharacters(in: .whitespaces).isEmpty {
                    results(found.compactMap { id in book.scenarios.first { $0.id == id } }, none: tr("Aucun scénario ne correspond. Partez d’un objectif ci-dessous."))
                } else if let family = plan.family {
                    results(book.scenarios.filter { $0.family == family }, none: "")
                }
            }
            .card(14)
            VStack(alignment: .leading, spacing: 14) {
                Heading(tr("Partir d’un objectif"), book.goals.count)
                HStack(alignment: .top, spacing: 14) {
                    ForEach(book.groups) { group in
                        VStack(alignment: .leading, spacing: 0) {
                            Small(group.title).padding(.bottom, 5)
                            ForEach(group.goals, id: \.self) { id in
                                if let goal = book.goals.first(where: { $0.id == id }) {
                                    Button { model.start(goal) } label: {
                                        Text(goal.title).font(.title(14)).foregroundStyle(Color.ink).multilineTextAlignment(.leading)
                                            .frame(maxWidth: .infinity, minHeight: 38, alignment: .leading).padding(.vertical, 3).contentShape(.rect)
                                    }
                                    .buttonStyle(.plain).help(goal.hint)
                                    if id != group.goals.last { Divider().overlay(Color.line) }
                                }
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .topLeading)
                    }
                }
            }
            .card()
        } detail: {
            VStack(alignment: .leading, spacing: 12) {
                Heading(tr("Familles"), book.families.count)
                Flow { ForEach(book.families) { f in Chip(text: "\(f.title) \(f.count)", on: plan.family == f.id && plan.query.isEmpty) { plan.query = ""; plan.family = plan.family == f.id ? nil : f.id } } }
            }
            .card()
            if !plan.basket.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Heading(tr("Votre sélection"), plan.basket.count)
                    Small(plan.basket.map(\.name).listed)
                    Button(tr("Installer…")) { plan.step = .install }.buttonStyle(Pill(wide: true))
                }
                .card()
            }
        }
        .task(id: plan.query) {
            let text = plan.query
            guard !text.trimmingCharacters(in: .whitespaces).isEmpty else { found = []; return }
            let ids = (try? await model.advisor?.scenarios(matching: text)) ?? []
            if !Task.isCancelled { found = ids }
        }
    }

    @ViewBuilder private func results(_ list: [AdviceBook.Scenario], none: String) -> some View {
        if list.isEmpty { Empty(none) }
        VStack(spacing: 0) {
            ForEach(list) { s in
                PickRow(title: s.title, text: s.hint, on: false) { model.start(s) } leading: {} trailing: {
                    HStack(spacing: 10) {
                        Text(model.book?.families.first { $0.id == s.family }?.title ?? "").font(.body(12.5)).foregroundStyle(Color.inkSoft).lineLimit(1).fixedSize()
                        Image(systemName: "chevron.right").font(.system(size: 11, weight: .semibold)).foregroundStyle(Color.inkSoft).accessibilityHidden(true)
                    }
                }
            }
        }
    }
}

// MARK: 2. Questions

private struct QuestionStep: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Split {
            ForEach(model.goal?.questions ?? []) { q in
                VStack(alignment: .leading, spacing: 11) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(q.text).font(.title(16)).foregroundStyle(Color.ink).wraps()
                        if q.multi { Small(tr("Plusieurs choix possibles")) }
                    }
                    Flow(spacing: 8) { ForEach(q.options) { o in Chip(text: o.label, on: model.planner.answers[q.id]?.contains(o.id) == true) { model.answer(q, o.id) } } }
                }
                .card(18)
            }
        } detail: {
            VStack(alignment: .leading, spacing: 12) {
                if let s = model.scenario {
                    Heading(s.title)
                    Small(tr("Ce scénario a rempli les réponses. Changez celles qui ne vous vont pas."))
                } else {
                    Heading(tr("Ce que vous voulez faire"))
                    Small(model.goal?.hint ?? "")
                }
                Button(tr("Voir les recommandations")) { model.advise(then: .picks) }.buttonStyle(Pill(wide: true)).keyboardShortcut(.defaultAction)
            }
            .card()
        }
    }
}

// MARK: 3. Recommandations

private struct PickStep: View {
    @Environment(AppModel.self) private var model
    @State private var open: String?

    var body: some View {
        let plan = model.planner
        if let advice = plan.advice {
            Split {
                VStack(spacing: 2) {
                    if advice.dropped { note(tr("Vos réponses s’éloignent du scénario de départ : le classement suit maintenant vos réponses.")) }
                    if advice.thin { note(tr("Peu de skills fiables sur ce sujet. Les suivants s’en approchent.")) }
                    ForEach(advice.skills.filter { $0.weak == nil }) { PickLine(pick: $0, reasons: true, open: $open) }
                    let others = advice.skills.filter { $0.weak != nil }
                    if !others.isEmpty {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(tr("Autres pistes")).font(.title(15)).foregroundStyle(Color.ink).accessibilityAddTraits(.isHeader)
                            Small(tr("Bien notées, mais plus loin de votre projet. Rien n’y est coché d’office."))
                        }
                        .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 10).padding(.top, 16).padding(.bottom, 6)
                        ForEach(others) { PickLine(pick: $0, reasons: true, open: $open) }
                    }
                    if advice.skills.count < advice.total {
                        Button(tr("Afficher plus, \((advice.total - advice.skills.count).grouped) restants")) { model.moreAdvice() }.buttonStyle(Pill(quiet: true)).padding(.top, 8)
                    }
                }
                .card(10)
            } detail: {
                BasketCard()
                if let open {
                    ReportCard(id: open) { self.open = nil }
                } else {
                    answersCard
                    hints(advice)
                }
            }
        }
    }

    private func note(_ text: String) -> some View {
        Text(text).font(.body(13.5)).foregroundStyle(Tone.warn.ink).wraps().padding(12).frame(maxWidth: .infinity, alignment: .leading)
            .background(Tone.warn.fill, in: .rect(cornerRadius: 16)).padding(.bottom, 4)
    }

    private var answersCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack { Heading(tr("Vos réponses")); Spacer(); Button(tr("Modifier")) { model.planner.step = .questions }.buttonStyle(Pill(quiet: true, height: 32)) }
            ForEach(model.goal?.questions ?? []) { q in
                let labels = q.options.filter { model.planner.answers[q.id]?.contains($0.id) == true }.map(\.label)
                VStack(alignment: .leading, spacing: 1) {
                    Small(q.text)
                    Text(labels.isEmpty ? tr("Sans réponse") : labels.joined(separator: ", ")).font(.title(14)).foregroundStyle(Color.ink).wraps()
                }
            }
        }
        .card(18)
    }

    @ViewBuilder private func hints(_ advice: Advice) -> some View {
        if !advice.servers.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Heading(advice.servers.count > 1 ? tr("Serveurs MCP conseillés") : tr("Serveur MCP conseillé"))
                ForEach(advice.servers) { h in hint(h) { model.planner.openServer = h.id; model.screen = .mcp } }
            }
            .card(18)
        }
        if !advice.plugins.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Heading(advice.plugins.count > 1 ? tr("Plugins conseillés") : tr("Plugin conseillé"))
                ForEach(advice.plugins) { h in hint(h) { model.planner.openPlugin = h.id; model.screen = .plugins } }
            }
            .card(18)
        }
    }

    private func hint(_ h: Hint, go: @escaping () -> Void) -> some View {
        Button(action: go) {
            HStack(spacing: 10) {
                ScoreTile(score: h.score, size: 36)
                VStack(alignment: .leading, spacing: 1) {
                    Text(h.name).font(.title(14.5)).foregroundStyle(Color.ink).lineLimit(1)
                    Text(h.about ?? "").font(.body(12.5)).foregroundStyle(Color.inkSoft).lineLimit(2).multilineTextAlignment(.leading)
                }
                Spacer(minLength: 0)
                Image(systemName: "arrow.up.right").font(.system(size: 11, weight: .semibold)).foregroundStyle(Color.inkSoft).accessibilityHidden(true)
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }
}

/// Une ligne de skill à choisir : case, note, nom, origine, contrôle.
struct PickLine: View {
    @Environment(AppModel.self) private var model
    var pick: Pick
    var reasons = false
    @Binding var open: String?

    var body: some View {
        let here = model.installedIDs.contains(pick.id)
        PickRow(title: pick.name, text: line, on: open == pick.id) { open = open == pick.id ? nil : pick.id } leading: {
            if pick.manual == nil {
                Toggle(tr("Choisir \(pick.name)"), isOn: Binding(get: { model.planner.has(pick.id) }, set: { _ in model.planner.toggle(pick) })).labelsHidden().toggleStyle(.checkbox)
            } else { Image(systemName: "arrow.up.forward.square").foregroundStyle(Color.inkSoft).help(tr("À installer depuis sa page")).frame(width: 16) }
            ScoreTile(score: pick.score)
        } trailing: {
            if here { Tag(tr("Déjà installé"), .info) } else if pick.manual != nil { Tag(tr("À la main")) } else if pick.warn == 2 { Tag(tr("Avertissement élevé"), .bad) } else if pick.warn == 1 { Tag(pick.outside == nil ? tr("Avertissement d’audit") : tr("À regarder"), .warn) } else if !pick.checked { Tag(tr("Pas encore contrôlé")) } else if pick.score != nil { Tag(tr("Aucun avertissement"), .ok) } else { Tag(tr("Non noté")) }
        }
    }

    private var line: String {
        // Hors du classement de skills.sh, le nombre d'installations est inconnu : jamais « 0 installation ».
        var parts = [pick.source] + (pick.outside == nil ? [tr("\(pick.installs.grouped) installations")] : pick.stars.map { [tr("\($0.grouped) étoiles")] } ?? [])
        if reasons {
            if let weak = pick.weak { parts.insert(weak.hasSuffix(".") ? String(weak.dropLast()) : weak, at: 0) } else if let why = pick.why, !why.isEmpty { parts.insert(tr("Répond à : ") + why.joined(separator: ", "), at: 0) } else if let base = pick.base { parts.insert(base, at: 0) }
        }
        return parts.joined(separator: " · ")
    }
}

/// La sélection en cours, et le passage à l'installation.
struct BasketCard: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        let n = model.planner.basket.count
        HStack {
            Text(n == 0 ? tr("Aucun skill choisi") : n.of("skill choisi", "skills choisis")).font(.title(15)).foregroundStyle(.white)
            Spacer()
            Button(tr("Installer…")) { model.planner.step = .install; model.screen = .advice }.buttonStyle(Pill(quiet: true, height: 34)).disabled(n == 0)
        }
        .padding(.leading, 18).padding(.trailing, 10).frame(height: 54)
        .background(Color.dock, in: .rect(cornerRadius: 22, style: .continuous))
    }
}

/// Tout ce que l'on sait d'un skill avant de l'installer.
struct ReportCard: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    var id: String
    var close: (() -> Void)?
    @State private var report: SkillReport?
    @State private var problem: String?
    @State private var attempt = 0

    private struct Cue: Equatable { var id: String, ready: Bool, attempt: Int }

    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            if let r = report, r.pick.id == id {
                HStack(alignment: .top, spacing: 11) {
                    ScoreTile(score: r.pick.score, size: 46)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(r.pick.name).font(.title(17)).foregroundStyle(Color.ink).wraps().textSelection(.enabled)
                        Small([r.pick.source, r.stars.map { tr("\($0.grouped) étoiles") }].compactMap { $0 }.joined(separator: " · "))
                    }
                    Spacer(minLength: 0)
                    if let close {
                        Button(tr("Fermer le détail"), systemImage: "xmark", action: close).labelStyle(.iconOnly).buttonStyle(.plain).font(.system(size: 11, weight: .bold)).foregroundStyle(Color.inkSoft).frame(width: 24, height: 24).contentShape(.circle)
                    }
                }
                Text(r.pick.about?.wholeWords ?? tr("Pas de description relevée.")).font(.body(14)).foregroundStyle(Color.ink).wraps()
                if let score = r.score { ScoreBars(score: score) } else if let from = r.pick.outside {
                    Small(tr("Trouvé sur \(from), hors du classement de skills.sh : nombre d’installations et audits inconnus ici. Le conseil ne le propose donc pas."))
                    if !r.pick.checked { Small(tr("Pas encore contrôlé. Le contrôle passe à l’installation, avant toute copie dans vos agents.")) }
                } else { Small(tr("Ce skill n’a pas encore été noté ni contrôlé. Lisez son SKILL.md avant de l’installer.")) }
                if let v = r.verdict.flatMap(Verdict.init) {
                    HStack { Small(tr("Contrôle du contenu")); Spacer(); Tag(v.text, v.tone) }
                }
                if !r.findings.isEmpty { FindingList(r.findings.map { Row.Finding(label: $0.label, file: $0.file, line: $0.line, excerpt: $0.excerpt) }) }
                if !r.audits.isEmpty {
                    Small(tr("Audits indépendants"))
                    Flow { ForEach(r.audits, id: \.name) { a in Tag(a.name, a.status == "pass" ? .ok : a.status == "warn" ? .warn : .bad, symbol: a.status == "pass" ? "checkmark" : "exclamationmark").help(a.detail ?? "") } }
                }
                ForEach(r.alerts, id: \.text) { a in
                    Text(a.text).font(.body(13)).foregroundStyle((a.level == "eleve" ? Tone.bad : a.level == "moyen" ? .warn : .plain).ink).wraps()
                }
                if let facts = facts(r) { Small(facts) }
                if let manual = r.pick.manual { Small(manual) }
                Flow(spacing: 8) {
                    if r.pick.manual == nil {
                        Button(model.planner.has(id) ? tr("Retirer de la sélection") : tr("Ajouter à la sélection")) { model.planner.toggle(r.pick) }.buttonStyle(Pill(quiet: model.planner.has(id)))
                    }
                    if let url = r.pick.listing { Button(r.pick.outside == nil ? tr("Voir sur skills.sh") : tr("Voir le dépôt sur GitHub"), systemImage: "arrow.up.right") { openURL(url) }.buttonStyle(Pill(quiet: true)) }
                }
            } else if let error = model.bookError ?? problem {
                Small(error).announced(error)
                Flow(spacing: 8) {
                    if model.bookError == nil { Button(tr("Réessayer")) { attempt += 1 }.buttonStyle(Pill(quiet: true)) }
                    if let close { Button(tr("Fermer le détail"), action: close).buttonStyle(Pill(quiet: true)) }
                }
            } else { ProgressView().frame(maxWidth: .infinity, minHeight: 120) }
        }
        .card(18)
        // `book` est lu d'abord : lui seul est observé, le conseil arrive avec lui.
        .task(id: Cue(id: id, ready: model.book != nil && model.advisor != nil, attempt: attempt)) {
            problem = nil
            guard let advisor = model.advisor else { return }
            do {
                let new = try await advisor.report(id)
                guard !Task.isCancelled else { return }
                report = new
                if new == nil { problem = tr("La fiche de ce skill est introuvable dans la base.") }
            } catch {
                if !Task.isCancelled { report = nil; problem = (error as? EngineError)?.message ?? tr("Le conseil n’a pas répondu.") }
            }
        }
    }

    private func facts(_ r: SkillReport) -> String? {
        let list = [r.pushedAt.flatMap { Dates.day($0) }.map { tr("Mis à jour le \($0)") }, r.license.map { tr("licence \($0)") }, r.files.map { $0.of("fichier", "fichiers") }, r.scripts.flatMap { $0 > 0 ? $0.of("script", "scripts") : nil }].compactMap { $0 }
        return list.isEmpty ? nil : list.joined(separator: " · ")
    }
}

// MARK: 4. Installation

private struct InstallStep: View {
    @Environment(AppModel.self) private var model
    /// Second accord en cours : skill et raison.
    @State private var asking: String?

    var body: some View {
        @Bindable var plan = model.planner
        let ready = plan.remaining.filter { $0.manual == nil && plan.fates[$0.id] == nil }
        // Dès qu'une installation a commencé, les skills passent en haut : c'est là que tout se lit.
        let started = plan.run != nil || !plan.fates.isEmpty
        Split(pinned: true) {
            if started { skills }
            VStack(alignment: .leading, spacing: 14) {
                Heading(tr("Où installer"))
                if model.targets(project: plan.project).isEmpty { Small(tr("Aucun agent trouvé. Installez Claude Code, Cursor ou un autre agent, ou ajoutez un dossier dans l’écran Agents.")) }
                TargetPicker(picked: Binding(get: { model.chosenTargets }, set: { plan.targets = $0 }), project: plan.project)
                Small(tr("Portée"))
                Picker(tr("Portée"), selection: $plan.project) {
                    Text(tr("Pour moi, dans tous mes projets")).tag(false)
                    Text(model.state.project.map { tr("Seulement dans le projet \(($0 as NSString).lastPathComponent)") } ?? tr("Seulement dans un projet (ouvrez-le dans Réglages)")).tag(true)
                }
                .pickerStyle(.radioGroup).labelsHidden().font(.body(14.5)).foregroundStyle(Color.ink)
                .disabled(model.state.project == nil)
            }
            .disabled(model.busy != nil)
            .card()
            if !started { skills }
        } detail: {
            Pinned {
                VStack(alignment: .leading, spacing: 12) {
                    let written = ready.isEmpty ? plan.settled : []
                    Heading(written.isEmpty ? tr("Ce qui sera écrit") : tr("C’est en place"))
                    if !written.isEmpty { Small(written.map(\.name).listed) } else if ready.isEmpty || folders.isEmpty { Small(tr("Rien pour le moment.")) } else {
                        Small(folders.count == 1 ? tr("Dans ce dossier") : tr("Dans ces \(folders.count) dossiers"))
                        CodeBox(folders.map { $0 + "/" }.joined(separator: "\n"))
                        Small(ready.map(\.name).listed)
                    }
                    if written.isEmpty { Small(tr("Chaque skill est lu avant d’être écrit. Un motif à risque est retenu : vous lisez le passage, puis vous décidez.")) }
                }
                .card(18)
            } foot: {
                if let run = plan.run { InstallProgress(run: run) } else {
                    if started { tally }
                    if !ready.isEmpty || !started {
                        Button(ready.count == 1 ? tr("Installer 1 skill") : tr("Installer \(ready.count) skills")) { model.install(ready) }
                            .buttonStyle(Pill(wide: true)).disabled(ready.isEmpty || model.chosenTargets.isEmpty || model.busy != nil)
                    }
                    if !plan.settled.isEmpty { Button(tr("Voir le guide")) { plan.step = .guide }.buttonStyle(Pill(quiet: !ready.isEmpty, wide: true)) }
                }
            }
        }
        .onChange(of: model.state.project) { if model.state.project == nil { plan.project = false } }
    }

    /// Plusieurs agents peuvent lire le même dossier : il n'est cité, et écrit, qu'une fois.
    private var folders: [String] { model.targets(project: model.planner.project).filter { model.chosenTargets.contains($0.id) }.map(\.folder).uniqued() }

    private var skills: some View {
        VStack(alignment: .leading, spacing: 4) {
            Heading(tr("Skills"), model.planner.basket.count).padding(.horizontal, 12).padding(.bottom, 4)
            ForEach(model.planner.basket) { row($0) }
            if model.planner.basket.isEmpty { Empty(tr("Aucun skill choisi.")) }
        }
        .card(12)
    }

    /// Le bilan, une fois l'installation finie.
    private var tally: some View {
        let done = model.planner.settled.count, left = model.planner.fates.count - done
        return Flow {
            if done > 0 { Tag(done.of("installé", "installés"), .ok, symbol: "checkmark") }
            if left > 0 { Tag(left.of("à régler", "à régler"), .bad, symbol: "exclamationmark") }
        }
    }

    private func row(_ pick: Pick) -> some View {
        let fate = model.planner.fates[pick.id], run = model.planner.run
        return VStack(alignment: .leading, spacing: 10) {
            PickRow(title: pick.name, text: pick.source, on: false, leading: { ScoreTile(score: pick.score) }, trailing: {
                switch fate {
                case .installed: Tag(tr("Installé"), .ok, symbol: "checkmark")
                case .already: Tag(tr("Déjà présent"), .info)
                case .held(let v, _): Tag(v.text, v.tone)
                case .conflict: Tag(tr("Même nom présent"), .warn)
                case .failed: Tag(tr("Non installé"), .bad)
                case nil:
                    if run?.now.contains(pick.id) == true { Working(text: tr("Installation…")) } else if run?.waiting.contains(pick.id) == true { Tag(tr("En attente")) } else if pick.manual != nil { Tag(tr("À la main")) } else if pick.warn > 0 { Tag(pick.warn == 2 ? tr("Avertissement élevé") : tr("Avertissement d’audit"), pick.warn == 2 ? .bad : .warn) } else { Tag(tr("Sera installé")) }
                }
                if fate?.isDone != true, run == nil {
                    Button(tr("Retirer \(pick.name)"), systemImage: "minus") { model.planner.toggle(pick) }.labelStyle(.iconOnly).buttonStyle(.plain)
                        .font(.system(size: 11, weight: .bold)).foregroundStyle(Color.inkSoft).frame(width: 26, height: 26).background(Color.soft, in: .circle).contentShape(.circle)
                }
            })
            Group {
                switch fate {
                case .held(_, let findings):
                    if !findings.isEmpty { FindingList(findings) }
                    if asking == pick.id {
                        ConfirmBox(text: tr("\(pick.name) contient un motif à risque. Vos agents pourront suivre ces instructions."), verb: tr("Installer malgré tout"), destructive: true) { asking = nil; model.install([pick], force: true) } cancel: { asking = nil }
                    } else {
                        HStack { Button(tr("J’ai lu, l’installer…")) { asking = pick.id }.buttonStyle(Pill(danger: true)); Button(tr("Laisser")) { model.planner.toggle(pick) }.buttonStyle(Pill(quiet: true)) }
                    }
                case .conflict(let what):
                    if asking == pick.id {
                        ConfirmBox(text: tr("Le skill \(pick.name) déjà présent (\(what)) sera sauvegardé, puis remplacé."), verb: tr("Remplacer")) { asking = nil; model.install([pick], replace: true) } cancel: { asking = nil }
                    } else {
                        Small(tr("Un skill du même nom est déjà là : \(what)."))
                        HStack { Button(tr("Garder l’existant")) { model.planner.toggle(pick) }.buttonStyle(Pill()); Button(tr("Remplacer…")) { asking = pick.id }.buttonStyle(Pill(quiet: true)) }
                    }
                case .failed(let failure): FailureNote(pick: pick, failure: failure)
                default: if let manual = pick.manual { Small(manual) }
                }
            }
            .disabled(model.busy != nil)
            .padding(.leading, 63).padding(.trailing, 12)
        }
        .padding(.bottom, fate == nil ? 0 : 6)
    }
}

/// Où en est l'installation : un dépôt est téléchargé à la fois.
private struct InstallProgress: View {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityReduceMotion) private var still
    var run: Planner.Run

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Text(tr("Installation")).font(.title(15)).foregroundStyle(Color.ink)
                Spacer()
                Text(tr("\(run.done) sur \(run.total)")).font(.title(14)).monospacedDigit().foregroundStyle(Color.ink)
            }
            // La part en cours compte pour moitié : la barre avance dès le premier dépôt.
            // Dessinée ici : celle du système devient grise quand la fenêtre n'est pas au premier plan.
            Capsule().fill(Color.soft).frame(height: 8)
                .overlay(alignment: .leading) {
                    GeometryReader { g in Capsule().fill(Color.accent).frame(width: max(8, g.size.width * (Double(run.done) + Double(run.now.count) / 2) / Double(max(run.total, 1)))) }
                }
                .animation(still ? nil : .smooth, value: run)
                .accessibilityElement().accessibilityLabel(tr("Avancement")).accessibilityValue(tr("\(run.done) sur \(run.total)"))
            Small(run.stopping ? tr("Arrêt après ce dépôt…") : tr("Téléchargement et contrôle de \(run.source)"))
            if !run.waiting.isEmpty, !run.stopping { Button(tr("Arrêter après celui-ci")) { model.planner.stopRun() }.buttonStyle(Pill(quiet: true, wide: true)) }
        }
        .accessibilityElement(children: .contain)
    }
}

/// Un skill non installé : la raison, ce qu'on sait de plus, et le geste utile.
private struct FailureNote: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    var pick: Pick
    var failure: InstallFailure
    @State private var more = false

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            Text(failure.message).font(.title(14)).foregroundStyle(Tone.bad.ink).wraps().textSelection(.enabled).announced(failure.message)
            if let why { Small(why) }
            if !failure.available.isEmpty {
                Small(tr("Skills présents aujourd’hui dans ce dépôt : ") + failure.available.prefix(8).joined(separator: ", ") + (failure.available.count > 8 ? tr(" et \(failure.available.count - 8) de plus.") : "."))
            }
            if more, let detail = failure.detail { CodeBox(detail) }
            Flow(spacing: 8) {
                if failure.canRetry { Button(tr("Réessayer")) { model.install([pick]) }.buttonStyle(Pill()) } else { Button(tr("Retirer de la liste")) { model.planner.toggle(pick) }.buttonStyle(Pill()) }
                if let page = pick.page { Button(tr("Voir le dépôt"), systemImage: "arrow.up.right") { openURL(page) }.buttonStyle(Pill(quiet: true)) }
                if let detail = failure.detail {
                    Button(more ? tr("Masquer le détail") : tr("Détail technique")) { more.toggle() }.buttonStyle(Pill(quiet: true))
                    if more { Button(tr("Copier")) { Panels.copy(detail) }.buttonStyle(Pill(quiet: true)) }
                }
            }
        }
    }

    private var why: String? {
        switch failure.cause {
        case .gone: tr("Son auteur l’a retiré ou renommé. Réessayer ne changera rien.")
        case .repository: tr("Le dépôt a pu être renommé, supprimé ou rendu privé.")
        case .network, .limit, .other: nil
        }
    }
}

// MARK: 5. Guide

private struct GuideStep: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        let plan = model.planner
        Split {
            VStack(alignment: .leading, spacing: 4) {
                ForEach(plan.settled) { pick in GuideLine(name: pick.name, about: pick.about).padding(.horizontal, 6).padding(.vertical, 8) }
                if plan.settled.isEmpty { Empty(tr("Rien n’a encore été installé.")) }
            }
            .card(16)
        } detail: {
            VStack(alignment: .leading, spacing: 12) {
                Heading(tr("Pour commencer"))
                GuideText()
                Button(tr("Voir mes skills")) { model.screen = .skills }.buttonStyle(Pill(wide: true))
                Button(tr("Nouveau conseil")) { plan.restart() }.buttonStyle(Pill(quiet: true, wide: true)).disabled(plan.run != nil)
            }
            .card(18)
        }
    }
}

/// Comment appeler un skill, chez Claude Code et ailleurs.
struct GuideLine: View {
    var name: String
    var about: String?
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(name).font(.title(16)).foregroundStyle(Color.ink)
            if let about { Small(about.wholeWords) }
            CodeBox(tr("/\(name)\nUtilise le skill \(name) pour…"))
        }
    }
}

struct GuideText: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Small(tr("1. Ouvrez une nouvelle session de votre agent : il lit les skills au démarrage."))
            Small(tr("2. Dans Claude Code, tapez / suivi du nom du skill."))
            Small(tr("3. Avec un autre agent, décrivez la tâche et nommez le skill."))
        }
    }
}
