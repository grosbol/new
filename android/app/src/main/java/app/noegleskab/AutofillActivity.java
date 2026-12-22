package app.noegleskab;

import android.app.Activity;
import android.content.Intent;
import android.service.autofill.Dataset;
import android.view.autofill.AutofillId;
import android.view.autofill.AutofillManager;
import android.view.autofill.AutofillValue;
import android.widget.RemoteViews;
import java.util.List;

/** Samme app, men åbnet for at udfylde ét login. Brugerfladen spørger AutofillPlugin om hvad. */
public class AutofillActivity extends MainActivity {

    static final String APP = "app";
    static final String HOST = "host";
    static final String SCHEME = "scheme";
    static final String USERNAMES = "usernames";
    static final String PASSWORDS = "passwords";
    static final String OTPS = "otps";

    void fill(String username, String password, String otp) {
        Dataset.Builder dataset = new Dataset.Builder(new RemoteViews(getPackageName(), R.layout.autofill_item));
        boolean any = set(dataset, USERNAMES, username) | set(dataset, PASSWORDS, password) | set(dataset, OTPS, otp);
        if (any) setResult(Activity.RESULT_OK, new Intent().putExtra(AutofillManager.EXTRA_AUTHENTICATION_RESULT, dataset.build()));
        else setResult(Activity.RESULT_CANCELED);
        finish();
    }

    void cancel() {
        setResult(Activity.RESULT_CANCELED);
        finish();
    }

    @SuppressWarnings("deprecation")
    private boolean set(Dataset.Builder dataset, String key, String value) {
        List<AutofillId> ids = getIntent().getParcelableArrayListExtra(key);
        if (ids == null || ids.isEmpty() || value == null || value.isEmpty()) return false;
        for (AutofillId id : ids) dataset.setValue(id, AutofillValue.forText(value));
        return true;
    }
}
