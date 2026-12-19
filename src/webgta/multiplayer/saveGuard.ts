/**
 * Schutz des Einzelspieler-Spielstands beim Multiplayer (Runde 2).
 * Beim Multiplayer-Start wird der Einzelspieler-Anker (Position/Blickrichtung) gemerkt.
 * Im Multiplayer werden nur feste Spawnpunkte benutzt; beim Verlassen wird der Spieler
 * wieder an den gemerkten Einzelspieler-Punkt gesetzt. So beschädigt Multiplayer den
 * Einzelspieler-Fortschritt nicht. Reine Logik – direkt testbar.
 */

export interface MpPlayerAnchor {
  x: number;
  y: number;
  z: number;
  heading: number;
}

export interface MpAnchorSource {
  x: number;
  y: number;
  z: number;
  heading: number;
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Merkt sich die Einzelspieler-Position vor dem Multiplayer-Start (Kopie, keine Referenz). */
export function captureMpAnchor(player: MpAnchorSource): MpPlayerAnchor {
  return {
    x: finiteOr(player.x, 0),
    y: finiteOr(player.y, 0),
    z: finiteOr(player.z, 12),
    heading: finiteOr(player.heading, 0),
  };
}

/** Patch für save.updatePlayer(...) beim Verlassen des Multiplayers. */
export function restoreMpAnchor(anchor: MpPlayerAnchor): MpPlayerAnchor {
  return {
    x: finiteOr(anchor.x, 0),
    y: finiteOr(anchor.y, 0),
    z: finiteOr(anchor.z, 12),
    heading: finiteOr(anchor.heading, 0),
  };
}

/**
 * Wendet eine Multiplayer-Belohnung nur auf die Kopie eines Spielerstands an
 * (Cash addieren, Anker unverändert lassen). Original bleibt unberührt.
 */
export function addMultiplayerRewardToPlayer<T extends { cash: number }>(player: Readonly<T>, amount: number): T {
  const reward = Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
  return { ...player, cash: finiteOr(player.cash, 0) + reward };
}
