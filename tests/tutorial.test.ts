import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { validAppData } from '../src/shared/appDataCodec'
import { dateKey } from '../src/shared/dateKey'
import { pendingDays } from '../src/shared/money'
import { overlappingCourses, teachingWeekAt } from '../src/shared/timetable'
import { addDays } from '../src/shared/dateKey'
import {
  TUTORIAL_COMMITMENT_ID,
  TUTORIAL_CONFLICT_START_MIN,
  TUTORIAL_GOAL_ID,
  TUTORIAL_NOTE_ID,
  TUTORIAL_SUBTASK_ID,
  TUTORIAL_SUBTASK_LOCKED_ID,
  createTutorialData
} from '../src/renderer/src/lib/tutorialFixtures'
import { canCheckSubtask, toggleSubtaskInGoal } from '../src/renderer/src/lib/goalRules'
import { TUTORIAL_MODULES, TUTORIAL_STORAGE_KEY, getActiveTutorialStep, useTutorialStore } from '../src/renderer/src/state/tutorialStore'
import { useAppStore } from '../src/renderer/src/state/appStore'
import type { AppData } from '../src/shared/types'

function installFakeWindow() {
  const storage = new Map<string, string>()
  const prevWindow = (globalThis as { window?: unknown }).window
  ;(globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => { storage.set(k, v) },
      removeItem: (k: string) => { storage.delete(k) }
    },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis)
  }
  return {
    storage,
    restore: () => {
      if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window
      else (globalThis as { window?: unknown }).window = prevWindow
    }
  }
}

describe('tutorialFixtures', () => {
  it('generates valid AppData even late at night (23:55) with week 16, pending settlement, and guaranteed conflict', () => {
    const lateNight = new Date('2026-12-22T23:55:00+08:00')
    const data = createTutorialData(lateNight)
    expect(validAppData(data)).toBe(true)

    const today = dateKey(lateNight)
    const tomorrow = dateKey(addDays(lateNight, 1))
    const term = data.timetable!.terms[0]
    expect(teachingWeekAt(term, today)).toBe(16)
    expect(pendingDays(data.money!, today)).toHaveLength(1)

    const conflictsAt0830 = overlappingCourses(data.timetable, tomorrow, TUTORIAL_CONFLICT_START_MIN, TUTORIAL_CONFLICT_START_MIN + 60)
    expect(conflictsAt0830.length).toBeGreaterThan(0)
    const conflictsAt1600 = overlappingCourses(data.timetable, tomorrow, 16 * 60, 17 * 60)
    expect(conflictsAt1600).toHaveLength(0)

    const cm = data.commitments!.find((c) => c.id === TUTORIAL_COMMITMENT_ID)
    expect(cm).toBeDefined()
    expect(tomorrow >= cm!.startDate && tomorrow <= cm!.endDate).toBe(true)

    // Verify tutorial goal lock/unlock progression
    const goal = data.goals.find((g) => g.id === TUTORIAL_GOAL_ID)!
    const lockedSub = goal.subtasks.find((s) => s.id === TUTORIAL_SUBTASK_LOCKED_ID)!
    expect(canCheckSubtask(goal, lockedSub)).toBe(false)
    const unlockedGoal = toggleSubtaskInGoal(goal, TUTORIAL_SUBTASK_ID)
    expect(canCheckSubtask(unlockedGoal, lockedSub)).toBe(true)
    // Verify tutorial notes fixtures
    expect(data.notes).toHaveLength(2)
    expect(data.notes![0].id).toBe(TUTORIAL_NOTE_ID)
    expect(data.notes![0].dueTimeMin).toBe(18 * 60)
    expect(data.notes![1].repeatRule?.weekdays).toEqual([1, 3, 5])
  })

  it('defines all 8 modules in 5-tab navigation order with now and notes steps', () => {
    expect(TUTORIAL_MODULES.map((m) => m.id)).toEqual([
      'now',
      'quadrant',
      'weekly-money',
      'timetable-ocr',
      'commitments',
      'goals',
      'notes',
      'review-appearance'
    ])
    const byId = (id: string) => TUTORIAL_MODULES.find((m) => m.id === id)!.steps.map((s) => s.id)
    expect(byId('now')).toEqual(['now-dashboard', 'now-pomodoro'])
    expect(byId('quadrant')).toEqual(['q-create', 'q-detail', 'q-group', 'q-list'])
    expect(byId('commitments')).toEqual(['cm-bind', 'cm-conflict'])
    expect(byId('goals')).toEqual(['goal-enter', 'goal-lock-check', 'goal-add-group'])
    expect(byId('notes')).toEqual(['notes-quick-add', 'notes-manage', 'notes-to-review'])

    const goalsMod = TUTORIAL_MODULES.find((m) => m.id === 'goals')!
    expect(goalsMod.summary).toContain('此刻')
    expect(goalsMod.steps[0].instruction).toContain('此刻')
    expect(goalsMod.steps[0].mobileInstruction).toBeTruthy()
    expect(goalsMod.steps[1].mobileInstruction).toContain('上方')
    expect(goalsMod.steps[1].mobileInstruction).toContain('下方')
    expect(goalsMod.steps[2].mobileInstruction).toContain('下方')
  })

  it('marks only the last module with isLastModule in getActiveTutorialStep', () => {
    for (let i = 0; i < TUTORIAL_MODULES.length; i += 1) {
      const mod = TUTORIAL_MODULES[i]
      const meta = getActiveTutorialStep({ active: true, moduleId: mod.id, stepIndex: mod.steps.length - 1 })
      expect(meta?.isLastModule).toBe(i === TUTORIAL_MODULES.length - 1)
    }
  })
})


