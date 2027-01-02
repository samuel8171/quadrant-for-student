package app.quadrant.android;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

public final class QuadrantReminderStore {
    public static final String PREFS_NAME = "quadrant_native_reminders_v1";
    public static final String KEY_ENABLED = "enabled";
    public static final String KEY_RESIDENT = "resident";
    public static final String KEY_REMINDERS_JSON = "reminders_json";
    public static final String KEY_SNAPSHOT_JSON = "snapshot_json";
    public static final String KEY_SCHEDULED_IDS = "scheduled_ids";
    public static final String KEY_PENDING_EXTRA = "pending_reminder_extra";

    public static final String CHANNEL_RESIDENT = "quadrant-resident-v3";
    public static final String CHANNEL_POMODORO = "quadrant-pomodoro-done";
    public static final int RESIDENT_NOTIFICATION_ID = 910001;
    public static final int TEST_NOTIFICATION_ID = 910099;
    public static final int POMODORO_DONE_NOTIFICATION_ID = 910098;

    public static final String ACTION_FIRE_REMINDER = "app.quadrant.android.ACTION_FIRE_REMINDER";
    public static final String ACTION_FIRE_TEST_REMINDER = "app.quadrant.android.ACTION_FIRE_TEST_REMINDER";
    public static final String ACTION_ENSURE_RESIDENT = "app.quadrant.android.ACTION_ENSURE_RESIDENT";

    public static final String EXTRA_REMINDER_ID = "quadrant_reminder_id";
    public static final String EXTRA_REMINDER_TITLE = "quadrant_reminder_title";
    public static final String EXTRA_REMINDER_BODY = "quadrant_reminder_body";
    public static final String EXTRA_REMINDER_CHANNEL = "quadrant_reminder_channel";
    public static final String EXTRA_REMINDER_EXTRA_JSON = "quadrant_reminder_extra";
    public static final String EXTRA_REMINDER_EXACT = "quadrant_reminder_exact";

    private static final String[][] REMINDER_CHANNELS = new String[][] {
        { "quadrant-schedule", "日程提醒" },
        { "quadrant-courses", "课前提醒" },
        { "quadrant-commitment-day", "日事项截止" },
        { "quadrant-commitment-week", "周事项截止" },
        { "quadrant-settlement", "日结提醒" },
        { "quadrant-review", "周日复盘" }
    };

    private QuadrantReminderStore() {}

    public static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static boolean hasNotificationPermission(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                return false;
            }
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    public static boolean canScheduleExactAlarms(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    public static boolean isEnabled(Context context) {
        return prefs(context).getBoolean(KEY_ENABLED, false);
    }

    public static boolean isResidentEnabled(Context context) {
        SharedPreferences sp = prefs(context);
        return sp.getBoolean(KEY_ENABLED, false) && sp.getBoolean(KEY_RESIDENT, false);
    }

    public static String getSnapshotJson(Context context) {
        return prefs(context).getString(KEY_SNAPSHOT_JSON, "{}");
    }

    public static void setPendingReminderExtra(Context context, String extraJson) {
        SharedPreferences.Editor ed = prefs(context).edit();
        if (extraJson == null || extraJson.isEmpty()) ed.remove(KEY_PENDING_EXTRA);
        else ed.putString(KEY_PENDING_EXTRA, extraJson);
        ed.apply();
    }

    public static String consumePendingReminderExtra(Context context) {
        SharedPreferences sp = prefs(context);
        String value = sp.getString(KEY_PENDING_EXTRA, null);
        if (value != null) {
            sp.edit().remove(KEY_PENDING_EXTRA).apply();
        }
        return value;
    }

    public static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel resident = new NotificationChannel(
            CHANNEL_RESIDENT,
            "通知栏常驻（今日进度与待排）",
            NotificationManager.IMPORTANCE_DEFAULT
        );
        resident.setDescription("常驻展示当日时间流逝圆环、日程进度条与待排事项提醒");
        resident.setShowBadge(false);
        resident.setSound(null, null);
        resident.enableVibration(false);
        nm.createNotificationChannel(resident);

        for (String[] spec : REMINDER_CHANNELS) {
            NotificationChannel ch = new NotificationChannel(
                spec[0],
                spec[1],
                NotificationManager.IMPORTANCE_HIGH
            );
            ch.enableVibration(true);
            ch.setShowBadge(true);
            nm.createNotificationChannel(ch);
        }

        NotificationChannel pomo = new NotificationChannel(
            CHANNEL_POMODORO,
            "番茄钟计时提醒",
            NotificationManager.IMPORTANCE_HIGH
        );
        pomo.enableVibration(true);
        nm.createNotificationChannel(pomo);
    }

