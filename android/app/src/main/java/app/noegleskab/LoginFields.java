package app.noegleskab;

import android.app.assist.AssistStructure;
import android.app.assist.AssistStructure.ViewNode;
import android.os.Build;
import android.text.InputType;
import android.util.Pair;
import android.view.View;
import android.view.ViewStructure.HtmlInfo;
import android.view.autofill.AutofillId;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/** Finder brugernavn, adgangskode og engangskode på det skærmbillede systemet beskriver. */
final class LoginFields {

    enum Kind {
        USERNAME,
        PASSWORD,
        OTP,
        TEXT
    }

    private static final class Found {

        final AutofillId id;
        final Kind kind;
        final String host;
        final String scheme;
        final boolean focused;

        Found(AutofillId id, Kind kind, String host, String scheme, boolean focused) {
            this.id = id;
            this.kind = kind;
            this.host = host;
            this.scheme = scheme;
            this.focused = focused;
        }
    }

    final ArrayList<AutofillId> usernames = new ArrayList<>();
    final ArrayList<AutofillId> passwords = new ArrayList<>();
    final ArrayList<AutofillId> otps = new ArrayList<>();
    String host;
    String scheme;

    static LoginFields find(AssistStructure structure) {
        List<Found> all = new ArrayList<>();
        for (int i = 0; i < structure.getWindowNodeCount(); i++) {
            walk(structure.getWindowNodeAt(i).getRootViewNode(), null, null, all);
        }
        LoginFields out = new LoginFields();
        Found anchor = null;
        for (Found f : all) if (f.focused) anchor = f;
        for (Found f : all) if (anchor == null && f.kind == Kind.PASSWORD) anchor = f;
        if (anchor == null) return out;
        out.host = anchor.host;
        out.scheme = anchor.scheme;

        // En side kan have rammer fra andre domæner. Udfyld kun i den ramme brugeren står i.
        AutofillId textBefore = null;
        for (Found f : all) {
            if (!Objects.equals(f.host, anchor.host)) continue;
            if (f.kind == Kind.USERNAME) out.usernames.add(f.id);
            else if (f.kind == Kind.OTP) out.otps.add(f.id);
            else if (f.kind == Kind.PASSWORD) {
                // Uden tydelig mærkning er brugernavnet næsten altid feltet lige før koden
                if (out.usernames.isEmpty() && out.passwords.isEmpty() && textBefore != null) out.usernames.add(textBefore);
                out.passwords.add(f.id);
            } else textBefore = f.id;
        }
        return out;
    }

    boolean isEmpty() {
        return usernames.isEmpty() && passwords.isEmpty() && otps.isEmpty();
    }

    AutofillId[] ids() {
        List<AutofillId> all = new ArrayList<>(usernames);
        all.addAll(passwords);
        all.addAll(otps);
        return all.toArray(new AutofillId[0]);
    }

    private static void walk(ViewNode node, String host, String scheme, List<Found> out) {
        if (node.getVisibility() != View.VISIBLE) return;
        if (node.getWebDomain() != null && !node.getWebDomain().isEmpty()) {
            host = node.getWebDomain();
            scheme = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? node.getWebScheme() : null;
        }
        if (node.getAutofillId() != null && node.getAutofillType() == View.AUTOFILL_TYPE_TEXT && node.isEnabled()) {
            Kind kind = classify(node);
            if (kind != null) out.add(new Found(node.getAutofillId(), kind, host, scheme, node.isFocused()));
        }
        for (int i = 0; i < node.getChildCount(); i++) walk(node.getChildAt(i), host, scheme, out);
    }

    private static Kind classify(ViewNode node) {
        StringBuilder hints = new StringBuilder();
        if (node.getAutofillHints() != null) for (String h : node.getAutofillHints()) hints.append(h).append(' ');
        String type = "";
        StringBuilder names = new StringBuilder();
        if (node.getIdEntry() != null) names.append(node.getIdEntry()).append(' ');
        HtmlInfo html = node.getHtmlInfo();
        boolean input = html != null && "input".equalsIgnoreCase(html.getTag());
        if (input && html.getAttributes() != null) {
            for (Pair<String, String> a : html.getAttributes()) {
                if (a.first == null || a.second == null) continue;
                switch (a.first.toLowerCase(Locale.ROOT)) {
                    case "type" -> type = a.second.toLowerCase(Locale.ROOT);
                    case "autocomplete", "ua-autofill-hints" -> hints.append(a.second).append(' ');
                    case "name", "id" -> names.append(a.second).append(' ');
                    default -> {}
                }
            }
        }
        if (html != null && !input) return null;

        String hint = hints.toString().toLowerCase(Locale.ROOT).replace("-", "");
        String name = names.toString().toLowerCase(Locale.ROOT);
        // Et felt til en ny kode skal ikke have den gamle
        if (hint.contains("newpassword")) return null;
        if (hint.contains("onetimecode") || hint.contains("otp")) return Kind.OTP;
        if (hint.contains("password")) return Kind.PASSWORD;
        if (hint.contains("username") || hint.contains("email")) return Kind.USERNAME;
        if (hint.contains("creditcard") || hint.startsWith("cc")) return null;

        if (type.equals("password") || (!input && isPassword(node.getInputType()))) return Kind.PASSWORD;
        if (input && !(type.isEmpty() || type.equals("text") || type.equals("email") || type.equals("tel") || type.equals("number"))) return null;
        if (type.equals("email") || name.contains("user") || name.contains("email") || name.contains("login")) return Kind.USERNAME;
        if (name.contains("otp") || name.contains("totp")) return Kind.OTP;
        return Kind.TEXT;
    }

    private static boolean isPassword(int inputType) {
        int cls = inputType & InputType.TYPE_MASK_CLASS;
        int variation = inputType & InputType.TYPE_MASK_VARIATION;
        if (cls == InputType.TYPE_CLASS_NUMBER) return variation == InputType.TYPE_NUMBER_VARIATION_PASSWORD;
        return (
            cls == InputType.TYPE_CLASS_TEXT &&
            (variation == InputType.TYPE_TEXT_VARIATION_PASSWORD ||
                variation == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD ||
                variation == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD)
        );
    }
}
