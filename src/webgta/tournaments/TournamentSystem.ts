import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { SaveManager } from '../save/SaveManager';
import type { ShootingRangeState } from '../player/shootingRange';
import type { RaceTrackId } from '../races/raceData';
import type { SeasonalFestivalId } from '../festivals/festivalYearData';
import {
  FESTIVAL_EVENT_IDS,
  RACE_CHAMPIONSHIP_ROUNDS,
  RACE_CHAMPIONSHIP_ROUNDS_COUNT,
  RACE_CHAMPIONSHIP_RIVALS,
  RACE_TROPHY_ID,
  RACE_TROPHY_NAME,
  SHOOTING_ROUNDS_COUNT,
  TOURNAMENT_ORDER,
  TOURNAMENT_VENUES,
  applyFestivalContestResult,
  applyRaceChampionshipResult,
  applyShootingRound,
  cancelTournament,
  championshipRoundAvailability,
  createFestivalAnnualState,
  createFishingTournamentState,
  createRaceChampionshipState,
  createShootingTournamentState,
  dayInTournamentSeason,
  festivalContestPlace,
  fishingRanking,
  fishingWindowForSeason,
  nextChampionshipRound,
  nextFestivalForAnnual,
  nextShootingRound,
  recordFishingTournamentCatch,
  registerTournament,
  seasonLabel,
  settleFishingTournament,
  tournamentSeasonOfDay,
  type FishingTournamentState,
  type TournamentId,
  type TournamentsSave,
} from './tournamentData';
import './tournaments.css';

