# Swapping in final art and sound

Everything in the scene is drawn in code (`assets/art.ts`) until you give it a file.

## Replace a picture

1. Put the image in `client/scene/assets/files/`, for example `crate-body.png`.
2. List it in `assets/manifest.ts`:

```ts
import crateBody from './files/crate-body.png';

export const REPLACEMENTS = { 'crate.body': crateBody };
```

No scene code changes. If the file fails to load, the drawn version is used.

- **Size** is in world units, not pixels. Export at 3 to 4 times that size, with the same proportions: `crate.body` is 68 x 72, so 272 x 288 px is ideal.
- **Anchor** is the point that sits on the scene position, measured from the top left in the same units. For things standing on the dock it is the middle of their footprint. Keep it in the same place in your image.
- **Tinted** assets are multiplied by the player's colour. Draw them in white and greys. `fx.*` assets are mostly tinted too.
- Ground tiles are 64 x 32 (2:1 isometric) with 1 unit of overlap on each side to hide seams.
- Light comes from warm lanterns; faces looking down-left are lighter than faces looking down-right.
- PNG, WebP and SVG all work. Use transparent backgrounds.

## Replace a sound

Give the name a URL in `SOUND_FILES` in `sound.ts`. Names: `ambience` (loops), `slide`, `rattle`, `creak`, `pop`, `honest`, `alarm`, `coins`, `bell`, `spark`, `steps`, `gate`, `fanfare`.

## All assets

| Name | Size | Anchor | Notes |
|---|---|---|---|
| `ground.plank.a` | 66 x 34 | 33, 17 | Dock surface |
| `ground.plank.b` | 66 x 34 | 33, 17 | Dock surface |
| `ground.plank.c` | 66 x 34 | 33, 17 | Dock surface |
| `ground.stone.a` | 66 x 34 | 33, 17 | Dock surface |
| `ground.stone.b` | 66 x 34 | 33, 17 | Dock surface |
| `ground.mark` | 82 x 46 | 41, 23 | Dock surface |
| `quay.left` | 35 x 68 | 1, 2 | Dock wall above the water |
| `quay.right` | 35 x 68 | 1, 18 | Dock wall above the water |
| `building.shed.a` | 273.2 x 247.6 | 136.6, 178.8 | Scenery |
| `building.shed.b` | 234.8 x 238.4 | 117.4, 179.2 | Scenery |
| `building.crane` | 150 x 215 | 34, 195 | Scenery |
| `ship.cargo` | 430 x 340 | 190, 220 | Scenery |
| `ship.boat` | 110 x 90 | 55, 58 | Scenery |
| `prop.lantern` | 40 x 74 | 14, 68 | Scenery |
| `prop.barrel` | 34 x 42 | 17, 33 | Scenery |
| `prop.sacks` | 62 x 42 | 31, 30 | Scenery |
| `prop.rope` | 34 x 26 | 17, 18 | Scenery |
| `prop.bollard` | 22 x 28 | 11, 21 | Scenery |
| `gate.pillar` | 40 x 120 | 20, 105 | Customs |
| `gate.front` | 130 x 175 | 24, 145 | Customs |
| `gate.booth` | 66 x 112 | 33, 88 | Customs |
| `gate.desk` | 66 x 66 | 33, 42 | Customs |
| `gate.barrier` | 96 x 60 | 10, 48 | Rotates around its anchor |
| `gate.gangway` | 130 x 90 | 65, 45 | Customs |
| `stall.base` | 100 x 134 | 50, 106 | Market stall |
| `stall.canopy` | 112 x 134 | 56, 116 | Tinted with the player colour: draw in greys |
| `stall.sign` | 32 x 32 | 16, 16 | Tinted with the player colour |
| `char.coat` | 40 x 46 | 20, 40 | Tinted with the player colour: draw in greys |
| `char.head` | 40 x 56 | 20, 52 | Character part, all stacked on one foot point |
| `char.hat.0` | 44 x 40 | 22, 70 | Character part, all stacked on one foot point |
| `char.hat.1` | 44 x 40 | 22, 70 | Character part, all stacked on one foot point |
| `char.hat.2` | 44 x 40 | 22, 70 | Character part, all stacked on one foot point |
| `char.hat.3` | 44 x 40 | 22, 70 | Character part, all stacked on one foot point |
| `char.hat.4` | 44 x 40 | 22, 70 | Character part, all stacked on one foot point |
| `char.hat.5` | 44 x 40 | 22, 70 | Character part, all stacked on one foot point |
| `char.uniform` | 40 x 46 | 20, 40 | Character part, all stacked on one foot point |
| `char.hat.officer` | 44 x 40 | 22, 70 | Character part, all stacked on one foot point |
| `crate.body` | 68 x 72 | 34, 50 | Open-topped: the inside must be visible |
| `crate.lid` | 74 x 50 | 37, 27 | Sits 32 units above the crate anchor |
| `good.tea` | 48 x 48 | 24, 24 | Goods icon, used in the scene and on tags |
| `good.cloth` | 48 x 48 | 24, 24 | Goods icon, used in the scene and on tags |
| `good.spice` | 48 x 48 | 24, 24 | Goods icon, used in the scene and on tags |
| `good.gems` | 48 x 48 | 24, 24 | Goods icon, used in the scene and on tags |
| `good.relics` | 48 x 48 | 24, 24 | Goods icon, used in the scene and on tags |
| `badge.circle` | 24 x 24 | 12, 12 | Player shape, tinted |
| `badge.square` | 24 x 24 | 12, 12 | Player shape, tinted |
| `badge.triangle` | 24 x 24 | 12, 12 | Player shape, tinted |
| `badge.diamond` | 24 x 24 | 12, 12 | Player shape, tinted |
| `badge.star` | 24 x 24 | 12, 12 | Player shape, tinted |
| `badge.hexagon` | 24 x 24 | 12, 12 | Player shape, tinted |
| `mark.honest` | 44 x 44 | 22, 22 | Marker |
| `mark.smuggled` | 44 x 44 | 22, 22 | Marker |
| `mark.ready` | 44 x 44 | 22, 22 | Marker |
| `mark.officer` | 32 x 24 | 16, 12 | Officer icon on name labels |
| `mark.pick` | 96 x 54 | 48, 27 | Marker |
| `mark.seized` | 52 x 52 | 26, 26 | Marker |
| `mark.crown` | 34 x 28 | 17, 24 | Marker |
| `fx.coin` | 22 x 22 | 11, 11 | Effect, usually tinted |
| `fx.glow` | 128 x 128 | 64, 64 | Effect, usually tinted |
| `fx.pool` | 128 x 128 | 64, 64 | Effect, usually tinted |
| `fx.shadow` | 64 x 64 | 32, 32 | Effect, usually tinted |
| `fx.rays` | 240 x 240 | 120, 120 | Effect, usually tinted |
| `fx.beams` | 240 x 240 | 120, 120 | Effect, usually tinted |
| `fx.puff` | 28 x 28 | 14, 14 | Effect, usually tinted |
| `fx.spark` | 24 x 24 | 12, 12 | Effect, usually tinted |
| `fx.glint` | 46 x 8 | 23, 4 | Effect, usually tinted |
| `fx.chip` | 8 x 5 | 4, 2.5 | Effect, usually tinted |
| `fx.white` | 8 x 8 | 4, 4 | Effect, usually tinted |
| `sky.water` | 16 x 256 | 0, 0 | Stretched over the whole view |
| `sky.vignette` | 256 x 256 | 0, 0 | Stretched over the whole view |
