/**
 * Echte menschliche Stimmen für Story und wichtige NPCs.
 *
 * Alle Aufnahmen sind kurze Ausschnitte (6,5 s) aus gemeinfreien LibriVox-
 * Lesungen deutscher Texte (Public Domain, Archive.org). Es sind KEINE
 * KI-Stimmen. Die Ausschnitte dienen als Stimmprobe je Figur; der Untertitel
 * zeigt immer den eigentlichen Text der Szene. Fehlt eine Datei oder ist der
 * Ton aus, bleibt der Untertitel sichtbar.
 *
 * Quellen und Lizenzen stehen in public/assets/webgta/NOTICE.md.
 */

export type VoiceProfileId = 'ida' | 'mara' | 'kalle' | 'vince' | 'shop' | 'bar';

export interface VoiceProfile {
  id: VoiceProfileId;
  /** Datei unter public/assets/webgta/audio/. */
  file: string;
  /** Kurzer Name der Stimme für Anzeige/Debug. */
  label: string;
  /** Quelle (Archive.org-Item). */
  source: string;
  /** Vorleser/in bei LibriVox. */
  reader: string;
  /** Ausschnitt in der Quelldatei (Sekunden). */
  offsetSec: number;
  license: 'Public Domain Mark 1.0';
}

export const VOICE_PROFILES: Readonly<Record<VoiceProfileId, VoiceProfile>> = {
  ida: {
    id: 'ida',
    file: 'voice_ida.mp3',
    label: 'Stimme Ida (weiblich)',
    source: 'archive.org/details/sammlung_kurzer_deutscher_prosa_052_1807_librivox (04, Elisa)',
    reader: 'Elisa',
    offsetSec: 12.85,
    license: 'Public Domain Mark 1.0',
  },
  mara: {
    id: 'mara',
    file: 'voice_mara.mp3',
    label: 'Stimme Mara (weiblich)',
    source: 'archive.org/details/sammlung_kurzer_deutscher_prosa_052_1807_librivox (02, lorda)',
    reader: 'lorda',
    offsetSec: 108.4,
    license: 'Public Domain Mark 1.0',
  },
  kalle: {
    id: 'kalle',
    file: 'voice_kalle.mp3',
    label: 'Stimme Kalle (männlich)',
    source: 'archive.org/details/sammlung_kurzer_deutscher_prosa_052_1807_librivox (01, Boris)',
    reader: 'Boris',
    offsetSec: 137.75,
    license: 'Public Domain Mark 1.0',
  },
  vince: {
    id: 'vince',
    file: 'voice_vince.mp3',
    label: 'Stimme Vince (männlich)',
    source: 'archive.org/details/sammlung_kurzer_deutscher_prosa_052_1807_librivox (08, schrm)',
    reader: 'schrm',
    offsetSec: 40.55,
    license: 'Public Domain Mark 1.0',
  },
  shop: {
    id: 'shop',
    file: 'voice_shop.mp3',
    label: 'Stimme Ladenbesitzer (männlich)',
    source: 'archive.org/details/sammlung_prosa_027_librivox (04, hf)',
    reader: 'hf',
    offsetSec: 44.1,
    license: 'Public Domain Mark 1.0',
  },
  bar: {
    id: 'bar',
    file: 'voice_bar.mp3',
    label: 'Stimme Kneipe/Laden (weiblich)',
    source: 'archive.org/details/sammlung_prosa_027_librivox (03, Elli)',
    reader: 'Elli',
    offsetSec: 63.8,
    license: 'Public Domain Mark 1.0',
  },
};

/** Story-Sprecher → Stimmprofil (Groß-/Kleinschreibung und Titel egal). */
export function voiceProfileForSpeaker(speaker: string): VoiceProfileId | null {
  const s = (speaker || '').toLowerCase();
  if (s.includes('ida') || s.includes('kern')) return 'ida';
  if (s.includes('mara')) return 'mara';
  if (s.includes('kalle')) return 'kalle';
  if (s.includes('vince')) return 'vince';
  return null;
}

/** Wichtige NPCs (Ladenbesitzer, Kneipen-/Theken-NPCs) mit eigener Stimme. */
export const IMPORTANT_NPC_VOICES: Readonly<Record<string, VoiceProfileId>> = {
  // Kneipe Zum Rostigen Anker (harborBar)
  'in-anker-kurt': 'kalle',
  'in-anker-tanja': 'bar',
  'in-anker-benno': 'shop',
  // Café Palmenhof
  'in-cafe-frieda': 'bar',
  'in-cafe-luis': 'shop',
  'in-cafe-selma': 'bar',
  // Läden, Werkstatt, Autohaus
  'in-werk-theo': 'shop',
  'in-werk-hanna': 'bar',
  'in-spaeti-momo': 'shop',
  'in-spaeti-jasmin': 'bar',
  'in-rest-kalle': 'shop',
  'in-rest-lina': 'bar',
  'in-auto-brandt': 'vince',
  'in-bowl-lena': 'mara',
  'in-billard-falk': 'shop',
  // Land: Bauernhof und Dorfkneipe
  'in-land-marta': 'bar',
  'in-land-otto': 'kalle',
  'in-land-henni': 'bar',
  'in-land-nele': 'bar',
};

export function voiceProfileForNpc(npc: { id: string; name?: string; role?: string }): VoiceProfileId | null {
  const direct = IMPORTANT_NPC_VOICES[npc.id];
  if (direct) return direct;
  // Straßen-Figuren mit Story-Namen (z. B. Mara Vogt) nutzen ihre Story-Stimme.
  const byName = npc.name ? voiceProfileForSpeaker(npc.name) : null;
  if (byName) return byName;
  const role = npc.role ?? '';
  // Weitere Theken-/Verkaufs-Figuren bekommen eine generische Stimme nach Tonlage.
  if (/wirt|kellner|barista|verkäufer|besitzer|pächter|theke/i.test(role)) {
    return /in\b|kellnerin|barista|verkäuferin|pächterin/i.test(role) ? 'bar' : 'shop';
  }
  return null;
}

/** Dateipfad relativ zur Seite. */
export function voiceFileUrl(profileId: VoiceProfileId): string {
  return `/assets/webgta/audio/${VOICE_PROFILES[profileId].file}`;
}
