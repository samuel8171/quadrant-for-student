package app.quadrant.android;

import android.animation.ValueAnimator;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.graphics.Typeface;
import java.lang.ref.WeakReference;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

public class QuadrantPomodoroOverlayService extends Service {
    private static WeakReference<QuadrantPomodoroOverlayService> activeInstance = new WeakReference<>(null);
    private static final String PREFS_POS = "quadrant_pomo_overlay_pos_v1";
    private static final String KEY_POS_X = "pos_x";
    private static final String KEY_POS_Y = "pos_y";

    public static final String EXTRA_MODE = "mode";
    public static final String EXTRA_STATUS = "status";
    public static final String EXTRA_REMAINING_MS = "remainingMs";
    public static final String EXTRA_TARGET_END_MS = "targetEndMs";
    public static final String EXTRA_TOTAL_MS = "totalMs";
    public static final String EXTRA_WORK_MIN = "workMin";
    public static final String EXTRA_REST_MIN = "restMin";
    public static final String EXTRA_CYCLES_TOTAL = "cyclesTotal";
    public static final String EXTRA_CYCLE_INDEX = "cycleIndex";
    public static final String EXTRA_COMPLETED_IN_CYCLE = "completedInCycle";
    public static final String EXTRA_TASK_LABEL = "taskLabel";
    public static final String EXTRA_THEME = "theme";
    public static final String EXTRA_LIGHT_STYLE = "lightStyle";

    private WindowManager windowManager;
    private WindowManager.LayoutParams layoutParams;
    private FrameLayout rootContainer;
    private LinearLayout compactView;
    private LinearLayout expandedView;

    // Compact controls
    private RingGaugeView compactRing;
    private TextView compactTime;
    private View compactDot;

    // Expanded controls
    private TextView expandedBadge;
    private CycleDotsView expandedCycles;
    private TextView expandedCollapseBtn;
    private RingGaugeView expandedRing;
    private TextView expandedTime;
    private TextView expandedSub;
    private TextView btnToggle;
    private TextView btnReset;
    private TextView btnOpen;
    private TextView btnClose;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private ValueAnimator snapAnimator;

