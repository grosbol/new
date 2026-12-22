package app.noegleskab;

import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(SecureClipboardPlugin.class);
        registerPlugin(AutofillPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Gælder fra første billede, også før web-delen er indlæst
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        // Andre adgangskodeapps skal ikke tilbyde at gemme hovedadgangskoden
        getBridge().getWebView().setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
    }
}
