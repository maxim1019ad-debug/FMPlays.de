/**
 * Schicht-Jobs (ab v6.2): Taxi, Busfahrer, Kurier, Müllabfuhr und Abschleppdienst.
 * Reine Daten und Logik ohne Three/DOM – vollständig testbar.
 *
 * Jeder Job hat eine feste Zentrale mit Ansprechpartner, ein eigenes Fahrzeug,
 * feste Regeln und einen Rang (1–3). Eine Schicht dauert 6 Minuten Spielzeit
 * und besteht aus mehreren Aufträgen hintereinander. Schnelle Aufträge bringen
 * Trinkgeld; am Ende gibt es eine Abrechnung und der Rang steigt mit genug Schichten.
 */

export type ShiftJobId = 'taxi' | 'bus' | 'courier' | 'muell' | 'tow';

export type ShiftStopKind = 'pickup' | 'stop' | 'collect' | 'hook' | 'dropoff';

export interface ShiftStop {
  x: number;
  z: number;
  radius: number;
  label: string;
  kind: ShiftStopKind;
  /** Sekunden, die das Fahrzeug stehen muss (anhalten / sammeln / anhängen). */
  holdSec: number;
  /** Maximale Geschwindigkeit für die Aktion (m/s). */
  maxSpeed: number;
}

export interface ShiftOrderTemplate {
  id: string;
  label: string;
  minRank: number;
  pay: number;
  timeLimitSec: number;
  stops: readonly ShiftStop[];
}

export interface ShiftStartDef {
  x: number;
  z: number;
  yaw: number;
  radius: number;
  label: string;
}

export interface ShiftJobDef {
  id: ShiftJobId;
  title: string;
  tagline: string;
  description: string;
  rules: string;
  contactName: string;
  contactRole: string;
  start: ShiftStartDef;
  vehicleId: string;
  vehicleName: string;
  color: number;
  accent: string;
  orders: readonly ShiftOrderTemplate[];
}

export const SHIFT_ORDER: readonly ShiftJobId[] = ['taxi', 'bus', 'courier', 'muell', 'tow'];
export const SHIFT_TIME_LIMIT_SEC = 360;
export const SHIFT_BASE_ORDERS = 4;
export const SHIFT_MAX_RANK = 3;
/** Abgeschlossene Schichten, die für Rang 2 bzw. Rang 3 nötig sind. */
export const SHIFT_RANK_THRESHOLDS: readonly number[] = [0, 3, 8];
export const SHIFT_RANK_NAMES: readonly string[] = ['Aushilfe', 'Fahrer', 'Profi'];
export const SHIFT_RANK_PAY_MULTIPLIERS: readonly number[] = [1, 1.2, 1.45];
export const SHIFT_TIP_START_FRAC = 0.4;
export const SHIFT_TIP_FULL_FRAC = 0.9;

export function isShiftJobId(value: unknown): value is ShiftJobId {
  return typeof value === 'string' && (SHIFT_ORDER as readonly string[]).includes(value);
}

function normalRank(rank: number): number {
  return Math.max(1, Math.min(SHIFT_MAX_RANK, Math.round(Number.isFinite(rank) ? rank : 1)));
}

export function shiftRankForShifts(shifts: number): number {
  const n = Math.max(0, Math.floor(Number.isFinite(shifts) ? shifts : 0));
  let rank = 1;
  for (let i = 1; i < SHIFT_RANK_THRESHOLDS.length; i += 1) {
    if (n >= SHIFT_RANK_THRESHOLDS[i]!) rank = i + 1;
  }
  return Math.min(SHIFT_MAX_RANK, rank);
}

export function shiftRankName(rank: number): string {
  return SHIFT_RANK_NAMES[normalRank(rank) - 1] ?? 'Aushilfe';
}

export function shiftRankLabel(rank: number): string {
  const r = normalRank(rank);
  return `Rang ${r} · ${shiftRankName(r)}`;
}

export function shiftPayMultiplier(rank: number): number {
  return SHIFT_RANK_PAY_MULTIPLIERS[normalRank(rank) - 1] ?? 1;
}

