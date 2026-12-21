import { describe, expect, it } from 'vitest';
import { raumcodePruefen } from '../../net/raumcode.ts';
import { FakeWelt, fakeClient, type FakeClient } from '../../net/testFakeSupabase.ts';
import type { VerbindungsStatus } from '../../net/types.ts';
import { erstelleMehrspielerSession } from '../session.ts';
import type { MehrspielerOptionen, MehrspielerSession } from '../typen.ts';
import { erstelleEchtenClient, leseMpKonfig, MP_KONFIG_MELDUNG } from '../ui/client.ts';
import {
  mpFehlerText,
  mpLinkVoll,
  mpNamePruefen,
  mpLandPruefen,
  mpStatusText,
  mpVerbindungText,
  type MpSpeicher,
} from '../ui/helfer.ts';
import { erstelleMpSteuerung, type MpSteuerung, type MpSteuerungOptionen } from '../ui/steuerung.ts';

const T0 = 2_000_000;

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

function speicherAttrappe(start: Record<string, string> = {}): MpSpeicher & { daten: Record<string, string> } {
  const daten: Record<string, string> = { ...start };
  return {
    daten,
    getItem: (key) => (key in daten ? daten[key]! : null),
    setItem: (key, wert) => {
      daten[key] = wert;
    },
  };
}

interface Aufbau {
  steuerung: MpSteuerung;
  fake: FakeClient;
  sessionen: MehrspielerSession[];
  uhr: { jetzt: number };
  speicher: MpSpeicher & { daten: Record<string, string> };
  optionen: Partial<MpSteuerungOptionen>;
}

function baueSteuerung(
  welt: FakeWelt,
  uhr: { jetzt: number },
  extra: Partial<MpSteuerungOptionen> & { fake?: FakeClient } = {},
): Aufbau {
  const fake = extra.fake ?? fakeClient(welt);
  const sessionen: MehrspielerSession[] = [];
  const speicher = (extra.speicher as Aufbau['speicher'] | undefined) ?? speicherAttrappe();
  let nr = 0;
  const steuerung = erstelleMpSteuerung({
    client: fake,
    speicher,
    jetzt: () => uhr.jetzt,
    intervallMs: 0,
    basisUrl: () => 'https://fmplays.de/europa',
    erstelleSession: (optionen: MehrspielerOptionen) => {
      nr += 1;
      const s = erstelleMehrspielerSession({
        ...optionen,
        zufall: festerZufall(nr * 7919),
        taktAutomatisch: false,
      });
      return s.then((session) => {
        sessionen.push(session);
        return session;
      });
    },
    sessionExtra: { taktAutomatisch: false },
    ...extra,
  });
  return { steuerung, fake, sessionen, uhr, speicher, optionen: extra };
}

async function treteBei(
  welt: FakeWelt,
  uhr: { jetzt: number },
  name: string,
  land: string,
  code: string,
  extra: Partial<MpSteuerungOptionen> = {},
): Promise<Aufbau> {
  const aufbau = baueSteuerung(welt, uhr, extra);
  aufbau.steuerung.formularOeffnen();
  aufbau.steuerung.nameSetzen(name);
  aufbau.steuerung.landSetzen(land);
  aufbau.steuerung.raumcodeEingabeSetzen(code);
  await aufbau.steuerung.raumBeitreten();
  return aufbau;
}

async function legeRaumAn(
  welt: FakeWelt,
  uhr: { jetzt: number },
  name: string,
  land: string,
  extra: Partial<MpSteuerungOptionen> = {},
): Promise<Aufbau> {
  const aufbau = baueSteuerung(welt, uhr, extra);
  aufbau.steuerung.formularOeffnen();
  aufbau.steuerung.nameSetzen(name);
  aufbau.steuerung.landSetzen(land);
  await aufbau.steuerung.raumAnlegen();
  return aufbau;
}

