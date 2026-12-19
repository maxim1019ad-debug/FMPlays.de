import './collections.css';
import type { GameSave } from '../save/SaveManager';
import {
  COLLECTION_AREA_BY_ID,
  COLLECTION_TOTAL,
  getCollectionProgress,
  type PhotoMotifProgress,
} from './collectionData';

/**
 * Handy-App „Album“ (v6.1): Sammlungs-Fortschritt nach Gruppen mit Belohnungen und
 * das Foto-Album mit den 12 Motiven (Bild, Name, Ort; offene Motive mit Suchhinweis).
 * Wird komplett aus dem Spielstand gerendert.
 */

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

function formatPhotoDate(at: number | null): string {
  if (!at || !Number.isFinite(at)) return '';
  try {
    return new Date(at).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
  } catch {
    return '';
  }
}

function makeAlbumCard(photo: PhotoMotifProgress, index: number): HTMLElement {
  const card = el('figure', `wg-album-card${photo.found ? ' is-found' : ''}`);
  card.dataset.wgAlbumMotif = photo.id;
  if (photo.found) {
    if (photo.photo?.data) {
      const img = el('img', 'wg-album-card__img');
      img.src = photo.photo.data;
      img.alt = photo.name;
      img.loading = 'lazy';
      card.appendChild(img);
    } else {
      card.appendChild(el('div', 'wg-album-card__placeholder', '📷'));
    }
    const caption = el('figcaption', 'wg-album-card__cap');
    caption.append(
      el('strong', 'wg-album-card__title', photo.name),
      el('span', 'wg-album-card__sub', `${COLLECTION_AREA_BY_ID[photo.area].label}${photo.at ? ` · ${formatPhotoDate(photo.at)}` : ''}`),
    );
    card.appendChild(caption);
  } else {
    card.appendChild(el('div', 'wg-album-card__placeholder', String(index + 1)));
    const caption = el('figcaption', 'wg-album-card__cap');
    caption.append(
      el('strong', 'wg-album-card__title', 'Noch offen'),
      el('span', 'wg-album-card__sub', photo.hint),
    );
    card.appendChild(caption);
  }
  return card;
}

export function renderCollectionPhone(save: GameSave): HTMLElement {
  const wrap = el('div', 'wg-phone-collections');
  wrap.dataset.wgCollectionsApp = 'true';
  const progress = getCollectionProgress(save.collections);

  // --- Übersicht Sammlung
  const overview = el('section', 'wg-collections-section');
  const head = el('div', 'wg-collections-head');
  head.append(
    el('strong', 'wg-collections-head__title', 'Sammlung'),
    el('span', 'wg-collections-head__count', `${progress.found}/${COLLECTION_TOTAL}`),
  );
  overview.appendChild(head);
  const bar = el('div', 'wg-collections-bar');
  const fill = el('span');
  fill.style.width = `${Math.round((progress.found / progress.total) * 100)}%`;
  bar.appendChild(fill);
  overview.appendChild(bar);

  const groupList = el('ul', 'wg-collections-groups');
  for (const group of progress.groups) {
    const li = el('li', `wg-collections-group${group.done ? ' is-done' : ''}`);
    li.dataset.wgCollectionGroup = group.id;
    const mark = el('span', 'wg-collections-group__dot');
    mark.style.background = group.color;
    const body = el('div', 'wg-collections-group__body');
    const titleRow = el('div', 'wg-collections-group__row');
    titleRow.append(
      el('strong', 'wg-collections-group__name', group.name),
      el('span', 'wg-collections-group__count', `${group.found}/${group.total}`),
    );
    body.append(
      titleRow,
      el('span', 'wg-collections-group__reward', `${group.rewardClaimed ? '✓ Belohnt' : 'Belohnung'}: ${group.rewardLabel}`),
    );
    const gbar = el('div', 'wg-collections-group__bar');
    const gfill = el('span');
    gfill.style.width = `${Math.round((group.found / group.total) * 100)}%`;
    gfill.style.background = group.color;
    gbar.appendChild(gfill);
    body.appendChild(gbar);
    li.append(mark, body);
    groupList.appendChild(li);
  }
  overview.appendChild(groupList);
  overview.appendChild(
    el(
      'p',
      'wg-collections-note',
      `Volle Sammlung (${COLLECTION_TOTAL}/${COLLECTION_TOTAL}): ${progress.fullRewardClaimed ? '✓ ' : ''}${progress.fullRewardLabel}`,
    ),
  );
  wrap.appendChild(overview);

  // --- Foto-Album
  const album = el('section', 'wg-collections-section');
  const albumHead = el('div', 'wg-collections-head');
  albumHead.append(
    el('strong', 'wg-collections-head__title', 'Foto-Album'),
    el('span', 'wg-collections-head__count', `${progress.photosFound}/${progress.photosTotal}`),
  );
  album.appendChild(albumHead);
  album.appendChild(
    el('p', 'wg-collections-note', 'Mit der Handy-Kamera ein Motiv in der Nähe fotografieren. Jedes Motiv gibt 120 $, alle 12 eine Extra-Belohnung.'),
  );
  const grid = el('div', 'wg-album-grid');
  progress.photos.forEach((photo, index) => grid.appendChild(makeAlbumCard(photo, index)));
  album.appendChild(grid);
  album.appendChild(
    el(
      'p',
      'wg-collections-note',
      `Alle 12 Motive: ${progress.albumRewardClaimed ? '✓ ' : ''}${progress.albumRewardLabel}`,
    ),
  );
  wrap.appendChild(album);

  wrap.appendChild(
    el('p', 'wg-collections-note', 'Karte → „Sammelansicht“ zeigt grobe Gebiete mit offenen Fundstücken (nicht die genaue Stelle).'),
  );
  return wrap;
}
