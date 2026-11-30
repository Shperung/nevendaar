# Глобальна карта, біоми й генерація локацій — геймдизайн

## Ідея

Вікно глобальної карти на Tab (і медальйон «Велика карта» на панелі), як у Diablo 4: умовні позначки
локацій, відкриті й невідкриті. Кожна бойова локація — окремий світ, у який переходять, як у Diablo.
Бойові карти більше не беруться з `src/map/testMap.ts`, а генеруються процедурно з сіда за шаблонами
«структур ландшафту». Світ складається з чотирьох ландшафтів, кожен прив'язаний до фракції-архетипу:
сніжний (гноми), пекельний (демони), літній (імперія) і мертвий (нежить).

## Як це в серії Diablo

- **D1**: 16 рівнів у 4 тайлсетах, генеруються заново на кожну нову гру. Алгоритм будує кімнати й коридори,
  у які вставляються заготовлені вручну квестові кімнати. Тайлсет змінюється кожні 4 рівні: так видно,
  що ти просуваєшся глибше. Карта — оверлей-автокарта на Tab, лише розвідані стіни.
- **D2**: кожен акт — свій біом (степ, пустеля, джунглі, пекло, сніг) і ланцюжок зон із фіксованим
  порядком. Відкриті зони складаються з пресетів-фрагментів тайлсету акту, зшитих у сітку. Розкладка нова
  в кожній новій грі. **Вейпоінти** активуються дотиком і зберігаються за персонажем. Мережа відкривається
  кліком по вейпоінту: список зон акту, клікабельні лише активовані. Карта — оверлей на Tab.
  Вдале: «світ перегенерований, а прогрес мережі зберігається», плюс зміна біому як нагорода за прогрес.
  Невдале: куди веде дорога, не видно до самого переходу.
- **D3**: підземелля збираються з чанків, у яких на краях є «з'єднувачі». Відкриті зони здебільшого
  статичні. Акти теж розділені біомами. Телепорт до вейпоінту — з карти будь-де. Чанки повторюються впізнавано.
- **D4**: безшовний ручний світ із 5+ регіонами різних біомів, у кожного свій колір і настрій. Карта світу
  (M; Tab — оверлей локальної карти): регіони, піни, туман нерозвіданого. Вейпоінт активується, коли
  пройдеш поруч, телепорт — з карти будь-де з каналом. Карту хвалять як хаб, світ критикують як передбачуваний.
- **Immortal**: карта зон як у D4, перехід через карту, автошлях.

**Висновки.**

- Беремо:
  - **з D4** — вікно карти світу з пінами, станом відкритості, регіонами різного кольору;
  - **з D2** — ланцюжок зон, де біом змінюється з глибиною, нова розкладка на кожен забіг (сід),
    збереження активованих вейпоінтів, подорож лише від Каменя шляху (аварійний вихід уже дає портал T);
  - **з D1/D2** — один набір правил генерації на всі біоми: біом змінює лише те, як виглядають тайли;
  - **з D4** — активацію Каменя, коли герой просто підійде.
- Відкидаємо: безшовний світ (дорого, не реграбельно), телепорт з карти будь-де (дублює портал T),
  акти, фракційні монстри й механіки, кастомні піни, автошлях.

## Як це працює в Nevendaar

### Біоми й фракції

Фракція в цій фічі — лише тематична прив'язка біому: підпис регіону на карті світу й колір регіону.
Монстри скрізь ті самі (`monsters.json`), фракційні юніти поза скоупом.

| Біом (id)        | Фракція-архетип (робоча назва) | Колір регіону           | Ґрунт і настрій                                                 |
| ---------------- | ------------------------------ | ----------------------- | --------------------------------------------------------------- |
| `snow` (є)       | гноми — «Кам'яні Клани»        | холодний сіро-блакитний | сніг, сіро-блакитні тіні, крижаний вітер                        |
| `vale` → літо    | імперія — «Сонячна Корона»     | приглушене золото       | соковита трава, ялини, ґрунтові дороги, осінній степ на краях   |
| `blight` (новий) | нежить — «Тихий Двір»          | хворобливо-зелений      | сіро-бура мертва земля, пил, сухі дерева, зелені примарні вогні |
| `cinder` (новий) | демони — «Легіон Попелу»       | кров'яно-червоний       | чорний базальт, розпечена червона земля, лава, кристали         |

**Літній біом = еволюція `vale`** (рекомендація). У `vale` вже є трава, скелі, дерева з кущами й вода,
тож бракує лише ялин, валунів, руїн і плям степу. На ньому стоїть і місто. Окремий `summer` — у відкритих питаннях.

### Ролі тайлів (спільні для всіх біомів)

