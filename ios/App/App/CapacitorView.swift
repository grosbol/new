import SwiftUI
import Capacitor
import UniformTypeIdentifiers

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        VaultViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

class VaultViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(SecureClipboardPlugin())
        bridge?.registerPluginInstance(AutofillPlugin())
    }
}

/// Kopierer kun til denne enhed (ikke Universal Clipboard) og lader iOS selv rydde efter fristen.
@objc(SecureClipboardPlugin)
class SecureClipboardPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "SecureClipboardPlugin"
    let jsName = "SecureClipboard"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "copy", returnType: CAPPluginReturnPromise)
    ]

    @objc func copy(_ call: CAPPluginCall) {
        guard let text = call.getString("text") else {
            call.reject("text mangler")
            return
        }
        let clearAfter = call.getInt("clearAfter") ?? 0
        var options: [UIPasteboard.OptionsKey: Any] = [.localOnly: true]
        if clearAfter > 0 {
            options[.expirationDate] = Date().addingTimeInterval(TimeInterval(clearAfter))
        }
        DispatchQueue.main.async {
            UIPasteboard.general.setItems([[UTType.utf8PlainText.identifier: text]], options: options)
            call.resolve()
        }
    }
}
