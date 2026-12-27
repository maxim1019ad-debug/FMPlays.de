import { useEffect, useState } from 'react';
import { Users, Wifi, WifiOff } from 'lucide-react';
import { MAX_ROOM_PLAYERS } from './roomLogic.ts';
import type { RoomSession, RoomSessionSnapshot } from './roomService.ts';

/**
 * Kurze Statusanzeige im Spiel: Raumcode, Spielerzahl, Verbindung ok / weg.
 * Im Lauf-Modus unter der Kopfzeile, im Strategie-Modus unter den Ziel-Pillen,
 * damit nichts überlappt (auch nicht bei 360 px).
 */
export function MultiplayerStatus({
  session,
  mode = 'walk',
}: {
  session: RoomSession;
  mode?: 'walk' | 'strategy';
}) {
  const [snap, setSnap] = useState<RoomSessionSnapshot>(() => session.getSnapshot());

  useEffect(() => {
    setSnap(session.getSnapshot());
    return session.subscribe(setSnap);
  }, [session]);

  if (!snap.code) return null;
  const ok = snap.status === 'connected';
  const top = mode === 'strategy' ? 'calc(max(0.5rem, env(safe-area-inset-top)) + 10.2rem)' : 'calc(max(0.5rem, env(safe-area-inset-top)) + 6.2rem)';

  return (
    <div
      data-testid="mp-status"
      data-status={snap.status}
      className={`pointer-events-none absolute left-1/2 z-10 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-extrabold shadow backdrop-blur-sm ${
        ok
          ? 'border-emerald-400/40 bg-[#08101c]/90 text-emerald-100'
          : 'border-rose-400/50 bg-[#08101c]/90 text-rose-100'
      }`}
      style={{ top }}
    >
      <span className="truncate font-mono tracking-widest text-amber-200">{snap.code}</span>
      <span className="h-3 w-px shrink-0 bg-sky-400/25" aria-hidden="true" />
      <span className="inline-flex shrink-0 items-center gap-1">
        <Users className="h-3 w-3" />
        {snap.members.length}/{MAX_ROOM_PLAYERS}
      </span>
      <span className="inline-flex shrink-0 items-center gap-1">
        {ok ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
        {ok ? 'ok' : snap.status === 'reconnecting' || snap.status === 'connecting' ? 'verbinde' : 'weg'}
      </span>
    </div>
  );
}
