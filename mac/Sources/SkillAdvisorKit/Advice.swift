import Foundation
import JavaScriptCore

// Le conseil et la recherche sont les mêmes que dans l'interface web : mêmes fichiers (prototype/src), exécutés ici par
// JavaScriptCore. Rien n'est réécrit en Swift, donc les deux interfaces proposent toujours la même chose.

public struct AdviceBook: Decodable, Sendable, Equatable {
    public struct Choice: Decodable, Sendable, Equatable, Identifiable { public var id: String, label: String }
    public struct Question: Decodable, Sendable, Equatable, Identifiable {
        public var id: String, text: String, multi: Bool, options: [Choice]
    }
    public struct Goal: Decodable, Sendable, Equatable, Identifiable {
        public var id: String, title: String, hint: String, questions: [Question]
    }
    public struct Group: Decodable, Sendable, Equatable, Identifiable {
        public var title: String, goals: [String]
        public var id: String { title }
    }
    public struct Family: Decodable, Sendable, Equatable, Identifiable { public var id: String, title: String, count: Int }
    public struct Scenario: Decodable, Sendable, Equatable, Identifiable {
        public var id: String, family: String, title: String, hint: String, goal: String
        public var answers: Answers
    }
    public var goals: [Goal], groups: [Group], families: [Family], scenarios: [Scenario], categories: [Choice]
    /// Skills cherchables, skills notés, et skills recensés par skills.sh.
    public var searchable: Int, rated: Int, listed: Int
    /// Skills trouvés hors de skills.sh : cherchables, sans note.
    public var outside: Int
    public var generatedAt: String?
}

/// Réponses aux questions : une ou plusieurs valeurs par question.
public typealias Answers = [String: [String]]

/// Un skill de la base, avec ce qu'il faut pour le montrer et l'installer.
public struct Pick: Decodable, Sendable, Equatable, Identifiable {
    public var id: String, name: String, source: String
    public var installs: Int
    public var official: Bool
    public var score: Int?
    /// 0 aucun avertissement, 1 à regarder, 2 élevé.
    public var warn: Int
    public var categories: [String]
    public var about: String?
    /// Pourquoi ce skill ne peut être installé que depuis sa page.
    public var manual: String?
    public var why: [String]?
    /// Catégorie qui explique la proposition quand aucune réponse ne la désigne.
    public var base: String?
    /// Options rivales : le skill concerne plutôt un autre choix.
    public var off: [String]?
    /// Autre piste : pourquoi ce skill passe après ceux du projet. Absent pour un skill du projet.
    public var weak: String?
    /// Où ce skill a été trouvé, quand ce n'est pas sur skills.sh : son nombre d'installations est alors inconnu.
    public var outside: String?
    public var stars: Int?
    /// Contenu déjà contrôlé. Faux : le contrôle passe à l'installation.
    public var checked: Bool

    /// Sa page publique : skills.sh, ou le dépôt quand skills.sh ne le recense pas.
    public var listing: URL? {
        guard outside == nil else { return page }
        return "https://skills.sh/\(source)/\(name)".addingPercentEncoding(withAllowedCharacters: .urlPathAllowed.union(.init(charactersIn: ":"))).flatMap(URL.init)
    }
}

/// Réponse des annuaires publics à une recherche.
public struct Elsewhere: Codable, Sendable, Equatable {
    public struct Found: Codable, Sendable, Equatable { public var name: String, source: String, about: String, stars: Int?, license: String?, from: String }
    public struct Directory: Codable, Sendable, Equatable, Identifiable { public var id: String, name: String, ok: Bool, count: Int, message: String? }
    public var results: [Found], directories: [Directory]
}

public struct Hint: Decodable, Sendable, Equatable, Identifiable {
    public var id: String, name: String
    public var about: String?
    public var score: Int?
    public var why: [String]
}

