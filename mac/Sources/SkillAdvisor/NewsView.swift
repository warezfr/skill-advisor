import SkillAdvisorKit
import SwiftUI

/// Ce qui vient d'entrer dans la base. Rien ne s'installe d'ici : « Voir » mène à la fiche, avec sa note et son contrôle.
struct NewsView: View {
    @Environment(AppModel.self) private var model
    @State private var kind: News.Kind?
    @State private var everything = false
    @State private var limit = 40

    /// « Aucune » coupe seulement le signalement : l'écran, ouvert exprès, montre alors tout.
    private var choice: NewsChoice { everything || model.base?.news == NewsChoice.none ? .all : model.base?.news ?? .mine }
    private var entries: [News.Entry] { model.news?.entries(for: choice, model.favourites) ?? [] }
    private var shown: [News.Entry] { entries.filter { kind == nil || $0.kind == kind } }
    private var hidden: Int { (model.news?.entries ?? []).count { kind == nil || $0.kind == kind } - shown.count }
    private var chosen: Bool { choice == .mine && !model.favourites.isEmpty }

    var body: some View {
        Page(title: tr("Nouveautés"), detail: detail) {
            if model.baseBusy { Working(text: tr("Mise à jour…")) } else { Button(tr("Vérifier maintenant"), systemImage: "arrow.clockwise") { model.updateBase(force: true) }.buttonStyle(Pill(paper: true)) }
        } content: {
            ForEach(model.state.denied) { DeniedBanner(place: $0) }
            Split(side: 280) {
                VStack(alignment: .leading, spacing: 0) {
                    HStack {
                        Heading(tr("Nouveau dans la base"), shown.count)
                        Spacer()
                        Filters(options: [(nil, tr("Tout")), (.skill, tr("Skills")), (.plugin, tr("Plugins")), (.mcp, "MCP")], pick: $kind, fill: .soft)
                    }
                    .padding(.bottom, 6)
                    ForEach(shown.prefix(limit)) { row($0) }
                    if shown.isEmpty { empty }
                    if chosen, !shown.isEmpty, hidden > 0 {
                        HStack { Small(tr("Choisies d’après vos skills installés.")); Spacer(); Button(tr("Montrer aussi les \(hidden) autres")) { everything = true }.buttonStyle(Pill(quiet: true, height: 34)) }.padding(.top, 12)
                    }
                    if shown.count > limit { Button(tr("Afficher plus")) { limit += 40 }.buttonStyle(Pill(quiet: true)).padding(.top, 12) }
                }
                .card()
            } detail: {
                VStack(alignment: .leading, spacing: 13) {
                    Heading(tr("Ce qui change"))
                    part(tr("Entrés"), tr("Note, contrôle de sécurité et source affichés avant toute installation."))
                    let updates = model.state.mine.count { $0.hasUpdate }
                    part(tr("Mis à jour"), updates == 0 ? tr("Aucune mise à jour connue pour ceux que vous avez installés.") : updates.of("skill installé a une nouvelle version.", "skills installés ont une nouvelle version."))
                    part(tr("Disparus"), gone.isEmpty ? tr("Aucun des vôtres n’a quitté sa source.") : tr("Ont quitté leur source : \(gone.listed). Vos copies restent en place."))
                }
                .card(18)
                if model.baseFailed { Callout(text: model.base?.isPartial == true ? tr("Une partie de la base du jour ne répond pas. Sa dernière copie reste utilisée.") : tr("La base du jour ne répond pas. La dernière copie reste utilisée."), tone: .warn) }
            }
        }
        .onAppear { model.markNewsSeen() }
        .onChange(of: model.news?.generatedAt) { model.markNewsSeen() }
        .onChange(of: kind) { limit = 40 }
    }

    private var detail: String {
        guard let day = Dates.day(model.news?.generatedAt) else { return tr("Le suivi commence avec la prochaine base du jour.") }
        return tr("Base du \(day)") + (Dates.day(model.news?.since).map { tr(", nouveautés depuis le \($0)") } ?? "")
    }

