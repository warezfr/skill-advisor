import SkillAdvisorKit
import SwiftUI

struct SettingsView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        Page(title: tr("Réglages"), detail: tr("Projet ouvert, accès, base, apparence")) {} content: {
            Split {
                VStack(alignment: .leading, spacing: 12) {
                    Heading(tr("Projet ouvert"))
                    Small(tr("Les skills, serveurs MCP et plugins d’un projet s’ajoutent aux vôtres, avec la mention « projet »."))
                    CodeBox(model.state.project.map(model.tilde) ?? tr("Aucun projet ouvert"))
                    HStack(spacing: 8) {
                        Button(model.state.project == nil ? tr("Ouvrir un projet…") : tr("Changer de dossier…"), systemImage: "folder") { if let dir = Panels.folder(tr("Ouvrir"), from: model.state.project) { model.perform(.openProject(dir)) } }.buttonStyle(Pill())
                        if model.state.project != nil { Button(tr("Fermer le projet")) { model.perform(.openProject(nil)) }.buttonStyle(Pill(quiet: true)) }
                    }
                    .disabled(model.busy != nil)
                }
                .card()
                VStack(alignment: .leading, spacing: 0) {
                    Heading(tr("Accès aux dossiers et aux disques")).padding(.bottom, 4)
                    LocationRows()
                }
                .card()
                VStack(alignment: .leading, spacing: 0) {
                    HStack { Heading(tr("Base mise à jour chaque jour")); Spacer(); Switch(label: tr("Mise à jour automatique"), on: model.base?.daily ?? true) { model.setBase(daily: $0) } }.padding(.bottom, 8)
                    row(tr("Skills"), model.base?.catalog("skills")) { tr("\($0.count.grouped) cherchables, \(($0.rated ?? 0).grouped) notés") }
                    Divider().overlay(Color.line)
                    row(tr("Plugins"), model.base?.catalog("plugins")) { $0.count.of("plugin", "plugins") }
                    Divider().overlay(Color.line)
                    row(tr("Serveurs MCP"), model.base?.catalog("mcp")) { $0.count.of("serveur", "serveurs") }
                    Divider().overlay(Color.line)
                    HStack {
                        Text(tr("Signaler les nouveautés")).font(.title(14.5)).foregroundStyle(Color.ink)
                        Spacer()
                        Filters(options: NewsChoice.allCases.map { ($0, $0.title) }, pick: Binding(get: { model.base?.news ?? .mine }, set: { model.setBase(news: $0) }), fill: .soft)
                    }
                    .padding(.vertical, 10)
                    HStack(spacing: 12) { BaseCheck(); Small(tr("Sans réseau, la dernière copie reste utilisée et sa date s’affiche ici.")) }.padding(.top, 4)
                }
                .card()
            } detail: {
                // Une version à installer passe en tête : son bouton se voit sans descendre.
                if model.release?.offer != nil { ReleaseCard() }
                VStack(alignment: .leading, spacing: 10) {
                    Heading(tr("Apparence"))
                    Picker(tr("Apparence"), selection: $model.look) { ForEach(Look.allCases) { Text($0.title).tag($0) } }.pickerStyle(.radioGroup).labelsHidden().font(.body(14.5)).foregroundStyle(Color.ink)
                }
                .card(18)
                VStack(alignment: .leading, spacing: 10) {
                    Heading(tr("Langue"))
                    Picker(tr("Langue"), selection: $model.tongue) { ForEach(Speech.allCases) { Text($0.title).tag($0) } }.pickerStyle(.radioGroup).labelsHidden().font(.body(14.5)).foregroundStyle(Color.ink).disabled(model.busy != nil)
                }
                .card(18)
                VStack(alignment: .leading, spacing: 10) {
                    Heading(tr("Sur cette machine"))
                    Small(tr("Le moteur n’écoute que sur 127.0.0.1. Vos sauvegardes et réglages restent sur ce Mac, dans ce dossier :"))
                    CodeBox("~/.skill-advisor")
                    Button(tr("Actualiser"), systemImage: "arrow.clockwise") { model.refresh() }.buttonStyle(Pill(quiet: true, wide: true)).disabled(model.busy != nil)
                }
                .card(18)
                if model.release?.offer == nil { ReleaseCard() }
            }
        }
    }

    private func row(_ name: String, _ c: BaseStatus.Catalog?, _ text: (BaseStatus.Catalog) -> String) -> some View {
        HStack {
            Text(name).font(.title(14.5)).foregroundStyle(Color.ink).frame(width: 130, alignment: .leading)
            Text(c.map(text) ?? tr("Chargement…")).font(.body(14)).foregroundStyle(Color.ink)
            Spacer()
            if let c { Tag((Dates.day(c.generatedAt) ?? tr("Sans date")) + (c.isOnline ? "" : tr(", livrée avec l’application")), c.isOnline ? .ok : .plain) }
        }
        .frame(minHeight: 44)
    }
}