Генератор і структури оперують **ролями**, а не текстурами. Кожен біом у `biomes.json` дає свій набір
спрайтів на кожну роль, тож один шаблон працює в будь-якому біомі:

| Роль                     | `snow`                                 | `vale` (літо)                    | `blight`                  | `cinder`                                 |
| ------------------------ | -------------------------------------- | -------------------------------- | ------------------------- | ---------------------------------------- |
| `rocks` (масиви)         | засніжені скелі (є)                    | зубчасті скелі (є `crag`)        | сірі гострі шпилі         | чорні загострені обсидіанові скелі       |
| `stones` (валуни)        | ті самі скелі, менші (без нового арту) | обкатані валуни в моху           | сірі кам'яні брили        | брили базальту                           |
| `forest`                 | засніжені ялини (є)                    | листяні дерева, кущі (є) + ялини | сухі безлисті дерева      | обвуглені колючі дерева                  |
| `water` (рідина)         | крига з тріщинами                      | вода з берегом (є)               | чорне болото              | лава                                     |
| `ruins`                  | уламки кам'яних мурів                  | руїни-камені, покинуті хатини    | уламки склепів            | уламки чорних готичних фортець із шипами |
| `accent` (знак біому)    | —                                      | —                                | зелені примарні обеліски  | світні червоні кристали                  |
| `graves` (лише `blight`) | —                                      | —                                | надгробки, похилені стели | —                                        |

- `water` скрізь непрохідна: крига в цьому зрізі — теж перешкода (полонки), ковзання поза скоупом.
- Якщо в біомі немає набору для ролі, структура з цією роллю в ньому **не ставиться** (`data:check` попереджає).

**Плями ґрунту (`patches`)** — прохідні декалі поверх ґрунту, розсипані шумом. Без них ґрунт виглядає порожнім:

- `vale`: плями витоптаної землі, острівці осіннього охряного степу;
- `blight`: попелясто-бліді плями кісткового пилу;
- `cinder`: острівці сухої оливково-попелястої трави й розжарені тріщини;
- `snow`: плями оголеного каменю крізь сніг.

### Світ: склад і розміщення біомів

Два варіанти:

- **А. Місто + 4 бойові зони в ланцюжку, по одній на біом, глибина 1–4 (рекомендовано).** Біом змінюється
  з глибиною, як акти в D2. На карті світу кожна зона лежить у своєму кольоровому регіоні.
  Кожен біом і шаблон перевіряється рівно один раз, контенту мінімум.
- **Б. Регіони-хаби.** Місто в центрі, від нього чотири регіони, у кожному 2 зони (8 зон). Камінь міста
  веде на вхід будь-якого відкритого регіону. Це ближче до D4, але вдвічі більше зон і потрібен баланс
  кількох паралельних маршрутів.

Склад за варіантом А:

| id        | Назва          | Біом     | Глибина | Шаблон                    | Позиція на карті          |
| --------- | -------------- | -------- | ------- | ------------------------- | ------------------------- |
| `town`    | Притулок       | `vale`   | —       | ASCII (як зараз)          | південний захід           |
| `heath`   | Вересовий Діл  | `vale`   | 1       | `valley` (річка)          | захід, біля міста         |
| `wilds`   | Пустка         | `snow`   | 2       | `field`                   | північ, плато             |
| `barrows` | Тлінні Кургани | `blight` | 3       | `field`                   | схід                      |
| `cinders` | Згарище        | `cinder` | 4       | `valley` (лавовий розлом) | південний схід, за горами |

- **Глибина** замінює константу `DEPTH`: її показує табличка на панелі, вона ж іде в
  `ilvl = рівень монстра + глибина − 1`. Склад монстрів задає локація (`monsters` у `maps.json`).
- Пустка зсувається з глибини 1 на 2: першою зоною біля міста стає літня, у біомі міста.
- Кожна локація — окремий bitECS-світ. Бойові генеруються ліниво при першому вході в забігу й живуть до
  кінця забігу, неактивні заморожені.

### Камінь шляху й Прохід

- **Камінь шляху** стоїть біля входу в кожну локацію. Він **активується**, коли герой уперше підійде до
  сусіднього тайла: руна спалахує, у `FindLog` з'являється «Камінь шляху пробуджено: Пустка». Активація =
  локація **відкрита** на карті.
- Клік по активному Каменю відкриває карту світу **в режимі подорожі**. Клік по іншому активованому піну —
  fade, і герой опиняється біля Каменя цієї локації.
- **Прохід** — ворота на дальньому краю бойової зони. Ведуть до Каменя наступної зони ланцюжка, у тій
  на вході стоїть парний Прохід назад. До нової зони треба один раз дійти пішки (D2).
- Вересовий Діл активований з початку. Решта невідкриті, доки герой не дійде до них Проходом.
- Активовані Камені зберігаються між сесіями (`Storage`), розкладка зон із новим сідом нова.

