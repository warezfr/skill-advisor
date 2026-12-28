import SkillAdvisorKit
import SwiftUI

/// Agents : ce que chacun charge, et où iront les prochaines installations.
struct AgentsView: View {
    @Environment(AppModel.self) private var model
    @State private var open: String?

    private var hidden: [Agent] { model.state.agents.filter { $0.hidden == true && ($0.detected || $0.custom == true) } }

    /// L'agent ouvert : le premier au départ, ses gestes se voient sans avoir à cliquer.
    private var shown: Agent? { model.state.presentAgents.first { $0.id == open } ?? model.state.presentAgents.first }

    var body: some View {
        let here = model.state.presentAgents
        Page(title: tr("Agents"), detail: here.count.of("trouvé", "trouvés") + tr(" sur cette machine") + (hidden.isEmpty ? "" : ", " + hidden.count.of("masqué", "masqués"))) {} content: {
            Split(pinned: true) {
                VStack(alignment: .leading, spacing: 2) {
                    HStack { Heading(tr("Sur cette machine"), here.count); Spacer(); Small(tr("Cible des installations")) }.padding(.horizontal, 12).padding(.vertical, 6)
                    ForEach(here) { a in
                        PickRow(title: a.name, text: a.universal == true ? tr("Lit le dossier partagé") : model.tilde(a.globalDir ?? ""), on: shown?.id == a.id) { open = a.id } leading: {
                            Image(systemName: a.custom == true ? "folder" : "cpu").font(.system(size: 14, weight: .medium)).foregroundStyle(Tone.info.ink).frame(width: 36, height: 36).background(Tone.info.fill, in: .rect(cornerRadius: 11)).accessibilityHidden(true)
                        } trailing: {
                            Text(contents(a)).font(.body(13.5)).foregroundStyle(Color.inkSoft).lineLimit(1).fixedSize()
                            Switch(label: tr("Cible : \(a.name)"), on: a.target == true) { on in
                                if let ids = model.state.targets(switching: a, on: on) { model.perform(.setTargets(ids)) } else {
                                    model.notice = .init(text: tr("Gardez au moins une cible : sinon rien ne pourrait être installé."), failed: true)
                                }
                            }
                            .disabled(model.busy != nil)
                        }
                    }
                    if here.count(where: { $0.universal == true }) > 1 { Small(tr("Les agents qui lisent le dossier partagé s’activent ensemble : une seule copie leur sert à tous.")).padding(12) }
                    if here.isEmpty { Empty(tr("Aucun agent trouvé. Installez Claude Code, Cursor ou un autre agent, ou ajoutez un dossier ci-dessous.")) }
                }
                .card(12)
                if !hidden.isEmpty {
                    VStack(alignment: .leading, spacing: 2) {
                        Heading(tr("Masqués"), hidden.count).padding(.horizontal, 12).padding(.vertical, 6)
                        ForEach(hidden) { a in
                            PickRow(title: a.name, text: tr("N’apparaît plus dans les autres écrans"), on: false, leading: { Image(systemName: "eye.slash").foregroundStyle(Color.inkSoft).frame(width: 36, height: 36) }, trailing: {
                                Button(tr("Afficher")) { model.perform(.showAgent(id: a.id, name: a.name, shown: true)) }.buttonStyle(Pill(quiet: true, height: 34)).disabled(model.busy != nil)
                            })
                        }
                    }
                    .card(12)
                }
                AddAgent().card(18)
            } detail: {
                if let a = shown { AgentDetail(agent: a).id(a.id) }
            }
        }
    }

    private func contents(_ a: Agent) -> String { a.contents }
}

extension Agent {
    /// « 3 skills · 2 MCP », ou l'accès refusé : un dossier illisible n'est pas un dossier vide.
    var contents: String {
        let a = self
        return [a.denied == true ? tr("Accès refusé") : (a.count ?? 0).of("skill", "skills"), (a.mcp ?? 0) > 0 ? "\(a.mcp!) MCP" : nil, (a.plugins ?? 0) > 0 ? a.plugins!.of("plugin", "plugins") : nil].compactMap { $0 }.joined(separator: " · ")
    }
}

