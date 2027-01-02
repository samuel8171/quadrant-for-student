package app.quadrant.android;

import android.app.Notification;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.widget.RemoteViews;
import androidx.core.app.NotificationCompat;
import java.util.Calendar;
import org.json.JSONArray;
import org.json.JSONObject;

public final class QuadrantNotificationRenderer {
    private QuadrantNotificationRenderer() {}

    public static Notification buildResidentNotification(Context context) {
        QuadrantReminderStore.ensureChannels(context);
        boolean dark = (context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
            == Configuration.UI_MODE_NIGHT_YES;

        long nowMs = System.currentTimeMillis();
        SnapshotSummary summary = computeSummary(QuadrantReminderStore.getSnapshotJson(context), nowMs);

        Bitmap compactRing = renderDayRingBitmap(context, summary.dayPercent, dark, 42);
        Bitmap expandedRing = renderDayRingBitmap(context, summary.dayPercent, dark, 56);
        Bitmap compactBar = renderProgressBarBitmap(context, summary.eventProgress, summary.eventOngoing, summary.allDone, dark, 160, 6);
        Bitmap expandedBar = renderProgressBarBitmap(context, summary.eventProgress, summary.eventOngoing, summary.allDone, dark, 220, 7);

        RemoteViews compact = new RemoteViews(context.getPackageName(), R.layout.notification_resident_compact);
        compact.setImageViewBitmap(R.id.resident_ring_compact, compactRing);
        compact.setImageViewBitmap(R.id.resident_bar_compact, compactBar);
        compact.setTextViewText(R.id.resident_status_tag_compact, summary.statusTag);
        compact.setTextViewText(R.id.resident_event_title_compact, summary.eventTitle);
        compact.setTextViewText(R.id.resident_event_meta_compact, summary.compactMeta);
        compact.setTextViewText(
            R.id.resident_commitment_pill_compact,
            summary.pendingTotal > 0 ? ("待排 " + summary.pendingTotal) : "待排 0"
        );

        RemoteViews expanded = new RemoteViews(context.getPackageName(), R.layout.notification_resident_expanded);
        expanded.setImageViewBitmap(R.id.resident_ring_expanded, expandedRing);
        expanded.setImageViewBitmap(R.id.resident_bar_expanded, expandedBar);
        expanded.setTextViewText(R.id.resident_day_caption, "今日进度");
        expanded.setTextViewText(R.id.resident_status_tag_expanded, summary.statusTag);
        expanded.setTextViewText(R.id.resident_event_time_expanded, summary.eventTimeRange);
        expanded.setTextViewText(R.id.resident_event_title_expanded, summary.eventTitle);
        expanded.setTextViewText(R.id.resident_event_meta_expanded, summary.expandedMeta);
        expanded.setTextViewText(
            R.id.resident_commitment_badge_expanded,
            "待排 " + summary.pendingTotal + " 项"
        );
        expanded.setTextViewText(R.id.resident_commitment_text_expanded, summary.commitmentPreview);

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            context,
            QuadrantReminderStore.RESIDENT_NOTIFICATION_ID,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        return new NotificationCompat.Builder(context, QuadrantReminderStore.CHANNEL_RESIDENT)
            .setSmallIcon(R.drawable.ic_stat_quadrant)
            .setOngoing(true)
            .setAutoCancel(false)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setGroup("quadrant_resident_group")
            .setContentIntent(contentIntent)
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomContentView(compact)
            .setCustomBigContentView(expanded)
            .setContentTitle("象限 · 今日进度 " + Math.round(summary.dayPercent) + "%")
            .setContentText(summary.statusTag + " " + summary.eventTitle)
            .build();
    }

    private static final class SnapshotSummary {
        float dayPercent;
        String statusTag;
        String eventTitle;
        String eventTimeRange;
        float eventProgress;
        boolean eventOngoing;
        boolean allDone;
        String compactMeta;
        String expandedMeta;
        int pendingTotal;
        String commitmentPreview;
    }

    private static SnapshotSummary computeSummary(String snapshotJson, long nowMs) {
        SnapshotSummary s = new SnapshotSummary();
        int dayStartMin = 420;
        int dayEndMin = 1440;
        JSONArray todayItems = null;
        JSONObject pendingObj = null;

        try {
            JSONObject root = new JSONObject(snapshotJson != null ? snapshotJson : "{}");
            dayStartMin = root.optInt("dayStartMin", 420);
            dayEndMin = root.optInt("dayEndMin", 1440);
            todayItems = root.optJSONArray("todayItems");
            pendingObj = root.optJSONObject("pendingCommitments");
        } catch (Exception ignored) {
        }

        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(nowMs);
        float nowMin = cal.get(Calendar.HOUR_OF_DAY) * 60f + cal.get(Calendar.MINUTE) + cal.get(Calendar.SECOND) / 60f;
        float window = Math.max(60f, dayEndMin - dayStartMin);
        if (nowMin <= dayStartMin) {
            s.dayPercent = 0f;
        } else if (nowMin >= dayEndMin) {
            s.dayPercent = 100f;
        } else {
            s.dayPercent = Math.max(0f, Math.min(100f, ((nowMin - dayStartMin) / window) * 100f));
        }

        JSONObject ongoing = null;
        JSONObject next = null;
        int totalCount = todayItems != null ? todayItems.length() : 0;
        if (todayItems != null) {
            for (int i = 0; i < todayItems.length(); i++) {
                JSONObject it = todayItems.optJSONObject(i);
                if (it == null) continue;
                long st = it.optLong("startMs", 0L);
                long en = it.optLong("endMs", 0L);
                if (st <= nowMs && nowMs < en) {
                    ongoing = it;
                    break;
                }
                if (st > nowMs && next == null) {
                    next = it;
                }
            }
        }

        if (ongoing != null) {
            long st = ongoing.optLong("startMs", nowMs);
            long en = Math.max(st + 60_000L, ongoing.optLong("endMs", nowMs + 60_000L));
            float ratio = Math.max(0f, Math.min(1f, (float) (nowMs - st) / (float) (en - st)));
            int remainMin = Math.max(1, (int) Math.ceil((en - nowMs) / 60_000.0));
            s.statusTag = "进行中";
            s.eventTitle = ongoing.optString("title", "当前事项");
            s.eventTimeRange = ongoing.optString("startLabel", "") + "–" + ongoing.optString("endLabel", "");
            s.eventProgress = ratio;
            s.eventOngoing = true;
            s.allDone = false;
            s.compactMeta = "剩 " + formatDuration(remainMin);
            s.expandedMeta = "已进行 " + Math.round(ratio * 100f) + "% · 剩余 " + formatDuration(remainMin);
        } else if (next != null) {
            long st = next.optLong("startMs", nowMs);
            int untilMin = Math.max(1, (int) Math.ceil((st - nowMs) / 60_000.0));
            float leadRatio = Math.max(0.06f, Math.min(0.95f, 1f - Math.min(120f, untilMin) / 120f));
            s.statusTag = "下一项";
            s.eventTitle = next.optString("title", "待开始事项");
            s.eventTimeRange = next.optString("startLabel", "") + "–" + next.optString("endLabel", "");
            s.eventProgress = leadRatio;
            s.eventOngoing = false;
            s.allDone = false;
            s.compactMeta = formatDuration(untilMin) + "后";
            String loc = next.optString("location", "");
            s.expandedMeta = formatDuration(untilMin) + "后开始" + (loc.isEmpty() ? "" : (" · " + loc));
        } else {
            s.statusTag = "今日";
            s.eventTitle = totalCount > 0 ? "今日日程已全部完成" : "今日暂无排程";
            s.eventTimeRange = "07:00–24:00";
            s.eventProgress = s.dayPercent / 100f;
            s.eventOngoing = false;
            s.allDone = totalCount > 0;
            s.compactMeta = "今日 " + Math.round(s.dayPercent) + "%";
            int remDay = Math.max(0, Math.round(dayEndMin - Math.max(nowMin, dayStartMin)));
            s.expandedMeta = remDay > 0
                ? ("距 24:00 还剩 " + formatDuration(remDay))
                : "今日时间已满格，轻触查看计划";
        }

        int pendingTotal = 0;
        int dayCount = 0;
        int weekCount = 0;
        StringBuilder preview = new StringBuilder();
        if (pendingObj != null) {
            pendingTotal = Math.max(0, pendingObj.optInt("total", 0));
            dayCount = Math.max(0, pendingObj.optInt("dayCount", 0));
            weekCount = Math.max(0, pendingObj.optInt("weekCount", 0));
            JSONArray titles = pendingObj.optJSONArray("topTitles");
            if (titles != null) {
                for (int i = 0; i < Math.min(2, titles.length()); i++) {
                    String t = titles.optString(i, "").trim();
                    if (t.isEmpty()) continue;
                    if (preview.length() > 0) preview.append("、");
                    preview.append(t);
                }
            }
        }
        s.pendingTotal = pendingTotal;
        if (pendingTotal > 0) {
            String scopeSummary = "";
            if (dayCount > 0 && weekCount > 0) scopeSummary = "日 " + dayCount + " / 周 " + weekCount + " · ";
            else if (dayCount > 0) scopeSummary = "今日待排 · ";
            else if (weekCount > 0) scopeSummary = "本周待排 · ";
            s.commitmentPreview = preview.length() > 0
                ? (scopeSummary + preview)
                : ("还有 " + pendingTotal + " 项待排事项未完成");
        } else {
            s.commitmentPreview = "当前暂无未完成的待排事项";
        }
        return s;
    }

    private static String formatDuration(int minutes) {
        if (minutes < 60) return minutes + " 分";
        int h = minutes / 60;
        int m = minutes % 60;
        return m > 0 ? (h + " 小时 " + m + " 分") : (h + " 小时");
    }

    private static Bitmap renderDayRingBitmap(Context context, float percent, boolean dark, int sizeDp) {
        float density = context.getResources().getDisplayMetrics().density;
        int sizePx = Math.max(48, Math.round(sizeDp * density));
        Bitmap bmp = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);

        float stroke = Math.max(3f, sizePx * 0.095f);
        float pad = stroke * 0.85f;
        RectF oval = new RectF(pad, pad, sizePx - pad, sizePx - pad);

        Paint trackPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        trackPaint.setStyle(Paint.Style.STROKE);
        trackPaint.setStrokeWidth(stroke);
        trackPaint.setColor(dark ? Color.argb(46, 255, 255, 255) : Color.argb(34, 24, 28, 36));
        canvas.drawOval(oval, trackPaint);

        float clamped = Math.max(0f, Math.min(100f, percent));
        float sweep = Math.max(clamped > 0f ? 6f : 0f, 360f * (clamped / 100f));
        if (sweep > 0f) {
            Paint arcPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            arcPaint.setStyle(Paint.Style.STROKE);
            arcPaint.setStrokeWidth(stroke);
            arcPaint.setStrokeCap(Paint.Cap.ROUND);
            int c1 = dark ? Color.parseColor("#4DA3FF") : Color.parseColor("#2563EB");
            int c2 = dark ? Color.parseColor("#7DD3FC") : Color.parseColor("#38BDF8");
            arcPaint.setShader(new LinearGradient(0, 0, sizePx, sizePx, c1, c2, Shader.TileMode.CLAMP));
            canvas.drawArc(oval, -90f, sweep, false, arcPaint);

            double rad = Math.toRadians(sweep - 90.0);
            float cx = sizePx / 2f;
            float cy = sizePx / 2f;
            float r = (sizePx - 2f * pad) / 2f;
            float dotX = (float) (cx + r * Math.cos(rad));
            float dotY = (float) (cy + r * Math.sin(rad));
            Paint dotPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            dotPaint.setStyle(Paint.Style.FILL);
            dotPaint.setColor(dark ? Color.parseColor("#E0F2FE") : Color.parseColor("#1D4ED8"));
            canvas.drawCircle(dotX, dotY, stroke * 0.42f, dotPaint);
        }

        Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        textPaint.setTextAlign(Paint.Align.CENTER);
        textPaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        textPaint.setColor(dark ? Color.parseColor("#F3F6FB") : Color.parseColor("#181C24"));
        textPaint.setTextSize(sizePx * 0.28f);
        String label = Math.round(clamped) + "%";
        Paint.FontMetrics fm = textPaint.getFontMetrics();
        float baseline = sizePx / 2f - (fm.ascent + fm.descent) / 2f;
        canvas.drawText(label, sizePx / 2f, baseline, textPaint);
        return bmp;
    }

