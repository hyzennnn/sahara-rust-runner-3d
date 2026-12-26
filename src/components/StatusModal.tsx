import type { GamePhase, RunStats } from '../game/rules';

interface StatusModalProps {
  phase: Extract<GamePhase, 'paused' | 'gameover'>;
  stats: RunStats;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export function StatusModal({ phase, stats, onResume, onRestart, onTitle }: StatusModalProps) {
  const isPause = phase === 'paused';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="status-modal-title"
        className="wasteland-plate w-full max-w-md p-6 sm:p-8 text-center"
      >
        <h2
          id="status-modal-title"
          className={`font-display text-5xl font-extrabold tracking-[0.12em] uppercase hud-text-shadow ${
            isPause ? 'text-amber-300' : 'text-red-400'
          }`}
        >
          {isPause ? 'Race Paused' : 'Wrecked'}
        </h2>
        <p className="mt-1 text-xs font-medium tracking-[0.16em] uppercase text-amber-100/75">
          {isPause ? 'Catch your breath on the Sahara highway' : 'Hull integrity depleted'}
        </p>

        {/* Key run metrics */}
        <div className="mt-6 grid grid-cols-3 gap-3 border-y border-amber-200/20 py-4">
          <div>
            <div className="text-[10px] font-semibold tracking-[0.18em] uppercase text-amber-300/80">
              Score
            </div>
            <div className="mt-1 font-hud-mono text-2xl font-bold text-amber-50">
              {Math.round(stats.score).toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold tracking-[0.18em] uppercase text-amber-300/80">
              Distance
            </div>
            <div className="mt-1 font-hud-mono text-2xl font-bold text-amber-50">
              {Math.round(stats.distanceMeters)}m
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold tracking-[0.18em] uppercase text-amber-300/80">
              Best
            </div>
            <div className="mt-1 font-hud-mono text-2xl font-bold text-amber-300">
              {stats.bestScore.toLocaleString()}
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-center gap-5 text-xs font-medium text-amber-100/80">
          <span>Top Speed {stats.topSpeedKmh} km/h</span>
          <span aria-hidden="true">&middot;</span>
          <span>Jumps {stats.jumps}</span>
          <span aria-hidden="true">&middot;</span>
          <span>Near Misses {stats.nearMisses}</span>
        </div>

        <div className="mt-7 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
          {isPause ? (
            <button
              type="button"
              onClick={onResume}
              className="wasteland-btn-primary px-7 py-3 text-base font-display font-extrabold tracking-[0.14em] uppercase cursor-pointer whitespace-nowrap"
            >
              Resume
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="wasteland-btn-primary px-7 py-3 text-base font-display font-extrabold tracking-[0.14em] uppercase cursor-pointer whitespace-nowrap"
            >
              Play Again
            </button>
          )}

          {isPause && (
            <button
              type="button"
              onClick={onRestart}
              className="wasteland-btn-secondary px-5 py-3 text-sm font-semibold tracking-[0.12em] uppercase cursor-pointer whitespace-nowrap"
            >
              Restart
            </button>
          )}

          <button
            type="button"
            data-testid={isPause ? 'pause-garage' : 'gameover-garage'}
            onClick={onTitle}
            className="wasteland-btn-secondary px-5 py-3 text-sm font-semibold tracking-[0.12em] uppercase cursor-pointer whitespace-nowrap"
          >
            Garage
          </button>
        </div>
      </div>
    </div>
  );
}
