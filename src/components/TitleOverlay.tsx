import { ChevronLeft, ChevronRight, Settings, Wrench } from 'lucide-react';
import {
  getPaintSpec,
  getVehicleSpec,
  PAINTS,
  VEHICLES,
  type CameraMode,
  type GraphicsQuality,
  type PaintId,
  type VehicleId,
  type WeatherMode,
} from '../game/rules';

export type TitleMenuView = 'menu' | 'garage' | 'settings';

interface TitleOverlayProps {
  menuView: TitleMenuView;
  bestScore: number;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  selectedVehicle: VehicleId;
  selectedPaint: PaintId;
  graphicsQuality: GraphicsQuality;
  cameraMode: CameraMode;
  weatherMode: WeatherMode;
  onSetMenuView: (view: TitleMenuView) => void;
  onStart: () => void;
  onToggleMusic: () => void;
  onToggleSfx: () => void;
  onCycleVehicle: (delta: number) => void;
  onSelectPaint: (id: PaintId) => void;
  onSetGraphicsQuality: (q: GraphicsQuality) => void;
  onSetCameraMode: (m: CameraMode) => void;
  onSetWeatherMode: (w: WeatherMode) => void;
}

function StatBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <div className="flex items-center justify-between text-[10px] font-semibold tracking-[0.14em] uppercase text-amber-200/85">
        <span className="truncate">{label}</span>
        <span className="font-hud-mono text-amber-100 ml-2">{value}</span>
      </div>
      <div className="h-1.5 w-full bg-black/55 border border-amber-200/25 overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-amber-600 via-amber-400 to-yellow-200 transition-all duration-300"
          style={{ width: `${Math.max(8, Math.min(100, value))}%` }}
        />
      </div>
    </div>
  );
}

const GFX_OPTIONS: { id: GraphicsQuality; label: string; hint: string }[] = [
  { id: 'low', label: 'Low', hint: 'Best FPS · No shadows' },
  { id: 'medium', label: 'Medium', hint: 'Balanced · PCF shadows' },
  { id: 'high', label: 'High', hint: 'Soft shadows · Full dust' },
];

const CAM_OPTIONS: { id: CameraMode; label: string }[] = [
  { id: 'chase', label: 'Chase' },
  { id: 'far', label: 'Far' },
  { id: 'hood', label: 'Hood' },
];

const WEATHER_OPTIONS: { id: WeatherMode; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'clear', label: 'Clear' },
  { id: 'sandstorm', label: 'Sandstorm' },
  { id: 'night', label: 'Night' },
];

