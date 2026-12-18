import type { WeaponId } from '../core/events';
import type { InputManager } from '../core/InputManager';
import type { CombatSystem } from '../player/CombatSystem';
import { WEAPONS } from '../player/playerConfig';
import './weaponWheel.css';

/**
 * Waffenrad (Radialmenü) für PC und Touch:
 * - PC: Tab halten → Rad öffnet, Maus/Zeiger wählt den Sektor, Loslassen rüstet aus.
 * - Touch: RAD-Knopf antippen → Rad bleibt offen, Sektor antippen wählt aus.
 * - Tasten 1–9 wählen im offenen Rad direkt.
 * Rein DOM-basiert, keine Allokation pro Frame.
 */
export class WeaponWheel {
  readonly root: HTMLDivElement;
  private readonly itemsEl: HTMLDivElement;
  private readonly centerEl: HTMLDivElement;
  private readonly buttons: HTMLButtonElement[] = [];
  private readonly weaponIds: WeaponId[] = [];
  private readonly input: InputManager;
  private readonly combat: CombatSystem;
  private open = false;
  private pinned = false;
  private highlight = 0;
  private pointerX = 0;
  private pointerY = 0;
  private hasPointer = false;
  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.open) return;
    this.pointerX = event.clientX;
    this.pointerY = event.clientY;
    this.hasPointer = true;
    this.updateHighlightFromPointer();
  };
  private readonly onPointerUp = (event: PointerEvent): void => {
    if (!this.open || this.pinned) return;
    if (event.pointerType === 'touch') return;
    this.selectHighlighted();
  };

  constructor(options: { parent: HTMLElement; input: InputManager; combat: CombatSystem }) {
    this.input = options.input;
    this.combat = options.combat;
    this.root = document.createElement('div');
    this.root.className = 'wg-wheel';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Waffenrad');
    this.itemsEl = document.createElement('div');
    this.itemsEl.className = 'wg-wheel__items';
    this.centerEl = document.createElement('div');
    this.centerEl.className = 'wg-wheel__center';
    this.root.append(this.centerEl, this.itemsEl);
    options.parent.appendChild(this.root);
    this.rebuild();
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pointerup', this.onPointerUp, { passive: true });
  }

  get isOpen(): boolean {
    return this.open;
  }

  get highlightedWeapon(): WeaponId | null {
    return this.weaponIds[this.highlight] ?? null;
  }

  /** Baut die Sektoren aus den aktuell besessenen Waffen neu auf. */
  rebuild(): void {
    const owned = this.combat.ownedWeapons();
    this.weaponIds.length = 0;
    for (const id of owned) this.weaponIds.push(id);
    this.itemsEl.replaceChildren();
    this.buttons.length = 0;
    const count = Math.max(1, owned.length);
    owned.forEach((id, index) => {
      const def = WEAPONS[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-wheel__item';
      btn.dataset.weapon = id;
      btn.setAttribute('aria-label', def.name);
      const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
      const radius = 38;
      btn.style.left = `${50 + Math.cos(angle) * radius}%`;
      btn.style.top = `${50 + Math.sin(angle) * radius}%`;
      const name = document.createElement('span');
      name.textContent = def.shortName;
      btn.appendChild(name);
      btn.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.highlight = index;
        this.selectHighlighted();
      });
      this.itemsEl.appendChild(btn);
      this.buttons.push(btn);
    });
    this.refreshHighlight();
  }

  openWheel(pinned = false): void {
    if (!this.open) {
      this.rebuild();
      const currentIndex = this.weaponIds.indexOf(this.combat.weaponId);
      this.highlight = currentIndex >= 0 ? currentIndex : 0;
    }
    this.open = true;
    this.pinned = pinned || this.pinned;
    this.root.hidden = false;
    this.hasPointer = false;
    this.refreshHighlight();
  }

  closeWheel(): void {
    this.open = false;
    this.pinned = false;
    this.root.hidden = true;
  }

  /** Jeden Frame aufrufen: verarbeitet Tab halten/loslassen, Ziffern und Toggle vom Touch-Knopf. */
  update(): void {
    if (!this.open) {
      if (!this.input.wasPressed('weaponWheel')) return;
      // Gehalten (PC Tab / Touch-Knopf halten) → beim Loslassen auswählen.
      // Kurzer Tap (Touch) → Rad bleibt offen, bis ein Sektor angetippt wird.
      const held = this.input.isDown('weaponWheel');
      this.openWheel(!held);
      return;
    }
    if (this.input.wasPressed('weaponWheel') && this.pinned) {
      this.closeWheel();
      return;
    }
    if (!this.pinned && !this.input.isDown('weaponWheel')) {
      this.selectHighlighted();
      return;
    }
    if (this.input.wasPressed('weapon1')) this.pickBySlot(1);
    else if (this.input.wasPressed('weapon2')) this.pickBySlot(2);
    else if (this.input.wasPressed('weapon3')) this.pickBySlot(3);
    else if (this.input.wasPressed('weapon4')) this.pickBySlot(4);
    if (this.hasPointer && !this.pinned) this.updateHighlightFromPointer();
  }

  private pickBySlot(slot: number): void {
    const id = this.weaponIds[slot - 1];
    if (!id) return;
    this.highlight = slot - 1;
    this.selectHighlighted();
  }

  private updateHighlightFromPointer(): void {
    if (this.buttons.length === 0) return;
    const rect = this.root.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = this.pointerX - cx;
    const dy = this.pointerY - cy;
    if (Math.hypot(dx, dy) < 28) return;
    let best = this.highlight;
    let bestDist = Infinity;
    for (let i = 0; i < this.buttons.length; i += 1) {
      const btn = this.buttons[i]!;
      const b = btn.getBoundingClientRect();
      const bx = b.left + b.width / 2 - this.pointerX;
      const by = b.top + b.height / 2 - this.pointerY;
      const d = bx * bx + by * by;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    if (best !== this.highlight) {
      this.highlight = best;
      this.refreshHighlight();
    }
  }

  private refreshHighlight(): void {
    for (let i = 0; i < this.buttons.length; i += 1) {
      const active = i === this.highlight;
      const current = this.weaponIds[i] === this.combat.weaponId;
      this.buttons[i]!.classList.toggle('is-highlight', active);
      this.buttons[i]!.classList.toggle('is-current', current);
    }
    const id = this.weaponIds[this.highlight];
    if (id) {
      const def = WEAPONS[id];
      this.centerEl.textContent = `${def.name} · ${def.ammoType === 'none' ? 'Nahkampf' : def.ammoType === 'throwable' ? 'Wurf' : def.ammoType}`;
    } else {
      this.centerEl.textContent = '';
    }
  }

  private selectHighlighted(): void {
    const id = this.weaponIds[this.highlight];
    if (id) this.combat.equip(id);
    this.closeWheel();
  }

  dispose(): void {
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.root.remove();
  }
}
