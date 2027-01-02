package app.quadrant.android;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import org.json.JSONObject;

public class QuadrantReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (action == null) return;

        if (QuadrantReminderStore.ACTION_FIRE_REMINDER.equals(action)) {
            handleFireReminder(context, intent, false);
            return;
        }
        if (QuadrantReminderStore.ACTION_FIRE_TEST_REMINDER.equals(action)) {
            handleFireReminder(context, intent, true);
            return;
        }
        if (QuadrantReminderStore.ACTION_ENSURE_RESIDENT.equals(action)) {
            QuadrantReminderStore.syncResidentService(context);
            return;
        }

        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
            || Intent.ACTION_LOCKED_BOOT_COMPLETED.equals(action)
            || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
            || Intent.ACTION_TIME_CHANGED.equals(action)
            || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
            || AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED.equals(action)) {
            QuadrantReminderStore.rescheduleAll(context);
            QuadrantReminderStore.syncResidentService(context);
        }
    }

    private void handleFireReminder(Context context, Intent intent, boolean isTest) {
        if (!QuadrantReminderStore.hasNotificationPermission(context)) return;
        QuadrantReminderStore.ensureChannels(context);

        int id = intent.getIntExtra(
            QuadrantReminderStore.EXTRA_REMINDER_ID,
            isTest ? QuadrantReminderStore.TEST_NOTIFICATION_ID : (int) (System.currentTimeMillis() & 0x7FFFFFFF)
        );
        String title = intent.getStringExtra(QuadrantReminderStore.EXTRA_REMINDER_TITLE);
        String body = intent.getStringExtra(QuadrantReminderStore.EXTRA_REMINDER_BODY);
        String channelId = intent.getStringExtra(QuadrantReminderStore.EXTRA_REMINDER_CHANNEL);
        String extraJson = intent.getStringExtra(QuadrantReminderStore.EXTRA_REMINDER_EXTRA_JSON);

        if (!isTest) {
            JSONObject stored = QuadrantReminderStore.findReminderById(context, id);
            if (stored == null) return;
            title = stored.optString("title", title != null ? title : "象限提醒");
            body = stored.optString("body", body != null ? body : "");
            channelId = stored.optString("channelId", channelId != null ? channelId : "quadrant-schedule");
            JSONObject extraObj = stored.optJSONObject("extra");
            if (extraObj != null) extraJson = extraObj.toString();
        } else {
            boolean exact = intent.getBooleanExtra(QuadrantReminderStore.EXTRA_REMINDER_EXACT, false);
            if (title == null || title.isEmpty()) title = "象限提醒测试";
            if (body == null || body.isEmpty()) body = "后台提醒已触发";
            body = body + (exact ? "（精确闹钟）" : "（普通闹钟）");
            if (channelId == null || channelId.isEmpty()) channelId = "quadrant-schedule";
        }

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (extraJson != null && !extraJson.isEmpty()) {
            openIntent.putExtra(QuadrantReminderStore.EXTRA_REMINDER_EXTRA_JSON, extraJson);
        }
        PendingIntent contentIntent = PendingIntent.getActivity(
            context,
            id,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.drawable.ic_stat_quadrant)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setGroup("quadrant_reminders_group")
            .setAutoCancel(true)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setContentIntent(contentIntent);

        try {
            NotificationManagerCompat.from(context).notify(id, builder.build());
        } catch (SecurityException ignored) {
        }

        // Refresh resident notification so current/next item stays up to date right when an event fires.
        if (QuadrantReminderStore.isResidentEnabled(context)) {
            QuadrantReminderStore.syncResidentService(context);
        }
    }
}
