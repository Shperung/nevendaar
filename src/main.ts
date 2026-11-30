import { Application, Assets } from 'pixi.js';
import { manifest } from './assets/manifest';
import { BG_COLOR } from './config';
import { Game } from './core/Game';
import { restoreEquipment } from './gameplay/Equipment';
import { INVENTORY_URL, parseInventory } from './gameplay/Inventory';
import { AFFIXES_URL, ITEMS_URL, parseItemData, restoreItems } from './gameplay/Items';
import { LEVELING_URL, parseLeveling, restoreHero } from './gameplay/Leveling';
import { LOOT_URL, parseLoot } from './gameplay/Loot';
import { MONSTERS_URL, type MonsterDef } from './gameplay/Monster';
import { PORTALS_URL, parsePortals } from './gameplay/Travel';
import { BIOMES_URL, biomeTextures, type Biome } from './map/Biome';
import { MAP_IDS, MAPS_URL, parseMaps } from './map/Maps';
import { parseTerrain, TERRAIN_URL } from './map/Terrain';
import { createStorage } from './save/Storage';

const app = new Application();
await app.init({ background: BG_COLOR, resizeTo: window, antialias: true });
document.body.appendChild(app.canvas);

// Hotspot (1 1) is the dagger tip in the top-left corner of the image.
app.renderer.events.cursorStyles.default = 'url(/assets/ui/cursor.png) 1 1, auto';

await Assets.init({ manifest });
await Assets.loadBundle('game');

// All locations of the run may be visited, so the textures of every location biome are loaded.
const biomes = await Assets.load<Record<string, Biome>>(BIOMES_URL);
const terrain = parseTerrain(await Assets.load<unknown>(TERRAIN_URL));
const maps = parseMaps(await Assets.load<unknown>(MAPS_URL), biomes, terrain);
const portals = parsePortals(await Assets.load<unknown>(PORTALS_URL));
await Assets.load([...new Set(MAP_IDS.flatMap((id) => biomeTextures(biomes[maps[id].biome])))]);
// Not in the bundle either: without these files render.ts draws the portal, circle, waystone, passage.
for (const name of ['portal', 'circle', 'waystone', 'passage']) {
  await Assets.load({ alias: `portal_${name}`, src: `assets/atlases/portal/${name}.png` }).catch(
    () => console.warn(`portal/${name}.png not found, drawn as a placeholder`),
  );
}
const monsters = await Assets.load<Record<string, MonsterDef>>(MONSTERS_URL);
const loot = parseLoot(await Assets.load<unknown>(LOOT_URL));
const inventory = parseInventory(await Assets.load<unknown>(INVENTORY_URL));
const itemData = parseItemData(
  await Assets.load<unknown>(ITEMS_URL),
  await Assets.load<unknown>(AFFIXES_URL),
);
const leveling = parseLeveling(await Assets.load<unknown>(LEVELING_URL));
// Not in the manifest bundle: a missing file would fail loadBundle; render.ts falls back to Graphics.
await Assets.load({ alias: 'loot_sack', src: 'assets/atlases/loot/loot_sack.png' }).catch(() =>
  console.warn('loot_sack.png not found, the sack is drawn as a placeholder'),
);
const storage = createStorage(localStorage);
const gold = await storage.loadGold();
const items = restoreItems(await storage.loadInventory(), itemData);
const equipped = restoreEquipment(await storage.loadEquipment(), itemData, inventory, items);
const hero = restoreHero(await storage.loadHero(), leveling);
const waystones = await storage.loadWaystones();

new Game(
  app,
  biomes,
  maps,
  portals,
  monsters,
  loot,
  inventory,
  itemData,
  leveling,
  storage,
  gold,
  items,
  equipped,
  hero,
  terrain,
  waystones,
).start();
