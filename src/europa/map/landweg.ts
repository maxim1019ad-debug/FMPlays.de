// v6.5: Landwege fuer Truppenbewegungen – nur ueber Land, nie ueber Wasser.
// Reine Rechenfunktionen (ohne DOM): Die Landkarte kommt als Raster (1 = Land, 0 = Wasser).
// A* mit 8 Richtungen (diagonal nur ohne Ecken-Schneiden), danach Linien-Sichtung, damit der
// Weg aus wenigen Stuetzpunkten besteht. Ergebnisse werden zwischengespeichert.

export interface LandwegPunkt {
  x: number;
  z: number;
}

export interface LandwegNetzOptionen {
  /** 1 = Land (begehbar), 0 = Wasser; Zeilen von Nord nach Sued, Spalten von West nach Ost. */
  land: Uint8Array;
  breitePx: number;
  hoehePx: number;
  /** Weltbreite und -tiefe in Metern; die Karte liegt bei x = -breite/2..+breite/2, z = -tiefe/2..+tiefe/2. */
  weltBreite: number;
  weltTiefe: number;
  /** Optional: Zusatzkosten je Rasterzelle fuer das Betreten (0 = normal, z. B. in Flussnaehe). */
  zusatzKosten?: Uint8Array | null;
}

export interface LandwegNetz {
  /** Weg von a nach b (Weltmeter), nur auf Land; null, wenn Wasser dazwischen liegt. */
  weg(a: LandwegPunkt, b: LandwegPunkt): LandwegPunkt[] | null;
}

const SCHRITT_ORTHO = 10;
const SCHRITT_DIAG = 14;
/** Zusatz fuer Zellen direkt am Wasser: der Weg bleibt moeglichst etwas von der Kueste weg. */
const KANTEN_NAEHE = 8;
/** Obergrenze an Zellen, die A* hoechstens prueft (schuetzt vor langen Suchen). */
const MAX_PRUEFUNGEN = 2_500_000;
const MAX_CACHE = 4000;

/** Erstes Wasser-Ende: Zelle liegt am Rand des Landes. */
function istUfer(land: Uint8Array, W: number, H: number, px: number, py: number): boolean {
  if (px <= 0 || py <= 0 || px >= W - 1 || py >= H - 1) return true;
  const i = py * W + px;
  return !land[i - 1] || !land[i + 1] || !land[i - W] || !land[i + W];
}