### Вікно карти світу

- **Tab** або медальйон «Велика карта»: відкрити/закрити. Закривають також Esc і хрестик. Tab ігнорується,
  коли відкрите інше вікно. Режим перегляду: піни не клікабельні, внизу «Подорожувати можна від Каменя шляху».
- Режим подорожі (клік по Каменю): заголовок «Камінь шляху», активовані піни підсвічені й клікабельні.
- Нативний `<dialog>`, гра без паузи: монстри можуть бити героя, поки він обирає маршрут.
- **Регіони**: картина світу поділена на 4 краї. Над кожним — підпис фракції («Кам'яні Клани» тощо) і
  легкий тон кольору регіону. Невідкритий регіон притлумлений туманом, без підпису.
- **Піни** (`pin` у `maps.json`, частки розміру картини):
  - _поточна локація_ — пульсуюче кільце;
  - _місто_ — вежа, завжди відкрите;
  - _відкрита зона_ — обеліск із руною кольору регіону, підпис «Назва · Глибина N»;
  - _невідкрита_ — тьмяний силует із «?», «Невідома земля», підказка «Шлях лежить через <попередня зона>»;
  - _відкритий портал_ — маленький бірюзовий овал біля піна зони з порталом повернення.
- **Дороги** між пінами: до відкритих суцільні, до невідкритих — пунктир у тумані.

### Генерація бойової локації

Вхід: `seed = hash(runSeed, locationId)` + шаблон з `terrain.json` + біом локації. Вихід — `GameMap`
(`grid` + `sets` + декалі `patches`) і точки `entrance` (Камінь), `exit` / `back` (Проходи).
Той самий сід дає ту саму карту.

Два підходи:

- **А. «Поле + структури» (рекомендовано)**. Відкрита рівнина в рамці скель, на яку за вагами штампуються
  структури-шаблони. Природно для відкритих біомів, мало даних, різноманітність дають позиції, повороти й шум.
- **Б. «Чанки з з'єднувачами» (D3/D2)**. Сітка ручних чанків 16×16 з відкритими сторонами, які генератор
  підбирає за збігом входів. Більше контролю, але потрібні десятки шаблонів на кожен біом, а тепер біомів
  чотири. Пасує підземеллям (§7.7), відкладаємо.

**Алгоритм А:**

1. **Рамка.** Периметр — смуга ролі `rocks` товщиною `border.size`. Внутрішній край «хвилюється» на
   ±`border.wobble` за 1D-шумом.
2. **Вхід і вихід.** `entrance` — біля середини сторони `entry`, `exit` — біля протилежної.
3. **Дорога.** Ламана через 3–5 контрольних точок, зсунутих убік до `road.wiggle`, шириною `road.width`.
   Дорога й кола радіуса 4 навколо воріт **зарезервовані**, і структури їх не займуть.
4. **Річка/розлом** (`rivers`): ламана від краю до краю поперек дороги, роль `water`. На перетині з дорогою
   лишається брід. У `cinder` це лавовий розлом, у `snow` — замерзлий потік, у `blight` — болотяний рів.
5. **Структури.** Спершу записи шаблону, потім **акценти біому** (`accents` у `terrain.json`). Кожна —
   `count` штук, випадкова позиція, поворот 0/90/180/270, дзеркало. Позиція не має зачіпати резерв та інші
   структури (відступ 1). До 30 спроб, далі пропуск.
6. **Розсип.** Вільні тайли стають поодинокими перешкодами з імовірністю `scatter.density` × 2D-шум
   (купками), роль за `scatter.roles`. Тим самим шумом, але з порогом `scatter.patches`, ставляться декалі `patches`.
7. **Зв'язність.** Флуд-філ від входу, недосяжні кишені стають перешкодами. Якщо частка прохідних
   поза `walkable: [min, max]`, генеруємо з `seed + 1` (до 5 спроб).
8. **Монстри.** Зграй = прохідні × `packs.per1000` / 1000 (`floorPacks`). Структури з міткою `lair`
   отримують зграю розміру `maxSize` у центрі.

**Структури** (ASCII-штампи; легенда: символ → роль, `.` — примусова підлога, пробіл — не чіпати,
`chance` — імовірність перешкоди для рваних країв):

| id              | Що це                                                                        | Ролі              | Де                                  |
| --------------- | ---------------------------------------------------------------------------- | ----------------- | ----------------------------------- |
| `grove`         | гай: щільне ядро, рідкий край (у `blight` — мертвий ліс)                     | `forest`          | усі                                 |
| `crag`          | скельний масив із розщелиною                                                 | `rocks`           | усі                                 |
| `peaks`         | великий хребет із 3–4 піків, вузький перевал                                 | `rocks`           | усі (найчастіше в `snow`, `cinder`) |
| `boulders`      | розсип 3–5 валунів                                                           | `stones`          | усі                                 |
| `pond`          | водойма з камінням по березі: ставок / крижане озеро / болото / лавове озеро | `water`, `stones` | усі                                 |
| `ruins`         | квадрат зруйнованих стін із проломами                                        | `ruins`           | усі                                 |
| `clearing`      | галявина з рідким кільцем дерев, `lair`                                      | `forest`          | усі                                 |
| `crystal_field` | поле кристалів навколо тріщини лави                                          | `accent`, `water` | акцент `cinder`                     |
| `obelisk_ring`  | коло з 5–6 примарних обелісків, у центрі підлога, `lair`                     | `accent`          | акцент `blight`                     |
| `graveyard`     | ряди надгробків у рваній огорожі з руїн                                      | `graves`, `ruins` | акцент `blight`                     |
| `hamlet`        | 2–3 покинуті хатини навколо подвір'я                                         | `ruins`, `forest` | акцент `vale`                       |

Специфіку біому дають ролі (той самий `pond` — лава в `cinder`), шаблон зони від біому не залежить.

### Перехід і стан

- Камінь або Прохід → подія `Events` → `resolveTravel` → `syncHero` → fade. Ціль — вибрана на карті
  локація або `exit.to` / `back.to` Проходу (замість єдиного `waystone.to`).
- Портал T працює з будь-якої бойової зони. Пара пам'ятає локацію свого кінця, і портал міста веде туди.
- Смерть — воскресіння в місті. Старт і перезавантаження — у місті. Зони не зберігаються, лише активовані Камені.

### Крайові випадки

- Камінь активується на підході, тож неактивований Камінь клікнути неможливо.
- Ціль — поточна локація: пін не клікабельний.
- Tab під час каналу порталу відкриває карту, але канал не перериває.
- Біом без ролі зі штампа: структура пропускається. Якщо пропущено все, лишається рівнина з розсипом
  і дорогою — валідна, але `data:check` попереджає.
- Ворота не потрапляють у кишеню, бо резерв дороги ставиться раніше за все інше.

## Дані

`biomes.json` — ролі як набори перешкод, плюс `patches` і `faction`. Приклад нового біому:

```json
"cinder": {
  "faction": { "name": "Легіон Попелу", "color": "#8a2a1e" },
  "ground": { "texture": "cinder/ground.jpg", "tint": "#ffffff" },
  "obstacles": {
    "rocks":  [{ "texture": "cinder/spire_0.png", "width": 180, "anchorY": 0.92 }, "... spire_1..3"],
    "stones": [{ "texture": "cinder/basalt_0.png", "width": 100, "anchorY": 0.9 }, "... basalt_1"],
    "forest": [{ "texture": "cinder/charred_0.png", "width": 120, "anchorY": 0.95 }, "... charred_1..2"],
    "water":  [{ "texture": "cinder/lava_0.png", "width": 150, "anchorY": 0.5 }, "... lava_1..2"],
    "ruins":  [{ "texture": "cinder/keep_0.png", "width": 190, "anchorY": 0.92 }, "... keep_1..3"],
    "accent": [{ "texture": "cinder/crystal_0.png", "width": 90, "anchorY": 0.9 }, "... crystal_1..2"]
  },
  "patches": [{ "texture": "cinder/patch_0.png", "width": 200 }, "... patch_1..2"]
}
```

- `vale`: додати `faction`, `stones` (`boulder_0..2`), ялини `spruce_0..1` у `forest`, `ruins`
  (`ruin_0..1`, `hut_0..1`), `patches` (`patch_dirt`, `patch_steppe_0..1`).
- `snow`: додати `faction`, `stones` (ті самі `rock_*`, `width` ~90), `water` (`ice_0..2`),
  `ruins` (`ruin_0..2`), `patches` (`patch_stone_0..1`).
- `blight`: `rocks`, `stones`, `forest` (`deadtree_0..3`), `water` (`bog_0..2`), `ruins` (`crypt_0..2`),
  `accent` (`obelisk_0..2`), `graves` (`grave_0..3`), `patches`.

`maps.json` — нові поля локацій (місто додає лише `pin`):

```json
"barrows": {
  "name": "Тлінні Кургани",
  "biome": "blight",
  "safe": false,
  "depth": 3,
  "gen": "field",
  "monsters": ["skeleton", "zombie", "necro_warrior"],
  "exit": { "to": "cinders" },
  "back": { "to": "wilds" },
  "pin": { "x": 0.74, "y": 0.38 }
}
```

`heath` має `"unlocked": true` і без `back` (з міста — Каменем).

Новий `terrain.json` — шаблони (незалежні від біому), структури й акценти біомів:

```json
{
  "templates": {
    "field": {
      "size": { "w": 128, "h": 96 },
      "entry": "W",
      "border": { "size": 3, "wobble": 2 },
      "road": { "width": 3, "wiggle": 12 },
      "rivers": [],
      "structures": [
        { "id": "peaks", "count": [1, 2] },
        { "id": "crag", "count": [3, 5] },
        { "id": "pond", "count": [1, 2] },
        { "id": "ruins", "count": [1, 2] },
        { "id": "boulders", "count": [6, 10] },
        { "id": "clearing", "count": [2, 3] }
      ],
      "scatter": { "density": 0.06, "roles": { "rocks": 2, "forest": 1 }, "patches": 0.1 },
      "walkable": [0.55, 0.8],
      "packs": { "per1000": 6 }
    },
    "valley": {
      "size": { "w": 112, "h": 112 },
      "entry": "S",
      "border": { "size": 4, "wobble": 3 },
      "road": { "width": 3, "wiggle": 16 },
      "rivers": [{ "width": 2 }],
      "structures": [
        { "id": "grove", "count": [5, 8] },
        { "id": "pond", "count": [1, 2] },
        { "id": "boulders", "count": [4, 8] },
        { "id": "ruins", "count": [1, 1] },
        { "id": "clearing", "count": [2, 4] }
      ],
      "scatter": { "density": 0.08, "roles": { "forest": 3, "stones": 1 }, "patches": 0.15 },
      "walkable": [0.5, 0.75],
      "packs": { "per1000": 7 }
    }
  },
  "accents": {
    "vale": [{ "id": "hamlet", "count": [1, 1] }],
    "blight": [
      { "id": "obelisk_ring", "count": [1, 2] },
      { "id": "graveyard", "count": [1, 2] }
    ],
    "cinder": [{ "id": "crystal_field", "count": [2, 4] }]
  },
  "structures": {
    "obelisk_ring": {
      "tags": ["lair"],
      "legend": { "A": "accent", ".": "floor" },
      "rows": ["  A.A  ", " ..... ", "A.....A", " ..... ", "  A.A  "]
    },
    "ruins": {
      "legend": { "#": "ruins", "r": { "role": "ruins", "chance": 0.5 }, ".": "floor" },
      "rows": ["##r# ##", "#.....r", "r.....#", " ..... ", "#.....#", "##r#r##"]
    }
  }
}
```

`testMap.ts`, `TEST_MAP_SPAWN` і константа `DEPTH` прибираються. Нові поля й `terrain.json` треба додати до схем `data:check`.

## Що бачить гравець

- **Tab** — поверх гри відкривається картина світу в кованій рамці, поділена на чотири кольорові краї
  з підписами фракцій. На ній піни й дороги, легенда внизу. Placeholder: темний прямокутник,
  чотири напівпрозорі кольорові плями-регіони, кружечки-піни, лінії.
- **Камінь шляху**: на підході руна спалахує, у `FindLog` — «Камінь шляху пробуджено». Клік відкриває карту.
- **Прохід**: напівзруйнована арка на краю карти, підказка «Прохід: Тлінні Кургани» / «Прохід: Невідома земля».
- **Зміна біому**: кожна нова глибина — новий ландшафт. Fade із назвою зони в `FindLog`.
- **Мінікарта** показує Камінь і Прохід крапками. **Табличка глибини** показує глибину зони, «—» у місті.

## Візуал і ассети

### Арт-дирекшен

Усі біоми — пререндерені мальовані спрайти в ракурсі 30°, приглушена землиста палітра. Насичені лише
«знаки біому»: лава й кристали в `cinder`, примарна зелень у `blight`. Перешкоди одного біому мають
спільне джерело світла (зверху-зліва) і однакову висоту горизонту.

- **`vale` (літо, «Сонячна Корона»)**: соковита, але не кислотна оливково-смарагдова трава, темні ялини,
  обкатані валуни в моху, руїни з тесаного світлого каменю, покинуті фахверкові хатини з просілими дахами.
  Плями степу — охра й іржа, як осінь на краю.
- **`snow` («Кам'яні Клани»)**: є ґрунт, скелі, ялини. Додаються крижані плями з синіми тріщинами й
  уламки масивних приземкуватих кам'яних мурів із рубленими рунами (гірська фортечна архітектура).
- **`blight` («Тихий Двір»)**: сіро-бура потріскана земля з пилом, кривенькі сухі безлисті дерева,
  сірі гострі скелі. Чорне болото з мертвим очеретом, уламки склепів. Акцент — високі темні обеліски з
  холодним зеленим вогнем на вершині. Надгробки похилені, з лишайником.
- **`cinder` («Легіон Попелу»)**: майже чорний базальт із жилами розпеченої червоно-помаранчевої землі,
  чорні загострені скелі-шпилі, обвуглені колючі дерева. Лава в'язка, з кіркою. Уламки чорних готичних
  фортець із шипами й стрілчастими вікнами, у яких жевріє червоне. Акцент — кластери кристалів, що світяться
  кров'яно-червоним. Острівці сухої попелясто-оливкової трави.
- **Картина світу**: чотири краї на одному полотні — зелена долина з поселенням на південному заході, сніжне
  плато на півночі, сіра мертва земля на сході, чорно-червоне вулканічне згарище на південному сході за гірським
  хребтом. Краї тонуть у тумані, написів немає.

### Фон для вирізання (`tools/keyCutout.ts`)

- `green` — для червоних, сірих, чорних і білих об'єктів (скелі, лава, кристали, сухі дерева, руїни, крига).
- `magenta` — для зелених об'єктів (трава, ялини, листяні дерева, зелені обеліски, плями степу з травою).
- Якщо генератор дав «брудний» фон — `sampled`.
- Ґрунти — без фону, далі `tools/seamless.ts`.

### Промпти

До кожного позитивного промпту додається базовий хвіст: `dark gothic fantasy, pre-rendered 2D sprite,
painterly oil illustration, muted earthy palette, dramatic soft lighting, isometric 30 degree view, highly
detailed, grim atmosphere`. Для ґрунтів — без `pre-rendered 2D sprite` та `isometric 30 degree view`.
До кожного негативного — базовий: `cartoon, anime, chibi, pixel art, flat colors, bright saturated, cel
shading, modern, sci-fi, text, watermark`. Для об'єктів на фоні до негативного додати `ground plane,
characters`. Нижче — лише специфічна частина.

**Ґрунти (безшовні, `art/concepts/terrain/<biome>/ground`):**

| Біом                     | Позитивний                                                                                                                                                                  | Негативний (додатково)                                          |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `blight`                 | `seamless top-down ground texture, grey-brown dead cracked earth, dry dust, scattered tiny bone fragments and pebbles, withered grass stubble, even distribution, no paths` | `objects, trees, rocks, green grass, perspective, seams`        |
| `cinder`                 | `seamless top-down ground texture, near-black basalt ground with thin veins of glowing red-orange hot earth, ash dust, cracked crust, even distribution, no paths`          | `objects, lava lakes, rocks, perspective, seams, bright yellow` |
| `vale` (оновлення, опц.) | `seamless top-down ground texture, lush muted olive-emerald grass, tiny wildflowers, few small stones, even distribution, no paths`                                         | `objects, trees, rocks, perspective, seams, neon green`         |

**Перешкоди й декалі `vale` (`art/concepts/terrain/vale/`):**

- `spruce_0..1` (magenta): `tall dark spruce tree with dense drooping branches, deep blue-green needles, single isolated object, isolated on solid magenta background` | `snow, deciduous leaves, blossoms`.
- `boulder_0..2` (green): `rounded weathered granite boulder half covered in moss and lichen, small grass tufts at the base, single isolated object, isolated on solid green background` | `cliff, spire, snow, carved`.
- `ruin_0..1` (green): `crumbling wall of pale dressed stone with a broken round arch, fallen blocks, ivy, single isolated object, isolated on solid green background` | `intact building, roof, snow`.
- `hut_0..1` (magenta): `abandoned half-timbered cottage with a sagging broken thatched roof, boarded window, overgrown with weeds, single isolated object, isolated on solid magenta background` | `lit windows, smoke, people, fence, snow`.
- `patch_dirt`, `patch_steppe_0..1` (magenta; декаль): `flat irregular ground decal patch seen from above at an angle, trampled brown earth` / `dry ochre and rust autumn steppe grass`, `soft ragged edges, isolated on solid magenta background` | `objects, trees, hard edges, shadows`.

**`snow` (`art/concepts/terrain/snow/`):**

- `ice_0..2` (green): `flat irregular patch of frozen lake ice seen from above at an angle, pale blue-grey ice with deep blue cracks and frosted rim, soft ragged edges, isolated on solid green background` | `water waves, reflections of sky, hard edges`.
- `ruin_0..2` (green): `fragment of a massive squat stone fortress wall with heavy carved angular runes, broken battlement, snow on ledges, single isolated object, isolated on solid green background` | `gothic arch, intact building, roof`.
- `patch_stone_0..1` (green; декаль): `flat ground decal patch, grey bare stone and gravel showing through thin snow, seen from above at an angle, soft ragged edges, isolated on solid green background` | `objects, hard edges`.

**`blight` (`art/concepts/terrain/blight/`):**

- `spire_0..3` (green): `cluster of sharp ash-grey rock spires, cracked and dusty, single isolated object, isolated on solid green background` | `moss, snow, castle, warm colors`.
- `stone_0..1` (green): `jagged grey stone block, dusty, cracked, single isolated object, isolated on solid green background` | `moss, snow, carved`.
- `deadtree_0..3` (green): `gnarled leafless dead tree, twisted grey-brown bark, crooked bare branches like claws, single isolated object, isolated on solid green background` | `leaves, snow, blossoms, faces`.
- `bog_0..2` (magenta): `flat irregular patch of black stagnant swamp water seen from above at an angle, dead reeds, oily sheen, muddy grey rim, soft ragged edges, isolated on solid magenta background` | `clear water, waves, green glow, hard edges`.
- `crypt_0..2` (green): `ruined gothic crypt wall fragment with a broken pointed doorway, cracked grey stone, cobwebs, single isolated object, isolated on solid green background` | `intact building, roof, skulls faces, snow`.
- `obelisk_0..2` (magenta): `tall dark weathered stone obelisk with an eerie cold green ghostly flame burning at its tip, faint green glow on the stone, single isolated object, isolated on solid magenta background` | `statue, skull face, warm light, lens flare`.
- `grave_0..3` (green): `leaning old tombstone, cracked weathered grey stone slab with lichen, single isolated object, isolated on solid green background` | `letters, inscriptions, flowers, cross shape, fresh grave`.
- `patch_0..1` (green; декаль): `flat ground decal patch, pale ash and bone dust on dead earth, seen from above at an angle, soft ragged edges, isolated on solid green background` | `objects, skulls, hard edges`.

**`cinder` (`art/concepts/terrain/cinder/`):**

- `spire_0..3` (green): `cluster of black jagged obsidian rock spires with razor sharp points, faint red glow in the cracks, single isolated object, isolated on solid green background` | `moss, snow, grass, castle`.
- `basalt_0..1` (green): `chunk of black porous basalt rock, faint red ember glow in crevices, single isolated object, isolated on solid green background` | `moss, snow, carved`.
- `charred_0..2` (green): `charred dead thorny tree, black burnt bark with smouldering orange embers, spiky twisted branches, single isolated object, isolated on solid green background` | `leaves, snow, flames engulfing`.
- `lava_0..2` (green): `flat irregular patch of viscous molten lava seen from above at an angle, glowing orange-red with dark cooling crust plates, black basalt rim, soft ragged edges, isolated on solid green background` | `water, blue, explosion, hard edges`.
- `keep_0..3` (green): `ruined fragment of a black gothic fortress with jagged iron spikes and pointed arch windows glowing dim red inside, single isolated object, isolated on solid green background` | `intact castle, flags, people, snow`.
- `crystal_0..2` (magenta, бо об'єкт червоний): `cluster of sharp glowing blood-red crystals erupting from black rock, inner light, single isolated object, isolated on solid magenta background` | `blue crystals, gems jewelry, lens flare`. Якщо генератор лишає рожевий ореол — `sampled`.
- `patch_0..2` (magenta; декаль): `flat ground decal patch, sparse dry olive-grey ash-covered grass` / `glowing red hot cracks in black ground`, `seen from above at an angle, soft ragged edges, isolated on solid magenta background` | `objects, hard edges`.

**Карта світу й інтерфейс (`art/concepts/ui/`):**

- `worldmap/map` (`opaque`, `.jpg`): `painted bird's-eye fantasy region map as an old oil painting, four lands on one canvas: lush green valley with a small walled hamlet in the southwest, snowy plateau with squat stone ruins in the north, grey dead wasteland with leafless forests and faint green lights in the east, black volcanic land with red glowing lava rifts and dark spiked fortress ruins in the southeast behind a mountain ridge, dirt roads connecting them, edges dissolving into dark fog` | `text, letters, labels, compass rose, grid, satellite photo`.
- `worldmap/pin_town`, `pin_zone`, `pin_unknown` (magenta): `small round token icon, <dark stone watchtower | weathered stone obelisk with a faintly glowing rune | dull cracked grey stone with a carved question-like rune, no glow> inside a tarnished bronze ring, flat front view, isolated on solid magenta background` | `letters, perspective, gems`. Руна `pin_zone` біла, її колір під регіон дає код.
- `portal/passage` (green): `half-collapsed ancient stone archway of two leaning pillars and a sagging lintel with faded carved runes, dark mist between the pillars, rubble at the base, single isolated object, isolated on solid green background` | `door, glowing portal`.

### Placeholder, поки арту немає

- `biomes.json` дозволяє `tint` на варіанті перешкоди. Нові біоми спершу посилаються на наявні текстури:
  - `blight`: ґрунт `vale/ground` з тінтом `#6e665a`; `rocks`/`stones` — `snow/rock_*` з тінтом `#8a8680`;
    `forest` — `snow/tree_*` з тінтом `#5c5650`; `water` — `vale/water_*` з тінтом `#2a2a26`;
    `accent` — спрайт Каменя шляху з тінтом `#7dff9a`; `graves` і `ruins` — `rocks` менші.
  - `cinder`: ґрунт `snow/ground` з тінтом `#5a231c`; `rocks` — `snow/rock_*` з тінтом `#2a2224`;
    `forest` — `snow/tree_*` з тінтом `#3a2a24`; `water` — `vale/water_*` з тінтом `#ff6a2a`;
    `accent` — `vale/water_*` дрібні з тінтом `#d0302a`; `ruins` — `rocks`.
  - `vale`/`snow`: нові ролі (`stones`, `ruins`, `water` у снігу) — наявні `rocks`/`water` з тінтом.
  - `patches` без арту — пропускаються.
- Карта світу — CSS-градієнт, кольорові плями регіонів і кружечки-піни. Прохід — Pixi Graphics.
- Механіка від ассетів не залежить: біом без арту відрізняється тінтами й складом структур.

## Поза скоупом

- Фракційні монстри, NPC, механіки й репутація. Фракція — лише підпис і колір.
- Підземелля, генерація чанками (варіант Б), туман війни в локації — віха §7.7.
- Оверлей-автокарта (D1/D2 Tab), масштаб і перетягування карти світу, кастомні піни, автошлях.
- Телепорт з карти будь-де, масштабування монстрів за глибиною (див. відкриті питання), боси в лігвах.
- Ефекти біомів: шкода від лави, ковзання по кризі, частинки попелу/снігу, анімована лава й вогні.
- Водоспади, мости, переходи між біомами всередині однієї зони, видимі дороги на ґрунті.
- Збереження розкладки й стану зон між сесіями, Tiled-лоадер.

## Відкриті питання

1. **Літній біом.**
   - А: еволюція `vale` (додати ялини, валуни, руїни, хатини, плями степу). Рекомендовано: половина арту вже є,
     місто й перша зона — один край.
   - Б: окремий біом `summer` для зон, а `vale` лишається лише для міста.
2. **Склад світу.**
   - А: місто + 4 зони в ланцюжку, біом на кожну глибину 1–4. Рекомендовано: мінімум контенту, кожен біом
     перевіряється.
   - Б: місто-хаб + 4 регіони по 2 зони (8 зон), регіони відкриваються паралельно.
3. **Порядок біомів за глибиною.**
   - А: літо → сніг → мертвий → пекло. Рекомендовано: від рідного краю до найворожішого, пекло як фінал.
   - Б: Пустка лишається першою (глибина 1), далі літо → мертвий → пекло: менше змін у поточній грі.
4. **Масштабування монстрів за глибиною.**
   - А: поза скоупом, з глибиною росте лише `ilvl` луту. Рекомендовано: зріз мінімальний.
   - Б: простий множник HP/шкоди/XP монстрів за глибиною в `leveling.json`, щоб глибина 4 відчувалась.
5. **Фракції.**
   - А: лише підпис і колір регіону, монстри скрізь спільні. Рекомендовано: без нового арту юнітів.
   - Б: склад `monsters` зони тематично підібраний (нежить — у мертвому краї), але без нових юнітів.
6. **Звідки можна подорожувати.**
   - А: лише від Каменя шляху, Tab — перегляд. Рекомендовано (D2).
   - Б: з карти будь-де, з каналом (D3/D4).
7. **Підхід до генерації.**
   - А: «поле + структури» з ролями тайлів. Рекомендовано.
   - Б: чанки з з'єднувачами (десятки шаблонів × 4 біоми).
8. **Формат структур.**
   - А: ASCII-штампи з ролями, поворотами й `chance`. Рекомендовано.
   - Б: параметричні пензлі (`blob`, `line`, `ring`).
9. **Плями ґрунту (`patches`).**
   - А: робимо в цій фічі. Рекомендовано: без них нові біоми — однотонна заливка, не схожа на референси.
   - Б: відкласти, біоми відрізняються лише ґрунтом і перешкодами.
10. **Як відкривається нова зона.**
    - А: пішки через Прохід (D2). Рекомендовано.
    - Б: усі зони одразу з Каменя міста.
11. **Невідкриті зони на карті.**
    - А: силует «Невідома земля», регіон у тумані. Рекомендовано (D4).
    - Б: не показувати, доки не відкриєш.
12. **Сід і збереження.**
    - А: розкладка нова на кожен запуск, зберігаються лише Камені. Рекомендовано.
    - Б: зберігати `runSeed`, щоб зони відтворювались між сесіями.