    public static final class SyncResult {
        public final int scheduledCount;
        public final boolean exact;
        public final boolean residentRunning;

        public SyncResult(int scheduledCount, boolean exact, boolean residentRunning) {
            this.scheduledCount = scheduledCount;
            this.exact = exact;
            this.residentRunning = residentRunning;
        }
    }

    public static SyncResult saveAndSync(
        Context context,
        boolean enabled,
        boolean resident,
        String remindersJson,
        String snapshotJson
    ) {
        Context app = context.getApplicationContext();
        ensureChannels(app);
        prefs(app).edit()
            .putBoolean(KEY_ENABLED, enabled)
            .putBoolean(KEY_RESIDENT, resident)
            .putString(KEY_REMINDERS_JSON, remindersJson != null ? remindersJson : "[]")
            .putString(KEY_SNAPSHOT_JSON, snapshotJson != null ? snapshotJson : "{}")
            .apply();

        int count = rescheduleAll(app);
        boolean residentRunning = syncResidentService(app);
        return new SyncResult(count, canScheduleExactAlarms(app), residentRunning);
    }

    public static void cancelAllAlarms(Context context) {
        Context app = context.getApplicationContext();
        AlarmManager am = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        SharedPreferences sp = prefs(app);
        Set<String> prevIds = sp.getStringSet(KEY_SCHEDULED_IDS, null);
        if (am != null && prevIds != null) {
            for (String rawId : prevIds) {
                try {
                    int id = Integer.parseInt(rawId);
                    PendingIntent pi = buildReminderPendingIntent(app, id, null, null, null, null, false);
                    am.cancel(pi);
                    pi.cancel();
                } catch (Exception ignored) {
                }
            }
        }
        sp.edit().putStringSet(KEY_SCHEDULED_IDS, new HashSet<>()).apply();
    }

    public static int rescheduleAll(Context context) {
        Context app = context.getApplicationContext();
        ensureChannels(app);
        cancelAllAlarms(app);

        SharedPreferences sp = prefs(app);
        if (!sp.getBoolean(KEY_ENABLED, false) || !hasNotificationPermission(app)) {
            return 0;
        }

        AlarmManager am = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return 0;

        String raw = sp.getString(KEY_REMINDERS_JSON, "[]");
        long now = System.currentTimeMillis();
        boolean exact = canScheduleExactAlarms(app);
        Set<String> scheduledIds = new HashSet<>();
        int count = 0;

        try {
            JSONArray array = new JSONArray(raw);
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.optJSONObject(i);
                if (item == null) continue;
                int id = item.optInt("id", 0);
                long atMs = item.optLong("atMs", 0L);
                if (id == 0 || atMs <= now) continue;
                String title = item.optString("title", "象限提醒");
                String body = item.optString("body", "");
                String channelId = item.optString("channelId", "quadrant-schedule");
                JSONObject extraObj = item.optJSONObject("extra");
                String extraJson = extraObj != null ? extraObj.toString() : null;

                PendingIntent pi = buildReminderPendingIntent(app, id, title, body, channelId, extraJson, exact);
                scheduleAlarmCompat(am, atMs, pi, exact);
                scheduledIds.add(String.valueOf(id));
                count++;
            }
        } catch (Exception ignored) {
        }

