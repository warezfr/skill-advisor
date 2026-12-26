import SkillAdvisorKit
import SwiftUI

struct BackupsView: View {
    @Environment(AppModel.self) private var model
    private var list: [Backup] { model.state.backups.filter(\.isSkillBackup) }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Sauvegardes").font(.round(34, .heavy)).tracking(-0.6).foregroundStyle(Color.ink).accessibilityAddTraits(.isHeader)
            if let notice = model.notice { NoticeView(notice: notice) }
            if list.isEmpty {
                Text("Aucune sauvegarde. Quand vous désinstallez un skill, vous pouvez en garder une ici.")
                    .font(.round(17, .semibold)).foregroundStyle(Color.ink).multilineTextAlignment(.center)
                    .frame(maxWidth: 460).frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollView { LazyVStack(spacing: 8) { ForEach(list) { BackupRow(backup: $0) } }.padding(.bottom, 24) }.scrollIndicators(.never)
            }
        }
        .padding(.horizontal, 48)
        .padding(.top, 8)
        .frame(maxWidth: 1080)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
}

struct BackupRow: View {
    @Environment(AppModel.self) private var model
    var backup: Backup
    @State private var deleting = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(backup.title).font(.round(16.5, .bold)).foregroundStyle(Color.ink).lineLimit(1)
                    Text(detail).font(.round(14)).foregroundStyle(Color.inkSoft).lineLimit(1)
                }
                Spacer(minLength: 12)
                if !deleting {
                    Button("Restaurer") {
                        model.perform(.restore(ids: [backup.id], name: backup.title, overLink: backup.origin == "replace", force: []))
                    }
                    .buttonStyle(Pill())
                    Button("Supprimer") { deleting = true }.buttonStyle(Pill(tint: .alarm, quiet: true))
                }
            }
            if deleting {
                ConfirmBox(text: "La sauvegarde de \(backup.title) sera supprimée pour de bon.", verb: "Supprimer", destructive: true) {
                    deleting = false
                    model.perform(.deleteBackup(id: backup.id, name: backup.title))
                } cancel: { deleting = false }
            }
        }
        .disabled(model.busy != nil)
        .padding(.horizontal, 18)
        .padding(.vertical, 12)
        .background(.white, in: .rect(cornerRadius: 22, style: .continuous))
    }

    private var detail: String {
        let n = backup.names.count
        return [backup.date?.formatted(.dateTime.day().month(.wide).year().hour().minute().locale(Locale(identifier: "fr_FR"))),
                n > 1 ? "\(n) skills" : nil, backup.size.map { $0.formatted(.byteCount(style: .file)) }].compactMap { $0 }.joined(separator: " · ")
    }
}
