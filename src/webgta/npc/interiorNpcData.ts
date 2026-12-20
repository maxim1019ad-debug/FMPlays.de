import type { InteriorId } from '../gameplay/interiorData';
import type { NpcAccessory, NpcDialogue, NpcDialogueNode, NpcModelId, NpcSpeaker } from './npcData';

/**
 * NPCs in den 8 begehbaren Gebäuden von Neon Bay (Verkäufer, Gäste, Wartende, Techniker).
 * Reine Daten ohne Three/DOM: Positionen in Raumkoordinaten (Meter, Ursprung = Raummitte),
 * Maße und Theken-Zone stehen in gameplay/interiorData.ts. Dadurch testbar.
 */

export type InteriorNpcPose = 'attend' | 'stand' | 'wait' | 'guest';

export interface InteriorNpcDef extends NpcSpeaker {
  /** Gebäude, in dem die Figur steht. */
  interior: InteriorId;
  /** Position im Raum (x, z in Metern, 0 = Raummitte). */
  x: number;
  z: number;
  /** Blickrichtung beim Idle (Bogenmaß, 0 = +Z). */
  facing: number;
  pose: InteriorNpcPose;
  bio: string;
  height: number;
  model: NpcModelId;
  tint: number;
  accessory: NpcAccessory;
}

/** Sprech-Reichweite zu Fuß im Innenraum (gleiche Reichweite wie draußen). */
export const INTERIOR_NPC_TALK_RANGE = 3.0;
/** Ab diesem Abstand schaut die Figur zum Spieler. */
export const INTERIOR_NPC_LOOK_RANGE = 5.5;
/** So weit muss ein Innenraum-NPC von der Theken-Front (E für Laden) entfernt stehen. */
export const INTERIOR_NPC_COUNTER_CLEARANCE = 3.0;

function n(text: string, options: ReadonlyArray<readonly [string, string]>): NpcDialogueNode {
  return { text, options: options.map(([label, next]) => ({ label, next })) };
}

function dlg(nodes: Readonly<Record<string, NpcDialogueNode>>): NpcDialogue {
  return { start: 'start', nodes };
}

