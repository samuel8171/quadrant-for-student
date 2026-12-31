import { create } from 'zustand'
import { createTutorialData } from '../lib/tutorialFixtures'
import { useAppStore } from './appStore'

export const TUTORIAL_STORAGE_KEY = 'quadrant-tutorial-v1'

export type TutorialModuleId =
  | 'now'
  | 'quadrant'
  | 'weekly-money'
  | 'timetable-ocr'
  | 'commitments'
  | 'goals'
  | 'notes'
  | 'review-appearance'

export interface TutorialStep {
  id: string
  moduleId: TutorialModuleId
  title: string
  instruction: string
  mobileInstruction?: string
  highlight: string
  targets: string[]
  mobileTargets?: string[]
  insideModal?: boolean
  manualContinue?: boolean
  actionKind?: 'run-sample-ocr'
}

export interface TutorialModule {
  id: TutorialModuleId
  title: string
  summary: string
  duration: string
  featured?: boolean
  steps: TutorialStep[]
}

export const TUTORIAL_MODULES: readonly TutorialModule[] = [
  {
    id: 'now',
    title: '「此刻」核心仪表盘',
    summary: '快速认识首页核心卡片、点阵指标直达与番茄专注模式。',
    duration: '约 30 秒',
    steps: [
      {
        id: 'now-dashboard',
        moduleId: 'now',
        title: '一眼掌握此刻状态',
        instruction: '这里是「此刻」首页，汇总日历档期、时间、当日流逝进度、点阵指标与座右铭；点击点阵指标卡可直达对应页面，点右上角按钮可进入全屏沉浸仪表盘。',
        mobileInstruction: '这里是「此刻」首页：点按任意小卡片可放大展开详情，向下滑动可快速查看长期目标。',
        highlight: '常用入口集中在首屏，桌面端支持全屏沉浸展示，移动端支持点击卡片放大交互。',
        targets: ['now-core-grid', 'now-fullscreen-btn'],
        mobileTargets: ['now-core-grid'],
        manualContinue: true
      },
      {
        id: 'now-pomodoro',
        moduleId: 'now',
        title: '开启番茄专注',
        instruction: '点击番茄钟卡片上的「开始」或「沉浸模式」，体验主页面实时同步与双色专注全屏。',
        mobileInstruction: '点按「番茄钟」卡片展开详情，点击「开始」或「沉浸模式」体验专注计时。',
        highlight: '支持工作与休息双模式切换，退出全屏后首页卡片仍会实时显示剩余时间。',
        targets: ['now-pomodoro-card']
      }
    ]
  },
  {
    id: 'quadrant',
    title: '四象限画布与卡组',
    summary: '掌握新建卡片、查看事件详情、拖拽叠放成组与列表双视图操作。',
    duration: '约 50 秒',
    featured: true,
    steps: [
      {
        id: 'q-create',
        moduleId: 'quadrant',
        title: '新建任务卡',
        instruction: '在「重要不紧急」空白区域双击新建一张卡片，输入任意标题后回车保存。',
        mobileInstruction: '点击右上角「＋ 添加」按钮新建一张卡片，输入任意标题并保存。',
        highlight: '双击直建，右键（长按）卡片可设置截止时间、自动转紧急与绑定待排事项。',
        targets: ['quadrant-canvas'],
        mobileTargets: ['quadrant-add-btn']
      },
      {
        id: 'q-detail',
        moduleId: 'quadrant',
        title: '查看事件详细信息',
        instruction: '右键点击「明晚交高数作业」卡片，在菜单中选择「详细信息」（或点击选中后按回车），打开事件详情弹窗。',
        mobileInstruction: '长按「明晚交高数作业」卡片打开菜单，点击「详细信息」打开事件详情弹窗。',
        highlight: '详情里可编辑备注、截止时间、自动转紧急时间、本地照片附件，也能直接绑定为待排事项。',
        targets: ['tutorial-card-hw']
      },
      {
        id: 'q-group',
        moduleId: 'quadrant',
        title: '拖拽叠放成组',
        instruction: '把「背英语六级高频词」拖到「做一套六级真题」上方，悬停约 0.4 秒松手即可叠放成组。',
        mobileInstruction: '按住「背英语六级高频词」拖到「做一套六级真题」上方，悬停约 0.4 秒松手成组。',
        highlight: '支持跨象限卡组折叠与展开，画布保持整洁不拥挤。',
        targets: ['tutorial-card-cet1', 'tutorial-card-cet2']
      },
      {
        id: 'q-list',
        moduleId: 'quadrant',
        title: '列表视图与自由操作',
        instruction: '点击顶部「列表」按钮切换到 2×2 列表视图；进入后可以自由展开卡组、拖动卡片或点开详情，体验完再点击「下一步 / 完成」。',
        highlight: '画布与列表无缝互切；右上角「进入待排事项」可随时跳转到待排清单。',
        targets: ['quadrant-view-list-btn']
      }
    ]
  },
  {
    id: 'weekly-money',
    title: '周计划时间轴与金钱系统',
    summary: '体验日视图形变、预设拖拽排程、实时时币 HUD 与模拟日结。',
    duration: '约 60 秒',
    featured: true,
    steps: [
      {
        id: 'wm-enter-day',
        moduleId: 'weekly-money',
        title: '进入单日时间轴',
        instruction: '点击周总览里的「今天」表头，体验展开过渡进入单日时间轴。',
        highlight: '周视图统筹全局，点击任意一天通过形变过渡无缝进入时间轴。',
        targets: ['week-today-btn']
      },
      {
        id: 'wm-drag-preset',
        moduleId: 'weekly-money',
        title: '拖拽预设排程',
        instruction: '把右侧「高数自习」预设拖进左侧时间轴空白时段（会自动按 5 分钟网格吸附）。',
        mobileInstruction: '展开底部「事件预设」点击「高数自习」，在弹窗中点「保存」排入时间轴。',
        highlight: '常用学习块一键复用，拖动后自动吸附并避让已有课程。',
        targets: ['preset-tutorial-math', 'day-canvas'],
        mobileTargets: ['preset-panel']
      },
      {
        id: 'wm-hud',
        moduleId: 'weekly-money',
        title: '时间即金钱：实时额度',
        instruction: '看右上角金钱状态条：刚刚排入的任务已经实时叠加计算「周/日时币扣除」与剩余娱币。',
        highlight: '时币 = 每日精力预算（做正事消耗）；娱币 = 娱乐通行证（高效完成赚取，刷视频/打游戏扣减）。',
        targets: ['day-money-hud'],
        manualContinue: true
      },
      {
        id: 'wm-settle',
        moduleId: 'weekly-money',
        title: '完成一次模拟日结',
        instruction: '点击顶部「待结算」卡片打开日结面板，核对昨天 2 条任务并提交一次模拟结算。',
        highlight: '每天花 10 秒核对计划完成度，系统自动推导透支与奖惩。',
        targets: ['settle-card']
      },
      {
        id: 'wm-mine',
        moduleId: 'weekly-money',
        title: '「我的」账本仪表盘',
        instruction: '这里汇总本周时币/娱币余额、完成率与趋势图。金钱系统可随时在设置中开关，关闭后历史账本永久保留。',
        highlight: '纯本地演算，用可视化趋势帮你看清精力分配。',
        targets: ['mine-dashboard'],
        manualContinue: true
      }
    ]
  },
  {
    id: 'timetable-ocr',
    title: '课表与离线截图 OCR',
    summary: '用真实 i大工课表截图现场运行本地离线识图、校对导入与单次调课。',
    duration: '约 50 秒',
    featured: true,
    steps: [
      {
        id: 'tt-ocr-run',
        moduleId: 'timetable-ocr',
        title: '体验真实离线 OCR 识图',
        instruction: '点击下方按钮，使用内置示例课表截图现场运行本机离线中文识别（断网可用、零上传）。',
        highlight: '内置 Tesseract 中文模型，自动识别教学周、星期、节次与课程名。',
        targets: ['timetable-import-btn'],
        actionKind: 'run-sample-ocr'
      },
      {
        id: 'tt-ocr-confirm',
        moduleId: 'timetable-ocr',
        title: '校对并确认导入',
        instruction: '这是识别出的第 16 周课程草稿！核对无误后点击底部「确认导入」，课程会立刻写入课表并支持一键撤销。',
        highlight: '支持清空单条跳过、人工微调，导入错了点「撤销」即可回滚。',
        targets: ['timetable-import-modal'],
        insideModal: true
      },
      {
        id: 'tt-override',
        moduleId: 'timetable-ocr',
        title: '单次调课 / 停课',
        instruction: '点击本周任意一节课，体验只修改「这一次」的上课时间或停课，不会影响整学期规则。',
        highlight: '单双周规则与临时调停课互不干扰，同时同步到日时间轴。',
        targets: ['timetable-first-course']
      }
    ]
  },
  {
    id: 'commitments',
    title: '待排事项与撞课检测',
    summary: '学会将四象限任务绑定为日/周承诺，并现场体验自动撞课提醒。',
    duration: '约 45 秒',
    steps: [
      {
        id: 'cm-bind',
        moduleId: 'commitments',
        title: '绑定四象限事项',
        instruction: '点击右上角「绑定事项」，选择一张四象限卡片（如「明晚交高数作业」），选定按日或按周后点击「确认绑定」。',
        highlight: '在四象限右上角点「进入待排事项」即可随时直达此页，也能在事件详情弹窗中直接绑定。',
        targets: ['commitment-bind-btn']
      },
      {
        id: 'cm-conflict',
        moduleId: 'commitments',
        title: '排程与自动撞课提醒',
        instruction: '点击「完成大物实验报告」的「安排」按钮（已预填明日 08:30 与示例课重叠），观察红色撞课提醒后改到空闲时段（如 16:00）保存。',
        highlight: '四象限管轻重缓急，待排事项定「哪周必做」，到期未做还会进入宽限期方便补录。',
        targets: ['commitment-schedule-btn']
      }
    ]
  },
  {
    id: 'goals',
    title: '长期目标与阶段拆解',
    summary: '从「此刻」页目标区进入长期目标详情，体验前置未完成锁定、勾选解锁与添加阶段分组。',
    duration: '约 35 秒',
    steps: [
      {
        id: 'goal-enter',
        moduleId: 'goals',
        title: '进入长期目标子页面',
        instruction: '在「此刻」页下方目标区，点击「准备期末与六级」右侧的「›」按钮，展开阶段子目标详情页。',
        mobileInstruction: '在目标列表中，点击「准备期末与六级」右侧的「›」按钮，展开阶段子目标详情页。',
        highlight: '长期目标支持分阶段拆解推进，短期目标可直接勾选并归档到历史记录。',
        targets: ['tutorial-goal-open-btn']
      },
      {
        id: 'goal-lock-check',
        moduleId: 'goals',
        title: '前置锁定与勾选解锁',
        instruction: '注意右侧「真题模考」带有锁图标：前面分组未全部完成时，后续分组会自动锁定。现在勾选左侧「背完六级高频核心词」，观察右侧立刻解锁！',
        mobileInstruction: '注意下方「真题模考」带有锁图标：前面分组未全部完成时，后续分组会自动锁定。现在勾选上方「背完六级高频核心词」，观察下方立刻解锁！',
        highlight: '按阶段顺序解锁帮你聚焦当前最关键的一步，避免同时铺开太多支线。',
        targets: ['tutorial-subtask-check', 'tutorial-subtask-locked']
      },
      {
        id: 'goal-add-group',
        moduleId: 'goals',
        title: '添加阶段分组',
        instruction: '右侧分组已解锁！现在点击右上角「＋ 添加分组」，为该长期目标新增第 3 个阶段分组。',
        mobileInstruction: '下方分组已解锁！现在点击右上角「＋ 添加分组」，为该长期目标新增第 3 个阶段分组。',
        highlight: '最多支持 8 个阶段分组，双击组名或子目标文字即可原位改名，新分组同样遵循前置未完成锁定规则。',
        targets: ['goal-add-group-btn']
      }
    ]
  },
  {
    id: 'notes',
    title: '随记与备忘',
    summary: '体验自然语言识别时间、置顶星标与滑动管理，以及一键引用到周日复盘。',
    duration: '约 45 秒',
    featured: true,
    steps: [
      {
        id: 'notes-quick-add',
        moduleId: 'notes',
        title: '自然语言快速记一条',
        instruction: '在输入框里写一条带时间的随记（例如「明天下午3点去图书馆还书」）后回车或点「添加」，系统会自动识别日期时间；展开更多选项还可设置「每周一三五」等重复规则。',
        mobileInstruction: '在顶部输入框写一条带时间的随记（例如「明天下午3点还书」）并点击添加，系统会自动识别日期时间。',
        highlight: '随手记灵感、备忘或周期提醒，支持中文自然语言解析日期与重复规则。',
        targets: ['notes-composer']
      },
      {
        id: 'notes-manage',
        moduleId: 'notes',
        title: '置顶、星标与稍后提醒',
        instruction: '点击示例随记右侧的「置顶」或「星标」按钮（也可点铃铛图标设置推迟提醒）。上方筛选栏可按状态快速过滤，支持多选批量处理。',
        mobileInstruction: '点击示例随记右侧星标，或尝试右滑置顶、左滑体验「推迟 / 编辑 / 删除」（误删可通过底部撤销条恢复）。',
        highlight: '重要随记一键置顶，支持按置顶、星标、重复筛选与撤销误删。',
        targets: ['tutorial-note-card']
      },
      {
        id: 'notes-to-review',
        moduleId: 'notes',
        title: '随记联动周日复盘',
        instruction: '点击顶部「周日复盘」标签页切换过去；写复盘时可随时打开「本周随记」抽屉，把本周随记一键引用进复盘正文。',
        highlight: '平时随手记录、周日一键引用，避免复盘时想不起这周做过什么。',
        targets: ['notes-topbar-tabs']
      }
    ]
  },
  {
    id: 'review-appearance',
    title: '周日复盘与个性化外观',
    summary: '体验复盘三维度滑块、Word 导出汇总与液态玻璃自定义。',
    duration: '约 25 秒',
    steps: [
      {
        id: 'rev-slider',
        moduleId: 'review-appearance',
        title: '周日复盘与导出',
        instruction: '拖动任意评分滑块体验分档色带。离开时带防丢草稿保护，桌面端导出 .docx 会自动汇入本周账本摘要。',
        highlight: '复盘记录本地归档，定量指标与定性思考合二为一。',
        targets: ['review-sliders']
      },
      {
        id: 'app-appearance',
        moduleId: 'review-appearance',
        title: '外观、备份与纯本地隐私',
        instruction: '点「我的 → 设置」可调节浅色/深色主题、壁纸与液态玻璃透明度，也能随时导入导出本地 JSON 备份或重走教程。',
        highlight: '学生离线版纯本地运行、零账号零上传，你的计划数据完全掌握在自己手中。',
        targets: ['mine-settings-btn'],
        manualContinue: true
      }
    ]
  }
]

