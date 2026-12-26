import MoneyIcon from '../MoneyIcon'
import { GAME_PRESETS, VIDEO_PRESETS, signed, toMinutes } from './settleModel'

interface LeisureSectionProps {
  videoMin: number
  gameMin: number
  videoCustom: boolean
  gameCustom: boolean
  videoDelta: number
  gameDelta: number
  onSelectVideo: (min: number) => void
  onSelectGame: (min: number) => void
  onSetVideoCustom: (custom: boolean) => void
  onSetGameCustom: (custom: boolean) => void
}

export default function LeisureSection({
  videoMin,
  gameMin,
  videoCustom,
  gameCustom,
  videoDelta,
  gameDelta,
  onSelectVideo,
  onSelectGame,
  onSetVideoCustom,
  onSetGameCustom
}: LeisureSectionProps): JSX.Element {
  return (
    <div className="settle-section">
      <div className="settle-section-head">
        <h3 className="settle-section-title">③ 今天的娱乐消费</h3>
        <span className="settle-section-meta">仅扣娱币，不扣时币</span>
      </div>
      <div className="settle-leisure-list">
        <div className="settle-leisure-item">
          <div className="settle-leisure-top">
            <span className="settle-leisure-label">刷视频</span>
            <span className="settle-row-cost">
              <MoneyIcon kind="lt" size={12} />
              <b className={videoDelta < 0 ? 'is-neg' : ''}>{signed(videoDelta)}</b> LT
            </span>
          </div>
          <div className="settle-pill-row">
            {VIDEO_PRESETS.map((preset) => {
              const active = !videoCustom && videoMin === preset.min
              return (
                <button
                  key={preset.min}
                  type="button"
                  className={`settle-pill${active ? ' is-active' : ''}`}
                  onClick={() => {
                    onSetVideoCustom(false)
                    onSelectVideo(preset.min)
                  }}
                >
                  {preset.label}
                </button>
              )
            })}
            <button
              type="button"
              className={`settle-pill${videoCustom ? ' is-active' : ''}`}
              onClick={() => onSetVideoCustom(true)}
            >
              自定义
            </button>
          </div>
          {videoCustom && (
            <div className="settle-custom-input">
              <input
                type="number"
                min={0}
                value={videoMin}
                aria-label="刷视频自定义分钟数"
                onChange={(e) => onSelectVideo(toMinutes(e.target.value))}
              />
              <span className="settle-unit">分钟</span>
            </div>
          )}
        </div>

        <div className="settle-leisure-item">
          <div className="settle-leisure-top">
            <span className="settle-leisure-label">打游戏</span>
            <span className="settle-row-cost">
              <MoneyIcon kind="lt" size={12} />
              <b className={gameDelta < 0 ? 'is-neg' : ''}>{signed(gameDelta)}</b> LT
            </span>
          </div>
          <div className="settle-pill-row">
            {GAME_PRESETS.map((preset) => {
              const active = !gameCustom && gameMin === preset.min
              return (
                <button
                  key={preset.min}
                  type="button"
                  className={`settle-pill${active ? ' is-active' : ''}`}
                  onClick={() => {
                    onSetGameCustom(false)
                    onSelectGame(preset.min)
                  }}
                >
                  {preset.label}
                </button>
              )
            })}
            <button
              type="button"
              className={`settle-pill${gameCustom ? ' is-active' : ''}`}
              onClick={() => onSetGameCustom(true)}
            >
              自定义
            </button>
          </div>
          {gameCustom && (
            <div className="settle-custom-input">
              <input
                type="number"
                min={0}
                value={gameMin}
                aria-label="打游戏自定义分钟数"
                onChange={(e) => onSelectGame(toMinutes(e.target.value))}
              />
              <span className="settle-unit">分钟</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