/// Un agent absent de la liste : son nom, puis son dossier de skills.
struct AddAgent: View {
    @Environment(AppModel.self) private var model
    @State private var name = ""
    var body: some View {
        VStack(alignment: .leading, spacing: 11) {
            Heading(tr("Ajouter un agent"))
            Small(tr("Pour un agent absent de la liste, indiquez son nom, puis son dossier de skills."))
            InputField(label: tr("Nom"), prompt: tr("Mon agent"), text: $name)
            Button(tr("Choisir le dossier…")) {
                let title = name.trimmingCharacters(in: .whitespaces)
                if let folder = Panels.folder(tr("Ajouter")) { model.perform(.addAgent(name: title, folder: folder)); name = "" }
            }
            .buttonStyle(Pill(wide: true)).disabled(name.trimmingCharacters(in: .whitespaces).isEmpty || model.busy != nil)
        }
    }
}

private struct AgentDetail: View {
    @Environment(AppModel.self) private var model
    var agent: Agent
    @State private var asking: Ask?
    @State private var keep = true
    @State private var skills = true
    @State private var servers = true
    @State private var also = false
    private enum Ask { case empty, reset, remove }

    private var universal: Bool { agent.universal == true }
    private var shared: [Row] { model.state.mine.filter { $0.isShared && $0.isOn && $0.isWritable } }
    private var readers: [String] { model.state.presentAgents.filter { $0.universal == true }.map(\.name) }
    private var mcp: [McpServer] { model.state.mcp.list.filter { $0.ref.scope == "global" && $0.ag?[agent.id] != nil } }
    /// Les skills d'un lecteur du dossier partagé servent aussi aux autres : ils ne se retirent pas en son nom.
    private var ownSkills: Int { universal ? 0 : held }
    /// Tout ce qui est rangé chez lui, liens cassés compris : une remise à zéro les retire aussi.
    private var held: Int { model.state.mine.count { $0.scope != "project" && $0.ag?[agent.id] != nil } }
    private var settings: String? { (model.state.mcp.agents ?? []).first { $0.id == agent.id && $0.scope != "project" }?.path }

    var body: some View { Pinned { about } foot: { foot }.disabled(model.busy != nil) }

    private var about: some View {
        VStack(alignment: .leading, spacing: 11) {
            Heading(agent.name)
            Small(universal ? tr("Lit le dossier partagé, avec \(readers.filter { $0 != agent.name }.listed)") : tr("Dossier de skills"))
            if let dir = agent.globalDir { CodeBox(universal ? "~/.agents/skills" : model.tilde(dir)) }
            if held > 0 {
                HStack { Small(held.of("skill", "skills")); Spacer(); SmallButton(title: tr("Voir ses skills"), symbol: "chevron.right") { model.skillsOf = agent.id; model.openSkill = nil; model.screen = .skills } }
            }
            if !mcp.isEmpty {
                Small(tr("Ses serveurs MCP"))
                ForEach(mcp) { s in
                    HStack(spacing: 6) {
                        Text(s.name).font(.title(14)).foregroundStyle(Color.ink).lineLimit(1).truncationMode(.middle)
                        Spacer(minLength: 4)
                        SmallButton(title: tr("Voir \(s.name)"), symbol: "chevron.right") { model.planner.openServer = s.id; model.screen = .mcp }
                        Switch(label: tr("\(s.name) chez \(agent.name)"), on: s.isOn(agent.id)) { model.perform(.switchServer(s.ref, on: $0, agents: [agent.id])) }
                    }
                }
            }
            if let n = agent.plugins, n > 0 {
                HStack { Small(n.of("plugin", "plugins")); Spacer(); SmallButton(title: tr("Voir les plugins"), symbol: "chevron.right") { model.screen = .plugins } }
            }
        }
        .card(18)
    }

    @ViewBuilder private var foot: some View {
        switch asking {
        case .empty:
            ConfirmBox(text: tr("Les \(shared.count) skills du dossier partagé seront désinstallés pour \(readers.listed) : \(shared.map(\.name).listed)."), keep: (tr("Garder une sauvegarde"), $keep), verb: tr("Vider"), destructive: true) {
                asking = nil; model.perform(.emptyShared(shared, backup: keep))
            } cancel: { asking = nil }
        case .reset: reset
        case .remove: remove
        case nil: actions
        }
    }

