import { hasComponent } from 'bitecs';
import { Application, Assets, Container, Point, Rectangle, type Texture } from 'pixi.js';
import { ClipId, CLIPS, frameAlias, UnitId } from '../assets/manifest';
import { FIXED_DT, HERO_NAME } from '../config';
import { Attack } from '../ecs/components/Attack';
import { Backpack } from '../ecs/components/Backpack';
import { CombatStats } from '../ecs/components/CombatStats';
import { Dead } from '../ecs/components/Dead';
import { Equipped } from '../ecs/components/Equipped';
import { Experience } from '../ecs/components/Experience';
import { GateKind } from '../ecs/components/Gate';
import { Health } from '../ecs/components/Health';
import { Position } from '../ecs/components/Position';
import { Speed } from '../ecs/components/Speed';
import { Wallet } from '../ecs/components/Wallet';
import { Events } from '../ecs/events';
import { spawnGate, syncHero } from '../ecs/world';
import { HERO_BASE } from '../ecs/systems/equipment';
import type { Equipped as Worn } from '../gameplay/Equipment';
import type { InventoryDef } from '../gameplay/Inventory';
import type { Item, ItemData } from '../gameplay/Items';
import { levelBase, xpToNext, type HeroProgress, type LevelingDef } from '../gameplay/Leveling';
import type { LootTable } from '../gameplay/Loot';
import type { MonsterDef } from '../gameplay/Monster';
import { mulberry32 } from '../gameplay/Random';
import { compute } from '../gameplay/StatCalc';
import {
  resolveTravel,
  type PortalDef,
  type TravelEvent,
  type TravelState,
} from '../gameplay/Travel';
import type { Biome } from '../map/Biome';
import { toScreen } from '../map/IsoMath';
import { MAP_IDS, type MapDef, type MapId } from '../map/Maps';
import type { TerrainData } from '../map/Terrain';
import type { Storage } from '../save/Storage';
import { Fade } from '../ui/Fade';
import { FindLog } from '../ui/FindLog';
import { Hud, toggleFullscreen } from '../ui/Hud';
import type { HeroStats } from '../ui/InventoryLayout';
import { InventoryWindow } from '../ui/InventoryWindow';
import { itemName, RARITY_GLOW } from '../ui/ItemText';
import { LevelUpFx } from '../ui/LevelUpFx';
import { Tooltip } from '../ui/Tooltip';
import type { WorldMapState } from '../ui/WorldMapLayout';
import { WorldMapWindow } from '../ui/WorldMapWindow';
import { Camera } from './Camera';
import { Input } from './Input';
import {
  bossPosition,
  closePortals,
  createLocation,
  refreshMarks,
  type Location,
} from './Location';

const NO_PORTAL = 'Тут портал не потрібен';
const LOG_PLACE = 0xbff4ee;
const LOG_DENIED = 0xc8c0a8;

export class Game {
  constructor(
    private readonly app: Application,
    private readonly biomes: Record<string, Biome>,
    private readonly maps: Record<MapId, MapDef>,
    private readonly portals: PortalDef,
    private readonly monsterDefs: Record<string, MonsterDef>,
    private readonly loot: LootTable,
    private readonly inventory: InventoryDef,
    private readonly itemData: ItemData,
    private readonly leveling: LevelingDef,
    private readonly storage: Storage,
    private readonly startGold: number,
    private readonly startItems: Item[],
    private readonly startEquipped: Worn,
    private readonly startHero: HeroProgress,
    private readonly terrain: TerrainData,
    /** Saved woken waystone ids (Storage.loadWaystones). */
    private readonly waystones: readonly string[],
  ) {}

