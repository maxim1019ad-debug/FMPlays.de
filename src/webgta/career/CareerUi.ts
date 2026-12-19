import './career.css';
import type { GameSave } from '../save/SaveManager';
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

  panel.append(statsSection, achSection);
  return panel;
}

/** Handy-App „Statistik“ (wiederverwendbare Inhalte, eigener Rahmen). */
export function renderCareerPhoneApp(save: GameSave): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'wg-phone-career';
  wrap.appendChild(renderCareerContent(save));
  return wrap;
}