describe('Mehrspieler-Oberflaeche: Helfer und Konfiguration', () => {
  it('liest Konfiguration: fehlende URL oder Key deaktivieren, kein Absturz', () => {
    const leer = leseMpKonfig({});
    expect(leer.bereit).toBe(false);
    expect(leer.meldung).toBe(MP_KONFIG_MELDUNG);
    expect(leseMpKonfig({ VITE_SUPABASE_URL: 'https://x.test' }).bereit).toBe(false);
    expect(leseMpKonfig({ VITE_SUPABASE_ANON_KEY: 'key' }).bereit).toBe(false);
    expect(leseMpKonfig({ VITE_SUPABASE_URL: 'kein-link', VITE_SUPABASE_ANON_KEY: 'key' }).bereit).toBe(false);
    const ok = leseMpKonfig({ VITE_SUPABASE_URL: 'https://x.test', VITE_SUPABASE_ANON_KEY: 'key' });
    expect(ok).toMatchObject({ bereit: true, url: 'https://x.test', anonKey: 'key', meldung: null });
    const next = leseMpKonfig({ NEXT_PUBLIC_SUPABASE_URL: 'https://y.test', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'k2' });
    expect(next.bereit).toBe(true);
  });

  it('echter Client wird nur mit gueltiger Konfiguration gebaut', () => {
    const client = erstelleEchtenClient('https://x.test', 'oeffentlicher-schluessel');
    expect(typeof client.from).toBe('function');
    expect(typeof client.channel).toBe('function');
  });

  it('Name, Land und Code pruefen', () => {
    expect(mpNamePruefen('  Max  ')).toMatchObject({ ok: true, wert: 'Max' });
    expect(mpNamePruefen('').ok).toBe(false);
    expect(mpNamePruefen('x'.repeat(25)).ok).toBe(false);
    expect(mpLandPruefen('DE')).toMatchObject({ ok: true, wert: 'de' });
    expect(mpLandPruefen('XX').ok).toBe(false);
    expect(mpLandPruefen('deutschland').ok).toBe(false);
  });

  it('Link, Status und Fehlertexte', () => {
    expect(mpLinkVoll('abc234', 'https://fmplays.de/europa')).toBe('https://fmplays.de/europa#/raum/ABC234');
    expect(mpLinkVoll('abc234')).toBe('#/raum/ABC234');
    expect(mpStatusText('wartend')).toBe('Wartend');
    expect(mpStatusText('laeuft')).toBe('Spiel läuft');
    expect(mpVerbindungText('online')).toBe('Verbunden');
    expect(mpVerbindungText('offline')).toBe('Offline');
    expect(mpFehlerText(new Error('kaputt'))).toBe('kaputt');
  });
});

