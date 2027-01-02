package app.quadrant.android;

import android.app.DownloadManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

@CapacitorPlugin(name = "QuadrantDevice")
public class QuadrantDevicePlugin extends Plugin {
    private static WeakReference<QuadrantDevicePlugin> activeInstance = new WeakReference<>(null);

    private static final Set<String> ALLOWED_RELEASE_HOSTS = new HashSet<>(Arrays.asList(
        "github.com",
        "api.github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "github-releases.githubusercontent.com"
    ));

    @Override
    public void load() {
        super.load();
        activeInstance = new WeakReference<>(this);
        QuadrantReminderStore.ensureChannels(getContext());
    }

    public static void notifyPomodoroOverlayAction(String action) {
        QuadrantDevicePlugin plugin = activeInstance.get();
        if (plugin == null || action == null) return;
        JSObject payload = new JSObject();
        payload.put("action", action);
        plugin.notifyListeners("pomodoroOverlayAction", payload, true);
    }

    public static void notifyReminderTapped(String extraJson) {
        QuadrantDevicePlugin plugin = activeInstance.get();
        if (plugin == null || extraJson == null || extraJson.isEmpty()) return;
        JSObject payload = new JSObject();
        payload.put("extraJson", extraJson);
        plugin.notifyListeners("reminderTapped", payload, true);
    }

    private boolean isAllowedGithubUrl(String raw) {
        if (raw == null || raw.isEmpty()) return false;
        try {
            Uri uri = Uri.parse(raw);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            return scheme != null && "https".equals(scheme.toLowerCase(Locale.US))
                && host != null && ALLOWED_RELEASE_HOSTS.contains(host.toLowerCase(Locale.US));
        } catch (Exception ignored) {
            return false;
        }
    }

    private String sanitizeBaseName(String raw, String fallback, String requiredExt) {
        String name = raw == null ? "" : new File(raw).getName().trim();
        if (name.isEmpty() || !name.toLowerCase(Locale.US).endsWith(requiredExt)) {
            return fallback;
        }
        return name;
    }