export interface TournamentSystemOptions {
  bus: EventBus<WebGtaEvents>;
  save: SaveManager;
  getDay(): number;
  getHours(): number;
  onCashReward(label: string, amount: number): void;
  onPhoneRefresh?(): void;
  /** Startet ein Meisterschaftsrennen mit vorgegebenen Gegnern (RaceSystem). */
  onStartRaceRound(trackId: RaceTrackId, rivals: readonly { name: string; pace: number; specId?: string }[]): boolean;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatHours(hour: number): string {
  const safe = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 0;
  const h = Math.floor(safe);
  const m = Math.floor((safe - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Turniere & Ligen (v9.6): Renn-Meisterschaft, Schießwettbewerb, Angel-Turnier
 * und Fest-Jahreswertung. Alles lokal gegen Computer-Gegner, eine Handy-App
 * „Turniere“ mit Anmeldung, Startzeit, Tabelle, Abbruch ohne Strafe und
 * Wiederholbarkeit in der nächsten Saison.
 */
export class TournamentSystem {
  private readonly opts: TournamentSystemOptions;

  constructor(options: TournamentSystemOptions) {
    this.opts = options;
  }

  private currentSeason(): number {
    return tournamentSeasonOfDay(this.opts.getDay());
  }

  private currentSave(): TournamentsSave {
    return this.opts.save.state.tournaments;
  }

  private commit(save: TournamentsSave): void {
    this.opts.save.updateTournaments(save);
    this.opts.save.save('auto');
    this.opts.onPhoneRefresh?.();
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger' = 'info', durationMs = 2800): void {
    this.opts.bus.emit('onNotification', { text, tone, durationMs });
  }

  /** Kartenmarker für alle Turnierorte (eine Stelle für die Karte). */
  getMapMarkers(): Array<{ id: string; x: number; z: number; color: string; label: string }> {
    return TOURNAMENT_ORDER.map((id) => {
      const venue = TOURNAMENT_VENUES[id];
      return { id: `turnier-${id}`, x: venue.x, z: venue.z, color: venue.color, label: `Turnier: ${venue.title}` };
    });
  }

  update(_dt: number): void {
    const season = this.currentSeason();
    const day = this.opts.getDay();
    const hours = this.opts.getHours();
    const fishing = this.currentSave().fishing;
    if (!fishing || fishing.done || !fishing.registered || fishing.season !== season) return;
    const result = settleFishingTournament(this.currentSave(), season, day, hours);
    if (!result.settled) return;
    this.commit(result.save);
    if (result.cash > 0) this.opts.onCashReward('Angel-Turnier – Prämie', result.cash);
    const fish = result.bestFish;
    this.notify(
      fish
        ? `Angel-Turnier beendet: Platz ${result.playerPlace} mit ${fish.name} (${fish.kg.toFixed(2)} kg) · +${result.cash} $`
        : `Angel-Turnier beendet: kein Fang – Platz ${result.playerPlace}. Nächste Saison wieder!`,
      fish ? 'success' : 'info',
      4200,
    );
  }

  register(id: TournamentId): boolean {
    const season = this.currentSeason();
    const result = registerTournament(this.currentSave(), id, season);
    if (!result.ok) {
      if (result.reason === 'done') {
        this.notify(`${TOURNAMENT_VENUES[id].title}: Diese Saison ist abgeschlossen – nächste Saison wiederholbar.`, 'info', 3200);
      }
      return false;
    }
    if (result.reason === 'already') {
      this.notify(`Für ${TOURNAMENT_VENUES[id].title} bist du bereits angemeldet.`, 'info', 2200);
      return true;
    }
    this.commit(result.save as TournamentsSave);
    this.notify(`Angemeldet: ${TOURNAMENT_VENUES[id].title} · ${seasonLabel(season)}`, 'success', 3000);
    return true;
  }

  cancel(id: TournamentId): boolean {
    const result = cancelTournament(this.currentSave(), id, this.currentSeason());
    if (!result.ok) return false;
    this.commit(result.save as TournamentsSave);
    this.notify(`${TOURNAMENT_VENUES[id].title} abgebrochen – ohne Strafe.`, 'info', 2800);
    return true;
  }

  startRaceRound(): boolean {
    const season = this.currentSeason();
    const state = this.currentSave().racing;
    if (!state || state.season !== season || !state.registered) {
      this.notify('Für die Renn-Meisterschaft zuerst anmelden.', 'warning', 2600);
      return false;
    }
    const availability = championshipRoundAvailability(state, season, this.opts.getDay(), this.opts.getHours());
    if (availability !== 'open') {
      const round = nextChampionshipRound(state);
      if (availability === 'locked' && round) {
        this.notify(
          `Rennen ${round.index + 1} startet an Spieltag ${season * 20 + round.seasonDay} um ${formatHours(round.startHour)} Uhr.`,
          'info',
          3200,
        );
      }
      return false;
    }
    const round = nextChampionshipRound(state);
    if (!round) return false;
    const rivals = RACE_CHAMPIONSHIP_RIVALS.map((rival) => ({
      name: rival.name,
      pace: rival.skill,
      specId: rival.specId,
    }));
    const started = this.opts.onStartRaceRound(round.trackId, rivals);
    if (!started) this.notify('Rennen kann gerade nicht gestartet werden (Story/Job oder offenes Panel).', 'warning', 2800);
    return started;
  }

  /** Ergebnis eines gefahrenen Meisterschaftsrennens buchen (von RaceSystem). */
  recordRaceResult(trackId: RaceTrackId, place: number, timeSec: number): void {
    const season = this.currentSeason();
    const current = this.currentSave().racing;
    if (!current || current.season !== season || !current.registered) return;
    if (championshipRoundAvailability(current, season, this.opts.getDay(), this.opts.getHours()) !== 'open') return;
    const result = applyRaceChampionshipResult(this.currentSave(), season, trackId, place, timeSec);
    if (!result.ok) return;
    this.commit(result.save);
    this.notify(
      `Meisterschaft Rennen ${result.round + 1}/${RACE_CHAMPIONSHIP_ROUNDS_COUNT}: Platz ${place} · +${result.points} Pkt`,
      'success',
      3200,
    );
    if (result.done) {
      if (result.cash > 0) this.opts.onCashReward(`Renn-Meisterschaft – ${result.playerPlace}. Platz`, result.cash);
      this.notify(
        `Renn-Meisterschaft beendet: Platz ${result.playerPlace} · Prämie +${result.cash} $` +
          (result.newTrophy ? ` · ${RACE_TROPHY_NAME} steht in deiner Wohnung!` : ''),
        result.playerPlace === 1 ? 'success' : 'info',
        5000,
      );
    }
  }

  /** Ergebnis einer Schießstand-Übung buchen (von Interiors, nur wenn angemeldet). */
  recordShootingAttempt(state: ShootingRangeState): void {
    if (!state.finished || state.reason === 'aborted') return;
    const result = applyShootingRound(this.currentSave(), this.currentSeason(), {
      hits: state.hits,
      shots: state.shots,
      timeSec: state.finishTimeSec,
      completed: state.completed,
    });
    if (!result.ok || !result.result) return;
    this.commit(result.save);
    if (result.cash > 0) this.opts.onCashReward(`Schießwettbewerb – Durchgang ${result.round + 1}`, result.cash);
    this.notify(
      `Schießwettbewerb Durchgang ${result.round + 1}/${SHOOTING_ROUNDS_COUNT}: Platz ${result.result.place} · ${result.result.score} Punkte · +${result.result.reward} $`,
      'success',
      3400,
    );
    if (result.done) {
      this.notify(
        `Schießwettbewerb beendet: Platz ${result.playerPlace} · großer Preis +${result.prize} $`,
        result.playerPlace === 1 ? 'success' : 'info',
        5000,
      );
    }
  }

  /** Gefangenen Fisch im Angel-Turnier-Fenster zählen (von LeisureSystem). */
  recordFishingCatch(fish: { name: string; kg: number; cm: number }): void {
    const result = recordFishingTournamentCatch(
      this.currentSave(),
      this.currentSeason(),
      fish,
      this.opts.getDay(),
      this.opts.getHours(),
    );
    if (!result.ok || !result.improved) return;
    this.commit(result.save);
    this.notify(
      `Angel-Turnier: neuer bester Fisch – ${fish.name}, ${fish.kg.toFixed(2)} kg, ${fish.cm.toFixed(1)} cm!`,
      'success',
      3000,
    );
  }

  /** Gewonnenen Fest-Wettbewerb in die Jahreswertung buchen (von FestivalYearSystem). */
  recordFestivalContest(festivalId: SeasonalFestivalId, timeLeftSec: number, _timeLimitSec: number): void {
    if (!FESTIVAL_EVENT_IDS.includes(festivalId)) return;
    const result = applyFestivalContestResult(this.currentSave(), this.currentSeason(), festivalId, timeLeftSec);
    if (!result.ok) return;
    this.commit(result.save);
    if (result.cash > 0) this.opts.onCashReward('Fest-Jahreswertung – Jahresprämie', result.cash);
    this.notify(
      `Fest-Jahreswertung: Platz ${result.place} beim Wettbewerb · +${result.points} Pkt` +
        (result.done ? ` · Saison-Platz ${result.playerPlace}, Prämie +${result.prize} $` : ''),
      'success',
      3600,
    );
  }

  /* ------------------------------------------------------------ Handy-App „Turniere“ */

  renderPhone(): HTMLElement {
    const wrap = el('div', 'wg-tournament-phone');
    wrap.dataset.wgTournamentPhone = 'true';
    const season = this.currentSeason();
    const day = this.opts.getDay();
    const hours = this.opts.getHours();
    const save = this.currentSave();

    const head = el('div', 'wg-tournament-head');
    head.append(
      el('strong', 'wg-tournament-head__title', '🏆 Turniere & Ligen'),
      el('span', 'wg-tournament-head__meta', `${seasonLabel(season)} · Spieltag ${dayInTournamentSeason(day)}/${20} · ${formatHours(hours)} Uhr`),
    );
    wrap.appendChild(head);
    wrap.appendChild(
      el('p', 'wg-tournament-note', 'Alles läuft lokal gegen computergesteuerte Gegner. Anmeldung ist kostenlos, Abbrechen kostet nichts. Jede Saison sind alle Turniere wiederholbar.'),
    );

    for (const id of TOURNAMENT_ORDER) {
      wrap.appendChild(this.renderTournamentCard(id, save, season, day, hours));
    }

    if (save.trophies.includes(RACE_TROPHY_ID)) {
      const trophy = el('div', 'wg-tournament-trophy', `🏆 ${RACE_TROPHY_NAME}: gewonnen und in deiner Wohnung ausgestellt.`);
      wrap.appendChild(trophy);
    }
    return wrap;
  }

  private renderTournamentCard(
    id: TournamentId,
    save: TournamentsSave,
    season: number,
    day: number,
    hours: number,
  ): HTMLElement {
    const venue = TOURNAMENT_VENUES[id];
    const card = el('section', 'wg-tournament-card');
    card.dataset.tournament = id;
    card.style.setProperty('--tournament-accent', venue.color);

    const top = el('div', 'wg-tournament-card__top');
    const titleRow = el('div', 'wg-tournament-card__title-row');
    titleRow.append(
      el('span', 'wg-tournament-card__icon', venue.icon),
      el('strong', 'wg-tournament-card__title', venue.title),
    );
    top.appendChild(titleRow);
    const state = this.stateFor(id, save, season);
    const statusText = this.statusText(id, state, season, day, hours);
    top.appendChild(el('span', 'wg-tournament-card__status', statusText));
    card.appendChild(top);
    card.append(
      el('p', 'wg-tournament-card__place', `${venue.place} · ${venue.description}`),
    );

    const actions = el('div', 'wg-tournament-actions');
    const addButton = (label: string, action: string, primary = false, disabled = false): HTMLButtonElement => {
      const btn = el('button', `wg-tournament-btn${primary ? ' is-primary' : ''}`, label);
      btn.type = 'button';
      btn.dataset.action = action;
      btn.dataset.tournament = id;
      btn.disabled = disabled;
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.handlePhoneAction(id, action);
      });
      actions.appendChild(btn);
      return btn;
    };

    const isRegisteredCurrent = this.isRegistered(id, state, season);
    const isDoneCurrent = this.isDone(id, state, season);
    if (!isRegisteredCurrent && !isDoneCurrent) {
      addButton('Anmelden', 'register', true);
      addButton('Zum Ort', 'waypoint');
    } else if (isRegisteredCurrent && !isDoneCurrent) {
      if (id === 'rennmeisterschaft') {
        const availability = state ? championshipRoundAvailability(state as ReturnType<typeof createRaceChampionshipState>, season, day, hours) : 'locked';
        addButton('Nächstes Rennen', 'start-race', availability === 'open', availability !== 'open');
      }
      addButton('Zum Ort', 'waypoint');
      addButton('Abbrechen (ohne Strafe)', 'cancel');
    } else {
      addButton('Zum Ort', 'waypoint');
      if (isDoneCurrent) addButton('Nächste Saison', 'register', false, true);
    }
    card.appendChild(actions);

    if (!isRegisteredCurrent && !isDoneCurrent) {
      card.appendChild(el('p', 'wg-tournament-note', 'Noch nicht angemeldet – melde dich an, um mitzumachen.'));
    } else {
      card.appendChild(this.renderProgress(id, state, season));
      card.appendChild(this.renderStandings(id, state, season));
    }
    if (id === 'rennmeisterschaft' && isDoneCurrent && state && (state as ReturnType<typeof createRaceChampionshipState>).playerPlace === 1) {
      card.appendChild(el('p', 'wg-tournament-note', `🏆 Meister! ${RACE_TROPHY_NAME} steht in deiner Wohnung.`));
    }
    return card;
  }

  private handlePhoneAction(id: TournamentId, action: string): void {
    if (action === 'register') {
      this.register(id);
      return;
    }
    if (action === 'cancel') {
      this.cancel(id);
      return;
    }
    if (action === 'start-race') {
      this.startRaceRound();
      return;
    }
    if (action === 'waypoint') {
      const venue = TOURNAMENT_VENUES[id];
      this.opts.save.updatePhone({ waypoint: { x: venue.x, z: venue.z, label: venue.place } });
      this.opts.save.save('phone');
      this.notify(`Wegpunkt gesetzt: ${venue.place}`, 'info', 2200);
      this.opts.onPhoneRefresh?.();
    }
  }

  private stateFor(id: TournamentId, save: TournamentsSave, season: number): unknown {
    if (id === 'rennmeisterschaft') return save.racing && save.racing.season === season ? save.racing : null;
    if (id === 'schiesswettbewerb') return save.shooting && save.shooting.season === season ? save.shooting : null;
    if (id === 'angelturnier') return save.fishing && save.fishing.season === season ? save.fishing : null;
    return save.festivals && save.festivals.season === season ? save.festivals : null;
  }

  private isRegistered(id: TournamentId, state: unknown, season: number): boolean {
    void season;
    if (!state) return false;
    const record = state as { registered?: boolean; results?: unknown[] };
    if (id === 'festwertung' && (record.results?.length ?? 0) > 0) return true;
    return record.registered === true;
  }

  private isDone(id: TournamentId, state: unknown, season: number): boolean {
    if (!state) return false;
    void id;
    void season;
    return (state as { done?: boolean }).done === true;
  }

  private statusText(id: TournamentId, state: unknown, season: number, day: number, hours: number): string {
    if (!state) return 'Diese Saison noch offen';
    const record = state as { registered?: boolean; done?: boolean; playerPlace?: number | null; prize?: number };
    if (record.done) {
      const place = record.playerPlace ?? 0;
      return `Beendet · Platz ${place}${record.prize ? ` · +${record.prize} $` : ''}`;
    }
    if (id === 'festwertung' && !record.registered) return 'Diese Saison noch offen';
    if (!record.registered) return 'Noch nicht angemeldet';

    if (id === 'rennmeisterschaft') {
      const racing = state as ReturnType<typeof createRaceChampionshipState>;
      const availability = championshipRoundAvailability(racing, season, day, hours);
      const round = nextChampionshipRound(racing);
      if (!round) return 'Beendet';
      if (availability === 'open') return `Läuft: Rennen ${round.index + 1}/${RACE_CHAMPIONSHIP_ROUNDS_COUNT} ist startklar`;
      const unlockDay = season * 20 + round.seasonDay;
      return `Nächstes Rennen: Spieltag ${unlockDay}, ${formatHours(round.startHour)} Uhr (Rennen ${round.index + 1}/${RACE_CHAMPIONSHIP_ROUNDS_COUNT})`;
    }
    if (id === 'schiesswettbewerb') {
      const shooting = state as ReturnType<typeof createShootingTournamentState>;
      const round = nextShootingRound(shooting);
      return round === null
        ? 'Alle Durchgänge geschafft'
        : `Durchgang ${round + 1}/${SHOOTING_ROUNDS_COUNT} offen – Schießstand in Ammu-Neon starten`;
    }
    if (id === 'angelturnier') {
      const fishing = state as FishingTournamentState;
      if (fishing.done) return 'Beendet';
      if (day < fishing.day) {
        return `Start: Spieltag ${fishing.day}, ${formatHours(fishing.startHour)}–${formatHours(fishing.endHour)} Uhr`;
      }
      if (day === fishing.day && hours < fishing.endHour) {
        return `Läuft: Angelsteg Kiefernsee, bis ${formatHours(fishing.endHour)} Uhr`;
      }
      return 'Wertung läuft …';
    }
    const annual = state as ReturnType<typeof createFestivalAnnualState>;
    const nextFestival = nextFestivalForAnnual(annual, season);
    return nextFestival
      ? `Jahreswertung läuft · nächstes Fest: ${nextFestival}`
      : 'Alle fünf Fest-Wettbewerbe gewertet';
  }

  private renderProgress(id: TournamentId, state: unknown, season: number): HTMLElement {
    const box = el('div', 'wg-tournament-progress');
    if (!state) return box;
    const hours = this.opts.getHours();
    const day = this.opts.getDay();

    if (id === 'rennmeisterschaft') {
      const racing = state as ReturnType<typeof createRaceChampionshipState>;
      const title = el('div', 'wg-tournament-subtitle', `Rennen · Punkte 10-8-6-4-2-1`);
      box.appendChild(title);
      for (const round of RACE_CHAMPIONSHIP_ROUNDS) {
        const result = racing.results.find((entry) => entry.round === round.index);
        const unlockDay = season * 20 + round.seasonDay;
        const line = el('div', `wg-tournament-row${result ? ' is-done' : ''}`);
        const label = `R${round.index + 1} · ${round.trackId}`;
        const value = result
          ? `Platz ${result.place} · +${result.points} Pkt`
          : racing.registered && championshipRoundAvailability(racing, season, day, hours) === 'open' && nextChampionshipRound(racing)?.index === round.index
            ? 'startklar'
            : `ab Spieltag ${unlockDay}, ${formatHours(round.startHour)} Uhr`;
        line.append(el('span', 'wg-tournament-row__label', label), el('span', 'wg-tournament-row__value', value));
        box.appendChild(line);
      }
      return box;
    }
    if (id === 'schiesswettbewerb') {
      const shooting = state as ReturnType<typeof createShootingTournamentState>;
      box.appendChild(el('div', 'wg-tournament-subtitle', 'Fünf Durchgänge · Zeit und Treffer zählen'));
      for (let round = 0; round < SHOOTING_ROUNDS_COUNT; round += 1) {
        const result = shooting.results.find((entry) => entry.round === round);
        const line = el('div', `wg-tournament-row${result ? ' is-done' : ''}`);
        const label = `Durchgang ${round + 1}`;
        const value = result
          ? `${result.score} Pkt · Platz ${result.place} · +${result.reward} $`
          : nextShootingRound(shooting) === round
            ? 'offen – Übung in Ammu-Neon starten'
            : 'wartet';
        line.append(el('span', 'wg-tournament-row__label', label), el('span', 'wg-tournament-row__value', value));
        box.appendChild(line);
      }
      return box;
    }
    if (id === 'angelturnier') {
      const fishing = state as FishingTournamentState;
      const window = fishingWindowForSeason(season);
      box.appendChild(
        el('div', 'wg-tournament-subtitle', `Zeitfenster: Spieltag ${window.day}, ${formatHours(window.startHour)}–${formatHours(window.endHour)} Uhr (3 Stunden)`),
      );
      const best = fishing.bestFish;
      const line = el('div', `wg-tournament-row${best ? ' is-done' : ''}`);
      line.append(
        el('span', 'wg-tournament-row__label', 'Dein bester Fisch'),
        el('span', 'wg-tournament-row__value', best ? `${best.name} · ${best.kg.toFixed(2)} kg · ${best.cm.toFixed(1)} cm` : 'noch kein Fang'),
      );
      box.appendChild(line);
      box.appendChild(el('div', 'wg-tournament-row', `Fänge im Fenster: ${fishing.catches}`));
      return box;
    }
    const annual = state as ReturnType<typeof createFestivalAnnualState>;
    box.appendChild(el('div', 'wg-tournament-subtitle', 'Die fünf Fest-Wettbewerbe der Saison'));
    for (const festivalId of FESTIVAL_EVENT_IDS) {
      const result = annual.results.find((entry) => entry.festivalId === festivalId);
      const line = el('div', `wg-tournament-row${result ? ' is-done' : ''}`);
      line.append(
        el('span', 'wg-tournament-row__label', festivalId),
        el('span', 'wg-tournament-row__value', result ? `Platz ${result.place} · +${result.points} Pkt` : 'offen'),
      );
      box.appendChild(line);
    }
    return box;
  }

  private renderStandings(id: TournamentId, state: unknown, season: number): HTMLElement {
    const box = el('div', 'wg-tournament-table');
    const title = el('div', 'wg-tournament-subtitle', 'Tabelle');
    box.appendChild(title);
    if (!state) return box;
    let rows: Array<{ name: string; isPlayer: boolean; points: number; extra?: string }> = [];
    if (id === 'angelturnier') {
      const fishing = state as FishingTournamentState;
      rows = fishingRanking(season, fishing.bestFish).map((row) => ({
        name: row.name,
        isPlayer: row.isPlayer,
        points: row.points,
        extra: row.fish ? `${row.fish.name} ${row.fish.kg.toFixed(2)} kg` : 'kein Fang',
      }));
    } else {
      const standings = (state as { standings?: Array<{ name: string; isPlayer: boolean; points: number }> }).standings ?? [];
      rows = standings.map((row) => ({ name: row.name, isPlayer: row.isPlayer, points: row.points }));
    }
    rows.forEach((row, index) => {
      const line = el('div', `wg-tournament-table__row${row.isPlayer ? ' is-player' : ''}`);
      line.append(
        el('span', 'wg-tournament-table__rank', `${index + 1}.`),
        el('span', 'wg-tournament-table__name', row.isPlayer ? `${row.name} (Du)` : row.name),
        el('span', 'wg-tournament-table__points', `${row.points} Pkt${row.extra ? ` · ${row.extra}` : ''}`),
      );
      box.appendChild(line);
    });
    return box;
  }

  getDebugState(): {
    season: number;
    day: number;
    tournaments: TournamentsSave;
    nextFestival: SeasonalFestivalId | null;
    fishingWindow: { day: number; startHour: number; endHour: number };
    raceRoundOpen: boolean;
  } {
    const season = this.currentSeason();
    const day = this.opts.getDay();
    const hours = this.opts.getHours();
    const save = this.currentSave();
    const racing = save.racing && save.racing.season === season ? save.racing : null;
    return {
      season,
      day,
      tournaments: save,
      nextFestival: nextFestivalForAnnual(save.festivals, season),
      fishingWindow: fishingWindowForSeason(season),
      raceRoundOpen: racing ? championshipRoundAvailability(racing, season, day, hours) === 'open' : false,
    };
  }

  /** Debug/Test: Festwertung direkt mit einem Zeitrest buchen. */
  debugRecordFestival(festivalId: SeasonalFestivalId, timeLeftSec: number): boolean {
    const before = this.currentSave().festivals?.results.length ?? 0;
    this.recordFestivalContest(festivalId, timeLeftSec, 55);
    return (this.currentSave().festivals?.results.length ?? 0) > before;
  }

  /** Debug/Test: Schießstand-Ergebnis direkt buchen. */
  debugRecordShooting(hits: number, timeSec: number): boolean {
    const before = this.currentSave().shooting?.results.length ?? 0;
    this.recordShootingAttempt({
      active: false,
      elapsed: timeSec,
      timeLeft: Math.max(0, 30 - timeSec),
      hits,
      headshots: 0,
      shots: hits,
      hitsNeeded: 8,
      timeLimit: 30,
      finished: true,
      completed: hits >= 8,
      reason: hits >= 8 ? 'completed' : 'timeout',
      accuracy: 1,
      reward: 0,
      finishTimeSec: timeSec,
    });
    return (this.currentSave().shooting?.results.length ?? 0) > before;
  }

  debugPlaceForFestival(festivalId: SeasonalFestivalId, timeLeftSec: number): number {
    return festivalContestPlace(this.currentSeason(), festivalId, timeLeftSec);
  }

  debugSettleFishing(): boolean {
    const result = settleFishingTournament(this.currentSave(), this.currentSeason(), this.opts.getDay(), this.opts.getHours());
    if (!result.settled) return false;
    this.commit(result.save);
    return true;
  }

  debugReset(): void {
    this.commit(createEmptyTournaments());
  }
}

function createEmptyTournaments(): TournamentsSave {
  return {
    racing: createRaceChampionshipState(0),
    shooting: createShootingTournamentState(0),
    fishing: createFishingTournamentState(0),
    festivals: createFestivalAnnualState(0),
    trophies: [],
    totalEarned: 0,
  };
}
