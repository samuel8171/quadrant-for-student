import { commitmentRange } from '../../../shared/commitments'
import { addDays, dateKey, mondayOf } from '../../../shared/dateKey'
import { DEFAULT_MONEY_CONFIG } from '../../../shared/money'
import { WEEK_COLORS, type AppData } from '../../../shared/types'

export const TUTORIAL_PHOTO_ID = 'tutorial-photo-cet6'
export const TUTORIAL_EVENT_HW_ID = 'tut-ev-hw'
export const TUTORIAL_EVENT_CET1_ID = 'tut-ev-cet1'
export const TUTORIAL_EVENT_CET2_ID = 'tut-ev-cet2'
export const TUTORIAL_EVENT_DESK_ID = 'tut-ev-desk'
export const TUTORIAL_EVENT_LAB_ID = 'tut-ev-lab'
export const TUTORIAL_PRESET_MATH_ID = 'tut-preset-math'
export const TUTORIAL_COMMITMENT_ID = 'tut-cm-1'
export const TUTORIAL_GOAL_ID = 'tut-goal-1'
export const TUTORIAL_SUBTASK_ID = 'tut-sub-2'
export const TUTORIAL_SUBTASK_LOCKED_ID = 'tut-sub-3'
export const TUTORIAL_TERM_ID = 'tut-term-1'
export const TUTORIAL_NOTE_ID = 'tut-note-1'
export const TUTORIAL_CONFLICT_START_MIN = 8 * 60 + 30

export const SAMPLE_OCR_FALLBACK_ROWS = [
  { weekday: 1, firstPeriod: 3, lastPeriod: 4, title: '体育一专项 1' },
  { weekday: 2, firstPeriod: 7, lastPeriod: 8, title: '大学物理A2' },
  { weekday: 3, firstPeriod: 5, lastPeriod: 6, title: '有机化学C1' },
  { weekday: 5, firstPeriod: 3, lastPeriod: 4, title: '大学物理A2' },
  { weekday: 5, firstPeriod: 5, lastPeriod: 6, title: '有机化学C1' }
] as const

const STANDARD_PERIODS = [
  { number: 1, startMin: 8 * 60, endMin: 8 * 60 + 45 },
  { number: 2, startMin: 8 * 60 + 50, endMin: 9 * 60 + 35 },
  { number: 3, startMin: 10 * 60 + 5, endMin: 10 * 60 + 50 },
  { number: 4, startMin: 10 * 60 + 55, endMin: 11 * 60 + 40 },
  { number: 5, startMin: 13 * 60 + 30, endMin: 14 * 60 + 15 },
  { number: 6, startMin: 14 * 60 + 20, endMin: 15 * 60 + 5 },
  { number: 7, startMin: 15 * 60 + 35, endMin: 16 * 60 + 20 },
  { number: 8, startMin: 16 * 60 + 25, endMin: 17 * 60 + 10 },
  { number: 9, startMin: 18 * 60, endMin: 18 * 60 + 45 },
  { number: 10, startMin: 18 * 60 + 55, endMin: 19 * 60 + 40 },
  { number: 11, startMin: 19 * 60 + 50, endMin: 20 * 60 + 35 }
]

