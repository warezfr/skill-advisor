import AppKit
import SkillAdvisorKit
import SwiftUI

// MARK: Nouvelle version de Skill Advisor

extension AppModel {
    /// `now` : demandé par un clic. La réponse est alors toujours dite, même quand il n'y a rien de nouveau.
    func checkRelease(now: Bool) {
        // Clic pendant une recherche automatique : elle est refaite ensuite, pour lui répondre.
        guard !releaseBusy else { if now { releaseAsked = true }; return }
        releaseBusy = true
        Task {
            defer {
                releaseBusy = false
                if releaseAsked { releaseAsked = false; checkRelease(now: true) }
            }
            guard let r = try? await read({ try await $0.release(now: now) }) else {
                if now { releaseNote = tr("Je n’ai pas pu chercher de nouvelle version. Réessayez.") }
                return
            }
            if now || release?.offer != r.offer { releaseNote = nil }
            release = r
            if now { releaseNote = r.answer }
        }
    }

    /// Depuis Applications, l'application se remplace elle-même ; ailleurs (image disque, dossier protégé), le navigateur prend le fichier.
    static let replaceable = Updater.canReplace(Bundle.main.bundleURL)

    /// Montre ce qui va se passer. Rien n'est téléchargé avant l'accord.
    func askUpdate() {
        guard Self.replaceable else { return downloadRelease() }
        guard updating == nil else { return }
        releaseNote = nil
        updateFailed = false
        updateAsked = true
    }

    func startUpdate() {
        guard let release, let version = release.offer, updating == nil else { return }
        updateAsked = false
        updating = .download(0)
        var file = release.file
        #if DEBUG
        if let trial = Rehearsal.update { file = trial }
        #endif
        let app = Bundle.main.bundleURL
        let updater = Updater(file: file, version: version, app: app, identifier: Bundle.main.bundleIdentifier ?? "")
        updateTask = Task {
            defer { updating = nil; updateTask = nil }
            do {
                let ready = try await updater.prepare { stage in Task { @MainActor in if self.updating != nil { self.updating = stage } } }
                updating = .swap
                // Un geste en cours écrit des fichiers : il finit avant l'échange. Le geste suivant ne peut pas partir entre les deux.
                while let work { await work.value }
                guard !Task.isCancelled else { return ready.discard() }
                try updater.swap(ready)
                try updater.reopen(ready, home: Keep.home)
                NSApp.terminate(nil)
            } catch {
                guard !Task.isCancelled else { return }
                updateFailed = true
                releaseNote = (error as? EngineError)?.message ?? tr("La mise à jour n’a pas abouti. Rien n’a été remplacé. Vérifiez le réseau, puis réessayez.")
            }
        }
    }

    func cancelUpdate() { updateTask?.cancel() }

    /// À la main : le navigateur télécharge le fichier.
    func downloadRelease() {
        guard let release else { return }
        updateFailed = false
        NSWorkspace.shared.open(release.file)
        releaseNote = tr("Le fichier se télécharge dans votre navigateur. Ouvrez-le, quittez Skill Advisor, puis faites glisser la nouvelle version dans Applications et remplacez l’ancienne.")
    }

    func postponeRelease() {
        guard let version = release?.offer else { return }
        release?.later = true
        Task {
            do { try await read { try await $0.skipRelease(version) } } catch {
                // Rien n'a été noté : la proposition revient, et la raison est dite.
                release?.later = false
                notice = Notice(text: (error as? EngineError)?.message ?? tr("Ce choix n’a pas été enregistré."), failed: true)
            }
        }
    }
}

/// Mettre à jour : le bouton, puis la confirmation, puis l'avancement. Les mêmes étapes sur l'écran principal et dans Réglages.
private struct UpdateSteps<Others: View>: View {
    @Environment(AppModel.self) private var model
    var version: String
    var wide: Bool
    @ViewBuilder var others: Others

