import AuthenticationServices
import UIKit

/// Vises af iOS når brugeren vælger Nøgleskab i et login.
class CredentialProviderViewController: ASCredentialProviderViewController, UITableViewDataSource, UITableViewDelegate, UISearchBarDelegate {
    private let danish = Locale.preferredLanguages.first?.hasPrefix("da") ?? true
    private let table = UITableView(frame: .zero, style: .insetGrouped)
    private let search = UISearchBar()
    private let message = UILabel()

    private var items: [AutofillItem] = []
    private var shown: [AutofillItem] = []
    private var hosts: [String] = []
    private var wanted: String?
    private var started = false

    private func text(_ da: String, _ en: String) -> String { danish ? da : en }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemGroupedBackground
        let bar = UINavigationBar()
        let title = UINavigationItem(title: "Nøgleskab")
        title.leftBarButtonItem = UIBarButtonItem(systemItem: .cancel, primaryAction: UIAction { [weak self] _ in self?.fail(.userCanceled) })
        bar.items = [title]
        search.placeholder = text("Søg", "Search")
        search.delegate = self
        search.autocapitalizationType = .none
        search.isHidden = true
        message.numberOfLines = 0
        message.textAlignment = .center
        message.adjustsFontForContentSizeCategory = true
        message.font = .preferredFont(forTextStyle: .body)
        table.dataSource = self
        table.delegate = self
        table.keyboardDismissMode = .onDrag
        let stack = UIStackView(arrangedSubviews: [bar, search, message, table])
        stack.axis = .vertical
        stack.spacing = 8
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            stack.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
            stack.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
    }

    override func prepareCredentialList(for serviceIdentifiers: [ASCredentialServiceIdentifier]) {
        hosts = serviceIdentifiers.compactMap { AutofillList.host(of: $0.identifier) }
    }

    /// Koderne kræver altid Face ID, så iOS må vise vinduet først.
    override func provideCredentialWithoutUserInteraction(for credentialIdentity: ASPasswordCredentialIdentity) {
        fail(.userInteractionRequired)
    }

    override func prepareInterfaceToProvideCredential(for credentialIdentity: ASPasswordCredentialIdentity) {
        wanted = credentialIdentity.recordIdentifier
    }

    // Face ID kan først vises når vinduet er fremme
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !started else { return }
        started = true
        let reason = text("Udfyld dit login", "Fill in your login")
        DispatchQueue.global(qos: .userInitiated).async {
            let result = Result { try AutofillStore.read(reason: reason) }
            DispatchQueue.main.async { self.loaded(result) }
        }
    }

    private func loaded(_ result: Result<[AutofillItem], Error>) {
        switch result {
        case .success(let all):
            if let wanted, let hit = all.first(where: { $0.id == wanted }) {
                complete(hit)
                return
            }
            items = all.sorted { $0.title.localizedCaseInsensitiveCompare($1.title) == .orderedAscending }
            search.isHidden = false
            filter("")
        case .failure(AutofillStore.Failure.keychain(errSecUserCanceled)):
            fail(.userCanceled)
        case .failure:
            message.text = text(
                "Åbn Nøgleskab, lås op og slå autofyld til under Indstillinger.",
                "Open Nøgleskab, unlock it and turn on autofill in Settings."
            )
        }
    }

    private func filter(_ query: String) {
        if query.isEmpty {
            shown = items.filter { item in item.hosts.contains { saved in hosts.contains { AutofillList.matches(saved: saved, asked: $0) } } }
            message.text = shown.isEmpty
                ? text("Ingen poster hører til her. Søg, hvis du er sikker på stedet.", "No entries match. Search if you are sure about the place.")
                : nil
        } else {
            shown = items.filter { item in ([item.title, item.username] + item.hosts).contains { $0.localizedStandardContains(query) } }
            message.text = shown.isEmpty ? text("Ingen poster matcher.", "No matches.") : nil
        }
        message.isHidden = message.text == nil
        table.reloadData()
    }

    private func complete(_ item: AutofillItem) {
        extensionContext.completeRequest(withSelectedCredential: ASPasswordCredential(user: item.username, password: item.password))
    }

    private func fail(_ code: ASExtensionError.Code) {
        extensionContext.cancelRequest(withError: ASExtensionError(code))
    }

    func searchBar(_ searchBar: UISearchBar, textDidChange query: String) { filter(query) }

    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { shown.count }

    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: "item") ?? UITableViewCell(style: .subtitle, reuseIdentifier: "item")
        var content = UIListContentConfiguration.subtitleCell()
        let item = shown[indexPath.row]
        content.text = item.title.isEmpty ? text("Uden navn", "Untitled") : item.title
        content.secondaryText = item.username
        cell.contentConfiguration = content
        return cell
    }

    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) { complete(shown[indexPath.row]) }
}