public struct Advice: Decodable, Sendable, Equatable {
    /// Les skills du projet d'abord (`own` en tout), puis les autres pistes.
    public var skills: [Pick], total: Int, own: Int
    public var servers: [Hint], plugins: [Hint]
    /// À cocher d'avance : au plus trois, jamais un skill déjà installé ou à avertissement élevé.
    public var preselected: [String]
    /// Le scénario ne compte plus : ses réponses décisives ont été changées.
    public var dropped: Bool
    /// Peu de skills fiables sur ce sujet.
    public var thin: Bool
}

public struct SearchQuery: Sendable, Equatable {
    public enum Sort: String, Sendable, CaseIterable { case score, installs, trend }
    public enum Warnings: String, Sendable, CaseIterable { case any, noHigh, none }
    public var text = "", category = "", minimum = 0, official = false
    public var warnings = Warnings.any, sort = Sort.score
    public init() {}
}

public struct SearchPage: Decodable, Sendable, Equatable { public var total: Int, rows: [Pick] }

public struct SkillReport: Decodable, Sendable, Equatable {
    public struct Audit: Decodable, Sendable, Equatable { public var name: String, status: String, detail: String? }
    public struct Alert: Decodable, Sendable, Equatable { public var level: String, text: String }
    public struct Finding: Decodable, Sendable, Equatable { public var label: String, file: String, line: Int?, excerpt: String }
    public var pick: Pick
    public var stars: Int?, pushedAt: String?, license: String?
    public var score: Score?
    public var verdict: String?
    public var files: Int?, scripts: Int?
    public var audits: [Audit], alerts: [Alert], findings: [Finding]
}

