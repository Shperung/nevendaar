# Місто й портали — геймдизайн

## Ідея

Окрема безпечна карта-місто, як табори в Diablo 2. Між містом і бойовою картою ходять через портал.
Земля й об'єкти міста зроблені за референсом (`reference.png`): мальована ізометрична долина з травою, землею,
скелястими масивами, деревами й водою. NPC і заклади поки не робимо, лише лишаємо під них місце.

## Як це в серії Diablo

- **D1**: одне місто (над підземеллям), без монстрів і бою. Вниз ведуть сходи, назад можна сходами або
  закляттям/сувоєм Town Portal. Портал лишається відкритим у підземеллі, поки ним не повернешся назад.
- **D2**: у кожному акті своє місто-табір, у ньому не можна атакувати й діє більшість навичок. Town Portal —
  сувій або книга сувоїв (до 20 зарядів), купується в торговця. Синій портал з'являється біля героя, і
  парний — у місті. Повернувся назад — обидва зникають. Одночасно відкритий лише один портал гравця.
  Додатково є **вейпоінти**: мережа точок, які активуються дотиком і дозволяють миттєво переміщатися між ними.
  Після смерті герой воскресає в місті. «Чикен-ТП» (портал посеред бою, щоб урятуватися) став мемом:
  його любили, але він знецінював небезпеку.
- **D3**: портал безкоштовний, по кнопці (T), каст-канал кілька секунд, отримана шкода його перериває. Після
  каналу героя одразу переносить у місто. На місці лишається портал повернення, у місті — парний.
  Вейпоінти відкриваються з карти. Сувої прибрали як зайве тертя.
- **D4**: те саме, що в D3: безкоштовний портал з карти й короткий канал. У місцях боїв з босами портал
  заборонено. Міста стали відкритими хабами, вейпоінти лишились основною мережею.
- **Immortal**: безкоштовний портал з меню карти, портал повернення, вейпоінти. Місто — соціальний хаб.

**Висновки.**

- Беремо: місто як окрему безпечну карту без бою й монстрів; один портал гравця за раз, парний портал у
  місті, обидва закриваються після повернення (D2); безкоштовний каст із каналом, який перериває шкода
  (D3/D4), бо без торговців сувої неможливо купити, а переривання не дає «чикенити» з бою; воскресіння в
  місті; постійний вихід з міста на бойову карту (як найпростіший вейпоінт: одна пара точок).
- Відкидаємо: сувої й книги порталів (потрібен торговець); мережу вейпоінтів (бойова карта одна);
  соціальний хаб і кілька актів.

## Як це працює в Nevendaar

### Локації

- Дві карти: **Притулок** (місто, біом `vale`) і **Пустка** (поточна бойова карта, біом `snow`).
  Герой завжди перебуває рівно в одній з них.
- **Місто — безпечна зона**: монстрів немає, атака й навички недоступні (клік лише рухає), лут не падає.
  Інвентар і екіпіровка працюють як завжди.
- **Пустка, поки герой у місті, заморожена**: монстри, мішечки й золото на землі лишаються там, де були.
  Повернувся — світ продовжує жити з того самого моменту. Пустка генерується заново лише з новим seed
  забігу (як зараз на кожному старті).

### Портал у місто (каст)

- Хоткей **T** і медальйон на бічній панелі. Доступно лише в Пустці, коли герой живий і вікно закрите.
- **Канал `castTime` = 3 с**: герой стоїть на місці, над ним росте кільце прогресу.
- Канал **перериває**: будь-який наказ (клік-рух, атака), отримана шкода, смерть. Перерваний каст нічого
  не витрачає, його можна почати знову. Повторне T під час каналу його скасовує.