export function createTutorialData(now: Date = new Date()): AppData {
  const iso = now.toISOString()
  const today = dateKey(now)
  const yesterdayDate = addDays(now, -1)
  const yesterday = dateKey(yesterdayDate)
  const twoDaysAgo = dateKey(addDays(now, -2))
  const tomorrowDate = addDays(now, 1)
  const tomorrow = dateKey(tomorrowDate)
  const tomorrowWeekday = tomorrowDate.getDay() === 0 ? 7 : tomorrowDate.getDay()
  const thisMonday = mondayOf(now)
  const lastWeekStart = dateKey(addDays(thisMonday, -7))
  const lastWeekEnd = dateKey(addDays(thisMonday, -1))
  const termFirstMonday = dateKey(addDays(thisMonday, -15 * 7))
  const range = commitmentRange('week', tomorrow) ?? { startDate: tomorrow, endDate: tomorrow }
  const allWeeks = Array.from({ length: 20 }, (_, i) => i + 1)

  return {
    version: 3,
    weekCounterOffset: 0,
    goals: [
      {
        id: TUTORIAL_GOAL_ID,
        title: '准备期末与六级',
        type: 'long',
        done: false,
        remark: '结合四象限与周计划稳步推进考前复习。',
        groupTitles: ['考前冲刺', '真题模考'],
        subtasks: [
          {
            id: 'tut-sub-1',
            title: '整理高数重点公式笔记',
            done: true,
            group: 1,
            remark: '已整理第 1–5 章',
            order: 0
          },
          {
            id: TUTORIAL_SUBTASK_ID,
            title: '背完六级高频核心词',
            done: false,
            group: 1,
            remark: '点击左侧方框体验进度实时推进',
            order: 1
          },
          {
            id: TUTORIAL_SUBTASK_LOCKED_ID,
            title: '完成三套历年真题',
            done: false,
            group: 2,
            remark: '',
            order: 0
          }
        ],
        order: 0,
        createdAt: iso
      }
    ],
    events: [
      {
        id: TUTORIAL_EVENT_HW_ID,
        text: '明晚交高数作业',
        remark: '习题册第 3 章，已附公式参考卡片',
        quadrant: 1,
        x: 3.5,
        y: 5.5,
        width: 8,
        photos: [TUTORIAL_PHOTO_ID],
        createdAt: iso
      },
      {
        id: TUTORIAL_EVENT_CET1_ID,
        text: '背英语六级高频词',
        remark: '把这张拖到另一张六级卡片上悬停约 0.4 秒可叠放成组',
        quadrant: 2,
        x: -11.5,
        y: 5.5,
        width: 8.5,
        createdAt: iso
      },
      {
        id: TUTORIAL_EVENT_CET2_ID,
        text: '做一套六级真题',
        remark: '模拟考试计时',
        quadrant: 2,
        x: -11.5,
        y: 2.0,
        width: 8,
        createdAt: iso
      },
      {
        id: TUTORIAL_EVENT_DESK_ID,
        text: '整理电脑桌面',
        remark: '有空时顺手归档课件',
        quadrant: 4,
        x: 3.5,
        y: -4.0,
        width: 7,
        createdAt: iso
      },
      {
        id: TUTORIAL_EVENT_LAB_ID,
        text: '完成大物实验报告',
        remark: '已绑定为本周待排事项',
        quadrant: 1,
        x: 3.5,
        y: 2.0,
        width: 8.5,
        createdAt: iso
      }
    ],
    eventGroups: [],
    weekPresets: [
      {
        id: TUTORIAL_PRESET_MATH_ID,
        title: '高数自习',
        color: WEEK_COLORS[0],
        quadrant: 2,
        durationMin: 90,
        remark: '刷课后习题',
        createdAt: iso
      },
      {
        id: 'tut-preset-eng',
        title: '英语听力',
        color: WEEK_COLORS[1],
        quadrant: 2,
        durationMin: 30,
        remark: '精听一组长对话',
        createdAt: iso
      },
      {
        id: 'tut-preset-run',
        title: '操场夜跑',
        color: WEEK_COLORS[2],
        quadrant: 4,
        durationMin: 45,
        remark: '放松充电',
        createdAt: iso
      }
    ],
    weekEvents: [
      {
        id: 'tut-we-today-1',
        date: today,
        title: '复习线性代数',
        color: WEEK_COLORS[0],
        quadrant: 2,
        startMin: 14 * 60,
        endMin: 15 * 60 + 30,
        remark: '特征值与相似矩阵',
        showInQuadrant: false,
        createdAt: iso
      },
      {
        id: 'tut-we-today-2',
        date: today,
        title: '整理实验数据',
        color: WEEK_COLORS[3],
        quadrant: 1,
        startMin: 19 * 60,
        endMin: 20 * 60,
        remark: '准备明日报告',
        showInQuadrant: false,
        createdAt: iso
      },
      {
        id: 'tut-we-yest-1',
        date: yesterday,
        title: '高数习题课',
        color: WEEK_COLORS[0],
        quadrant: 2,
        startMin: 9 * 60,
        endMin: 10 * 60 + 30,
        remark: '',
        showInQuadrant: false,
        createdAt: iso
      },
      {
        id: 'tut-we-yest-2',
        date: yesterday,
        title: '六级核心词背诵',
        color: WEEK_COLORS[1],
        quadrant: 2,
        startMin: 19 * 60,
        endMin: 19 * 60 + 45,
        remark: '',
        showInQuadrant: false,
        createdAt: iso
      }
    ],
    timetable: {
      activeTermId: TUTORIAL_TERM_ID,
      terms: [
        {
          id: TUTORIAL_TERM_ID,
          name: '2026-2027 第1学期',
          firstMonday: termFirstMonday,
          weekCount: 20,
          timeZone: 'Asia/Shanghai',
          periods: STANDARD_PERIODS
        }
      ],
      courses: [
        {
          id: 'tut-course-1',
          termId: TUTORIAL_TERM_ID,
          title: '高等数学（示例课）',
          color: WEEK_COLORS[0],
          location: '综合教学2号楼',
          remark: '示例课程，用于演示单次调课/停课与自动撞课检测',
          weekday: tomorrowWeekday,
          weeks: allWeeks,
          timing: { kind: 'periods', firstPeriod: 1, lastPeriod: 2 }
        }
      ],
      overrides: []
    },
    commitments: [
      {
        id: TUTORIAL_COMMITMENT_ID,
        quadrantEventId: TUTORIAL_EVENT_LAB_ID,
        title: '完成大物实验报告',
        quadrant: 1,
        scope: 'week',
        startDate: range.startDate,
        endDate: range.endDate,
        timeZone: 'Asia/Shanghai',
        durationMin: 60,
        createdAt: iso
      }
    ],
    notes: [
      {
        id: TUTORIAL_NOTE_ID,
        title: '周三前提交英语口语录音',
        body: '记得检查麦克风音量与文件命名格式',
        dueDate: tomorrow,
        dueTimeMin: 18 * 60,
        pinned: false,
        starred: false,
        done: false,
        createdAt: iso,
        updatedAt: iso
      },
      {
        id: 'tut-note-2',
        title: '背 30 个专业核心词汇',
        body: '利用午休碎片时间刷一遍',
        dueDate: today,
        repeatRule: {
          freq: 'weekly',
          interval: 1,
          weekdays: [1, 3, 5],
          label: '每周一、三、五'
        },
        pinned: false,
        starred: true,
        done: false,
        createdAt: iso,
        updatedAt: iso
      }
    ],
    money: {
      enabled: true,
      enabledAt: twoDaysAgo,
      config: { ...DEFAULT_MONEY_CONFIG },
      days: [
        {
          date: twoDaysAgo,
          settledAt: iso,
          entries: [
            {
              id: 'tut-le-1',
              kind: 'planned',
              sourceId: null,
              title: '刷完一套六级听力',
              quadrant: 2,
              plannedMin: 45,
              actualMin: 45,
              done: true,
              nightMin: 0,
              costTC: 30,
              deltaLT: 5
            }
          ],
          videoMin: 0,
          gameMin: 0,
          latePhone: false,
          dayLimit: 80,
          spentTC: 30,
          overdraft: 0,
          deltaLT: 5,
          nightPending: false,
          isRestDay: false
        },
        {
          date: yesterday,
          settledAt: null,
          entries: [],
          videoMin: 0,
          gameMin: 0,
          latePhone: false,
          dayLimit: 80,
          spentTC: 0,
          overdraft: 0,
          deltaLT: 0,
          nightPending: false,
          isRestDay: false
        }
      ],
      weeks: [
        {
          weekStart: lastWeekStart,
          weekEnd: lastWeekEnd,
          weekTC: DEFAULT_MONEY_CONFIG.weeklyTC,
          spentTC: 340,
          weekOver: 0,
          plannedMin: 1260,
          actualMin: 1220,
          doneCount: 11,
          missCount: 1,
          unplannedCount: 2,
          unplannedMin: 90,
          nightMin: 20,
          overLimitDays: 0,
          penaltyTier: 0,
          nextWeekTC: DEFAULT_MONEY_CONFIG.weeklyTC,
          nextWeekLT: DEFAULT_MONEY_CONFIG.weeklyLT,
          notes: ['上周执行稳定，无超支惩罚']
        }
      ]
    }
  }
}