  start(): void {
    const { app, maps } = this;
    // New seed every run until it is kept in the save (AGENTS.md §4).
    const runSeed = (Math.random() * 2 ** 32) >>> 0;
    const rng = mulberry32(runSeed);
    const startAll = [...this.startItems, ...Object.values(this.startEquipped)];
    const firstUid = startAll.reduce((m, i) => Math.max(m, i.uid), 0) + 1;
    // Woken waystones: the town, the unlocked zones and the saved ones (unknown ids are dropped).
    const awake = new Set<MapId>([
      'town',
      ...MAP_IDS.filter((id) => maps[id].unlocked),
      ...MAP_IDS.filter((id) => this.waystones.includes(id)),
    ]);

    // Camera moves this layer; each location has its own sorted layer inside it.
    const worldLayer = new Container();
    app.stage.addChild(worldLayer);
    const gateLabel = (id: MapId, kind: number, to: number): string => {
      if (kind === GateKind.Waystone) return `Камінь шляху: ${maps[id].name}`;
      if (kind === GateKind.Portal) {
        const end = id === 'town' ? travel.pair?.at : 'town';
        return `Портал: ${end ? maps[end].name : '—'}`;
      }
      const target = MAP_IDS[to];
      return `Прохід: ${awake.has(target) ? maps[target].name : 'Невідома земля'}`;
    };
    const make = (id: MapId): Location =>
      createLocation({
        id,
        def: maps[id],
        biome: this.biomes[maps[id].biome],
        terrain: this.terrain,
        runSeed,
        awake: awake.has(id),
        gateLabel: (kind, to) => gateLabel(id, kind, to),
        renderer: app.renderer,
        rng,
        loot: this.loot,
        itemData: this.itemData,
        firstUid,
        inventory: this.inventory,
        leveling: this.leveling,
        portals: this.portals,
        monsterDefs: this.monsterDefs,
        hero: {
          gold: this.startGold,
          items: this.startItems,
          equipped: this.startEquipped,
          progress: this.startHero,
        },
      });
    // Combat zones are generated on the first visit of the run (while the screen is dark).
    const locations: Partial<Record<MapId, Location>> = {};
    const ensure = (id: MapId): Location => {
      let l = locations[id];
      if (!l) {
        l = locations[id] = make(id);
        l.layer.visible = false;
        worldLayer.addChild(l.layer);
      }
      return l;
    };
    // The run starts in the town; the hero of the other world gets the state on every transition.
    let travel: TravelState = { at: 'town', pair: null };
    let loc = ensure('town');
    let hero = loc.hero;
    loc.layer.visible = true;

    const tooltip = new Tooltip(app.screen);
    const hud = new Hud(
      tooltip,
      Assets.get<Texture>(frameAlias(UnitId.Hero, CLIPS[ClipId.Idle].name, 4, 0)),
      () => toggleInventory(),
      () => requestPortal(),
      () => toggleWorldMap(),
    );
    // The game area is the screen left of the side panel.
    const viewport = () => ({
      width: app.screen.width - hud.panelWidth,
      height: app.screen.height,
    });
    const camera = new Camera(viewport, worldLayer);

    app.stage.eventMode = 'static';
    app.stage.hitArea = new Rectangle(0, 0, 1e5, 1e5);
    // Last pointer position in screen pixels; re-projected every frame since the camera moves under it.
    const pointerScreen = new Point();
    app.stage.on('pointerdown', (e) => {
      if (e.button !== 0) return;
      pointerScreen.copyFrom(e.global);
      const p = worldLayer.toLocal(e.global);
      Input.click = { x: p.x, y: p.y };
      Input.held = true;
    });
    // Over the panel the game keeps the last pointer position in the game area (a held move goes there).
    app.stage.on('globalpointermove', (e) => {
      Input.overPanel = e.global.x >= hud.x;
      if (!Input.overPanel) pointerScreen.copyFrom(e.global);
    });
    const release = () => (Input.held = false);
    app.stage.on('pointerup', release);
    app.stage.on('pointerupoutside', release);
    window.addEventListener('blur', release);

    const inventoryWindow = new InventoryWindow(this.inventory);
    // Every hero shares this array after its first transition (syncHero).
    const backpack = Backpack.get(hero) ?? [];
    let equipped = Equipped.get(hero) ?? {};
    inventoryWindow.setItems(backpack, equipped, this.itemData);
    // The equipment system applies the move on the next fixed step (AGENTS.md §4).
    inventoryWindow.onMove = (uid, to) => Input.equip.push({ uid, to });
    // The hero with nothing worn at the current level: only equipment marks a stat as changed.
    const bareAt = (level: number) =>
      compute(levelBase(HERO_BASE, level, this.leveling), [], this.itemData);
    let bare = bareAt(this.startHero.level);
    const xpNext = (level: number) =>
      level >= this.leveling.maxLevel ? 0 : xpToNext(level, this.leveling);
    const heroStats = (): HeroStats => ({
      name: HERO_NAME,
      hp: Health.current[hero],
      maxHp: Health.max[hero],
      level: Experience.level[hero],
      xp: Experience.xp[hero],
      xpNext: xpNext(Experience.level[hero]),
      min: Attack.min[hero],
      max: Attack.max[hero],
      armor: CombatStats.armor[hero],
      lifeSteal: CombatStats.lifeSteal[hero],
      lifeOnKill: CombatStats.lifeOnKill[hero],
      cooldown: Attack.cooldown[hero],
      range: Attack.range[hero],
      speed: Speed.value[hero],
      gold: Wallet.gold[hero],
      depth: loc.def.depth,
    });
    const toggleInventory = () => {
      if (inventoryWindow.isOpen) inventoryWindow.close();
      else if (!worldMap.isOpen && !hasComponent(loc.world, Dead, hero)) {
        inventoryWindow.open(heroStats(), bare);
      }
    };
    const worldMap = new WorldMapWindow(maps, this.biomes);
    const mapState = (): WorldMapState => ({
      here: loc.id,
      awake,
      pairAt: travel.pair?.at ?? null,
    });
    const toggleWorldMap = () => {
      if (worldMap.isOpen) worldMap.close();
      else if (!inventoryWindow.isOpen) worldMap.open(mapState(), 'view');
    };
    // The portal system turns the pick into a waystone trip on the next fixed step.
    worldMap.onTravel = (id) => (Input.travel = id);
    worldMap.onChange = (open) => {
      hud.worldMap.setActive(open);
      tooltip.hide();
      Input.click = null;
      Input.held = false;
    };
    // A held button would re-path every 0.1 s, and that order would interrupt the channel at once.
    const requestPortal = () => {
      Input.portal = true;
      Input.held = false;
    };
    // The world keeps running: the window only drops a held button so the hero stops following it.
    inventoryWindow.onChange = (open) => {
      hud.inventory.setActive(open);
      tooltip.hide();
      Input.click = null;
      Input.held = false;
    };
    // Esc closes a dialog natively; while one is open the other hotkeys are ignored.
    // Tab never moves the browser focus.
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab') e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'KeyI') toggleInventory();
      else if (e.code === 'Tab') toggleWorldMap();
      else if (inventoryWindow.isOpen || worldMap.isOpen) return;
      else if (e.code === 'KeyF') toggleFullscreen();
      else if (e.code === 'KeyT') requestPortal();
    });

    const fade = new Fade();
    const findLog = new FindLog();
    app.stage.addChild(fade, findLog, hud, tooltip);
    hud.layout(app.screen.width, app.screen.height);
    findLog.layout(app.screen.height);
    let savedGold = this.startGold;
    let saved = { ...this.startHero };
    const effects: LevelUpFx[] = [];
    // Every uid the hero owns: a backpack entry not in here is a new find (unequipping is not).
    const known = new Set([...backpack, ...Object.values(equipped)].map((i) => i.uid));
    let packLength = backpack.length;

    // Hero position in world screen pixels, interpolated the same way render.ts does.
    const heroScreen = (alpha: number) =>
      toScreen(
        Position.prevX[hero] + (Position.x[hero] - Position.prevX[hero]) * alpha,
        Position.prevY[hero] + (Position.y[hero] - Position.prevY[hero]) * alpha,
      );
    /** Panel, minimap and log for the current location. */
    const showLocation = () => {
      hud.minimapSlot.removeChildren();
      hud.minimapSlot.addChild(loc.minimap);
      refreshMarks(loc);
      hud.setDepth(loc.def.depth === null ? '—' : String(loc.def.depth));
      hud.portal.setDisabled(loc.def.safe, NO_PORTAL);
      findLog.push(loc.def.name, LOG_PLACE);
    };
    /** The hero woke the waystone of the current location: remember, save, log, redraw an open map. */
    const wake = () => {
      if (awake.has(loc.id)) return;
      awake.add(loc.id);
      void this.storage.saveWaystones([...awake]);
      findLog.push(`Камінь шляху пробуджено: ${loc.def.name}`, LOG_PLACE);
      if (worldMap.isOpen) worldMap.open(mapState(), worldMap.mode);
    };
    showLocation();
    camera.centerOn(heroScreen(1));
    app.renderer.on('resize', () => {
      hud.layout(app.screen.width, app.screen.height);
      findLog.layout(app.screen.height);
      camera.centerOn(heroScreen(1));
      inventoryWindow.resize();
      worldMap.resize();
    });

    /** Moves the hero to the target of a travel event (the screen is black at this point). */
    const travelTo = (ev: TravelEvent) => {
      const r = resolveTravel(travel, ev, (id) => ensure(id).points);
      const to = ensure(r.to);
      syncHero(to.world, hero, to.hero, r.arrive);
      if (r.heal) Health.current[to.hero] = Health.max[to.hero];
      const town = ensure('town');
      const old = travel.pair;
      if (r.closePair && old) {
        closePortals(town.world);
        // After a cast here the portal system already replaced this world's end itself.
        if (ev.kind !== 'cast' || old.at !== travel.at) closePortals(ensure(old.at).world);
      }
      const townPortal = town.points.portal;
      if (r.openPair && townPortal) {
        spawnGate(town.world, GateKind.Portal, townPortal.x, townPortal.y, townPortal);
      }
      travel = r.state;
      loc.layer.visible = false;
      loc = to;
      hero = to.hero;
      loc.layer.visible = true;
      // Clicks made in the dark were aimed at the old map.
      Input.click = null;
      Input.held = false;
      Input.portal = false;
      Input.travel = null;
      showLocation();
      camera.centerOn(heroScreen(1));
    };

    // Fixed-step accumulator: logic runs at exactly 60 Hz, rendering interpolates the remainder.
    // A travel event stops the source world; it fades out, the hero moves, the target fades in.
    let acc = 0;
    let pending: TravelEvent | null = null;
    let fading: 'out' | 'in' | null = null;
    app.ticker.add((ticker) => {
      if (fading !== 'out') {
        acc += Math.min(ticker.deltaMS / 1000, 0.25);
        while (acc >= FIXED_DT) {
          loc.step(loc.world);
          acc -= FIXED_DT;
          for (const ev of Events.splice(0)) {
            if (ev.kind === 'denied') findLog.push(NO_PORTAL, LOG_DENIED);
            else if (ev.kind === 'wake') wake();
            else if (ev.kind === 'atlas') {
              inventoryWindow.close();
              worldMap.open(mapState(), 'travel');
            } else pending ??= ev;
          }
          if (pending) {
            worldMap.close();
            fading = 'out';
            fade.fadeOut(this.portals.fade);
            break;
          }
        }
      }
      if (fading && fade.update(ticker.deltaMS)) {
        if (fading === 'out' && pending) {
          travelTo(pending);
          pending = null;
          acc = 0;
          fading = 'in';
          fade.fadeIn(this.portals.fade);
        } else {
          fading = null;
        }
      }
      const alpha = acc / FIXED_DT;
      camera.follow(heroScreen(alpha));
      const cam = { x: -worldLayer.x, y: -worldLayer.y, ...viewport() };
      loc.updateMap(cam);
      loc.render(loc.world, alpha, cam);
      const p = worldLayer.toLocal(pointerScreen);
      Input.pointer = { x: p.x, y: p.y };

      const gold = Wallet.gold[hero];
      const level = Experience.level[hero];
      const xp = Experience.xp[hero];
      if (level !== saved.level || xp !== saved.xp) {
        if (level > saved.level) {
          bare = bareAt(level);
          hud.flashLevelUp();
          const fx = new LevelUpFx();
          loc.layer.addChild(fx);
          effects.push(fx);
          findLog.push(`Досягнуто ${level} рівня`, 0xf0dca0);
        }
        saved = { level, xp };
        void this.storage.saveHero(saved);
      }
      for (let i = effects.length - 1; i >= 0; i--) {
        if (!effects[i].update(ticker.deltaMS, heroScreen(alpha))) effects.splice(i, 1);
      }
      hud.update({
        gold,
        hp: Health.current[hero],
        maxHp: Health.max[hero],
        level,
        xp,
        xpNext: xpNext(level),
        maxLevel: this.leveling.maxLevel,
      });
      loc.minimap.update(hero, bossPosition(loc));
      if (inventoryWindow.isOpen) inventoryWindow.update(heroStats(), bare);
      if (gold !== savedGold) {
        savedGold = gold;
        void this.storage.saveGold(gold);
      }
      // Picked up or moved artifacts: log new finds, rebuild the window and save (only on change).
      const worn = Equipped.get(hero) ?? equipped;
      if (backpack.length !== packLength || worn !== equipped) {
        for (const item of backpack) {
          if (known.has(item.uid)) continue;
          known.add(item.uid);
          findLog.push(`Знайдено: ${itemName(this.itemData, item)}`, RARITY_GLOW[item.rarity]);
        }
        packLength = backpack.length;
        equipped = worn;
        inventoryWindow.setItems(backpack, equipped, this.itemData);
        void this.storage.saveInventory(backpack);
        void this.storage.saveEquipment(equipped);
      }
      findLog.update(ticker.deltaMS);
    });
  }
}
