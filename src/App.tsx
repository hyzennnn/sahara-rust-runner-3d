/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { HudOverlay } from './components/HudOverlay';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay, type TitleMenuView } from './components/TitleOverlay';
import { DesertRaceEngine, type HudLiveRefs } from './game/engine';
import {
  createInitialStats,
  type CameraMode,
  type GamePhase,
  type GraphicsQuality,
  type InputState,
  type PaintId,
  type RunStats,
  type VehicleId,
  type WeatherMode,
} from './game/rules';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DesertRaceEngine | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const liveRefs = useRef<HudLiveRefs>({
    speedEl: null,
    gearEl: null,
    nitroBarEl: null,
    nitroGhostEl: null,
    nitroPctEl: null,
    scoreEl: null,
    distEl: null,
    fpsEl: null,
    speedArcEl: null,
  });

  const [phase, setPhase] = useState<GamePhase>('title');
  const [menuView, setMenuView] = useState<TitleMenuView>('menu');
  const [stats, setStats] = useState<RunStats>(() => createInitialStats(0));
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [selectedVehicle, setSelectedVehicle] = useState<VehicleId>('interceptor');
  const [selectedPaint, setSelectedPaint] = useState<PaintId>('rusted_orange');
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>('medium');
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [weatherMode, setWeatherMode] = useState<WeatherMode>('auto');
  const [weatherLabel, setWeatherLabel] = useState('Golden Sunset');
  const [sandstormWarning, setSandstormWarning] = useState(false);
  const [stormActive, setStormActive] = useState(false);
  const [banner, setBanner] = useState<{
    text: string;
    accent: 'amber' | 'cyan' | 'red';
    key: number;
  } | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const engine = new DesertRaceEngine(mount, {
      onPhaseChange: (nextPhase, snapshot) => {
        setPhase(nextPhase);
        setStats(snapshot);
        if (nextPhase !== 'playing') {
          setBanner(null);
        }
      },
      onStatsTick: (snapshot) => {
        setStats(snapshot);
      },
      onEventBanner: (text, accent) => {
        if (bannerTimerRef.current !== null) {
          window.clearTimeout(bannerTimerRef.current);
        }
        setBanner({ text, accent, key: Date.now() + Math.random() });
        bannerTimerRef.current = window.setTimeout(() => {
          setBanner(null);
        }, 1250);
      },
      onMusicChange: (enabled) => {
        setMusicEnabled(enabled);
      },
      onSfxChange: (enabled) => {
        setSfxEnabled(enabled);
      },
      onWeatherChange: (mode, label, warning, active) => {
        setWeatherMode(mode);
        setWeatherLabel(label);
        setSandstormWarning(warning);
        setStormActive(active);
      },
      onSelectionChange: (vehicleId, paintId) => {
        setSelectedVehicle(vehicleId);
        setSelectedPaint(paintId);
      },
      onCameraModeChange: (mode) => {
        setCameraMode(mode);
      },
      onGraphicsQualityChange: (quality) => {
        setGraphicsQuality(quality);
      },
    });
    engine.setHudRefs(liveRefs.current);
    engineRef.current = engine;

    return () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => {
    engineRef.current?.startRace();
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleTitle = useCallback(() => {
    setMenuView('garage');
    engineRef.current?.setGarageActive(true);
    engineRef.current?.returnToTitle();
  }, []);

  const handleSetMenuView = useCallback((view: TitleMenuView) => {
    setMenuView(view);
    engineRef.current?.setGarageActive(view === 'garage');
  }, []);

  const handleToggleMusic = useCallback(() => {
    engineRef.current?.toggleMusic();
  }, []);

  const handleToggleSfx = useCallback(() => {
    engineRef.current?.toggleSfx();
  }, []);

  const handleCycleWeather = useCallback(() => {
    engineRef.current?.cycleWeatherMode();
  }, []);

  const handleSetWeatherMode = useCallback((mode: WeatherMode) => {
    engineRef.current?.setWeatherMode(mode);
  }, []);

  const handleSetGraphicsQuality = useCallback((q: GraphicsQuality) => {
    engineRef.current?.setGraphicsQuality(q);
  }, []);

  const handleSetCameraMode = useCallback((m: CameraMode) => {
    engineRef.current?.setCameraMode(m);
  }, []);

  const handleCycleVehicle = useCallback((delta: number) => {
    engineRef.current?.cycleVehicle(delta);
  }, []);

  const handleSelectPaint = useCallback((paintId: PaintId) => {
    engineRef.current?.setPaint(paintId);
  }, []);

  const handleTouchControl = useCallback((key: keyof InputState, pressed: boolean) => {
    engineRef.current?.setTouchControl(key, pressed);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#21150f]">
      {/* Isolated WebGL canvas mount container (never re-rendered by HUD state changes) */}
      <div ref={mountRef} className="fixed inset-0 h-full w-full" />

      {phase === 'title' && (
        <TitleOverlay
          menuView={menuView}
          bestScore={stats.bestScore}
          musicEnabled={musicEnabled}
          sfxEnabled={sfxEnabled}
          selectedVehicle={selectedVehicle}
          selectedPaint={selectedPaint}
          graphicsQuality={graphicsQuality}
          cameraMode={cameraMode}
          weatherMode={weatherMode}
          onSetMenuView={handleSetMenuView}
          onStart={handleStart}
          onToggleMusic={handleToggleMusic}
          onToggleSfx={handleToggleSfx}
          onCycleVehicle={handleCycleVehicle}
          onSelectPaint={handleSelectPaint}
          onSetGraphicsQuality={handleSetGraphicsQuality}
          onSetCameraMode={handleSetCameraMode}
          onSetWeatherMode={handleSetWeatherMode}
        />
      )}

      {phase === 'playing' && (
        <HudOverlay
          stats={stats}
          musicEnabled={musicEnabled}
          sfxEnabled={sfxEnabled}
          weatherMode={weatherMode}
          weatherLabel={weatherLabel}
          sandstormWarning={sandstormWarning}
          stormActive={stormActive}
          banner={banner}
          liveRefs={liveRefs}
          onToggleMusic={handleToggleMusic}
          onToggleSfx={handleToggleSfx}
          onCycleWeather={handleCycleWeather}
          onTogglePause={handleTogglePause}
          onRestart={handleStart}
          onTouchControl={handleTouchControl}
        />
      )}

      {(phase === 'paused' || phase === 'gameover') && (
        <StatusModal
          phase={phase}
          stats={stats}
          onResume={handleTogglePause}
          onRestart={handleStart}
          onTitle={handleTitle}
        />
      )}
    </main>
  );
}
