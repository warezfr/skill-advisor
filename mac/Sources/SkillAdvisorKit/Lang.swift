import Foundation
import os

/// Langue de l'application. Le français écrit dans le code sert de clé ; `English.swift` donne l'anglais.
public enum Lang: String, CaseIterable, Sendable {
    case fr, en

    private static let store = OSAllocatedUnfairLock(initialState: Lang.system)

    /// Langue en cours : lue par `tr`, par le moteur (en-tête X-SA-Lang) et par le conseil.
    public static var current: Lang {
        get { store.withLock { $0 } }
        set { store.withLock { $0 = newValue } }
    }

    /// SA_LANG (essais), puis la langue du Mac : français s'il est en français, sinon anglais.
    public static var system: Lang {
        if let asked = ProcessInfo.processInfo.environment["SA_LANG"].flatMap(Lang.init) { return asked }
        let global = CFPreferencesCopyValue("AppleLanguages" as CFString, kCFPreferencesAnyApplication, kCFPreferencesCurrentUser, kCFPreferencesAnyHost) as? [String]
        return of(global?.first ?? Locale.preferredLanguages.first)
    }
    public static func of(_ language: String?) -> Lang { language?.lowercased().hasPrefix("fr") == true ? .fr : .en }

    /// Pour les nombres, les tailles et les dates.
    public var locale: Locale { Locale(identifier: self == .fr ? "fr_FR" : "en_US") }
    /// Pluriel : « 0 skill » en français, « 0 skills » en anglais.
    public func many(_ n: Int) -> Bool { self == .fr ? n > 1 : n != 1 }
}

/// Un texte et ses valeurs : `tr("Bonjour \(nom)")` cherche la clé « Bonjour {0} ».
public struct Phrase: ExpressibleByStringInterpolation, Sendable {
    let key: String, values: [String]

    public struct StringInterpolation: StringInterpolationProtocol {
        var key = "", values: [String] = []
        public init(literalCapacity: Int, interpolationCount: Int) {}
        public mutating func appendLiteral(_ text: String) { key += text }
        public mutating func appendInterpolation<T>(_ value: T) {
            key += "{\(values.count)}"
            values.append(String(describing: value))
        }
    }
    public init(stringLiteral value: String) { (key, values) = (value, []) }
    public init(stringInterpolation i: StringInterpolation) { (key, values) = (i.key, i.values) }

    func text(in lang: Lang) -> String {
        // Un même mot français à deux sens porte une précision, jamais montrée : « Annuler¦défaire ».
        var s = (lang == .en ? english[key] : nil) ?? key.split(separator: "¦", omittingEmptySubsequences: false).first.map(String.init) ?? key
        guard !values.isEmpty else { return s }
        var out = ""
        while let r = s.range(of: #"\{\d\}"#, options: .regularExpression) {
            out += s[..<r.lowerBound]
            let i = Int(s[s.index(after: r.lowerBound)..<s.index(before: r.upperBound)]) ?? 0
            out += values.indices.contains(i) ? values[i] : String(s[r])
            s = String(s[r.upperBound...])
        }
        return out + s
    }
}

/// Texte dans la langue en cours.
public func tr(_ phrase: Phrase) -> String { phrase.text(in: .current) }
/// Texte reçu d'ailleurs (nom d'un filtre, constat du contrôle) : traduit s'il est connu, sinon tel quel.
public func tr(any text: String) -> String { Phrase(stringLiteral: text).text(in: .current) }
/// « nom : texte », avec la ponctuation de la langue.
public func pair(_ name: String, _ text: String) -> String { tr("\(name) : \(text)") }
