// swiftc Autofill/AutofillList.swift Tests/main.swift -o /tmp/t && /tmp/t
import CryptoKit
import Foundation

func check(_ ok: Bool, _ what: String) {
    if !ok {
        print("FEJL: \(what)")
        exit(1)
    }
}

let hosts: [(String, String, Bool)] = [
    ("eksempel.dk", "eksempel.dk", true),
    ("eksempel.dk", "login.eksempel.dk", true),
    ("eksempel.dk", "WWW.Eksempel.dk.", true),
    ("login.eksempel.dk", "eksempel.dk", false),
    ("eksempel.dk", "ondeksempel.dk", false),
    ("eksempel.dk", "eksempel.dk.ond.com", false),
    ("dk", "eksempel.dk", false),
    ("1.2", "9.1.2", false),
]
for (saved, asked, want) in hosts { check(AutofillList.matches(saved: saved, asked: asked) == want, "\(saved) / \(asked)") }

check(AutofillList.host(of: "https://a.dk/login") == "a.dk", "https")
check(AutofillList.host(of: "http://a.dk/login") == nil, "http")
check(AutofillList.host(of: "a.dk") == "a.dk", "domæne")

let items = [AutofillItem(id: "1", title: "Æble", username: "maja", password: "h3mmelig", hosts: ["a.dk"])]
let key = SymmetricKey(size: .bits256)
let sealed = try AutofillList.seal(items, key: key)
check(try AutofillList.open(sealed, key: key) == items, "rundtur")
check((try? AutofillList.open(sealed, key: SymmetricKey(size: .bits256))) == nil, "forkert nøgle")
var broken = sealed
broken[broken.count - 1] ^= 1
check((try? AutofillList.open(broken, key: key)) == nil, "ændret fil")
print("Autofyld: alt bestod")
