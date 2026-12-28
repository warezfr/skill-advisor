import CoreText
import SkillAdvisorKit
import SwiftUI

// MARK: Couleurs, une valeur claire et une valeur sombre pour chacune

extension Color {
    init(hex: UInt32) {
        self.init(red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255)
    }
    init(_ light: UInt32, _ dark: UInt32) {
        self.init(nsColor: NSColor(name: nil) { look in
            NSColor(Color(hex: look.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? dark : light))
        })
    }

    /// Fond de la fenêtre : jaune tant qu'il reste un point, vert quand tout est en ordre.
    static let page = Color(0xFFD23E, 0x121A30)
    static let pageCalm = Color(0x8FE0B0, 0x10261F)
    static let card = Color(0xFFFFFF, 0x1F2A48)
    static let soft = Color(0xF3F4F7, 0x2A3658)
    static let ink = Color(0x14213D, 0xFFF7E0)
    static let inkSoft = Color(0x3B4763, 0xBCC6E0)
    static let line = Color(0xE5E8EF, 0x34416A)
    static let accent = Color(0x14213D, 0xFFD23E)
    static let accentInk = Color(0xFFFFFF, 0x14213D)
    static let picked = Color(0xFFF1D6, 0x3A3420)
    static let dock = Color(0x14213D, 0x0B1122)
    static let dockInk = Color(hex: 0xBAC4DC)
    static let dockSoft = Color(0x2C3B60, 0x26335A)

    // Couleurs du personnage : les mêmes de jour comme de nuit.
    static let night = Color(hex: 0x14213D)
    static let butter = Color(hex: 0xFFD23E)
    static let leaf = Color(hex: 0x1E8A58)
    static let alarm = Color(hex: 0xC9331F)
}

/// Sens d'une étiquette. Le texte et son fond restent lisibles dans les deux palettes.
enum Tone {
    case bad, warn, info, ok, link, plain
    var ink: Color {
        switch self {
        case .bad: Color(0xB92C1A, 0xFFA08F)
        case .warn: Color(0x8A4A00, 0xFFD27A)
        case .info: Color(0x1C57BF, 0xA5C5FF)
        case .ok: Color(0x14734A, 0x8FE6B4)
        case .link: Color(0x6A3DB5, 0xD3BCFA)
        case .plain: .inkSoft
        }
    }
    var fill: Color {
        switch self {
        case .bad: Color(0xFDE4DF, 0x4B2430)
        case .warn: Color(0xFFEFD2, 0x3F3524)
        case .info: Color(0xE0EAFC, 0x233A6B)
        case .ok: Color(0xDCF4E6, 0x1C4440)
        case .link: Color(0xECE3FA, 0x3A2F63)
        case .plain: .soft
        }
    }
}

extension Verdict {
    var tone: Tone {
        switch self {
        case .none: .ok
        case .notes: .plain
        case .look: .warn
        case .risk: .bad
        }
    }
}

// MARK: Police

/// Outfit, livrée avec l'application (licence OFL). Une seule police variable : la graisse est un réglage.
enum Outfit {
    private static let ready: Bool = {
        guard let url = Bundle.main.url(forResource: "Outfit", withExtension: "woff2", subdirectory: "Fonts") else { return false }
        return CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
    }()
    private struct Key: Hashable { var size: CGFloat, weight: Int }
    private static var made: [Key: Font] = [:]
    private static let axis = 0x77676874 // « wght »

    static func font(_ size: CGFloat, _ weight: Int) -> Font {
        let key = Key(size: size, weight: weight)
        if let font = made[key] { return font }
        let font: Font
        if ready {
            let look = CTFontDescriptorCreateWithAttributes([kCTFontNameAttribute: "Outfit-Thin", kCTFontVariationAttribute: [axis: weight]] as CFDictionary)
            font = Font(CTFontCreateWithFontDescriptor(look, size, nil))
        } else {
            font = .system(size: size, weight: weight >= 500 ? .medium : .regular, design: .rounded)
        }
        made[key] = font
        return font
    }
}

extension Font {
    /// Texte courant.
    static func body(_ size: CGFloat = 14.5) -> Font { Outfit.font(size, 400) }
    /// Titres, noms, boutons.
    static func title(_ size: CGFloat = 15) -> Font { Outfit.font(size, 500) }
    static func code(_ size: CGFloat = 12.5) -> Font { .system(size: size, design: .monospaced) }
}

// MARK: Apparence

/// Langue choisie. Gardée là où macOS range la langue de chaque application : Réglages Système montre donc le même choix,
/// et les menus fournis par macOS suivent au lancement suivant.
enum Speech: String, CaseIterable, Identifiable {
    case system, fr, en
    var id: Self { self }
    var title: String {
        switch self {
        case .system: tr("Comme le Mac")
        case .fr: "Français"
        case .en: "English"
        }
    }
    var lang: Lang { Lang(rawValue: rawValue) ?? .system }

    private static let key = "AppleLanguages"
    static var saved: Speech {
        guard let store = Keep.store, let id = Bundle.main.bundleIdentifier, let list = store.persistentDomain(forName: id)?[key] as? [String], let first = list.first else { return .system }
        return Lang.of(first) == .fr ? .fr : .en
    }
    func save() {
        if self == .system { Keep.store?.removeObject(forKey: Self.key) } else { Keep.store?.set([rawValue], forKey: Self.key) }
    }
}

enum Look: String, CaseIterable, Identifiable {
    case light, dark, system
    var id: Self { self }
    var title: String {
        switch self {
        case .light: tr("Clair")
        case .dark: tr("Sombre")
        case .system: tr("Comme le Mac")
        }
    }
    var appearance: NSAppearance? {
        switch self {
        case .light: NSAppearance(named: .aqua)
        case .dark: NSAppearance(named: .darkAqua)
        case .system: nil
        }
    }
}

// MARK: Boutons et surfaces

/// Bouton en capsule. `quiet` : action secondaire. `danger` : le geste retire quelque chose.
struct Pill: ButtonStyle {
    var quiet = false
    var danger = false
    var wide = false
    /// Action secondaire posée sur le fond coloré de la fenêtre.
    var paper = false
    var height: CGFloat = 38
    @Environment(\.isEnabled) private var enabled
    @Environment(\.accessibilityReduceMotion) private var still

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.title(14.5))
            .lineLimit(1)
            .fixedSize()
            .foregroundStyle(danger ? (quiet ? Tone.bad.ink : .white) : quiet || paper ? .ink : .accentInk)
            .padding(.horizontal, 16)
            .frame(maxWidth: wide ? .infinity : nil)
            .frame(height: height)
            .background(danger ? (quiet ? Tone.bad.fill : .alarm) : quiet ? .soft : paper ? .card : .accent, in: .capsule)
            .contentShape(.capsule)
            .opacity(enabled ? 1 : 0.45)
            .scaleEffect(configuration.isPressed && !still ? 0.94 : 1)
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

extension View {
    func card(_ padding: CGFloat = 20) -> some View {
        self.padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.card, in: .rect(cornerRadius: 26, style: .continuous))
    }
    func wraps() -> some View { fixedSize(horizontal: false, vertical: true) }
}
