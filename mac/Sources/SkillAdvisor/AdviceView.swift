import SkillAdvisorKit
import SwiftUI

/// Conseil : de ce qu'on veut construire aux skills installés, en cinq étapes.
struct AdviceView: View {
    @Environment(AppModel.self) private var model
    private var plan: Planner { model.planner }

    var body: some View {
        Page(title: title, detail: detail) {
            if plan.step != .goal { Button("Recommencer", systemImage: "arrow.counterclockwise") { plan.restart() }.buttonStyle(Pill(quiet: true)) }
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
        case .goal: "Que voulez-vous construire ?"
        case .questions: model.goal?.title ?? "Vos réponses"
        case .picks: "Vos recommandations"
        case .install: plan.remaining.isEmpty ? "Installation" : "Installer " + plan.remaining.count.of("skill", "skills")
        case .guide: "C’est installé"
        }
    }
    private var detail: String {
        switch plan.step {
        case .goal: model.book.map { "\($0.scenarios.count.grouped) scénarios dans \($0.families.count) familles" } ?? "Chargement du conseil…"
        case .questions: "Chaque réponse est facultative et reste modifiable"
        case .picks: "\(model.scenario?.title ?? model.goal?.title ?? ""), classées par note et par réponses"
        case .install: "Rien n’est écrit avant votre accord"
        case .guide: "Comment vous en servir maintenant"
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
                SearchField(prompt: "Page web, landing page, front, application macOS…", text: $plan.query, fill: .soft)
                if !plan.query.trimmingCharacters(in: .whitespaces).isEmpty {
                    results(found.compactMap { id in book.scenarios.first { $0.id == id } }, none: "Aucun scénario ne correspond. Partez d’un objectif ci-dessous.")
                } else if let family = plan.family {
                    results(book.scenarios.filter { $0.family == family }, none: "")
                }
            }
            .card(14)
            VStack(alignment: .leading, spacing: 14) {
                Heading("Partir d’un objectif", book.goals.count)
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
                Heading("Familles", book.families.count)
                Flow { ForEach(book.families) { f in Chip(text: "\(f.title) \(f.count)", on: plan.family == f.id && plan.query.isEmpty) { plan.query = ""; plan.family = plan.family == f.id ? nil : f.id } } }
            }
            .card()
            if !plan.basket.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Heading("Votre sélection", plan.basket.count)
                    Small(plan.basket.map(\.name).listed)
                    Button("Installer…") { plan.step = .install }.buttonStyle(Pill(wide: true))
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
                        if q.multi { Small("Plusieurs choix possibles") }
                    }
                    Flow(spacing: 8) { ForEach(q.options) { o in Chip(text: o.label, on: model.planner.answers[q.id]?.contains(o.id) == true) { model.answer(q, o.id) } } }
                }
                .card(18)
            }
        } detail: {
            VStack(alignment: .leading, spacing: 12) {
                if let s = model.scenario {
                    Heading(s.title)
                    Small("Ce scénario a rempli les réponses. Changez celles qui ne vous vont pas.")
                } else {
                    Heading("Ce que vous voulez faire")
                    Small(model.goal?.hint ?? "")
                }
                Button("Voir les recommandations") { model.advise(then: .picks) }.buttonStyle(Pill(wide: true)).keyboardShortcut(.defaultAction)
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
                    if advice.dropped { note("Vos réponses s’éloignent du scénario de départ : le classement suit maintenant vos réponses.") }
                    if advice.thin { note("Peu de skills fiables sur ce sujet. Les suivants s’en approchent.") }
                    ForEach(advice.skills) { PickLine(pick: $0, reasons: true, open: $open) }
                    if advice.skills.count < advice.total {
                        Button("Afficher plus, \((advice.total - advice.skills.count).grouped) restants") { model.moreAdvice() }.buttonStyle(Pill(quiet: true)).padding(.top, 8)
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
            HStack { Heading("Vos réponses"); Spacer(); Button("Modifier") { model.planner.step = .questions }.buttonStyle(Pill(quiet: true, height: 32)) }
            ForEach(model.goal?.questions ?? []) { q in
                let labels = q.options.filter { model.planner.answers[q.id]?.contains($0.id) == true }.map(\.label)
                VStack(alignment: .leading, spacing: 1) {
                    Small(q.text)
                    Text(labels.isEmpty ? "Sans réponse" : labels.joined(separator: ", ")).font(.title(14)).foregroundStyle(Color.ink).wraps()
                }
            }
        }
        .card(18)
    }

    @ViewBuilder private func hints(_ advice: Advice) -> some View {
        if !advice.servers.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Heading(advice.servers.count > 1 ? "Serveurs MCP conseillés" : "Serveur MCP conseillé")
                ForEach(advice.servers) { h in hint(h) { model.planner.openServer = h.id; model.screen = .mcp } }
            }
            .card(18)
        }
        if !advice.plugins.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Heading(advice.plugins.count > 1 ? "Plugins conseillés" : "Plugin conseillé")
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
                Toggle("Choisir \(pick.name)", isOn: Binding(get: { model.planner.has(pick.id) }, set: { _ in model.planner.toggle(pick) })).labelsHidden().toggleStyle(.checkbox)
            } else { Image(systemName: "arrow.up.forward.square").foregroundStyle(Color.inkSoft).help("À installer depuis sa page").frame(width: 16) }
            ScoreTile(score: pick.score)
        } trailing: {
            if here { Tag("Déjà installé", .info) } else if pick.manual != nil { Tag("À la main") } else if pick.warn == 2 { Tag("Avertissement élevé", .bad) } else if pick.warn == 1 { Tag("Avertissement d’audit", .warn) } else if pick.score != nil { Tag("Aucun avertissement", .ok) } else { Tag("Non noté") }
        }
    }

    private var line: String {
        var parts = [pick.source, pick.installs.grouped + " installations"]
        if reasons {
            if let why = pick.why, !why.isEmpty { parts.insert("Répond à : " + why.joined(separator: ", "), at: 0) } else if let base = pick.base { parts.insert(base, at: 0) }
            if let off = pick.off, !off.isEmpty { parts.insert("Plutôt pour : " + off.joined(separator: ", "), at: 0) }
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
            Text(n == 0 ? "Aucun skill choisi" : n.of("skill choisi", "skills choisis")).font(.title(15)).foregroundStyle(.white)
            Spacer()
            Button("Installer…") { model.planner.step = .install; model.screen = .advice }.buttonStyle(Pill(quiet: true, height: 34)).disabled(n == 0)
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

    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            if let r = report, r.pick.id == id {
                HStack(alignment: .top, spacing: 11) {
                    ScoreTile(score: r.pick.score, size: 46)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(r.pick.name).font(.title(17)).foregroundStyle(Color.ink).wraps().textSelection(.enabled)
                        Small([r.pick.source, r.stars.map { "\($0.grouped) étoiles" }].compactMap { $0 }.joined(separator: " · "))
                    }
                    Spacer(minLength: 0)
                    if let close {
                        Button("Fermer le détail", systemImage: "xmark", action: close).labelStyle(.iconOnly).buttonStyle(.plain).font(.system(size: 11, weight: .bold)).foregroundStyle(Color.inkSoft).frame(width: 24, height: 24).contentShape(.circle)
                    }
                }
                Text(r.pick.about?.wholeWords ?? "Pas de description relevée.").font(.body(14)).foregroundStyle(Color.ink).wraps()
                if let score = r.score { ScoreBars(score: score) } else { Small("Ce skill n’a pas encore été noté ni contrôlé. Lisez son SKILL.md avant de l’installer.") }
                if let v = r.verdict.flatMap(Verdict.init) {
                    HStack { Small("Contrôle du contenu"); Spacer(); Tag(v.text, v.tone) }
                }
                if !r.findings.isEmpty { FindingList(r.findings.map { Row.Finding(label: $0.label, file: $0.file, line: $0.line, excerpt: $0.excerpt) }) }
                if !r.audits.isEmpty {
                    Small("Audits indépendants")
                    Flow { ForEach(r.audits, id: \.name) { a in Tag(a.name, a.status == "pass" ? .ok : a.status == "warn" ? .warn : .bad, symbol: a.status == "pass" ? "checkmark" : "exclamationmark").help(a.detail ?? "") } }
                }
                ForEach(r.alerts, id: \.text) { a in
                    Text(a.text).font(.body(13)).foregroundStyle((a.level == "eleve" ? Tone.bad : a.level == "moyen" ? .warn : .plain).ink).wraps()
                }
                if let facts = facts(r) { Small(facts) }
                if let manual = r.pick.manual { Small(manual) }
                Flow(spacing: 8) {
                    if r.pick.manual == nil {
                        Button(model.planner.has(id) ? "Retirer de la sélection" : "Ajouter à la sélection") { model.planner.toggle(r.pick) }.buttonStyle(Pill(quiet: model.planner.has(id)))
                    }
                    if let url = URL(string: "https://skills.sh/\(r.pick.source)/\(r.pick.name)".addingPercentEncoding(withAllowedCharacters: .urlPathAllowed.union(.init(charactersIn: ":"))) ?? "") { Button("Voir sur skills.sh", systemImage: "arrow.up.right") { openURL(url) }.buttonStyle(Pill(quiet: true)) }
                }
            } else { ProgressView().frame(maxWidth: .infinity, minHeight: 120) }
        }
        .card(18)
        .task(id: id) { report = try? await model.advisor?.report(id) ?? nil }
    }

    private func facts(_ r: SkillReport) -> String? {
        let list = [r.pushedAt.flatMap { Dates.day($0) }.map { "Mis à jour le \($0)" }, r.license.map { "licence \($0)" }, r.files.map { $0.of("fichier", "fichiers") }, r.scripts.flatMap { $0 > 0 ? $0.of("script", "scripts") : nil }].compactMap { $0 }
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
        Split {
            VStack(alignment: .leading, spacing: 14) {
                Heading("Où installer")
                if model.targets(project: plan.project).isEmpty { Small("Aucun agent trouvé. Installez Claude Code, Cursor ou un autre agent, ou ajoutez un dossier dans l’écran Agents.") }
                TargetPicker(picked: Binding(get: { model.chosenTargets }, set: { plan.targets = $0 }), project: plan.project)
                Small("Portée")
                Picker("Portée", selection: $plan.project) {
                    Text("Pour moi, dans tous mes projets").tag(false)
                    Text(model.state.project.map { "Seulement dans le projet \(($0 as NSString).lastPathComponent)" } ?? "Seulement dans un projet (ouvrez-le dans Réglages)").tag(true)
                }
                .pickerStyle(.radioGroup).labelsHidden().font(.body(14.5)).foregroundStyle(Color.ink)
                .disabled(model.state.project == nil)
            }
            .card()
            VStack(alignment: .leading, spacing: 4) {
                Heading("Skills", plan.basket.count).padding(.horizontal, 12).padding(.bottom, 4)
                ForEach(plan.basket) { row($0) }
                if plan.basket.isEmpty { Empty("Aucun skill choisi.") }
            }
            .card(12)
        } detail: {
            VStack(alignment: .leading, spacing: 12) {
                Heading("Ce qui sera écrit")
                CodeBox(paths(ready))
                Small("Chaque skill est lu avant d’être écrit. Un motif à risque est retenu : vous lisez le passage, puis vous décidez.")
                if !ready.isEmpty || plan.settled.isEmpty {
                    Button(ready.count == 1 ? "Installer 1 skill" : "Installer \(ready.count) skills") { model.install(ready) }
                        .buttonStyle(Pill(wide: true)).disabled(ready.isEmpty || model.chosenTargets.isEmpty || model.busy != nil)
                }
                if !plan.settled.isEmpty { Button("Voir le guide") { plan.step = .guide }.buttonStyle(Pill(quiet: !ready.isEmpty, wide: true)) }
            }
            .card(18)
        }
        .onChange(of: model.state.project) { if model.state.project == nil { plan.project = false } }
    }

    private func paths(_ picks: [Pick]) -> String {
        let folders = model.targets(project: model.planner.project).filter { model.chosenTargets.contains($0.id) }.map(\.folder)
        guard !folders.isEmpty, !picks.isEmpty else { return "Rien pour le moment" }
        return folders.map { f in f + "/\n" + picks.map { "  " + $0.name }.joined(separator: "\n") }.joined(separator: "\n")
    }

    private func row(_ pick: Pick) -> some View {
        let fate = model.planner.fates[pick.id]
        return VStack(alignment: .leading, spacing: 10) {
            PickRow(title: pick.name, text: pick.source, on: false) {} leading: { ScoreTile(score: pick.score) } trailing: {
                switch fate {
                case .installed: Tag("Installé", .ok, symbol: "checkmark")
                case .already: Tag("Déjà présent", .info)
                case .held(let v, _): Tag(v.text, v.tone)
                case .conflict: Tag("Même nom présent", .warn)
                case .failed: Tag("Non installé", .bad)
                case nil:
                    if pick.manual != nil { Tag("À la main") } else if pick.warn > 0 { Tag(pick.warn == 2 ? "Avertissement élevé" : "Avertissement d’audit", pick.warn == 2 ? .bad : .warn) } else { Tag("Sera installé") }
                }
                if fate != .installed, fate != .already {
                    Button("Retirer \(pick.name)", systemImage: "minus") { model.planner.toggle(pick) }.labelStyle(.iconOnly).buttonStyle(.plain)
                        .font(.system(size: 11, weight: .bold)).foregroundStyle(Color.inkSoft).frame(width: 26, height: 26).background(Color.soft, in: .circle).contentShape(.circle)
                }
            }
            Group {
                switch fate {
                case .held(_, let findings):
                    if !findings.isEmpty { FindingList(findings) }
                    if asking == pick.id {
                        ConfirmBox(text: "\(pick.name) contient un motif à risque. Vos agents pourront suivre ces instructions.", verb: "Installer malgré tout", destructive: true) { asking = nil; model.install([pick], force: true) } cancel: { asking = nil }
                    } else {
                        HStack { Button("J’ai lu, l’installer…") { asking = pick.id }.buttonStyle(Pill(danger: true)); Button("Laisser") { model.planner.toggle(pick) }.buttonStyle(Pill(quiet: true)) }
                    }
                case .conflict(let what):
                    if asking == pick.id {
                        ConfirmBox(text: "Le skill \(pick.name) déjà présent (\(what)) sera sauvegardé, puis remplacé.", verb: "Remplacer") { asking = nil; model.install([pick], replace: true) } cancel: { asking = nil }
                    } else {
                        Small("Un skill du même nom est déjà là : \(what).")
                        HStack { Button("Garder l’existant") { model.planner.toggle(pick) }.buttonStyle(Pill()); Button("Remplacer…") { asking = pick.id }.buttonStyle(Pill(quiet: true)) }
                    }
                case .failed(let text):
                    Text(text).font(.body(13.5)).foregroundStyle(Tone.bad.ink).wraps().textSelection(.enabled)
                    Button("Réessayer") { model.install([pick]) }.buttonStyle(Pill(quiet: true))
                default: if let manual = pick.manual { Small(manual) }
                }
            }
            .padding(.leading, 63).padding(.trailing, 12)
        }
        .disabled(model.busy != nil)
        .padding(.bottom, fate == nil ? 0 : 6)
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
                if plan.settled.isEmpty { Empty("Rien n’a encore été installé.") }
            }
            .card(16)
        } detail: {
            VStack(alignment: .leading, spacing: 12) {
                Heading("Pour commencer")
                GuideText()
                Button("Voir mes skills") { model.screen = .skills }.buttonStyle(Pill(wide: true))
                Button("Nouveau conseil") { plan.restart() }.buttonStyle(Pill(quiet: true, wide: true))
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
            CodeBox("/\(name)\nUtilise le skill \(name) pour…")
        }
    }
}

struct GuideText: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Small("1. Ouvrez une nouvelle session de votre agent : il lit les skills au démarrage.")
            Small("2. Dans Claude Code, tapez / suivi du nom du skill.")
            Small("3. Avec un autre agent, décrivez la tâche et nommez le skill.")
        }
    }
}
