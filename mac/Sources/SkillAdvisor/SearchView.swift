import SkillAdvisorKit
import SwiftUI

/// Recherche dans toute la base, notée ou non.
struct SearchView: View {
    @Environment(AppModel.self) private var model
    @State private var page: SearchPage?
    @State private var limit = 30
    @State private var open: String?
    @State private var problem: String?
    @State private var attempt = 0

    private struct Cue: Equatable { var query: SearchQuery, limit: Int, ready: Bool, attempt: Int }

    var body: some View {
        @Bindable var plan = model.planner
        Page(title: tr("Recherche"), detail: model.book.map { $0.outside == 0 ? tr("\($0.searchable.grouped) skills cherchables, \($0.rated.grouped) notés et contrôlés") : tr("\($0.searchable.grouped) skills cherchables, dont \($0.outside.grouped) trouvés hors de skills.sh, \($0.rated.grouped) notés et contrôlés") } ?? tr("Chargement de la base…")) {} content: {
            HStack(spacing: 8) {
                SearchField(prompt: tr("Nom, auteur ou sujet"), text: $plan.search.text, fill: .soft).frame(minWidth: 200)
                menu(plan.search.category.isEmpty ? tr("Toutes les catégories") : model.book?.categories.first { $0.id == plan.search.category }?.label ?? "") {
                    Picker(tr("Catégorie"), selection: $plan.search.category) { Text(tr("Toutes les catégories")).tag(""); ForEach(model.book?.categories ?? []) { Text($0.label).tag($0.id) } }
                }
                menu(plan.search.minimum == 0 ? tr("Installations") : tr("\(plan.search.minimum.grouped) et plus")) {
                    Picker(tr("Installations"), selection: $plan.search.minimum) { Text(tr("Toutes")).tag(0); ForEach([1_000, 10_000, 50_000, 100_000], id: \.self) { Text(tr("\($0.grouped) et plus")).tag($0) } }
                }
                menu([tr("Avertissements"), tr("Sans élevé"), tr("Aucun")][SearchQuery.Warnings.allCases.firstIndex(of: plan.search.warnings) ?? 0]) {
                    Picker(tr("Avertissements"), selection: $plan.search.warnings) { Text(tr("Tous les skills")).tag(SearchQuery.Warnings.any); Text(tr("Sans avertissement élevé")).tag(SearchQuery.Warnings.noHigh); Text(tr("Sans aucun avertissement")).tag(SearchQuery.Warnings.none) }
                    Toggle(tr("Sources officielles seulement"), isOn: $plan.search.official)
                }
                menu(tr("Tri : ") + [tr("note"), tr("installations"), tr("tendance")][SearchQuery.Sort.allCases.firstIndex(of: plan.search.sort) ?? 0]) {
                    Picker(tr("Tri"), selection: $plan.search.sort) { Text(tr("Note")).tag(SearchQuery.Sort.score); Text(tr("Installations")).tag(SearchQuery.Sort.installs); Text(tr("Tendance")).tag(SearchQuery.Sort.trend) }
                }
            }
            .padding(9).background(Color.card, in: .rect(cornerRadius: 26, style: .continuous))
            if let error = model.bookError { Empty(error) } else {
                Split {
                    LazyVStack(alignment: .leading, spacing: 2) {
                        if let problem {
                            VStack(spacing: 0) {
                                Empty(problem).announced(problem)
                                Button(tr("Réessayer")) { attempt += 1 }.buttonStyle(Pill(quiet: true)).padding(.bottom, 24)
                            }
                            .frame(maxWidth: .infinity)
                        } else if let page {
                            Small(page.total == 0 ? tr("Aucun skill ne correspond. Retirez un filtre ou essayez un autre mot.") : page.total.of("skill", "skills") + (plan.search.official ? tr(" de source officielle") : "")).padding(.horizontal, 12).padding(.vertical, 6)
                            ForEach(page.rows) { PickLine(pick: $0, open: $open) }
                            if page.rows.count < page.total { Button(tr("Afficher plus")) { limit += 30 }.buttonStyle(Pill(quiet: true)).padding(12) }
                            ElsewhereBox(text: plan.search.text.trimmingCharacters(in: .whitespacesAndNewlines), open: $open)
                        } else { ProgressView().frame(maxWidth: .infinity, minHeight: 200) }
                    }
                    .card(10)
                } detail: {
                    BasketCard()
                    if let open { ReportCard(id: open) } else { VStack(alignment: .leading, spacing: 8) { Heading(tr("Avant d’installer")); Small(tr("Ouvrez un skill pour voir sa note, ses quatre parties, les audits indépendants et les passages relevés par le contrôle.")) }.card(18) }
                }
            }
        }
        .onChange(of: plan.search) { limit = 30 }
        .onChange(of: plan.openReport, initial: true) { if let id = plan.openReport { plan.openReport = nil; open = id } }
        .task(id: Cue(query: plan.search, limit: limit, ready: model.book != nil && model.advisor != nil, attempt: attempt)) {
            try? await Task.sleep(for: .milliseconds(120))
            guard !Task.isCancelled, let advisor = model.advisor else { return }
            do {
                let new = try await advisor.search(plan.search, limit: limit)
                if !Task.isCancelled { page = new; problem = nil }
            } catch {
                // Les anciens résultats ne répondent pas à cette recherche : ils partent.
                if !Task.isCancelled { page = nil; problem = (error as? EngineError)?.message ?? tr("Le conseil n’a pas répondu.") }
            }
        }
    }

