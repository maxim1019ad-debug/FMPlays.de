/**
 * Handy-App „Tagesaufgaben“ (v9.0): drei Tagesaufgaben mit Balken und Belohnung,
 * Zusatzbelohnung, Serie, Wochenziel und aktive Rabattmarke.
 * Rein darstellend, liest nur den Spielstand.
 */
import type { GameSave } from '../save/SaveManager';
import {
  DAILY_ALL_BONUS,
  activeDailyDiscount,
  dailyTaskViews,
  dailyWeeklyView,
  streakBonusFor,
} from './dailyTasks';
import './daily.css';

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

function rewardIcon(kind: 'cash' | 'discount' | 'achievement'): string {
  if (kind === 'cash') return '💵';
  if (kind === 'discount') return '🏷️';
  return '🏆';
}

export function renderDailyPhoneApp(state: GameSave): HTMLElement {
  const save = state.dailyTasks;
  const day = Math.max(1, Math.round(state.time?.day ?? 1));
  const wrap = el('div', 'wg-daily');
  wrap.dataset.section = 'daily';

  // Kopf: Spieltag + Serie
  const head = el('section', 'wg-daily-card wg-daily-head');
  const titleRow = el('div', 'wg-daily-head__row');
  titleRow.append(
    el('p', 'wg-daily-section-title', `Spieltag ${day}`),
    el('span', 'wg-daily-pill', `Serie ${save.streak} ${save.streak === 1 ? 'Tag' : 'Tage'}`),
  );
  head.appendChild(titleRow);
  const nextStreak = save.streak + 1;
  head.appendChild(
    el(
      'p',
      'wg-daily-meta',
      save.streak > 0
        ? `Serie aktiv: +${streakBonusFor(save.streak)} $ heute · morgen +${streakBonusFor(nextStreak)} $ · Bestwert ${save.bestStreak} Tage`
        : `Noch keine Serie. Alle 3 Aufgaben an einem Tag = +${streakBonusFor(1)} $ Startbonus, danach wächst er täglich.`,
    ),
  );
  wrap.appendChild(head);

  // Aufgaben
  const views = dailyTaskViews(save);
  const list = el('div', 'wg-daily-tasks');
  if (views.length === 0) {
    list.appendChild(el('p', 'wg-daily-empty', 'Aufgaben werden beim nächsten Spielschritt gezogen.'));
  }
  for (const view of views) {
    const card = el('section', `wg-daily-task${view.done ? ' is-done' : ''}`);
    card.dataset.task = view.id;
    const top = el('div', 'wg-daily-task__top');
    const check = el('span', 'wg-daily-check', view.done ? '✓' : '○');
    const name = el('strong', 'wg-daily-task__title', view.title);
    const progress = el('span', 'wg-daily-task__progress', view.progressText);
    top.append(check, name, progress);
    card.appendChild(top);
    card.appendChild(el('p', 'wg-daily-task__desc', view.description));
    const bar = el('div', 'wg-daily-bar');
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', String(view.target));
    bar.setAttribute('aria-valuenow', String(Math.round(view.progress)));
    bar.setAttribute('aria-label', `${view.title}: ${view.progressText}`);
    const fill = el('span', 'wg-daily-bar__fill');
    fill.style.width = `${Math.round(view.fraction * 100)}%`;
    bar.appendChild(fill);
    card.appendChild(bar);
    const rewardRow = el('div', 'wg-daily-task__reward');
    rewardRow.append(
      el('span', `wg-daily-reward wg-daily-reward--${view.rewardKind}`, `${rewardIcon(view.rewardKind)} ${view.rewardLabel}`),
      el('span', 'wg-daily-task__state', view.done ? 'Erledigt' : 'Offen'),
    );
    card.appendChild(rewardRow);
    list.appendChild(card);
  }
  wrap.appendChild(list);

  // Zusatzbelohnung für alle drei
  const doneCount = views.filter((v) => v.done).length;
  const bonus = el('section', `wg-daily-card wg-daily-bonus${doneCount >= views.length && views.length > 0 ? ' is-done' : ''}`);
  bonus.appendChild(el('p', 'wg-daily-section-title', 'Alle drei erledigt'));
  bonus.appendChild(
    el(
      'p',
      'wg-daily-meta',
      `+${DAILY_ALL_BONUS} $ Zusatzbelohnung + Serienbonus (${doneCount}/${views.length} heute erledigt)`,
    ),
  );
  wrap.appendChild(bonus);

  // Wochenziel
  const weekly = dailyWeeklyView(save, day);
  const week = el('section', `wg-daily-card wg-daily-weekly${weekly.claimed ? ' is-done' : ''}`);
  week.dataset.section = 'weekly';
  const weekTop = el('div', 'wg-daily-head__row');
  weekTop.append(
    el('p', 'wg-daily-section-title', 'Wochenziel'),
    el('span', 'wg-daily-pill', weekly.claimed ? 'Geschafft' : `${weekly.daysLeft} Tage übrig`),
  );
  week.appendChild(weekTop);
  week.appendChild(
    el(
      'p',
      'wg-daily-meta',
      `${weekly.completedDays} / ${weekly.goalDays} komplette Spieltage in 7 Spieltagen`,
    ),
  );
  const weekBar = el('div', 'wg-daily-bar wg-daily-bar--weekly');
  weekBar.setAttribute('role', 'progressbar');
  weekBar.setAttribute('aria-valuemin', '0');
  weekBar.setAttribute('aria-valuemax', String(weekly.goalDays));
  weekBar.setAttribute('aria-valuenow', String(Math.min(weekly.goalDays, weekly.completedDays)));
  weekBar.setAttribute('aria-label', `Wochenziel: ${weekly.completedDays} von ${weekly.goalDays} Spieltagen`);
  const weekFill = el('span', 'wg-daily-bar__fill');
  const weekPct = weekly.goalDays > 0 ? Math.min(1, weekly.completedDays / weekly.goalDays) : 0;
  weekFill.style.width = `${Math.round(weekPct * 100)}%`;
  weekBar.appendChild(weekFill);
  week.appendChild(weekBar);
  const weekReward = el('div', 'wg-daily-task__reward');
  weekReward.append(
    el('span', 'wg-daily-reward wg-daily-reward--cash', `💵 ${weekly.rewardCash} $`),
    el('span', 'wg-daily-task__state', weekly.claimed ? 'Ausgezahlt' : 'Offen'),
  );
  week.appendChild(weekReward);
  wrap.appendChild(week);

  // Aktive Vergünstigung
  const discount = activeDailyDiscount(save, day);
  if (discount) {
    const coupon = el('section', 'wg-daily-card wg-daily-coupon');
    coupon.dataset.section = 'discount';
    coupon.append(
      el('p', 'wg-daily-section-title', `🏷️ Rabattmarke ${discount.pct} %`),
      el(
        'p',
        'wg-daily-meta',
        `Gilt im Waffenladen und Imbiss bis einschließlich Spieltag ${discount.untilDay}.`,
      ),
    );
    wrap.appendChild(coupon);
  }

  return wrap;
}
