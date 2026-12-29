# Movi: art direction

One rule above all: **a child must see the hero, the danger and the target at once from 3 metres away.** Beauty comes
right after that. Stylised, never photorealistic. No finished scene contains raw boxes, spheres or capsules.

## The shared look

A hand-made toy world, painted by one hand. Big simple silhouettes, soft edges, a few crisp details where the eye should go.

- **Shapes:** thick, rounded, slightly crooked. Every hard edge has a bevel of at least 1.5 cm. Nothing is perfectly
  straight or perfectly symmetrical, except magic.
- **Materials:** photographed surfaces from CC0 libraries go through one painting filter (`art/scripts/paint.py`), which
  removes photo noise, keeps the large forms and pulls the colours to our palette. Roughness between 0.55 and 0.95. Metal is rare.
- **Texture density:** 256 pixels per metre on things the player stands next to, 128 in the middle, 64 far away.
- **Shadows are never black.** They lean to blue or violet, light leans to gold.
- **Contrast budget:** background up to 40 %, scenery up to 60 %, hero and hazards 100 %. Fog does most of this work.
- **Movement:** grass, leaves, cloth, dust and clouds always move a little. Big fast movement belongs to the game.

## Hero: Pim

The same child in both games, so players meet a friend and not a new stranger. Deliberately neither boy nor girl.

- 3.2 heads tall. Large head, big hands and shoes, thin neck: hands and head carry the gestures, so they must read best.
- Copper-red tousled hair with one stubborn swirl on top. Large dark-teal eyes, freckles, thick expressive brows.
- **Emberwick outfit:** deep teal hooded cape with an ember-orange lining, cream tunic, belt with a small lantern, soft boots.
- **Dash & Bonk outfit:** sunny yellow hoodie with a white stripe, blue shorts, oversized red trainers.
- The child's live movement drives hips, spine, arms and crouch. Authored movement adds steps, hair, cape, blinking and
  faces. When both want the same bone, the child wins.

## Emberwick (mage game)

A warm storybook valley after a storm. Lanterns, crooked timber houses, moss, huge old trees.

| Role | Colours |
|---|---|
| Light | gold `#ffd58a`, ember `#ff8a3c` |
| Shadow | deep blue `#22335c`, violet `#4b3f72` |
| Nature | moss `#6f8f3f`, leaf `#4f7d45`, autumn accent `#d9823b` |
| Buildings | cream plaster `#ead9b5`, dark oak `#5a3d2b`, slate-blue roofs `#4a6380` |
| Trouble (enemies) | plum `#5b2f5f` with a sour-lime glow `#c8f045` |

- Low evening sun from the side, long soft shadows, golden haze in the distance, dark blue foreground frame.
- **Spells are the brightest thing on screen.** Nothing else goes above 80 % brightness for long.
- Enemies are "Gloomlings": naughty puddles of storm ink that wear things they have stolen. They pop into fireflies and are never hurt.
- Each spell owns one colour and one shape of movement: shield = gold, round and calm; lightning = pale violet, straight and
  sudden; fire = orange, licking upwards; meteor = magenta core with a heavy fall; wind = mint, curling ribbons.

## Dash & Bonk (run-along game)

A sunny Saturday morning. Everything looks as if it would squeak when squeezed.

| Role | Colours |
|---|---|
| Light | warm white `#fff4d6`, sky `#58c4f0` |
| Shadow | blue-violet `#5a6fc0` |
| Nature | grass `#8fd14f`, trees `#3fae6a`, sand path `#f6d797` |
| Hazards | always red-orange `#ff5a36` with white stripes |
| Rewards | always yellow `#ffc928`, spinning |

- High sun, clear short shadows, very clean silhouettes, the path is the calmest and lightest surface.
- Hazards share one language: red and white means "do something". Logs = jump, hanging branches = duck, side blocks = dodge.

- The Bonker, a wobbling clown skittle, is the mascot. It laughs and bobs, and it never looks dangerous.
- One loop of 240 m with three moods: sunflower fields, blossoming orchard, hamlet with windmill. Balloons drift far behind.

Every other place has the same shapes, the same red-white hazards and yellow coins, but one light, one main colour and one
thing that exists nowhere else. From 3 metres it must be clear in a second where we are.

| Place | Light and colour | Only here | Who bonks and cheers |
|---|---|---|---|
| Crab Beach | noon, sand and turquoise | waves that roll over the path | crabs |
| Sledge Hill | cold morning, blue shadows | a ride on a sledge | snowmen |
| Jelly Town | pink and mint | jelly that throws you up | sweets |
| Firefly Forest | night, blue and violet | your raised hand is the lamp | mushrooms |
| Crystal Mine | dark cave, glowing violet and cyan | walls you smash with a swing | mine folk |
| Boulder Canyon | dusty orange afternoon | a boulder with eyes; the camera looks back | desert folk |
| Dancing Roofs | sunset over a town | a row of dance steps | chimney folk |
| Cloud Wings | white, sky blue, a rainbow | wings that open with your arms | storm clouds |
| Hot Lava! | black rock, orange glow | stones to step on | dino corner |
| Moon Leaps | violet, stars, a ringed planet | jumps that take two seconds | little aliens |

## Playground

The village green of Dash & Bonk. Pim faces the child like a mirror, large and in the middle, on calm sand.

## Tumbletails (pet game)

A cottage garden in the valley of Emberwick: same evening light, same painted stone, timber and leaves.

- Six pets, big heads and big eyes. Each has one colour and one outline nobody can confuse: ears, tail, spines or wings.
- Fur is made of thin layers around the body (0 on Low, up to 9 on Medium, 16 on High). Low has painted fur and thinner meshes.
- The child's hand is a yellow knitted glove, the only thing in the garden with that colour, so it is found at once.
- The wish is always a picture in a thought bubble, top right. Its ring fills up while the wish is granted.

## Quality levels

| | Low (integrated) | Medium (MX230) | High |
|---|---|---|---|
| Resolution | 0.85 | 1.25 | up to 2 |
| Shadows | 1024, short range | 1024 | 2048, soft |
| Grass | 22 % | 65 % | 100 % |
| After-effects | grading in the material | bloom | bloom, ambient occlusion, light shafts |
| Budget | 150 draw calls, 200k triangles | 220, 400k | 350, 900k |

Ambient occlusion is baked into every model, so Low has soft contact shadows as well.

## How things are made

`npm run art` rebuilds every exported file from `art/scripts` with Blender as a Python package. Sources are in `art/source`
(downloads are fetched again by the script and listed in `ASSETS.md`), results in `public/assets`. Preview pictures go to
`.cache/art` and are looked at before anything is committed.
