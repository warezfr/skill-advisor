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

    /// Le navigateur télécharge le fichier : macOS garde ainsi ses contrôles habituels.
    func downloadRelease() {
        guard let release else { return }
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
                HStack(spacing: 8) {
                    Button(tr("Télécharger"), systemImage: "arrow.down.to.line") { model.downloadRelease() }.buttonStyle(Pill())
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
                Button(tr("Télécharger la \(version)"), systemImage: "arrow.down.to.line") { model.downloadRelease() }.buttonStyle(Pill(wide: true))
                Button(tr("Ce qui change")) { if let page = model.release?.page { NSWorkspace.shared.open(page) } }.buttonStyle(Pill(quiet: true, wide: true))
            } else {
                Small(model.releaseNote ?? tr("Une nouvelle version vous est annoncée ici. Rien ne s’installe tout seul."))
            }
            if model.releaseBusy { Working(text: tr("Je cherche…")) } else {
                Button(tr("Chercher une nouvelle version"), systemImage: "arrow.clockwise") { model.checkRelease(now: true) }.buttonStyle(Pill(quiet: true, wide: true)).disabled(model.client == nil)
            }
            Button(tr("Donner mon avis"), systemImage: "bubble.left") { NSWorkspace.shared.open(Self.feedback) }.buttonStyle(Pill(quiet: true, wide: true))
        }
        .card(18)
    }
}
