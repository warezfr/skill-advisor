import Foundation
import Testing
@testable import SkillAdvisorKit

@Suite("Nouvelle version de Skill Advisor")
struct ReleaseTests {
    private let pages = "https://github.com/warezfr/skill-advisor/releases"
    private func release(available: Bool = true, later: Bool = false, url: String, download: String?) throws -> Release {
        let file = download.map { "\"\($0)\"" } ?? "null"
        return try JSONDecoder().decode(Release.self, from: Data(#"{"current":"1.3.0","latest":"1.4.0","available":\#(available),"later":\#(later),"url":"\#(url)","download":\#(file),"kind":"mac","steps":[],"checkedAt":null,"ok":true}"#.utf8))
    }

    @Test("Proposée une fois ; « Plus tard » la laisse dans Réglages ; rien quand elle n’est pas plus récente")
    func offer() throws {
        let page = pages + "/tag/v1.4.0", file = pages + "/download/v1.4.0/a.dmg"
        var r = try release(url: page, download: file)
        #expect(r.offer == "1.4.0" && r.isPushed && r.page.absoluteString == page && r.file.absoluteString == file)
        r = try release(later: true, url: page, download: file)
        #expect(r.offer == "1.4.0" && !r.isPushed)
        r = try release(available: false, url: page, download: nil)
        #expect(r.offer == nil && !r.isPushed && r.file == r.page)
    }

    @Test("Réponse à une recherche : vraie dans chaque cas")
    func answers() throws {
        var r = try release(url: pages, download: nil)
        #expect(r.answer == nil)
        r.available = false
        #expect(r.answer == "Vous avez la dernière version.")
        r.noFile = true
        #expect(r.answer?.contains("pas encore son fichier") == true)
        r.ok = false
        #expect(r.answer?.contains("GitHub ne répond pas") == true)
        r.off = true
        #expect(r.answer?.contains("coupée") == true)
    }

    @Test("Une adresse d’ailleurs n’est jamais ouverte")
    func foreign() throws {
        for bad in ["https://exemple.test/x.dmg", "file:///Applications", pages + ".exemple.test/x", "https://github.com/autre/depot/releases/x"] {
            let r = try release(url: bad, download: bad)
            #expect(r.page.absoluteString == pages && r.file.absoluteString == pages)
        }
    }
}