public actor Advisor {
    private let context: JSContext

    public static let files = ["i18n", "en", "data", "search-data", "mcp-catalog-data", "plugin-catalog-data", "reco", "scenarios"]

    /// `folder` : le dossier `prototype/src` livré avec le moteur.
    public init(folder: URL, lang: Lang = .current) throws {
        let failure = EngineError(code: "ADVICE", message: tr("Le conseil n’a pas pu être chargé."))
        guard let context = JSContext() else { throw failure }
        context.evaluateScript("var window = this; window.SA_LANG = '\(lang.rawValue)';")
        for name in Self.files {
            guard let source = try? String(contentsOf: folder.appending(path: name + ".js"), encoding: .utf8) else { throw failure }
            context.evaluateScript(source)
        }
        context.evaluateScript(Self.glue)
        guard context.exception == nil, context.objectForKeyedSubscript("advise")?.isObject == true else { throw failure }
        self.context = context
    }

    public func book() throws -> AdviceBook { try call("book", "{}") }

    /// Scénarios qui répondent à une recherche, du plus proche au plus lointain.
    public func scenarios(matching text: String) throws -> [String] { try call("find", json(["text": .string(text)])) }

    public func advice(goal: String, answers: Answers, scenario: String?, installed: [String], limit: Int) throws -> Advice {
        try call("rank", json(["goal": .string(goal), "answers": .object(answers.mapValues { .list($0) }), "scenario": scenario.map { .string($0) } ?? .null,
                               "installed": .list(installed), "limit": .int(limit)]))
    }

    public func search(_ q: SearchQuery, limit: Int) throws -> SearchPage {
        try call("search", json(["text": .string(q.text), "category": .string(q.category), "minimum": .int(q.minimum), "official": .bool(q.official),
                                 "warnings": .string(q.warnings.rawValue), "sort": .string(q.sort.rawValue), "limit": .int(limit)]))
    }

    public func picks(_ ids: [String]) throws -> [Pick] { try call("picks", json(["ids": .list(ids)])) }
    public func report(_ id: String) throws -> SkillReport? { try call("report", json(["id": .string(id)])) }

    /// Base en ligne, quand le moteur en a une plus récente que la copie fournie. Rend vrai si elle a été prise.
    public func use(searchData: Data) throws -> Bool { try call("use", String(decoding: searchData, as: UTF8.self)) }

    /// Ajoute les résultats des annuaires à la base en mémoire : ils se lisent et se choisissent ensuite comme les autres.
    public func extend(_ found: [Elsewhere.Found]) throws -> [Pick] {
        try call("extend", String(decoding: try JSONEncoder().encode(["rows": found]), as: UTF8.self))
    }

    private func json(_ fields: [String: JSON]) throws -> String { String(decoding: try JSONEncoder().encode(fields), as: UTF8.self) }

    /// Le texte passe en argument, jamais dans du code : aucune saisie ne peut être exécutée.
    private func call<T: Decodable>(_ name: String, _ argument: String) throws -> T {
        let result = context.objectForKeyedSubscript("advise")?.invokeMethod(name, withArguments: [argument])
        defer { context.exception = nil }
        guard context.exception == nil, let text = result?.toString() else { throw EngineError(code: "ADVICE", message: tr("Le conseil n’a pas répondu.")) }
        do { return try JSONDecoder().decode(T.self, from: Data(text.utf8)) } catch {
            throw EngineError(code: "ADVICE", message: tr("Réponse inattendue du conseil."))
        }
    }

    private static let glue = #"""
    var advise = (function () {
      var hay = null, hayFor = null;
      function db() { return SA.search; }
      function pick(it, more) {
        var m = SA.reco.more(it[0]), k = db().details[it[0]] || m || {}, out = { id: it[0], name: it[1], source: it[2], installs: it[3] || 0, official: !!it[5], score: it[6] == null ? null : it[6],
          warn: it[7] || 0, categories: (it[4] || []).map(function (i) { return db().cats[i] ? db().cats[i].id : ''; }).filter(Boolean), about: k.d || null, manual: SA.reco.manual(it[0]) || null,
          outside: m ? m.from : null, stars: m ? m.st : null, checked: it[7] != null };
        for (var x in more || {}) out[x] = more[x];
        return out;
      }
      function scenario(id) { return id ? SA.scenarios.get(id) || null : null; }
      function answers(goal, a) {
        var out = {}, g = SA.data.goals[goal];
        g.qs.forEach(function (q) { var v = a[q.id] || []; if (q.multi) out[q.id] = v; else if (v.length) out[q.id] = v[0]; });
        return out;
      }
      function hints(list, n) {
        return list.slice(0, n).map(function (r) {
          var e = r.e;
          return { id: e.id, name: e.title || e.name || String(e.id).split('/').pop(), about: e.description || null, score: (e.score || {}).total == null ? null : e.score.total, why: r.why };
        });
      }
      function text(it) {
        if (hayFor !== db()) { hay = {}; hayFor = db(); }
        if (hay[it[0]] == null) { var k = db().details[it[0]] || SA.reco.more(it[0]); hay[it[0]] = (it[1] + ' ' + it[2] + (k && k.d ? ' ' + k.d : '')).toLowerCase(); }
        return hay[it[0]];
      }
      function stars(it) { var m = SA.reco.more(it[0]); return (m && m.st) || 0; }
      var api = {
        book: function () {
          var g = SA.data.goals, d = db();
          return {
            goals: Object.keys(g).map(function (id) { return { id: id, title: g[id].title, hint: g[id].hint || '', questions: g[id].qs.map(function (q) {
              return { id: q.id, text: q.q, multi: !!q.multi, options: q.opts.map(function (o) { return { id: o[0], label: o[1] }; }) }; }) }; }),
            groups: SA.data.goalGroups.map(function (x) { return { title: x.t, goals: x.ids }; }),
            families: SA.scenarios.families.map(function (f) { return { id: f.id, title: f.t, count: SA.scenarios.list.filter(function (s) { return s.fam === f.id; }).length }; }),
            scenarios: SA.scenarios.list.map(function (s) { var a = {}; for (var k in s.ans) a[k] = [].concat(s.ans[k]); return { id: s.id, family: s.fam, title: s.t, hint: s.hint || '', goal: s.goal, answers: a }; }),
            categories: d.cats.map(function (c) { return { id: c.id, label: SA.t(c.label) }; }),
            searchable: d.items.length, outside: Object.keys(d.more || {}).length, rated: Object.keys(d.details).length, listed: d.total || d.items.length, generatedAt: d.generatedAt || null
          };
        },
        find: function (a) { return SA.scenarios.find(a.text).map(function (s) { return s.id; }); },
        rank: function (a) {
          var sc = scenario(a.scenario), ans = answers(a.goal, a.answers), list = SA.reco.rank(a.goal, ans, sc), dropped = !!sc && !!SA.reco.dropped(sc, ans), kept = sc && !dropped ? sc : null;
          var ok = list.filter(function (r) {
            return !r.weak && r.why.length > 0 && r.it[7] !== 2 && a.installed.indexOf(r.id) < 0 && !SA.reco.manual(r.id) && (!kept || kept.picks.indexOf(r.id) > -1);
          });
          return {
            skills: list.slice(0, a.limit).map(function (r) { return pick(r.it, { why: r.why, base: r.base || null, off: r.off || [], weak: r.weak || null }); }), total: list.length,
            own: list.filter(function (r) { return !r.weak; }).length,
            servers: hints(SA.reco.mcp(a.goal, ans, null, sc), 4), plugins: hints(SA.reco.plugins(a.goal, ans, null, sc), 3),
            preselected: ok.slice(0, 3).map(function (r) { return r.id; }), dropped: dropped,
            thin: !!kept && kept.picks.filter(function (id) { return !!db().details[id]; }).length < 2
          };
        },
        search: function (a) {
          var d = db(), words = a.text.trim().toLowerCase().split(/\s+/).filter(Boolean), ci = -1;
          d.cats.forEach(function (c, i) { if (c.id === a.category) ci = i; });
          var out = d.items.filter(function (it) {
            if (it[3] < a.minimum || (a.official && !it[5]) || (ci >= 0 && it[4].indexOf(ci) < 0)) return false;
            if ((a.warnings === 'noHigh' && it[7] === 2) || (a.warnings === 'none' && it[7] !== 0)) return false;
            return words.every(function (w) { return text(it).indexOf(w) >= 0; });
          });
          if (a.sort === 'installs') out.sort(function (x, y) { return y[3] - x[3]; });
          else if (a.sort === 'trend') out.sort(function (x, y) { return (x[8] || 9999) - (y[8] || 9999) || y[3] - x[3]; });
          else out.sort(function (x, y) { return (y[6] == null ? -1 : y[6]) - (x[6] == null ? -1 : x[6]) || y[3] - x[3] || stars(y) - stars(x); });
          return { total: out.length, rows: out.slice(0, a.limit).map(function (it) { return pick(it); }) };
        },
        picks: function (a) { return a.ids.map(SA.reco.item).filter(Boolean).map(function (it) { return pick(it); }); },
        report: function (a) {
          var it = SA.reco.item(a.id), k = db().details[a.id] || SA.reco.more(a.id);
          if (!it) return null;
          k = k || {};
          return {
            pick: pick(it), stars: k.st == null ? null : k.st, pushedAt: k.p || null, license: k.l || null, verdict: k.v || null, files: k.f == null ? null : k.f, scripts: k.sx == null ? null : k.sx,
            score: k.sc ? { total: it[6], popularite: k.sc[0], source: k.sc[1], fraicheur: k.sc[2], securite: k.sc[3] } : null,
            audits: (k.a || []).map(function (x) { return { name: x[0], status: x[1], detail: x[4] || null }; }),
            alerts: (k.w || []).map(function (w) { return { level: w[0], text: SA.warning(w[1]) }; }),
            findings: (k.fd || []).filter(function (f) { return f[4] !== 'low'; }).slice(0, 12).map(function (f) { return { label: SA.t(String(f[0])), file: String(f[1]), line: typeof f[2] === 'number' ? f[2] : null, excerpt: String(f[3] || '') }; })
          };
        },
        extend: function (a) { return SA.reco.extend(a.rows).map(SA.reco.item).map(function (it) { return pick(it); }); },
        use: function (d) { if (!d.search || !Array.isArray(d.search.items) || !d.search.items.length) return false; SA.search = d.search; return true; }
      };
      var out = {};
      Object.keys(api).forEach(function (k) { out[k] = function (s) { return JSON.stringify(api[k](JSON.parse(s))); }; });
      return out;
    })();
    """#
}
