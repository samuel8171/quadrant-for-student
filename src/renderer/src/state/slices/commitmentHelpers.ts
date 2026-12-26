import {
  commitmentDateMatches,
  isFutureCommitmentSlot,
  type Commitment
} from '../../../../shared/commitments'
import type { AppData, WeekEvent } from '../../../../shared/types'
import * as weekRules from '../../lib/weekRules'
import type { CommitmentSlot } from './types'

export function validCommitmentSlot(
  commitment: Commitment,
  slot: CommitmentSlot,
  now: Date
): boolean {
  return (
    !commitment.completion &&
    !commitment.canceledAt &&
    commitmentDateMatches(commitment, slot.date) &&
    Number.isSafeInteger(slot.startMin) &&
    Number.isSafeInteger(slot.endMin) &&
    slot.startMin >= weekRules.DAY_START_MIN &&
    slot.endMin <= weekRules.DAY_END_MIN &&
    slot.endMin - slot.startMin >= weekRules.MIN_DURATION_MIN &&
    weekRules.validateEventTimes(slot.startMin, slot.endMin) === null &&
    isFutureCommitmentSlot(commitment.timeZone, slot, now)
  )
}

export function writeCommitment(
  data: AppData,
  commitment: Commitment,
  weekEvents = data.weekEvents
): AppData {
  const commitments = data.commitments ?? []
  const exists = commitments.some((item) => item.id === commitment.id)
  return {
    ...data,
    version: 3,
    weekEvents,
    commitments: exists
      ? commitments.map((item) => (item.id === commitment.id ? commitment : item))
      : [...commitments, commitment]
  }
}

export function preservePastSchedule(
  events: WeekEvent[],
  commitment: Commitment,
  now: Date
): WeekEvent[] {
  return events.filter(
    (event) =>
      event.commitmentId !== commitment.id || !isFutureCommitmentSlot(commitment.timeZone, event, now)
  )
}
