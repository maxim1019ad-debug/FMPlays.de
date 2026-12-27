import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { attachKeyboard } from './controls/keyboard.ts';
import { attachPointerLook } from './controls/pointerLook.ts';
import { InputState } from './controls/inputState.ts';
import { createAiController } from './ai/aiController.ts';
import { createEuropaEngine, type EuropaEngine } from './game/engine.ts';
import { GameHud } from './hud/GameHud.tsx';
import { GameMenu } from './hud/GameMenu.tsx';
import { TouchControls } from './hud/TouchControls.tsx';
import { createStrategyModule, type StrategyModule } from './strategy/strategyMode.ts';
import { StrategyHud } from './strategy/strategyHud.tsx';
import { createMultiplayerModule, type MultiplayerModule } from './multiplayer/multiplayerModule.ts';
import { MultiplayerPanel } from './multiplayer/MultiplayerPanel.tsx';
import { MultiplayerStatus } from './multiplayer/MultiplayerStatus.tsx';
import { createRoomSession } from './multiplayer/roomService.ts';
import { EUROPA_TITLE, EUROPA_VERSION } from './shared/constants.ts';
import type { EuropaGameSnapshot } from './shared/types.ts';

const FALLBACK_SNAPSHOT: EuropaGameSnapshot = {
  version: EUROPA_VERSION,
  mode: 'walk',
  player: { x: 0, y: 0, z: 0, yaw: 0, moving: false },
  camera: { yaw: 0, pitch: 0, distance: 0 },
  region: { countryName: 'Deutschland', cityName: 'Magdeburg', nearCityName: null },
};

function detectTouch(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return coarse || (navigator.maxTouchPoints ?? 0) > 0;
}

