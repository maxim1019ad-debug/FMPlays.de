import './career.css';
import type { GameSave } from '../save/SaveManager';
import { getAchievementProgress } from '../gameplay/achievementsData';
import {
  CAREER_ACHIEVEMENT_TOTAL,
  CAREER_GROUPS,
  countUnlockedCareer,
  getCareerAchievementViews,
  getCareerStats,
  type CareerAchievementView,
} from './careerData';

/**
 * DOM-Darstellung der Statistik-Seite und der 30 Erfolge (Start-/Pausenmenü, Handy-App).
 * Wird komplett aus dem Spielstand gerendert; keine eigene Speicherung.
 */

function makeAchievementItem(view: CareerAchievementView): HTMLLIElement {
  const li = document.createElement('li');
  li.className = `wg-career-item${view.unlocked ? ' is-done' : ''}`;
  li.dataset.wgCareerAchievement = view.id;

  const mark = document.createElement('span');
  mark.className = 'wg-career-item__mark';
  mark.textContent = view.unlocked ? '✓' : '○';
  mark.setAttribute('aria-hidden', 'true');

  const body = document.createElement('div');
  body.className = 'wg-career-item__body';
  const title = document.createElement('strong');
  title.className = 'wg-career-item__title';
  title.textContent = view.title;
  const desc = document.createElement('span');
  desc.className = 'wg-career-item__desc';
  desc.textContent = view.description;
  const cond = document.createElement('span');
  cond.className = 'wg-career-item__cond';
  cond.textContent = `Bedingung: ${view.condition}`;
  const bar = document.createElement('div');
  bar.className = 'wg-career-item__bar';
  const fill = document.createElement('span');
  fill.style.width = `${Math.round(view.progressRatio * 100)}%`;
  bar.appendChild(fill);
  body.append(title, desc, cond, bar);

  const progress = document.createElement('span');
  progress.className = 'wg-career-item__progress';
  progress.textContent = view.unlocked ? 'Freigeschaltet' : view.progressText;

  li.append(mark, body, progress);
  return li;
}

export function renderCareerContent(save: GameSave): HTMLDivElement {
  const panel = document.createElement('div');
  panel.className = 'wg-career-panel';
  panel.dataset.wgCareerPanel = 'true';

  const views = getCareerAchievementViews(save);
  const stats = getCareerStats(save);
  const unlocked = countUnlockedCareer(save);
  const progress = getAchievementProgress(save);

  // --- Fortschritts-Übersicht (Erfolge gesamt, letzte drei, nächste Ziele)
  const overviewSection = document.createElement('section');
  overviewSection.className = 'wg-career-section wg-ach-overview';
  const overviewTitle = document.createElement('h3');
  overviewTitle.className = 'wg-career-title';
  const overviewLabel = document.createElement('span');
  overviewLabel.textContent = 'Erfolge gesamt';
  const overviewCount = document.createElement('span');
  overviewCount.className = 'wg-career-count';
  overviewCount.textContent = `${progress.unlocked}/${progress.total}`;
  overviewTitle.append(overviewLabel, overviewCount);

  const percentWrap = document.createElement('div');
  percentWrap.className = 'wg-ach-percent';
  const percentText = document.createElement('strong');
  percentText.textContent = `${progress.percent} %`;
  const percentBar = document.createElement('div');
  percentBar.className = 'wg-ach-percent__bar';
  const percentFill = document.createElement('span');
  percentFill.style.width = `${progress.percent}%`;
  percentBar.appendChild(percentFill);
  percentWrap.append(percentText, percentBar);

  const lastTitle = document.createElement('h4');
  lastTitle.className = 'wg-ach-subtitle';
  lastTitle.textContent = 'Zuletzt geschafft';
  const lastList = document.createElement('ul');
  lastList.className = 'wg-ach-list';
  if (progress.lastUnlocked.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'wg-ach-empty';
    empty.textContent = 'Noch keine Erfolge.';
    lastList.appendChild(empty);
  } else {
    for (const view of progress.lastUnlocked) {
      const li = document.createElement('li');
      li.className = 'wg-ach-list__item is-done';
      li.textContent = `✓ ${view.title} – ${view.description}`;
      lastList.appendChild(li);
    }
  }

  const nextTitle = document.createElement('h4');
  nextTitle.className = 'wg-ach-subtitle';
  nextTitle.textContent = 'Nächste Ziele';
  const nextList = document.createElement('ul');
  nextList.className = 'wg-ach-list';
  if (progress.nextGoals.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'wg-ach-empty';
    empty.textContent = 'Alle Erfolge geschafft!';
    nextList.appendChild(empty);
  } else {
    for (const view of progress.nextGoals) {
      const li = document.createElement('li');
      li.className = 'wg-ach-list__item';
      li.textContent = `○ ${view.title} – ${view.description}`;
      nextList.appendChild(li);
    }
  }
  overviewSection.append(overviewTitle, percentWrap, lastTitle, lastList, nextTitle, nextList);

  // --- Statistik
  const statsSection = document.createElement('section');
  statsSection.className = 'wg-career-section';
  const statsTitle = document.createElement('h3');
  statsTitle.className = 'wg-career-title';
  statsTitle.textContent = 'Statistik';
  const dl = document.createElement('dl');
  dl.className = 'wg-career-stats';
  for (const row of stats.rows) {
    const dt = document.createElement('dt');
    dt.textContent = row.label;
    const dd = document.createElement('dd');
    dd.textContent = row.value;
    dl.append(dt, dd);
  }
  statsSection.append(statsTitle, dl);

  // --- Erfolge (30, nach Gruppen)
  const achSection = document.createElement('section');
  achSection.className = 'wg-career-section wg-career-section--achievements';
  const achTitle = document.createElement('h3');
  achTitle.className = 'wg-career-title';
  const achLabel = document.createElement('span');
  achLabel.textContent = 'Erfolge';
  const achCount = document.createElement('span');
  achCount.className = 'wg-career-count';
  achCount.textContent = `${unlocked}/${CAREER_ACHIEVEMENT_TOTAL}`;
  achTitle.append(achLabel, achCount);

  const groupsWrap = document.createElement('div');
  groupsWrap.className = 'wg-career-groups';
  for (const group of CAREER_GROUPS) {
    const groupViews = views.filter((view) => view.group === group.id);
    if (groupViews.length === 0) continue;
    const doneInGroup = groupViews.filter((view) => view.unlocked).length;
    const section = document.createElement('div');
    section.className = 'wg-career-group';
    section.dataset.wgCareerGroup = group.id;
    const heading = document.createElement('h4');
    heading.className = 'wg-career-group__title';
    const label = document.createElement('span');
    label.textContent = group.label;
    const count = document.createElement('span');
    count.className = 'wg-career-group__count';
    count.textContent = `${doneInGroup}/${groupViews.length}`;
    heading.append(label, count);
    const list = document.createElement('ul');
    list.className = 'wg-career-list';
    for (const view of groupViews) list.appendChild(makeAchievementItem(view));
    section.append(heading, list);
    groupsWrap.appendChild(section);
  }
  achSection.append(achTitle, groupsWrap);

  panel.append(overviewSection, statsSection, achSection);
  return panel;
}

/** Handy-App „Statistik“ (wiederverwendbare Inhalte, eigener Rahmen). */
export function renderCareerPhoneApp(save: GameSave): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'wg-phone-career';
  wrap.appendChild(renderCareerContent(save));
  return wrap;
}
