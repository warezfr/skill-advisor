import SkillAdvisorKit
import SwiftUI

struct SettingsView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        Page(title: "Réglages", detail: "Projet ouvert, apparence, catalogues") {} content: {
            Split {
                VStack(alignment: .leading, spacing: 12) {
                    Heading("Projet ouvert")
                    Small("Les skills, serveurs MCP et plugins d’un projet s’ajoutent aux vôtres, avec la mention « projet ».")
                    CodeBox(model.state.project.map(model.tilde) ?? "Aucun projet ouvert")
                    HStack(spacing: 8) {
                        Button(model.state.project == nil ? "Ouvrir un projet…" : "Changer de dossier…", systemImage: "folder") { if let dir = Panels.folder("Ouvrir", from: model.state.project) { model.perform(.openProject(dir)) } }.buttonStyle(Pill())
                        if model.state.project != nil { Button("Fermer le projet") { model.perform(.openProject(nil)) }.buttonStyle(Pill(quiet: true)) }
                    }
                    .disabled(model.busy != nil)
                }
                .card()
                VStack(alignment: .leading, spacing: 0) {
                    Heading("Catalogues").padding(.bottom, 8)
                    row("Skills", model.book.map { "\($0.searchable.grouped) cherchables, \($0.rated.grouped) notés" }, model.book?.generatedAt, model.bookIsFresh)
                    Divider().overlay(Color.line)
                    row("Serveurs MCP", model.mcpCatalog?.servers.count.of("serveur", "serveurs"), model.mcpCatalog?.generatedAt, model.mcpCatalog?.source != "bundled")
                    Divider().overlay(Color.line)
                    row("Plugins", model.pluginCatalog?.plugins.count.of("plugin", "plugins"), model.pluginCatalog?.generatedAt, model.pluginCatalog?.source != "bundled")
                }
                .card()
            } detail: {
                VStack(alignment: .leading, spacing: 10) {
                    Heading("Apparence")
                    Picker("Apparence", selection: $model.look) { ForEach(Look.allCases) { Text($0.title).tag($0) } }.pickerStyle(.radioGroup).labelsHidden().font(.body(14.5)).foregroundStyle(Color.ink)
                }
                .card(18)
                VStack(alignment: .leading, spacing: 10) {
                    Heading("Sur cette machine")
                    Small("Le moteur n’écoute que sur 127.0.0.1. Vos sauvegardes et réglages restent sur ce Mac, dans ce dossier :")
                    CodeBox("~/.skill-advisor")
                    Button("Actualiser", systemImage: "arrow.clockwise") { model.refresh() }.buttonStyle(Pill(quiet: true, wide: true)).disabled(model.busy != nil)
                    Small("Skill Advisor \(model.state.version ?? "")")
                }
                .card(18)
            }
        }
    }

    private func row(_ name: String, _ text: String?, _ date: String?, _ fresh: Bool) -> some View {
        HStack {
            Text(name).font(.title(14.5)).foregroundStyle(Color.ink).frame(width: 130, alignment: .leading)
            Text(text ?? "Chargement…").font(.body(14)).foregroundStyle(Color.ink)
            Spacer()
            Small(text == nil ? "" : [Dates.day(date).map { "Du " + $0 }, fresh ? "en ligne" : "livré avec l’application"].compactMap { $0 }.joined(separator: ", ")).fixedSize()
        }
        .frame(minHeight: 44)
    }
}
