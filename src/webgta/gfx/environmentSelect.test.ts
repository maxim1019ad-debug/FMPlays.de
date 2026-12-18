import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {
  ENVIRONMENT_BASE_INTENSITY,
  ENVIRONMENT_HDRI_FILES,
  ENVIRONMENT_KINDS,
  OVERCAST_GLOOM_THRESHOLD,
  environmentHdriUrl,
  environmentIntensity,
  environmentSwitchDip,
  lowEnvironmentColor,
  selectEnvironment,
} from './environmentSelect.ts';

const HDRI_DIR = path.resolve(process.cwd(), 'public/assets/webgta/hdri');

test('Umgebungsauswahl: Tag, Sonnenuntergang, Nacht und Regen wählen die richtige Karte', () => {
  // Mittag, klar → Tag-HDRI.
  assert.equal(selectEnvironment({ nightFactor: 0, sunAltitude: 0.95, gloom: 0.03 }), 'day');
  // Golden Hour (Sonne tief, noch nicht Nacht) → Sonnenuntergang.
  assert.equal(selectEnvironment({ nightFactor: 0.06, sunAltitude: 0.1, gloom: 0.03 }), 'sunset');
  // Volle Nacht → Nacht-HDRI mit Stadtlicht.
  assert.equal(selectEnvironment({ nightFactor: 0.95, sunAltitude: -0.6, gloom: 0.03 }), 'night');
  // Regen am Tag → Bewölkt/Regen-HDRI.
  assert.equal(selectEnvironment({ nightFactor: 0, sunAltitude: 0.9, gloom: 0.66 }), 'overcast');
  // Starke Bewölkung am Abend → ebenfalls Bewölkt/Regen.
  assert.equal(selectEnvironment({ nightFactor: 0.1, sunAltitude: 0.2, gloom: 0.5 }), 'overcast');
  // Leichte Bewölkung (cloudy ≈ 0.32) bleibt unter der Schwelle → Tageszeit-Karte.
  assert.equal(selectEnvironment({ nightFactor: 0, sunAltitude: 0.9, gloom: 0.32 }), 'day');
  assert.ok(0.32 < OVERCAST_GLOOM_THRESHOLD);
  // Ohne sonnenAltitude entscheidet nightFactor.
  assert.equal(selectEnvironment({ nightFactor: 0.2 }), 'sunset');
  assert.equal(selectEnvironment({ nightFactor: 0.0 }), 'day');
  // Regen in der Nacht: Nachtkarte gewinnt (Neon-Stadtlicht), Intensität dämpft das Wetter.
  assert.equal(selectEnvironment({ nightFactor: 0.9, sunAltitude: -0.5, gloom: 0.66 }), 'night');
});

test('Umgebungsauswahl: Niedrig (hdri: false) nutzt kein HDRI', () => {
  assert.equal(selectEnvironment({ nightFactor: 0, sunAltitude: 0.9, hdri: false }), null);
  assert.equal(selectEnvironment({ nightFactor: 0.95, hdri: false }), null);
  assert.equal(selectEnvironment({ nightFactor: 0, gloom: 0.7, hdri: false }), null);
  // Standard (ohne hdri-Angabe) nutzt HDRI.
  assert.equal(selectEnvironment({ nightFactor: 0, sunAltitude: 0.9 }), 'day');
});

test('Umgebungsauswahl: Intensität ist je Karte gestaffelt und Regen dämpft', () => {
  const day = environmentIntensity('day', 0, 0);
  const sunset = environmentIntensity('sunset', 0, 0);
  const night = environmentIntensity('night', 1, 0);
  const overcast = environmentIntensity('overcast', 0, 0.66);
  assert.ok(sunset > day, 'Sonnenuntergang soll etwas kräftiger sein als Tag');
  assert.ok(day > overcast, 'Regen soll schwächer sein als klarer Tag');
  assert.ok(overcast > night, 'Nacht soll schwächer sein als Regen');
  assert.equal(ENVIRONMENT_BASE_INTENSITY.night, 0.5);
  // Mehr Bewölkung dämpft, alles bleibt positiv und endlich.
  assert.ok(environmentIntensity('day', 0, 0.66) < environmentIntensity('day', 0, 0.1));
  // Weicher Dip an den Kartenwechseln.
  assert.ok(environmentSwitchDip(0.5, 0.5, 0) < 0.7);
  assert.ok(environmentSwitchDip(0.0, 0.95, 0.03) > 0.98);
});

test('Niedrig-Ersatzfarbe: Tag hell, Sonnenuntergang warm, Nacht dunkel, Regen grau', () => {
  const day = lowEnvironmentColor(0, 0.9, 0.03);
  const sunset = lowEnvironmentColor(0.05, 0.1, 0.03);
  const night = lowEnvironmentColor(1, -0.5, 0.03);
  const overcast = lowEnvironmentColor(0, 0.9, 0.66);
  assert.ok(day.b > day.r, 'Tag kühl/blau');
  assert.ok(sunset.r > sunset.b, 'Sonnenuntergang warm');
  assert.ok(night.r < 0.15 && night.b < 0.3, 'Nacht dunkel');
  for (const c of [day, sunset, night, overcast]) {
    assert.ok(c.r >= 0 && c.r <= 1 && c.g >= 0 && c.g <= 1 && c.b >= 0 && c.b <= 1);
  }
  assert.ok(overcast.r > night.r);
});

test('HDRI-Dateien: vier Poly-Haven-Karten vorhanden, zusammen unter 8 MB', () => {
  assert.deepEqual([...ENVIRONMENT_KINDS].sort(), ['day', 'night', 'overcast', 'sunset']);
  const urls = ENVIRONMENT_KINDS.map((kind) => environmentHdriUrl(kind, '/base/'));
  for (const url of urls) {
    assert.match(url, /^\/base\/assets\/webgta\/hdri\/sky_[a-z]+_1k\.hdr$/);
  }
  const files = new Set(Object.values(ENVIRONMENT_HDRI_FILES));
  assert.equal(files.size, 4);
  let total = 0;
  for (const file of files) {
    const full = path.join(HDRI_DIR, file);
    assert.ok(fs.existsSync(full), `HDRI fehlt: ${file}`);
    const bytes = fs.statSync(full).size;
    assert.ok(bytes > 200_000, `${file} ist verdächtig klein (${bytes} B)`);
    total += bytes;
    // Echte Radiance-HDR-Datei (Magic #?RADIANCE).
    const head = fs.readFileSync(full).subarray(0, 12).toString('latin1');
    assert.match(head, /^#\?RADIANCE/);
  }
  assert.ok(total < 8 * 1024 * 1024, `HDRIs zu groß: ${(total / 1024 / 1024).toFixed(2)} MB`);
});
