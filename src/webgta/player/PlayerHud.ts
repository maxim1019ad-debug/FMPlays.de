import './player.css';
import type { CombatHudState } from './CombatSystem';
import type { PlayerStats } from './PlayerController';
import { WEAPONS, QUICK_SLOTS, isGun, isThrowable } from './playerConfig';

/**
 * Leichtes Spieler-HUD: Gesundheit, Panzerung, Ausdauer, Geld, Waffenanzeige,
 * Fadenkreuz und Treffer-Marker. Wird später vom grossen HUD abgelöst/ergänzt.
 * DOM-Updates laufen nur bei Wertänderung (keine Allokation im Frame).
 */
export class PlayerHud {
  readonly root: HTMLDivElement;
  private readonly hpBar: HTMLSpanElement;
  private readonly armorBar: HTMLSpanElement;
  private readonly staminaBar: HTMLSpanElement;
  private readonly cashValue: HTMLSpanElement;
  private readonly weaponName: HTMLSpanElement;
  private readonly ammoValue: HTMLSpanElement;
  private readonly reloadHint: HTMLSpanElement;
  private readonly slots: HTMLSpanElement[] = [];
  private readonly crosshair: HTMLDivElement;
  private readonly hitMarker: HTMLDivElement;
  private readonly pickupToast: HTMLDivElement;

  private lastHp = -1;
  private lastArmor = -1;
  private lastStamina = -1;
  private lastCash = -1;
  private lastWeapon = '';
  private lastAmmo = '';
  private lastReloading = false;
  private lastSlot = -1;
  private lastSpread = -1;
  private hitTimer = 0;
  private toastTimer = 0;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'wg-ph';
    this.root.setAttribute('aria-hidden', 'true');
    this.root.innerHTML = `
      <div class="wg-ph-crosshair">
        <span class="wg-ph-ch-line wg-ph-ch-top"></span>
        <span class="wg-ph-ch-line wg-ph-ch-bottom"></span>
        <span class="wg-ph-ch-line wg-ph-ch-left"></span>
        <span class="wg-ph-ch-line wg-ph-ch-right"></span>
        <span class="wg-ph-ch-dot"></span>
        <span class="wg-ph-sights"><span class="wg-ph-sight-kimme"></span><span class="wg-ph-sight-korn"></span></span>
        <span class="wg-ph-hitmarker"></span>
      </div>
      <div class="wg-ph-stats">
        <div class="wg-ph-stat-row"><span class="wg-ph-stat-label">LEBEN</span><span class="wg-ph-bar"><span class="wg-ph-bar-fill wg-ph-bar-hp"></span></span><span class="wg-ph-stat-num wg-ph-hp-num">100</span></div>
        <div class="wg-ph-stat-row"><span class="wg-ph-stat-label">PANZER</span><span class="wg-ph-bar"><span class="wg-ph-bar-fill wg-ph-bar-armor"></span></span><span class="wg-ph-stat-num wg-ph-armor-num">0</span></div>
        <div class="wg-ph-stat-row"><span class="wg-ph-stat-label">KONDITION</span><span class="wg-ph-bar"><span class="wg-ph-bar-fill wg-ph-bar-stamina"></span></span><span class="wg-ph-stat-num wg-ph-stamina-num">100</span></div>
        <div class="wg-ph-cash">$ <span class="wg-ph-cash-num">500</span></div>
      </div>
      <div class="wg-ph-weapon">
        <div class="wg-ph-slots"></div>
        <div class="wg-ph-weapon-name"></div>
        <div class="wg-ph-ammo"><span class="wg-ph-ammo-num">12 / 60</span><span class="wg-ph-reload-hint">NACHLADEN [R]</span></div>
      </div>
      <div class="wg-ph-toast"></div>
    `;
    parent.appendChild(this.root);

    const q = <T extends HTMLElement>(selector: string): T => {
      const el = this.root.querySelector<T>(selector);
      if (!el) throw new Error(`HUD-Element ${selector} fehlt`);
      return el;
    };
    this.hpBar = q('.wg-ph-bar-hp');
    this.armorBar = q('.wg-ph-bar-armor');
    this.staminaBar = q('.wg-ph-bar-stamina');
    this.cashValue = q('.wg-ph-cash-num');
    this.weaponName = q('.wg-ph-weapon-name');
    this.ammoValue = q('.wg-ph-ammo-num');
    this.reloadHint = q('.wg-ph-reload-hint');
    this.crosshair = q('.wg-ph-crosshair');
    this.hitMarker = q('.wg-ph-hitmarker');
    this.pickupToast = q('.wg-ph-toast');

