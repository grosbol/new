package app.noegleskab;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.provider.Settings;
import android.view.autofill.AutofillManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.Set;

@CapacitorPlugin(name = "Autofill")
public class AutofillPlugin extends Plugin {

    /** Enhver app kan påstå at vise et bestemt domæne. Kun disse browsere tages på ordet. */
    private static final Set<String> BROWSERS = Set.of(
        "com.android.chrome",
        "com.chrome.beta",
        "org.mozilla.firefox",
        "org.mozilla.firefox_beta",
        "org.mozilla.focus",
        "com.microsoft.emmx",
        "com.brave.browser",
        "com.opera.browser",
        "com.vivaldi.browser",
        "com.duckduckgo.mobile.android",
        "com.sec.android.app.sbrowser"
    );

    @PluginMethod
    public void request(PluginCall call) {
        JSObject result = new JSObject();
        if (getActivity() instanceof AutofillActivity) {
            Intent intent = getActivity().getIntent();
            String app = intent.getStringExtra(AutofillActivity.APP);
            ArrayList<?> otps = intent.getParcelableArrayListExtra(AutofillActivity.OTPS);
            JSObject request = new JSObject();
            request.put("app", app);
            request.put("label", label(app));
            request.put("host", intent.getStringExtra(AutofillActivity.HOST));
            request.put("scheme", intent.getStringExtra(AutofillActivity.SCHEME));
            request.put("trusted", BROWSERS.contains(app));
            request.put("wantsOtp", otps != null && !otps.isEmpty());
            result.put("request", request);
        }
        call.resolve(result);
    }

    private String label(String app) {
        PackageManager pm = getContext().getPackageManager();
        try {
            return pm.getApplicationLabel(pm.getApplicationInfo(app, 0)).toString();
        } catch (PackageManager.NameNotFoundException e) {
            return app; // Appen er ikke synlig for os. Pakkenavnet er til at stole på.
        }
    }

    @PluginMethod
    public void fill(PluginCall call) {
        if (!(getActivity() instanceof AutofillActivity activity)) {
            call.reject("ikke åbnet til autofyld");
            return;
        }
        call.resolve();
        activity.runOnUiThread(() -> activity.fill(call.getString("username"), call.getString("password"), call.getString("otp")));
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        call.resolve();
        if (getActivity() instanceof AutofillActivity activity) activity.runOnUiThread(activity::cancel);
    }

    @PluginMethod
    public void status(PluginCall call) {
        AutofillManager manager = getContext().getSystemService(AutofillManager.class);
        JSObject result = new JSObject();
        result.put("supported", manager != null && manager.isAutofillSupported());
        result.put("enabled", manager != null && manager.hasEnabledAutofillServices());
        call.resolve(result);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_REQUEST_SET_AUTOFILL_SERVICE, Uri.parse("package:" + getContext().getPackageName())));
            call.resolve();
        } catch (android.content.ActivityNotFoundException e) {
            call.reject("ingen indstilling til autofyld");
        }
    }
}
