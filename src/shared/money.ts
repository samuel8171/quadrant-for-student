/**
 * 时间即金钱领域层 Barrel 出口。
 * 按职责拆分为 config / pricing / settlement / lifecycle / stats 五个单向分层子模块，
 * 保持外部全部 `shared/money` 导入路径与公共签名向后兼容。
 */
export {
  DEFAULT_MONEY_CONFIG,
  LEDGER_WINDOW_DAYS,
  applyMoneyQuotaChange,
  applyPendingMoneyConfig,
  type MoneyQuotaPatch
} from './money/config'

export {
  consumptionDeltaLT,
  costOfEntry,
  dayLimitOf,
  isEventBilledOn,
  isFreeUnplannedSettlement,
  leisureDelta,
  nightMinutesOf,
  previousLatePhone,
  quadrantCostOf,
  quadrantEntryOf,
  restDayCost
} from './money/pricing'

export {
  composeReviewText,
  currentQuota,
  latestSettledWeek,
  penaltyTierOf,
  settleDay,
  settleWeek,
  weekSummaryLines
} from './money/settlement'

export {
  abandonExpiredDays,
  canBillCommitmentOnDate,
  ensureLedgerDays,
  ensureWeekRollover,
  openNightsBefore,
  pendingDays
} from './money/lifecycle'

export {
  collectExcludedPlannedIds,
  estimateWeekEventCostTC,
  selectDayPlanBudget,
  selectMoneyStats,
  type DayPlanBudget,
  type MoneyStats
} from './money/stats'