describe('tutorialStore lifecycle & appStore sandbox restore', () => {
  let env: ReturnType<typeof installFakeWindow>

  beforeEach(() => {
    env = installFakeWindow()
    useTutorialStore.getState().resetProgressForTests()
  })

  afterEach(() => {
    useTutorialStore.getState().exitTutorial(false)
    useTutorialStore.getState().resetProgressForTests()
    env.restore()
  })

  it('restores real user data byte-for-byte after entering & exiting tutorial module from settings', async () => {
    const realData: AppData = {
      version: 3,
      goals: [{
        id: 'real-g1',
        title: '真实目标不要被污染',
        type: 'long',
        done: false,
        remark: '保留原样',
        groupTitles: ['阶段一'],
        subtasks: [],
        order: 0,
        createdAt: '2026-12-01T00:00:00.000Z'
      }],
      events: [],
      eventGroups: [],
      weekPresets: [],
      weekEvents: [],
      weekCounterOffset: 3
    }
    useAppStore.setState({ data: realData, loaded: true, storageNotice: '', page: 'mine' })
    const beforeJson = JSON.stringify(useAppStore.getState().data)

    await useTutorialStore.getState().startModule('quadrant')
    expect(useAppStore.getState().tutorialSandbox).toBe(true)
    expect(useAppStore.getState().data.goals[0]?.title).toBe('准备期末与六级')
    expect(useAppStore.getState().reviewEdit.completion).toBe(7)
    expect(useAppStore.getState().reviewEdit.quality).toBe(8)
    expect(useAppStore.getState().reviewEdit.stress).toBe(4)

    // Simulate user mutating tutorial sandbox data
    useAppStore.getState().addGoal('short', '教程里新建的临时目标')
    useAppStore.getState().applyEscalations()
    await useAppStore.getState().saveNow()

    useTutorialStore.getState().exitTutorial(false)
    expect(useAppStore.getState().tutorialSandbox).toBe(false)
    expect(JSON.stringify(useAppStore.getState().data)).toBe(beforeJson)
    expect(useAppStore.getState().storageNotice).toBe('')
  })

  it('tracks module completion, closes goals PageStack on leave/complete, and persists progress', async () => {
    await useTutorialStore.getState().startFullTour('first-launch')
    const totalSteps = TUTORIAL_MODULES.reduce((sum, m) => sum + m.steps.length, 0)
    for (let i = 0; i < totalSteps; i += 1) {
      const curState = useTutorialStore.getState()
      const meta = getActiveTutorialStep(curState)
      if (meta?.module.id === 'goals') {
        useAppStore.getState().openGoalsView(TUTORIAL_GOAL_ID)
      }
      useTutorialStore.getState().advanceStep()
      if (meta?.module.id === 'goals' && curState.stepIndex + 1 === meta.stepCount) {
        expect(useAppStore.getState().nowGoalsStackOpen).toBe(false)
        expect(useAppStore.getState().activeGoalId).toBeNull()
      }
    }
    expect(useTutorialStore.getState().showCompletionChoice).toBe(true)
    expect(useAppStore.getState().nowGoalsStackOpen).toBe(false)
    expect(useAppStore.getState().activeGoalId).toBeNull()
    expect(useTutorialStore.getState().completedModules).toHaveLength(TUTORIAL_MODULES.length)

    const persisted = JSON.parse(env.storage.get(TUTORIAL_STORAGE_KEY) || '{}')
    expect(persisted.welcomed).toBe(true)
    expect(persisted.completedModules).toHaveLength(TUTORIAL_MODULES.length)

    useTutorialStore.getState().exitTutorial(false)
    expect(useTutorialStore.getState().showCompletionChoice).toBe(false)

    // Starting single module from settings should exit directly without completion choice
    await useTutorialStore.getState().startModule('goals')
    const goalSteps = TUTORIAL_MODULES.find((m) => m.id === 'goals')!.steps.length
    expect(useTutorialStore.getState().active).toBe(true)
    for (let i = 0; i < goalSteps; i += 1) {
      useTutorialStore.getState().advanceStep()
    }
    expect(useTutorialStore.getState().active).toBe(false)
    expect(useTutorialStore.getState().showCompletionChoice).toBe(false)
  })
})
