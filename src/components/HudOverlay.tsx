import type { MutableRefObject } from 'react';
import type { HudLiveRefs } from '../game/engine';
import type { InputState, RunStats, WeatherMode } from '../game/rules';

interface HudOverlayProps {
  stats: RunStats;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  weatherMode: WeatherMode;
  weatherLabel: string;
  sandstormWarning: boolean;
  stormActive: boolean;
  banner: { text: string; accent: 'amber' | 'cyan' | 'red'; key: number } | null;
  liveRefs: MutableRefObject<HudLiveRefs>;
  onToggleMusic: () => void;
  onToggleSfx: () => void;
  onCycleWeather: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onTouchControl: (key: keyof InputState, pressed: boolean) => void;
}

const WEATHER_MODE_NAMES: Record<WeatherMode, string> = {
  auto: 'Auto',
  clear: 'Clear',
  sandstorm: 'Sandstorm',
  night: 'Night',
};

export function HudOverlay({
  stats,
  musicEnabled,
  sfxEnabled,
  weatherMode,
  weatherLabel,
  sandstormWarning,
  stormActive,
  banner,
  liveRefs,
  onToggleMusic,
  onToggleSfx,
  onCycleWeather,
  onTogglePause,
  onRestart,
  onTouchControl,
}: HudOverlayProps) {
  const hullPlates = Array.from({ length: stats.maxHull }, (_, i) => i < stats.hull);

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-6">
      {/* Top Row: Score/Distance (left) + Weather/Audio/Hull (right) */}
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        {/* Cluster 1: Score & Distance */}
        <div className="wasteland-plate px-3 py-2 sm:px-5 sm:py-3 shrink-0">
          <div className="flex items-baseline gap-3 sm:gap-5">
            <div>
              <div className="text-[9px] sm:text-[10px] font-semibold tracking-[0.2em] uppercase text-amber-300/85">
                Score
              </div>
              <div
                ref={(el) => {
                  liveRefs.current.scoreEl = el;
                }}
                className="font-hud-mono text-xl sm:text-3xl font-bold leading-none text-amber-50 hud-text-shadow"
              >
                {Math.round(stats.score).toLocaleString()}
              </div>
            </div>
            <div className="border-l border-amber-200/20 pl-3 sm:pl-4">
              <div className="text-[9px] sm:text-[10px] font-semibold tracking-[0.2em] uppercase text-amber-300/85">
                Distance
              </div>
              <div
                ref={(el) => {
                  liveRefs.current.distEl = el;
                }}
                className="font-hud-mono text-lg sm:text-2xl font-bold leading-none text-amber-100"
              >
                {Math.round(stats.distanceMeters)} m
              </div>
            </div>
            {stats.combo > 1 && (
              <div className="hidden sm:block border-l border-amber-200/20 pl-4">
                <div className="text-[10px] font-semibold tracking-[0.2em] uppercase text-sky-300">
                  Chain
                </div>
                <div className="font-hud-mono text-xl font-bold leading-none text-sky-300">
                  x{stats.combo}
                </div>
              </div>
            )}
          </div>
          <div className="mt-1 flex items-center justify-between gap-4 text-[9px] sm:text-[10px] font-medium tracking-[0.14em] text-amber-100/65">
            <span>Best {stats.bestScore.toLocaleString()}</span>
            <span className="font-hud-mono text-amber-200/75" aria-label="Frames per second">
              <span
                ref={(el) => {
                  liveRefs.current.fpsEl = el;
                }}
                data-testid="fps-counter"
              >
                --
              </span>{' '}
              FPS
            </span>
          </div>
        </div>

        {/* Transient center-top stunt / sandstorm warning callout */}
        <div className="hidden md:flex flex-col items-center gap-1.5 mt-1">
          {banner && (
            <div
              key={banner.key}
              className={`px-4 py-1 font-display text-2xl font-extrabold tracking-[0.14em] uppercase hud-stroke ${
                banner.accent === 'red'
                  ? 'text-red-400'
                  : banner.accent === 'cyan'
                    ? 'text-sky-300'
                    : 'text-amber-300'
              }`}
            >
              {banner.text}
            </div>
          )}
          {(sandstormWarning || (stormActive && (weatherMode === 'auto' || weatherMode === 'sandstorm'))) && (
            <div className="wasteland-plate px-3.5 py-1 border-amber-400/80 text-[11px] font-bold tracking-[0.2em] uppercase text-amber-300">
              {sandstormWarning ? 'Sandstorm Approaching' : 'Sandstorm Active'}
            </div>
          )}
        </div>

        {/* Cluster 2: Weather, Music, SFX & Utility Controls + Hull Armor Sockets */}
        <div className="flex flex-col items-end gap-1.5 sm:gap-2 min-w-0">
          <div className="flex items-center justify-end gap-1 sm:gap-1.5 pointer-events-auto flex-nowrap">
            <button
              type="button"
              tabIndex={-1}
              data-testid="music-toggle"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMusic();
              }}
              aria-label={musicEnabled ? 'Disable music' : 'Enable music'}
              title="Toggle Music (M)"
              className={`wasteland-btn-secondary h-7 sm:h-9 px-1.5 sm:px-2.5 text-[9px] sm:text-[11px] font-bold tracking-[0.04em] sm:tracking-[0.12em] uppercase whitespace-nowrap cursor-pointer ${
                musicEnabled ? 'text-amber-100' : 'text-amber-100/45'
              }`}
            >
              Music: {musicEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              data-testid="sfx-toggle"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleSfx();
              }}
              aria-label={sfxEnabled ? 'Disable sound effects' : 'Enable sound effects'}
              title="Toggle Sound Effects"
              className={`wasteland-btn-secondary h-7 sm:h-9 px-1.5 sm:px-2.5 text-[9px] sm:text-[11px] font-bold tracking-[0.04em] sm:tracking-[0.12em] uppercase whitespace-nowrap cursor-pointer ${
                sfxEnabled ? 'text-amber-100' : 'text-amber-100/45'
              }`}
            >
              SFX: {sfxEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              aria-label="Restart race"
              title="Restart (R)"
              className="wasteland-btn-secondary flex h-7 w-7 sm:h-9 sm:w-9 items-center justify-center shrink-0 cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="h-3 w-3 sm:h-4 sm:w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <polyline points="3 3 3 8 8 8" />
              </svg>
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              aria-label="Pause race"
              title="Pause (P)"
              className="wasteland-btn-secondary flex h-7 w-7 sm:h-9 sm:w-9 items-center justify-center shrink-0 cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="h-3 w-3 sm:h-4 sm:w-4" fill="currentColor">
                <rect x="6" y="4" width="4" height="16" />
                <rect x="14" y="4" width="4" height="16" />
              </svg>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              tabIndex={-1}
              data-testid="weather-toggle"
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleWeather();
              }}
              aria-label={`Switch weather mode (currently ${WEATHER_MODE_NAMES[weatherMode]})`}
              title={`Current sky: ${weatherLabel}`}
              className="wasteland-btn-secondary pointer-events-auto h-7 sm:h-8 px-2.5 sm:px-3 text-[10px] sm:text-[11px] font-bold tracking-[0.1em] uppercase whitespace-nowrap text-amber-200 cursor-pointer"
            >
              Weather: {WEATHER_MODE_NAMES[weatherMode]}
            </button>

            <div className="wasteland-plate px-2.5 sm:px-3.5 py-1.5 sm:py-2 flex items-center gap-1.5 sm:gap-2.5" aria-label={`Hull ${stats.hull} of ${stats.maxHull}`}>
              <span className="hidden sm:inline text-[10px] font-semibold tracking-[0.2em] uppercase text-amber-300/85">
                Hull
              </span>
              <div className="flex items-center gap-1 sm:gap-1.5">
                {hullPlates.map((intact, idx) => (
                  <svg key={idx} viewBox="0 0 18 20" className="h-3.5 w-3.5 sm:h-4 sm:w-4">
                    <polygon
                      points="3,1 15,1 17,6 15,19 3,19 1,6"
                      fill={intact ? (stats.hull <= 1 ? '#ef4444' : '#f59e0b') : '#1c1410'}
                      stroke={intact ? '#fde68a' : '#574335'}
                      strokeWidth="1.8"
                    />
                    {intact && <line x1="5" y1="5" x2="13" y2="5" stroke="#fff7df" strokeOpacity="0.65" strokeWidth="1.4" />}
                  </svg>
                ))}
              </div>
            </div>
          </div>

          <div className="hidden sm:block text-[10px] font-medium tracking-[0.16em] uppercase text-amber-100/75 hud-text-shadow">
            {weatherLabel}
          </div>
        </div>
      </div>

      {/* Mobile-only sandstorm alert positioned below top bar */}
      {(sandstormWarning || (stormActive && (weatherMode === 'auto' || weatherMode === 'sandstorm'))) && (
        <div className="md:hidden self-center wasteland-plate px-3 py-1 text-[10px] font-bold tracking-[0.18em] uppercase text-amber-300">
          {sandstormWarning ? 'Sandstorm Approaching' : 'Sandstorm Active'}
        </div>
      )}

      {/* Bottom Row: Touch steer pad (small screens only) + Speedometer & Nitro cluster (right) */}
      <div className="flex items-end justify-between gap-2 sm:gap-4">
        {/* Compact touch controls shown only on coarse/narrow viewports */}
        <div className="flex md:hidden items-center gap-1.5 pointer-events-auto shrink-0">
          <button
            type="button"
            aria-label="Steer left"
            onPointerDown={() => onTouchControl('left', true)}
            onPointerUp={() => onTouchControl('left', false)}
            onPointerLeave={() => onTouchControl('left', false)}
            className="wasteland-btn-secondary h-12 w-12 flex items-center justify-center text-lg font-bold"
          >
            &larr;
          </button>
          <button
            type="button"
            aria-label="Steer right"
            onPointerDown={() => onTouchControl('right', true)}
            onPointerUp={() => onTouchControl('right', false)}
            onPointerLeave={() => onTouchControl('right', false)}
            className="wasteland-btn-secondary h-12 w-12 flex items-center justify-center text-lg font-bold"
          >
            &rarr;
          </button>
        </div>

        <div className="hidden md:block text-[11px] font-medium tracking-[0.14em] text-amber-100/75 hud-text-shadow">
          W/S Throttle &middot; A/D Steer &middot; Space Drift &middot; Shift Nitro &middot; C Camera
        </div>

        {/* Cluster 3: Speedometer + Gear + Nitro Bar */}
        <div className="flex flex-col md:flex-row items-end gap-2 sm:gap-3 min-w-0">
          {/* Mobile drive/nitro touch buttons stacked cleanly above speedometer */}
          <div className="flex md:hidden items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              aria-label="Nitro boost"
              onPointerDown={() => {
                onTouchControl('throttle', true);
                onTouchControl('nitro', true);
              }}
              onPointerUp={() => onTouchControl('nitro', false)}
              onPointerLeave={() => onTouchControl('nitro', false)}
              className="wasteland-btn-primary h-10 px-3.5 text-[11px] font-bold tracking-wider uppercase"
            >
              Nitro
            </button>
            <button
              type="button"
              aria-label="Accelerate"
              onPointerDown={() => onTouchControl('throttle', true)}
              onPointerUp={() => onTouchControl('throttle', false)}
              onPointerLeave={() => onTouchControl('throttle', false)}
              className="wasteland-btn-secondary h-10 px-3.5 text-[11px] font-bold tracking-wider uppercase"
            >
              Gas
            </button>
          </div>

          <div className="wasteland-plate px-3.5 py-2.5 sm:px-5 sm:py-3.5 min-w-[156px] sm:min-w-[248px]">
            <div className="flex items-center justify-between gap-2 sm:gap-3">
              {/* Angular curved SVG tachometer arc + speed numeral */}
              <div className="relative flex items-center gap-2 sm:gap-3">
                <svg viewBox="0 0 100 78" className="hidden sm:block h-14 w-20 shrink-0 -mr-1">
                  <circle
                    cx="50"
                    cy="48"
                    r="38"
                    fill="none"
                    stroke="rgba(255,214,154,0.18)"
                    strokeWidth="7"
                    strokeDasharray="166 240"
                    transform="rotate(145 50 48)"
                  />
                  <circle
                    ref={(el) => {
                      liveRefs.current.speedArcEl = el;
                    }}
                    cx="50"
                    cy="48"
                    r="38"
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth="7"
                    strokeDasharray="166 240"
                    strokeDashoffset="166"
                    transform="rotate(145 50 48)"
                  />
                  <text
                    x="50"
                    y="62"
                    textAnchor="middle"
                    fill="#fde68a"
                    fontFamily="'Chakra Petch', sans-serif"
                    fontSize="10"
                    fontWeight="700"
                    letterSpacing="2"
                  >
                    KM/H
                  </text>
                </svg>

                <div>
                  <div className="sm:hidden text-[9px] font-semibold tracking-[0.18em] uppercase text-amber-300/80">
                    KM/H
                  </div>
                  <div
                    ref={(el) => {
                      liveRefs.current.speedEl = el;
                    }}
                    className="font-hud-mono text-3xl sm:text-5xl font-bold leading-none text-amber-50 hud-text-shadow"
                  >
                    {stats.speedKmh}
                  </div>
                </div>
              </div>

              <div className="text-right">
                <div className="text-[10px] font-semibold tracking-[0.2em] uppercase text-amber-300/80">
                  Gear
                </div>
                <div
                  ref={(el) => {
                    liveRefs.current.gearEl = el;
                  }}
                  className="font-display text-2xl sm:text-3xl font-extrabold leading-none text-amber-400"
                >
                  {stats.gear === 0 ? 'R' : stats.gear}
                </div>
              </div>
            </div>

            {/* Nitro boost bar with delayed trailing drain bar */}
            <div className="mt-2.5">
              <div className="flex items-center justify-between text-[10px] font-semibold tracking-[0.18em] uppercase">
                <span className="text-sky-300">Nitro</span>
                <span
                  ref={(el) => {
                    liveRefs.current.nitroPctEl = el;
                  }}
                  className="font-hud-mono text-sky-100"
                >
                  {stats.nitro}%
                </span>
              </div>
              <div className="relative mt-1 h-2.5 w-full overflow-hidden bg-stone-950/90 border border-amber-200/20">
                <div
                  ref={(el) => {
                    liveRefs.current.nitroGhostEl = el;
                  }}
                  className="absolute inset-y-0 left-0 w-full origin-left bg-amber-300/45"
                  style={{ transform: `scaleX(${stats.nitro / 100})` }}
                />
                <div
                  ref={(el) => {
                    liveRefs.current.nitroBarEl = el;
                  }}
                  className="absolute inset-y-0 left-0 w-full origin-left bg-gradient-to-r from-amber-500 via-sky-400 to-cyan-200"
                  style={{ transform: `scaleX(${stats.nitro / 100})` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