/** Spielseite /europa: Canvas, Engine, HUD, Menü und Touch-Steuerung. */
export default function EuropaPage() {
  const pageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<EuropaEngine | null>(null);
  const input = useMemo(() => new InputState(), []);
  const mpSession = useMemo(() => createRoomSession(), []);
  const [snapshot, setSnapshot] = useState<EuropaGameSnapshot>(FALLBACK_SNAPSHOT);
  const [menuOpen, setMenuOpen] = useState(true);
  const menuOpenRef = useRef(true);
  const [started, setStarted] = useState(false);
  const [touch, setTouch] = useState<boolean>(() => detectTouch());
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenSupported, setFullscreenSupported] = useState(false);
  const [strategy, setStrategy] = useState<StrategyModule | null>(null);
  const [mpOpen, setMpOpen] = useState(false);

  useEffect(() => {
    document.title = `${EUROPA_TITLE} ${EUROPA_VERSION} – FMPlays`;
  }, []);

  useEffect(() => {
    const detect = () => setTouch(detectTouch());
    const query = typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
    query?.addEventListener?.('change', detect);
    window.addEventListener('touchstart', detect, { once: true, passive: true });
    return () => {
      query?.removeEventListener?.('change', detect);
      window.removeEventListener('touchstart', detect);
    };
  }, []);

  useEffect(() => {
    const supported =
      typeof document !== 'undefined' &&
      document.fullscreenEnabled === true &&
      typeof pageRef.current?.requestFullscreen === 'function';
    setFullscreenSupported(supported);
    const handleChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleChange);
    handleChange();
    return () => document.removeEventListener('fullscreenchange', handleChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch((error) => {
        console.warn('[Europa-Krone] Vollbild beenden fehlgeschlagen:', error);
      });
      return;
    }
    const target = pageRef.current ?? document.documentElement;
    if (typeof target.requestFullscreen !== 'function') return;
    void target.requestFullscreen().catch((error) => {
      console.warn('[Europa-Krone] Vollbild starten fehlgeschlagen:', error);
    });
  }, []);

  const toggleMode = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setMode(engine.getMode() === 'walk' ? 'strategy' : 'walk');
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let engine: EuropaEngine | null = null;
    let strategyModule: StrategyModule | null = null;
    let multiplayerModule: MultiplayerModule | null = null;
    try {
      multiplayerModule = createMultiplayerModule({ session: mpSession });
      strategyModule = createStrategyModule({ multiplayer: multiplayerModule.bridge });
      const strategyRef = strategyModule;
      // Im Multiplayer gehört die KI-Karte dem Multiplayer; KI-Figuren nur im Einzelspieler.
      const ai = createAiController({
        ownership: () => (mpSession.getSnapshot().code ? null : strategyRef.getOwnership()),
      });
      engine = createEuropaEngine({
        canvas,
        input,
        onSnapshot: setSnapshot,
        modules: [ai, strategyModule, multiplayerModule],
      });
    } catch (error) {
      console.error('[Europa-Krone] 3D-Start fehlgeschlagen:', error);
      return;
    }
    engineRef.current = engine;
    setStrategy(strategyModule);
    engine.setPaused(menuOpenRef.current);

    const detachKeys = attachKeyboard(input, () => {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
        return;
      }
      setMenuOpen((open) => !open);
    });
    const handleModeKey = (event: KeyboardEvent) => {
      if (event.code !== 'KeyK' || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (menuOpenRef.current) return;
      event.preventDefault();
      toggleMode();
    };
    window.addEventListener('keydown', handleModeKey);
    const detachLook = attachPointerLook(canvas, input, {
      enabled: () => !menuOpenRef.current && engineRef.current?.getMode() === 'walk',
    });
    const handleVisibility = () => {
      if (document.hidden) {
        input.reset();
        setMenuOpen(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('keydown', handleModeKey);
      detachLook();
      detachKeys();
      engine?.dispose();
      engineRef.current = null;
      setStrategy(null);
      void mpSession.leave();
    };
  }, [input, toggleMode, mpSession]);

  useEffect(() => {
    menuOpenRef.current = menuOpen;
    engineRef.current?.setPaused(menuOpen);
    if (menuOpen) input.reset();
  }, [menuOpen, input]);

  const handleStart = useCallback(() => {
    setStarted(true);
    setMenuOpen(false);
  }, []);

  return (
    <div
      ref={pageRef}
      data-testid="europa-page"
      data-fullscreen={fullscreen ? 'true' : 'false'}
      className="fixed inset-0 flex h-[100dvh] w-full flex-col overflow-hidden bg-[#08101c] text-white select-none"
    >
      <canvas
        ref={canvasRef}
        data-testid="europa-canvas"
        aria-label="3D-Weltkarte von Europa"
        className="absolute inset-0 block h-full w-full touch-none"
      />

      {!menuOpen && (
        <MultiplayerStatus session={mpSession} mode={snapshot.mode === 'strategy' ? 'strategy' : 'walk'} />
      )}

      {!menuOpen && (
        <GameHud
          snapshot={snapshot}
          onOpenMenu={() => setMenuOpen(true)}
          mode={snapshot.mode}
          onToggleMode={toggleMode}
          fullscreen={fullscreen}
          fullscreenSupported={fullscreenSupported}
          onToggleFullscreen={toggleFullscreen}
        />
      )}

      {!menuOpen && snapshot.mode === 'strategy' && strategy && (
        <StrategyHud strategy={strategy} onExitToWalk={toggleMode} />
      )}

      {!menuOpen && touch && snapshot.mode === 'walk' && <TouchControls input={input} />}

      {menuOpen && (
        <GameMenu
          mode={started ? 'pause' : 'start'}
          touch={touch}
          fullscreen={fullscreen}
          fullscreenSupported={fullscreenSupported}
          onToggleFullscreen={toggleFullscreen}
          onStart={handleStart}
          onOpenMultiplayer={() => setMpOpen(true)}
        />
      )}

      {mpOpen && (
        <MultiplayerPanel
          session={mpSession}
          onClose={() => setMpOpen(false)}
          onEnterGame={() => {
            setMpOpen(false);
            setStarted(true);
            setMenuOpen(false);
          }}
        />
      )}
    </div>
  );
}