    private var actions: some View {
        Flow(spacing: 8) {
            Button(tr("Ouvrir le dossier"), systemImage: "folder", action: openFolder).buttonStyle(Pill(quiet: true))
            if let settings, FileManager.default.fileExists(atPath: settings) { Button(tr("Réglages MCP"), systemImage: "doc.text") { Panels.edit(settings) }.buttonStyle(Pill(quiet: true)).help(tr("Ouvrir \(model.tilde(settings))")) }
            if universal { Button(tr("Vider le dossier partagé…"), systemImage: "tray") { keep = true; asking = .empty }.buttonStyle(Pill(quiet: true, danger: true)).disabled(shared.isEmpty) }
            Button(tr("Remettre à zéro…"), systemImage: "arrow.counterclockwise") { keep = true; skills = ownSkills > 0; servers = !mcp.isEmpty; asking = .reset }
                .buttonStyle(Pill(quiet: true, danger: true)).disabled(ownSkills == 0 && mcp.isEmpty)
            Button(tr("Supprimer…"), systemImage: "trash") { keep = true; also = false; asking = .remove }.buttonStyle(Pill(quiet: true, danger: true))
        }
    }

    private var reset: some View {
        VStack(alignment: .leading, spacing: 11) {
            Text(tr("Que faut-il retirer de \(agent.name) ?")).font(.title(14.5)).foregroundStyle(Color.ink)
            CheckRow(title: tr("Ses skills (\(ownSkills))"), note: universal ? tr("Ils sont dans le dossier partagé, que d’autres agents lisent. Videz-le à part.") : nil, on: $skills).disabled(ownSkills == 0)
            CheckRow(title: tr("Ses serveurs MCP (\(mcp.count))"), note: mcp.isEmpty ? nil : mcp.map(\.name).listed, on: $servers).disabled(mcp.isEmpty)
            ConfirmBox(text: tr("\(agent.name) reste installé, avec ses plugins et ses autres réglages. Les autres agents gardent leurs skills et leurs serveurs."),
                       keep: (tr("Garder une sauvegarde"), $keep), verb: tr("Remettre à zéro"), destructive: true, ready: skills || servers) {
                guard skills || servers else { return }
                asking = nil
                model.perform(.resetAgent(id: agent.id, name: agent.name, skills: skills, servers: servers, backup: keep))
            } cancel: { asking = nil }
        }
    }

    private var remove: some View {
        let gone: MachineGesture = agent.custom == true ? .removeAgent(id: agent.id, name: agent.name) : .showAgent(id: agent.id, name: agent.name, shown: false)
        let content = ownSkills > 0 || !mcp.isEmpty
        return VStack(alignment: .leading, spacing: 11) {
            if content { CheckRow(title: tr("Retirer aussi son contenu"), note: [ownSkills > 0 ? ownSkills.of("skill", "skills") : nil, mcp.isEmpty ? nil : mcp.count.of("serveur MCP", "serveurs MCP")].compactMap { $0 }.listed, on: $also) }
            ConfirmBox(text: tr("\(agent.name) disparaît de Skill Advisor. ") + (agent.custom == true ? tr("Son dossier reste sur la machine.") : tr("Le programme lui-même reste installé : désinstallez-le comme d’habitude. Vous retrouverez l’agent dans « Masqués ».")),
                       keep: also ? (tr("Garder une sauvegarde"), $keep) : nil, verb: tr("Supprimer"), destructive: true) {
                asking = nil
                if also {
                    let (id, skills, servers) = (agent.id, ownSkills > 0, !mcp.isEmpty)
                    // Une remise à zéro partielle ne se voit qu'à ce qui reste : l'agent reste alors affiché.
                    // Un agent ajouté à la main et retiré ne peut plus rien recevoir : « Restaurer » échouerait, il n'est pas proposé.
                    model.chain(.resetAgent(id: id, name: agent.name, skills: skills, servers: servers, backup: keep), keepUndo: agent.custom != true, saying: agent.custom == true ? tr("\(agent.name) n’est plus suivi.") : tr("\(agent.name) est masqué."), otherwise: tr("L’agent n’a pas été supprimé : une partie de son contenu est encore là.")) { state in
                        let skillLeft = skills && state.mine.contains { $0.scope != "project" && $0.ag?[id] != nil }
                        let serverLeft = servers && state.mcp.list.contains { $0.ref.scope == "global" && $0.ag?[id] != nil }
                        return skillLeft || serverLeft ? nil : gone
                    }
                } else { model.perform(gone) }
            } cancel: { asking = nil }
        }
    }

    private func openFolder() {
        guard let own = agent.globalDir else { return }
        let folder = (universal ? model.state.mine.first(where: \.isShared).map { ($0.path as NSString).deletingLastPathComponent } : nil) ?? own
        if FileManager.default.fileExists(atPath: folder) { Panels.reveal(folder) } else { model.notice = .init(text: tr("Ce dossier n’existe pas encore. Il sera créé à la première installation.")) }
    }
}
