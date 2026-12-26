import SkillAdvisorKit
import SwiftUI

extension Color {
    init(hex: UInt32) {
        self.init(red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255)
    }
    static let ink = Color(hex: 0x14213D)
    static let inkSoft = Color(hex: 0x3B4763)
    static let butter = Color(hex: 0xFFD23E)
    static let mint = Color(hex: 0x8FE0B0)
    static let leaf = Color(hex: 0x1E9B62)
    static let alarm = Color(hex: 0xC9331F)
}

extension Font {
    static func round(_ size: CGFloat, _ weight: Font.Weight = .medium) -> Font { .system(size: size, weight: weight, design: .rounded) }
}

/// Bouton en capsule. `quiet` : action secondaire.
struct Pill: ButtonStyle {
    var tint = Color.ink
    var quiet = false
    var height: CGFloat = 40
    @Environment(\.isEnabled) private var enabled
    @Environment(\.accessibilityReduceMotion) private var still

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.round(15, .bold))
            .lineLimit(1)
            .fixedSize()
            .foregroundStyle(quiet ? tint : .white)
            .padding(.horizontal, 17)
            .frame(height: height)
            .background(quiet ? tint.opacity(0.1) : tint, in: .capsule)
            .contentShape(.capsule)
            .opacity(enabled ? 1 : 0.45)
            .scaleEffect(configuration.isPressed && !still ? 0.93 : 1)
            .animation(.spring(duration: 0.25, bounce: 0.4), value: configuration.isPressed)
    }
}

/// Une carte se soulève à peine sous le pointeur.
struct Lift: ViewModifier {
    @State private var over = false
    @Environment(\.accessibilityReduceMotion) private var still

    func body(content: Content) -> some View {
        content
            .scaleEffect(over && !still ? 1.012 : 1)
            .rotationEffect(.degrees(over && !still ? -0.4 : 0))
            .animation(.spring(duration: 0.4, bounce: 0.45), value: over)
            .onHover { over = $0 }
    }
}

/// Demande de confirmation, dans la carte même : ce qui va se passer, puis deux boutons.
struct ConfirmBox: View {
    var text: String
    /// Case à cocher, quand le geste peut garder une copie.
    var keep: (label: String, value: Binding<Bool>)?
    var verb: String
    var destructive = false
    var confirm: () -> Void
    var cancel: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(text)
                .font(.round(14.5))
                .foregroundStyle(Color.ink)
                .fixedSize(horizontal: false, vertical: true)
            if let keep {
                Toggle(keep.label, isOn: keep.value)
                    .toggleStyle(.checkbox)
                    .font(.round(14.5))
                    .foregroundStyle(Color.ink)
            }
            HStack(spacing: 8) {
                Button(verb, action: confirm).buttonStyle(Pill(tint: destructive ? .alarm : .ink))
                Button("Annuler", action: cancel).buttonStyle(Pill(quiet: true)).keyboardShortcut(.cancelAction)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.ink.opacity(0.055), in: .rect(cornerRadius: 20))
    }
}

/// Résultat d'un geste, avec son annulation.
struct NoticeView: View {
    @Environment(AppModel.self) private var model
    var notice: AppModel.Notice

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: notice.failed ? "exclamationmark.circle.fill" : "checkmark.circle.fill")
                .foregroundStyle(notice.failed ? Color.alarm : Color.leaf)
                .font(.system(size: 18, weight: .semibold))
                .accessibilityHidden(true)
            Text(notice.text)
                .font(.round(14.5, .semibold))
                .foregroundStyle(Color.ink)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            if let undo = notice.undo {
                Button(undo.label) { model.perform(undo.gesture) }.buttonStyle(Pill(quiet: true)).disabled(model.busy != nil)
            }
            Button("Fermer", systemImage: "xmark") { model.notice = nil }
                .labelStyle(.iconOnly)
                .buttonStyle(.plain)
                .font(.system(size: 12, weight: .bold))
                .foregroundStyle(Color.inkSoft)
                .frame(width: 28, height: 28)
                .contentShape(.circle)
        }
        .padding(.leading, 16)
        .padding(.trailing, 8)
        .padding(.vertical, 9)
        .background(.white, in: .rect(cornerRadius: 22))
        .accessibilityElement(children: .contain)
        .onAppear { AccessibilityNotification.Announcement(notice.text).post() }
    }
}
