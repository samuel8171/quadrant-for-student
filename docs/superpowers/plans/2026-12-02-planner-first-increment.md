# 计划表与 Android 首轮实施

**目标** 让用户能在现有周计划中建立课表和限期事项，并验证截图课程名识别和 Android 平板桌面样式的接入。

**架构** React 周计划复用现有时间轴。共享 TypeScript 保存学期、课程规则、调停课和限期事项。Android 主机沿用 React 资源，按设备类型选择现有 Windows 或手机 Web 的视觉入口。依据[设计稿](../specs/2026-12-02-planner-android-design.md)和用户对平板、OCR 的订正实施。

## 并行工作

- [x] **课表和持久化** `src/shared/timetable.ts` 提供课表校验、周次展开、冲突检测和调停课。`src/shared/appDataCodec.ts` 读取 v2/v3，课表与绑定的第一次成功保存升级到 v3。用 `tests/timetable.test.ts` 和 `tests/dataCodec.test.ts` 验证旧记录和错误输入。云端兼容迁移先在隔离环境通过后启用。
- [x] **周计划入口** `WeeklyPage.tsx` 切换工作区，`TimetablePage.tsx` 管理学期、课程和导入，`WeekOverview.tsx`、`DayView.tsx` 显示课程。Edge 实测手动添加、单次调课、周／日视图和重新读取。
- [x] **限期事项** `src/shared/commitments.ts` 管理日／周范围及补录窗口，`CommitmentsPage.tsx` 提供绑定、排程和完成，日结接入同一完成 ID。首轮展示逾期扣罚预演，正式入账依赖跨端迁移与重复记账回归。
- [x] **截图标题** `src/renderer/src/lib/timetableImport.ts` 提供 `recognizeTimetableImage(file, onProgress)`。附件的 7 个可见课程块识别并通过校对页导入和撤销，Electron 的 `file://` 和 Edge 回环页均完成离线推理。
- [x] **Android 前端与原生入口** 平板和 Windows 使用同一默认视觉与背景设置，手机沿用移动 Web 样式。Edge 对照同视口的侧栏、背景和页面过渡。Capacitor 工程同步前端资源，接入课前、日程、日／周截止和日结提醒。
- [x] **Android 自动同步** 手机和平板共用网页的账号、快照、Supabase 修订检查和冲突恢复。Edge 的隔离验证确认 Web、模拟 Android 手机和平板保存学期时提交同一个 `commit_user_snapshot` 接口，参数均包含账号、预期修订和 v3 快照。
- [ ] **Android APK 与真机** Gradle 包下载受阻，本机检查也未找到适用的 Android SDK 和 JDK 21。真机视觉、权限和后台通知送达还需在原生包上验收。

## 回归

- [x] 35 个 Vitest 文件 585 项通过，Node 与 Web TypeScript 检查通过。验证了 Electron、Web 与 Android 前端构建、Edge 端课表与待排交互、附件离线 OCR 及导入撤销。
- [x] 隔离 PostgreSQL 验证了账号检查、v2 到 v3 写入、过期修订拒绝、从 RPC 和旧写入口拒绝降级。线上 Supabase 尚未应用迁移。
