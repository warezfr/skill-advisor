import SkillAdvisorKit
import SwiftUI

@main
struct SkillAdvisorApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @State private var model = AppModel.shared

    var body: some Scene {
        Window("Skill Advisor", id: "main") {
            RootView()
                .id(model.tongue)
                .environment(model)
                .frame(minWidth: 1040, minHeight: 700)
        }
        .windowStyle(.hiddenTitleBar)
        .windowResizability(.contentMinSize)
        .defaultSize(width: 1200, height: 800)
        .commands { AppCommands(model: model) }

        MenuBarExtra {
            StatusMenu().id(model.tongue).environment(model)
        } label: {
            // Le nombre de points à voir, comme dans la fenêtre. Rien quand tout est en ordre.
            Image(systemName: "square.stack.3d.up.fill")
            if model.pending > 0 { Text(model.pending, format: .number) }
        }
    }
}

struct AppCommands: Commands {
    @Bindable var model: AppModel
    @Environment(\.openWindow) private var openWindow

    var body: some Commands {
        // Lue pour que les menus changent avec elle.
        let _ = model.tongue
        CommandGroup(replacing: .newItem) {}
        CommandGroup(after: .appInfo) {
            Button(tr("Chercher une nouvelle version…")) { model.screen = .settings; model.checkRelease(now: true) }.disabled(model.wizard != nil || model.client == nil)
        }
        CommandGroup(replacing: .appSettings) {
            // ⌘, comme partout ; la fenêtre est rouverte si elle était fermée.
            Button(tr("Réglages…")) { openWindow(id: "main"); model.screen = .settings }.keyboardShortcut(",").disabled(model.wizard != nil)
        }
        CommandGroup(before: .sidebar) {
            Picker(tr("Écran"), selection: $model.screen) {
                ForEach(AppModel.Screen.docked) { screen in
                    Text(screen.title).keyboardShortcut(screen.key).tag(screen)
                }
            }
            .pickerStyle(.inline)
            .labelsHidden()
            .disabled(model.wizard != nil)
            Button(tr("Nouveautés")) { model.screen = .news }.keyboardShortcut("n").disabled(model.wizard != nil)
            Divider()
            Picker(tr("Apparence"), selection: $model.look) { ForEach(Look.allCases) { Text($0.title).tag($0) } }
            Picker(tr("Langue"), selection: $model.tongue) { ForEach(Speech.allCases) { Text($0.title).tag($0) } }.disabled(model.busy != nil)
            Divider()
        }
        CommandMenu(tr("Machine")) {
            Group {
                Button(tr("Actualiser")) { model.refresh() }.keyboardShortcut("r")
                Button(tr("Chercher des mises à jour")) { model.checkUpdates() }.keyboardShortcut("u")
            }
            .disabled(model.wizard != nil)
        }
        CommandGroup(replacing: .help) {
            Link(tr("Skill Advisor sur GitHub"), destination: URL(string: "https://github.com/warezfr/skill-advisor")!)
            Link(tr("Donner mon avis"), destination: ReleaseCard.feedback)
        }
    }
}

struct StatusMenu: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openWindow) private var openWindow

    var body: some View {
        Text(model.wizard == nil ? model.speech.replacing("\n", with: " ") : tr("Configuration en cours"))
        Divider()
        Button(tr("Ouvrir Skill Advisor")) {
            openWindow(id: "main")
            NSApp.activate()
        }
        Button(tr("Actualiser")) { model.refresh() }.disabled(model.wizard != nil)
        if let version = model.release?.offer { Button(tr("Mettre à jour vers la version \(version)…")) { openWindow(id: "main"); NSApp.activate(); model.screen = model.release?.isPushed == true ? .machine : .settings; model.askUpdate() }.disabled(model.wizard != nil) }
        Divider()
        Button(tr("Quitter Skill Advisor")) { NSApp.terminate(nil) }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        AppModel.shared.applyLook()
        AppModel.shared.launch()
        #if DEBUG
        Rehearsal.runIfAsked()
        #endif
    }

    func applicationDidBecomeActive(_ notification: Notification) { AppModel.shared.refreshIfStale(); AppModel.shared.comeBack() }

    // Un geste en cours écrit des fichiers : l'application attend sa fin avant de quitter.
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard AppModel.shared.busy != nil, let work = AppModel.shared.work else { return .terminateNow }
        Task {
            await work.value
            sender.reply(toApplicationShouldTerminate: true)
        }
        return .terminateLater
    }
}
