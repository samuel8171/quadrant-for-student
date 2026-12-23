import { CheckCircle2, Play, RotateCcw, ShieldCheck } from 'lucide-react'
import { TUTORIAL_MODULES, useTutorialStore } from '../../state/tutorialStore'
import './tutorial.css'

export default function TutorialSettings({
  onCloseSettings
}: {
  onCloseSettings: () => void
}): JSX.Element {
  const completedModules = useTutorialStore((s) => s.completedModules)
  const startFullTour = useTutorialStore((s) => s.startFullTour)
  const startModule = useTutorialStore((s) => s.startModule)

  const handleFullTour = (): void => {
    onCloseSettings()
    void startFullTour('settings')
  }

  const handleModule = (id: (typeof TUTORIAL_MODULES)[number]['id']): void => {
    onCloseSettings()
    void startModule(id)
  }

  return (
    <div className="tutorial-settings">
      <div className="tutorial-summary-bar">
        <div>
          <h4>互动新手教程</h4>
          <p>已完成 {completedModules.length} / {TUTORIAL_MODULES.length} 个模块</p>
        </div>
        <button type="button" className="settings-reset settings-reset--primary settings-btn-inline" onClick={handleFullTour}>
          <Play size={14} aria-hidden="true" />
          从头完整体验
        </button>
      </div>

      <div className="tutorial-module-grid">
        {TUTORIAL_MODULES.map((mod) => {
          const done = completedModules.includes(mod.id)
          return (
            <article key={mod.id} className={`tutorial-module-card${done ? ' is-done' : ''}`}>
              <div className="tutorial-module-top">
                <div className="tutorial-module-title-row">
                  <strong>{mod.title}</strong>
                  {mod.featured && <span className="tutorial-pill is-featured">重点</span>}
                </div>
                <span className={`tutorial-pill${done ? ' is-done' : ''}`}>
                  {done ? <><CheckCircle2 size={12} aria-hidden="true" /> 已完成</> : '未体验'}
                </span>
              </div>
              <p>{mod.summary}</p>
              <div className="tutorial-module-foot">
                <small>{mod.duration} · {mod.steps.length} 步</small>
                <button
                  type="button"
                  className={`settings-reset settings-btn-inline tutorial-module-btn${done ? '' : ' settings-reset--primary'}`}
                  onClick={() => handleModule(mod.id)}
                >
                  {done ? <RotateCcw size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
                  {done ? '重新体验' : '开始体验'}
                </button>
              </div>
            </article>
          )
        })}
      </div>

      <div className="tutorial-safe-note" role="note">
        <ShieldCheck size={16} aria-hidden="true" />
        <span>教程模式使用独立示例数据，退出后自动恢复你的原有记录，不会影响任何真实数据。</span>
      </div>
    </div>
  )
}