export function erstelleLandwegNetz(opt: LandwegNetzOptionen): LandwegNetz {
  const land = opt.land;
  const W = opt.breitePx;
  const H = opt.hoehePx;
  const N = W * H;
  const weltBreite = Math.max(1e-6, opt.weltBreite);
  const weltTiefe = Math.max(1e-6, opt.weltTiefe);
  const halbB = weltBreite / 2;
  const halbT = weltTiefe / 2;
  const zellX = weltBreite / W;
  const zellZ = weltTiefe / H;
  const zusatz = opt.zusatzKosten ?? null;

  // Zusammenhang der Landflaechen (8er-Nachbarschaft) fuer die schnelle Ablehnung
  // "zwischen Start und Ziel liegt nur Wasser".
  const komp = new Int32Array(N).fill(-1);
  const stapel = new Int32Array(N);
  let kompAnzahl = 0;
  for (let i = 0; i < N; i++) {
    if (!land[i] || komp[i] >= 0) continue;
    const id = kompAnzahl++;
    let oben = 0;
    stapel[oben++] = i;
    komp[i] = id;
    while (oben > 0) {
      const p = stapel[--oben];
      const px = p % W;
      const py = (p - px) / W;
      for (let dy = -1; dy <= 1; dy++) {
        const qy = py + dy;
        if (qy < 0 || qy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const qx = px + dx;
          if (qx < 0 || qx >= W) continue;
          const q = qy * W + qx;
          if (land[q] && komp[q] < 0) {
            komp[q] = id;
            stapel[oben++] = q;
          }
        }
      }
    }
  }

  // Arbeitspuffer fuer A* (werden je Suche ueber Zeitstempel zurueckgesetzt).
  const gScore = new Float32Array(N);
  const gStamp = new Int32Array(N);
  const cameFrom = new Int32Array(N);
  const closedStamp = new Int32Array(N);
  let heapIdx = new Int32Array(4096);
  let heapF = new Float32Array(4096);
  let runde = 0;

  const zuZelle = (x: number, z: number): number => {
    let px = Math.floor(((x + halbB) / weltBreite) * W);
    let py = Math.floor(((z + halbT) / weltTiefe) * H);
    if (px < 0) px = 0;
    else if (px >= W) px = W - 1;
    if (py < 0) py = 0;
    else if (py >= H) py = H - 1;
    return py * W + px;
  };
  const zuWelt = (i: number): LandwegPunkt => {
    const px = i % W;
    const py = (i - px) / W;
    return {x: (px + 0.5) * zellX - halbB, z: (py + 0.5) * zellZ - halbT};
  };
  /** Naechste Landzelle zu einer Weltstelle (auch wenn sie selbst im Wasser liegt). */
  const naechsteLandZelle = (x: number, z: number): number => {
    const start = zuZelle(x, z);
    if (land[start]) return start;
    const sx = start % W;
    const sy = (start - sx) / W;
    let beste = -1;
    let besteD = Infinity;
    for (let r = 1; r <= 40 && beste < 0; r++) {
      for (let dy = -r; dy <= r; dy++) {
        const qy = sy + dy;
        if (qy < 0 || qy >= H) continue;
        for (let dx = -r; dx <= r; dx++) {
          const qx = sx + dx;
          if (qx < 0 || qx >= W) continue;
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const q = qy * W + qx;
          if (!land[q]) continue;
          const wx = (qx + 0.5) * zellX - (sx + 0.5) * zellX;
          const wz = (qy + 0.5) * zellZ - (sy + 0.5) * zellZ;
          const d = wx * wx + wz * wz;
          if (d < besteD) {
            besteD = d;
            beste = q;
          }
        }
      }
    }
    return beste;
  };
  /** Freie Sichtlinie (nur Land, keine Ecken geschnitten) zwischen zwei Zellen. */
  const sichtfrei = (a: number, b: number): boolean => {
    if (a === b) return true;
    const ax = a % W;
    const ay = (a - ax) / W;
    const bx = b % W;
    const by = (b - bx) / W;
    const dx = bx - ax;
    const dy = by - ay;
    const schritte = Math.max(Math.abs(dx), Math.abs(dy), 1) * 2;
    let prevX = ax;
    let prevY = ay;
    for (let s = 1; s <= schritte; s++) {
      const t = s / schritte;
      const px = Math.round(ax + dx * t);
      const py = Math.round(ay + dy * t);
      if (px < 0 || py < 0 || px >= W || py >= H) return false;
      if (!land[py * W + px]) return false;
      const ddx = px - prevX;
      const ddy = py - prevY;
      if (ddx !== 0 && ddy !== 0) {
        if (!land[prevY * W + px] || !land[py * W + prevX]) return false;
      }
      prevX = px;
      prevY = py;
    }
    return true;
  };

  const cache = new Map<string, LandwegPunkt[] | null>();
  const schluessel = (p: LandwegPunkt, q: LandwegPunkt): string =>
    `${Math.round(p.x * 100)}|${Math.round(p.z * 100)}>${Math.round(q.x * 100)}|${Math.round(q.z * 100)}`;

  const suche = (ca: number, cb: number): number[] | null => {
    runde += 1;
    const stempel = runde;
    let heapGroesse = 0;
    const heapPush = (idx: number, f: number): void => {
      if (heapGroesse >= heapIdx.length) {
        const neuI = new Int32Array(heapIdx.length * 2);
        const neuF = new Float32Array(heapF.length * 2);
        neuI.set(heapIdx);
        neuF.set(heapF);
        heapIdx = neuI;
        heapF = neuF;
      }
      let i = heapGroesse++;
      heapIdx[i] = idx;
      heapF[i] = f;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapF[p] <= heapF[i]) break;
        const ti = heapIdx[p];
        const tf = heapF[p];
        heapIdx[p] = heapIdx[i];
        heapF[p] = heapF[i];
        heapIdx[i] = ti;
        heapF[i] = tf;
        i = p;
      }
    };
    const heapPop = (): number => {
      const top = heapIdx[0];
      heapGroesse -= 1;
      if (heapGroesse > 0) {
        heapIdx[0] = heapIdx[heapGroesse];
        heapF[0] = heapF[heapGroesse];
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let klein = i;
          if (l < heapGroesse && heapF[l] < heapF[klein]) klein = l;
          if (r < heapGroesse && heapF[r] < heapF[klein]) klein = r;
          if (klein === i) break;
          const ti = heapIdx[klein];
          const tf = heapF[klein];
          heapIdx[klein] = heapIdx[i];
          heapF[klein] = heapF[i];
          heapIdx[i] = ti;
          heapF[i] = tf;
          i = klein;
        }
      }
      return top;
    };
    const bx = cb % W;
    const by = (cb - bx) / W;
    const heuristik = (px: number, py: number): number => {
      const dx = Math.abs(px - bx);
      const dy = Math.abs(py - by);
      return SCHRITT_ORTHO * Math.max(dx, dy) + (SCHRITT_DIAG - SCHRITT_ORTHO) * Math.min(dx, dy);
    };

    const sx = ca % W;
    const sy = (ca - sx) / W;
    gScore[ca] = 0;
    gStamp[ca] = stempel;
    cameFrom[ca] = -1;
    heapPush(ca, heuristik(sx, sy));
    let gefunden = false;
    let pruefungen = 0;

    while (heapGroesse > 0) {
      const c = heapPop();
      if (closedStamp[c] === stempel) continue;
      closedStamp[c] = stempel;
      if (c === cb) {
        gefunden = true;
        break;
      }
      pruefungen += 1;
      if (pruefungen > MAX_PRUEFUNGEN) return null;
      const px = c % W;
      const py = (c - px) / W;
      const gc = gScore[c];
      for (let dy = -1; dy <= 1; dy++) {
        const qy = py + dy;
        if (qy < 0 || qy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const qx = px + dx;
          if (qx < 0 || qx >= W) continue;
          const q = qy * W + qx;
          if (!land[q] || closedStamp[q] === stempel) continue;
          if (dx !== 0 && dy !== 0) {
            // Nicht schraeg um eine Wasserecke schneiden.
            if (!land[py * W + qx] || !land[qy * W + px]) continue;
          }
          let kosten = dx !== 0 && dy !== 0 ? SCHRITT_DIAG : SCHRITT_ORTHO;
          if (istUfer(land, W, H, qx, qy)) kosten += KANTEN_NAEHE;
          if (zusatz) kosten += zusatz[q];
          const neu = gc + kosten;
          if (gStamp[q] !== stempel || neu < gScore[q]) {
            gStamp[q] = stempel;
            gScore[q] = neu;
            cameFrom[q] = c;
            // Heuristik bleibt zulaessig (Kosten >= Schrittkosten).
            heapPush(q, neu + heuristik(qx, qy));
          }
        }
      }
    }
    if (!gefunden) return null;
    const pfad: number[] = [];
    let cur = cb;
    while (cur >= 0) {
      pfad.push(cur);
      if (cur === ca) break;
      cur = cameFrom[cur];
    }
    if (pfad[pfad.length - 1] !== ca) return null;
    pfad.reverse();
    return pfad;
  };

  const weg = (a: LandwegPunkt, b: LandwegPunkt): LandwegPunkt[] | null => {
    if (
      !Number.isFinite(a.x) || !Number.isFinite(a.z) || !Number.isFinite(b.x) || !Number.isFinite(b.z)
    ) {
      return null;
    }
    const key = schluessel(a, b);
    if (cache.has(key)) return cache.get(key) ?? null;
    let ergebnis: LandwegPunkt[] | null = null;
    const ca = naechsteLandZelle(a.x, a.z);
    const cb = naechsteLandZelle(b.x, b.z);
    if (ca >= 0 && cb >= 0 && komp[ca] === komp[cb]) {
      if (ca === cb) {
        ergebnis = [zuWelt(ca), zuWelt(cb)];
      } else {
        const zellen = suche(ca, cb);
        if (zellen) {
          // Linien-Sichtung: nur die noetigen Stuetzpunkte behalten.
          const einfach: number[] = [zellen[0]];
          let i = 0;
          while (i < zellen.length - 1) {
            let j = zellen.length - 1;
            while (j > i + 1 && !sichtfrei(zellen[i], zellen[j])) j -= 1;
            einfach.push(zellen[j]);
            i = j;
          }
          ergebnis = einfach.map(zuWelt);
        }
      }
    }
    if (cache.size >= MAX_CACHE) {
      const erster = cache.keys().next().value;
      if (erster !== undefined) cache.delete(erster);
    }
    cache.set(key, ergebnis);
    // Rueckweg gleich mit ablegen.
    const rueckKey = schluessel(b, a);
    if (!cache.has(rueckKey) && cache.size < MAX_CACHE) {
      cache.set(
        rueckKey,
        ergebnis ? ergebnis.slice().reverse().map((p) => ({x: p.x, z: p.z})) : null,
      );
    }
    return ergebnis ? ergebnis.map((p) => ({x: p.x, z: p.z})) : null;
  };

  return {weg};
}
