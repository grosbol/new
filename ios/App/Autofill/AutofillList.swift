import CryptoKit
import Foundation

/// Det udvidelsen får at vide om en post.
struct AutofillItem: Codable, Equatable {
    let id: String
    let title: String
    let username: String
    let password: String
    let hosts: [String]
}

/// Ren logik uden iOS-afhængigheder, så CI kan køre den direkte på macOS.
enum AutofillList {
    static func seal(_ items: [AutofillItem], key: SymmetricKey) throws -> Data {
        guard let box = try AES.GCM.seal(JSONEncoder().encode(items), using: key).combined else {
            throw CocoaError(.coderInvalidValue)
        }
        return box
    }

    static func open(_ data: Data, key: SymmetricKey) throws -> [AutofillItem] {
        try JSONDecoder().decode([AutofillItem].self, from: AES.GCM.open(AES.GCM.SealedBox(combined: data), using: key))
    }

    /// Samme regel som hostMatches i src/core/autofill.ts: værten selv eller et underdomæne.
    static func matches(saved: String, asked: String) -> Bool {
        let a = normal(asked), s = normal(saved)
        if a == s || a == "www." + s { return true }
        let isIp = s.allSatisfy { $0.isNumber || $0 == "." }
        return s.contains(".") && !isIp && a.hasSuffix("." + s)
    }

    /// iOS oplyser enten et domæne eller en hel adresse. Ukrypterede sider får ingen forslag.
    static func host(of identifier: String) -> String? {
        guard identifier.contains("://") else { return identifier.isEmpty ? nil : identifier }
        guard let url = URL(string: identifier), url.scheme?.lowercased() == "https" else { return nil }
        return url.host
    }

    private static func normal(_ host: String) -> String {
        let h = host.lowercased()
        return h.hasSuffix(".") ? String(h.dropLast()) : h
    }
}
