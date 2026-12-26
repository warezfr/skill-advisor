import SkillAdvisorKit
import SwiftUI

/// Agents : ce que chacun charge, et où iront les prochaines installations.
struct AgentsView: View {
    @Environment(AppModel.self) private var model
    @State private var open: String?
    @State private var name = ""

    private var hidden: [Agent] { model.state.agents.filter { $0.hidden == true && ($0.detected || $0.custom == true) } }

    var body: some View {
        let here = model.state.presentAgents
        Page(title: "Agents", detail: here.count.of("trouvé", "trouvés") + " sur cette machine" + (hidden.isEmpty ? "" : ", " + hidden.count.of("masqué", "masqués"))) {} content: {
            Split {
                VStack(alignment: .leading, spacing: 2) {
                    HStack { Heading("Sur cette machine", here.count); Spacer(); Small("Cible des installations") }.padding(.horizontal, 12).padding(.vertical, 6)
                    ForEach(here) { a in
                        PickRow(title: a.name, text: a.universal == true ? "Lit le dossier partagé" : model.tilde(a.globalDir ?? ""), on: open == a.id) { open = open == a.id ? nil : a.id } leading: {
                            Image(systemName: a.custom == true ? "folder" : "cpu").font(.system(size: 14, weight: .medium)).foregroundStyle(Tone.info.ink).frame(width: 36, height: 36).background(Tone.info.fill, in: .rect(cornerRadius: 11)).accessibilityHidden(true)
                        } trailing: {
                            Text(contents(a)).font(.body(13.5)).foregroundStyle(Color.inkSoft).lineLimit(1).fixedSize()
                            Switch(label: "Cible : \(a.name)", on: a.target == true) { on in
                                if let ids = model.state.targets(switching: a, on: on) { model.perform(.setTargets(ids)) } else {
                                    model.notice = .init(text: "Gardez au moins une cible : sinon rien ne pourrait être installé.", failed: true)
                                }
                            }
                            .disabled(model.busy != nil)
                        }
                    }
                    if here.count(where: { $0.universal == true }) > 1 { Small("Les agents qui lisent le dossier partagé s’activent ensemble : une seule copie leur sert à tous.").padding(12) }
                    if here.isEmpty { Empty("Aucun agent trouvé. Installez Claude Code, Cursor ou un autre agent, ou ajoutez un dossier à droite.") }
                }
                .card(12)
                if !hidden.isEmpty {
                    VStack(alignment: .leading, spacing: 2) {
                        Heading("Masqués", hidden.count).padding(.horizontal, 12).padding(.vertical, 6)
                        ForEach(hidden) { a in
                            PickRow(title: a.name, text: "N’apparaît plus dans les autres écrans", on: false) {} leading: { Image(systemName: "eye.slash").foregroundStyle(Color.inkSoft).frame(width: 36, height: 36) } trailing: {
                                Button("Afficher") { model.perform(.showAgent(id: a.id, name: a.name, shown: true)) }.buttonStyle(Pill(quiet: true, height: 34)).disabled(model.busy != nil)
                            }
                        }
                    }
                    .card(12)
                }
            } detail: {
                if let a = here.first(where: { $0.id == open }) { AgentDetail(agent: a).id(a.id) }
                VStack(alignment: .leading, spacing: 11) {
                    Heading("Ajouter un agent")
                    Small("Pour un agent absent de la liste, indiquez son nom, puis son dossier de skills.")
                    InputField(label: "Nom", prompt: "Mon agent", text: $name)
                    Button("Choisir le dossier…") {
                        let title = name.trimmingCharacters(in: .whitespaces)
                        if let folder = Panels.folder("Ajouter") { model.perform(.addAgent(name: title, folder: folder)); name = "" }
                    }
                    .buttonStyle(Pill(wide: true)).disabled(name.trimmingCharacters(in: .whitespaces).isEmpty || model.busy != nil)
                }
                .card(18)
            }
        }
    }

    private func contents(_ a: Agent) -> String {
        [(a.count ?? 0).of("skill", "skills"), (a.mcp ?? 0) > 0 ? "\(a.mcp!) MCP" : nil, (a.plugins ?? 0) > 0 ? a.plugins!.of("plugin", "plugins") : nil].compactMap { $0 }.joined(separator: " · ")
    }
}

private struct AgentDetail: View {
    @Environment(AppModel.self) private var model
    var agent: Agent
    @State private var emptying = false
    @State private var keep = true

    var body: some View {
        let universal = agent.universal == true
        let shared = model.state.mine.filter { $0.isShared && $0.isOn && $0.isWritable }
        let readers = model.state.presentAgents.filter { $0.universal == true }.map(\.name)
        VStack(alignment: .leading, spacing: 11) {
            Heading(agent.name)
            Small(universal ? "Lit le dossier partagé, avec \(readers.filter { $0 != agent.name }.listed)" : "Dossier de skills")
            if let dir = agent.globalDir { CodeBox(universal ? "~/.agents/skills" : model.tilde(dir)) }
            if emptying {
                ConfirmBox(text: universal ? "Les \(shared.count) skills du dossier partagé seront désinstallés pour \(readers.listed) : \(shared.map(\.name).listed)." : "Les skills de \(agent.name) seront désinstallés. Les autres agents gardent les leurs.",
                           keep: ("Garder une sauvegarde", $keep), verb: "Vider", destructive: true) {
                    emptying = false
                    model.perform(universal ? .emptyShared(shared, backup: keep) : .emptyAgent(id: agent.id, name: agent.name, backup: keep))
                } cancel: { emptying = false }
            } else {
                Button("Ouvrir le dossier", systemImage: "folder") { openFolder(universal) }.buttonStyle(Pill(quiet: true, wide: true))
                if agent.custom == true {
                    Button("Ne plus suivre", systemImage: "minus.circle") { model.perform(.removeAgent(id: agent.id, name: agent.name)) }.buttonStyle(Pill(quiet: true, wide: true))
                } else {
                    Button("Masquer cet agent", systemImage: "eye.slash") { model.perform(.showAgent(id: agent.id, name: agent.name, shown: false)) }.buttonStyle(Pill(quiet: true, wide: true))
                }
                Button(universal ? "Vider le dossier partagé…" : "Vider ses skills…", systemImage: "trash") { keep = true; emptying = true }.buttonStyle(Pill(quiet: true, danger: true, wide: true)).disabled(universal ? shared.isEmpty : (agent.count ?? 0) == 0)
            }
        }
        .disabled(model.busy != nil)
        .card(18)
    }

    private func openFolder(_ universal: Bool) {
        guard let own = agent.globalDir else { return }
        let shared = universal ? model.state.mine.first(where: \.isShared).map { ($0.path as NSString).deletingLastPathComponent } : nil
        let folder = shared ?? own
        if FileManager.default.fileExists(atPath: folder) { Panels.reveal(folder) } else { model.notice = .init(text: "Ce dossier n’existe pas encore. Il sera créé à la première installation.") }
    }
}