    private var gone: [String] {
        let plugins = Set(model.state.plugins.list.flatMap { p in [p.id] + (p.ag ?? [:]).values.joined().compactMap(\.pluginId) })
        return (model.news?.gone(skills: model.installedIDs, plugins: plugins) ?? []).map { String($0.id.split(separator: "/").last ?? "") }
    }

    private func row(_ e: News.Entry) -> some View {
        SetupRow(e.kind.symbol, e.name, "\(e.kind.title), \(e.source)", last: e.id == shown.prefix(limit).last?.id) {
            Tag(e.check.text, e.check.tone)
            if let note = e.note { Text("\(note)/100").font(.title(14.5)).monospacedDigit().foregroundStyle(Color.ink).frame(width: 62, alignment: .trailing) }
            Button(tr("Voir")) { Self.see(e, model) }.buttonStyle(Pill(quiet: true, height: 34)).accessibilityLabel(tr("Voir \(e.name)"))
        }
        .help(e.about)
    }

    static func see(_ e: News.Entry, _ model: AppModel) {
        switch e.kind {
        case .skill:
            model.planner.search = SearchQuery()
            model.planner.search.text = e.name
            model.planner.openReport = e.target
            model.screen = .search
        case .mcp: model.planner.openServer = e.target; model.screen = .mcp
        case .plugin: model.planner.openPlugin = e.target; model.screen = .plugins
        }
    }

    @ViewBuilder private var empty: some View {
        let others = model.news?.entries.count ?? 0
        Empty(model.news?.since == nil ? tr("Aucune nouveauté datée pour l’instant. Je compare la base d’un jour à l’autre : les premières apparaîtront après la prochaine mise à jour.")
              : tr("Rien de nouveau") + (chosen ? tr(" pour vos projets") : "") + (Dates.day(model.news?.since).map { tr(" depuis le \($0).") } ?? "."))
        if chosen, others > 0 { Button(tr("Montrer les \(others) nouveautés")) { everything = true }.buttonStyle(Pill(quiet: true)).frame(maxWidth: .infinity).padding(.bottom, 20) }
    }

    private func part(_ title: String, _ text: String) -> some View {
        VStack(alignment: .leading, spacing: 2) { Text(title).font(.title(14.5)).foregroundStyle(Color.ink); Small(text) }
    }
}

extension News.Kind {
    var title: String { switch self { case .skill: tr("Skill"); case .mcp: tr("Serveur MCP"); case .plugin: tr("Plugin") } }
    var symbol: String { switch self { case .skill: "square.stack.3d.up"; case .mcp: "server.rack"; case .plugin: "powerplug" } }
}
extension News.Entry.Check {
    var tone: Tone { switch self { case .clean: .ok; case .look: .warn; case .risk: .bad; case .unread: .plain } }
}

/// Lieu devenu illisible : ses skills ne sont pas cassés.
struct DeniedBanner: View {
    @Environment(AppModel.self) private var model
    var place: Denied
    var body: some View {
        HStack(spacing: 14) {
            MiniFace(mood: .sad)
            VStack(alignment: .leading, spacing: 1) {
                Text(tr("macOS ne me laisse plus lire : \(place.title)")).font(.title(16)).wraps()
                Text(place.text).font(.body(14)).wraps()
            }
            .foregroundStyle(Tone.warn.ink)
            Spacer(minLength: 8)
            if model.checking.contains(place.path) { ProgressView().controlSize(.small) } else { Button(tr("Redonner l’accès")) { model.regain(place.path) }.buttonStyle(Pill()).disabled(model.busy != nil) }
        }
        .padding(.horizontal, 20).padding(.vertical, 14)
        .background(Tone.warn.fill, in: .rect(cornerRadius: 26, style: .continuous))
        .accessibilityElement(children: .contain)
    }
}
