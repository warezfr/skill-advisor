import Foundation

/// Réglages d'un serveur MCP tels que le moteur les montre : les valeurs secrètes y sont remplacées par ••••.
public struct McpSettings: Decodable, Sendable, Equatable {
    public var command: String?
    public var args: [String]?
    public var url: String?
    public var env: [String: String]?
    public var headers: [String: String]?
    public static let mask = "••••"
}

/// Ce qui change dans un serveur, et rien d'autre : une valeur secrète non touchée n'est jamais envoyée.
public struct McpPatch: Sendable, Equatable {
    public var fields: [String: JSON]
}

/// Un serveur en cours de modification, à l'écran.
public struct McpDraft: Sendable, Equatable {
    /// Une variable ou un en-tête.
    public struct Line: Sendable, Equatable, Identifiable {
        public var id: Int
        public var name: String
        public var value: String
        /// Nom d'origine ; `nil` pour une ligne ajoutée ici.
        public var original: String?
        /// La valeur actuelle est secrète : elle reste cachée, et un champ vide la garde.
        public var isSecret: Bool
        /// Déjà réglée : son nom ne change pas.
        public var isNew: Bool { original == nil }
    }

    public let settings: McpSettings
    public var command: String
    /// Un argument par ligne.
    public var args: String
    public var url: String
    public var lines: [Line]
    private var next: Int

    public init(_ settings: McpSettings) {
        self.settings = settings
        command = settings.command ?? ""
        args = (settings.args ?? []).joined(separator: "\n")
        url = settings.url ?? ""
        let values = (settings.url == nil ? settings.env : settings.headers) ?? [:]
        lines = values.keys.sorted().enumerated().map { i, name in
            let value = values[name] ?? "", secret = value.contains(McpSettings.mask)
            return Line(id: i, name: name, value: secret ? "" : value, original: name, isSecret: secret)
        }
        next = lines.count
    }

    public var isRemote: Bool { settings.url != nil }
    /// Un argument sur plusieurs lignes, ou une liste coupée à l'affichage : la modifier ici la casserait.
    public var canEditArgs: Bool { !(settings.args ?? []).contains { $0.contains(where: \.isNewline) } && (settings.args ?? []).count < 60 }

    public mutating func addLine() {
        lines.append(Line(id: next, name: "", value: "", original: nil, isSecret: false))
        next += 1
    }

    /// Les seuls champs changés ; `nil` quand rien n'a bougé.
    public var patch: McpPatch? {
        var fields: [String: JSON] = [:]
        if isRemote {
            let new = url.trimmingCharacters(in: .whitespaces)
            if new != settings.url { fields["url"] = .string(new) }
        } else {
            let new = command.trimmingCharacters(in: .whitespaces)
            if new != (settings.command ?? "") { fields["command"] = .string(new) }
            let list = args.split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
            // Comparé comme il a été affiché : un argument vide ou bordé d'espaces ne compte pas comme un changement.
            if canEditArgs, args != (settings.args ?? []).joined(separator: "\n") { fields["args"] = .list(list) }
        }
        let before = (isRemote ? settings.headers : settings.env) ?? [:]
        var values: [String: JSON] = [:]
        let kept = Set(lines.compactMap(\.original))
        for name in before.keys where !kept.contains(name) { values[name] = .null }
        for line in lines {
            let name = line.name.trimmingCharacters(in: .whitespaces)
            if line.isNew { if !name.isEmpty { values[name] = .string(line.value) } } else if line.isSecret { if !line.value.isEmpty { values[name] = .string(line.value) } } else if line.value != before[name] { values[name] = .string(line.value) }
        }
        if !values.isEmpty { fields[isRemote ? "headers" : "env"] = .object(values) }
        return fields.isEmpty ? nil : McpPatch(fields: fields)
    }
}