- Після каналу:
  1. на місці героя (центр тайла, на якому він стоїть) з'являється **портал повернення** у Пустці;
  2. у місті на фіксованій точці `portal` (кам'яне коло на площі) з'являється парний портал;
  3. екран гасне на `fade` = 0,4 с, героя переносить у місто поруч із колом, екран розгорається.
- Одночасно існує **лише одна пара** порталів: новий каст закриває стару пару.

### Повернення

- Клік по порталу в місті = рух до нього. Коли до центру ≤ `enterRadius` (0,8 тайла), герой переходить на
  точку порталу повернення в Пустці (з тим самим fade). **Обидва портали зникають.**
- Монстри біля порталу повернення лишаються там, де були, тож повернення — свідомий ризик (як у D2).
  Короткої невразливості після переходу немає.

### Постійний вихід — Камінь шляху

- У місті біля південної брами стоїть **Камінь шляху**, у Пустці такий самий стоїть на точці старту
  (`TEST_MAP_SPAWN`). Клік по каменю веде до парного каменя, з тим самим fade.
- Камінь займає один заблокований тайл, а активується, коли герой підійде до сусіднього тайла.
- Він потрібен, щоб із міста завжди можна було вийти, навіть без відкритого порталу (після смерті чи на старті).

### Смерть, старт, збереження

- Смерть у Пустці → герой воскресає **в місті** на точці `spawn` з повним здоров'ям. Відкритий портал лишається.
- Вхід у місто (будь-яким шляхом) **повністю лікує героя**. Це тимчасова заміна цілителя-NPC.
- Старт гри й перезавантаження сторінки — завжди в місті. Пустка й портали не зберігаються, бо Пустка
  генерується заново на кожному старті. Золото, інвентар, екіпіровка й рівень зберігаються, як і раніше.

### Крайові випадки

- Каст у місті неможливий: медальйон неактивний, T показує в `FindLog` «Тут портал не потрібен».
- Вікно інвентаря відкрите під час каналу: канал триває, бо гра без паузи. Відкриття вікна лише скидає
  утримання ЛКМ, а це не наказ.
- Герой стоїть на краю перешкоди: портал ставиться на центр його тайла, а тайл героя завжди прохідний.
- Портал повернення не блокує рух і не заважає бою. Монстри його ігнорують.
- Перехід у момент удару монстра: шкода, нанесена в кадрі переходу, ще зараховується. Після переходу
  атаки з іншої карти неможливі.

### Карта міста

Розмір ~32×22 тайли: це маленька долина, оточена скелями. Вона формує «кишеню», з якої не можна вийти,
окрім як через Камінь шляху чи портал. Орієнтовна розкладка (рядки — `ty`, колонки — `tx`):

```
################################
######TT..........TTT###########
####TT................TT########
###T....NNNN....NNNN....TT######
##T.....NNNN....NNNN......T#####
##......NNNN....NNNN.......~~###
#T..........................~~~#
#.............oooo..........~~~#
#............oooooo.........~~##
#T...NNNN....ooPooo....NNNN..~##
#....NNNN....oooSoo....NNNN...##
##...NNNN.....oooo.....NNNN...T#
##T..........................TT#
###T.........................###
####TT.......NNNN.........TT####
#####T.......NNNN........T######
######.......NNNN.......########
#######TT..............#########
#########T.....W.....T##########
##########TT.......TT###########
############.......#############
################################
```

- `#` — скелясті масиви, `T` — дерева й кущі, `~` — вода (усе це заблоковано).
- `o` — площа з кам'яним колом (прохідна, декор), `P` — точка, де з'являється портал, `S` — точка появи героя.
- `N` — **зарезервовані ділянки** під майбутні заклади й NPC: зараз це прохідна гола земля.
- `W` — Камінь шляху (південна брама).

Набір перешкод у місті задається символом карти, а не випадково, як у Пустці. Скелі мають стояти саме там,
де намальовано, а вода — не стати лісом.

## Дані

Новий `public/assets/data/maps.json` (поки ASCII, до появи Tiled-лоадера):

```json
{
  "town": {
    "name": "Притулок",
    "biome": "vale",
    "safe": true,
    "legend": { "#": "rocks", "T": "forest", "~": "water", "W": "waystone" },
    "spawn": { "x": 16.5, "y": 10.5 },
    "portal": { "x": 15.5, "y": 9.5 },
    "waystone": { "x": 15.5, "y": 18.5, "to": "wilds" },
    "rows": ["################################", "..."]
  },
  "wilds": {
    "name": "Пустка",
    "biome": "snow",
    "safe": false,
    "waystone": { "x": "TEST_MAP_SPAWN", "to": "town" }
  }
}
```

`wilds` поки береться з `testMap.ts`: у JSON лише метадані, а камінь стоїть на `TEST_MAP_SPAWN`.

Новий `public/assets/data/portals.json`:

```json
{
  "castTime": 3,
  "enterRadius": 0.8,
  "fade": 0.4,
  "interruptOnDamage": true
}
```

`biomes.json` — новий біом `vale`:

```json
"vale": {
  "ground": { "texture": "vale/ground.jpg", "tint": "#ffffff" },
  "obstacles": {
    "rocks":  [{ "texture": "vale/crag_0.png", "width": 230, "anchorY": 0.92 }, "... crag_1..3"],
    "forest": [{ "texture": "vale/tree_0.png", "width": 140, "anchorY": 0.95 }, "... tree_1..2, bush_0..1"],
    "water":  [{ "texture": "vale/water_0.png", "width": 150, "anchorY": 0.5 }, "... water_1..2"]
  }
}
```

Спрайти порталу, кола й каменя — окрема тека `atlases/portal/` (спільна для обох біомів).
Усі нові файли треба додати до схем `data:check`.

## Що бачить гравець

- **Медальйон «Портал у місто (T)»** на бічній панелі з іконкою `icon_portal`. У місті він неактивний.
- **Каст**: під героєм тліє коло, над ним кільце прогресу заповнюється за 3 с (placeholder — Pixi Graphics).
  Якщо каст перервано, кільце блимає червоним і гасне.
- **Портал**: вертикальний овал холодного блідо-бірюзового світла на висоту героя, повільно вирує, з нього
  сиплеться попіл. Placeholder — еліпс із градієнтом, що пульсує. Наведення курсору підсвічує його й
  показує підказку «Портал: Пустка» / «Портал: Притулок».
- **Камінь шляху**: обеліск із тьмяною руною, руна світліє, коли герой поруч. Підказка: «Камінь шляху: Пустка».
- **Перехід**: затемнення 0,4 с, потім розгорання. У `FindLog` з'являється «Притулок» / «Пустка».
- **Мінікарта** показує поточну карту, портал і камінь — світлими крапками.
- **Табличка глибини** на панелі в місті показує «—» замість числа.

## Візуал і ассети

- **Арт-дирекшен** (за референсом, лише стиль):
  - **Ґрунт `vale/ground.jpg`**: безшовна текстура приглушеної оливково-зеленої трави з плямами витоптаної
    бурої землі, моху й дрібного каміння. Тепла охра у світлі, холодна оливкова тінь. Жодних доріжок чи
    великих плям, щоб повтор не впадав у око.
  - **Скелі `crag_0..3`**: високі зазубрені шпилі темно-сірого й бурого каменю, зібрані в групи по 2–4.
    Вони вищі за дерева, на виступах мох і жовтувата трава, біля підніжжя розсип уламків. Складені разом,
    утворюють масиви-стіни долини.
  - **Дерева й кущі `tree_0..2`, `bush_0..1`**: кряжисті листяні дерева з густою кроною оливкових,
    жовто-охряних та іржаво-зелених тонів, кущі — низькі округлі. Вирізаються з magenta-фону.
  - **Вода `water_0..2`**: пласкі шматки ставка, від глибокої бірюзово-синьої води до мулистого берега з
    очеретом. Плями мають нерівний край, щоб сусідні тайли зливались у водойму.
  - **Портал**: овальний розрив холодного блідо-бірюзового світла, усередині туман і повільний вир,
    по краях обвуглені іскри та попіл. Єдиний насичений акцент сцени.
  - **Кам'яне коло**: пласка кругла площадка з потрісканих плит із вибитими рунами, по колу — низькі
    обвітрені стоячі камені. Декор на підлозі, не перешкода.
  - **Камінь шляху**: самотній вивітрений обеліск у лишайнику, з вирізьбленою руною, яка тьмяно світиться
    тим самим бірюзовим. Біля підніжжя — кістки й свічкові недогарки.
  - **Іконка `icon_portal`**: стилізований бірюзовий овал у кованій рамці, у стилі наявних іконок панелі.
- **Промпти** (сирі генерації — в `art/concepts/terrain/vale/` та `art/concepts/ui/`; фон — magenta):

  1. Ґрунт (`vale/ground`, далі `tools/seamless.ts`):
     - позитивний: `seamless top-down ground texture, muted olive green grass with patches of trampled brown earth, moss, small pebbles, no paths, even distribution, dark gothic fantasy, painterly oil illustration, muted earthy palette, dramatic soft lighting, highly detailed, grim atmosphere`
     - негативний: `cartoon, anime, chibi, pixel art, flat colors, bright saturated, cel shading, modern, sci-fi, text, watermark, objects, trees, rocks, shadows of objects, perspective, seams`
  2. Скелі (`vale/crag_0..3`):
     - позитивний: `cluster of tall jagged rock spires, dark grey and brown stone, moss and yellowed grass on ledges, scattered rubble at the base, single isolated object, isolated on solid magenta background, dark gothic fantasy, pre-rendered 2D sprite, painterly oil illustration, muted earthy palette, dramatic soft lighting, isometric 30 degree view, highly detailed, grim atmosphere`
     - негативний: `cartoon, anime, chibi, pixel art, flat colors, bright saturated, cel shading, modern, sci-fi, text, watermark, castle, buildings, snow, ground plane, magenta on object`
  3. Дерева (`vale/tree_0..2`):
     - позитивний: `gnarled deciduous tree with dense crown of olive, ochre-yellow and rusty green leaves, thick twisted trunk, single isolated object, isolated on solid magenta background, dark gothic fantasy, pre-rendered 2D sprite, painterly oil illustration, muted earthy palette, dramatic soft lighting, isometric 30 degree view, highly detailed, grim atmosphere`
     - негативний: `cartoon, anime, chibi, pixel art, flat colors, bright saturated, cel shading, modern, sci-fi, text, watermark, snow, pine, blossoms, ground plane`
  4. Кущі (`vale/bush_0..1`):
     - позитивний: `low round thicket bush, olive and ochre foliage, a few dry twigs, single isolated object, isolated on solid magenta background, dark gothic fantasy, pre-rendered 2D sprite, painterly oil illustration, muted earthy palette, dramatic soft lighting, isometric 30 degree view, highly detailed, grim atmosphere`
     - негативний: `cartoon, anime, chibi, pixel art, flat colors, bright saturated, cel shading, modern, sci-fi, text, watermark, flowers, berries, ground plane`
  5. Вода (`vale/water_0..2`):
     - позитивний: `flat irregular patch of still pond water seen from above at an angle, deep teal-blue center fading to muddy bank with reeds, soft ragged edges, isolated on solid magenta background, dark gothic fantasy, pre-rendered 2D sprite, painterly oil illustration, muted earthy palette, dramatic soft lighting, isometric 30 degree view, highly detailed, grim atmosphere`
     - негативний: `cartoon, anime, chibi, pixel art, flat colors, bright saturated, cel shading, modern, sci-fi, text, watermark, waves, waterfall, boats, reflections of sky, hard edges`
  6. Портал (`portal/portal`, additive):
     - позитивний: `upright oval rift of cold pale teal spectral light, swirling mist vortex inside, charred ember sparks and drifting ash around the edges, magic gateway, black background, dark gothic fantasy, pre-rendered 2D sprite, painterly oil illustration, muted earthy palette, dramatic soft lighting, isometric 30 degree view, highly detailed, grim atmosphere`
     - негативний: `cartoon, anime, chibi, pixel art, flat colors, bright saturated, cel shading, modern, sci-fi, text, watermark, frame, door, character, rainbow, lens flare`
  7. Кам'яне коло (`portal/circle`):
     - позитивний: `flat circular plaza of cracked ancient flagstones with carved runes, ring of low weathered standing stones around the edge, moss in the cracks, ground decal, isolated on solid magenta background, dark gothic fantasy, pre-rendered 2D sprite, painterly oil illustration, muted earthy palette, dramatic soft lighting, isometric 30 degree view, highly detailed, grim atmosphere`
     - негативний: `cartoon, anime, chibi, pixel art, flat colors, bright saturated, cel shading, modern, sci-fi, text, watermark, glowing, tall pillars, roof, characters`
  8. Камінь шляху (`portal/waystone`):
     - позитивний: `solitary weathered stone obelisk covered in lichen, carved rune faintly glowing cold teal, old bones and melted candle stubs at its base, single isolated object, isolated on solid magenta background, dark gothic fantasy, pre-rendered 2D sprite, painterly oil illustration, muted earthy palette, dramatic soft lighting, isometric 30 degree view, highly detailed, grim atmosphere`
     - негативний: `cartoon, anime, chibi, pixel art, flat colors, bright saturated, cel shading, modern, sci-fi, text, watermark, statue, skull face, ground plane`
  9. Іконка (`ui/icon_portal`):
     - позитивний: `small emblem icon of an upright oval of pale teal light inside a tarnished forged bronze ring, flat front view, isolated on solid magenta background, dark gothic fantasy, painterly oil illustration, muted earthy palette, dramatic soft lighting, highly detailed`
     - негативний: `cartoon, anime, pixel art, flat colors, bright saturated, cel shading, modern, sci-fi, text, letters, watermark, perspective, gems`

- До появи арту `vale` може тимчасово посилатися на текстури `snow` з оливковим відтінком, а портал,
  коло й камінь малюються Pixi Graphics. Механіка від ассетів не залежить.

## Поза скоупом

- NPC, торговці, будівлі, скриня, цілитель (є лише зарезервовані ділянки `N`).
- Мережа вейпоінтів, кілька актів і міст, вибір точки призначення.
- Сувої й книга порталів, ціна порталу.
- Збереження стану Пустки, відкритого порталу й локації між сесіями.
- Непрохідний декор (кістки, паркани, руїни, трава-купини), анімована вода, день і ніч.
- Звук каналу й переходу, заборона порталу в боях з босами, мультиплеєрні портали.
- Tiled-лоадер (окрема задача віхи §7.1).

## Відкриті питання

1. **Що перериває каст.**
   - А: шкода й будь-який наказ. Рекомендовано: портал не стає миттєвою кнопкою порятунку (D3/D4).
   - Б: лише наказ, шкода не перериває: класичний «чикен-ТП» з D2.
2. **Як герой потрапляє в місто після каналу.**
   - А: переноситься автоматично, у Пустці лишається портал повернення (D3/D4). Рекомендовано: менше кліків.
   - Б: з'являється портал, у який треба зайти кліком (D2).
3. **Пустка, поки герой у місті.**
   - А: заморожена. Рекомендовано: просто, нічого не змінюється без героя.
   - Б: живе далі (монстри ходять, лут лежить).
4. **Лікування в місті.**
   - А: повне лікування при вході в місто. Рекомендовано: тимчасова заміна цілителя.
   - Б: без лікування (чекати цілителя-NPC).
5. **Смерть і старт.**
   - А: воскресіння й старт гри в місті. Рекомендовано: як у всій серії Diablo.
   - Б: воскресіння в Пустці на точці старту, як зараз; місто лише через портал.
6. **Формат карти міста.**
   - А: ASCII-рядки в `maps.json` з легендою. Рекомендовано: Tiled-лоадера ще немає, а формат такий самий,
     як у `testMap.ts`.
   - Б: одразу робити Tiled-лоадер і малювати місто в Tiled.
7. **Вода.**
   - А: набір перешкод `water` із пласких плям на тайл. Рекомендовано: працює на наявному рушії біомів.
   - Б: один великий заздалегідь намальований спрайт ставка як декаль (гарніше, але потрібен новий шар карти).
8. **Медальйон порталу.**
   - А: новий медальйон біля мінікарти, симетрично до «Великої карти». Рекомендовано: поруч із навігацією.
   - Б: без медальйона, лише хоткей T.
