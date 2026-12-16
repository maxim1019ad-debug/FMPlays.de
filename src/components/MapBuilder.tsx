import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Lock,
  Play,
  Plus,
  RotateCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  BUILDER_COLS,
  BUILDER_OBJECT_TYPES,
  BUILDER_ROWS,
  MAP_BUILDER_GAMES,
  createBuilderObject,
  createEmptyMap,
  createSampleMap,
  getBuilderGame,
  getBuilderObjectSpec,
  loadCustomMaps,
  persistCustomMaps,
  resolveBuilderTestStep,
  type BuilderObject,
  type BuilderObjectType,
  type CustomMapDefinition,
} from '../data/mapBuilder';
import { PORTAL_VERSION } from '../utils/portalLogic';

interface MapBuilderProps {
  unlocked: boolean;
  onGoSilvester: () => void;
}

const CELL = 46;
const PAD = 26;

interface BuilderTestState {
  active: boolean;
  x: number;
  y: number;
  collected: string[];
  moves: number;
  won: boolean;
  bump: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function MapBuilder({ unlocked, onGoSilvester }: MapBuilderProps) {
  const [gameId, setGameId] = useState(MAP_BUILDER_GAMES[0].id);
  const [maps, setMaps] = useState<CustomMapDefinition[]>(() => loadCustomMaps());
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [name, setName] = useState('Meine Map');
  const [cols, setCols] = useState(BUILDER_COLS);
  const [rows, setRows] = useState(BUILDER_ROWS);
  const [objects, setObjects] = useState<BuilderObject[]>(() =>
    createEmptyMap(MAP_BUILDER_GAMES[0].id).objects,
  );
  const [tool, setTool] = useState<BuilderObjectType | 'select'>('select');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('Wähle ein Teil links und klicke auf das Grid – oder ziehe Objekte mit „Auswählen“.');
  const [testState, setTestState] = useState<BuilderTestState | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const game = getBuilderGame(gameId);
  const canvasW = cols * CELL + PAD * 2;
  const canvasH = rows * CELL + PAD * 2;
  const selected = objects.find((o) => o.id === selectedId) ?? null;
  const selectedSpec = selected ? getBuilderObjectSpec(selected.type) : null;
  const savedForGame = useMemo(
    () => maps.filter((m) => m.gameId === gameId).sort((a, b) => b.updatedAt - a.updatedAt),
    [maps, gameId],
  );
  const totalCollectibles = objects.filter((o) => getBuilderObjectSpec(o.type).collectible).length;

  const applyDefinition = useCallback((def: CustomMapDefinition, id: string | null) => {
    setCols(def.cols);
    setRows(def.rows);
    setObjects(def.objects.map((o) => ({ ...o })));
    setName(def.name);
    setCurrentId(id);
    setSelectedId(null);
    setDraggingId(null);
    setTestState(null);
  }, []);

  const handleSelectGame = (nextGameId: string) => {
    if (nextGameId === gameId) return;
    setGameId(nextGameId);
    setTool('select');
    setNotice(`${getBuilderGame(nextGameId).name} ausgewählt – Maps werden pro Spiel gespeichert.`);
    const saved = maps
      .filter((m) => m.gameId === nextGameId)
      .sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (saved) {
      applyDefinition(saved, saved.id);
    } else {
      applyDefinition(createEmptyMap(nextGameId), null);
    }
  };

  const handleNewMap = () => {
    applyDefinition(createEmptyMap(gameId), null);
    setTool('select');
    setNotice('Neue leere Map erstellt – Start & Ziel sind schon gesetzt.');
  };

  const handleLoadSample = () => {
    applyDefinition(createSampleMap(gameId), null);
    setTool('select');
    setNotice('Beispiel-Map geladen. Du kannst sie anpassen und speichern.');
  };

  const handleSave = () => {
    if (testState?.active) return;
    const cleanName = name.trim().slice(0, 32) || 'Unbenannte Map';
    const id = currentId ?? `map_${Date.now().toString(36)}${Math.floor(Math.random() * 90 + 10)}`;
    const def: CustomMapDefinition = {
      id,
      name: cleanName,
      gameId: game.id,
      schemaVersion: 1,
      cols,
      rows,
      objects: objects.map((o) => ({ ...o })),
      updatedAt: Date.now(),
    };
    const next = [def, ...maps.filter((m) => m.id !== id)];
    const ok = persistCustomMaps(next);
    setMaps(next);
    setCurrentId(id);
    setName(cleanName);
    setNotice(
      ok
        ? `„${cleanName}“ gespeichert (${objects.length} Teile) – jederzeit wieder ladbar.`
        : `„${cleanName}“ nur für diese Sitzung gespeichert (Browser-Speicher nicht verfügbar).`,
    );
  };

  const handleLoadMap = (map: CustomMapDefinition) => {
    setGameId(map.gameId);
    applyDefinition(map, map.id);
    setTool('select');
    setNotice(`„${map.name}“ geladen (${map.objects.length} Teile).`);
  };

  const handleDeleteMap = (id: string) => {
    const next = maps.filter((m) => m.id !== id);
    setMaps(next);
    persistCustomMaps(next);
    if (currentId === id) setCurrentId(null);
    setNotice('Gespeicherte Map gelöscht.');
  };

  const rotateSelected = useCallback(() => {
    if (!selectedId) return;
    setObjects((prev) =>
      prev.map((o) =>
        o.id === selectedId ? { ...o, rot: ((o.rot + 1) % 4) as 0 | 1 | 2 | 3 } : o,
      ),
    );
  }, [selectedId]);

  const deleteSelected = useCallback(() => {
    if (!selectedId) return;
    setObjects((prev) => prev.filter((o) => o.id !== selectedId));
    setSelectedId(null);
    setNotice('Objekt gelöscht.');
  }, [selectedId]);

  const startTest = () => {
    const startObj = objects.find((o) => o.type === 'start');
    const finishObj = objects.find((o) => o.type === 'finish');
    if (!finishObj) {
      setNotice('Setze zuerst ein Ziel (★), um die Map zu testen.');
      return;
    }
    setTool('select');
    setSelectedId(null);
    setDraggingId(null);
    setTestState({
      active: true,
      x: startObj?.x ?? 0,
      y: startObj?.y ?? 0,
      collected: [],
      moves: 0,
      won: false,
      bump: 0,
    });
    setNotice('Test gestartet: Bewege dich mit Pfeiltasten / WASD zu Ziel und Münzen.');
  };

  const stopTest = () => {
    setTestState(null);
    setNotice('Test beendet – zurück im Editor.');
  };

  const tryMove = useCallback(
    (dx: number, dy: number) => {
      setTestState((prev) => {
        if (!prev || !prev.active || prev.won) return prev;
        const nx = prev.x + dx;
        const ny = prev.y + dy;
        const result = resolveBuilderTestStep(objects, nx, ny, cols, rows);
        if (result.blocked) {
          return { ...prev, bump: prev.bump + 1 };
        }
        const collected =
          result.collectedId && !prev.collected.includes(result.collectedId)
            ? [...prev.collected, result.collectedId]
            : prev.collected;
        return {
          ...prev,
          x: nx,
          y: ny,
          collected,
          moves: prev.moves + 1,
          won: prev.won || result.won,
          bump: 0,
        };
      });
    },
    [objects, cols, rows],
  );

  /* Canvas zeichnen */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    canvas.width = Math.round(canvasW * dpr);
    canvas.height = Math.round(canvasH * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bg = ctx.createLinearGradient(0, 0, canvasW, canvasH);
    bg.addColorStop(0, game.skyHex);
    bg.addColorStop(1, '#050b14');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Grid-Fläche
    drawRoundedRect(ctx, PAD - 10, PAD - 10, cols * CELL + 20, rows * CELL + 20, 14);
    ctx.fillStyle = game.floorHex;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = `${game.accentHex}66`;
    ctx.stroke();

    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const x = PAD + gx * CELL;
        const y = PAD + gy * CELL;
        ctx.fillStyle = (gx + gy) % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.10)';
        ctx.fillRect(x, y, CELL, CELL);
        ctx.strokeStyle = 'rgba(148,163,184,0.16)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1);
      }
    }

    // Objekte
    for (const obj of objects) {
      const spec = getBuilderObjectSpec(obj.type);
      const isCollected =
        Boolean(testState?.active) && Boolean(spec.collectible) && testState!.collected.includes(obj.id);
      const x = PAD + obj.x * CELL + 4;
      const y = PAD + obj.y * CELL + 4;
      const size = CELL - 8;
      ctx.save();
      ctx.globalAlpha = isCollected ? 0.22 : 1;
      if (isCollected) {
        ctx.translate(x + size / 2, y + size / 2);
        ctx.scale(0.72, 0.72);
        ctx.translate(-(x + size / 2), -(y + size / 2));
      }
      drawRoundedRect(ctx, x, y, size, size, 9);
      ctx.fillStyle = spec.color;
      ctx.fill();
      const isSelected = obj.id === selectedId && !testState?.active;
      ctx.lineWidth = isSelected ? 3 : 1.4;
      ctx.strokeStyle = isSelected ? '#ffffff' : spec.border;
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${spec.isStart || spec.isFinish ? 19 : 21}px system-ui, sans-serif`;
      ctx.fillText(spec.glyph, x + size / 2, y + size / 2 - (spec.isStart || spec.isFinish ? 4 : 0));
      if (spec.isStart || spec.isFinish) {
        ctx.font = 'bold 8px system-ui, sans-serif';
        ctx.fillStyle = spec.border;
        ctx.fillText(spec.label.toUpperCase(), x + size / 2, y + size - 8);
      }
      if (obj.rot > 0) {
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.fillStyle = '#fef08a';
        ctx.textAlign = 'right';
        ctx.fillText(`${obj.rot * 90}°`, x + size - 3, y + 9);
      }
      ctx.restore();
    }

    // Spieler im Test-Modus
    if (testState?.active) {
      const cx = PAD + testState.x * CELL + CELL / 2;
      const cy = PAD + testState.y * CELL + CELL / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, CELL * 0.4, 0, Math.PI * 2);
      ctx.fillStyle = `${game.accentHex}33`;
      ctx.fill();
      ctx.lineWidth = testState.bump > 0 ? 3 : 2;
      ctx.strokeStyle = testState.bump > 0 ? '#f87171' : '#ffffff';
      ctx.stroke();
      ctx.font = '24px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(game.playerGlyph, cx, cy + 1);
    }
  }, [objects, selectedId, cols, rows, canvasW, canvasH, game, testState]);

  /* Maus-/Touch-Steuerung im Editor */
  const eventToCell = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const px = ((e.clientX - rect.left) * canvasW) / rect.width;
    const py = ((e.clientY - rect.top) * canvasH) / rect.height;
    const gx = Math.floor((px - PAD) / CELL);
    const gy = Math.floor((py - PAD) / CELL);
    if (gx < 0 || gy < 0 || gx >= cols || gy >= rows) return null;
    return { x: gx, y: gy };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (testState?.active) return;
    const cell = eventToCell(e);
    if (!cell) return;
    const existing = objects.find((o) => o.x === cell.x && o.y === cell.y);

    if (tool === 'select') {
      setSelectedId(existing?.id ?? null);
      if (existing) {
        setDraggingId(existing.id);
        e.currentTarget.setPointerCapture(e.pointerId);
        setNotice(`${getBuilderObjectSpec(existing.type).label} ausgewählt – ziehen zum Verschieben, R zum Drehen, Entf zum Löschen.`);
      }
      return;
    }

    if (existing) {
      setSelectedId(existing.id);
      setTool('select');
      setNotice('Zelle belegt – Objekt ausgewählt. Ziehen zum Verschieben.');
      return;
    }

    if (tool === 'start' || tool === 'finish') {
      const kept = objects.filter((o) => o.type !== tool);
      const obj = createBuilderObject(tool, cell.x, cell.y, 0);
      setObjects([...kept, obj]);
      setSelectedId(obj.id);
      setNotice(`${getBuilderObjectSpec(tool).label} gesetzt.`);
      return;
    }

    const obj = createBuilderObject(tool, cell.x, cell.y, 0);
    setObjects((prev) => [...prev, obj]);
    setSelectedId(obj.id);
    setNotice(`${getBuilderObjectSpec(tool).label} gesetzt bei Spalte ${cell.x + 1}, Reihe ${cell.y + 1}.`);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingId || testState?.active) return;
    const cell = eventToCell(e);
    if (!cell) return;
    setObjects((prev) => {
      const current = prev.find((o) => o.id === draggingId);
      if (!current || (current.x === cell.x && current.y === cell.y)) return prev;
      if (prev.some((o) => o.id !== draggingId && o.x === cell.x && o.y === cell.y)) return prev;
      return prev.map((o) => (o.id === draggingId ? { ...o, x: cell.x, y: cell.y } : o));
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggingId) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setDraggingId(null);
    }
  };

  /* Tastatur im Editor (R / Entf) */
  useEffect(() => {
    if (!unlocked || testState?.active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!selectedId) return;
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        rotateSelected();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [unlocked, testState?.active, selectedId, rotateSelected, deleteSelected]);

  /* Tastatur im Test-Modus */
  useEffect(() => {
    if (!testState?.active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        tryMove(0, -1);
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        tryMove(0, 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        tryMove(-1, 0);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        tryMove(1, 0);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        stopTest();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [testState?.active, tryMove]);

  /* Gesperrter Zustand */
  if (!unlocked) {
    return (
      <main className="relative z-20 mx-auto w-full min-w-0 max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 space-y-6">
        <section className="rounded-2xl border border-amber-400/30 bg-gradient-to-br from-[#1b1330] via-[#0d1726] to-[#08101c] p-5 sm:p-7 shadow-xl">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-2.5 py-0.5 text-xs font-black text-[#08101c] uppercase">
            <Sparkles className="h-3.5 w-3.5" />
            FM Plays {PORTAL_VERSION} · Map-Builder
          </span>
          <h1 className="mt-2 font-display text-2xl font-extrabold text-white sm:text-3xl">
            Roblox-Style Map-Builder
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
            Baue eigene Maps für jedes Game auf FMPlays.de: Teile setzen, verschieben, drehen,
            löschen, speichern, laden und direkt testen.
          </p>
        </section>

        <section className="mx-auto max-w-xl rounded-2xl border border-amber-400/35 bg-[#0d1726] p-6 text-center shadow-xl space-y-4">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-950/40">
            <Lock className="h-8 w-8 text-amber-300" />
          </div>
          <h2 className="font-display text-xl font-extrabold text-white">
            Map-Builder ist noch gesperrt
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Der Map-Builder wird durch das <strong className="text-amber-200">Silvester-Geschenk</strong>{' '}
            freigeschaltet. Hol das Geschenk ab dem 31.12.2026 um 00:00 Uhr im Silvester-Event ab –
            danach stehen dir alle Bausteine und Speicherplätze für jedes Game offen.
          </p>
          <div className="grid grid-cols-2 gap-2 text-left text-[11px] font-semibold text-slate-300">
            {BUILDER_OBJECT_TYPES.slice(0, 8).map((spec) => (
              <span
                key={spec.type}
                className="flex items-center gap-2 rounded-lg border border-sky-400/15 bg-[#08101c] px-3 py-2"
              >
                <span style={{ color: spec.border }}>{spec.glyph}</span>
                {spec.label}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={onGoSilvester}
            data-testid="builder-go-silvester-btn"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-sm font-extrabold text-[#08101c] hover:bg-amber-300"
          >
            <Sparkles className="h-4 w-4" />
            Zum Silvester-Geschenk
          </button>
          <p className="text-[11px] text-slate-400">
            Tipp: Der Silvester-Countdown läuft im Silvester-Tab und im Portal-Banner.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="relative z-20 mx-auto w-full min-w-0 max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 space-y-5">
      {/* Header */}
      <section className="rounded-2xl border border-sky-400/30 bg-gradient-to-br from-[#0e2038] via-[#0b1628] to-[#08101c] p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-sky-400 px-2.5 py-0.5 text-xs font-black text-[#08101c] uppercase">
              <Sparkles className="h-3.5 w-3.5" />
              FM Plays {PORTAL_VERSION} · Map-Builder · Schema v1
            </span>
            <h1 className="mt-2 font-display text-2xl font-extrabold text-white sm:text-3xl">
              Roblox-Style Map-Builder
            </h1>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              Teile anklicken zum Setzen, mit <strong className="text-white">Auswählen</strong>{' '}
              verschieben, mit <strong className="text-white">R</strong> drehen, mit{' '}
              <strong className="text-white">Entf</strong> löschen, speichern, laden und direkt
              testen. Jede Map wird mit ihrer <code className="font-mono text-sky-300">gameId</code>{' '}
              gespeichert und ist für jedes Spiel auf FMPlays.de anbindbar.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleNewMap}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-[#122033] px-3.5 py-2.5 text-xs font-bold text-white hover:bg-[#192d47]"
            >
              <Plus className="h-4 w-4 text-sky-300" />
              Neue Map
            </button>
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-[#122033] px-3.5 py-2.5 text-xs font-bold text-white hover:bg-[#192d47]"
            >
              <Sparkles className="h-4 w-4 text-amber-300" />
              Beispiel laden
            </button>
            <button
              type="button"
              onClick={handleSave}
              data-testid="builder-save-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-3.5 py-2.5 text-xs font-extrabold text-[#08101c] hover:bg-sky-300"
            >
              <Save className="h-4 w-4" />
              Speichern
            </button>
          </div>
        </div>

        {/* Spielauswahl */}
        <div className="mt-5 border-t border-sky-400/15 pt-4">
          <span className="block text-[11px] font-extrabold uppercase tracking-wider text-sky-200">
            Spiel wählen (Map-Schema für jedes Game)
          </span>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {MAP_BUILDER_GAMES.map((g) => {
              const active = g.id === gameId;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => handleSelectGame(g.id)}
                  data-testid={`builder-game-${g.id}`}
                  className={`rounded-xl border p-2.5 text-left transition-colors ${
                    active
                      ? 'border-sky-300 bg-[#152946]'
                      : 'border-sky-400/20 bg-[#08101c] hover:border-sky-400/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-white">{g.shortName}</span>
                    {active && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
                  </div>
                  <span className="mt-0.5 block text-[10px] font-bold" style={{ color: g.accentHex }}>
                    {g.statusLabel}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-slate-400">
            {game.integration} <span className="text-slate-500">· ID: {game.id}</span>
          </p>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Linke Spalte: Palette + Canvas */}
        <div className="lg:col-span-8 space-y-4">
          {/* Palette */}
          <section
            className={`rounded-2xl border border-sky-400/25 bg-[#0d1726] p-4 ${
              testState?.active ? 'pointer-events-none opacity-50' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-sky-200">
                1. Werkzeug / Teil wählen
              </span>
              <button
                type="button"
                onClick={() => setTool('select')}
                data-testid="builder-tool-select"
                className={`rounded-lg border px-3 py-1.5 text-[11px] font-extrabold ${
                  tool === 'select'
                    ? 'border-amber-300 bg-amber-400 text-[#08101c]'
                    : 'border-sky-400/25 bg-[#08101c] text-slate-200 hover:text-white'
                }`}
              >
                Auswählen / Verschieben
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-5">
              {BUILDER_OBJECT_TYPES.map((spec) => {
                const active = tool === spec.type;
                return (
                  <button
                    key={spec.type}
                    type="button"
                    onClick={() => setTool(spec.type)}
                    data-testid={`builder-tool-${spec.type}`}
                    title={spec.description}
                    className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'border-sky-300 bg-[#152946] text-white'
                        : 'border-sky-400/20 bg-[#08101c] text-slate-300 hover:border-sky-400/50'
                    }`}
                  >
                    <span
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-black"
                      style={{ backgroundColor: spec.color, color: spec.border }}
                    >
                      {spec.glyph}
                    </span>
                    <span className="truncate text-[11px] font-bold">{spec.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Canvas */}
          <section className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-sky-200">
                2. {testState?.active ? 'Map-Test' : 'Map bauen'} · {game.shortName}
              </span>
              <div className="flex items-center gap-2">
                {testState?.active ? (
                  <button
                    type="button"
                    onClick={stopTest}
                    data-testid="builder-stop-test-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-[#122033] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#192d47]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Test beenden
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startTest}
                    data-testid="builder-start-test-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-1.5 text-[11px] font-extrabold text-[#08101c] hover:bg-emerald-300"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Map testen
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTool('select')}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
                    tool === 'select' && !testState?.active
                      ? 'border-amber-300 bg-amber-400 text-[#08101c]'
                      : 'border-sky-400/25 bg-[#08101c] text-slate-200'
                  }`}
                >
                  {tool === 'select' ? 'Auswählen' : `Setzen: ${getBuilderObjectSpec(tool).label}`}
                </button>
              </div>
            </div>

            {testState?.active && (
              <div className="rounded-xl border border-emerald-400/35 bg-[#08101c] p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                  <span className="text-emerald-200">
                    Test läuft · {game.playerGlyph} {game.name}
                  </span>
                  <span className="font-mono text-slate-300">
                    Münzen/Boosts: {testState.collected.length}/{totalCollectibles} · Züge: {testState.moves}
                  </span>
                </div>
                {testState.won ? (
                  <div
                    data-testid="builder-test-won"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/50 bg-amber-950/40 px-3 py-2 text-xs font-extrabold text-amber-200"
                  >
                    <span>🎉 Ziel erreicht! Map-Test erfolgreich in {testState.moves} Zügen.</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={startTest}
                        className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-black text-[#08101c]"
                      >
                        Nochmal
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400">
                    Bewege dich mit Pfeiltasten / WASD (oder den Buttons) zum ★ Ziel. Blaue Rampen &
                    violette Boosts sind begehbar, rote Züge/Barrikaden und Blöcke blockieren.
                  </p>
                )}
                <div className="flex items-center justify-between gap-4">
                  <div className="grid grid-cols-3 gap-1.5">
                    <span />
                    <button
                      type="button"
                      onClick={() => tryMove(0, -1)}
                      aria-label="Nach oben"
                      className="rounded-lg border border-sky-400/30 bg-[#122033] px-3 py-1.5 text-xs font-black text-white"
                    >
                      ↑
                    </button>
                    <span />
                    <button
                      type="button"
                      onClick={() => tryMove(-1, 0)}
                      aria-label="Nach links"
                      className="rounded-lg border border-sky-400/30 bg-[#122033] px-3 py-1.5 text-xs font-black text-white"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      onClick={() => tryMove(0, 1)}
                      aria-label="Nach unten"
                      className="rounded-lg border border-sky-400/30 bg-[#122033] px-3 py-1.5 text-xs font-black text-white"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => tryMove(1, 0)}
                      aria-label="Nach rechts"
                      className="rounded-lg border border-sky-400/30 bg-[#122033] px-3 py-1.5 text-xs font-black text-white"
                    >
                      →
                    </button>
                  </div>
                  <span className="text-right font-mono text-[11px] text-slate-400">
                    Position: Spalte {testState.x + 1} · Reihe {testState.y + 1}
                  </span>
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-sky-400/20 bg-[#08101c] p-2">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                data-testid="builder-canvas"
                aria-label="Map-Builder Spielfeld"
                className="mx-auto block h-auto max-w-full touch-none rounded-lg"
                style={{ width: `${canvasW}px`, aspectRatio: `${canvasW} / ${canvasH}` }}
              />
            </div>
            <p
              data-testid="builder-notice"
              className="rounded-lg border border-sky-400/15 bg-[#08101c] px-3 py-2 text-[11px] font-semibold text-sky-100"
            >
              {notice}
            </p>
          </section>
        </div>

        {/* Rechte Spalte: Map-Info, Inspector, Gespeicherte Maps */}
        <aside className="lg:col-span-4 space-y-4">
          <section className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-4 space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-sky-200">
              Map-Info
            </h2>
            <label className="block text-[11px] font-bold text-slate-300">
              Map-Name
              <input
                type="text"
                value={name}
                maxLength={32}
                onChange={(e) => setName(e.target.value)}
                data-testid="builder-map-name"
                className="mt-1 h-9 w-full rounded-lg border border-sky-400/25 bg-[#08101c] px-3 text-xs font-bold text-white focus:border-sky-300 focus:outline-none"
              />
            </label>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-lg border border-sky-400/15 bg-[#08101c] px-2.5 py-2">
                <span className="block text-slate-400">Teile</span>
                <span className="font-mono text-sm font-black text-white">{objects.length}</span>
              </div>
              <div className="rounded-lg border border-sky-400/15 bg-[#08101c] px-2.5 py-2">
                <span className="block text-slate-400">Raster</span>
                <span className="font-mono text-sm font-black text-white">
                  {cols}×{rows}
                </span>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">{game.starterHint}</p>
            <button
              type="button"
              onClick={handleSave}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-3 py-2.5 text-xs font-extrabold text-[#08101c] hover:bg-sky-300"
            >
              <Save className="h-4 w-4" />
              {currentId ? 'Änderungen speichern' : 'Als neue Map speichern'}
            </button>
          </section>

          <section className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-4 space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-sky-200">
              Ausgewähltes Teil
            </h2>
            {selected && selectedSpec ? (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2.5 rounded-xl border border-sky-400/20 bg-[#08101c] p-2.5">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-base font-black"
                    style={{ backgroundColor: selectedSpec.color, color: selectedSpec.border }}
                  >
                    {selectedSpec.glyph}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-white">{selectedSpec.label}</p>
                    <p className="font-mono text-[10px] text-slate-400">
                      Spalte {selected.x + 1} · Reihe {selected.y + 1} · Drehung {selected.rot * 90}°
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={rotateSelected}
                    data-testid="builder-rotate-btn"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-400/30 bg-[#122033] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#192d47]"
                  >
                    <RotateCw className="h-3.5 w-3.5 text-sky-300" />
                    Drehen (R)
                  </button>
                  <button
                    type="button"
                    onClick={deleteSelected}
                    data-testid="builder-delete-btn"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-400/35 bg-red-950/40 px-3 py-2 text-[11px] font-bold text-red-200 hover:bg-red-900/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Löschen
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[11px] leading-relaxed text-slate-400">
                Wähle ein Teil mit dem Werkzeug „Auswählen“ auf der Karte aus. Dann kannst du es
                verschieben, mit R drehen oder löschen.
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-sky-200">
                Gespeicherte Maps · {game.shortName}
              </h2>
              <span className="font-mono text-[11px] text-slate-400">{savedForGame.length}</span>
            </div>
            {savedForGame.length === 0 ? (
              <p className="rounded-xl border border-dashed border-sky-400/20 bg-[#08101c] px-3 py-4 text-center text-[11px] text-slate-400">
                Noch keine Map für dieses Spiel gespeichert.
              </p>
            ) : (
              <ul className="space-y-2">
                {savedForGame.map((m) => (
                  <li
                    key={m.id}
                    className={`rounded-xl border p-2.5 ${
                      currentId === m.id
                        ? 'border-sky-300 bg-[#152946]'
                        : 'border-sky-400/15 bg-[#08101c]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-extrabold text-white">{m.name}</p>
                        <p className="font-mono text-[10px] text-slate-400">
                          {m.objects.length} Teile · {new Date(m.updatedAt).toLocaleDateString('de-DE')}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleLoadMap(m)}
                          data-testid={`builder-load-${m.id}`}
                          className="rounded-lg bg-sky-400 px-2.5 py-1 text-[10px] font-black text-[#08101c] hover:bg-sky-300"
                        >
                          Laden
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMap(m.id)}
                          aria-label={`Map ${m.name} löschen`}
                          className="rounded-lg border border-red-400/30 bg-red-950/40 p-1 text-red-200 hover:bg-red-900/50"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-[10px] leading-relaxed text-slate-500">
              Speicherung: localStorage + Schema v1 (gameId, Raster, Objekte mit Rotation). Neue Games
              können dieselben Maps direkt über ihre gameId einlesen.
            </p>
          </section>
        </aside>
      </div>
    </main>
  );
}
