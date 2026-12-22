package app.noegleskab;

import android.app.Activity;
import android.os.Bundle;
import android.text.InputType;
import android.widget.EditText;
import android.widget.LinearLayout;

/** En fremmed app med et login. Kører i testens egen pakke, så Nøgleskab ser den som en anden app. */
public class LoginActivity extends Activity {

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setPadding(40, 300, 40, 40);
        layout.addView(field("bruger", InputType.TYPE_CLASS_TEXT));
        // Synlig, så testen kan læse resultatet
        layout.addView(field("kode", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD));
        setContentView(layout);
    }

    private EditText field(String name, int type) {
        EditText e = new EditText(this);
        e.setId(android.view.View.generateViewId());
        e.setContentDescription(name);
        e.setInputType(type);
        return e;
    }
}
