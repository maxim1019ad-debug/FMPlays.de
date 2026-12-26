// Europa-Krone – Aktionen für Forschung: Übersicht, Machbarkeit und Befehle.
// Reine Logik ohne DOM. Die Techniken und Kosten stehen in core/balance.ts.
import type {Command, GameState} from '../core/types';
import {TECHS, TECH_BY_ID} from '../core/balance';

export interface TechnikAnzeige {
  techId: string;
  name: string;
  description: string;
  cost: number;
  ticks: number;
  erforscht: boolean;
  laeuft: boolean;
  enabled: boolean;
  reason: string | null;
}

export interface LaufendeForschung {
  techId: string;
  name: string;
  beschreibung: string;
  ticksLeft: number;
  totalTicks: number;
  prozent: number;
}

export interface ForschungsLage {
  laufend: LaufendeForschung | null;
  techniken: TechnikAnzeige[];
  erforscht: string[];
}

/** Prüft, ob eine Technik jetzt gestartet werden darf (gleiche Regeln wie startResearch). */
export function forschungMoeglichkeit(state: GameState, nationId: string, techId: string): {enabled: boolean; reason: string | null} {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return {enabled: false, reason: 'Nation ist nicht aktiv.'};
  const tech = TECH_BY_ID[techId];
  if (!tech) return {enabled: false, reason: `Unbekannte Technologie: ${techId}.`};
  if (nation.technologies.includes(techId)) return {enabled: false, reason: `${tech.name} ist bereits erforscht.`};
  if (nation.research) {
    const laufend = TECH_BY_ID[nation.research.techId]?.name ?? nation.research.techId;
    return {enabled: false, reason: `Es läuft bereits eine Forschung (${laufend}).`};
  }
  if (nation.money < tech.cost) return {enabled: false, reason: `Nicht genug Geld (${tech.cost} nötig).`};
  return {enabled: true, reason: null};
}

/** Vollständige Forschungsansicht für ein Land. */
export function forschungsLage(state: GameState, nationId: string): ForschungsLage {
  const nation = state.nations[nationId];
  if (!nation) {
    return {laufend: null, techniken: [], erforscht: []};
  }
  let laufend: LaufendeForschung | null = null;
  if (nation.research) {
    const tech = TECH_BY_ID[nation.research.techId];
    const total = Math.max(1, nation.research.totalTicks);
    const left = Math.max(0, nation.research.ticksLeft);
    laufend = {
      techId: nation.research.techId,
      name: tech ? tech.name : nation.research.techId,
      beschreibung: tech ? tech.description : '',
      ticksLeft: left,
      totalTicks: total,
      prozent: Math.max(0, Math.min(100, Math.round(((total - left) / total) * 100))),
    };
  }
  const techniken: TechnikAnzeige[] = TECHS.map((tech) => {
    const moeglich = forschungMoeglichkeit(state, nationId, tech.id);
    return {
      techId: tech.id,
      name: tech.name,
      description: tech.description,
      cost: tech.cost,
      ticks: tech.researchTicks,
      erforscht: nation.technologies.includes(tech.id),
      laeuft: nation.research?.techId === tech.id,
      enabled: moeglich.enabled,
      reason: moeglich.reason,
    };
  });
  // v7.4: Shop-Kaeufe stehen ebenfalls in technologies, gehoeren aber nicht zur Forschungsliste.
  const erforscht = nation.technologies
    .filter((id) => Boolean(TECH_BY_ID[id]))
    .map((id) => TECH_BY_ID[id].name);
  return {laufend, techniken, erforscht};
}

export function forschungsBefehl(techId: string): Command {
  return {type: 'startResearch', techId};
}