    private func menu<Items: View>(_ title: String, @ViewBuilder items: () -> Items) -> some View {
        Menu { items().pickerStyle(.inline) } label: {
            HStack(spacing: 6) { Text(title).lineLimit(1); Image(systemName: "chevron.down").font(.system(size: 9, weight: .bold)) }
                .font(.title(13.5)).foregroundStyle(Color.ink)
                .padding(.horizontal, 13).frame(height: 36)
                .overlay { Capsule().strokeBorder(Color.line, lineWidth: 1.5) }.contentShape(.capsule)
        }
        .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).fixedSize()
    }
}

/// Recherche dans deux annuaires publics, sur un clic : les mots cherchés partent vers eux, et c'est dit avant.
private struct ElsewhereBox: View {
    @Environment(AppModel.self) private var model
    var text: String
    @Binding var open: String?
    @State private var answer: (text: String, picks: [Pick], silent: [Elsewhere.Directory])?
    @State private var problem: String?
    @State private var busy = false

    var body: some View {
        if text.count >= 2 {
            VStack(alignment: .leading, spacing: 9) {
                Heading(tr("Chercher ailleurs"))
                if busy { Working(text: tr("Recherche dans les annuaires…")) } else if let answer, answer.text == text {
                    Small(answer.picks.count.of("skill trouvé ailleurs", "skills trouvés ailleurs") + tr(". Ni notés ni contrôlés d’avance : le contrôle passe à l’installation, avant toute copie dans vos agents."))
                    ForEach(answer.silent) { Small(tr("\($0.name) n’a pas répondu : \($0.message ?? "").")) }
                    ForEach(answer.picks) { PickLine(pick: $0, open: $open) }
                    if !answer.silent.isEmpty { Button(tr("Réessayer")) { ask() }.buttonStyle(Pill(quiet: true)) }
                } else {
                    Small(problem ?? tr("SkillsMP et Skills Directory recensent bien plus de skills, sans tri. Le clic envoie à ces deux sites les mots de votre recherche, rien d’autre."))
                    Button(tr("Chercher « \(text) » dans ces annuaires"), systemImage: "magnifyingglass") { ask() }.buttonStyle(Pill(quiet: true)).disabled(model.client == nil)
                }
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .onChange(of: text) { problem = nil }
        }
    }

    private func ask() {
        guard !busy, let client = model.client, let advisor = model.advisor else { return }
        let asked = text
        busy = true
        problem = nil
        Task {
            defer { busy = false }
            do {
                let found = try await client.elsewhere(asked)
                answer = (asked, try await advisor.extend(found.results), found.directories.filter { !$0.ok })
            } catch { problem = (error as? EngineError)?.message ?? tr("Les annuaires n’ont pas répondu. Réessayez.") }
        }
    }
}