    var body: some View {
        if let stage = model.updating {
            VStack(alignment: .leading, spacing: 9) {
                switch stage {
                case .download(let part):
                    ProgressView(value: part).tint(Tone.ok.ink).accessibilityLabel(tr("Téléchargement de la version \(version)"))
                    HStack {
                        Small(tr("Téléchargement : \(Int(part * 100)) %"))
                        Spacer()
                        Button(tr("Annuler")) { model.cancelUpdate() }.buttonStyle(Pill(quiet: true))
                    }
                case .check: Working(text: tr("Je vérifie le fichier…"))
                case .swap: Working(text: tr("Je me ferme, puis je me rouvre à jour…"))
                }
            }
        } else if model.updateAsked {
            ConfirmBox(text: tr("Je télécharge la version \(version) depuis GitHub, je vérifie son empreinte, puis je me ferme et je me rouvre à jour. Vos skills, vos réglages et vos sauvegardes ne changent pas. macOS pourra vous redemander l’accès à vos dossiers."), verb: tr("Mettre à jour")) {
                model.startUpdate()
            } cancel: { model.updateAsked = false }
        } else if wide { buttons } else { Flow(spacing: 8) { buttons } }
    }

    @ViewBuilder private var buttons: some View {
        if AppModel.replaceable {
            Button(model.updateFailed ? tr("Réessayer") : tr("Mettre à jour vers la \(version)"), systemImage: "arrow.down.circle") { model.askUpdate() }.buttonStyle(Pill(wide: wide))
            if model.updateFailed { Button(tr("Télécharger le fichier"), systemImage: "arrow.down.to.line") { model.downloadRelease() }.buttonStyle(Pill(quiet: true, wide: wide)) }
        } else {
            Button(tr("Télécharger la \(version)"), systemImage: "arrow.down.to.line") { model.downloadRelease() }.buttonStyle(Pill(wide: wide))
        }
        others
    }
}

/// En tête de l'écran principal, tant que la version n'est ni installée ni remise à plus tard.
struct ReleaseBanner: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        if let release = model.release, release.isPushed, let version = release.offer {
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 12) {
                    Image(systemName: "arrow.down.circle.fill").font(.system(size: 20, weight: .medium)).foregroundStyle(Tone.ok.ink).accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(tr("Skill Advisor \(version) est disponible")).font(.title(16)).foregroundStyle(Color.ink).wraps()
                        Small(model.releaseNote ?? tr("Vous avez la version \(release.current)."))
                    }
                }
                UpdateSteps(version: version, wide: false) {
                    Button(tr("Ce qui change")) { NSWorkspace.shared.open(release.page) }.buttonStyle(Pill(quiet: true))
                    Button(tr("Plus tard")) { model.postponeRelease() }.buttonStyle(Pill(quiet: true))
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.card, in: .rect(cornerRadius: 22, style: .continuous))
            .accessibilityElement(children: .contain)
        }
    }
}

/// Dans Réglages : version installée, recherche à la demande, avis.
struct ReleaseCard: View {
    static let feedback = URL(string: "https://github.com/warezfr/skill-advisor/issues/new")!
    @Environment(AppModel.self) private var model

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Heading(tr("Version"))
                Spacer()
                Tag(model.state.version ?? model.release?.current ?? "")
            }
            if let version = model.release?.offer {
                Small(model.releaseNote ?? tr("La version \(version) est disponible."))
                UpdateSteps(version: version, wide: true) {
                    Button(tr("Ce qui change")) { if let page = model.release?.page { NSWorkspace.shared.open(page) } }.buttonStyle(Pill(quiet: true, wide: true))
                }
            } else {
                Small(model.releaseNote ?? tr("Une nouvelle version vous est annoncée ici. Rien ne s’installe tout seul."))
            }
            if model.updating != nil {} else if model.releaseBusy { Working(text: tr("Je cherche…")) } else {
                Button(tr("Chercher une nouvelle version"), systemImage: "arrow.clockwise") { model.checkRelease(now: true) }.buttonStyle(Pill(quiet: true, wide: true)).disabled(model.client == nil)
            }
            Button(tr("Donner mon avis"), systemImage: "bubble.left") { NSWorkspace.shared.open(Self.feedback) }.buttonStyle(Pill(quiet: true, wide: true))
        }
        .card(18)
    }
}