    private static Bitmap renderProgressBarBitmap(
        Context context,
        float progress,
        boolean ongoing,
        boolean finished,
        boolean dark,
        int widthDp,
        int heightDp
    ) {
        float density = context.getResources().getDisplayMetrics().density;
        int w = Math.max(120, Math.round(widthDp * density));
        int h = Math.max(8, Math.round(heightDp * density));
        Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);
        float radius = h / 2f;

        Paint track = new Paint(Paint.ANTI_ALIAS_FLAG);
        track.setColor(dark ? Color.argb(42, 255, 255, 255) : Color.argb(28, 24, 28, 36));
        canvas.drawRoundRect(new RectF(0, 0, w, h), radius, radius, track);

        float p = Math.max(0f, Math.min(1f, progress));
        float fillW = Math.max(p > 0f ? h : 0f, w * p);
        if (fillW > 0f) {
            Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
            int c1;
            int c2;
            if (finished) {
                c1 = Color.parseColor("#10B981");
                c2 = Color.parseColor("#34D399");
            } else if (ongoing) {
                c1 = dark ? Color.parseColor("#3B8BFF") : Color.parseColor("#2563EB");
                c2 = dark ? Color.parseColor("#67E8F9") : Color.parseColor("#38BDF8");
            } else {
                c1 = dark ? Color.parseColor("#60A5FA") : Color.parseColor("#60A5FA");
                c2 = dark ? Color.parseColor("#93C5FD") : Color.parseColor("#3B82F6");
            }
            fill.setShader(new LinearGradient(0, 0, fillW, 0, c1, c2, Shader.TileMode.CLAMP));
            canvas.drawRoundRect(new RectF(0, 0, fillW, h), radius, radius, fill);
        }
        return bmp;
    }
}
