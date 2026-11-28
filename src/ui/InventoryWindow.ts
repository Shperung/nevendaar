import { canEquip, isTwoHanded, type Equipped } from '../gameplay/Equipment';
import type { InventoryDef } from '../gameplay/Inventory';
import type { Item, ItemData } from '../gameplay/Items';
import type { HeroStatBlock } from '../gameplay/StatCalc';
import {
  armorHint,
  cardPosition,
  heroStatRows,
  inventoryScale,
  type HeroStats,
} from './InventoryLayout';
import { describeItem, RARITY_GLOW, RARITY_INK, type ItemCard } from './ItemText';
import './inventory.css';

/** Rows before this index go to the stats plaque, the rest (level, experience, gold, depth) to the bottom one. */
const STATS_ROWS = 8;
/** Index of the armor row in heroStatRows (it gets the reduction tooltip). */
const ARMOR_ROW = 2;
/** Pointer travel in screen pixels before a press becomes a drag. */
const DRAG_THRESHOLD = 4;
const REJECT_MS = 200;
const FLY_BACK_MS = 120;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent: HTMLElement,
  text = '',
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  parent.appendChild(e);
  return e;
}

/**
 * Item icon over its type-letter placeholder: tries `card.icons` in order (unique, then base);
 * the placeholder stays visible until one loads.
 */
function itemIcon(card: ItemCard, className: string, parent: HTMLElement): void {
  const box = el('div', `inv-icon-box ${className}`, parent);
  el('span', 'inv-ph', box, card.letter);
  if (card.icons.length === 0) return;
  const img = el('img', 'inv-icon', box);
  img.alt = '';
  img.draggable = false;
  let next = 0;
  const tryNext = () => {
    if (next >= card.icons.length) return img.remove();
    img.src = `/assets/ui/items/${card.icons[next++]}.png`;
  };
  img.onload = () => box.classList.add('has-icon');
  img.onerror = tryNext;
  tryNext();
}

function cssColor(n: number): string {
  return `#${n.toString(16).padStart(6, '0')}`;
}

/** Where an artifact sits in the window: 'pack' or a slot id. */
interface Picked {
  item: Item;
  from: string;
}

interface Drag extends Picked {
  pointerId: number;
  startX: number;
  startY: number;
  ghost: HTMLElement | null;
}

/**
 * Modal inventory window on a native <dialog>: hero stats, equipment slots over the hero painting
 * and the backpack grid, with a parchment card on hover. Artifacts move by drag-and-drop or right
 * click; the window only reports the move through `onMove` and redraws on the next setItems.
 * The game keeps running underneath; the dialog only blocks input.
 */
export class InventoryWindow {
  /** Called on open and on every close (× button, `I`, native `Esc`). */
  onChange: (open: boolean) => void = () => undefined;
  /** Artifact `uid` asked to go to a slot id, 'pack' or 'auto' (right click). */
  onMove: (uid: number, to: string) => void = () => undefined;

  private readonly dialog = document.createElement('dialog');
  private readonly name: HTMLElement;
  private readonly stats: HTMLElement;
  private readonly extra: HTMLElement;
  private readonly closeButton: HTMLButtonElement;
  private readonly rows: { dt: HTMLElement; dd: HTMLElement }[] = [];
  private shown: string[] = [];
  private armorTitle = '';
  private readonly slots = new Map<string, HTMLElement>();
  private readonly pack: HTMLElement;
  private readonly card: HTMLElement;
  private readonly def: InventoryDef;
  private items: readonly Item[] = [];
  private equipped: Equipped = {};
  private data: ItemData | null = null;
  private drag: Drag | null = null;

