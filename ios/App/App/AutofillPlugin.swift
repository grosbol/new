import AuthenticationServices
import Capacitor
import LocalAuthentication

/// Deler hvælvingens koder med autofyld-udvidelsen, når brugeren har slået det til.
@objc(AutofillPlugin)
class AutofillPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "AutofillPlugin"
    let jsName = "Autofill"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "publish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
    ]

    @objc func status(_ call: CAPPluginCall) {
        let biometrics = LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
        ASCredentialIdentityStore.shared.getState { state in
            call.resolve(["supported": biometrics, "enabled": state.isEnabled])
        }
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if #available(iOS 17.0, *) {
                ASSettingsHelper.openCredentialProviderAppSettings { _ in call.resolve() }
            } else if let url = URL(string: UIApplication.openSettingsURLString) {
                UIApplication.shared.open(url) { _ in call.resolve() }
            }
        }
    }

    @objc func publish(_ call: CAPPluginCall) {
        do {
            let raw = try JSONSerialization.data(withJSONObject: call.getArray("items") ?? [])
            let items = try JSONDecoder().decode([AutofillItem].self, from: raw)
            try AutofillStore.write(items)
            // iOS får kun websteder og brugernavne, så de kan vises over tastaturet
            let identities = items.flatMap { item in
                item.hosts.map {
                    ASPasswordCredentialIdentity(
                        serviceIdentifier: ASCredentialServiceIdentifier(identifier: $0, type: .domain),
                        user: item.username,
                        recordIdentifier: item.id
                    )
                }
            }
            let store = ASCredentialIdentityStore.shared
            store.getState { state in
                guard state.isEnabled else { return call.resolve() }
                store.replaceCredentialIdentities(with: identities) { ok, error in
                    if ok { call.resolve() } else { call.reject("iOS afviste listen", nil, error) }
                }
            }
        } catch {
            call.reject("listen til autofyld kunne ikke gemmes: \(error)")
        }
    }

    @objc func clear(_ call: CAPPluginCall) {
        let store = ASCredentialIdentityStore.shared
        let result = Result { try AutofillStore.clear() }
        store.getState { state in
            let done = {
                switch result {
                case .success: call.resolve()
                case .failure(let error): call.reject("listen til autofyld kunne ikke slettes: \(error)")
                }
            }
            guard state.isEnabled else { return done() }
            store.removeAllCredentialIdentities { _, _ in done() }
        }
    }
}