        sp.edit().putStringSet(KEY_SCHEDULED_IDS, scheduledIds).apply();
        return count;
    }

    public static long scheduleTestReminder(Context context, int delaySec, String title, String body) {
        Context app = context.getApplicationContext();
        ensureChannels(app);
        AlarmManager am = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return 0L;
        int clampedDelay = Math.max(2, Math.min(300, delaySec));
        long atMs = System.currentTimeMillis() + clampedDelay * 1000L;
        boolean exact = canScheduleExactAlarms(app);

        Intent intent = new Intent(app, QuadrantReminderReceiver.class);
        intent.setAction(ACTION_FIRE_TEST_REMINDER);
        intent.putExtra(EXTRA_REMINDER_ID, TEST_NOTIFICATION_ID);
        intent.putExtra(EXTRA_REMINDER_TITLE, title != null && !title.isEmpty() ? title : "象限提醒测试");
        intent.putExtra(EXTRA_REMINDER_BODY, body != null && !body.isEmpty() ? body : "后台提醒服务运行正常");
        intent.putExtra(EXTRA_REMINDER_CHANNEL, "quadrant-schedule");
        intent.putExtra(EXTRA_REMINDER_EXACT, exact);

        PendingIntent pi = PendingIntent.getBroadcast(
            app,
            TEST_NOTIFICATION_ID,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        scheduleAlarmCompat(am, atMs, pi, exact);
        return atMs;
    }

    public static boolean syncResidentService(Context context) {
        Context app = context.getApplicationContext();
        Intent serviceIntent = new Intent(app, QuadrantResidentService.class);
        if (isResidentEnabled(app) && hasNotificationPermission(app)) {
            try {
                ContextCompat.startForegroundService(app, serviceIntent);
                return true;
            } catch (Exception ignored) {
                return false;
            }
        } else {
            try {
                app.stopService(serviceIntent);
            } catch (Exception ignored) {
            }
            NotificationManagerCompat.from(app).cancel(RESIDENT_NOTIFICATION_ID);
            return false;
        }
    }

    public static JSONObject findReminderById(Context context, int id) {
        String raw = prefs(context).getString(KEY_REMINDERS_JSON, "[]");
        try {
            JSONArray array = new JSONArray(raw);
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.optJSONObject(i);
                if (item != null && item.optInt("id", 0) == id) {
                    return item;
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    public static void scheduleEnsureResident(Context context, long delayMs) {
        Context app = context.getApplicationContext();
        AlarmManager am = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (am == null || !isResidentEnabled(app)) return;
        Intent intent = new Intent(app, QuadrantReminderReceiver.class);
        intent.setAction(ACTION_ENSURE_RESIDENT);
        PendingIntent pi = PendingIntent.getBroadcast(
            app,
            RESIDENT_NOTIFICATION_ID,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        long atMs = System.currentTimeMillis() + Math.max(1500L, delayMs);
        scheduleAlarmCompat(am, atMs, pi, canScheduleExactAlarms(app));
    }

    private static PendingIntent buildReminderPendingIntent(
        Context app,
        int id,
        String title,
        String body,
        String channelId,
        String extraJson,
        boolean exact
    ) {
        Intent intent = new Intent(app, QuadrantReminderReceiver.class);
        intent.setAction(ACTION_FIRE_REMINDER);
        intent.putExtra(EXTRA_REMINDER_ID, id);
        if (title != null) intent.putExtra(EXTRA_REMINDER_TITLE, title);
        if (body != null) intent.putExtra(EXTRA_REMINDER_BODY, body);
        if (channelId != null) intent.putExtra(EXTRA_REMINDER_CHANNEL, channelId);
        if (extraJson != null) intent.putExtra(EXTRA_REMINDER_EXTRA_JSON, extraJson);
        intent.putExtra(EXTRA_REMINDER_EXACT, exact);
        return PendingIntent.getBroadcast(
            app,
            id,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static void scheduleAlarmCompat(AlarmManager am, long atMs, PendingIntent pi, boolean exact) {
        try {
            if (exact) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi);
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi);
            }
        } catch (SecurityException se) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi);
        }
    }
}
