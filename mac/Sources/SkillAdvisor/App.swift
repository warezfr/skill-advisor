import SkillAdvisorKit
import SwiftUI

@main
struct SkillAdvisorApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @State private var model = AppModel.shared

    var body: some Scene {
        Window("Skill Advisor", id: "main") {
            RootView()
                .environment(model)
                .frame(minWidth: 1040, minHeight: 700)
        }
        .windowStyle(.hiddenTitleBar)
        .windowResizability(.contentMinSize)
        .defaultSize(width: 1200, height: 800)
        .commands { AppCommands(model: model) }

        MenuBarExtra {
            StatusMenu().environment(model)
        } label: {
            // Le nombre de points à voir, comme dans la fenêtre. Rien quand tout est en ordre.
            Image(systemName: "square.stack.3d.up.fill")
            if model.pending > 0 { Text(model.pending, format: .number) }
        }
    }
}

struct AppCommands: Commands {
    @Bindable var model: AppModel

    var body: some Commands {
        CommandGroup(replacing: .newItem) {}
        CommandGroup(after: .appInfo) {
            Button("Chercher une nouvelle version…") { model.screen = .settings; model.checkRelease(now: true) }.disabled(model.wizard != nil || model.client == nil)
        }
        CommandGroup(before: .sidebar) {
            Picker("Écran", selection: $model.screen) {
                ForEach(AppModel.Screen.docked) { screen in
                    Text(screen.title).keyboardShortcut(screen.key).tag(screen)
                }
            }
            .pickerStyle(.inline)
            .labelsHidden()
            .disabled(model.wizard != nil)
            Button("Nouveautés") { model.screen = .news }.keyboardShortcut("n").disabled(model.wizard != nil)
            Divider()
            Picker("Apparence", selection: $model.look) { ForEach(Look.allCases) { Text($0.title).tag($0) } }
            Divider()
        }
        CommandMenu("Machine") {
            Group {
                Button("Actualiser") { model.refresh() }.keyboardShortcut("r")
                Button("Chercher des mises à jour") { model.checkUpdates() }.keyboardShortcut("u")
            }
            .disabled(model.wizard != nil)
        }
        CommandGroup(replacing: .help) {
            Link("Skill Advisor sur GitHub", destination: URL(string: "https://github.com/warezfr/skill-advisor")!)
            Link("Donner mon avis", destination: ReleaseCard.feedback)
        }
    }
}

struct StatusMenu: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openWindow) private var openWindow

    var body: some View {
        Text(model.wizard == nil ? model.speech.replacing("\n", with: " ") : "Configuration en cours")
        Divider()
        Button("Ouvrir Skill Advisor") {
            openWindow(id: "main")
            NSApp.activate()
        }
        Button("Actualiser") { model.refresh() }.disabled(model.wizard != nil)
        if let version = model.release?.offer { Button("Télécharger la version \(version)") { model.downloadRelease() } }
        Divider()
        Button("Quitter Skill Advisor") { NSApp.terminate(nil) }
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