describe('Mehrspieler-Oberflaeche: Ablauf mit Attrappe', () => {
  it('ohne Server-Zugang: Knopf-Logik deaktiviert, Aktionen setzen klare Meldung, kein Wurf', async () => {
    const uhr = { jetzt: T0 };
    const steuerung = erstelleMpSteuerung({
      client: null,
      konfigMeldung: MP_KONFIG_MELDUNG,
      speicher: speicherAttrappe(),
      intervallMs: 0,
    });
    expect(steuerung.zustand().konfiguriert).toBe(false);
    steuerung.formularOeffnen();
    expect(steuerung.zustand().ansicht).toBe('aus');
    expect(steuerung.zustand().fehler).toBe(MP_KONFIG_MELDUNG);
    steuerung.nameSetzen('Max');
    steuerung.landSetzen('de');
    await steuerung.raumAnlegen();
    expect(steuerung.zustand().fehler).toBe(MP_KONFIG_MELDUNG);
    await steuerung.raumBeitreten();
    expect(steuerung.zustand().ansicht).toBe('aus');
    expect(steuerung.zustand().code).toBeNull();
    expect(uhr.jetzt).toBe(T0);
  });

  it('Raum anlegen: 6-stelliger Code, Link, Lobby mit Spielerliste, Host-Flag', async () => {
    const welt = new FakeWelt({ jetzt: () => T0 });
    const host = await legeRaumAn(welt, { jetzt: T0 }, 'Max', 'de');
    const z = host.steuerung.zustand();
    expect(raumcodePruefen(z.code ?? '')).toBe(true);
    expect(z.ansicht).toBe('lobby');
    expect(z.link).toBe(`https://fmplays.de/europa#/raum/${z.code}`);
    expect(z.status).toBe('wartend');
    expect(z.binHost).toBe(true);
    expect(z.verbindung).toBe('online');
    expect(z.spieler).toHaveLength(1);
    expect(z.spieler[0]).toMatchObject({ name: 'Max', landId: 'de', istHost: true, istIch: true, verbunden: true });
    expect(z.ichId).not.toBe('');

    // Gespeichert fuer den naechsten Besuch.
    expect(host.speicher.daten['europa.mp.name']).toBe('Max');
    expect(host.speicher.daten['europa.mp.land']).toBe('de');
  });

  it('Raum beitreten: Gast sieht Host und beide in der Liste, nur Host startet', async () => {
    const uhr = { jetzt: T0 };
    const welt = new FakeWelt({ jetzt: () => uhr.jetzt });
    const host = await legeRaumAn(welt, uhr, 'Max', 'de');
    const code = host.steuerung.zustand().code!;
    uhr.jetzt += 1000;
    const gast = await treteBei(welt, uhr, 'Ben', 'fr', code);
    const gz = gast.steuerung.zustand();
    expect(gz.ansicht).toBe('lobby');
    expect(gz.binHost).toBe(false);
    expect(gz.spieler.map((p) => p.name)).toEqual(['Max', 'Ben']);
    expect(gz.spieler.find((p) => p.name === 'Max')?.istHost).toBe(true);
    expect(gz.spieler.find((p) => p.name === 'Ben')?.istIch).toBe(true);

    // Gast darf nicht starten.
    await gast.steuerung.spielStarten();
    expect(gast.steuerung.zustand().ansicht).toBe('lobby');
    expect(gast.steuerung.zustand().fehler).toContain('Nur der Host');
    expect(welt.rooms[0]!.status).toBe('wartend');

    // Host startet: Raumstatus laeuft, Ansicht Raum.
    await host.steuerung.spielStarten();
    expect(welt.rooms[0]!.status).toBe('laeuft');
    expect(host.steuerung.zustand().status).toBe('laeuft');
    expect(host.steuerung.zustand().ansicht).toBe('raum');

    // Gast bekommt den Status beim Abgleich und wechselt in den Raum.
    await gast.steuerung.aktualisiere();
    expect(gast.steuerung.zustand().status).toBe('laeuft');
    expect(gast.steuerung.zustand().ansicht).toBe('raum');
  });

  it('falscher oder fehlender Code: klare Meldung, kein Raum', async () => {
    const uhr = { jetzt: T0 };
    const welt = new FakeWelt({ jetzt: () => uhr.jetzt });
    const versuch = await (async () => {
      const aufbau = baueSteuerung(welt, uhr);
      aufbau.steuerung.formularOeffnen();
      aufbau.steuerung.nameSetzen('Max');
      aufbau.steuerung.landSetzen('de');
      aufbau.steuerung.raumcodeEingabeSetzen('ABC');
      await aufbau.steuerung.raumBeitreten();
      return aufbau;
    })();
    expect(versuch.steuerung.zustand().ansicht).toBe('formular');
    expect(versuch.steuerung.zustand().fehler).toContain('ungültig');

    const gast = await treteBei(welt, uhr, 'Ben', 'fr', 'ABC234');
    expect(gast.steuerung.zustand().ansicht).toBe('formular');
    expect(gast.steuerung.zustand().fehler).toContain('keinen Raum');
    expect(gast.sessionen).toHaveLength(0);
  });

  it('Land schon belegt: Gast bekommt die Meldung und bleibt im Formular', async () => {
    const uhr = { jetzt: T0 };
    const welt = new FakeWelt({ jetzt: () => uhr.jetzt });
    const host = await legeRaumAn(welt, uhr, 'Max', 'de');
    const gast = await treteBei(welt, uhr, 'Ben', 'de', host.steuerung.zustand().code!);
    expect(gast.steuerung.zustand().ansicht).toBe('formular');
    expect(gast.steuerung.zustand().fehler).toContain('Land');
  });

  it('Raum-Link (#/raum/CODE): mit gespeichertem Namen direkt rein, sonst Formular mit Code', async () => {
    const uhr = { jetzt: T0 };
    const welt = new FakeWelt({ jetzt: () => uhr.jetzt });
    const host = await legeRaumAn(welt, uhr, 'Max', 'de');
    const code = host.steuerung.zustand().code!;

    // Ohne gespeicherte Daten: Formular mit Code und Hinweis.
    const fremd = baueSteuerung(welt, uhr, { speicher: speicherAttrappe() });
    await fremd.steuerung.starteMitHash(`#/raum/${code}`);
    expect(fremd.steuerung.zustand().ansicht).toBe('formular');
    expect(fremd.steuerung.zustand().raumcodeEingabe).toBe(code);
    expect(fremd.steuerung.zustand().hinweis).toContain('Raum-Link');

    // Mit gespeichertem Namen und Land: direkt in die Lobby.
    const wieder = baueSteuerung(welt, uhr, {
      speicher: speicherAttrappe({ 'europa.mp.name': 'Ben', 'europa.mp.land': 'fr' }),
    });
    await wieder.steuerung.starteMitHash(`#/raum/${code}`);
    const z = wieder.steuerung.zustand();
    expect(z.ansicht).toBe('lobby');
    expect(z.code).toBe(code);
    expect(z.ichId).not.toBe('');
    expect(z.spieler.some((p) => p.name === 'Ben' && p.landId === 'fr')).toBe(true);
    expect(z.spieler.some((p) => p.name === 'Max' && p.istHost)).toBe(true);
  });

  it('im Raum: Stand kommt aus aufStand, Befehl geht als befehlSenden und wirkt beim Host', async () => {
    const uhr = { jetzt: T0 };
    const welt = new FakeWelt({ jetzt: () => uhr.jetzt });
    const host = await legeRaumAn(welt, uhr, 'Max', 'de');
    const code = host.steuerung.zustand().code!;
    uhr.jetzt += 1000;
    const gast = await treteBei(welt, uhr, 'Ben', 'fr', code);
    await host.sessionen[0]!.starte();
    await gast.sessionen[0]!.starte();
    await warte();
    await host.sessionen[0]!.tickJetzt();
    await warte();
    await gast.sessionen[0]!.wartungJetzt();
    await warte();
    await host.steuerung.aktualisiere();
    await gast.steuerung.aktualisiere();

    expect(host.steuerung.zustand().stand).not.toBeNull();
    expect(gast.steuerung.zustand().stand).not.toBeNull();
    expect(gast.steuerung.zustand().meinLand).toBe('fr');
    expect(gast.steuerung.zustand().stand!.tick).toBe(host.steuerung.zustand().stand!.tick);

    // Gast baut in Paris (id c20 im Test).
    const ok = await gast.steuerung.befehlSenden({ type: 'buildUnit', cityId: 'c20', unit: 'infantry', count: 1 });
    expect(ok).toBe(true);
    await host.sessionen[0]!.tickJetzt();
    await warte();
    await gast.sessionen[0]!.wartungJetzt();
    await warte();
    await host.steuerung.aktualisiere();
    await gast.steuerung.aktualisiere();

    const hostStand = host.steuerung.zustand().stand!;
    expect(hostStand.spielstand.builds.some((b) => b.nationId === 'FR')).toBe(true);
    const gastStand = gast.steuerung.zustand().stand!;
    expect(gastStand.version).toBe(hostStand.version);
    expect(gastStand.tick).toBe(hostStand.tick);
    expect(gastStand.spielstand.builds.some((b) => b.nationId === 'FR')).toBe(true);
  });

  it('Verbindungsstatus und Reconnect: offline -> online, Stand wird nachgeladen', async () => {
    const uhr = { jetzt: T0 };
    const welt = new FakeWelt({ jetzt: () => uhr.jetzt });
    let online = true;
    const handler: Array<(wert: boolean) => void> = [];
    const netzQuelle = {
      online: () => online,
      aufAenderung: (h: (wert: boolean) => void) => {
        handler.push(h);
        return () => {
          const i = handler.indexOf(h);
          if (i >= 0) handler.splice(i, 1);
        };
      },
    };
    const setzeNetz = (wert: boolean) => {
      online = wert;
      for (const h of handler.slice()) h(wert);
    };
    const host = await legeRaumAn(welt, uhr, 'Max', 'de');
    const code = host.steuerung.zustand().code!;
    uhr.jetzt += 1000;
    const gast = await treteBei(welt, uhr, 'Ben', 'fr', code, { sessionExtra: { taktAutomatisch: false, netzStatusQuelle: netzQuelle } });
    await host.sessionen[0]!.starte();
    await gast.sessionen[0]!.starte();
    await warte();
    await host.sessionen[0]!.tickJetzt();
    await gast.steuerung.aktualisiere();
    const vorherVersion = gast.steuerung.zustand().stand!.version;
    const gastId = gast.steuerung.zustand().ichId;

    setzeNetz(false);
    await gast.steuerung.aktualisiere();
    const statusOffline: VerbindungsStatus = gast.steuerung.zustand().verbindung;
    expect(statusOffline).toBe('offline');

    // Host tickt weiter, waehrend der Gast offline ist.
    uhr.jetzt += 2000;
    await host.sessionen[0]!.tickJetzt();
    await host.sessionen[0]!.tickJetzt();
    await warte();

    setzeNetz(true);
    await gast.steuerung.reconnect();
    await warte(30);
    await gast.steuerung.aktualisiere();
    const gz = gast.steuerung.zustand();
    expect(gz.verbindung).toBe('online');
    expect(gz.ichId).toBe(gastId);
    expect(gz.stand!.version).toBeGreaterThan(vorherVersion);
    expect(gz.stand!.version).toBe(host.steuerung.zustand().stand!.version);
    // Kein Doppel-Spieler.
    expect(welt.players.filter((p) => p.raum === welt.rooms[0]!.id)).toHaveLength(2);
  });

  it('Raum verlassen ruft beende() auf und setzt die Oberflaeche zurueck', async () => {
    const uhr = { jetzt: T0 };
    const welt = new FakeWelt({ jetzt: () => uhr.jetzt });
    const host = await legeRaumAn(welt, uhr, 'Max', 'de');
    const code = host.steuerung.zustand().code!;
    const session = host.sessionen[0]!;
    let beendet = 0;
    const original = session.beende.bind(session);
    session.beende = async () => {
      beendet += 1;
      await original();
    };
    await host.steuerung.verlassen();
    expect(beendet).toBe(1);
    const z = host.steuerung.zustand();
    expect(z.ansicht).toBe('aus');
    expect(z.code).toBeNull();
    expect(z.spieler).toHaveLength(0);
    expect(z.stand).toBeNull();
    // Raum-Eintrag als nicht verbunden markiert.
    expect(welt.players[0]!.verbunden).toBe(false);
  });

  it('Raum verlassen als Gast: beende() schliesst den Kanal', async () => {
    const uhr = { jetzt: T0 };
    const welt = new FakeWelt({ jetzt: () => uhr.jetzt });
    const host = await legeRaumAn(welt, uhr, 'Max', 'de');
    const gast = await treteBei(welt, uhr, 'Ben', 'fr', host.steuerung.zustand().code!);
    expect(welt.kanaele.length).toBe(2);
    await gast.steuerung.verlassen();
    expect(gast.steuerung.zustand().ansicht).toBe('aus');
    expect(welt.kanaele.length).toBe(1);
    expect(welt.players.filter((p) => p.raum === welt.rooms[0]!.id)).toHaveLength(2);
    expect(welt.players.find((p) => p.name === 'Ben')!.verbunden).toBe(false);
  });
});
