package app.noegleskab;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Kopierer uden forhåndsvisning på skærmen og rydder igen efter et stykke tid. */
@CapacitorPlugin(name = "SecureClipboard")
public class SecureClipboardPlugin extends Plugin {

    private final Handler handler = new Handler(Looper.getMainLooper());

    @PluginMethod
    public void copy(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("text mangler");
            return;
        }
        int clearAfter = call.getInt("clearAfter", 0);
        ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);

        ClipData clip = ClipData.newPlainText("", text);
        PersistableBundle extras = new PersistableBundle();
        // ClipDescription.EXTRA_IS_SENSITIVE fra Android 13. Ældre udgaver ignorerer nøglen.
        extras.putBoolean("android.content.extra.IS_SENSITIVE", true);
        clip.getDescription().setExtras(extras);
        clipboard.setPrimaryClip(clip);

        handler.removeCallbacksAndMessages(null);
        if (clearAfter > 0) handler.postDelayed(() -> clear(clipboard), clearAfter * 1000L);
        call.resolve();
    }

    private static void clear(ClipboardManager clipboard) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) clipboard.clearPrimaryClip();
        else clipboard.setPrimaryClip(ClipData.newPlainText("", ""));
    }
}