    const slotsEl = q('.wg-ph-slots');
    for (const id of QUICK_SLOTS) {
      const slot = document.createElement('span');
      const def = WEAPONS[id];
      slot.className = 'wg-ph-slot';
      slot.textContent = `${def.slot} ${def.shortName}`;
      slotsEl.appendChild(slot);
      this.slots.push(slot);
    }
  }

  showHitMarker(killed: boolean): void {
    this.hitMarker.classList.remove('is-active', 'is-kill');
    this.hitMarker.classList.add('is-active');
    if (killed) this.hitMarker.classList.add('is-kill');
    this.hitTimer = killed ? 0.32 : 0.18;
  }

  showToast(text: string): void {
    this.pickupToast.textContent = text;
    this.pickupToast.classList.add('is-active');
    this.toastTimer = 1.8;
  }

  update(dt: number, stats: PlayerStats, weapon: CombatHudState, dead: boolean): void {
    const step = Math.min(Math.max(dt, 0), 0.05);

    const hp = Math.round(Math.max(0, stats.health));
    if (hp !== this.lastHp) {
      this.lastHp = hp;
      (this.root.querySelector('.wg-ph-hp-num') as HTMLElement).textContent = String(hp);
      this.hpBar.style.transform = `scaleX(${(stats.health / 100).toFixed(3)})`;
    }
    const armor = Math.round(Math.max(0, stats.armor));
    if (armor !== this.lastArmor) {
      this.lastArmor = armor;
      (this.root.querySelector('.wg-ph-armor-num') as HTMLElement).textContent = String(armor);
      this.armorBar.style.transform = `scaleX(${(stats.armor / 100).toFixed(3)})`;
    }
    const stamina = Math.round(stats.stamina);
    if (stamina !== this.lastStamina) {
      this.lastStamina = stamina;
      (this.root.querySelector('.wg-ph-stamina-num') as HTMLElement).textContent = String(stamina);
      this.staminaBar.style.transform = `scaleX(${(stats.stamina / 100).toFixed(3)})`;
    }
    if (stats.cash !== this.lastCash) {
      this.lastCash = stats.cash;
      this.cashValue.textContent = String(stats.cash);
    }

    const def = WEAPONS[weapon.weaponId];
    if (weapon.weaponId !== this.lastWeapon) {
      this.lastWeapon = weapon.weaponId;
      this.weaponName.textContent = def.name;
    }
    const ammoText = isGun(weapon.weaponId)
      ? `${weapon.magazine} / ${weapon.reserve}`
      : isThrowable(weapon.weaponId)
        ? `${weapon.reserve} Stk · ${weapon.ammoType === 'throwable' ? 'Wurf' : weapon.ammoType}`
        : '∞';
    if (ammoText !== this.lastAmmo) {
      this.lastAmmo = ammoText;
      this.ammoValue.textContent = ammoText;
    }
    if (weapon.reloading !== this.lastReloading) {
      this.lastReloading = weapon.reloading;
      this.reloadHint.classList.toggle('is-visible', weapon.reloading);
    } else if (weapon.reloading) {
      this.reloadHint.textContent = `NACHLADEN ${Math.round(weapon.reloadProgress * 100)}%`;
    } else {
      // Hinweis anzeigen, wenn das Magazin leer ist und Reserve da ist.
      const emptyHint = isGun(weapon.weaponId) && weapon.magazine === 0 && weapon.reserve > 0;
      if (!isGun(weapon.weaponId) && !weapon.reloading) {
        this.reloadHint.classList.toggle('is-visible', isThrowable(weapon.weaponId) && weapon.reserve === 0);
        if (isThrowable(weapon.weaponId) && weapon.reserve === 0) this.reloadHint.textContent = 'KEINE WURFWAFEN';
      }
      this.reloadHint.classList.toggle('is-visible', emptyHint);
      if (emptyHint) this.reloadHint.textContent = 'NACHLADEN [R]';
    }

    const slot = def.slot - 1;
    if (slot !== this.lastSlot) {
      this.lastSlot = slot;
      for (let i = 0; i < this.slots.length; i += 1) {
        this.slots[i]!.classList.toggle('is-active', i === slot);
      }
    }

    // Fadenkreuz öffnet sich mit der Streuung.
    const spread = Math.round(weapon.spreadBloom * 10) / 10;
    if (spread !== this.lastSpread) {
      this.lastSpread = spread;
      this.crosshair.style.setProperty('--wg-ch-gap', `${(6 + spread * 4).toFixed(1)}px`);
    }
    this.crosshair.classList.toggle('is-aiming', weapon.aiming);
    this.crosshair.classList.toggle('is-scoped', weapon.scoped === true);
    this.crosshair.classList.toggle('is-hidden', dead);

    if (this.hitTimer > 0) {
      this.hitTimer -= step;
      if (this.hitTimer <= 0) this.hitMarker.classList.remove('is-active', 'is-kill');
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= step;
      if (this.toastTimer <= 0) this.pickupToast.classList.remove('is-active');
    }
  }

  dispose(): void {
    this.root.remove();
  }
}