    private boolean isIgnoringBatteryOptimizations(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName());
    }

    @PluginMethod
    public void getSmallestWidth(PluginCall call) {
        var activity = getActivity();
        var resources = activity.getResources();
        int smallestWidthDp = resources.getConfiguration().smallestScreenWidthDp;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            // Use the full display bounds even when the app is in split screen.
            Rect bounds = activity.getWindowManager().getMaximumWindowMetrics().getBounds();
            smallestWidthDp = (int) (Math.min(bounds.width(), bounds.height()) / resources.getDisplayMetrics().density);
        }
        JSObject result = new JSObject();
        result.put("smallestWidthDp", smallestWidthDp);
        call.resolve(result);
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        Context context = getContext();
        JSObject result = new JSObject();
        result.put("notifications", QuadrantReminderStore.hasNotificationPermission(context));
        result.put("exactAlarm", QuadrantReminderStore.canScheduleExactAlarms(context));
        result.put("overlay", QuadrantPomodoroOverlayService.canDrawOverlays(context));
        result.put("ignoringBatteryOptimizations", isIgnoringBatteryOptimizations(context));
        call.resolve(result);
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        Context context = getContext();
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            JSObject result = new JSObject();
            result.put("ok", true);
            call.resolve(result);
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "无法打开闹钟和提醒权限页");
        }
    }

    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        Context context = getContext();
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            JSObject result = new JSObject();
            result.put("ok", true);
            call.resolve(result);
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "无法打开悬浮窗权限页");
        }
    }

    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        Context context = getContext();
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            JSObject result = new JSObject();
            result.put("ok", true);
            call.resolve(result);
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(fallback);
                JSObject result = new JSObject();
                result.put("ok", true);
                call.resolve(result);
            } catch (Exception e2) {
                call.reject(e2.getMessage() != null ? e2.getMessage() : "无法打开电池优化设置");
            }
        }
    }

    @PluginMethod
    public void openAppNotificationSettings(PluginCall call) {
        Context context = getContext();
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            JSObject result = new JSObject();
            result.put("ok", true);
            call.resolve(result);
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "无法打开通知设置");
        }
    }

    @PluginMethod
    public void syncNativeReminders(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        boolean resident = Boolean.TRUE.equals(call.getBoolean("resident", false));
        String remindersJson = call.getString("remindersJson", "[]");
        String snapshotJson = call.getString("snapshotJson", "{}");
        QuadrantReminderStore.SyncResult sync = QuadrantReminderStore.saveAndSync(
            getContext(),
            enabled,
            resident,
            remindersJson,
            snapshotJson
        );
        JSObject result = new JSObject();
        result.put("ok", true);
        result.put("scheduledCount", sync.scheduledCount);
        result.put("exact", sync.exact);
        result.put("residentRunning", sync.residentRunning);
        call.resolve(result);
    }

    @PluginMethod
    public void scheduleTestReminder(PluginCall call) {
        int delaySec = call.getInt("delaySec", 5);
        String title = call.getString("title", "象限提醒测试");
        String body = call.getString("body", "后台提醒通道与精确闹钟已生效");
        Context context = getContext();
        long atMs = QuadrantReminderStore.scheduleTestReminder(context, delaySec, title, body);
        JSObject result = new JSObject();
        result.put("ok", atMs > 0L);
        result.put("atMs", atMs);
        result.put("exact", QuadrantReminderStore.canScheduleExactAlarms(context));
        call.resolve(result);
    }

    @PluginMethod
    public void consumePendingReminderTarget(PluginCall call) {
        String extraJson = QuadrantReminderStore.consumePendingReminderExtra(getContext());
        JSObject result = new JSObject();
        result.put("extraJson", extraJson);
        call.resolve(result);
    }

    @PluginMethod
    public void syncPomodoroOverlay(PluginCall call) {
        Context context = getContext();
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Intent serviceIntent = new Intent(context, QuadrantPomodoroOverlayService.class);
        if (!enabled) {
            context.stopService(serviceIntent);
            JSObject result = new JSObject();
            result.put("ok", true);
            result.put("showing", false);
            result.put("needsPermission", false);
            call.resolve(result);
            return;
        }
        if (!QuadrantPomodoroOverlayService.canDrawOverlays(context)) {
            context.stopService(serviceIntent);
            JSObject result = new JSObject();
            result.put("ok", true);
            result.put("showing", false);
            result.put("needsPermission", true);
            call.resolve(result);
            return;
        }

        serviceIntent.putExtra(QuadrantPomodoroOverlayService.EXTRA_MODE, call.getString("mode", "work"));
        serviceIntent.putExtra(QuadrantPomodoroOverlayService.EXTRA_STATUS, call.getString("status", "idle"));
        long remainingMs = readLong(call, "remainingMs", 25 * 60_000L);
        long targetEndMs = readLong(call, "targetEndMs", -1L);
        long totalMs = readLong(call, "totalMs", 25 * 60_000L);
        serviceIntent.putExtra(QuadrantPomodoroOverlayService.EXTRA_REMAINING_MS, remainingMs);
        serviceIntent.putExtra(QuadrantPomodoroOverlayService.EXTRA_TARGET_END_MS, targetEndMs);
        serviceIntent.putExtra(QuadrantPomodoroOverlayService.EXTRA_TOTAL_MS, totalMs);
        serviceIntent.putExtra(QuadrantPomodoroOverlayService.EXTRA_WORK_MIN, call.getInt("workMin", 25));
        serviceIntent.putExtra(QuadrantPomodoroOverlayService.EXTRA_REST_MIN, call.getInt("restMin", 5));
        serviceIntent.putExtra(QuadrantPomodoroOverlayService.EXTRA_CYCLES_TOTAL, call.getInt("cyclesTotal", 4));
        serviceIntent.putExtra(QuadrantPomodoroOverlayService.EXTRA_CYCLE_INDEX, call.getInt("cycleIndex", 0));
        serviceIntent.putExtra(QuadrantPomodoroOverlayService.EXTRA_COMPLETED_IN_CYCLE, call.getInt("completedInCycle", 0));
        serviceIntent.putExtra(QuadrantPomodoroOverlayService.EXTRA_TASK_LABEL, call.getString("taskLabel", ""));
        serviceIntent.putExtra(QuadrantPomodoroOverlayService.EXTRA_THEME, call.getString("theme", "dark"));
        serviceIntent.putExtra(QuadrantPomodoroOverlayService.EXTRA_LIGHT_STYLE, call.getString("lightStyle", "blend"));

        try {
            if (!QuadrantPomodoroOverlayService.updateIfRunning(serviceIntent)) {
                context.startService(serviceIntent);
            }
            JSObject result = new JSObject();
            result.put("ok", true);
            result.put("showing", true);
            result.put("needsPermission", false);
            call.resolve(result);
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "启动番茄钟悬浮窗失败");
        }
    }

    private long readLong(PluginCall call, String key, long fallback) {
        if (!call.getData().has(key) || call.getData().isNull(key)) return fallback;
        try {
            return call.getData().getLong(key);
        } catch (Exception ignored) {
            return fallback;
        }
    }

    @PluginMethod
    public void exportBackupJson(PluginCall call) {
        String fileName = sanitizeBaseName(call.getString("fileName"), "quadrant-backup.json", ".json");
        String content = call.getString("content");
        if (content == null) {
            call.reject("备份内容不能为空");
            return;
        }
        try {
            byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
            Context context = getContext();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
                values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri uri = context.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    call.reject("无法创建下载文件");
                    return;
                }
                try (OutputStream out = context.getContentResolver().openOutputStream(uri)) {
                    if (out == null) {
                        call.reject("无法打开文件输出流");
                        return;
                    }
                    out.write(bytes);
                }
                JSObject result = new JSObject();
                result.put("ok", true);
                result.put("location", "Download/" + fileName);
                call.resolve(result);
                return;
            }
            File dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (dir == null) {
                call.reject("无法访问下载目录");
                return;
            }
            if (!dir.exists()) dir.mkdirs();
            File target = new File(dir, fileName);
            try (FileOutputStream out = new FileOutputStream(target)) {
                out.write(bytes);
            }
            JSObject result = new JSObject();
            result.put("ok", true);
            result.put("location", target.getAbsolutePath());
            call.resolve(result);
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "导出备份失败");
        }
    }

    @PluginMethod
    public void downloadUpdateApk(PluginCall call) {
        String url = call.getString("url");
        if (!isAllowedGithubUrl(url)) {
            call.reject("不允许从该地址下载更新");
            return;
        }
        String fileName = sanitizeBaseName(call.getString("fileName"), "Quadrant-update.apk", ".apk");
        try {
            DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
            if (manager == null) {
                call.reject("系统下载服务不可用");
                return;
            }
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle(fileName);
            request.setDescription("正在下载象限更新安装包");
            request.setMimeType("application/vnd.android.package-archive");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
            manager.enqueue(request);

            JSObject result = new JSObject();
            result.put("ok", true);
            result.put("fileName", fileName);
            call.resolve(result);
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "启动下载失败");
        }
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String url = call.getString("url");
        if (!isAllowedGithubUrl(url)) {
            call.reject("不允许打开该链接");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject result = new JSObject();
            result.put("ok", true);
            call.resolve(result);
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "无法打开外部链接");
        }
    }
}