export function TitleOverlay({
  menuView,
  bestScore,
  musicEnabled,
  sfxEnabled,
  selectedVehicle,
  selectedPaint,
  graphicsQuality,
  cameraMode,
  weatherMode,
  onSetMenuView,
  onStart,
  onToggleMusic,
  onToggleSfx,
  onCycleVehicle,
  onSelectPaint,
  onSetGraphicsQuality,
  onSetCameraMode,
  onSetWeatherMode,
}: TitleOverlayProps) {
  const vehicle = getVehicleSpec(selectedVehicle);
  const paint = getPaintSpec(selectedPaint);
  const vehicleIndex = Math.max(
    0,
    VEHICLES.findIndex((v) => v.id === selectedVehicle),
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 lg:p-8">
      {/* Top row: Rust Runner emblem (or BACK button inside Garage) + Best Score */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <svg
            viewBox="0 0 460 118"
            className="w-[210px] sm:w-[300px] lg:w-[340px] h-auto drop-shadow-[0_6px_18px_rgba(20,9,3,0.72)]"
            role="img"
            aria-label="Rust Runner"
          >
            <defs>
              <linearGradient id="rustMetal" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fff1d6" />
                <stop offset="48%" stopColor="#f5b04f" />
                <stop offset="100%" stopColor="#b84a14" />
              </linearGradient>
            </defs>
            <polygon
              points="4,86 436,86 420,104 4,104"
              fill="#1d120b"
              fillOpacity="0.9"
              stroke="#e59b43"
              strokeWidth="2"
            />
            <line x1="20" y1="95" x2="108" y2="95" stroke="#f59e0b" strokeWidth="3" />
            <text
              x="122"
              y="99"
              fill="#f4d29a"
              fontFamily="'Chakra Petch', sans-serif"
              fontSize="12"
              fontWeight="700"
              letterSpacing="5"
            >
              {menuView === 'garage' ? 'WASTELAND GARAGE' : 'SAHARA HIGHWAY'}
            </text>
            <text
              x="4"
              y="72"
              fill="url(#rustMetal)"
              stroke="#1b0e06"
              strokeWidth="7"
              paintOrder="stroke fill"
              fontFamily="'Barlow Condensed', sans-serif"
              fontSize="82"
              fontWeight="800"
              letterSpacing="4"
            >
              RUST RUNNER
            </text>
          </svg>

          {bestScore > 0 && (
            <div className="mt-1 sm:mt-2 flex items-baseline gap-2 hud-text-shadow text-amber-100/95">
              <span className="text-[10px] font-semibold tracking-[0.2em] uppercase text-amber-300/90">
                Best Score
              </span>
              <span className="font-hud-mono text-base sm:text-lg font-bold leading-none">
                {bestScore.toLocaleString()}
              </span>
            </div>
          )}
        </div>

        {/* Top-right context action: BACK button when in Garage */}
        {menuView === 'garage' && (
          <button
            type="button"
            data-testid="garage-back"
            onClick={(e) => {
              e.currentTarget.blur();
              onSetMenuView('menu');
            }}
            className="pointer-events-auto wasteland-btn-secondary px-4 h-10 flex items-center gap-1.5 text-xs font-bold tracking-[0.16em] uppercase whitespace-nowrap cursor-pointer text-amber-100"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2.5} />
            Back
          </button>
        )}
      </div>

      {/* ===== VIEW 1: CLEAN MINIMAL MAIN MENU ===== */}
      {menuView === 'menu' && (
        <div className="flex flex-col items-center gap-4 pb-2 sm:pb-4">
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 sm:gap-4">
            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onStart();
              }}
              className="wasteland-btn-primary px-12 sm:px-14 py-3.5 sm:py-4 text-xl sm:text-2xl font-display font-extrabold tracking-[0.18em] uppercase cursor-pointer whitespace-nowrap"
            >
              Play
            </button>

            <button
              type="button"
              data-testid="open-garage"
              onClick={(e) => {
                e.currentTarget.blur();
                onSetMenuView('garage');
              }}
              className="wasteland-btn-secondary px-5 sm:px-6 h-12 sm:h-14 flex items-center gap-2 text-xs sm:text-sm font-bold tracking-[0.16em] uppercase cursor-pointer whitespace-nowrap text-amber-100"
            >
              <Wrench className="h-4 w-4 text-amber-300" />
              Garage
            </button>

            <button
              type="button"
              data-testid="open-settings"
              onClick={(e) => {
                e.currentTarget.blur();
                onSetMenuView('settings');
              }}
              className="wasteland-btn-secondary px-5 sm:px-6 h-12 sm:h-14 flex items-center gap-2 text-xs sm:text-sm font-bold tracking-[0.16em] uppercase cursor-pointer whitespace-nowrap text-amber-100"
            >
              <Settings className="h-4 w-4 text-amber-300" />
              Settings
            </button>
          </div>

          <p className="hud-text-shadow text-[10px] sm:text-xs font-medium tracking-[0.14em] text-amber-100/85 text-center">
            {vehicle.name.toUpperCase()} &nbsp;&middot;&nbsp; WASD Drive &nbsp;&middot;&nbsp; Space Drift &nbsp;&middot;&nbsp; Shift Nitro &nbsp;&middot;&nbsp; C Camera
          </p>
        </div>
      )}

      {/* ===== VIEW 2: FULL 3D GARAGE SELECTOR ===== */}
      {menuView === 'garage' && (
        <div className="flex flex-col gap-2 w-full max-w-6xl mx-auto">
          <div className="pointer-events-auto wasteland-plate px-3.5 py-3 sm:px-5 sm:py-3.5 grid grid-cols-1 lg:grid-cols-[1.45fr_1fr_auto] gap-3 sm:gap-5 items-center">
            {/* Vehicle switcher */}
            <div className="flex items-center justify-between gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                data-testid="car-prev"
                aria-label="Previous vehicle"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCycleVehicle(-1);
                }}
                className="wasteland-btn-secondary h-10 w-10 sm:h-11 sm:w-11 shrink-0 flex items-center justify-center cursor-pointer text-amber-200 hover:text-amber-50"
              >
                <ChevronLeft className="h-5 w-5" strokeWidth={2.5} />
              </button>

              <div className="text-center min-w-0 flex-1">
                <div className="text-[10px] font-semibold tracking-[0.2em] uppercase text-amber-300/85">
                  Bay {vehicleIndex + 1} / {VEHICLES.length}
                </div>
                <div
                  data-testid="selected-car-name"
                  className="font-display text-2xl sm:text-[26px] xl:text-[28px] font-extrabold tracking-[0.07em] uppercase text-amber-50 leading-none mt-0.5 whitespace-nowrap"
                >
                  {vehicle.name}
                </div>
                <div className="text-[11px] font-medium tracking-[0.08em] text-amber-200/75 mt-1 truncate">
                  {vehicle.tagline}
                </div>
              </div>

              <button
                type="button"
                data-testid="car-next"
                aria-label="Next vehicle"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCycleVehicle(1);
                }}
                className="wasteland-btn-secondary h-10 w-10 sm:h-11 sm:w-11 shrink-0 flex items-center justify-center cursor-pointer text-amber-200 hover:text-amber-50"
              >
                <ChevronRight className="h-5 w-5" strokeWidth={2.5} />
              </button>
            </div>

            {/* Stat bars */}
            <div className="grid grid-cols-1 gap-1.5 sm:gap-2 border-y lg:border-y-0 lg:border-x border-amber-200/20 py-2.5 lg:py-0 lg:px-5">
              <StatBar label="Top Speed" value={vehicle.topSpeedStat} />
              <StatBar label="Acceleration" value={vehicle.accelStat} />
              <StatBar label="Handling" value={vehicle.handlingStat} />
            </div>

            {/* Paint swatches + Play CTA */}
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-3 sm:gap-4">
              <div className="flex flex-col gap-1">
                <div className="text-[10px] font-semibold tracking-[0.18em] uppercase text-amber-300/85">
                  Paint: <span className="text-amber-100">{paint.name}</span>
                </div>
                <div className="flex items-center gap-2">
                  {PAINTS.map((p) => {
                    const active = p.id === selectedPaint;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        data-testid={`paint-${p.id}`}
                        title={p.name}
                        aria-label={`Paint ${p.name}`}
                        aria-pressed={active}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onSelectPaint(p.id);
                        }}
                        className={`h-7 w-7 sm:h-8 sm:w-8 cursor-pointer transition-transform ${
                          active
                            ? 'ring-2 ring-amber-300 ring-offset-2 ring-offset-[#1c130d] scale-110'
                            : 'border border-amber-100/35 hover:scale-105 opacity-85 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: p.swatchHex }}
                      />
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                data-start="true"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onStart();
                }}
                className="wasteland-btn-primary px-6 sm:px-8 py-3 sm:py-3.5 text-base sm:text-lg font-display font-extrabold tracking-[0.14em] uppercase cursor-pointer whitespace-nowrap shrink-0"
              >
                Play
              </button>
            </div>
          </div>

          <p className="hud-text-shadow text-[10px] sm:text-xs font-medium tracking-[0.12em] text-amber-100/85 text-center truncate">
            A / D or Arrows Switch Car &nbsp;&middot;&nbsp; Enter Play &nbsp;&middot;&nbsp; Click Back for Main Menu
          </p>
        </div>
      )}

      {/* ===== VIEW 3: SETTINGS POPUP (Graphics / Camera / Weather / Audio) ===== */}
      {menuView === 'settings' && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-modal-title"
            className="wasteland-plate w-full max-w-lg p-5 sm:p-7 flex flex-col gap-5"
          >
            <div className="flex items-center justify-between border-b border-amber-200/20 pb-3">
              <div>
                <h2
                  id="settings-modal-title"
                  className="font-display text-3xl font-extrabold tracking-[0.12em] uppercase text-amber-300 leading-none"
                >
                  Settings
                </h2>
                <p className="text-[11px] font-medium tracking-[0.12em] uppercase text-amber-100/65 mt-1">
                  Graphics, Camera, Weather &amp; Audio
                </p>
              </div>
              <button
                type="button"
                data-testid="settings-back"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSetMenuView('menu');
                }}
                className="wasteland-btn-secondary px-3.5 h-9 flex items-center gap-1 text-xs font-bold tracking-[0.14em] uppercase cursor-pointer text-amber-100"
              >
                <ChevronLeft className="h-4 w-4" />
                Back
              </button>
            </div>

            {/* Graphics Quality */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold tracking-[0.18em] uppercase text-amber-200">
                  Graphics Quality
                </span>
                <span className="text-[10px] font-medium tracking-[0.08em] text-amber-100/65">
                  {GFX_OPTIONS.find((o) => o.id === graphicsQuality)?.hint}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {GFX_OPTIONS.map((opt) => {
                  const active = graphicsQuality === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`gfx-${opt.id}`}
                      aria-pressed={active}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSetGraphicsQuality(opt.id);
                      }}
                      className={`h-10 text-xs font-bold tracking-[0.14em] uppercase cursor-pointer ${
                        active
                          ? 'wasteland-btn-primary text-[#1b0e05]'
                          : 'wasteland-btn-secondary text-amber-100/80'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Camera Mode */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold tracking-[0.18em] uppercase text-amber-200">
                  Camera View
                </span>
                <span className="text-[10px] font-medium tracking-[0.08em] text-amber-100/65">
                  Press C during race to cycle
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {CAM_OPTIONS.map((opt) => {
                  const active = cameraMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`cam-${opt.id}`}
                      aria-pressed={active}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSetCameraMode(opt.id);
                      }}
                      className={`h-10 text-xs font-bold tracking-[0.14em] uppercase cursor-pointer ${
                        active
                          ? 'wasteland-btn-primary text-[#1b0e05]'
                          : 'wasteland-btn-secondary text-amber-100/80'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Default Weather */}
            <div className="flex flex-col gap-2">
              <span className="text-[11px] font-bold tracking-[0.18em] uppercase text-amber-200">
                Default Weather
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {WEATHER_OPTIONS.map((opt) => {
                  const active = weatherMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`weather-${opt.id}`}
                      aria-pressed={active}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSetWeatherMode(opt.id);
                      }}
                      className={`h-9 text-[11px] font-bold tracking-[0.12em] uppercase cursor-pointer ${
                        active
                          ? 'wasteland-btn-primary text-[#1b0e05]'
                          : 'wasteland-btn-secondary text-amber-100/80'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Audio */}
            <div className="flex flex-col gap-2">
              <span className="text-[11px] font-bold tracking-[0.18em] uppercase text-amber-200">
                Audio
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="settings-music"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleMusic();
                  }}
                  className={`wasteland-btn-secondary h-10 text-xs font-bold tracking-[0.14em] uppercase cursor-pointer ${
                    musicEnabled ? 'text-amber-100' : 'text-amber-100/45'
                  }`}
                >
                  Music: {musicEnabled ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  data-testid="settings-sfx"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleSfx();
                  }}
                  className={`wasteland-btn-secondary h-10 text-xs font-bold tracking-[0.14em] uppercase cursor-pointer ${
                    sfxEnabled ? 'text-amber-100' : 'text-amber-100/45'
                  }`}
                >
                  SFX: {sfxEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onSetMenuView('menu');
              }}
              className="wasteland-btn-primary w-full py-3 text-sm font-display font-extrabold tracking-[0.16em] uppercase cursor-pointer"
            >
              Back to Menu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
