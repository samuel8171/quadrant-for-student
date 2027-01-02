package app.quadrant.android;

import android.app.Notification;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

public class QuadrantResidentService extends Service {
    private boolean receiverRegistered = false;

    private final BroadcastReceiver tickReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            refreshForegroundNotification();
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        QuadrantReminderStore.ensureChannels(this);
        IntentFilter filter = new IntentFilter();
        filter.addAction(Intent.ACTION_TIME_TICK);
        filter.addAction(Intent.ACTION_SCREEN_ON);
        filter.addAction(Intent.ACTION_TIME_CHANGED);
        filter.addAction(Intent.ACTION_TIMEZONE_CHANGED);
        ContextCompat.registerReceiver(this, tickReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
        receiverRegistered = true;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!QuadrantReminderStore.isResidentEnabled(this)
            || !QuadrantReminderStore.hasNotificationPermission(this)) {
            stopForegroundCompat();
            stopSelf();
            return START_NOT_STICKY;
        }
        startOrUpdateForeground();
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        super.onTaskRemoved(rootIntent);
        // Keep alarms intact and re-assert the resident service if the user swipes the task away.
        if (QuadrantReminderStore.isEnabled(this)) {
            QuadrantReminderStore.rescheduleAll(this);
        }
        if (QuadrantReminderStore.isResidentEnabled(this)) {
            QuadrantReminderStore.scheduleEnsureResident(this, 2000L);
        }
    }

    @Override
    public void onDestroy() {
        if (receiverRegistered) {
            try {
                unregisterReceiver(tickReceiver);
            } catch (Exception ignored) {
            }
            receiverRegistered = false;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void startOrUpdateForeground() {
        Notification notification = QuadrantNotificationRenderer.buildResidentNotification(this);
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(
                QuadrantReminderStore.RESIDENT_NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            );
        } else {
            startForeground(QuadrantReminderStore.RESIDENT_NOTIFICATION_ID, notification);
        }
    }

    private void refreshForegroundNotification() {
        if (!QuadrantReminderStore.isResidentEnabled(this)
            || !QuadrantReminderStore.hasNotificationPermission(this)) {
            stopForegroundCompat();
            stopSelf();
            return;
        }
        try {
            Notification notification = QuadrantNotificationRenderer.buildResidentNotification(this);
            NotificationManagerCompat.from(this).notify(QuadrantReminderStore.RESIDENT_NOTIFICATION_ID, notification);
        } catch (SecurityException ignored) {
        }
    }

    private void stopForegroundCompat() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
    }
}