    private boolean expanded = false;
    private String mode = "work";
    private String status = "idle";
    private long remainingMs = 25 * 60_000L;
    private long targetEndMs = -1L;
    private long totalMs = 25 * 60_000L;
    private int workMin = 25;
    private int restMin = 5;
    private int cyclesTotal = 4;
    private int cycleIndex = 0;
    private int completedInCycle = 0;
    private String taskLabel = "";
    private String theme = "dark";
    private String lightStyle = "blend";
    private boolean notifiedPhaseDone = false;

    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            if (!"running".equals(status)) return;
            if (targetEndMs > 0L) {
                long left = targetEndMs - System.currentTimeMillis();
                if (left <= 0L) {
                    remainingMs = 0L;
                    status = "idle";
                    targetEndMs = -1L;
                    renderAll();
                    if (!notifiedPhaseDone) {
                        notifiedPhaseDone = true;
                        notifyPhaseComplete();
                    }
                    return;
                }
                remainingMs = left;
                renderDynamicValues();
            }
            handler.postDelayed(this, 500L);
        }
    };

    public static boolean canDrawOverlays(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        return Settings.canDrawOverlays(context);
    }

    public static boolean updateIfRunning(Intent stateIntent) {
        QuadrantPomodoroOverlayService svc = activeInstance.get();
        if (svc == null || stateIntent == null) return false;
        svc.handler.post(() -> svc.applyIntentState(stateIntent));
        return true;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        activeInstance = new WeakReference<>(this);
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!canDrawOverlays(this)) {
            removeOverlayView();
            stopSelf();
            return START_NOT_STICKY;
        }
        applyIntentState(intent);
        return START_NOT_STICKY;
    }

    private void applyIntentState(Intent intent) {
        if (!canDrawOverlays(this)) {
            removeOverlayView();
            stopSelf();
            return;
        }
        if (intent != null) {
            mode = nonEmpty(intent.getStringExtra(EXTRA_MODE), mode);
            status = nonEmpty(intent.getStringExtra(EXTRA_STATUS), status);
            remainingMs = Math.max(0L, intent.getLongExtra(EXTRA_REMAINING_MS, remainingMs));
            targetEndMs = intent.getLongExtra(EXTRA_TARGET_END_MS, -1L);
            totalMs = Math.max(60_000L, intent.getLongExtra(EXTRA_TOTAL_MS, totalMs));
            workMin = Math.max(1, intent.getIntExtra(EXTRA_WORK_MIN, workMin));
            restMin = Math.max(1, intent.getIntExtra(EXTRA_REST_MIN, restMin));
            cyclesTotal = Math.max(2, Math.min(8, intent.getIntExtra(EXTRA_CYCLES_TOTAL, cyclesTotal)));
            cycleIndex = Math.max(0, Math.min(cyclesTotal - 1, intent.getIntExtra(EXTRA_CYCLE_INDEX, cycleIndex)));
            completedInCycle = Math.max(0, Math.min(cyclesTotal, intent.getIntExtra(EXTRA_COMPLETED_IN_CYCLE, completedInCycle)));
            String incomingLabel = intent.getStringExtra(EXTRA_TASK_LABEL);
            taskLabel = incomingLabel != null ? incomingLabel.trim() : "";
            theme = nonEmpty(intent.getStringExtra(EXTRA_THEME), theme);
            lightStyle = nonEmpty(intent.getStringExtra(EXTRA_LIGHT_STYLE), lightStyle);
            if ("running".equals(status) && remainingMs > 0L) {
                notifiedPhaseDone = false;
            }
        }

        ensureOverlayAttached();
        renderAll();
        restartTicker();
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Explicit requirement: close Pomodoro floating overlay immediately when cleared from recents.
        removeOverlayView();
        stopSelf();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        if (activeInstance.get() == this) {
            activeInstance = new WeakReference<>(null);
        }
        handler.removeCallbacksAndMessages(null);
        if (snapAnimator != null) {
            snapAnimator.cancel();
            snapAnimator = null;
        }
        removeOverlayView();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void ensureOverlayAttached() {
        if (rootContainer != null || windowManager == null) return;

        rootContainer = new FrameLayout(this);
        rootContainer.setClipToPadding(false);
        rootContainer.setClipChildren(false);

        buildCompactView();
        buildExpandedView();
        rootContainer.addView(compactView);
        rootContainer.addView(expandedView);

        int overlayType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;

        layoutParams = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        );
        layoutParams.gravity = Gravity.TOP | Gravity.START;

        DisplayMetrics dm = getResources().getDisplayMetrics();
        SharedPreferences sp = getSharedPreferences(PREFS_POS, MODE_PRIVATE);
        int defaultX = Math.max(dp(12), dm.widthPixels - dp(164));
        int defaultY = Math.max(dp(84), (int) (dm.heightPixels * 0.22f));
        layoutParams.x = sp.getInt(KEY_POS_X, defaultX);
        layoutParams.y = sp.getInt(KEY_POS_Y, defaultY);
        clampPosition();

        attachDragBehavior(rootContainer);
        try {
            windowManager.addView(rootContainer, layoutParams);
        } catch (Exception e) {
            rootContainer = null;
            stopSelf();
        }
    }

    private void buildCompactView() {
        compactView = new LinearLayout(this);
        compactView.setOrientation(LinearLayout.HORIZONTAL);
        compactView.setGravity(Gravity.CENTER_VERTICAL);
        compactView.setPadding(dp(10), dp(8), dp(14), dp(8));
        compactView.setElevation(dp(10));

        compactRing = new RingGaugeView(this);
        LinearLayout.LayoutParams ringLp = new LinearLayout.LayoutParams(dp(26), dp(26));
        compactView.addView(compactRing, ringLp);

        compactTime = new TextView(this);
        compactTime.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f);
        compactTime.setTypeface(Typeface.create(Typeface.MONOSPACE, Typeface.BOLD));
        compactTime.setSingleLine(true);
        LinearLayout.LayoutParams timeLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        timeLp.setMarginStart(dp(8));
        compactView.addView(compactTime, timeLp);

        compactDot = new View(this);
        LinearLayout.LayoutParams dotLp = new LinearLayout.LayoutParams(dp(7), dp(7));
        dotLp.setMarginStart(dp(7));
        compactView.addView(compactDot, dotLp);
    }

    private void buildExpandedView() {
        expandedView = new LinearLayout(this);
        expandedView.setOrientation(LinearLayout.VERTICAL);
        expandedView.setPadding(dp(14), dp(12), dp(14), dp(12));
        expandedView.setElevation(dp(14));
        expandedView.setLayoutParams(new FrameLayout.LayoutParams(dp(236), ViewGroup.LayoutParams.WRAP_CONTENT));
        expandedView.setVisibility(View.GONE);

        // Header row: status badge + cycle dots + collapse
        LinearLayout head = new LinearLayout(this);
        head.setOrientation(LinearLayout.HORIZONTAL);
        head.setGravity(Gravity.CENTER_VERTICAL);

        expandedBadge = new TextView(this);
        expandedBadge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f);
        expandedBadge.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        expandedBadge.setSingleLine(true);
        head.addView(expandedBadge, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        expandedCycles = new CycleDotsView(this);
        LinearLayout.LayoutParams cycLp = new LinearLayout.LayoutParams(0, dp(14), 1f);
        cycLp.setMarginStart(dp(8));
        cycLp.setMarginEnd(dp(6));
        head.addView(expandedCycles, cycLp);

        expandedCollapseBtn = createChipButton("收起", v -> setExpanded(false));
        head.addView(expandedCollapseBtn);
        expandedView.addView(head, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        // Center row: ring + big countdown + task label
        LinearLayout center = new LinearLayout(this);
        center.setOrientation(LinearLayout.HORIZONTAL);
        center.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams centerLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        centerLp.topMargin = dp(10);
        centerLp.bottomMargin = dp(11);

        expandedRing = new RingGaugeView(this);
        center.addView(expandedRing, new LinearLayout.LayoutParams(dp(52), dp(52)));

        LinearLayout copy = new LinearLayout(this);
        copy.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams copyLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        copyLp.setMarginStart(dp(12));

        expandedTime = new TextView(this);
        expandedTime.setTextSize(TypedValue.COMPLEX_UNIT_SP, 26f);
        expandedTime.setTypeface(Typeface.create(Typeface.MONOSPACE, Typeface.BOLD));
        expandedTime.setSingleLine(true);
        copy.addView(expandedTime);

        expandedSub = new TextView(this);
        expandedSub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f);
        expandedSub.setSingleLine(true);
        expandedSub.setEllipsize(android.text.TextUtils.TruncateAt.END);
        copy.addView(expandedSub);

        center.addView(copy, copyLp);
        expandedView.addView(center, centerLp);

        // Action row: toggle + reset + open + close
        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setGravity(Gravity.CENTER_VERTICAL);

        btnToggle = createActionButton("开始", v -> handleToggleClick());
        LinearLayout.LayoutParams toggleLp = new LinearLayout.LayoutParams(0, dp(34), 1.35f);
        actions.addView(btnToggle, toggleLp);

        btnReset = createActionButton("重置", v -> handleResetClick());
        LinearLayout.LayoutParams resetLp = new LinearLayout.LayoutParams(0, dp(34), 1f);
        resetLp.setMarginStart(dp(6));
        actions.addView(btnReset, resetLp);

        btnOpen = createActionButton("打开", v -> handleOpenClick());
        LinearLayout.LayoutParams openLp = new LinearLayout.LayoutParams(0, dp(34), 0.95f);
        openLp.setMarginStart(dp(6));
        actions.addView(btnOpen, openLp);

        btnClose = createActionButton("关闭", v -> handleCloseClick());
        LinearLayout.LayoutParams closeLp = new LinearLayout.LayoutParams(0, dp(34), 0.95f);
        closeLp.setMarginStart(dp(6));
        actions.addView(btnClose, closeLp);

        expandedView.addView(actions, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));
    }

    private TextView createChipButton(String label, View.OnClickListener onClick) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        tv.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        tv.setPadding(dp(8), dp(4), dp(8), dp(4));
        tv.setGravity(Gravity.CENTER);
        tv.setOnClickListener(onClick);
        return tv;
    }

    private TextView createActionButton(String label, View.OnClickListener onClick) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        tv.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        tv.setGravity(Gravity.CENTER);
        tv.setSingleLine(true);
        tv.setOnClickListener(onClick);
        return tv;
    }

    private void handleToggleClick() {
        long now = System.currentTimeMillis();
        if ("running".equals(status)) {
            if (targetEndMs > 0L) {
                remainingMs = Math.max(0L, targetEndMs - now);
            }
            status = "paused";
            targetEndMs = -1L;
        } else {
            long rem = remainingMs > 0L ? remainingMs : totalMs;
            remainingMs = rem;
            targetEndMs = now + rem;
            status = "running";
            notifiedPhaseDone = false;
        }
        renderAll();
        restartTicker();
        QuadrantDevicePlugin.notifyPomodoroOverlayAction("toggle");
    }

    private void handleResetClick() {
        status = "idle";
        remainingMs = totalMs;
        targetEndMs = -1L;
        notifiedPhaseDone = false;
        renderAll();
        restartTicker();
        QuadrantDevicePlugin.notifyPomodoroOverlayAction("reset");
    }

    private void handleOpenClick() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        startActivity(openIntent);
        setExpanded(false);
        QuadrantDevicePlugin.notifyPomodoroOverlayAction("open");
    }

    private void handleCloseClick() {
        QuadrantDevicePlugin.notifyPomodoroOverlayAction("close");
        removeOverlayView();
        stopSelf();
    }

    private void setExpanded(boolean next) {
        if (expanded == next) return;
        expanded = next;
        if (compactView != null) compactView.setVisibility(expanded ? View.GONE : View.VISIBLE);
        if (expandedView != null) expandedView.setVisibility(expanded ? View.VISIBLE : View.GONE);
        renderAll();
        if (rootContainer != null && windowManager != null && layoutParams != null) {
            rootContainer.post(() -> {
                clampPosition();
                updateWindowPositionSafe();
            });
        }
    }

    private void renderAll() {
        if (rootContainer == null) return;
        Palette p = resolvePalette();

        GradientDrawable pillBg = new GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            new int[] { p.bgStart, p.bgEnd }
        );
        pillBg.setCornerRadius(dp(999));
        pillBg.setStroke(dp(1), p.border);
        compactView.setBackground(pillBg);

        GradientDrawable cardBg = new GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            new int[] { p.bgStart, p.bgEnd }
        );
        cardBg.setCornerRadius(dp(22));
        cardBg.setStroke(dp(1), p.border);
        expandedView.setBackground(cardBg);

        compactTime.setTextColor(p.textPrimary);
        expandedBadge.setTextColor(p.textSecondary);
        expandedTime.setTextColor(p.textPrimary);
        expandedSub.setTextColor(p.textSecondary);

        GradientDrawable dotBg = new GradientDrawable();
        dotBg.setShape(GradientDrawable.OVAL);
        dotBg.setColor("running".equals(status) ? p.dotActive : p.dotIdle);
        compactDot.setBackground(dotBg);

        GradientDrawable chipBg = new GradientDrawable();
        chipBg.setCornerRadius(dp(999));
        chipBg.setColor(p.secondaryBtnBg);
        expandedCollapseBtn.setBackground(chipBg);
        expandedCollapseBtn.setTextColor(p.textPrimary);

        GradientDrawable primaryBtnBg = new GradientDrawable();
        primaryBtnBg.setCornerRadius(dp(12));
        primaryBtnBg.setColor(p.primaryBtnBg);
        btnToggle.setBackground(primaryBtnBg);
        btnToggle.setTextColor(p.primaryBtnText);

        applySecondaryBtn(btnReset, p);
        applySecondaryBtn(btnOpen, p);
        applySecondaryBtn(btnClose, p);

        compactRing.setThemeColors(p.ringTrack, p.ringProgress, p.ringDot, p.iconColor, "rest".equals(mode));
        expandedRing.setThemeColors(p.ringTrack, p.ringProgress, p.ringDot, p.iconColor, "rest".equals(mode));
        expandedCycles.setColors(p.cycleDone, p.cyclePending);

        renderDynamicValues();
    }

    private void applySecondaryBtn(TextView btn, Palette p) {
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(12));
        bg.setColor(p.secondaryBtnBg);
        btn.setBackground(bg);
        btn.setTextColor(p.textPrimary);
    }

    private void renderDynamicValues() {
        if (rootContainer == null) return;
        String timeStr = formatTime(remainingMs);
        float progress = totalMs > 0L ? Math.max(0f, Math.min(1f, 1f - ((float) remainingMs / (float) totalMs))) : 0f;

        compactTime.setText(timeStr);
        compactRing.setProgress(progress);

        String badgeText;
        if ("running".equals(status)) {
            badgeText = "rest".equals(mode) ? "休息中" : "专注中";
        } else if ("paused".equals(status)) {
            badgeText = "已暂停";
        } else {
            badgeText = "rest".equals(mode) ? "休息就绪" : "专注就绪";
        }
        expandedBadge.setText(badgeText);
        expandedTime.setText(timeStr);
        expandedRing.setProgress(progress);
        expandedCycles.setState(cyclesTotal, completedInCycle, cycleIndex);

        String sub = !taskLabel.isEmpty()
            ? taskLabel
            : ("rest".equals(mode)
                ? ("第 " + (cycleIndex + 1) + "/" + cyclesTotal + " 轮 · 休息 " + restMin + " 分钟")
                : ("第 " + (cycleIndex + 1) + "/" + cyclesTotal + " 轮 · 专注 " + workMin + " 分钟"));
        expandedSub.setText(sub);
        btnToggle.setText("running".equals(status) ? "暂停" : ("paused".equals(status) ? "继续" : "开始"));
    }

    private void restartTicker() {
        handler.removeCallbacks(ticker);
        if ("running".equals(status)) {
            handler.postDelayed(ticker, 500L);
        }
    }

    private void notifyPhaseComplete() {
        if (!QuadrantReminderStore.hasNotificationPermission(this)) return;
        QuadrantReminderStore.ensureChannels(this);
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(
            this,
            QuadrantReminderStore.POMODORO_DONE_NOTIFICATION_ID,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        String title = "rest".equals(mode) ? "番茄钟休息结束" : "番茄钟专注完成";
        String body = "rest".equals(mode) ? "可以开始下一轮专注了" : "辛苦了，点击进入休息或继续下一轮";
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, QuadrantReminderStore.CHANNEL_POMODORO)
            .setSmallIcon(R.drawable.ic_stat_quadrant)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setContentIntent(pi);
        try {
            NotificationManagerCompat.from(this).notify(QuadrantReminderStore.POMODORO_DONE_NOTIFICATION_ID, b.build());
        } catch (SecurityException ignored) {
        }
    }

    private void attachDragBehavior(View target) {
        final int touchSlop = ViewConfiguration.get(this).getScaledTouchSlop();
        target.setOnTouchListener(new View.OnTouchListener() {
            private float downRawX;
            private float downRawY;
            private int startX;
            private int startY;
            private boolean dragging;

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                if (layoutParams == null) return false;
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        if (snapAnimator != null) {
                            snapAnimator.cancel();
                            snapAnimator = null;
                        }
                        downRawX = event.getRawX();
                        downRawY = event.getRawY();
                        startX = layoutParams.x;
                        startY = layoutParams.y;
                        dragging = false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        float dx = event.getRawX() - downRawX;
                        float dy = event.getRawY() - downRawY;
                        if (!dragging && (Math.abs(dx) > touchSlop || Math.abs(dy) > touchSlop)) {
                            dragging = true;
                        }
                        if (dragging) {
                            layoutParams.x = Math.round(startX + dx);
                            layoutParams.y = Math.round(startY + dy);
                            clampPosition();
                            updateWindowPositionSafe();
                        }
                        return true;
                    case MotionEvent.ACTION_UP:
                        if (dragging) {
                            snapToNearestEdge();
                        } else if (!expanded) {
                            setExpanded(true);
                        }
                        return true;
                    case MotionEvent.ACTION_CANCEL:
                        if (dragging) {
                            snapToNearestEdge();
                        }
                        return true;
                    default:
                        return false;
                }
            }
        });
    }

    private void snapToNearestEdge() {
        if (layoutParams == null || rootContainer == null) return;
        DisplayMetrics dm = getResources().getDisplayMetrics();
        int viewW = Math.max(dp(120), rootContainer.getWidth());
        int margin = dp(12);
        int leftX = margin;
        int rightX = Math.max(margin, dm.widthPixels - viewW - margin);
        int targetX = (layoutParams.x + viewW / 2 < dm.widthPixels / 2) ? leftX : rightX;
        int fromX = layoutParams.x;

        if (snapAnimator != null) snapAnimator.cancel();
        snapAnimator = ValueAnimator.ofInt(fromX, targetX);
        snapAnimator.setDuration(220L);
        snapAnimator.setInterpolator(new DecelerateInterpolator(2.0f));
        snapAnimator.addUpdateListener(anim -> {
            if (layoutParams == null) return;
            layoutParams.x = (Integer) anim.getAnimatedValue();
            updateWindowPositionSafe();
        });
        snapAnimator.start();
        savePosition(targetX, layoutParams.y);
    }

    private void clampPosition() {
        if (layoutParams == null) return;
        DisplayMetrics dm = getResources().getDisplayMetrics();
        int viewW = rootContainer != null && rootContainer.getWidth() > 0 ? rootContainer.getWidth() : dp(expanded ? 236 : 148);
        int viewH = rootContainer != null && rootContainer.getHeight() > 0 ? rootContainer.getHeight() : dp(expanded ? 168 : 44);
        int marginX = dp(8);
        int minY = dp(36);
        int maxX = Math.max(marginX, dm.widthPixels - viewW - marginX);
        int maxY = Math.max(minY, dm.heightPixels - viewH - dp(48));
        layoutParams.x = Math.max(marginX, Math.min(maxX, layoutParams.x));
        layoutParams.y = Math.max(minY, Math.min(maxY, layoutParams.y));
    }

    private void updateWindowPositionSafe() {
        if (windowManager != null && rootContainer != null && layoutParams != null) {
            try {
                windowManager.updateViewLayout(rootContainer, layoutParams);
            } catch (Exception ignored) {
            }
        }
    }

    private void savePosition(int x, int y) {
        getSharedPreferences(PREFS_POS, MODE_PRIVATE).edit()
            .putInt(KEY_POS_X, x)
            .putInt(KEY_POS_Y, y)
            .apply();
    }

    private void removeOverlayView() {
        if (windowManager != null && rootContainer != null) {
            try {
                windowManager.removeViewImmediate(rootContainer);
            } catch (Exception ignored) {
            }
        }
        rootContainer = null;
        compactView = null;
        expandedView = null;
    }

    private static final class Palette {
        int bgStart;
        int bgEnd;
        int border;
        int textPrimary;
        int textSecondary;
        int ringTrack;
        int ringProgress;
        int ringDot;
        int iconColor;
        int dotActive;
        int dotIdle;
        int primaryBtnBg;
        int primaryBtnText;
        int secondaryBtnBg;
        int cycleDone;
        int cyclePending;
    }

    private Palette resolvePalette() {
        Palette p = new Palette();
        boolean isLight = "light".equals(theme);
        boolean isRest = "rest".equals(mode);
        boolean isActive = !"idle".equals(status);

        if (isActive && !isRest) {
            // Active Work mode: signature Quadrant blue pill/card (matches MorphPill work tone)
            p.bgStart = isLight ? Color.parseColor("#F53B8BFF") : Color.parseColor("#F22B7FFF");
            p.bgEnd = isLight ? Color.parseColor("#F52272D8") : Color.parseColor("#F21856C6");
            p.border = Color.parseColor("#55FFFFFF");
            p.textPrimary = Color.WHITE;
            p.textSecondary = Color.parseColor("#D9FFFFFF");
            p.ringTrack = Color.parseColor("#47FFFFFF");
            p.ringProgress = Color.WHITE;
            p.ringDot = Color.WHITE;
            p.iconColor = Color.WHITE;
            p.dotActive = Color.parseColor("#A5F3FC");
            p.dotIdle = Color.parseColor("#80FFFFFF");
            p.primaryBtnBg = Color.WHITE;
            p.primaryBtnText = Color.parseColor("#1D4ED8");
            p.secondaryBtnBg = Color.parseColor("#2EFFFFFF");
            p.cycleDone = Color.WHITE;
            p.cyclePending = Color.parseColor("#52FFFFFF");
            return p;
        }

        if (isActive && isRest) {
            // Active Rest mode: Quadrant inverted obsidian dark + mint emerald accent
            p.bgStart = Color.parseColor("#F51B222E");
            p.bgEnd = Color.parseColor("#F710141C");
            p.border = Color.parseColor("#2BFFFFFF");
            p.textPrimary = Color.parseColor("#F8FAFC");
            p.textSecondary = Color.parseColor("#94A3B8");
            p.ringTrack = Color.parseColor("#33FFFFFF");
            p.ringProgress = Color.parseColor("#34D399");
            p.ringDot = Color.parseColor("#A7F3D0");
            p.iconColor = Color.parseColor("#34D399");
            p.dotActive = Color.parseColor("#34D399");
            p.dotIdle = Color.parseColor("#64748B");
            p.primaryBtnBg = Color.parseColor("#10B981");
            p.primaryBtnText = Color.WHITE;
            p.secondaryBtnBg = Color.parseColor("#24FFFFFF");
            p.cycleDone = Color.parseColor("#34D399");
            p.cyclePending = Color.parseColor("#3BFFFFFF");
            return p;
        }

        if (isLight) {
            // Light theme idle: matches blend / paper / frost / liquid light styles
            if ("paper".equals(lightStyle)) {
                p.bgStart = Color.parseColor("#FFFFFFFF");
                p.bgEnd = Color.parseColor("#FFF8F6F2");
            } else if ("frost".equals(lightStyle) || "liquid".equals(lightStyle)) {
                p.bgStart = Color.parseColor("#F2F5F9FF");
                p.bgEnd = Color.parseColor("#F0EAF2FD");
            } else {
                p.bgStart = Color.parseColor("#F7FCFBF8");
                p.bgEnd = Color.parseColor("#F5F4F0E9");
            }
            p.border = Color.parseColor("#221C222E");
            p.textPrimary = Color.parseColor("#181C24");
            p.textSecondary = Color.parseColor("#5C6575");
            p.ringTrack = Color.parseColor("#1F181C24");
            p.ringProgress = isRest ? Color.parseColor("#10B981") : Color.parseColor("#2272D8");
            p.ringDot = p.ringProgress;
            p.iconColor = p.ringProgress;
            p.dotActive = p.ringProgress;
            p.dotIdle = Color.parseColor("#475C6575");
            p.primaryBtnBg = p.ringProgress;
            p.primaryBtnText = Color.WHITE;
            p.secondaryBtnBg = Color.parseColor("#12181C24");
            p.cycleDone = p.ringProgress;
            p.cyclePending = Color.parseColor("#29181C24");
            return p;
        }

        // Dark theme idle
        p.bgStart = Color.parseColor("#F21C212B");
        p.bgEnd = Color.parseColor("#F2131720");
        p.border = Color.parseColor("#26FFFFFF");
        p.textPrimary = Color.parseColor("#F3F6FB");
        p.textSecondary = Color.parseColor("#9BA5B6");
        p.ringTrack = Color.parseColor("#2EFFFFFF");
        p.ringProgress = isRest ? Color.parseColor("#34D399") : Color.parseColor("#4DA3FF");
        p.ringDot = isRest ? Color.parseColor("#A7F3D0") : Color.parseColor("#BAE6FD");
        p.iconColor = p.ringProgress;
        p.dotActive = p.ringProgress;
        p.dotIdle = Color.parseColor("#4DFFFFFF");
        p.primaryBtnBg = p.ringProgress;
        p.primaryBtnText = Color.parseColor("#0B1020");
        p.secondaryBtnBg = Color.parseColor("#1EFFFFFF");
        p.cycleDone = p.ringProgress;
        p.cyclePending = Color.parseColor("#33FFFFFF");
        return p;
    }

    private static String formatTime(long ms) {
        long totalSec = Math.max(0L, (ms + 999L) / 1000L);
        long min = totalSec / 60L;
        long sec = totalSec % 60L;
        return String.format(java.util.Locale.US, "%02d:%02d", min, sec);
    }

    private static String nonEmpty(String value, String fallback) {
        return (value != null && !value.isEmpty()) ? value : fallback;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private static final class RingGaugeView extends View {
        private float progress = 0f;
        private int trackColor = Color.parseColor("#44FFFFFF");
        private int progressColor = Color.WHITE;
        private int dotColor = Color.WHITE;
        private int iconColor = Color.WHITE;
        private boolean isRest = false;

        private final Paint trackPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint arcPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint dotPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint iconPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final RectF oval = new RectF();

        RingGaugeView(Context context) {
            super(context);
            trackPaint.setStyle(Paint.Style.STROKE);
            arcPaint.setStyle(Paint.Style.STROKE);
            arcPaint.setStrokeCap(Paint.Cap.ROUND);
            dotPaint.setStyle(Paint.Style.FILL);
            iconPaint.setStyle(Paint.Style.STROKE);
            iconPaint.setStrokeCap(Paint.Cap.ROUND);
            iconPaint.setStrokeJoin(Paint.Join.ROUND);
        }

        void setThemeColors(int track, int prog, int dot, int icon, boolean rest) {
            this.trackColor = track;
            this.progressColor = prog;
            this.dotColor = dot;
            this.iconColor = icon;
            this.isRest = rest;
            invalidate();
        }

        void setProgress(float p) {
            this.progress = Math.max(0f, Math.min(1f, p));
            invalidate();
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            int size = Math.min(getWidth(), getHeight());
            if (size <= 0) return;

            float stroke = Math.max(2.5f, size * 0.09f);
            float pad = stroke * 1.15f;
            oval.set(pad, pad, size - pad, size - pad);

            trackPaint.setStrokeWidth(stroke);
            trackPaint.setColor(trackColor);
            canvas.drawOval(oval, trackPaint);

            float sweep = progress > 0.002f ? Math.max(8f, progress * 360f) : 0f;
            if (sweep > 0f) {
                arcPaint.setStrokeWidth(stroke);
                arcPaint.setColor(progressColor);
                canvas.drawArc(oval, -90f, sweep, false, arcPaint);

                double rad = Math.toRadians(sweep - 90.0);
                float cx = size / 2f;
                float cy = size / 2f;
                float r = (size - 2f * pad) / 2f;
                float dx = (float) (cx + r * Math.cos(rad));
                float dy = (float) (cy + r * Math.sin(rad));
                dotPaint.setColor(dotColor);
                canvas.drawCircle(dx, dy, stroke * 0.56f, dotPaint);
            }

            // Center minimal icon (monitor for work, sprout for rest)
            iconPaint.setColor(iconColor);
            iconPaint.setStrokeWidth(Math.max(1.8f, size * 0.055f));
            float cx = size / 2f;
            float cy = size / 2f;
            float s = size * 0.24f;
            if (isRest) {
                // Stem + two small leaves
                canvas.drawLine(cx, cy + s * 0.9f, cx, cy - s * 0.15f, iconPaint);
                Path leftLeaf = new Path();
                leftLeaf.moveTo(cx, cy + s * 0.15f);
                leftLeaf.quadTo(cx - s * 0.9f, cy - s * 0.15f, cx - s * 0.65f, cy - s * 0.85f);
                leftLeaf.quadTo(cx - s * 0.05f, cy - s * 0.65f, cx, cy + s * 0.15f);
                canvas.drawPath(leftLeaf, iconPaint);
                Path rightLeaf = new Path();
                rightLeaf.moveTo(cx, cy + s * 0.05f);
                rightLeaf.quadTo(cx + s * 0.85f, cy - s * 0.25f, cx + s * 0.65f, cy - s * 0.85f);
                rightLeaf.quadTo(cx + s * 0.05f, cy - s * 0.6f, cx, cy + s * 0.05f);
                canvas.drawPath(rightLeaf, iconPaint);
            } else {
                // Minimal monitor frame + stand
                RectF screen = new RectF(cx - s, cy - s * 0.72f, cx + s, cy + s * 0.42f);
                canvas.drawRoundRect(screen, s * 0.22f, s * 0.22f, iconPaint);
                canvas.drawLine(cx, cy + s * 0.42f, cx, cy + s * 0.84f, iconPaint);
                canvas.drawLine(cx - s * 0.45f, cy + s * 0.84f, cx + s * 0.45f, cy + s * 0.84f, iconPaint);
            }
        }
    }

    private static final class CycleDotsView extends View {
        private int total = 4;
        private int completed = 0;
        private int activeIdx = 0;
        private int doneColor = Color.WHITE;
        private int pendingColor = Color.parseColor("#55FFFFFF");
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);

        CycleDotsView(Context context) {
            super(context);
        }

        void setColors(int done, int pending) {
            this.doneColor = done;
            this.pendingColor = pending;
            invalidate();
        }

        void setState(int total, int completed, int activeIdx) {
            this.total = Math.max(2, Math.min(8, total));
            this.completed = Math.max(0, Math.min(this.total, completed));
            this.activeIdx = Math.max(0, Math.min(this.total - 1, activeIdx));
            invalidate();
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float cy = getHeight() / 2f;
            float r = Math.min(getHeight() * 0.28f, 4f * getResources().getDisplayMetrics().density);
            float gap = r * 2.9f;
            float x = r + 2f;
            for (int i = 0; i < total; i++) {
                boolean isDone = i < completed;
                boolean isCur = i == activeIdx;
                paint.setStyle(isDone ? Paint.Style.FILL : Paint.Style.STROKE);
                paint.setStrokeWidth(Math.max(1.5f, r * 0.36f));
                paint.setColor(isDone || isCur ? doneColor : pendingColor);
                canvas.drawCircle(x, cy, r, paint);
                x += gap;
            }
        }
    }
}
