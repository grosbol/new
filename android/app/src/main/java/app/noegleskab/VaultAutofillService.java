package app.noegleskab;

import android.app.PendingIntent;
import android.app.assist.AssistStructure;
import android.content.Intent;
import android.os.Build;
import android.os.CancellationSignal;
import android.service.autofill.AutofillService;
import android.service.autofill.Dataset;
import android.service.autofill.FillCallback;
import android.service.autofill.FillContext;
import android.service.autofill.FillRequest;
import android.service.autofill.FillResponse;
import android.service.autofill.SaveCallback;
import android.service.autofill.SaveRequest;
import android.view.autofill.AutofillId;
import android.widget.RemoteViews;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Tilbyder kun at åbne Nøgleskab. Tjenesten kender ingen koder: hvælvingen låses op i
 * AutofillActivity, og først når brugeren vælger en post, får systemet noget at udfylde.
 */
public class VaultAutofillService extends AutofillService {

    private static final AtomicInteger REQUEST = new AtomicInteger();

    @Override
    public void onFillRequest(FillRequest request, CancellationSignal cancel, FillCallback callback) {
        List<FillContext> contexts = request.getFillContexts();
        AssistStructure structure = contexts.get(contexts.size() - 1).getStructure();
        String app = structure.getActivityComponent().getPackageName();
        if (getPackageName().equals(app)) {
            callback.onSuccess(null);
            return;
        }
        LoginFields fields = LoginFields.find(structure);
        if (fields.isEmpty()) {
            callback.onSuccess(null);
            return;
        }

        Intent intent = new Intent(this, AutofillActivity.class)
            .putExtra(AutofillActivity.APP, app)
            .putExtra(AutofillActivity.HOST, fields.host)
            .putExtra(AutofillActivity.SCHEME, fields.scheme)
            .putParcelableArrayListExtra(AutofillActivity.USERNAMES, fields.usernames)
            .putParcelableArrayListExtra(AutofillActivity.PASSWORDS, fields.passwords)
            .putParcelableArrayListExtra(AutofillActivity.OTPS, fields.otps);
        // Systemet lægger selv data i intentet, så det skal kunne ændres
        int flags = PendingIntent.FLAG_CANCEL_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
        PendingIntent open = PendingIntent.getActivity(this, REQUEST.incrementAndGet(), intent, flags);

        Dataset.Builder dataset = new Dataset.Builder(new RemoteViews(getPackageName(), R.layout.autofill_item));
        for (AutofillId id : fields.ids()) dataset.setValue(id, null);
        dataset.setAuthentication(open.getIntentSender());
        callback.onSuccess(new FillResponse.Builder().addDataset(dataset.build()).build());
    }

    @Override
    public void onSaveRequest(SaveRequest request, SaveCallback callback) {
        callback.onSuccess();
    }
}
