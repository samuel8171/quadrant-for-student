package app.quadrant.android;

import android.app.DownloadManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

@CapacitorPlugin(name = "QuadrantDevice")
public class QuadrantDevicePlugin extends Plugin {
    private static final Set<String> ALLOWED_RELEASE_HOSTS = new HashSet<>(Arrays.asList(
        "github.com",
        "api.github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "github-releases.githubusercontent.com"
    ));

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
