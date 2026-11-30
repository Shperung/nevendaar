import type { Biome } from '../map/Biome';
import type { MapDef, MapId } from '../map/Maps';
import {
  worldPins,
  worldRegions,
  worldRoads,
  type WorldMapMode,
  type WorldMapState,
} from './WorldMapLayout';
import './worldMap.css';

/** Window design size in CSS pixels (the map picture is 800 × 520 inside it). */
const W = 840;
const H = 640;
const PIC = { w: 800, h: 520 };
const ART = '/assets/ui/worldmap/map.jpg';
const SVG_NS = 'http://www.w3.org/2000/svg';
const TITLES: Record<WorldMapMode, string> = { view: 'Карта світу', travel: 'Камінь шляху' };
const HINTS: Record<WorldMapMode, string> = {
  view: 'Подорожувати можна від Каменя шляху',
  travel: 'Оберіть, куди подорожувати',
};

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
 * Modal world map on a native <dialog>: the world picture (a gradient until the art exists) with
 * faction regions, roads and location pins. In travel mode a click on an awake pin reports it through
 * `onTravel`; the window itself changes nothing in the game. The game keeps running underneath.
 */
export class WorldMapWindow {
  /** Called on open and on every close (×, Tab, the medallion, native `Esc`). */
  onChange: (open: boolean) => void = () => undefined;
  onTravel: (id: MapId) => void = () => undefined;
  /** Mode of the last open(). */
  mode: WorldMapMode = 'view';

  private readonly dialog = document.createElement('dialog');
  private readonly title: HTMLElement;
  private readonly picture: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly closeButton: HTMLButtonElement;

  constructor(
    private readonly maps: Record<MapId, MapDef>,
    private readonly biomes: Record<string, Biome>,
  ) {
    const d = this.dialog;
    d.className = 'wmap';
    d.setAttribute('aria-label', 'Карта світу');
    this.title = el('h2', 'wmap-title', d);
    this.picture = el('div', 'wmap-picture', d);
    this.hint = el('p', 'wmap-hint', d);
    // The painting replaces the gradient only once it has loaded.
    const art = new Image();
    art.onload = () => this.picture.style.setProperty('--art', `url(${ART})`);
    art.src = ART;

    this.closeButton = el('button', 'wmap-close', d, '×');
    this.closeButton.type = 'button';
    this.closeButton.setAttribute('aria-label', 'Закрити');
    this.closeButton.addEventListener('click', () => this.close());
    d.addEventListener('close', () => this.onChange(false));
    document.body.appendChild(d);
    this.resize();
  }

  get isOpen(): boolean {
    return this.dialog.open;
  }

  /** Opens the window or, when already open, redraws it in the new state and mode. */
  open(state: WorldMapState, mode: WorldMapMode): void {
    this.mode = mode;
    this.render(state, mode);
    if (this.isOpen) return;
    this.dialog.showModal();
    this.closeButton.focus();
    this.onChange(true);
  }

  close(): void {
    this.dialog.close();
  }

  resize(): void {
    const scale = Math.min(1, (innerWidth * 0.92) / W, (innerHeight * 0.92) / H);
    this.dialog.style.setProperty('--scale', String(scale));
  }

  private render(state: WorldMapState, mode: WorldMapMode): void {
    const pic = this.picture;
    pic.replaceChildren();
    this.title.textContent = TITLES[mode];
    this.hint.textContent = HINTS[mode];

    for (const r of worldRegions(this.maps, this.biomes, state.awake)) {
      const region = el('div', `wmap-region${r.known ? '' : ' is-fog'}`, pic);
      region.style.left = `${r.x * 100}%`;
      region.style.top = `${r.y * 100}%`;
      region.style.setProperty('--color', r.color);
      if (r.known) el('span', 'wmap-region-name', region, r.name);
    }

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'wmap-roads');
    svg.setAttribute('viewBox', `0 0 ${PIC.w} ${PIC.h}`);
    for (const road of worldRoads(this.maps, state.awake)) {
      const a = this.maps[road.from].pin;
      const b = this.maps[road.to].pin;
      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', String(a.x * PIC.w));
      line.setAttribute('y1', String(a.y * PIC.h));
      line.setAttribute('x2', String(b.x * PIC.w));
      line.setAttribute('y2', String(b.y * PIC.h));
      line.setAttribute('class', road.dashed ? 'is-dashed' : '');
      svg.appendChild(line);
    }
    pic.appendChild(svg);

    for (const p of worldPins(this.maps, this.biomes, state, mode)) {
      const pin = el('button', `wmap-pin wmap-pin--${p.look}`, pic);
      pin.type = 'button';
      // aria-disabled, not disabled: a disabled button gets no hover events for its hint.
      pin.setAttribute('aria-disabled', String(!p.clickable));
      pin.classList.toggle('is-here', p.here);
      pin.classList.toggle('is-clickable', p.clickable);
      pin.style.left = `${p.x * 100}%`;
      pin.style.top = `${p.y * 100}%`;
      pin.style.setProperty('--color', p.color);
      el('span', 'wmap-pin-mark', pin, p.look === 'unknown' ? '?' : '');
      el('span', 'wmap-pin-label', pin, p.label);
      if (p.portal) el('span', 'wmap-pin-portal', pin);
      const tip = p.hint || (p.clickable ? `Подорожувати: ${p.label}` : '');
      pin.addEventListener('pointerenter', () => (this.hint.textContent = tip || HINTS[mode]));
      pin.addEventListener('pointerleave', () => (this.hint.textContent = HINTS[mode]));
      if (p.clickable) pin.addEventListener('click', () => this.onTravel(p.id));
    }
  }
}
