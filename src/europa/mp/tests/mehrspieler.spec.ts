import { describe, expect, it } from 'vitest';
import { raumcodePruefen } from '../../net/raumcode.ts';
import type { NetzStatusQuelle } from '../../net/roomClient.ts';
import { FakeWelt, fakeClient, type FakeClient } from '../../net/testFakeSupabase.ts';
import { erstelleMehrspielerSession } from '../session.ts';
import type { MehrspielerOptionen, MehrspielerSession } from '../typen.ts';

const T0 = 1_000_000;
const PARIS = 'c20';

function festerZufall(start: number): () => number {
  let seed = start;
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

async function warte(runden = 12): Promise<void> {
  for (let i = 0; i < runden; i += 1) {
    await new Promise((aufloesen) => setTimeout(aufloesen, 0));
  }
}

interface Pruefstand {
  welt: FakeWelt;
  uhr: { jetzt: number };
  neu(
    name: string,
    landId: string,
    raumcode?: string,
    extra?: Partial<MehrspielerOptionen>,
  ): Promise<{ s: MehrspielerSession; fake: FakeClient }>;
  netzQuelle(): { quelle: NetzStatusQuelle; setze(online: boolean): void };
}

function neuerPruefstand(): Pruefstand {
  const uhr = { jetzt: T0 };
  const welt = new FakeWelt({ jetzt: () => uhr.jetzt });
  let nr = 0;
  return {
    welt,
    uhr,
    async neu(name, landId, raumcode, extra) {
      nr += 1;
      const fake = fakeClient(welt);
      const s = await erstelleMehrspielerSession({
        client: fake,
        spielerName: name,
        landId,
        raumcode,
        jetzt: () => uhr.jetzt,
        zufall: festerZufall(nr * 7919),
        taktAutomatisch: false,
        ...extra,
      });
      return { s, fake };
    },
    netzQuelle() {
      let online = true;
      const handler: Array<(wert: boolean) => void> = [];
      return {
        quelle: {
          online: () => online,
          aufAenderung: (h) => {
            handler.push(h);
            return () => {
              const i = handler.indexOf(h);
              if (i >= 0) handler.splice(i, 1);
            };
          },
        },
        setze(wert: boolean) {
          online = wert;
          for (const h of handler.slice()) h(wert);
        },
      };
    },
  };
}

describe('Mehrspieler-Sitzung (Europa-Krone)', () => {
  it('Raum anlegen und beitreten: Code, Link, Laender, Spielerliste, KI-Laender', async () => {
    const stand = neuerPruefstand();
    const host = await stand.neu('Max', 'de');
    expect(raumcodePruefen(host.s.raumcode())).toBe(true);
    expect(host.s.raumLink()).toBe(`#/raum/${host.s.raumcode()}`);
    expect(host.s.istHost()).toBe(true);
    expect(host.s.meinLand()).toBe('de');
    expect(host.s.spielerListe().map((p) => p.name)).toEqual(['Max']);

    stand.uhr.jetzt += 1000;
    const gast = await stand.neu('Ben', 'fr', host.s.raumcode());
    expect(gast.s.istHost()).toBe(false);
    expect(gast.s.meinLand()).toBe('fr');
    expect(gast.s.raumcode()).toBe(host.s.raumcode());
    expect(host.s.spielerListe().map((p) => p.name)).toEqual(['Max', 'Ben']);
    expect(host.s.spielerListe()[0]!.istHost).toBe(true);
    expect(host.s.spielerListe()[1]!.istIch).toBe(false);

    await host.s.starte();
    await gast.s.starte();
    await warte();

    const hostStand = host.s.aktuellerStand();
    expect(hostStand).not.toBeNull();
    expect(hostStand!.tick).toBe(0);
    expect(hostStand!.version).toBe(1);
    const spiel = hostStand!.spielstand;
    expect(Object.keys(spiel.nations)).toHaveLength(47);
    expect(spiel.players[host.s.spielerId()]?.kind).toBe('human');
    expect(spiel.players[gast.s.spielerId()]?.kind).toBe('human');
    expect(spiel.players[host.s.spielerId()]?.nationId).toBe('DE');
    expect(spiel.players[gast.s.spielerId()]?.nationId).toBe('FR');
    expect(spiel.nations.DE.playerId).toBe(host.s.spielerId());
    expect(spiel.nations.FR.playerId).toBe(gast.s.spielerId());
    expect(spiel.players['ai-de']).toBeUndefined();
    expect(spiel.players['ai-fr']).toBeUndefined();
    expect(spiel.players['ai-pl']?.kind).toBe('ai');
    const kiAnzahl = Object.values(spiel.players).filter((p) => p.kind === 'ai').length;
    expect(kiAnzahl).toBe(45);

    // Stand kommt beim Gast an.
    expect(gast.s.aktuellerStand()?.version).toBe(1);
    expect(gast.s.aktuellerStand()?.tick).toBe(0);
  });

  it('Befehl fliesst vom Gast zum Host, Stand kommt zurueck, KI-Laender ziehen mit', async () => {
    const stand = neuerPruefstand();
    const host = await stand.neu('Max', 'de');
    stand.uhr.jetzt += 1000;
    const gast = await stand.neu('Ben', 'fr', host.s.raumcode());
    await host.s.starte();
    await gast.s.starte();
    await warte();

    await gast.s.befehlSenden({ type: 'buildUnit', cityId: PARIS, unit: 'infantry', count: 1 });
    await host.s.tickJetzt();
    await warte();

    const hostStand = host.s.aktuellerStand()!;
    expect(hostStand.tick).toBe(1);
    expect(hostStand.version).toBe(2);
    const buildsFr = hostStand.spielstand.builds.filter((b) => b.nationId === 'FR');
    expect(buildsFr).toHaveLength(1);
    expect(buildsFr[0]!.cityId).toBe(PARIS);
    expect(buildsFr[0]!.ticksLeft).toBe(2);

    // Gast bekommt den neuen Stand zurueck.
    expect(gast.s.aktuellerStand()?.tick).toBe(1);
    expect(gast.s.aktuellerStand()?.version).toBe(2);
    expect(gast.s.aktuellerStand()?.spielstand.builds.some((b) => b.nationId === 'FR')).toBe(true);

    // KI-Laender (alle ausser DE und FR) sind auf dem Host aktiv.
    for (let i = 0; i < 2; i += 1) await host.s.tickJetzt();
    const spiel = host.s.aktuellerStand()!.spielstand;
    const kiBuilds = spiel.events.filter(
      (e) => e.type === 'build' && e.actorId !== 'DE' && e.actorId !== 'FR',
    );
    expect(kiBuilds.length).toBeGreaterThan(0);
    // Menschliche Nationen werden nicht von der KI gespielt.
    expect(spiel.builds.some((b) => b.nationId === 'DE')).toBe(false);
  });

  it('Host-Wechsel nach 15 s: neuer Host tickt weiter, kein Doppel-Host', async () => {
    const stand = neuerPruefstand();
    const a = await stand.neu('Anna', 'de');
    stand.uhr.jetzt += 1000;
    const b = await stand.neu('Ben', 'fr', a.s.raumcode());
    stand.uhr.jetzt += 1000;
    const c = await stand.neu('Carla', 'it', a.s.raumcode());

    await a.s.starte();
    await b.s.starte();
    await c.s.starte();
    await warte();
    await a.s.tickJetzt();
    expect(a.s.aktuellerStand()?.tick).toBe(1);

    // Alle melden sich: Host lebt.
    stand.uhr.jetzt = T0 + 5000;
    await Promise.all([a.s.wartungJetzt(), b.s.wartungJetzt(), c.s.wartungJetzt()]);

    // Genau 15 s seit dem letzten Lebenszeichen des Hosts: noch kein Wechsel.
    stand.uhr.jetzt = T0 + 5000 + 15_000;
    await b.s.wartungJetzt();
    expect(b.s.istHost()).toBe(false);
    expect(a.s.istHost()).toBe(true);

    // 1 ms spaeter ist der Host stumm: Ben (laenger dabei als Carla) uebernimmt.
    stand.uhr.jetzt += 1;
    await b.s.wartungJetzt();
    await warte();
    await c.s.wartungJetzt();
    await warte();

    expect(b.s.istHost()).toBe(true);
    expect(c.s.istHost()).toBe(false);
    expect(a.s.istHost()).toBe(false);
    const hosts = [a, b, c].filter((x) => x.s.istHost());
    expect(hosts).toHaveLength(1);
    expect(stand.welt.rooms[0]!.host_spieler_id).toBe(b.s.spielerId());

    // Der neue Host tickt genau einmal weiter, der alte nicht mehr.
    const vorher = b.s.aktuellerStand()?.tick ?? 0;
    await b.s.tickJetzt();
    await a.s.tickJetzt();
    await b.s.tickJetzt();
    await warte();
    expect(b.s.aktuellerStand()?.tick).toBe(vorher + 2);
    // Der alte Host rechnet nicht mit; er sieht nur den Stand des neuen Hosts.
    expect(a.s.aktuellerStand()?.tick).toBe(vorher + 2);
    expect(a.s.aktuellerStand()?.version).toBe(b.s.aktuellerStand()?.version);
    expect(stand.welt.saves[0]!.version).toBe(b.s.aktuellerStand()?.version);
  });

  it('Reconnect behaelt die Spieler-ID, laedt den Stand neu und legt keinen Doppel-Spieler an', async () => {
    const stand = neuerPruefstand();
    const host = await stand.neu('Max', 'de');
    const netz = stand.netzQuelle();
    stand.uhr.jetzt += 1000;
    const gast = await stand.neu('Ben', 'fr', host.s.raumcode(), { netzStatusQuelle: netz.quelle });

    await host.s.starte();
    await gast.s.starte();
    await warte();
    const gastId = gast.s.spielerId();
    expect(gast.s.aktuellerStand()?.version).toBe(1);

    // Verbindung des Gastes weg.
    netz.setze(false);
    expect(gast.s.verbindungsStatus()).toBe('offline');

    // Host laeuft weiter.
    stand.uhr.jetzt += 2000;
    await host.s.tickJetzt();
    await host.s.tickJetzt();
    await warte();
    const hostVersion = host.s.aktuellerStand()!.version;
    expect(host.s.aktuellerStand()!.tick).toBe(2);

    // Verbindung wieder da: Reconnect.
    netz.setze(true);
    await warte(30);

    expect(gast.s.verbindungsStatus()).toBe('online');
    expect(gast.s.spielerId()).toBe(gastId);
    expect(gast.s.istHost()).toBe(false);
    expect(gast.s.aktuellerStand()?.version).toBe(hostVersion);
    expect(gast.s.aktuellerStand()?.tick).toBe(2);

    // Kein Doppel-Spieler in der Datenbank oder Liste.
    const spielerZeilen = stand.welt.players.filter((p) => p.raum === host.s.raumId());
    expect(spielerZeilen).toHaveLength(2);
    expect(spielerZeilen.filter((p) => p.user_id === gast.fake.aktuellerNutzer())).toHaveLength(1);
    expect(gast.s.spielerListe().map((p) => p.id)).toEqual([host.s.spielerId(), gastId]);
    expect(stand.welt.rooms[0]!.spielerzahl).toBe(2);
  });

  it('Befehle werden nur einmal angewendet, alte Befehle nicht erneut ausgefuehrt', async () => {
    const stand = neuerPruefstand();
    const host = await stand.neu('Max', 'de');
    stand.uhr.jetzt += 1000;
    const gast = await stand.neu('Ben', 'fr', host.s.raumcode());
    await host.s.starte();
    await gast.s.starte();
    await warte();

    await gast.s.befehlSenden({ type: 'buildUnit', cityId: PARIS, unit: 'infantry', count: 1 });
    for (let i = 0; i < 5; i += 1) {
      await host.s.tickJetzt();
    }
    let spiel = host.s.aktuellerStand()!.spielstand;
    expect(spiel.tick).toBe(5);
    const fertig = spiel.events.filter(
      (e) => e.type === 'build' && e.actorId === 'FR' && e.text.includes('stellt 1 Infanterie in Paris fertig'),
    );
    expect(fertig).toHaveLength(1);
    const baut = spiel.events.filter((e) => e.type === 'build' && e.actorId === 'FR' && e.text.includes('baut'));
    expect(baut).toHaveLength(1);
    expect(spiel.builds.filter((b) => b.nationId === 'FR')).toHaveLength(0);

    // Alter Befehl aus Runde 0 wird nicht erneut ausgefuehrt.
    stand.welt.zeileAnlegen(
      'europa_commands',
      {
        raum: host.s.raumId(),
        spieler: gast.s.spielerId(),
        runde: 0,
        befehl: { spielId: `spiel-${host.s.raumcode()}`, typ: 'buildUnit', cityId: PARIS, unit: 'infantry', count: 1 },
      },
      new Date(stand.uhr.jetzt).toISOString(),
    );
    await host.s.tickJetzt();
    spiel = host.s.aktuellerStand()!.spielstand;
    expect(spiel.tick).toBe(6);
    expect(spiel.builds.filter((b) => b.nationId === 'FR')).toHaveLength(0);
    const bautDanach = spiel.events.filter((e) => e.type === 'build' && e.actorId === 'FR' && e.text.includes('baut'));
    expect(bautDanach).toHaveLength(1);

    // Befehl in der aktuellen Runde: zwei gleichzeitige Ticks wenden ihn nur einmal an.
    await warte();
    await gast.s.befehlSenden({ type: 'buildUnit', cityId: PARIS, unit: 'infantry', count: 1 });
    await Promise.all([host.s.tickJetzt(), host.s.tickJetzt()]);
    spiel = host.s.aktuellerStand()!.spielstand;
    const aktive = spiel.builds.filter((b) => b.nationId === 'FR');
    const gebaut = spiel.events.filter((e) => e.type === 'build' && e.actorId === 'FR' && e.text.includes('baut'));
    expect(aktive).toHaveLength(1);
    expect(gebaut).toHaveLength(2);
  });
});
