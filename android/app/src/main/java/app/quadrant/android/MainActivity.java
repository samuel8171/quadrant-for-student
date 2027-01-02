package app.quadrant.android;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(QuadrantDevicePlugin.class);
        super.onCreate(savedInstanceState);
        handleReminderIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleReminderIntent(intent);
    }

    private void handleReminderIntent(Intent intent) {
        if (intent == null) return;
        String extraJson = intent.getStringExtra(QuadrantReminderStore.EXTRA_REMINDER_EXTRA_JSON);
        if (extraJson != null && !extraJson.isEmpty()) {
            QuadrantReminderStore.setPendingReminderExtra(this, extraJson);
            QuadrantDevicePlugin.notifyReminderTapped(extraJson);
            intent.removeExtra(QuadrantReminderStore.EXTRA_REMINDER_EXTRA_JSON);
        }
    }
}
