import AuthenticationServices
import CryptoKit
import LocalAuthentication

/// Listen ligger krypteret i den fælles mappe. Nøglen ligger i Keychain og udleveres kun efter
/// Face ID eller Touch ID. Ændres de registrerede ansigter eller fingre, forsvinder nøglen.
enum AutofillStore {
    static let group = "group.app.noegleskab"

    enum Failure: Error {
        case notConfigured
        case keychain(OSStatus)
    }

    private static func file() throws -> URL {
        guard let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else {
            throw Failure.notConfigured
        }
        return dir.appendingPathComponent("autofill.bin")
    }

    private static var query: [CFString: Any] {
        [
            kSecClass: kSecClassGenericPassword,
            kSecAttrService: "autofill",
            kSecAttrAccount: "key",
            kSecAttrAccessGroup: group,
        ]
    }

    /// Ny nøgle hver gang, så det kræver ikke biometri at opdatere listen.
    static func write(_ items: [AutofillItem]) throws {
        var url = try file()
        let key = SymmetricKey(size: .bits256)
        guard let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .biometryCurrentSet, nil) else {
            throw Failure.keychain(errSecParam)
        }
        try deleteKey()
        var add = query
        add[kSecAttrAccessControl] = access
        add[kSecValueData] = key.withUnsafeBytes { Data($0) }
        let status = SecItemAdd(add as CFDictionary, nil)
        guard status == errSecSuccess else { throw Failure.keychain(status) }
        try AutofillList.seal(items, key: key).write(to: url, options: [.atomic, .completeFileProtection])
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try url.setResourceValues(values)
    }

    /// Blokerer mens iOS viser Face ID, så den må ikke kaldes på hovedtråden.
    static func read(reason: String) throws -> [AutofillItem] {
        let data = try Data(contentsOf: file())
        let context = LAContext()
        context.localizedReason = reason
        var get = query
        get[kSecReturnData] = true
        get[kSecUseAuthenticationContext] = context
        var out: CFTypeRef?
        let status = SecItemCopyMatching(get as CFDictionary, &out)
        guard status == errSecSuccess, let raw = out as? Data else { throw Failure.keychain(status) }
        return try AutofillList.open(data, key: SymmetricKey(data: raw))
    }

    static func clear() throws {
        try deleteKey()
        let url = try file()
        if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.removeItem(at: url) }
    }

    private static func deleteKey() throws {
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw Failure.keychain(status) }
    }
}
