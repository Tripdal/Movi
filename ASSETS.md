# Assets

Everything in the product that we did not write ourselves, plus the art we made. Each entry needs a licence that allows
commercial use inside a web game. The in-game credits page lists what needs a credit.

## From others

| Name | Author | Source | Licence | Added | Our changes |
|---|---|---|---|---|---|
| Pose Landmarker, "full" and "lite", float16, version 1 | Google | [full](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task), [lite](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) | Apache 2.0, to be confirmed on the model card | 2026-12-26 | none |
| MediaPipe Tasks Vision 0.10.35 with WASM runtime | Google | [npm](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.35) | Apache 2.0 | 2026-12-26 | none |
| Hand Landmarker, float16, version 1 (`sha256 fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`) | Google | [file](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) | Apache 2.0, to be confirmed on the model card | 2026-12-26 | none |
| Three.js 0.188.0 | three.js authors | [npm](https://www.npmjs.com/package/three/v/0.188.0) | MIT | 2026-12-26 | none |
| Baloo 2, variable font | Ek Type | [npm](https://www.npmjs.com/package/@fontsource-variable/baloo-2) | SIL OFL 1.1 | 2026-12-26 | none |

### Surfaces and skies from Poly Haven

Licence of all of them: **CC0**. Poly Haven states on its [licence page](https://polyhaven.com/license) that all its assets
are CC0 (read on 2026-12-27). Added 2026-12-26 to 2026-12-29. Changes to all of them: made smaller, painted over by
`art/scripts/paint.py` (photo noise removed, colours pulled to our palette, tiles seamlessly), compressed.
The download script takes them from the public Poly Haven API, no login needed.

| Name | Author | Used as |
|---|---|---|
| [Bark Willow](https://polyhaven.com/a/bark_willow) | Dario Barresi, Dimitrios Savva | `bark` |
| [Cobblestone Floor 08](https://polyhaven.com/a/cobblestone_floor_08) | Rob Tuytel | `cobble` |
| [Clay Roof Tiles 02](https://polyhaven.com/a/clay_roof_tiles_02) | Amal Kumar | `rooftile` |
| [Forest Ground 01](https://polyhaven.com/a/forrest_ground_01) | Rob Tuytel | `forest`, `nightpath` |
| [Leafy Grass](https://polyhaven.com/a/leafy_grass) | Charlotte Baglioni | `grass`, `meadow`, `moss` |
| [Moon 01](https://polyhaven.com/a/moon_01) | Greg Zaal, Rico Cilliers, Jenelle van Heerden, Dario Barresi | `moon` |
| [Rock Face 03](https://polyhaven.com/a/rock_face_03) | Dario Barresi, Rico Cilliers | `rock`, `caverock`, `redrock`, `basalt` |
| [Rustic Stone Wall](https://polyhaven.com/a/rustic_stone_wall) | Dimitrios Savva | `wall` |
| [Sand 01](https://polyhaven.com/a/sand_01) | Rob Tuytel | `sand`, `biscuit`, `redsand` |
| [Slate Floor 02](https://polyhaven.com/a/slate_floor_02) | Dimitrios Savva | `slate` |
| [Snow Field Aerial](https://polyhaven.com/a/snow_field_aerial) | Rob Tuytel | `snow`, `icing`, `cloud` |
| [Stony Dirt Path](https://polyhaven.com/a/stony_dirt_path) | eye-candy.xyz | `dirt`, `cave`, `ash` |
| [Weathered Brown Planks](https://polyhaven.com/a/weathered_brown_planks) | Dimitrios Savva, Rico Cilliers | `oak` |
| [White Planks Clean](https://polyhaven.com/a/white_planks_clean) | Rob Tuytel | `plank` |
| [White Rough Plaster](https://polyhaven.com/a/white_rough_plaster) | Rob Tuytel | `plaster` |
| [Belfast Sunset (Pure Sky)](https://polyhaven.com/a/belfast_sunset_puresky) | Greg Zaal, Dimitrios Savva, Jarod Guest | `sky-emberwick`, `-roofs`, `-lava`, `-cave`, `-space` |
| [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | Greg Zaal, Jarod Guest | `sky-dash`, `-beach`, `-snow`, `-candy`, `-canyon`, `-clouds`, `-night` |

## Made here

- All 3D models: hero, Gloomlings, boss, magic sword, wand, dagger, village, trees, plants, hurdles, windmill, balloons,
  the ten places of Dash & Bonk with everything in them, six pets, the glove, and the food, toys, hats, basket and tub of Tumbletails.
  Modelled, painted, rigged and exported by the Blender scripts in `art/scripts`. No model from anywhere else is used.
- Leaves, faces, eyes, signs, particles and icons: drawn by our scripts or in code.
- Home screen landscape. The four game pictures on it and the pictures of the places are taken from the games.
- All sounds and music: synthesised in the browser (`src/engine/audio.ts`, `src/engine/music.ts` and the games).

## Rebuilding the art

`npm run art` downloads the surfaces, runs all Blender scripts and packs the result into `public/assets`. The first run
installs Blender as a Python module (about 430 MB, needs [uv](https://docs.astral.sh/uv)).
