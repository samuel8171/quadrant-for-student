import { useEffect } from 'react'
import { Target } from 'lucide-react'
import GoalsPage from '../../pages/GoalsPage'
import { useAppStore } from '../../state/appStore'

export interface NowGoalsSectionProps {
  active?: boolean
  isMobile?: boolean
  onOpenAllMobile?: () => void
}

/**
 * Bottom Goals section on the Now page:
 * - Desktop: full expanded `<GoalsPage embedded active={active} />`
 * - Mobile: compact preview card (active counts + top goals) that opens the full Goals `PageStack`
 */
export function NowGoalsSection({
  active = true,
  isMobile = false,
  onOpenAllMobile
}: NowGoalsSectionProps): JSX.Element {
  const activeGoalId = useAppStore((s) => s.activeGoalId)
  const setNowGoalsStackOpen = useAppStore((s) => s.setNowGoalsStackOpen)

  // If a goal detail is opened on mobile (e.g. from preview or tutorial), auto-open the PageStack
  useEffect(() => {
    if (isMobile && activeGoalId) {
      setNowGoalsStackOpen(true)
    }
  }, [isMobile, activeGoalId, setNowGoalsStackOpen])

  if (isMobile) {
    return (
      <section className="now-goals-section now-goals-section--mobile" aria-label="目标概览">
        <GoalsPage
          embedded
          compact
          active={active}
          onOpenAll={onOpenAllMobile ?? (() => setNowGoalsStackOpen(true))}
        />
      </section>
    )
  }

  return (
    <section className="now-goals-section" aria-label="长期与短期目标">
      <div className="now-section-heading">
        <Target size={16} aria-hidden="true" />
        <h2>目标</h2>
      </div>
      <GoalsPage embedded active={active} />
    </section>
  )
}

export default NowGoalsSection