/** Schichten bis zum nächsten Rang (0, wenn schon Rang 3). */
export function shiftsToNextRank(shifts: number, rank: number): number {
  const r = normalRank(rank);
  if (r >= SHIFT_MAX_RANK) return 0;
  const next = SHIFT_RANK_THRESHOLDS[r] ?? 0;
  return Math.max(0, next - Math.max(0, Math.floor(shifts)));
}

/** Anzahl Aufträge pro Schicht: Rang 1 = 4, Rang 2 = 5, Rang 3 = 6. */
export function shiftOrderCount(rank: number): number {
  return SHIFT_BASE_ORDERS + (normalRank(rank) - 1);
}

/** Trinkgeld: ab 40 % Restzeit, voll ab 90 %; maxTip ist der Höchstbetrag des Auftrags. */
export function shiftTip(timeLeftSec: number, timeLimitSec: number, maxTip: number): number {
  const limit = Number.isFinite(timeLimitSec) && timeLimitSec > 0 ? timeLimitSec : 1;
  const frac = Math.max(0, Math.min(1, (Number.isFinite(timeLeftSec) ? timeLeftSec : 0) / limit));
  const max = Math.max(0, Math.round(Number.isFinite(maxTip) ? maxTip : 0));
  if (frac < SHIFT_TIP_START_FRAC) return 0;
  const t = Math.max(0, Math.min(1, (frac - SHIFT_TIP_START_FRAC) / (SHIFT_TIP_FULL_FRAC - SHIFT_TIP_START_FRAC)));
  return Math.round(t * max);
}

/* ------------------------------------------------------------------ Haltestellen & Ziele */

const s = (
  x: number,
  z: number,
  label: string,
  kind: ShiftStopKind,
  holdSec = 1.0,
  maxSpeed = 2.0,
  radius = 8,
): ShiftStop => ({ x, z, radius, label, kind, holdSec, maxSpeed });

const PICKUP_HOLD = 1.2;
const BUS_HOLD = 1.0;
const BIN_HOLD = 0.8;
const HOOK_HOLD = 1.8;
const DROP_HOLD = 0.6;
const BUS_SPEED = 1.2;

/* ------------------------------------------------------------------ Job-Definitionen */