export const INTERIOR_NPCS: readonly InteriorNpcDef[] = [
  /* ---------------------------------------------------------- Schrauberei Kalle */
  {
    id: 'in-werk-theo',
    interior: 'workshop',
    name: 'Theo Brandt',
    role: 'Kfz-Techniker in der Schrauberei',
    district: 'Eisenkai · Schrauberei Kalle',
    bio: 'Schraubt an Motoren und kennt jeden Trick für mehr Leistung.',
    x: 4.8,
    z: -1.5,
    facing: -Math.PI / 2,
    pose: 'attend',
    height: 1.8,
    model: 0,
    tint: 0xffd8b8,
    accent: 0xff8a3d,
    skin: 0xb97a55,
    cloth: 0x2c5f9e,
    accessory: 'cap',
    accentColor: 0xff8a3d,
    gift: {
      kind: 'code',
      title: 'Geheimcode: REPARATUR',
      detail: 'Tippe im laufenden Spiel (nicht im Menü) REPARATUR. Damit ist dein Auto sofort wieder heil.',
      code: 'REPARATUR',
    },
    dialogue: dlg({
      start: n('Pass auf die Hebebühne auf! Ich bin Theo, ich schraube hier an Motoren. Brauchst du einen Tipp oder willst du nur gucken?', [
        ['Was machst du hier?', 'story'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
        ['Gib mir einen Werkstatt-Tipp.', 'hint'],
      ]),
      story: n('Ich stelle hier Tuning-Teile ein. Lack, Motor und Reifen laufen alle über Kalle an der Theke. Der Mann hat goldene Finger.', [
        ['Und der Preis?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Gerücht aus dem Hafen: Bei einer Mission ist ein neongrüner Vipera RS verschwunden. Die Polizei sucht ihn, aber die Werkstätten reden nicht gern darüber.', [
        ['Was weißt du über die Mission?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Ein Auto geht auch mitten in der Nacht kaputt. Wenn du nicht zur Werkstatt kommst, gibt es einen Code, der sofort repariert.', [
        ['Sag mir den Code.', 'gift'],
        ['Lieber nicht.', 'start'],
      ]),
      gift: n('Tippe R, E, P, A, R, A, T, U, R, während du spielst. Der Wagen ist danach wieder ganz. Aber sag Kalle nichts, dass du es von mir hast!', [
        ['Danke, Theo.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-werk-hanna',
    interior: 'workshop',
    name: 'Hanna Kröger',
    role: 'Wartende Kundin',
    district: 'Eisenkai · Schrauberei Kalle',
    bio: 'Wartet auf ihre Reifen und kennt die Preise in ganz Neon Bay.',
    x: -2.8,
    z: 0.4,
    facing: 0.6,
    pose: 'wait',
    height: 1.66,
    model: 1,
    tint: 0xffe0d0,
    accent: 0xff8a3d,
    skin: 0xf0c3a0,
    cloth: 0xb03a2e,
    accessory: 'bag',
    accentColor: 0xff8a3d,
    gift: {
      kind: 'discount',
      title: 'Rabatt-Hinweis: Schrauberei Kalle',
      detail: 'Sag an der Theke in der Schrauberei Kalle, Hanna schickt dich. Vielleicht gibt es einen Sonderpreis für Tuning.',
    },
    dialogue: dlg({
      start: n('Mein alter Wagen steht seit einer Stunde auf der Bühne. Kannst du mir die Zeit vertreiben, während ich warte?', [
        ['Woran wird gearbeitet?', 'story'],
        ['Weißt du etwas Neues aus der Stadt?', 'rumor'],
        ['Hast du einen Tipp für die Werkstatt?', 'hint'],
      ]),
      story: n('Die Bremsen waren hin. Kalle repariert schnell und fragt nicht zu genau, woher das Auto kommt. Deshalb stehen hier immer viele Wagen.', [
        ['Und die Rechnung?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Auf der Skyline-Allee eröffnet das Autohaus Neon Bay gerade neue Angebote. Angeblich kauft Herr Brandt jedes Auto zurück, sogar alte Kisten.', [
        ['Was macht das Autohaus?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Wenn du Tuning willst, geh zu Kalle an die Theke. Nenn einfach meinen Namen, dann bist du vielleicht schneller dran.', [
        ['Das merke ich mir.', 'gift'],
        ['Danke, Hanna.', 'start'],
      ]),
      gift: n('Sag an der Theke: „Hanna schickt mich.“ Vielleicht gibt Kalle dir einen Rabatt auf Lack oder Motor. Und grüß Theo von mir!', [
        ['Mach ich.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },

  /* ------------------------------------------------------------- Eisen & Oel */
  {
    id: 'in-eo-dennis',
    interior: 'weaponShop',
    name: 'Dennis Falk',
    role: 'Kunde & Munitionskenner',
    district: 'Palmenhain · Eisen & Oel',
    bio: 'Vergleicht Magazine und Preise, als wäre der Laden ein Museum.',
    x: 3.2,
    z: -1.2,
    facing: -Math.PI / 2,
    pose: 'guest',
    height: 1.78,
    model: 2,
    tint: 0xe8e0ff,
    accent: 0xb388ff,
    skin: 0xd9a982,
    cloth: 0x3a3a4a,
    accessory: 'none',
    accentColor: 0xb388ff,
    gift: {
      kind: 'discount',
      title: 'Rabatt-Hinweis: Eisen & Oel',
      detail: 'Nenne an der Theke in Eisen & Oel den Namen Dennis. Angeblich gibt es dann bessere Munitionspreise.',
    },
    dialogue: dlg({
      start: n('Schau dir die Regale an! Die Schrotflinte da hinten ist ein Erbstück. Suchst du Munition oder nur eine Empfehlung?', [
        ['Was steht hier so?', 'story'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
        ['Gibt es einen Tipp für den Laden?', 'hint'],
      ]),
      story: n('Ich komme jede Woche. Herr Voss führt Waffen, Magazine und Munition. Er ist kurz angebunden, aber er kennt jeden Preis in Neon Bay.', [
        ['Und die Empfehlung?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('In der Lagunenbucht treibt ein neongrüner Wagen sein Unwesen. Wer damit erwischt wird, hat sofort zwei Sterne Fahndung. Ich würde die Finger davon lassen.', [
        ['Wo ist die Mission?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Kauf an der Theke ein, dann kannst du am Markt gut mitreden. Und wenn du meinen Namen nennst, wird es vielleicht etwas billiger.', [
        ['Klingt gut.', 'gift'],
        ['Danke, Dennis.', 'start'],
      ]),
      gift: n('Sag an der Theke in Eisen & Oel: „Dennis schickt mich.“ Herr Voss brummt dann etwas, aber die Munition kostet weniger. Probier es aus!', [
        ['Danke dir.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-eo-bruno',
    interior: 'weaponShop',
    name: 'Bruno Seidel',
    role: 'Sicherheitsmann in Ausbildung',
    district: 'Palmenhain · Eisen & Oel',
    bio: 'Übt Pistolengriffe vor dem Spiegel und redet gern über Einsätze.',
    x: -2.6,
    z: -0.4,
    facing: 0.9,
    pose: 'stand',
    height: 1.86,
    model: 0,
    tint: 0xd8e0f0,
    accent: 0xb388ff,
    skin: 0xf0c3a0,
    cloth: 0x2f2f34,
    accessory: 'cap',
    accentColor: 0x4a3a6b,
    dialogue: dlg({
      start: n('Halt dich nicht direkt vor die Vitrine, ich will sie noch sehen. Ich trainiere hier für meinen Sicherheitsjob am Hafen.', [
        ['Was lernst du hier?', 'story'],
        ['Was passiert nachts am Hafen?', 'rumor'],
        ['Hast du einen Sicherheitstipp?', 'hint'],
      ]),
      story: n('Ich lerne Waffenkunde und wie man einen Laden sichert. Beste Übung ist der Straßenverkehr in Neon Bay – da ziehen jeden Tag Verrückte ihre Waffen.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Am Hafenkai wird ein Paket vermisst. Ein Kurier hat es angeblich bei einer wilden Fahrt verloren. Manchmal liegt so ein Kiezpaket sogar direkt hinter einer Lagerhalle.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Zieh deine Waffe nur, wenn du sie brauchst. In Läden und auf belebten Straßen geraten die Leute sonst in Panik. Und an der Kasse gilt: erst zahlen, dann schießen.', [
        ['Danke, Bruno.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },

  /* -------------------------------------------------------------- Kuestenwurst */
  {
    id: 'in-wurst-pia',
    interior: 'foodStand',
    name: 'Pia Lindner',
    role: 'Wartende am Imbiss',
    district: 'Lagunenbucht · Kuestenwurst',
    bio: 'Wartet auf ihren Hotdog und erzählt jedem von ihren Codes.',
    x: 1.8,
    z: 0.9,
    facing: -0.8,
    pose: 'wait',
    height: 1.62,
    model: 2,
    tint: 0xffe0f0,
    accent: 0xff6fb5,
    skin: 0xe6b590,
    cloth: 0xff6fb5,
    accessory: 'cap',
    accentColor: 0xffd9e8,
    gift: {
      kind: 'code',
      title: 'Geheimcode: SONNE',
      detail: 'Tippe im laufenden Spiel (nicht im Menü) SONNE. Dann reißt die Wolkendecke auf.',
      code: 'SONNE',
    },
    dialogue: dlg({
      start: n('Riechst du den Grill? Ich warte auf einen Hotdog mit extra Salat. Hast du schon mal bei Kuestenwurst gegessen?', [
        ['Wie ist das Essen hier?', 'story'],
        ['Hörst du Gerüchte an der Promenade?', 'rumor'],
        ['Kennst du einen Geheimcode?', 'hint'],
      ]),
      story: n('Der Hotdog kostet 15 $ und macht dich sofort wieder munter. Ich komme nach jedem Strandtag hierher, der Blick auf die Lagune ist gratis.', [
        ['Und was gibt es noch?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Die Promenade ist voll mit Paketen und Touristen. Abends verstecken Kurierfahrer angeblich Kiezpakete zwischen den Bänken und Palmen.', [
        ['Hast du einen Code?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Ich sammle wie eine Freundin von mir Geheimcodes. Einer davon ändert das Wetter. Willst du ihn wissen?', [
        ['Ja, sag ihn mir.', 'gift'],
        ['Vielleicht später.', 'start'],
      ]),
      gift: n('Tippe S, O, N, N, E im laufenden Spiel. Kein Menü, kein Eingabefeld. Plötzlich scheint die Sonne über Neon Bay!', [
        ['Danke, Pia.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-wurst-mel',
    interior: 'foodStand',
    name: 'Mel Demir',
    role: 'Gast am Tisch',
    district: 'Lagunenbucht · Kuestenwurst',
    bio: 'Isst Hotdogs und beobachtet, wer an der Promenade vorbeikommt.',
    x: -3.8,
    z: -0.2,
    facing: 1.2,
    pose: 'guest',
    height: 1.74,
    model: 1,
    tint: 0xfff0d8,
    accent: 0xff6fb5,
    skin: 0xc98f68,
    cloth: 0x37a6a6,
    accessory: 'none',
    accentColor: 0x37a6a6,
    gift: {
      kind: 'package',
      title: 'Standort-Tipp: Kiezpaket an der Promenade',
      detail: 'Geh vor die Kuestenwurst an die Promenade bei (280, 686). Dort liegt ein Kiezpaket.',
      paketId: 'kiezpaket-25',
    },
    dialogue: dlg({
      start: n('Setz dich ruhig, der Tisch ist frei. Ich esse hier jeden Mittag – der Ausblick auf die Lagune ist besser als jeder Fernseher.', [
        ['Was gibt es hier Gutes?', 'story'],
        ['Weißt du was über die Stadt?', 'rumor'],
        ['Hast du einen Tipp für mich?', 'hint'],
      ]),
      story: n('Kuestenwurst macht den besten Hotdog der Stadt. Die Chefin Frau Petersen steht hinten am Grill. Manchmal erzählt sie Geschichten aus dem Hafen.', [
        ['Und die Stadt?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Letzte Woche hat ein Kurier einen ganzen Stapel Kiezpakete an der Promenade verloren. Eines soll direkt vor dem Laden liegen, zwischen den Bänken.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Ich habe heute Morgen ein Paket gesehen, als ich am Strand war. Soll ich dir sagen, wo?', [
        ['Ja, sag es mir.', 'gift'],
        ['Lieber nicht.', 'start'],
      ]),
      gift: n('Geh nach draußen an die Promenade, etwa bei (280, 686). Direkt vor der Kuestenwurst liegt ein Kiezpaket. Es ist deins, wenn du schnell bist!', [
        ['Danke, Mel.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },

  /* ---------------------------------------------------- Autohaus Neon Bay */
  {
    id: 'in-auto-brandt',
    interior: 'autohaus',
    name: 'Herr Brandt',
    role: 'Inhaber vom Autohaus Neon Bay',
    district: 'Neon Heights · Skyline-Allee',
    bio: 'Verkauft seit Jahren Autos in Neon Bay und kennt jedes Modell.',
    x: -2.2,
    z: 1.6,
    facing: 0.4,
    pose: 'stand',
    height: 1.82,
    model: 0,
    tint: 0xe8f4ff,
    accent: 0x35d7ff,
    skin: 0xe2b592,
    cloth: 0x1c2a3a,
    accessory: 'none',
    accentColor: 0x35d7ff,
    gift: {
      kind: 'discount',
      title: 'Autohaus-Tipp: Verkauf bringt 60 %',
      detail: 'An der Theke im Autohaus kaufst du Neuwagen und verkaufst Autos für 60 % des Kaufpreises. Das letzte Auto bleibt in deiner Garage.',
    },
    dialogue: dlg({
      start: n('Willkommen im Autohaus Neon Bay! Ich bin Herr Brandt. Schau dich gern um – die Ausstellung steht draußen vor der Tür.', [
        ['Erzählen Sie von den Autos.', 'story'],
        ['Was gibt es Neues an der Skyline-Allee?', 'rumor'],
        ['Wie kaufe oder verkaufe ich ein Auto?', 'hint'],
      ]),
      story: n('Wir haben sechs Wagen in der Ausstellung: vom flotten Kestrel 240 bis zum Vipera RS. Jeder Wagen landet nach dem Kauf direkt in deiner Garage.', [
        ['Welcher ist der beste?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Auf der Skyline-Allee wird viel gefahren. Wer sein Auto tuned, fällt auf – und wer zu schnell fährt, bekommt Sterne von der Polizei. Ich verkaufe lieber an ruhige Fahrer.', [
        ['Wie kaufe ich ein Auto?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Kaufen und Verkaufen läuft über die Theke dort hinten: Öffne sie an der Theke, wähle ein Auto und bestätige. Beim Verkauf bekommst du 60 % des Kaufpreises – nur dein letztes Auto bleibt geschützt.', [
        ['Zeig mir den Verkaufs-Tipp.', 'gift'],
        ['Alles klar.', 'start'],
      ]),
      gift: n('Merke dir: An der Theke kaufst du Neuwagen, und für jedes verkaufte Auto gibt es 60 % zurück. Dein letztes Auto darfst du nicht verkaufen. Und sieh dir vorher die Preisschilder draußen an!', [
        ['Danke, Herr Brandt.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-auto-jan',
    interior: 'autohaus',
    name: 'Jan Ostermann',
    role: 'Verkäufer im Autohaus',
    district: 'Neon Heights · Autohaus Neon Bay',
    bio: 'Stellt die Wagen auf dem Hof zurecht und kennt jedes Preisschild.',
    x: 3.2,
    z: 1.2,
    facing: -0.6,
    pose: 'attend',
    height: 1.79,
    model: 1,
    tint: 0xe0f8ff,
    accent: 0x35d7ff,
    skin: 0xf2cdb0,
    cloth: 0x244a63,
    accessory: 'cap',
    accentColor: 0x35d7ff,
    gift: {
      kind: 'quest',
      title: 'Kleine Aufgabe: Garage prüfen',
      detail: 'Öffne im Pausenmenü die Garage und schau nach deinen Autos. Jedes gekaufte Auto wartet dort auf dich.',
    },
    dialogue: dlg({
      start: n('Hallo! Ich bin Jan, ich stelle draußen die Autos hin. Willst du eine kurze Beratung, bevor du an die Theke gehst?', [
        ['Welche Autos stehen draußen?', 'story'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
        ['Hast du eine kleine Aufgabe für mich?', 'hint'],
      ]),
      story: n('Sechs Wagen: Kestrel 240, City Cab 90, Vipera RS, Bronto 440, Terra Hauler und der Neon Van. Die Preise stehen auf den Schildern vor dem Haus.', [
        ['Und die Beratung?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Ein Kunde hat erzählt, dass er nachts auf der Promenade ein Kiezpaket gefunden hat. Die Dinger liegen angeblich überall in Neon Bay herum.', [
        ['Hast du eine Aufgabe?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Kleine Aufgabe für dich: Prüf mal deine Garage! Jedes gekaufte Auto steht dort bereit. Wenn du eines verkaufen willst, geht das nur an der Theke bei Herrn Brandt.', [
        ['Das mache ich.', 'gift'],
        ['Danke, Jan.', 'start'],
      ]),
      gift: n('Öffne im Pausenmenü die Garage und schau dir deine Autos an. Wenn du ein neues kaufst, landet es direkt dort – und dein altes kannst du an der Theke verkaufen.', [
        ['Alles klar.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-auto-ines',
    interior: 'autohaus',
    name: 'Ines Vogel',
    role: 'Interessentin im Schauraum',
    district: 'Neon Heights · Autohaus Neon Bay',
    bio: 'Vergleicht die Wagen im Schauraum und spart für den Vipera RS.',
    x: 1.2,
    z: 0.4,
    facing: -1.6,
    pose: 'guest',
    height: 1.68,
    model: 2,
    tint: 0xfff0f8,
    accent: 0x35d7ff,
    skin: 0xe0b48f,
    cloth: 0x7a4fa3,
    accessory: 'bag',
    accentColor: 0x35d7ff,
    dialogue: dlg({
      start: n('Schau nur, ich bin noch am Sparen. Der Vipera RS wäre mein Traum, aber erst muss das Konto stimmen.', [
        ['Wie sparst du dafür?', 'story'],
        ['Was gibt es Neues in Neon Heights?', 'rumor'],
        ['Hast du einen Tipp zum Geldverdienen?', 'hint'],
      ]),
      story: n('Ich fahre Taxi und liefere Pakete aus. Jeder Job bringt Geld, und wer fleißig sammelt, hat irgendwann genug für einen Sportwagen.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Im Neon Heights Tower ist der Aufzug angeblich schon wieder kaputt. Die Leute im Foyer warten dort und wissen oft mehr als die Zeitung.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Wenn du schnell Geld brauchst, probier es mit einem Geheimcode. Ein Freund tippt immer GELD im laufenden Spiel – und plötzlich sind 1000 $ mehr auf dem Konto.', [
        ['Danke, Ines.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },

  /* --------------------------------------------------- Neon Heights Tower Lobby */
  {
    id: 'in-lobby-bilal',
    interior: 'lobby',
    name: 'Bilal Yildiz',
    role: 'Wartender am Aufzug',
    district: 'Neon Heights · Tower Lobby',
    bio: 'Wartet auf den Aufzug, obwohl der schon seit Tagen streikt.',
    x: 4.5,
    z: -0.4,
    facing: -Math.PI / 2,
    pose: 'wait',
    height: 1.77,
    model: 0,
    tint: 0xfff2d8,
    accent: 0xffd27a,
    skin: 0xc98f68,
    cloth: 0x4a5a6a,
    accessory: 'none',
    accentColor: 0xffd27a,
    gift: {
      kind: 'package',
      title: 'Standort-Tipp: Kiezpaket am Tower',
      detail: 'Geh vor die Tower Lobby in Neon Heights, etwa bei (-169, -220). Dort liegt ein Kiezpaket.',
      paketId: 'kiezpaket-04',
    },
    dialogue: dlg({
      start: n('Warte bloß nicht auf den Aufzug, der kommt nicht. Ich stehe hier schon eine Ewigkeit. Willst du dich auch beschweren?', [
        ['Worum geht es bei deiner Beschwerde?', 'story'],
        ['Hast du ein Gerücht aus dem Tower?', 'rumor'],
        ['Hast du einen Tipp für mich?', 'hint'],
      ]),
      story: n('Ich arbeite im 32. Stock. Jeden Morgen stehe ich hier und laufe dann doch die Treppe. Frau Yilmaz am Empfang sagt, die Reparatur dauert noch.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Oben im Tower treffen sich angeblich Leute, die Aufträge für Kurierfahrer vergeben. Unten am Eingang liegt manchmal ein Paket, das niemand vermisst.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Draußen vor dem Tower habe ich heute ein Kiezpaket auf dem Gehweg gesehen. Es lag fast direkt vor der Tür.', [
        ['Sag mir, wo genau.', 'gift'],
        ['Nicht nötig.', 'start'],
      ]),
      gift: n('Geh raus aus der Lobby, dann nach Süden zur Ecke bei (-169, -220). Dort liegt ein Kiezpaket am Gehweg. Nimm es mit, bevor es jemand anderes findet!', [
        ['Danke, Bilal.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-lobby-clara',
    interior: 'lobby',
    name: 'Clara Stein',
    role: 'Geschäftsfrau auf Termin',
    district: 'Neon Heights · Tower Lobby',
    bio: 'Trägt einen Aktenkoffer und hat für alles einen Zeitplan.',
    x: -1.2,
    z: 0.8,
    facing: 0.8,
    pose: 'stand',
    height: 1.7,
    model: 3,
    tint: 0xffe8e0,
    accent: 0xffd27a,
    skin: 0xf0c3a0,
    cloth: 0x2f2f3a,
    accessory: 'bag',
    accentColor: 0xffd27a,
    gift: {
      kind: 'code',
      title: 'Geheimcode: ZEIT',
      detail: 'Tippe im laufenden Spiel (nicht im Menü) ZEIT. Damit springt die Uhr um sechs Stunden vor.',
      code: 'ZEIT',
    },
    dialogue: dlg({
      start: n('Entschuldige, ich habe nur fünf Minuten. Diese Lobby ist der Treffpunkt für alles in Neon Heights. Was kann ich für dich tun?', [
        ['Woran arbeitest du gerade?', 'story'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
        ['Kennst du einen Geheimcode?', 'hint'],
      ]),
      story: n('Ich verhandle Mietverträge für die Büros im Tower. Seit der Aufzug streikt, sind meine Termine alle verschoben. Zum Glück gibt es einen Code für Zeit.', [
        ['Welchen Code meinst du?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Die Stadtverwaltung sucht angeblich jemanden, der nachts durch die Straßen fährt. Kein Wunder, dass die Taxes überall unterwegs sind.', [
        ['Hast du einen Code?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Ich tippe im Spiel manchmal ZEIT, wenn ich zu spät dran bin. Die Uhr springt dann sechs Stunden vor. Willst du das auch probieren?', [
        ['Ja, zeig es mir.', 'gift'],
        ['Danke, Clara.', 'start'],
      ]),
      gift: n('Tippe Z, E, I, T im laufenden Spiel. Kein Menü, kein Eingabefeld. Die Uhr springt sechs Stunden vor – praktisch, wenn du auf die Nacht warten willst.', [
        ['Guter Tipp.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-lobby-mira',
    interior: 'lobby',
    name: 'Mira Kaya',
    role: 'Studentin im Wartesessel',
    district: 'Neon Heights · Tower Lobby',
    bio: 'Lernt im Foyer, weil es dort ruhig ist und der Kaffee von nebenan kommt.',
    x: 1.8,
    z: 1.6,
    facing: -2.2,
    pose: 'guest',
    height: 1.64,
    model: 2,
    tint: 0xfff0e8,
    accent: 0xffd27a,
    skin: 0xd9a07a,
    cloth: 0x2f7d5b,
    accessory: 'backpack',
    accentColor: 0xffd27a,
    gift: {
      kind: 'quest',
      title: 'Kleine Aufgabe: Kaffee im Café Palmenhof',
      detail: 'Geh ins Café Palmenhof in Palmenhain und sprich dort einen Gast an. Danach weißt du, wo der beste Kaffee der Stadt steht.',
    },
    dialogue: dlg({
      start: n('Hi! Ich lerne hier für meine Prüfung. In der Lobby ist es ruhiger als in meiner Wohnung. Suchst du auch einen Platz?', [
        ['Was lernst du?', 'story'],
        ['Hast du was über die Stadt gehört?', 'rumor'],
        ['Hast du eine kleine Aufgabe für mich?', 'hint'],
      ]),
      story: n('Stadtplanung. Ich schreibe darüber, wie die Läden in Neon Bay ihre Kunden halten. Das Café Palmenhof ist mein Lieblingsbeispiel.', [
        ['Warum das Café?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Im Café Palmenhof gibt es angeblich den besten Kaffee und die besten Gerüchte. Wer dort einen Gast anspricht, erfährt mehr als im ganzen Tower.', [
        ['Hast du eine Aufgabe?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Ich brauche Material für meine Arbeit. Geh ins Café Palmenhof und sprich dort mit einem Gast. Wenn du Glück hast, gibt es sogar einen Rabatt-Hinweis.', [
        ['Mache ich.', 'gift'],
        ['Vielleicht später.', 'start'],
      ]),
      gift: n('Das Café Palmenhof liegt in Palmenhain. Sprich dort mit Frieda oder Luis – beide sind Stammgäste und kennen jeden Tipp im Viertel.', [
        ['Danke, Mira.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },

  /* ------------------------------------------------------------ Café Palmenhof */
  {
    id: 'in-cafe-frieda',
    interior: 'cafe',
    name: 'Frieda Lorenz',
    role: 'Stammgast im Café',
    district: 'Palmenhain · Café Palmenhof',
    bio: 'Sitzt jeden Morgen am selben Tisch und kennt jeden Gast beim Namen.',
    x: -3.6,
    z: 0.8,
    facing: 1.1,
    pose: 'guest',
    height: 1.67,
    model: 3,
    tint: 0xfff4e8,
    accent: 0xf6b26b,
    skin: 0xe4b48d,
    cloth: 0x8a5a36,
    accessory: 'bag',
    accentColor: 0xf6b26b,
    gift: {
      kind: 'discount',
      title: 'Kaffee-Deal im Café Palmenhof',
      detail: 'Sag im Café Palmenhof, Frieda schickt dich. Vielleicht gibt es einen Rabatt auf Kaffee und Kuchen.',
    },
    dialogue: dlg({
      start: n('Morgen! Setz dich ruhig, der Kaffee hier ist der beste in Palmenhain. Ich bin Frieda, ich sitze hier fast jeden Tag.', [
        ['Was macht das Café besonders?', 'story'],
        ['Hast du ein Gerücht aus dem Viertel?', 'rumor'],
        ['Gibt es einen Rabatt?', 'hint'],
      ]),
      story: n('Luca steht hinten an der Maschine und backt die besten Zimtschnecken. Der Laden ist klein, aber abends sitzen hier alle, die noch reden wollen.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('In Palmenhain werden nachts Pakete zwischen den Palmen versteckt. Ein Kurier hat neulich erzählt, dass eines gar nicht weit vom Café liegt.', [
        ['Gibt es einen Rabatt?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Wenn du im Café etwas bestellst, sag einfach, Frieda schickt dich. Vielleicht gibt es dann einen besseren Preis für Kaffee und Kuchen.', [
        ['Das merke ich mir.', 'gift'],
        ['Danke, Frieda.', 'start'],
      ]),
      gift: n('Sag hier im Café: „Frieda schickt mich.“ Luca ist zwar schüchtern, aber er mag Stammgäste. Vielleicht bekommst du einen Rabatt-Hinweis für dein nächstes Frühstück.', [
        ['Danke schön.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-cafe-luis',
    interior: 'cafe',
    name: 'Luis Moreno',
    role: 'Gast am Fenstertisch',
    district: 'Palmenhain · Café Palmenhof',
    bio: 'Trinkt seinen Kaffee am Fenster und beobachtet die Straße.',
    x: -1.5,
    z: 1.9,
    facing: 2.1,
    pose: 'guest',
    height: 1.75,
    model: 1,
    tint: 0xfff0e0,
    accent: 0xf6b26b,
    skin: 0xd9a07a,
    cloth: 0x2f6f7a,
    accessory: 'cap',
    accentColor: 0xf6b26b,
    gift: {
      kind: 'package',
      title: 'Standort-Tipp: Kiezpaket in Palmenhain',
      detail: 'Geh in Palmenhain zur Ecke bei (74, -140). Dort liegt ein Kiezpaket am Gehweg.',
      paketId: 'kiezpaket-09',
    },
    dialogue: dlg({
      start: n('Der Kaffee ist heiß, das Fenster zeigt die halbe Stadt. Willst du dich dazusetzen oder suchst du einen Tipp für Palmenhain?', [
        ['Was beobachtest du hier?', 'story'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
        ['Hast du einen Tipp für mich?', 'hint'],
      ]),
      story: n('Vom Fenster aus sehe ich, wer morgens zur Arbeit läuft und wer abends aus dem Kiez kommt. Die Straße erzählt mehr als jedes Radio.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Zwischen den Palmen am Marktweg verschwinden ständig Pakete. Ein Bote hat mir verraten, dass eines an der Ecke bei (74, -140) liegt.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Ich habe heute Morgen ein Kiezpaket am Gehweg gesehen, als ich zur Arbeit ging. Soll ich dir die Stelle nennen?', [
        ['Ja, sag sie mir.', 'gift'],
        ['Lieber nicht.', 'start'],
      ]),
      gift: n('Geh in Palmenhain zur Ecke bei (74, -140), nicht weit vom Café. Das Paket liegt am Gehweg zwischen den Palmen. Nimm es mit, bevor ein Kurier es findet!', [
        ['Danke, Luis.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-cafe-selma',
    interior: 'cafe',
    name: 'Selma Aydin',
    role: 'Kellnerin im Café',
    district: 'Palmenhain · Café Palmenhof',
    bio: 'Bringt Kaffee an die Tische und kennt die Stammgäste.',
    x: 0.9,
    z: 1.4,
    facing: -2.4,
    pose: 'attend',
    height: 1.69,
    model: 2,
    tint: 0xffe8d8,
    accent: 0xf6b26b,
    skin: 0xe0b48f,
    cloth: 0x2f7d5b,
    accessory: 'none',
    accentColor: 0xf6b26b,
    dialogue: dlg({
      start: n('Hallo! Ich bin Selma, ich bringe hier den Kaffee an die Tische. Möchtest du eine Empfehlung oder ein bisschen Klatsch?', [
        ['Was empfiehlst du?', 'story'],
        ['Was erzählen die Gäste?', 'rumor'],
        ['Hast du einen Tipp für Palmenhain?', 'hint'],
      ]),
      story: n('Nimm den Milchkaffee und eine Zimtschnecke. Luca an der Theke ist schnell, aber bei Kuchen muss man manchmal warten – die sind immer frisch.', [
        ['Und die Gäste?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Eine Studentin hat erzählt, dass sie im Café Material für ihre Arbeit sammelt. Sie sitzt oft im Neon Heights Tower und schickt Leute zum Café.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Wenn du Hunger hast, geh an die Promenade zu Kuestenwurst. Und im 24/7 Späti in Palmenhain gibt es rund um die Uhr Getränke.', [
        ['Danke, Selma.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },

  /* ------------------------------------------------- Kneipe Zum Rostigen Anker */
  {
    id: 'in-anker-kurt',
    interior: 'harborBar',
    name: 'Kurt Hansen',
    role: 'Stammgast am Tresen',
    district: 'Eisenkai · Zum Rostigen Anker',
    bio: 'Kennt die Kneipe seit dreißig Jahren und jede Geschichte am Hafen.',
    x: -3.2,
    z: 0.4,
    facing: 0.7,
    pose: 'guest',
    height: 1.8,
    model: 0,
    tint: 0xffe8d0,
    accent: 0xff5a5f,
    skin: 0xd0a080,
    cloth: 0x4a2f22,
    accessory: 'beanie',
    accentColor: 0xff5a5f,
    gift: {
      kind: 'package',
      title: 'Standort-Tipp: Kiezpaket am Hafen',
      detail: 'Geh am Hafenkai Eisenkai zur Ecke bei (-240, 690). Dort liegt ein Kiezpaket.',
      paketId: 'kiezpaket-20',
    },
    dialogue: dlg({
      start: n('Moin! Der Anker hat immer offen. Ich sitze hier seit dreißig Jahren. Willst du eine Geschichte hören oder einen Tipp?', [
        ['Erzähl von früher.', 'story'],
        ['Was munkeln die Leute?', 'rumor'],
        ['Hast du einen Tipp für mich?', 'hint'],
      ]),
      story: n('Früher haben hier die Kräne den ganzen Tag gelärmt. Heute ist es ruhiger, bis auf die Leute, die abends über die Kneipe reden.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Man sagt, der Anker hat einen Geheimraum hinter der Wand. Aber das sagen die alten Männer über jede Kneipe. Ein Paket am Hafen gibt es aber wirklich.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Ich habe draußen am Hafenkai ein Paket gesehen, als ich zur Kneipe kam. Es lag am Gehweg, gar nicht weit weg.', [
        ['Sag mir, wo.', 'gift'],
        ['Nicht nötig.', 'start'],
      ]),
      gift: n('Geh vor die Kneipe und dann zur Ecke bei (-240, 690). Dort liegt ein Kiezpaket am Gehweg. Der Hafen ist nachts ruhig – perfekt, um es einzusammeln.', [
        ['Danke, Kurt.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-anker-tanja',
    interior: 'harborBar',
    name: 'Tanja Reuter',
    role: 'Gast am Fenster',
    district: 'Eisenkai · Zum Rostigen Anker',
    bio: 'Arbeitet im Hafenbüro und trinkt nach der Schicht hier ihren Punsch.',
    x: 3.4,
    z: -0.4,
    facing: -1.9,
    pose: 'guest',
    height: 1.71,
    model: 3,
    tint: 0xffe0e0,
    accent: 0xff5a5f,
    skin: 0xf0c3a0,
    cloth: 0x8a2f3a,
    accessory: 'none',
    accentColor: 0xffb347,
    dialogue: dlg({
      start: n('Der Punsch hier wärmt selbst nach einer Nachtschicht am Kai. Setz dich, oder bist du auf der Suche nach Arbeit?', [
        ['Was arbeitest du am Hafen?', 'story'],
        ['Was gibt es Neues vom Hafen?', 'rumor'],
        ['Hast du einen Tipp für die Stadt?', 'hint'],
      ]),
      story: n('Ich kümmere mich um die Frachtpapiere. Deshalb weiß ich, dass manche Container nachts schneller bewegt werden als am Tag. Fragen stellt hier niemand.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Die Polizei sucht einen neongrünen Sportwagen. Angeblich wurde er bei einer Mission am Hafenkai gesehen. Davon raten ich jedem ab.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('In Neon Heights gibt es einen Kiez an der Kronenallee. Abends treffen sich dort alle, die noch nicht nach Hause wollen. Die Kneipe hier ist die ruhigere Variante.', [
        ['Danke, Tanja.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-anker-benno',
    interior: 'harborBar',
    name: 'Benno Krause',
    role: 'Neugieriger Gast',
    district: 'Eisenkai · Zum Rostigen Anker',
    bio: 'Hört gern zu und gibt sein Wissen nur gegen eine Runde weiter.',
    x: 1.4,
    z: 0.6,
    facing: -1.2,
    pose: 'guest',
    height: 1.76,
    model: 1,
    tint: 0xfff0d8,
    accent: 0xff5a5f,
    skin: 0xb97a55,
    cloth: 0x5a4632,
    accessory: 'cap',
    accentColor: 0xffb347,
    gift: {
      kind: 'quest',
      title: 'Kleine Aufgabe: Runde im Anker',
      detail: 'Geh an die Theke im Rostigen Anker und hör dich um. Die Wirtin Ria weiß, was am Hafen los ist.',
    },
    dialogue: dlg({
      start: n('Na, Fremder! Ich bin Benno. Man erfährt hier mehr, wenn man zuhört als wenn man fragt. Was willst du wissen?', [
        ['Was hast du gehört?', 'story'],
        ['Kennst du einen Geheimcode?', 'rumor'],
        ['Hast du eine Aufgabe für mich?', 'hint'],
      ]),
      story: n('Die Wirtin Ria kennt jeden am Hafen. Wer sich an die Theke setzt und ihr zuhört, bekommt Geschichten, die nicht in der Zeitung stehen.', [
        ['Und die Codes?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Ein Gast hat geschworen, dass an der Werkstatt ein Code hängt, der Autos repariert. Er heißt REPARATUR. Ich habe es aber nicht ausprobiert.', [
        ['Hast du eine Aufgabe?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Setz dich an die Theke und bestell etwas bei Ria. Wenn du dich umhörst, erfährst du bestimmt, wo es am Hafen gerade spannend ist.', [
        ['Das mache ich.', 'gift'],
        ['Lieber später.', 'start'],
      ]),
      gift: n('Geh an die Theke im Rostigen Anker und sprich mit Ria. Sie weiß, welche Fracht gerade verschwunden ist – und wer vielleicht ein Kiezpaket gesehen hat.', [
        ['Danke, Benno.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },

  /* ---------------------------------------------------- 24/7 Späti Palmenhain */
  {
    id: 'in-spaeti-momo',
    interior: 'shop247',
    name: 'Momo Richter',
    role: 'Stammkunde im Späti',
    district: 'Palmenhain · 24/7 Späti',
    bio: 'Kauft nachts Energy-Drinks und kennt jeden Code der Stadt.',
    x: -3.0,
    z: -0.8,
    facing: Math.PI / 2,
    pose: 'guest',
    height: 1.73,
    model: 2,
    tint: 0xdfffe8,
    accent: 0x2fbf71,
    skin: 0xe2b18a,
    cloth: 0x2f7d5b,
    accessory: 'cap',
    accentColor: 0x2fbf71,
    gift: {
      kind: 'code',
      title: 'Geheimcode: NITRO',
      detail: 'Tippe im laufenden Spiel (nicht im Menü) NITRO. Dann ist dein Nitro wieder voll.',
      code: 'NITRO',
    },
    dialogue: dlg({
      start: n('Hey! Der Späti ist mein zweites Wohnzimmer. Tim an der Kasse hat immer auf. Suchst du einen Snack oder einen Tipp?', [
        ['Was kaufst du hier?', 'story'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
        ['Kennst du einen Geheimcode?', 'hint'],
      ]),
      story: n('Energy, Chips und manchmal Batterien für mein Auto. Der Späti ist der einzige Laden in Palmenhain, der auch um drei Uhr nachts offen hat.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Angeblich werden hier nachts Geheimcodes gehandelt. Ich habe einen gehört, der dein Nitro auffüllt, falls du mal liegen bleibst.', [
        ['Hast du einen Code?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Es gibt einen Code für dein Auto. Willst du ihn wissen?', [
        ['Ja, sag ihn mir.', 'gift'],
        ['Nicht nötig.', 'start'],
      ]),
      gift: n('Tippe N, I, T, R, O im laufenden Spiel. Kein Menü, kein Eingabefeld. Danach ist dein Nitro wieder voll für die nächste Flucht!', [
        ['Danke, Momo.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-spaeti-jasmin',
    interior: 'shop247',
    name: 'Jasmin Peters',
    role: 'Kundin an der Kühltheke',
    district: 'Palmenhain · 24/7 Späti',
    bio: 'Vergleicht Getränkepreise und kennt die besten Angebote im Viertel.',
    x: 2.6,
    z: 0.4,
    facing: -Math.PI / 2,
    pose: 'stand',
    height: 1.65,
    model: 1,
    tint: 0xe8f8ff,
    accent: 0x2fbf71,
    skin: 0xf2cdb0,
    cloth: 0x2f6f7a,
    accessory: 'bag',
    accentColor: 0x2fbf71,
    gift: {
      kind: 'discount',
      title: 'Späti-Tipp: 24/7 Palmenhain',
      detail: 'Im 24/7 Späti in Palmenhain gibt es rund um die Uhr Getränke. Frag Tim an der Kasse nach dem Nachtpreis.',
    },
    dialogue: dlg({
      start: n('Die Kühltheke ist die beste im Viertel. Ich bin Jasmin, ich wohne gleich um die Ecke. Suchst du etwas Bestimmtes?', [
        ['Was ist hier am beliebtesten?', 'story'],
        ['Was hörst du so im Viertel?', 'rumor'],
        ['Hast du einen Späti-Tipp?', 'hint'],
      ]),
      story: n('Energy und kalte Limo gehen nachts am besten. Tim an der Kasse ist müde, aber freundlich. Er hat mir schon oft einen Nachtpreis gemacht.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Im Café Palmenhof sagen sie, dass der beste Kaffee der Stadt dort steht. Aber um Mitternacht ist der Späti einfach praktischer.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Frag Tim an der Kasse nach dem Nachtpreis. Und wenn du im Café vorbeikommst, nenn meinen Namen bei Frieda – sie gibt gern Rabatt-Hinweise.', [
        ['Danke, Jasmin.', 'gift'],
        ['Bis später.', 'start'],
      ]),
      gift: n('Der Späti ist rund um die Uhr offen. Frag Tim an der Kasse nach dem Nachtpreis – er zögert kurz, aber dann wird es billiger. Versprochen!', [
        ['Guter Tipp.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },


  /* ------------------------------------------ Restaurant Krone & Kelle (Altstadt) */
  {
    id: 'in-rest-lina',
    interior: 'restaurant',
    name: 'Lina Bauer',
    role: 'Kellnerin im Krone & Kelle',
    district: 'Altstadt · Krone & Kelle',
    bio: 'Bringt Tagesmenüs an die Tische und kennt jeden Stammgast am Marktplatz.',
    x: 5.0,
    z: 1.0,
    facing: -1.6,
    pose: 'wait',
    height: 1.7,
    model: 1,
    tint: 0xffe6d0,
    accent: 0xffb86b,
    skin: 0xf0c3a0,
    cloth: 0x8a2f3a,
    accessory: 'bag',
    accentColor: 0xffb86b,
    dialogue: dlg({
      start: n('Willkommen im Krone & Kelle! Ich bin Lina. Suchst du einen Tisch oder einen Tipp für die Altstadt?', [
        ['Was gibt es heute?', 'story'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
        ['Was lohnt sich hier?', 'hint'],
      ]),
      story: n('Heute gibt es Altstadt-Eintopf und Apfelstrudel. Die Küche kocht bis Mitternacht, danach gibt es nur noch Kaffee für die Nachtschicht.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Am Marktplatz wird gemunkelt, dass der Kronenturm nachts blau leuchtet, wenn das Casino eine große Runde verliert. Schau einfach hinauf!', [
        ['Was lohnt sich noch?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Iss etwas im Krone & Kelle, dann lauf über den Marktplatz zum Kronenturm. Von oben siehst du die ganze Stadt und den Neon Strip.', [
        ['Danke, Lina.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-rest-kalle',
    interior: 'restaurant',
    name: 'Kalle Wirth',
    role: 'Stammgast am Fenster',
    district: 'Altstadt · Krone & Kelle',
    bio: 'Liest beim Kaffee die Zeitung und kommentiert jedes Auto vor dem Fenster.',
    x: -4.6,
    z: 0.8,
    facing: 1.2,
    pose: 'guest',
    height: 1.78,
    model: 0,
    tint: 0xfff0d8,
    accent: 0xffb86b,
    skin: 0xd9a982,
    cloth: 0x3a4a5a,
    accessory: 'cap',
    accentColor: 0x3a4a5a,
    dialogue: dlg({
      start: n('Setz dich ruhig zu mir, das Fenster ist frei. Ich beobachte hier jeden Tag den Verkehr am Marktplatz.', [
        ['Was beobachtest du so?', 'story'],
        ['Weißt du etwas über die Stadt?', 'rumor'],
        ['Hast du einen Tipp für mich?', 'hint'],
      ]),
      story: n('Die Lieferwagen fahren morgens zum Markt, abends kommen die Gäste vom Casino. Wer zu schnell über den Marktplatz fährt, zahlt beim Bäcker doppelt.', [
        ['Und die Stadt?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Die Polizeiwache Altstadt sucht angeblich Zeugen für einen Vorfall am Neon Strip. Wer dort etwas gesehen hat, sollte an der Theke Bescheid sagen.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Nimm den Weg über die Lindenallee nach Lindenpark, wenn du dem Verkehr ausweichen willst. Dort ist es ruhig und grün.', [
        ['Danke, Kalle.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },

  /* ------------------------------------------ Polizeiwache Altstadt */
  {
    id: 'in-pol-birgit',
    interior: 'policeStation',
    name: 'Birgit Hansen',
    role: 'Wachmeisterin in der Altstadt',
    district: 'Altstadt · Polizeiwache',
    bio: 'Nimmt Anzeigen auf und hat für jeden Fahrer einen guten Rat.',
    x: -4.2,
    z: 1.6,
    facing: 1.4,
    pose: 'wait',
    height: 1.72,
    model: 3,
    tint: 0xe0ecff,
    accent: 0x4d8cff,
    skin: 0xe0b48f,
    cloth: 0x1f3a6b,
    accessory: 'cap',
    accentColor: 0x4d8cff,
    dialogue: dlg({
      start: n('Guten Tag! Ich bin Wachmeisterin Hansen. Anzeigen, Fundstücke oder nur eine Frage? Die Theke ist dort vorn.', [
        ['Wie ist es auf der Wache?', 'story'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
        ['Hast du einen Tipp für mich?', 'hint'],
      ]),
      story: n('Die Altstadt ist ruhig, seit der Marktplatz wieder belebt ist. Nur nachts am Neon Strip vergisst mancher Fahrer, dass auch dort Tempolimits gelten.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Wir fahnden gerade nach einem Wagen mit gefälschtem Kennzeichen. Wenn du auf der Straße Sterne siehst, fahr langsam und bleib stehen!', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Wenn die Polizei hinter dir her ist, fahr nicht in Sackgassen. Rund um den Ring gibt es genug Ausweichstrecken, und am Hafen kannst du abtauchen.', [
        ['Danke, Frau Hansen.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-pol-emre',
    interior: 'policeStation',
    name: 'Emre Demir',
    role: 'Aushilfe am Empfang',
    district: 'Altstadt · Polizeiwache',
    bio: 'Sortiert Akten und weiß, welche Straßen in der Altstadt gerade gesperrt sind.',
    x: 4.6,
    z: 1.2,
    facing: -1.5,
    pose: 'stand',
    height: 1.76,
    model: 1,
    tint: 0xfff2e0,
    accent: 0x4d8cff,
    skin: 0xc98f68,
    cloth: 0x2f4a6a,
    accessory: 'none',
    accentColor: 0x4d8cff,
    dialogue: dlg({
      start: n('Moin! Ich bin Emre, ich helfe hier am Empfang aus. Suchst du jemanden von der Wache oder eine Auskunft?', [
        ['Was machst du hier?', 'story'],
        ['Was gibt es Neues auf der Straße?', 'rumor'],
        ['Hast du einen Tipp?', 'hint'],
      ]),
      story: n('Ich sortiere Akten und plane die Streifenwagen-Routen. Die meisten Einsätze kommen aus Neon Heights und vom Neon Strip.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('An der Baustelle im Kronenviertel stehen nachts Absperrgitter auf der Straße. Wer dort zu schnell fährt, meldet es der Wache sofort.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Wenn du Ärger vermeiden willst, park dein Auto ordentlich und lauf die letzten Meter zu Fuß. Die Gehwege in der Altstadt sind breit.', [
        ['Danke, Emre.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },

  /* ------------------------------------------ Tankstelle Lindenhof (Lindenpark) */
  {
    id: 'in-gas-mehmet',
    interior: 'gasStation',
    name: 'Mehmet Aslan',
    role: 'Aushilfe im Tankstellenshop',
    district: 'Lindenpark · Tankstelle Lindenhof',
    bio: 'Füllt die Regale auf und tankt nebenbei jedes Auto für Stammkunden.',
    x: 4.2,
    z: 0.6,
    facing: -1.5,
    pose: 'wait',
    height: 1.74,
    model: 0,
    tint: 0xfff2e0,
    accent: 0x7dffb2,
    skin: 0xc98f68,
    cloth: 0x2f8a5a,
    accessory: 'cap',
    accentColor: 0x7dffb2,
    dialogue: dlg({
      start: n('Hallo! Willkommen an der Tankstelle Lindenhof. Ich bin Mehmet, brauchst du Snacks, Kaffee oder einen Tipp?', [
        ['Wie läuft der Shop?', 'story'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
        ['Hast du einen Tipp für mich?', 'hint'],
      ]),
      story: n('Morgens kommen die Pendler aus Lindenpark, nachts die Fahrer vom Neon Strip. Kaffee läuft hier rund um die Uhr, das ist unser bestes Geschäft.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Am Lindenpark-Teich soll angeblich ein Paket zwischen den Bänken liegen. Die Kurierfahrer aus der Altstadt haben es dort verloren.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Wenn dein Auto eine Delle hat, fahr zur Schrauberei Kalle nach Eisenkai. Und vergiss nicht, vorher zu tanken, sonst stehst du am Ring!', [
        ['Danke, Mehmet.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-gas-helga',
    interior: 'gasStation',
    name: 'Helga Sommer',
    role: 'Stammkundin aus Lindenpark',
    district: 'Lindenpark · Tankstelle Lindenhof',
    bio: 'Trinkt ihren Kaffee an der Tankstelle und kennt jeden Nachbarn im Viertel.',
    x: -4.0,
    z: 1.2,
    facing: 1.2,
    pose: 'guest',
    height: 1.64,
    model: 2,
    tint: 0xfff0e8,
    accent: 0x7dffb2,
    skin: 0xe6b590,
    cloth: 0x6a7a5a,
    accessory: 'bag',
    accentColor: 0x6a7a5a,
    dialogue: dlg({
      start: n('Ach, Besuch! Ich bin Helga, ich wohne gleich um die Ecke in Lindenpark. Möchtest du auch einen Kaffee?', [
        ['Wie ist das Wohnen hier?', 'story'],
        ['Was gibt es Neues im Viertel?', 'rumor'],
        ['Was sollte ich sehen?', 'hint'],
      ]),
      story: n('In Lindenpark stehen lauter Reihenhäuser, und mittendrin liegt der Park mit dem Teich. Morgens laufen hier alle ihre Runden, bevor sie zur Arbeit fahren.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Im Lindenstadion finden am Wochenende Spiele statt. Angeblich werden danach immer die Straßen rund um den Park voll und laut.', [
        ['Was sollte ich sehen?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Geh einmal um den Teich im Lindenpark und setz dich auf eine Bank. Danach schau dir das Stadion von außen an, das leuchtet abends blau.', [
        ['Danke, Helga.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },

  /* ------------------------------------------ Casino Neon Bay (Neon Strip) */
  {
    id: 'in-cas-marco',
    interior: 'casino',
    name: 'Marco Ferrari',
    role: 'Saalchef im Casino Neon Bay',
    district: 'Neon Strip · Casino Neon Bay',
    bio: 'Führt den Saal und achtet darauf, dass niemand zu lange am Roulettetisch stehen bleibt.',
    x: -5.8,
    z: 0.4,
    facing: 1.4,
    pose: 'wait',
    height: 1.8,
    model: 0,
    tint: 0xffe8f4,
    accent: 0xffd23f,
    skin: 0xd9a982,
    cloth: 0x5a1f4a,
    accessory: 'none',
    accentColor: 0xffd23f,
    dialogue: dlg({
      start: n('Willkommen im Casino Neon Bay! Ich bin Marco, der Saalchef. Willst du eine Runde Roulette wagen oder nur zusehen?', [
        ['Wie läuft der Saal?', 'story'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
        ['Hast du einen Tipp für mich?', 'hint'],
      ]),
      story: n('Am Wochenende ist der Saal voll, dann kommen die Gäste vom Kino gegenüber und bleiben bis zum Morgengrauen. Die Automaten laufen die ganze Nacht.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Ein Gast hat erzählt, dass das Riesenrad draußen nachts schneller dreht, wenn die Polizei am Strip vorbeifährt. Ich halte das für Unsinn.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Setz dir ein festes Limit, bevor du spielst. Und wenn du draußen am Neon Strip unterwegs bist, pass auf den Verkehr auf der Neon-Strip-Allee auf.', [
        ['Danke, Marco.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-cas-selma',
    interior: 'casino',
    name: 'Selma Roth',
    role: 'Glücksspielerin am Automaten',
    district: 'Neon Strip · Casino Neon Bay',
    bio: 'Spielt an den Automaten und kennt die besten Zeiten für einen Besuch am Strip.',
    x: 5.6,
    z: 0.6,
    facing: -1.5,
    pose: 'guest',
    height: 1.7,
    model: 2,
    tint: 0xfff0d0,
    accent: 0xffd23f,
    skin: 0xf0c3a0,
    cloth: 0x8a2f5a,
    accessory: 'bag',
    accentColor: 0xffd23f,
    dialogue: dlg({
      start: n('Psst, ich bin Selma. Die Automaten hier sind launisch, aber das Roulette ist fair. Willst du einen Rat?', [
        ['Warum spielst du hier?', 'story'],
        ['Was passiert nachts am Strip?', 'rumor'],
        ['Hast du einen Tipp?', 'hint'],
      ]),
      story: n('Ich komme jeden Freitag aus der Altstadt herüber. Früher war das Kino gegenüber mein Lieblingsort, heute ist es der Saal hier.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Das alte Lichtspielhaus zeigt angeblich nur noch alte Filme. Der Kassiererin Eda zufolge soll im Saal ein Geheimcode auf der Leinwand stehen.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Geh zuerst ins Kino, dann ins Casino und zum Schluss zum Riesenrad. So siehst du den ganzen Neon Strip an einem Abend.', [
        ['Danke, Selma.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },

  /* ------------------------------------------ Lichtspielhaus (Neon Strip) */
  {
    id: 'in-cin-eda',
    interior: 'cinema',
    name: 'Eda Kaya',
    role: 'Kassiererin im Lichtspielhaus',
    district: 'Neon Strip · Lichtspielhaus',
    bio: 'Verkauft Popcorn und Karten für den alten Saal, der seit 1958 läuft.',
    x: -4.6,
    z: 0.6,
    facing: 1.4,
    pose: 'wait',
    height: 1.68,
    model: 1,
    tint: 0xfff0e2,
    accent: 0xff8a5c,
    skin: 0xf2cdb0,
    cloth: 0x8a2f1a,
    accessory: 'cap',
    accentColor: 0xff8a5c,
    dialogue: dlg({
      start: n('Hallo, willkommen im Lichtspielhaus! Ich bin Eda. Popcorn gibt es links, Karten an der Theke. Suchst du einen Film?', [
        ['Was läuft heute?', 'story'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
        ['Hast du einen Tipp für mich?', 'hint'],
      ]),
      story: n('Heute läuft ein alter Krimi in Schwarzweiß. Das Kino ist über siebzig Jahre alt, und die Sitze sind beinahe genauso alt wie das Gebäude.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Ein Stammgast behauptet, dass im Foyer früher ein Geheimcode für die Stadt versteckt war. Die Theke dort vorn öffnet dir vielleicht mehr als nur die Kinokasse.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Schau dir den Film an und geh danach zum Riesenrad. Von dort oben leuchtet der ganze Neon Strip in Pink und Blau.', [
        ['Danke, Eda.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-cin-jonas',
    interior: 'cinema',
    name: 'Jonas Reiter',
    role: 'Filmfan aus der Altstadt',
    district: 'Neon Strip · Lichtspielhaus',
    bio: 'Sitzt im Foyer und wartet auf den Einlass, ein Eimer Popcorn steht bereit.',
    x: -2.0,
    z: 1.8,
    facing: -2.0,
    pose: 'guest',
    height: 1.75,
    model: 3,
    tint: 0xffe8e0,
    accent: 0xff8a5c,
    skin: 0xe0b48f,
    cloth: 0x3a4a5a,
    accessory: 'beanie',
    accentColor: 0x3a4a5a,
    dialogue: dlg({
      start: n('Oh, hallo! Ich bin Jonas. Ich warte auf den Einlass und schaue mir jeden Film im Lichtspielhaus an.', [
        ['Warum dieses Kino?', 'story'],
        ['Was weißt du über den Strip?', 'rumor'],
        ['Hast du einen Tipp?', 'hint'],
      ]),
      story: n('Das Lichtspielhaus hat noch echte Samtsitze und eine alte Leinwand. Kein Vergleich zu den großen Kinos in Neon Heights, finde ich.', [
        ['Und der Strip?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Am Riesenrad soll am Abend ein Kurier Pakete verstecken. Ich habe aber nur Popcorn gesehen, als ich zuletzt vorbeikam.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Wenn du vom Kino nach Süden läufst, kommst du direkt an die Vergnügungsmeile mit dem Casino. Nimm aber den Gehweg, die Straße ist dort ziemlich voll.', [
        ['Danke, Jonas.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  /* ------------------------------------------------------------- Ammu-Neon */
  {
    id: 'in-an-luca',
    interior: 'ammuNeon',
    name: 'Luca Berg',
    role: 'Schießstand-Aufsicht',
    district: 'Marktweg · Ammu-Neon',
    bio: 'Putzt die Scheiben im Schießstand und kennt jede Waffe im Laden.',
    x: 2.4,
    z: 0.6,
    facing: -Math.PI / 2,
    pose: 'stand',
    height: 1.8,
    model: 3,
    tint: 0xe6fff2,
    accent: 0x7dffb2,
    skin: 0xc98f68,
    cloth: 0x24443a,
    accessory: 'none',
    accentColor: 0x7dffb2,
    gift: {
      kind: 'discount',
      title: 'Rabatt-Hinweis: Ammu-Neon',
      detail: 'Nenne an der Theke von Ammu-Neon den Namen Luca. Angeblich gibt es dann bessere Munitionspreise.',
    },
    dialogue: dlg({
      start: n('Willkommen bei Ammu-Neon! Drüben im Schießstand kannst du jede neue Waffe testen. Suchst du einen Tipp oder willst du nur die Auslage ansehen?', [
        ['Was gibt es Neues?', 'story'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
        ['Gibt es einen Tipp für den Laden?', 'hint'],
      ]),
      story: n('Schrotflinte, SMG, Sturmgewehr, Präzisionsgewehr, Revolver, Wurfwaffen und Nahkampfzeug. Dazu Weste, Helm, Munitionsgurte und Nachtsicht. Die Theke verkauft auch Visier, Schalldämpfer, Magazine und Griffe.', [
        ['Und die Empfehlung?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('In der Lagunen-Bucht plant jemand eine Mission mit schwerem Gerät. Wer ab drei Sternen Fahndung hat, bekommt es mit Schrotflinten und SMGs zu tun. Sei vorsichtig!', [
        ['Wo ist die Mission?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Kauf erst eine Schutzweste, dann Munition. Am Munitionsautomaten rechts gibt es für 15 Dollar ein frisches Magazin. Und wenn du meinen Namen an der Theke nennst, gibt es vielleicht Rabatt.', [
        ['Klingt gut.', 'gift'],
        ['Danke, Luca.', 'start'],
      ]),
      gift: n('Sag an der Theke von Ammu-Neon: „Luca schickt mich.“ Mara brummt dann etwas, aber die Munition kostet weniger. Probier es aus!', [
        ['Danke dir.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  /* ------------------------------------------- Land: Hofladen & Scheune */
  {
    id: 'in-land-marta',
    interior: 'landBarn',
    name: 'Bäuerin Marta',
    role: 'Chefin vom Hofladen Kiefernbrunn',
    district: 'Land · Hofladen & Scheune',
    bio: 'Verkauft Brot, Milch und Eier direkt aus der Scheune und kennt jeden im Dorf.',
    x: 4.6,
    z: -1.2,
    facing: -Math.PI / 2,
    pose: 'attend',
    height: 1.72,
    model: 1,
    tint: 0xffe9cf,
    accent: 0xd9a441,
    skin: 0xe0b089,
    cloth: 0x3f6b3a,
    accessory: 'none',
    accentColor: 0xd9a441,
    gift: {
      kind: 'quest',
      title: 'Hof-Aufgabe: 5 Kisten im Landkreis',
      detail: 'Im Landkreis stehen 5 Hofkisten: am Dorfplatz, am Bauernhof, am Steg, auf dem Aussichtshügel und an der Klippenküste. Jede Kiste bringt 60 $, alle 5 zusammen 300 $ extra.',
    },
    dialogue: dlg({
      start: n('Willkommen im Hofladen! Ich bin Marta, ich versorge die Scheune hier am Bauernhof. Die Theke ist hinten – schau dich gern um.', [
        ['Was verkauft ihr hier?', 'story'],
        ['Weißt du was Neues aus dem Dorf?', 'rumor'],
        ['Hast du einen Tipp für mich?', 'hint'],
      ]),
      story: n('Bei uns gibt es Brot aus dem Steinofen, frische Milch und Eier von unseren Hühnern. Die Kühe stehen gleich neben der Scheune auf der Weide.', [
        ['Und das Dorf?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Auf dem Aussichtshügel im Norden war neulich ein Wanderer und hat eine Kiste stehen lassen. Die Klippenküste im Süden ist auch einen Ausflug wert.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Wir haben überall im Landkreis Kisten versteckt – am Dorfplatz, am Hof, am Steg, auf dem Hügel und am Strand. Soll ich dir die Aufgabe geben?', [
        ['Ja, gib mir die Aufgabe.', 'gift'],
        ['Lieber nicht.', 'start'],
      ]),
      gift: n('Toll! Sammle alle 5 Hofkisten ein: Dorfplatz, Bauernhof, Steg am Kiefernsee, Aussichtshügel und Klippenküste. Jede Kiste bringt 60 $, und wenn du alle hast, gibt es 300 $ Bonus.', [
        ['Danke, Marta.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-land-jonas',
    interior: 'landBarn',
    name: 'Jonas Reiter',
    role: 'Knecht auf dem Bauernhof',
    district: 'Land · Bauernhof Kiefernbrunn',
    bio: 'Fährt den Traktor und kümmert sich um Kühe, Schafe und den Hofhund.',
    x: -4.4,
    z: 2.2,
    facing: 0.8,
    pose: 'stand',
    height: 1.84,
    model: 2,
    tint: 0xe6f0ff,
    accent: 0x8a5a2f,
    skin: 0xd8a685,
    cloth: 0x6a4a2a,
    accessory: 'cap',
    accentColor: 0x8a5a2f,
    dialogue: dlg({
      start: n('Hallo! Ich bin Jonas, ich arbeite hier auf dem Hof. Wenn du draußen einen Traktor siehst, dann fahre ich meistens gerade zum Feld.', [
        ['Was machst du den ganzen Tag?', 'story'],
        ['Gibt es hier Ärger im Dorf?', 'rumor'],
        ['Wo finde ich was?', 'hint'],
      ]),
      story: n('Morgens versorge ich die Kühe und Schafe, danach fahre ich mit dem Traktor die Landstraße entlang. Der Hofhund läuft immer hinter mir her.', [
        ['Was gibt es im Dorf?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Die Polizei aus Neon Bay kommt selten raus. Auf der Landstraße fahren Pickups, ein Kleinbus und ab und zu ein LKW – pass an den Kurven auf.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Mit dem Auto kommst du über die Landstraße aus Neon Bay ins Dorf. Der Schotterweg führt zum Aussichtshügel, der Seeweg zum Steg am Kiefernsee.', [
        ['Danke, Jonas.', 'start'],
        ['Bis später.', 'rumor'],
      ]),
    }),
  },

  /* ------------------------------------------- Freizeit: Neon Bowl */
  {
    id: 'in-bowl-lena',
    interior: 'neonBowl',
    name: 'Lena Vogt',
    role: 'Bahnmeisterin im Neon Bowl',
    district: 'Neon Strip · Neon Bowl',
    bio: 'Räumt Pins auf und erklärt jedem Neuling, wie man mit Gefühl und Spin wirft.',
    x: 6.4,
    z: 1.2,
    facing: -Math.PI / 2,
    pose: 'attend',
    height: 1.7,
    model: 1,
    tint: 0xffe9f6,
    accent: 0xff4fd8,
    skin: 0xeac0a0,
    cloth: 0x5a1f4a,
    accessory: 'none',
    accentColor: 0xff4fd8,
    dialogue: dlg({
      start: n('Hallo! Ich bin Lena von der Bahn hinter der Theke. Willst du eine Runde kegeln oder erst wissen, wie man hier einen Strike wirft?', [
        ['Wie werfe ich einen Strike?', 'story'],
        ['Hast du einen Tipp?', 'hint'],
        ['Was gibt es Neues auf dem Strip?', 'rumor'],
      ]),
      story: n('Schwenke die Zielhilfe nah an die Mitte, wähle mittlere Kraft und etwas Spin. Der Kraftbalken läuft hin und her – drück im grünen Bereich auf Wurf!', [
        ['Hast du noch einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Drei Frames gegen mich, Lena. Ein Strike bringt die nächsten Würfe als Bonus, ein Spare den nächsten Wurf. Pro Tag ist der Gewinn gedeckelt, aber dein Rekord bleibt für immer.', [
        ['Danke, Lena.', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Neben dem Casino steht der Pixel-Palast mit dem Automaten, und im alten Anker hängen seit Neuestem Dartscheiben an der Wand. Für jeden Geschmack ist etwas dabei.', [
        ['Danke für den Tipp.', 'hint'],
        ['Bis später.', 'start'],
      ]),
    }),
  },

  /* ------------------------------------------- Freizeit: Billiardclub Alte Münze */
  {
    id: 'in-billard-falk',
    interior: 'billiardClub',
    name: 'Herr Falk',
    role: 'Clubbesitzer der Alten Münze',
    district: 'Altstadt · Billiardclub Alte Münze',
    bio: 'Putzt die Queues, zählt die Kugeln und kennt jeden Trick an der Bande.',
    x: 4.6,
    z: 0.8,
    facing: -Math.PI / 2,
    pose: 'attend',
    height: 1.82,
    model: 3,
    tint: 0xeafff2,
    accent: 0x2fbf71,
    skin: 0xd8a685,
    cloth: 0x1f4a3a,
    accessory: 'none',
    accentColor: 0x2fbf71,
    dialogue: dlg({
      start: n('Guten Abend, ich bin Falk. Die Alte Münze ist der älteste Billardclub der Altstadt. Möchtest du eine Partie spielen oder etwas über den Tisch lernen?', [
        ['Wie spiele ich hier?', 'story'],
        ['Hast du einen Tipp?', 'hint'],
        ['Was gibt es Neues in der Altstadt?', 'rumor'],
      ]),
      story: n('Zieh auf dem Tisch von der weißen Kugel weg, um Richtung und Kraft zu setzen. Lass los, dann rollt sie. Jede eingelochte Kugel bringt zehn Punkte, die Weiße im Loch kostet fünf.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Ziele ruhig auf die Bande, damit die Weiße nach dem Stoß günstig liegt. In 75 Sekunden zählt jede Kugel – sechs Kugeln liegen auf dem Tisch, mehr geht nicht.', [
        ['Danke, Falk.', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Im Neon Bowl auf dem Strip gibt es jetzt Bowling, und die Spielhalle Pixel-Palast hat einen neuen Ufo-Automaten. Die halbe Altstadt redet davon.', [
        ['Danke für den Tipp.', 'hint'],
        ['Bis später.', 'start'],
      ]),
    }),
  },

  /* ------------------------------------------- Freizeit: Pixel-Palast */
  {
    id: 'in-arcade-mika',
    interior: 'arcadeHall',
    name: 'Mika Sander',
    role: 'Spielhallen-Chef im Pixel-Palast',
    district: 'Neon Strip · Pixel-Palast',
    bio: 'Repariert Automaten, tauscht Münzen und jagt selbst jeden Highscore.',
    x: -4.6,
    z: 1.2,
    facing: Math.PI / 2,
    pose: 'attend',
    height: 1.76,
    model: 2,
    tint: 0xe6f7ff,
    accent: 0x35d7ff,
    skin: 0xe2b18a,
    cloth: 0x1f3a6b,
    accessory: 'cap',
    accentColor: 0x35d7ff,
    dialogue: dlg({
      start: n('Hey, ich bin Mika! Der Pixel-Palast ist klein, aber der Automat an der Theke hat es in sich. Willst du wissen, wie du den Highscore knackst?', [
        ['Wie funktioniert der Automat?', 'story'],
        ['Hast du einen Tipp?', 'hint'],
        ['Was gibt es Neues auf dem Strip?', 'rumor'],
      ]),
      story: n('Sechzig Sekunden Ufo-Jagd: bewege dein Schiff links und rechts und halte Feuer gedrückt. Jeder Treffer bringt Punkte, die besten fünf landen in der Highscore-Liste.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Bleib in der Mitte und feuere dauerhaft, dann triffst du die UFOs, bevor sie unten verschwinden. Ab 120 Punkten gilt die Runde als Unentschieden, ab 300 als Sieg.', [
        ['Danke, Mika.', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Zwei Türen weiter im Neon Bowl kann man kegeln, und im Hafen hängen Dartscheiben im Rostigen Anker. Jeder Ort hat seinen eigenen Rekord.', [
        ['Danke für den Tipp.', 'hint'],
        ['Bis später.', 'start'],
      ]),
    }),
  },

  /* ------------------------------------------- Land: Dorfkneipe Stube */
  {
    id: 'in-land-otto',
    interior: 'landInn',
    name: 'Wirt Otto',
    role: 'Dorfwirt in der Kiefernbrunner Stube',
    district: 'Land · Kiefernbrunner Stube',
    bio: 'Führt die Dorfkneipe seit dreißig Jahren und weiß jedes Gerücht aus dem Landkreis.',
    x: 4.8,
    z: 0.2,
    facing: -Math.PI / 2,
    pose: 'attend',
    height: 1.78,
    model: 3,
    tint: 0xffe9cf,
    accent: 0xffb347,
    skin: 0xdcab86,
    cloth: 0x8a2f3a,
    accessory: 'none',
    accentColor: 0xffb347,
    dialogue: dlg({
      start: n('Moin! Setz dich an die Theke, ich bin Otto. Die Stube ist das Wohnzimmer von Kiefernbrunn – hier erfährt man alles zuerst.', [
        ['Was gibt es zu trinken?', 'story'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
        ['Hast du einen Tipp für mich?', 'hint'],
      ]),
      story: n('Radler, Apfelschorle und hausgemachte Bauernsuppe. Abends sitzen die Landwirte hier und reden über das Wetter und die Ernte.', [
        ['Und die Gerüchte?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Auf der Waldstraße soll nachts ein Fuchs unterwegs sein, sagen die Kinder. Und an der Klippenküste hat jemand ein Strandkorb-Kiste versteckt.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Geh mal auf den Aussichtshügel hinter der Dorfstraße. Von dort oben siehst du das ganze Dorf, den Kiefernsee und die Küste. Der Pfad startet am Hofweg.', [
        ['Danke, Otto.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-land-henni',
    interior: 'landInn',
    name: 'Henni Paulsen',
    role: 'Stammgast in der Stube',
    district: 'Land · Kiefernbrunner Stube',
    bio: 'Ehemaliger Fischer, sitzt jeden Nachmittag in der Stube und beobachtet das Dorfleben.',
    x: -4.2,
    z: 2.4,
    facing: 0.9,
    pose: 'guest',
    height: 1.74,
    model: 0,
    tint: 0xf0f6ff,
    accent: 0x5a7a9a,
    skin: 0xd9a982,
    cloth: 0x4a5a6a,
    accessory: 'beanie',
    accentColor: 0x5a7a9a,
    dialogue: dlg({
      start: n('Moin, ich bin Henni. Früher war ich Fischer, heute schaue ich lieber vom Hügel aufs Meer. Willst du was über das Dorf wissen?', [
        ['Erzähl vom Dorf.', 'story'],
        ['Was gibt es Neues an der Küste?', 'rumor'],
        ['Wo ist der beste Ausblick?', 'hint'],
      ]),
      story: n('Kiefernbrunn hat eine kleine Waldkapelle, einen Hofladen und die Stube. Früher fuhren alle mit dem Pferdewagen nach Neon Bay, heute ist es die Landstraße.', [
        ['Und die Küste?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('An der Klippenküste brechen nach Regen manchmal Steine ab. Bleib auf dem Parkplatz und am Sandstrand, nicht auf den Felsen.', [
        ['Wo ist der beste Ausblick?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Nimm die Klippenstraße bis zum Parkplatz an der Küste. Oder lauf den Aussichtspfad am Hofweg hoch – der Blick über Dorf und Kiefernsee ist gratis.', [
        ['Danke, Henni.', 'start'],
        ['Bis später.', 'rumor'],
      ]),
    }),
  },

  /* ------------------------------------------- Land: Raststätte */
  {
    id: 'in-land-nele',
    interior: 'landRast',
    name: 'Pächterin Nele',
    role: 'Chefin der Raststätte Kiefernbrunn',
    district: 'Land · Raststätte an der Landstraße',
    bio: 'Führt Tankstelle und Raststätte an der Landstraße und kennt jede Abkürzung in den Landkreis.',
    x: 5.2,
    z: -0.6,
    facing: -Math.PI / 2,
    pose: 'attend',
    height: 1.7,
    model: 1,
    tint: 0xeafff2,
    accent: 0x7dffb2,
    skin: 0xe2b18a,
    cloth: 0x2f8a5a,
    accessory: 'none',
    accentColor: 0x7dffb2,
    dialogue: dlg({
      start: n('Hallo, ich bin Nele! Die Raststätte liegt direkt an der Landstraße nach Neon Bay. Tanken kannst du draußen, Kaffee gibt es hier drinnen.', [
        ['Was gibt es hier?', 'story'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
        ['Wie komme ich weiter?', 'hint'],
      ]),
      story: n('Kaffee, belegte Brote und Snacks für die Fahrt. Viele aus Neon Bay halten hier auf dem Weg ins Dorf oder zur Klippenküste an.', [
        ['Und die Straßen?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Auf der Küstenstraße Richtung Süden fahren oft Kleinbusse und Pickups. Die Kurven sind eng, und die Leitplanken stehen dort nicht ohne Grund.', [
        ['Wie komme ich weiter?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Folg der Landstraße nach Westen ins Dorf. Am Abzweig geht die Dorfstraße nach Norden zum Hofladen und nach Süden zur Seestraße und weiter zur Klippenstraße an die Küste.', [
        ['Danke, Nele.', 'rumor'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-land-timur',
    interior: 'landRast',
    name: 'Timur Aksoy',
    role: 'Tankwart an der Raststätte',
    district: 'Land · Raststätte Kiefernbrunn',
    bio: 'Füllt Scheibenwasser auf und kennt jedes Fahrzeug, das auf der Landstraße vorbeikommt.',
    x: -4.6,
    z: 2.6,
    facing: 0.9,
    pose: 'stand',
    height: 1.8,
    model: 2,
    tint: 0xf0f6ff,
    accent: 0xe67e22,
    skin: 0xc98f66,
    cloth: 0x2c4a6b,
    accessory: 'cap',
    accentColor: 0xe67e22,
    dialogue: dlg({
      start: n('Servus! Ich bin Timur von der Tankstelle. Wenn dein Auto staubig ist, brauchst du nach dem Schotterweg nur an die Waschanlage zu fahren.', [
        ['Was fährt hier so rum?', 'story'],
        ['Gibt es eine Abkürzung?', 'rumor'],
        ['Hast du einen Tipp?', 'hint'],
      ]),
      story: n('Traktoren, Pickups und ein Kleinbus fahren regelmäßig die Runde über Landstraße, Waldstraße und Küstenstraße. Ab und zu kommt ein LKW vorbei.', [
        ['Und Abkürzungen?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Die Waldstraße verbindet die Landstraße direkt mit der Küstenstraße. Wer aus der Stadt zur Küste will, spart sich so einen Umweg über das Dorf.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Auf Schotterwegen wie dem Hofweg oder dem Seeweg hast du weniger Grip. Fahr dort langsamer, sonst rutschst du in den Kurven.', [
        ['Danke, Timur.', 'start'],
        ['Bis später.', 'rumor'],
      ]),
    }),
  },
  /* ---------------------------------------------------------- Flughafen Neon Bay Regional */
  {
    id: 'in-air-oskar',
    interior: 'airportTerminal',
    name: 'Oskar Lind',
    role: 'Fluglehrer am Regionalflughafen',
    district: 'Neon Bay · Flughafen Neon Bay Regional',
    bio: 'Fliegt seit dreißig Jahren und bringt hier Anfängern die Platzrunde bei.',
    x: 5.6,
    z: 0.4,
    facing: -2.2,
    pose: 'stand',
    height: 1.84,
    model: 1,
    tint: 0xf2f7ff,
    accent: 0x35d7ff,
    skin: 0xdcae86,
    cloth: 0x1f4a78,
    accessory: 'cap',
    accentColor: 0x35d7ff,
    gift: {
      kind: 'discount',
      title: 'Flugschüler-Rabatt 10 %',
      detail: 'Nach der Platzrunde an der Theke fragen: Der Hangar gibt 10 % Rabatt auf Skylark und Möwe.',
    },
    dialogue: dlg({
      start: n('Willkommen am Flughafen Neon Bay Regional! Ich bin Oskar, Fluglehrer. Die Theke öffnet Flugstunden, Hangar-Käufe und Ring-Herausforderungen.', [
        ['Wie fliege ich ein Flugzeug?', 'story'],
        ['Welche Aufgaben gibt es?', 'rumor'],
        ['Gibt es einen Rabatt?', 'hint'],
      ]),
      story: n('Steig am besten in die Skylark auf Bahn 09/27. Mit W gibst du Schub, bei 24 m pro Sekunde ziehst du mit Leertaste hoch. A und D rollen dich in die Kurve, mit C drückst du die Nase runter.', [
        ['Welche Aufgaben gibt es?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Vier Flugstunden warten auf dich: Platzrunde, Rundflug über Stadt und Dorf, Frachtflug zum Kiefernsee mit der Möwe und eine Notlande-Übung. Dazu gibt es drei Ring-Herausforderungen mit Rekordzeiten.', [
        ['Erzähl mir vom Rabatt.', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Schaffst du die Platzrunde, gibt der Hangar zehn Prozent Rabatt auf die Flugzeuge. Das gilt für die Skylark und die Möwe am Kiefernsee.', [
        ['Danke, Oskar.', 'gift'],
        ['Bis später.', 'start'],
      ]),
      gift: n('Tippe an der Theke auf Starten, sobald du in der Maschine sitzt. Und lande sanft: Schub raus und die Nase nur leicht ziehen, dann passiert nichts.', [
        ['Alles klar.', 'start'],
        ['Danke, Oskar.', 'rumor'],
      ]),
    }),
  },
  {
    id: 'in-air-nele',
    interior: 'airportTerminal',
    name: 'Nele Sommer',
    role: 'Ticketschalter und Auskunft',
    district: 'Neon Bay · Flughafen Neon Bay Regional',
    bio: 'Verkauft Tickets, nennt Gate-Nummern und kennt jede Abflugzeit auswendig.',
    x: -5.8,
    z: 2.0,
    facing: 1.0,
    pose: 'wait',
    height: 1.7,
    model: 3,
    tint: 0xf0f6ff,
    accent: 0x35d7ff,
    skin: 0xe2b592,
    cloth: 0x24425c,
    accessory: 'bag',
    accentColor: 0x35d7ff,
    dialogue: dlg({
      start: n('Hallo, ich bin Nele vom Ticketschalter. Die große Maschine am Vorfeld steht nur zur Schau – fliegen kannst du mit Skylark und Möwe.', [
        ['Wo parken die Flugzeuge?', 'story'],
        ['Was kostet ein Flug?', 'rumor'],
        ['Hast du einen Tipp?', 'hint'],
      ]),
      story: n('Die Skylark steht auf Bahn 09/27 hinter dem Terminal. Die Möwe wartet auf dem Kiefernsee im Westen. Am Hangar rechts neben dem Terminal kaufst du beide.', [
        ['Was kostet ein Flug?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Die Skylark kostet 25.000 Dollar, die Möwe 32.000 Dollar. Eine Flugstunde bringt dir Geld ein, und der Tower spricht per Funk mit dir.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Steig in ein Flugzeug und drücke F zum Aussteigen. In der Luft öffnet K den Fallschirm. Für den Frachtflug brauchst du unbedingt die Möwe.', [
        ['Danke, Nele.', 'start'],
        ['Bis später.', 'rumor'],
      ]),
    }),
  },
  {
    id: 'in-mode-juna',
    interior: 'clothingShop',
    name: 'Juna Feld',
    role: 'Stilberaterin bei Faden & Form',
    district: 'Neon Strip · Faden & Form',
    bio: 'Stellt Outfits zusammen und achtet darauf, dass kein Logo auf der Kleidung klebt.',
    x: 5.2,
    z: 2.0,
    facing: -1.2,
    pose: 'guest',
    height: 1.72,
    model: 1,
    tint: 0xffe4cf,
    accent: 0xff8fd1,
    skin: 0xe0b089,
    cloth: 0x8a3a5a,
    accessory: 'bag',
    accentColor: 0xff8fd1,
    dialogue: dlg({
      start: n('Willkommen bei Faden & Form! An der Theke probierst du Teile in der Drehansicht aus und kaufst erst nach Bestätigung.', [
        ['Was gibt es hier?', 'story'],
        ['Wie speichere ich Outfits?', 'hint'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
      ]),
      story: n('Oberteile, Hosen, Schuhe, Jacken und Hüte in vielen Farben. Von 30 bis 400 Dollar ist alles dabei, und alles bleibt ohne Marken und Logos.', [
        ['Wie speichere ich Outfits?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Im Handy unter Kleiderschrank speicherst du drei Outfits und wechselst sie mit einem Tipp. Deine Frisur kommt vom Friseur Schere & Stil in Palmenhain.', [
        ['Danke, Juna.', 'start'],
        ['Bis später.', 'story'],
      ]),
      rumor: n('Auf dem Neon Strip heißt es, ein Kunde hat drei Outfits gespeichert und im Laden binnen Sekunden gewechselt. Die Verkäuferin schwört, er sei danach wie verwandelt gewesen.', [
        ['Was gibt es hier?', 'story'],
        ['Zurück zum Anfang.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-friseur-milo',
    interior: 'barberShop',
    name: 'Milo Brandt',
    role: 'Friseur bei Schere & Stil',
    district: 'Palmenhain · Schere & Stil',
    bio: 'Schneidet und färbt Haare, ohne lange Wartezeit.',
    x: -5.0,
    z: 2.2,
    facing: 1.0,
    pose: 'guest',
    height: 1.78,
    model: 2,
    tint: 0xf2d6c0,
    accent: 0x9fd8ff,
    skin: 0xd8a685,
    cloth: 0x2f4a6b,
    accessory: 'beanie',
    accentColor: 0x9fd8ff,
    dialogue: dlg({
      start: n('Hallo, ich bin Milo. Haarschnitt oder Farbe dürfen es sein? Sag einfach Bescheid, die Auswahl ist an der Theke.', [
        ['Was kostet ein Schnitt?', 'story'],
        ['Bleibt die Frisur?', 'hint'],
        ['Hast du ein Gerücht gehört?', 'rumor'],
      ]),
      story: n('Schnitte kosten 30 bis 120 Dollar, Farben 30 bis 160 Dollar. Du siehst alles vorher an der drehenden Figur und bestätigst erst dann.', [
        ['Bleibt die Frisur?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Ja, Frisur und Haarfarbe bleiben im Spielstand gespeichert. Auch wenn du die Kleidung wechselst oder das Spiel neu lädst.', [
        ['Danke, Milo.', 'start'],
        ['Bis später.', 'story'],
      ]),
      rumor: n('Ein Stammgast wollte unbedingt den Irokesenschnitt und dazu pinke Haare. Jetzt zieht er durch Palmenhain und jeder dreht sich nach ihm um.', [
        ['Was kostet ein Schnitt?', 'story'],
        ['Zurück zum Anfang.', 'start'],
      ]),
    }),
  },
  /* ---------------------------------------------------- Möbelhaus Wohnraum (v6.3) */
  {
    id: 'in-moebel-rita',
    interior: 'moebelhaus',
    name: 'Rita Sommer',
    role: 'Einrichtungsberaterin im Möbelhaus',
    district: 'Eisenkai · Möbelhaus Wohnraum',
    bio: 'Kennt jeden Stoff und jede Farbe und berät gern beim Einrichten.',
    x: -4.6,
    z: -1.2,
    facing: Math.PI / 2,
    pose: 'guest',
    height: 1.68,
    model: 1,
    tint: 0xfff1dc,
    accent: 0xffb36b,
    skin: 0xf2cdb0,
    cloth: 0x8a5a36,
    accessory: 'none',
    accentColor: 0xffb36b,
    dialogue: dlg({
      start: n('Willkommen im Möbelhaus Wohnraum! An der Theke bestellst du Sofa, Tisch, Bett und Deko für deine Wohnung.', [
        ['Wie richte ich ein?', 'story'],
        ['Was gibt es Neues?', 'rumor'],
        ['Danke.', 'start'],
      ]),
      story: n('Bestellte Möbel werden direkt in deine Wohnung geliefert. Drinnen öffnest du mit „Einrichten“ den Katalog, tippst ein Möbel an und ziehst es an seinen Platz. Drehen geht per Knopf.', [
        ['Und der Fernseher?', 'rumor'],
        ['Noch ein Tipp?', 'story2'],
      ]),
      rumor: n('Bett, Fernseher, Küchenzeile und Lampe sind nicht nur Deko: Schlafen heilt, die Küche macht satt und der Fernseher zeigt die Nachrichten über deine Fahndung.', [
        ['Gut zu wissen.', 'story'],
        ['Noch ein Tipp?', 'story2'],
      ]),
      story2: n('Ein Tipp: Stell die Möbel nicht zu dicht an die Wände, sonst lässt sich das Sofa nicht mehr drehen. Einfach kurz ein Stück wegrücken und dann drehen.', [
        ['Danke für den Tipp.', 'start'],
        ['Bis bald.', 'start'],
      ]),
    }),
  },

  /* ------------------------------------------ Kronenbank Altstadt (ab v9.9) */
  {
    id: 'in-bank-hermann',
    interior: 'bank',
    name: 'Hermann Roth',
    role: 'Stammkunde am Bankschalter',
    district: 'Altstadt · Kronenbank',
    bio: 'Vergleicht Zinsen und kennt die Laufzeiten der Kronenbank auswendig.',
    x: -4.5,
    z: 1.5,
    facing: 1.2,
    pose: 'wait',
    height: 1.76,
    model: 0,
    tint: 0xe8f1ff,
    accent: 0x4f9fe0,
    skin: 0xf0c3a0,
    cloth: 0x24384f,
    accessory: 'cap',
    accentColor: 0x4f9fe0,
    dialogue: dlg({
      start: n('Ich warte hier auf meinen Kontoauszug. Willst du auch etwas über die Kronenbank wissen, bevor du zur Theke gehst?', [
        ['Was gibt es für Konten?', 'story'],
        ['Wie läuft ein Kredit?', 'rumor'],
        ['Hast du einen Tipp?', 'hint'],
      ]),
      story: n('Es gibt das Girokonto für den Alltag, ein Sparkonto mit kleinem Tageszins und den Tresor für Bargeld, das sicher liegen soll.', [
        ['Und der Kredit?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Ein Kredit hat eine feste Laufzeit. Wer die Rate nicht zahlt, bekommt erst eine Mahnung, dann höhere Zinsen und am Ende wird ein Auto gepfändet.', [
        ['Gibt es einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Öffne im Handy die Bank-App oder sprich an der Theke. Der Tresorraum ist rechts durch die Tür, dort liegt dein Bargeld sicher.', [
        ['Danke, Hermann.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
  {
    id: 'in-bank-gerda',
    interior: 'bank',
    name: 'Gerda Sommer',
    role: 'Hausverwalterin auf Immobiliensuche',
    district: 'Altstadt · Kronenbank',
    bio: 'Verwaltet Häuser in der Altstadt und prüft Angebote für Ladenlokale und Garagen.',
    x: 2.6,
    z: 2.4,
    facing: -2.2,
    pose: 'guest',
    height: 1.66,
    model: 1,
    tint: 0xf2e8d8,
    accent: 0x4f9fe0,
    skin: 0xe0b089,
    cloth: 0x5a3a4a,
    accessory: 'bag',
    accentColor: 0x4f9fe0,
    dialogue: dlg({
      start: n('Ich schaue mir gerade Immobilienangebote der Bank an. Möchtest du wissen, wie man mit Miete Geld verdient?', [
        ['Welche Immobilien gibt es?', 'story'],
        ['Lohnt sich Renovierung?', 'rumor'],
        ['Hast du einen Tipp?', 'hint'],
      ]),
      story: n('Die Bank verkauft ein Ladenlokal in der Altstadt, eine Garage am Eisenkai und einen Baugrund im Lindenpark. Jeden Spieltag kommt Miete aufs Girokonto.', [
        ['Und die Renovierung?', 'rumor'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      rumor: n('Eine Renovierung kostet Geld, hebt aber die Miete und die Auslastung. In guter Lage ist die Auslastung höher als am Stadtrand, also lohnt sich der Blick auf die Zahlen.', [
        ['Hast du einen Tipp?', 'hint'],
        ['Zurück zum Anfang.', 'start'],
      ]),
      hint: n('Kauf erst eine günstige Garage oder den Baugrund, dann renoviere in Ruhe. Alles findest du im Handy unter Bank bei Immobilien.', [
        ['Danke, Gerda.', 'story'],
        ['Bis später.', 'start'],
      ]),
    }),
  },
];

export const INTERIOR_NPCS_BY_ID: Readonly<Record<string, InteriorNpcDef>> = Object.fromEntries(
  INTERIOR_NPCS.map((npc) => [npc.id, npc]),
);

const INTERIOR_NPC_IDS: ReadonlySet<string> = new Set(INTERIOR_NPCS.map((npc) => npc.id));

export function getInteriorNpcById(id: string): InteriorNpcDef | null {
  return INTERIOR_NPCS_BY_ID[id] ?? null;
}

export function isKnownInteriorNpcId(id: unknown): id is string {
  return typeof id === 'string' && INTERIOR_NPC_IDS.has(id);
}

export function getInteriorNpcsFor(interior: InteriorId): readonly InteriorNpcDef[] {
  return INTERIOR_NPCS.filter((npc) => npc.interior === interior);
}

/** Nächster Innenraum-NPC in Reichweite (oder null). Reine Funktion, testbar. */
export function findNearestInteriorNpc(
  interior: InteriorId,
  x: number,
  z: number,
  maxDist: number,
): { npc: InteriorNpcDef; dist: number } | null {
  let best: { npc: InteriorNpcDef; dist: number } | null = null;
  let bestSq = maxDist * maxDist;
  for (const npc of INTERIOR_NPCS) {
    if (npc.interior !== interior) continue;
    const dx = npc.x - x;
    const dz = npc.z - z;
    const dSq = dx * dx + dz * dz;
    if (dSq <= bestSq) {
      bestSq = dSq;
      best = { npc, dist: Math.sqrt(dSq) };
    }
  }
  return best;
}