const MODULE_ORDER: TutorialModuleId[] = TUTORIAL_MODULES.map((m) => m.id)

function getModule(id: TutorialModuleId | null): TutorialModule | undefined {
  return id ? TUTORIAL_MODULES.find((m) => m.id === id) : undefined
}

interface PersistedTutorialState {
  welcomed: boolean
  completedModules: TutorialModuleId[]
}

function readPersisted(): PersistedTutorialState {
  try {
    const raw = globalThis.window?.localStorage.getItem(TUTORIAL_STORAGE_KEY)
    if (!raw) return { welcomed: false, completedModules: [] }
    const parsed = JSON.parse(raw) as Partial<PersistedTutorialState>
    const validIds = new Set<string>(MODULE_ORDER)
    const completedModules = Array.isArray(parsed.completedModules)
      ? parsed.completedModules.filter((id): id is TutorialModuleId => typeof id === 'string' && validIds.has(id))
      : []
    return { welcomed: Boolean(parsed.welcomed), completedModules: [...new Set(completedModules)] }
  } catch {
    return { welcomed: false, completedModules: [] }
  }
}

function writePersisted(state: PersistedTutorialState): void {
  try {
    globalThis.window?.localStorage.setItem(TUTORIAL_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // 忽略隐私模式或配额受限环境下的写入失败
  }
}

let successTimer: number | null = null
let sampleOcrRunner: ((fallbackOnly?: boolean) => Promise<void>) | null = null

export interface TutorialStoreState {
  active: boolean
  mode: 'full' | 'single'
  entry: 'first-launch' | 'settings'
  moduleId: TutorialModuleId | null
  stepIndex: number
  stepSuccess: boolean
  showWelcome: boolean
  showCompletionChoice: boolean
  welcomed: boolean
  completedModules: TutorialModuleId[]
  ocrBusy: boolean
  ocrProgress: number | null
  ocrError: string
  signalSeq: Record<string, number>
  maybePromptWelcome: (dataIsEmpty: boolean) => void
  dismissWelcome: () => void
  startFullTour: (entry: 'first-launch' | 'settings') => Promise<void>
  startModule: (moduleId: TutorialModuleId) => Promise<void>
  advanceStep: () => void
  triggerStepSuccess: () => void
  exitTutorial: (keepFixture?: boolean) => void
  signal: (name: string) => void
  registerSampleOcrRunner: (runner: ((fallbackOnly?: boolean) => Promise<void>) | null) => void
  setOcrState: (patch: Partial<Pick<TutorialStoreState, 'ocrBusy' | 'ocrProgress' | 'ocrError'>>) => void
  runSampleOcr: (fallbackOnly?: boolean) => Promise<void>
  resetProgressForTests: () => void
}

const initialPersisted = readPersisted()

function clearSuccessTimer(): void {
  if (successTimer !== null) {
    window.clearTimeout(successTimer)
    successTimer = null
  }
}

export const useTutorialStore = create<TutorialStoreState>((set, get) => ({
  active: false,
  mode: 'full',
  entry: 'first-launch',
  moduleId: null,
  stepIndex: 0,
  stepSuccess: false,
  showWelcome: false,
  showCompletionChoice: false,
  welcomed: initialPersisted.welcomed,
  completedModules: initialPersisted.completedModules,
  ocrBusy: false,
  ocrProgress: null,
  ocrError: '',
  signalSeq: {},

  maybePromptWelcome: (dataIsEmpty) => {
    const state = get()
    if (dataIsEmpty && !state.welcomed && !state.active) {
      set({ showWelcome: true })
    }
  },

  dismissWelcome: () => {
    const completedModules = get().completedModules
    writePersisted({ welcomed: true, completedModules })
    set({ welcomed: true, showWelcome: false })
  },

  startFullTour: async (entry) => {
    clearSuccessTimer()
    const completedModules = get().completedModules
    writePersisted({ welcomed: true, completedModules })
    await useAppStore.getState().enterTutorialSandbox(createTutorialData())
    set({
      active: true,
      mode: 'full',
      entry,
      moduleId: MODULE_ORDER[0],
      stepIndex: 0,
      stepSuccess: false,
      showWelcome: false,
      showCompletionChoice: false,
      welcomed: true,
      ocrBusy: false,
      ocrProgress: null,
      ocrError: '',
      signalSeq: {}
    })
  },

  startModule: async (moduleId) => {
    clearSuccessTimer()
    await useAppStore.getState().enterTutorialSandbox(createTutorialData())
    set({
      active: true,
      mode: 'single',
      entry: 'settings',
      moduleId,
      stepIndex: 0,
      stepSuccess: false,
      showWelcome: false,
      showCompletionChoice: false,
      ocrBusy: false,
      ocrProgress: null,
      ocrError: '',
      signalSeq: {}
    })
  },

  advanceStep: () => {
    clearSuccessTimer()
    const state = get()
    if (!state.active || !state.moduleId) return
    const mod = getModule(state.moduleId)
    if (!mod) {
      state.exitTutorial(false)
      return
    }
    if (state.stepIndex + 1 < mod.steps.length) {
      set({
        stepIndex: state.stepIndex + 1,
        stepSuccess: false,
        ocrError: ''
      })
      return
    }

    const completedModules = state.completedModules.includes(mod.id)
      ? state.completedModules
      : [...state.completedModules, mod.id]
    writePersisted({ welcomed: true, completedModules })

    if (state.mode === 'full') {
      const currentIdx = MODULE_ORDER.indexOf(mod.id)
      const nextModuleId = MODULE_ORDER[currentIdx + 1]
      if (mod.id === 'goals') {
        useAppStore.getState().closeGoal()
        useAppStore.getState().setNowGoalsStackOpen(false)
      }
      if (nextModuleId) {
        set({
          completedModules,
          welcomed: true,
          moduleId: nextModuleId,
          stepIndex: 0,
          stepSuccess: false,
          ocrError: ''
        })
        return
      }
      if (state.entry === 'first-launch') {
        useAppStore.getState().closeGoal()
        useAppStore.getState().setNowGoalsStackOpen(false)
        set({
          completedModules,
          welcomed: true,
          active: false,
          stepSuccess: false,
          showCompletionChoice: true
        })
        return
      }
    }

    set({ completedModules, welcomed: true })
    get().exitTutorial(false)
  },

  triggerStepSuccess: () => {
    const state = get()
    if (!state.active || state.stepSuccess) return
    set({ stepSuccess: true })
    clearSuccessTimer()
    successTimer = window.setTimeout(() => {
      successTimer = null
      get().advanceStep()
    }, 380)
  },

  exitTutorial: (keepFixture = false) => {
    clearSuccessTimer()
    set({
      active: false,
      moduleId: null,
      stepIndex: 0,
      stepSuccess: false,
      showWelcome: false,
      showCompletionChoice: false,
      ocrBusy: false,
      ocrProgress: null,
      ocrError: '',
      signalSeq: {}
    })
    useAppStore.getState().exitTutorialSandbox(keepFixture)
  },

  signal: (name) => {
    if (!get().active) return
    set((s) => ({
      signalSeq: { ...s.signalSeq, [name]: (s.signalSeq[name] ?? 0) + 1 }
    }))
  },

  registerSampleOcrRunner: (runner) => {
    sampleOcrRunner = runner
  },

  setOcrState: (patch) => {
    set(patch)
  },

  runSampleOcr: async (fallbackOnly = false) => {
    if (!sampleOcrRunner) {
      set({ ocrError: '课表页面尚未就绪，请稍后再试。' })
      return
    }
    set({ ocrBusy: true, ocrProgress: fallbackOnly ? 1 : 0, ocrError: '' })
    try {
      await sampleOcrRunner(fallbackOnly)
    } catch (error) {
      set({ ocrError: error instanceof Error ? error.message : '离线识图失败，可直接预览校对结果。' })
    } finally {
      set({ ocrBusy: false, ocrProgress: null })
    }
  },

  resetProgressForTests: () => {
    clearSuccessTimer()
    try {
      globalThis.window?.localStorage.removeItem(TUTORIAL_STORAGE_KEY)
    } catch {
      // ignore
    }
    set({
      active: false,
      mode: 'full',
      entry: 'first-launch',
      moduleId: null,
      stepIndex: 0,
      stepSuccess: false,
      showWelcome: false,
      showCompletionChoice: false,
      welcomed: false,
      completedModules: [],
      ocrBusy: false,
      ocrProgress: null,
      ocrError: '',
      signalSeq: {}
    })
  }
}))

export function getActiveTutorialStep(state: Pick<TutorialStoreState, 'active' | 'moduleId' | 'stepIndex'>): {
  module: TutorialModule
  step: TutorialStep
  stepCount: number
  isLastModule: boolean
} | null {
  if (!state.active || !state.moduleId) return null
  const mod = getModule(state.moduleId)
  if (!mod) return null
  const step = mod.steps[state.stepIndex]
  if (!step) return null
  return {
    module: mod,
    step,
    stepCount: mod.steps.length,
    isLastModule: MODULE_ORDER.indexOf(mod.id) === MODULE_ORDER.length - 1
  }
}