export const SHIFT_DEFS: Readonly<Record<ShiftJobId, ShiftJobDef>> = {
  taxi: {
    id: 'taxi',
    title: 'Taxifahrer',
    tagline: 'Fahrgäste zügig durch die Stadt bringen',
    description:
      'Starte an der Taxi-Zentrale Eisenkai eine Schicht. Hol Fahrgäste ab, bringe sie zum Ziel und kassiere für schnelle Fahrten Trinkgeld.',
    rules: 'Fahrgast abholen, zügig zum Ziel fahren. Trinkgeld gibt es für schnelle Fahrten.',
    contactName: 'Rita Mahn',
    contactRole: 'Leitung Taxi-Zentrale Eisenkai',
    start: { x: -240, z: 80, yaw: 0, radius: 7, label: 'Taxi-Zentrale Eisenkai' },
    vehicleId: 'cityCab90',
    vehicleName: 'Stadt-Taxi',
    color: 0x35e8c9,
    accent: '#35e8c9',
    orders: [
      {
        id: 'taxi-1',
        label: 'Fahrgast Kesselgasse → Grand Lagoon Hotel',
        minRank: 1,
        pay: 90,
        timeLimitSec: 80,
        stops: [
          s(-160, 80, 'Fahrgast Kesselgasse', 'pickup', PICKUP_HOLD),
          s(160, 160, 'Grand Lagoon Hotel', 'dropoff', DROP_HOLD, 2.0, 9),
        ],
      },
      {
        id: 'taxi-2',
        label: 'Fahrgast Lagunenallee → Lagunenstraße',
        minRank: 1,
        pay: 80,
        timeLimitSec: 70,
        stops: [
          s(240, 160, 'Fahrgast Lagunenallee', 'pickup', PICKUP_HOLD),
          s(280, 320, 'Lagunenstraße', 'dropoff', DROP_HOLD, 2.0, 9),
        ],
      },
      {
        id: 'taxi-3',
        label: 'Fahrgast Innenstadt → Eisenkai',
        minRank: 1,
        pay: 85,
        timeLimitSec: 80,
        stops: [
          s(0, 320, 'Fahrgast Innenstadt', 'pickup', PICKUP_HOLD),
          s(-160, 240, 'Eisenkai', 'dropoff', DROP_HOLD, 2.0, 9),
        ],
      },
      {
        id: 'taxi-4',
        label: 'Fahrgast Lagunenbucht → Palmenhain',
        minRank: 2,
        pay: 120,
        timeLimitSec: 85,
        stops: [
          s(320, 400, 'Fahrgast Lagunenbucht', 'pickup', PICKUP_HOLD),
          s(240, 160, 'Palmenhain', 'dropoff', DROP_HOLD, 2.0, 9),
        ],
      },
      {
        id: 'taxi-5',
        label: 'Fahrgast Werftweg → Neon Heights',
        minRank: 2,
        pay: 130,
        timeLimitSec: 95,
        stops: [
          s(-320, 320, 'Fahrgast Werftweg', 'pickup', PICKUP_HOLD),
          s(160, -160, 'Neon Heights', 'dropoff', DROP_HOLD, 2.0, 9),
        ],
      },
      {
        id: 'taxi-6',
        label: 'Fahrgast Hafenkai → Neon Heights (Eiltour)',
        minRank: 3,
        pay: 170,
        timeLimitSec: 110,
        stops: [
          s(-320, 480, 'Fahrgast Hafenkai', 'pickup', PICKUP_HOLD),
          s(160, -160, 'Neon Heights', 'dropoff', DROP_HOLD, 2.0, 9),
        ],
      },
      {
        id: 'taxi-7',
        label: 'Fahrgast Amselgasse → Lagunenbucht (Eiltour)',
        minRank: 3,
        pay: 175,
        timeLimitSec: 115,
        stops: [
          s(-80, -240, 'Fahrgast Amselgasse', 'pickup', PICKUP_HOLD),
          s(320, 400, 'Lagunenbucht', 'dropoff', DROP_HOLD, 2.0, 9),
        ],
      },
    ],
  },
  bus: {
    id: 'bus',
    title: 'Busfahrer',
    tagline: 'Linienbus: an jeder Haltestelle halten',
    description:
      'Übernimm den Stadtbus am Busbahnhof Neon Bay. Halte an jeder Haltestelle an, damit Fahrgäste ein- und aussteigen können, und bleib im Zeitplan.',
    rules: 'An jeder Haltestelle langsam heranfahren, anhalten und kurz warten (Türen auf).',
    contactName: 'Ole Brandt',
    contactRole: 'Fahrdienstleiter Busbahnhof',
    start: { x: 0, z: 80, yaw: Math.PI / 2, radius: 8, label: 'Busbahnhof Neon Bay' },
    vehicleId: 'stadtbus',
    vehicleName: 'Stadtbus',
    color: 0x4aa3ff,
    accent: '#4aa3ff',
    orders: [
      {
        id: 'bus-1',
        label: 'Linie 1: Marktplatz → Palmenhain',
        minRank: 1,
        pay: 100,
        timeLimitSec: 90,
        stops: [
          s(0, 160, 'Haltestelle Marktplatz', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(160, 160, 'Haltestelle Lagunenallee', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(240, 160, 'Haltestelle Palmenhain', 'stop', BUS_HOLD, BUS_SPEED, 9),
        ],
      },
      {
        id: 'bus-2',
        label: 'Linie 2: Kesselgasse → Hafenkai',
        minRank: 1,
        pay: 105,
        timeLimitSec: 95,
        stops: [
          s(-160, 80, 'Haltestelle Kesselgasse', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(-160, 240, 'Haltestelle Eisenkai', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(-320, 480, 'Haltestelle Hafenkai', 'stop', BUS_HOLD, BUS_SPEED, 9),
        ],
      },
      {
        id: 'bus-3',
        label: 'Linie 3: Amselgasse → Kesselgasse',
        minRank: 1,
        pay: 105,
        timeLimitSec: 95,
        stops: [
          s(-80, -240, 'Haltestelle Amselgasse', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(-240, -160, 'Haltestelle Neon Heights West', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(-160, 80, 'Haltestelle Kesselgasse', 'stop', BUS_HOLD, BUS_SPEED, 9),
        ],
      },
      {
        id: 'bus-4',
        label: 'Linie 4: Innenstadt → Lagunenbucht',
        minRank: 2,
        pay: 130,
        timeLimitSec: 110,
        stops: [
          s(0, 320, 'Haltestelle Innenstadt', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(160, 320, 'Haltestelle Innenstadt Ost', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(320, 320, 'Haltestelle Lagunenallee Süd', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(320, 400, 'Haltestelle Lagunenbucht', 'stop', BUS_HOLD, BUS_SPEED, 9),
        ],
      },
      {
        id: 'bus-5',
        label: 'Linie 5: Kurierdepot → Palmenhain',
        minRank: 2,
        pay: 135,
        timeLimitSec: 115,
        stops: [
          s(-80, -160, 'Haltestelle Marktweg', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(-80, -80, 'Haltestelle Kurierdepot', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(160, -160, 'Haltestelle Neon Heights', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(240, 160, 'Haltestelle Palmenhain', 'stop', BUS_HOLD, BUS_SPEED, 9),
        ],
      },
      {
        id: 'bus-6',
        label: 'Express 6: Hafenkai → Lagunenbucht',
        minRank: 3,
        pay: 165,
        timeLimitSec: 130,
        stops: [
          s(-320, 480, 'Haltestelle Hafenkai', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(-160, 400, 'Haltestelle Südkai', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(0, 400, 'Haltestelle Südallee', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(160, 320, 'Haltestelle Innenstadt Ost', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(320, 400, 'Haltestelle Lagunenbucht', 'stop', BUS_HOLD, BUS_SPEED, 9),
        ],
      },
      {
        id: 'bus-7',
        label: 'Express 7: Neon Heights → Grand Lagoon Hotel',
        minRank: 3,
        pay: 170,
        timeLimitSec: 135,
        stops: [
          s(160, -160, 'Haltestelle Neon Heights', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(160, 0, 'Haltestelle Neon Heights Tor', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(0, 0, 'Haltestelle Innenstadt', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(0, 160, 'Haltestelle Marktplatz', 'stop', BUS_HOLD, BUS_SPEED, 9),
          s(160, 160, 'Haltestelle Grand Lagoon Hotel', 'stop', BUS_HOLD, BUS_SPEED, 9),
        ],
      },
    ],
  },
  courier: {
    id: 'courier',
    title: 'Kurierfahrer',
    tagline: 'Pakete vom Depot in die Stadt liefern',
    description:
      'Lade am Kurierdepot Neon Heights Pakete ein und liefere sie mit dem Kurierwagen in der Stadt aus. Jede Tour gegen die Uhr bringt Trinkgeld.',
    rules: 'Paket am Depot holen, Empfänger anfahren und kurz halten. Schnell = Trinkgeld.',
    contactName: 'Mira Falk',
    contactRole: 'Disposition Kurierdepot',
    start: { x: -80, z: -80, yaw: 0, radius: 7, label: 'Kurierdepot Neon Heights' },
    vehicleId: 'kurier300',
    vehicleName: 'Kurierwagen',
    color: 0xffb347,
    accent: '#ffb347',
    orders: [
      {
        id: 'courier-1',
        label: 'Paket → Marktweg',
        minRank: 1,
        pay: 75,
        timeLimitSec: 65,
        stops: [
          s(-80, -80, 'Paket am Kurierdepot laden', 'pickup', PICKUP_HOLD),
          s(-80, -160, 'Empfänger Marktweg', 'dropoff', DROP_HOLD),
        ],
      },
      {
        id: 'courier-2',
        label: 'Paket → Neon Heights',
        minRank: 1,
        pay: 80,
        timeLimitSec: 75,
        stops: [
          s(-80, -80, 'Paket am Kurierdepot laden', 'pickup', PICKUP_HOLD),
          s(160, -160, 'Empfänger Neon Heights', 'dropoff', DROP_HOLD),
        ],
      },
      {
        id: 'courier-3',
        label: 'Paket → Innenstadt',
        minRank: 1,
        pay: 90,
        timeLimitSec: 85,
        stops: [
          s(-80, -80, 'Paket am Kurierdepot laden', 'pickup', PICKUP_HOLD),
          s(0, 320, 'Empfänger Innenstadt', 'dropoff', DROP_HOLD),
        ],
      },
      {
        id: 'courier-4',
        label: 'Paket → Palmenhain',
        minRank: 2,
        pay: 115,
        timeLimitSec: 90,
        stops: [
          s(-80, -80, 'Paket am Kurierdepot laden', 'pickup', PICKUP_HOLD),
          s(240, 160, 'Empfänger Palmenhain', 'dropoff', DROP_HOLD),
        ],
      },
      {
        id: 'courier-5',
        label: 'Paket → Lagunenbucht',
        minRank: 2,
        pay: 125,
        timeLimitSec: 100,
        stops: [
          s(-80, -80, 'Paket am Kurierdepot laden', 'pickup', PICKUP_HOLD),
          s(320, 400, 'Empfänger Lagunenbucht', 'dropoff', DROP_HOLD),
        ],
      },
      {
        id: 'courier-6',
        label: 'Eilpaket → Hafenkai',
        minRank: 3,
        pay: 150,
        timeLimitSec: 115,
        stops: [
          s(-80, -80, 'Eilpaket am Kurierdepot laden', 'pickup', PICKUP_HOLD),
          s(-320, 480, 'Empfänger Hafenkai', 'dropoff', DROP_HOLD),
        ],
      },
      {
        id: 'courier-7',
        label: 'Dorfpaket → Kiefernbrunn',
        minRank: 3,
        pay: 260,
        timeLimitSec: 210,
        stops: [
          s(-80, -80, 'Dorfpaket am Kurierdepot laden', 'pickup', PICKUP_HOLD),
          s(-960, -560, 'Empfänger Kiefernbrunn', 'dropoff', DROP_HOLD),
        ],
      },
    ],
  },
  muell: {
    id: 'muell',
    title: 'Müllabfuhr',
    tagline: 'Tonnen an der Straße einsammeln',
    description:
      'Fahr mit dem Müllwagen vom Betriebshof los. Halte an den Tonnen, sammle sie ein und bringe die Ladung zurück zum Betriebshof der Stadtreinigung.',
    rules: 'Am Tonnenstandort anhalten und sammeln (kurz warten). Volle Ladung zurück zum Betriebshof.',
    contactName: 'Bruno Kesh',
    contactRole: 'Schichtleiter Stadtreinigung',
    start: { x: -160, z: 320, yaw: 0, radius: 8, label: 'Betriebshof Stadtreinigung' },
    vehicleId: 'muellwagen',
    vehicleName: 'Müllwagen',
    color: 0x4fd15a,
    accent: '#4fd15a',
    orders: [
      {
        id: 'muell-1',
        label: 'Tour A: Kesselgasse & Marktweg',
        minRank: 1,
        pay: 110,
        timeLimitSec: 110,
        stops: [
          s(-160, 80, 'Tonnen Kesselgasse', 'collect', BIN_HOLD),
          s(-80, -160, 'Tonnen Marktweg', 'collect', BIN_HOLD),
          s(-160, 320, 'Betriebshof – Ladung abgeben', 'dropoff', DROP_HOLD, 2.0, 10),
        ],
      },
      {
        id: 'muell-2',
        label: 'Tour B: Eisenkai & Werftweg',
        minRank: 1,
        pay: 115,
        timeLimitSec: 110,
        stops: [
          s(-160, 240, 'Tonnen Eisenkai', 'collect', BIN_HOLD),
          s(-320, 320, 'Tonnen Werftweg', 'collect', BIN_HOLD),
          s(-160, 320, 'Betriebshof – Ladung abgeben', 'dropoff', DROP_HOLD, 2.0, 10),
        ],
      },
      {
        id: 'muell-3',
        label: 'Tour C: Lagunenbucht & Südallee',
        minRank: 1,
        pay: 120,
        timeLimitSec: 120,
        stops: [
          s(320, 400, 'Tonnen Lagunenbucht', 'collect', BIN_HOLD),
          s(160, 400, 'Tonnen Südallee', 'collect', BIN_HOLD),
          s(-160, 320, 'Betriebshof – Ladung abgeben', 'dropoff', DROP_HOLD, 2.0, 10),
        ],
      },
      {
        id: 'muell-4',
        label: 'Tour D: Palmenhain & Lagunenallee',
        minRank: 2,
        pay: 150,
        timeLimitSec: 130,
        stops: [
          s(240, 160, 'Tonnen Palmenhain', 'collect', BIN_HOLD),
          s(320, 320, 'Tonnen Lagunenallee Süd', 'collect', BIN_HOLD),
          s(160, 320, 'Tonnen Innenstadt Ost', 'collect', BIN_HOLD),
          s(-160, 320, 'Betriebshof – Ladung abgeben', 'dropoff', DROP_HOLD, 2.0, 10),
        ],
      },
      {
        id: 'muell-5',
        label: 'Tour E: Neon Heights & Kiez',
        minRank: 2,
        pay: 165,
        timeLimitSec: 145,
        stops: [
          s(160, -160, 'Tonnen Neon Heights', 'collect', BIN_HOLD),
          s(-80, -240, 'Tonnen Amselgasse', 'collect', BIN_HOLD),
          s(-240, -160, 'Tonnen Neon Heights West', 'collect', BIN_HOLD),
          s(-160, 320, 'Betriebshof – Ladung abgeben', 'dropoff', DROP_HOLD, 2.0, 10),
        ],
      },
      {
        id: 'muell-6',
        label: 'Großtour F: Hafen & Kiez',
        minRank: 3,
        pay: 195,
        timeLimitSec: 165,
        stops: [
          s(-320, 480, 'Tonnen Hafenkai', 'collect', BIN_HOLD),
          s(-320, 320, 'Tonnen Werftweg', 'collect', BIN_HOLD),
          s(-160, 80, 'Tonnen Kesselgasse', 'collect', BIN_HOLD),
          s(-80, -160, 'Tonnen Marktweg', 'collect', BIN_HOLD),
          s(-160, 320, 'Betriebshof – Ladung abgeben', 'dropoff', DROP_HOLD, 2.0, 10),
        ],
      },
      {
        id: 'muell-7',
        label: 'Großtour G: Süden & Palmenhain',
        minRank: 3,
        pay: 200,
        timeLimitSec: 170,
        stops: [
          s(320, 400, 'Tonnen Lagunenbucht', 'collect', BIN_HOLD),
          s(160, 400, 'Tonnen Südallee', 'collect', BIN_HOLD),
          s(320, 320, 'Tonnen Lagunenallee Süd', 'collect', BIN_HOLD),
          s(240, 160, 'Tonnen Palmenhain', 'collect', BIN_HOLD),
          s(-160, 320, 'Betriebshof – Ladung abgeben', 'dropoff', DROP_HOLD, 2.0, 10),
        ],
      },
    ],
  },
  tow: {
    id: 'tow',
    title: 'Abschleppdienst',
    tagline: 'Liegengebliebene Autos zur Werkstatt bringen',
    description:
      'Fahr mit dem Abschleppwagen vom Abschlepphof Eisenkai los. Häng das liegengebliebene Auto an und bringe es zur Werkstatt Schrauberei Kalle.',
    rules: 'Am Pannenauto anhalten und anhängen (kurz warten). Danach zur Werkstatt Schrauberei Kalle.',
    contactName: 'Kalle Borchert',
    contactRole: 'Werkstattmeister Abschlepphof',
    start: { x: -240, z: 240, yaw: Math.PI, radius: 8, label: 'Abschlepphof Eisenkai' },
    vehicleId: 'terraHauler',
    vehicleName: 'Abschleppwagen',
    color: 0xff8a3d,
    accent: '#ff8a3d',
    orders: [
      {
        id: 'tow-1',
        label: 'Panne Kesselgasse → Werkstatt',
        minRank: 1,
        pay: 120,
        timeLimitSec: 100,
        stops: [
          s(-160, 80, 'Pannenauto Kesselgasse', 'hook', HOOK_HOLD),
          s(-240, 200, 'Werkstatt Schrauberei Kalle', 'dropoff', DROP_HOLD, 2.0, 9),
        ],
      },
      {
        id: 'tow-2',
        label: 'Panne Lagunenallee → Werkstatt',
        minRank: 1,
        pay: 125,
        timeLimitSec: 110,
        stops: [
          s(240, 160, 'Pannenauto Lagunenallee', 'hook', HOOK_HOLD),
          s(-240, 200, 'Werkstatt Schrauberei Kalle', 'dropoff', DROP_HOLD, 2.0, 9),
        ],
      },
      {
        id: 'tow-3',
        label: 'Panne Marktweg → Werkstatt',
        minRank: 1,
        pay: 115,
        timeLimitSec: 100,
        stops: [
          s(-80, -160, 'Pannenauto Marktweg', 'hook', HOOK_HOLD),
          s(-240, 200, 'Werkstatt Schrauberei Kalle', 'dropoff', DROP_HOLD, 2.0, 9),
        ],
      },
      {
        id: 'tow-4',
        label: 'Panne Hafenkai → Werkstatt',
        minRank: 2,
        pay: 160,
        timeLimitSec: 130,
        stops: [
          s(-320, 480, 'Pannenauto Hafenkai', 'hook', HOOK_HOLD),
          s(-240, 200, 'Werkstatt Schrauberei Kalle', 'dropoff', DROP_HOLD, 2.0, 9),
        ],
      },
      {
        id: 'tow-5',
        label: 'Panne Neon Heights → Werkstatt',
        minRank: 2,
        pay: 165,
        timeLimitSec: 135,
        stops: [
          s(160, -160, 'Pannenauto Neon Heights', 'hook', HOOK_HOLD),
          s(-240, 200, 'Werkstatt Schrauberei Kalle', 'dropoff', DROP_HOLD, 2.0, 9),
        ],
      },
      {
        id: 'tow-6',
        label: 'Panne Lagunenbucht → Werkstatt (Eilauftrag)',
        minRank: 3,
        pay: 195,
        timeLimitSec: 150,
        stops: [
          s(320, 400, 'Pannenauto Lagunenbucht', 'hook', HOOK_HOLD),
          s(-240, 200, 'Werkstatt Schrauberei Kalle', 'dropoff', DROP_HOLD, 2.0, 9),
        ],
      },
      {
        id: 'tow-7',
        label: 'Panne Kiefernbrunn → Werkstatt (Eilauftrag)',
        minRank: 3,
        pay: 280,
        timeLimitSec: 240,
        stops: [
          s(-960, -560, 'Pannenauto Kiefernbrunn', 'hook', HOOK_HOLD),
          s(-240, 200, 'Werkstatt Schrauberei Kalle', 'dropoff', DROP_HOLD, 2.0, 9),
        ],
      },
    ],
  },
};

/* ------------------------------------------------------------------ Spielstand (additiv) */

export interface ShiftJobProgress {
  /** Abgeschlossene Schichten. */
  shifts: number;
  /** Rang 1–3 (alte Spielstände starten bei 1). */
  rank: number;
  /** Insgesamt erledigte Aufträge. */
  orders: number;
  /** Insgesamt verdientes Trinkgeld. */
  tips: number;
  /** Bester Schichtlohn. */
  bestPay: number;
}

export interface ShiftSave {
  jobs: Record<ShiftJobId, ShiftJobProgress>;
}

export interface ShiftSettlement {
  jobId: ShiftJobId;
  reason: 'complete' | 'timeout' | 'manual' | 'aborted';
  orders: number;
  km: number;
  tip: number;
  basePay: number;
  rankBonus: number;
  total: number;
  rankBefore: number;
  rankAfter: number;
  rankUp: boolean;
  shifts: number;
  shiftsToNextRank: number;
}

export function createDefaultShiftJobProgress(): ShiftJobProgress {
  return { shifts: 0, rank: 1, orders: 0, tips: 0, bestPay: 0 };
}

export function createDefaultShiftSave(): ShiftSave {
  const jobs = {} as Record<ShiftJobId, ShiftJobProgress>;
  for (const id of SHIFT_ORDER) jobs[id] = createDefaultShiftJobProgress();
  return { jobs };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function clampInt(value: unknown, min: number, max: number, fallback = min): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(min, Math.min(max, n));
}

/** Bereinigt den shifts-Teil eines Spielstands; alte Stände ohne shifts starten bei Rang 1. */
export function sanitizeShiftSave(raw: unknown): ShiftSave {
  const out = createDefaultShiftSave();
  const jobsRaw = asRecord(asRecord(raw).jobs);
  for (const id of SHIFT_ORDER) {
    const src = asRecord(jobsRaw[id]);
    const shifts = clampInt(src.shifts, 0, 1e6, 0);
    const storedRank = clampInt(src.rank, 1, SHIFT_MAX_RANK, 1);
    // Rang steigt nur durch Schichten und fällt nie unter den gespeicherten Rang.
    const rank = Math.max(storedRank, shiftRankForShifts(shifts));
    out.jobs[id] = {
      shifts,
      rank,
      orders: clampInt(src.orders, 0, 1e7, 0),
      tips: clampInt(src.tips, 0, 1e9, 0),
      bestPay: clampInt(src.bestPay, 0, 1e9, 0),
    };
  }
  return out;
}

/* ------------------------------------------------------------------ Handy & Karte */

export interface ShiftPhoneJob {
  id: string;
  title: string;
  tagline: string;
  category: string;
  status: 'open' | 'active' | 'completed';
  rewardLabel: string;
  bestTimeSec: number | null;
  completedCount: number;
}

/** Handy-Einträge (IDs mit Präfix „sh-“) für die Job-Liste im Missionen-Bereich. */
export function shiftsPhoneJobList(
  save: ShiftSave | undefined | null,
  activeId: ShiftJobId | null = null,
): ShiftPhoneJob[] {
  const data = save ?? createDefaultShiftSave();
  return SHIFT_ORDER.map((id) => {
    const def = SHIFT_DEFS[id];
    const prog = data.jobs?.[id] ?? createDefaultShiftJobProgress();
    const rank = Math.max(1, Math.min(SHIFT_MAX_RANK, prog.rank || 1));
    const sample = def.orders.find((order) => order.minRank <= rank) ?? def.orders[0]!;
    const pay = Math.round(sample.pay * shiftPayMultiplier(rank));
    const status: ShiftPhoneJob['status'] = activeId === id ? 'active' : prog.shifts > 0 ? 'completed' : 'open';
    const rankHint = shiftsToNextRank(prog.shifts, rank);
    return {
      id: `sh-${id}`,
      title: `Schicht: ${def.title}`,
      tagline: `${shiftRankLabel(rank)} · ${rankHint > 0 ? `noch ${rankHint} Schicht${rankHint === 1 ? '' : 'en'} bis Rang ${rank + 1}` : 'höchster Rang'} · ${def.contactName}`,
      category: 'job',
      status,
      rewardLabel: `ab $${pay} je Auftrag`,
      bestTimeSec: null,
      completedCount: prog.shifts,
    };
  });
}

export interface ShiftMapOverviewItem {
  id: ShiftJobId;
  title: string;
  contactName: string;
  contactRole: string;
  locationLabel: string;
  x: number;
  z: number;
  color: string;
  rankLabel: string;
  active: boolean;
  shiftCount: number;
}

/** Übersicht für die Karte: Standorte, Ansprechpartner und ob gerade eine Schicht läuft. */
export function shiftMapOverview(save: ShiftSave | undefined | null, activeId: ShiftJobId | null = null): ShiftMapOverviewItem[] {
  const data = save ?? createDefaultShiftSave();
  return SHIFT_ORDER.map((id) => {
    const def = SHIFT_DEFS[id];
    const prog = data.jobs?.[id] ?? createDefaultShiftJobProgress();
    return {
      id,
      title: def.title,
      contactName: def.contactName,
      contactRole: def.contactRole,
      locationLabel: def.start.label,
      x: def.start.x,
      z: def.start.z,
      color: def.accent,
      rankLabel: shiftRankLabel(Math.max(1, Math.min(SHIFT_MAX_RANK, prog.rank || 1))),
      active: activeId === id,
      shiftCount: prog.shifts,
    };
  });
}

export function formatShiftTime(seconds: number): string {
  const safe = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
