package app.noegleskab;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.BySelector;
import androidx.test.uiautomator.StaleObjectException;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.UiObject2;
import androidx.test.uiautomator.Until;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.regex.Pattern;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Hele vejen: fremmed app, Androids autofyld, oplåsning i Nøgleskab og udfyldte felter. */
@RunWith(AndroidJUnit4.class)
public class AutofillTest {

    private final UiDevice device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation());

    @Before
    public void setUp() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File dir = new File(app.getFilesDir(), "vaults");
        dir.mkdirs();
        // Lavet af scripts/make-android-fixture.test.ts. Koden er "testkode".
        try (InputStream in = InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("vault.bin")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            Files.write(new File(dir, "test.kdbx").toPath(), out.toByteArray());
        }
        String info = "{\"id\":\"test\",\"name\":\"Test\",\"updatedAt\":1,\"rev\":\"1\",\"needsKeyFile\":false}";
        Files.write(new File(dir, "test.json").toPath(), info.getBytes(StandardCharsets.UTF_8));
        // En nystartet emulator kan stå på låseskærmen eller vise at en systemapp er langsom
        device.executeShellCommand("settings put global hide_error_dialogs 1");
        device.wakeUp();
        device.executeShellCommand("wm dismiss-keyguard");
        device.executeShellCommand("settings put secure autofill_service app.noegleskab/app.noegleskab.VaultAutofillService");
    }

    @After
    public void tearDown() throws Exception {
        device.executeShellCommand("settings delete secure autofill_service");
    }

    @Test
    public void udfylderLoginIEnAndenApp() throws Exception {
        String started = device.executeShellCommand("am start -W -n app.noegleskab.test/app.noegleskab.LoginActivity");
        assertTrue(started, started.contains("Status: ok"));
        find(By.desc("kode")).click();
        find(By.text(Pattern.compile("(Fill in with|Udfyld med) Nøgleskab"))).click();

        // Login-appen har også tekstfelter og kan stadig være på skærmen
        BySelector master = By.pkg("app.noegleskab").clazz("android.widget.EditText");
        find(master).click();
        find(By.copy(master).focused(true));
        device.executeShellCommand("input text testkode");
        find(By.copy(master).text(Pattern.compile(".{8}")));
        device.executeShellCommand("input keyevent KEYCODE_ENTER");

        find(By.textContains("Den rigtige")).click();

        assertEquals("maja", find(By.desc("bruger")).getText());
        device.wait(Until.hasObject(By.desc("kode").text("h3mmelig")), 5000);
        assertEquals("h3mmelig", find(By.desc("kode")).getText());
    }

    private UiObject2 find(BySelector what) throws Exception {
        UiObject2 found = device.wait(Until.findObject(what), 30_000);
        if (found == null) {
            StringBuilder seen = new StringBuilder();
            for (UiObject2 o : device.findObjects(By.pkg(Pattern.compile("(?!.*inputmethod).*")))) {
                try {
                    String text = o.getText() + " / " + o.getContentDescription();
                    if (!text.equals("null / null") && !text.equals(" / null")) seen.append(o.getApplicationPackage()).append(' ').append(o.getClassName()).append(": ").append(text).append(o.isFocused() ? " (fokus)" : "").append('\n');
                } catch (StaleObjectException e) {
                    // Skærmen ændrede sig imens
                }
            }
            assertNotNull("Fandt ikke " + what + ". Skærmen viser:\n" + seen, found);
        }
        return found;
    }
}