  constructor(def: InventoryDef) {
    this.def = def;
    const d = this.dialog;
    d.className = 'inv';
    d.setAttribute('aria-label', 'Інвентар');

    const hero = el('aside', 'inv-hero', d);
    this.name = el('h2', 'inv-plaque inv-name', hero);
    this.stats = el('dl', 'inv-plaque inv-stats', hero);
    this.extra = el('dl', 'inv-plaque inv-extra', hero);

    const doll = el('section', 'inv-doll', d);
    for (const s of def.slots) {
      const slot = el('div', `inv-slot inv-slot--${s.id}`, doll);
      slot.dataset.title = s.title;
      slot.dataset.slot = s.id;
      this.slots.set(s.id, slot);
    }

    this.pack = el('section', 'inv-pack', d);
    this.pack.style.setProperty('--cols', String(def.backpack.cols));
    this.card = el('div', 'inv-card', d);
    this.setItems([], {}, null);
    d.addEventListener('pointerover', (e) => this.hover(e));
    d.addEventListener('pointerdown', (e) => this.press(e));
    d.addEventListener('pointermove', (e) => this.move(e));
    d.addEventListener('pointerup', (e) => this.release(e));
    d.addEventListener('pointercancel', () => this.endDrag());
    d.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const p = this.pick(e.target);
      if (p && !this.drag) this.onMove(p.item.uid, 'auto');
    });

    this.closeButton = el('button', 'inv-close', d, '×');
    this.closeButton.type = 'button';
    this.closeButton.setAttribute('aria-label', 'Закрити');
    this.closeButton.addEventListener('click', () => this.close());

    d.addEventListener('close', () => {
      this.endDrag();
      this.card.classList.remove('is-shown');
      this.onChange(false);
    });
    document.body.appendChild(d);
    this.resize();
  }

  get isOpen(): boolean {
    return this.dialog.open;
  }

  open(stats: HeroStats, bare: HeroStatBlock): void {
    this.update(stats, bare);
    this.dialog.showModal();
    this.closeButton.focus();
    this.onChange(true);
  }

  close(): void {
    this.dialog.close();
  }

  /** Rewrites only the texts that changed (called every frame while open). */
  update(s: HeroStats, bare: HeroStatBlock): void {
    if (this.name.textContent !== s.name) this.name.textContent = s.name;
    heroStatRows(s, bare).forEach((r, i) => {
      if (!this.rows[i]) {
        const list = i < STATS_ROWS ? this.stats : this.extra;
        this.rows[i] = { dt: el('dt', '', list, r.label), dd: el('dd', '', list) };
      }
      const { dt, dd } = this.rows[i];
      const key = `${r.value}|${r.changed}|${r.hidden}`;
      if (this.shown[i] === key) return;
      this.shown[i] = key;
      dd.textContent = r.value;
      dd.classList.toggle('is-changed', r.changed);
      dt.hidden = dd.hidden = r.hidden;
    });
    const title = armorHint(s.armor);
    if (title !== this.armorTitle && this.rows[ARMOR_ROW]) {
      this.armorTitle = title;
      this.rows[ARMOR_ROW].dt.title = this.rows[ARMOR_ROW].dd.title = title;
    }
  }

  /**
   * Rebuilds the backpack cells (artifacts in list order, at least cols × rows cells and then whole
   * rows) and the worn slots; called only when either changes. A drag in progress survives it.
   */
  setItems(items: readonly Item[], equipped: Equipped, data: ItemData | null): void {
    this.items = items;
    this.equipped = equipped;
    this.data = data;
    const { cols, rows } = this.def.backpack;
    const count = Math.max(cols * rows, Math.ceil(items.length / cols) * cols);
    this.pack.replaceChildren();
    for (let i = 0; i < count; i++) {
      const cell = el('div', 'inv-cell', this.pack);
      const item = items[i];
      if (!item || !data) continue;
      cell.dataset.index = String(i);
      cell.dataset.rarity = item.rarity;
      cell.style.setProperty('--rarity', cssColor(RARITY_GLOW[item.rarity]));
      itemIcon(describeItem(data, item), 'inv-cell-icon', cell);
    }

    const th = this.def.twoHanded;
    const main = th && equipped[th.slot];
    const blocking = main && data && isTwoHanded(this.def, data, main) ? main : null;
    for (const [id, slot] of this.slots) {
      slot.replaceChildren();
      slot.classList.remove('has-item', 'is-shadow');
      const item = equipped[id];
      if (item && data) {
        slot.classList.add('has-item');
        slot.style.setProperty('--rarity', cssColor(RARITY_GLOW[item.rarity]));
        itemIcon(describeItem(data, item), 'inv-slot-icon', slot);
      } else if (blocking && data && id === th?.blocks) {
        slot.classList.add('is-shadow');
        itemIcon(describeItem(data, blocking), 'inv-slot-icon inv-slot-shadow', slot);
      }
    }
    if (this.drag?.ghost) this.markDrag(this.drag);
  }

  /** Artifact under an event target: a filled backpack cell or a worn slot. */
  private pick(target: EventTarget | null): Picked | null {
    if (!(target instanceof Element)) return null;
    const cell = target.closest<HTMLElement>('.inv-cell[data-index]');
    if (cell) {
      const item = this.items[Number(cell.dataset.index)];
      return item ? { item, from: 'pack' } : null;
    }
    const slot = target.closest<HTMLElement>('.inv-slot.has-item');
    const id = slot?.dataset.slot;
    return id && this.equipped[id] ? { item: this.equipped[id], from: id } : null;
  }

  private sourceElement(p: Picked): HTMLElement | null {
    if (p.from !== 'pack') return this.slots.get(p.from) ?? null;
    const i = this.items.indexOf(p.item);
    return this.pack.querySelector<HTMLElement>(`.inv-cell[data-index="${i}"]`);
  }

  /** Fills the card for the artifact under the pointer (event delegation on the dialog). */
  private hover(e: PointerEvent): void {
    const p = this.drag?.ghost ? null : this.pick(e.target);
    if (!p || !this.data) {
      this.card.classList.remove('is-shown');
      return;
    }
    const c = describeItem(this.data, p.item);
    const card = this.card;
    card.replaceChildren();
    card.style.setProperty('--rarity-ink', RARITY_INK[c.rarity]);
    itemIcon(c, 'inv-card-icon', card);
    el('h3', 'inv-card-name', card, c.name);
    if (c.baseName) el('p', 'inv-card-base', card, c.baseName);
    el('p', 'inv-card-sub', card, c.subtitle);
    if (p.from !== 'pack') el('p', 'inv-card-worn', card, 'Одягнуто');
    el('p', 'inv-card-type', card, c.typeLine);
    if (c.baseLine) el('p', 'inv-card-type', card, c.baseLine);
    if (c.affixLines.length > 0) {
      el('div', 'inv-card-divider', card);
      const list = el('ul', 'inv-card-affixes', card);
      for (const line of c.affixLines) el('li', '', list, line);
    }
    if (c.flavor) el('p', 'inv-card-flavor', card, c.flavor);
    card.classList.add('is-shown');
    this.placeCard(e);
  }

  /** Screen point → dialog pixels: the dialog is scaled, so (client − rect) / scale. */
  private toDialog(x: number, y: number): { x: number; y: number } {
    const rect = this.dialog.getBoundingClientRect();
    const scale = rect.width / this.dialog.offsetWidth;
    return { x: (x - rect.left) / scale, y: (y - rect.top) / scale };
  }

  /** The card is positioned by cardPosition in screen pixels, then mapped back to dialog pixels. */
  private placeCard(e: PointerEvent): void {
    if (!this.card.classList.contains('is-shown')) return;
    const rect = this.dialog.getBoundingClientRect();
    const scale = rect.width / this.dialog.offsetWidth;
    const p = cardPosition(
      { x: e.clientX, y: e.clientY },
      { w: this.card.offsetWidth * scale, h: this.card.offsetHeight * scale },
      { w: innerWidth, h: innerHeight },
    );
    this.card.style.left = `${(p.x - rect.left) / scale}px`;
    this.card.style.top = `${(p.y - rect.top) / scale}px`;
  }

  private press(e: PointerEvent): void {
    if (e.button !== 0 || this.drag) return;
    const p = this.pick(e.target);
    if (!p) return;
    e.preventDefault();
    this.drag = { ...p, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, ghost: null };
  }

  private move(e: PointerEvent): void {
    const drag = this.drag;
    if (!drag || e.pointerId !== drag.pointerId) {
      this.placeCard(e);
      return;
    }
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < DRAG_THRESHOLD) return;
      this.startDrag(drag);
    }
    const p = this.toDialog(e.clientX, e.clientY);
    const ghost = drag.ghost as HTMLElement;
    ghost.style.left = `${p.x - ghost.offsetWidth / 2}px`;
    ghost.style.top = `${p.y - ghost.offsetHeight / 2}px`;
    const over = this.dropTarget(e);
    for (const slot of this.slots.values()) slot.classList.toggle('is-over', slot === over);
  }

  private startDrag(drag: Drag): void {
    if (!this.data) return;
    this.dialog.setPointerCapture(drag.pointerId);
    this.card.classList.remove('is-shown');
    drag.ghost = el('div', 'inv-drag', this.dialog);
    drag.ghost.style.setProperty('--rarity', cssColor(RARITY_GLOW[drag.item.rarity]));
    itemIcon(describeItem(this.data, drag.item), 'inv-drag-icon', drag.ghost);
    this.dialog.classList.add('is-dragging');
    this.markDrag(drag);
  }

  /** Dims the source and lights up the slots: fits, does not fit, or will be emptied (two hands). */
  private markDrag(drag: Drag): void {
    const data = this.data;
    if (!data) return;
    this.sourceElement(drag)?.classList.add('is-source');
    const th = this.def.twoHanded;
    const pushesOut = th && this.equipped[th.blocks] && isTwoHanded(this.def, data, drag.item);
    for (const [id, slot] of this.slots) {
      if (id === drag.from) continue;
      const blocked = !!pushesOut && id === th?.blocks;
      const ok = canEquip(this.def, data, drag.item, id);
      slot.classList.toggle('is-blocked', blocked);
      slot.classList.toggle('is-ok', ok && !blocked);
      slot.classList.toggle('is-no', !ok && !blocked);
    }
  }

  /** Slot or backpack under the pointer (inside this dialog), else null. */
  private dropTarget(e: PointerEvent): HTMLElement | null {
    const hit = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>('.inv-slot, .inv-pack');
    return hit && this.dialog.contains(hit) ? hit : null;
  }

  private release(e: PointerEvent): void {
    const drag = this.drag;
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.ghost || !this.data) {
      this.drag = null;
      return;
    }
    const target = this.dropTarget(e);
    const slotId = target?.dataset.slot;
    if (target === this.pack) {
      if (drag.from !== 'pack') this.onMove(drag.item.uid, 'pack');
    } else if (slotId && slotId !== drag.from) {
      if (canEquip(this.def, this.data, drag.item, slotId)) {
        this.onMove(drag.item.uid, slotId);
      } else {
        target?.classList.add('is-reject');
        setTimeout(() => target?.classList.remove('is-reject'), REJECT_MS);
        this.flyBack(drag);
      }
    }
    this.endDrag();
  }

  /** Slides the ghost back over its source, then drops it. */
  private flyBack(drag: Drag): void {
    const ghost = drag.ghost;
    const src = this.sourceElement(drag);
    if (!ghost || !src) return;
    const s = src.getBoundingClientRect();
    const p = this.toDialog(s.left + s.width / 2, s.top + s.height / 2);
    ghost.classList.add('is-flying');
    ghost.style.left = `${p.x - ghost.offsetWidth / 2}px`;
    ghost.style.top = `${p.y - ghost.offsetHeight / 2}px`;
    drag.ghost = null;
    setTimeout(() => ghost.remove(), FLY_BACK_MS);
  }

  private endDrag(): void {
    const drag = this.drag;
    this.drag = null;
    if (!drag) return;
    drag.ghost?.remove();
    if (this.dialog.hasPointerCapture(drag.pointerId)) {
      this.dialog.releasePointerCapture(drag.pointerId);
    }
    this.dialog.classList.remove('is-dragging');
    for (const e of this.dialog.querySelectorAll('.is-source')) e.classList.remove('is-source');
    for (const slot of this.slots.values()) {
      slot.classList.remove('is-ok', 'is-no', 'is-blocked', 'is-over');
    }
  }

  resize(): void {
    this.dialog.style.setProperty('--scale', String(inventoryScale(innerWidth, innerHeight)));
  }
}
