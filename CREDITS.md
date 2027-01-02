# 3D Asset Credits & Attributions

This portfolio's interactive 3D Ramen Book Nook scene uses a combination of open-source 3D base assets (modified and optimized in Blender with Draco compression) and original bespoke sculpts.

## Third-Party Open-Source Assets

- **Ronin Shiba Inu (`public/models/shiba-ronin.glb`)**
  - **Base Mesh:** "Shiba" by `zixisun02` (Sketchfab / mirrored via `visionwx/3D-models`)
  - **License:** [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/)
  - **Modifications:** Adapted in Blender 5.3.0 with a custom Ronin *haori*, *kasa* straw hat, katana, and perched sparrow, and packed into 3 meshes (`Anim_Shiba_Bird`, `Shiba_Body_Merged`, `Shiba_Gear_Merged`) with Draco compression level 6.

- **Ramen Chef (`public/models/ramen-chef.glb`)**
  - **Base Rig:** `Male_Adult_08` from the **Microsoft Rocketbox Avatar Library** (`microsoft/Microsoft-Rocketbox`)
  - **License:** [MIT License](https://github.com/microsoft/Microsoft-Rocketbox/blob/master/LICENSE)
  - **Modifications:** Adapted in Blender with a Japanese indigo *happi* recolor, white apron, *hachimaki* headband, and proxy animation rig.

- **Sailor Moon Cats Trio (`public/models/luna-cat.glb`, `public/models/artemis-cat.glb`, `public/models/diana-cat.glb`)**
  - **Base Rig:** `toon_cat_free.glb` from `DevTakao/threejs-cat`
  - **Modifications:** Re-skinned and re-proportioned in Blender into Luna, Artemis, and Diana with gold crescent moons and collar/bell accessories.

### Bedroom Furniture Assets (`public/models/bedroom-*.glb`)

- **Bed (`public/models/bedroom-bed.glb`)**
  - **Original Asset:** "Bed" by `saravieira` (`pmndrs/market-assets`)
  - **Source URL:** https://github.com/pmndrs/market-assets/tree/main/files/models/bed
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Normalized in Blender 5.3.0 to metric single-bed proportions (`1.24m × 0.88m × 2.05m`, `min.y = 0`), oriented headboard toward `+Z`, recolored walnut frame / warm terracotta blanket / cream mattress, decimated (`COLLAPSE`) to ~3,263 triangles, and exported with Draco compression level 6.

- **Study Desk (`public/models/bedroom-desk.glb`)**
  - **Original Asset:** "Metal Office Desk" (`metal_office_desk`) by Ulan Cabanilla (Poly Haven)
  - **Source URL:** https://polyhaven.com/a/metal_office_desk
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Normalized in Blender 5.3.0 to `1.48m × 0.75m × 0.74m` (`deskTopY = 0.750`, `min.y = 0`), decimated to ~2,593 triangles, textures downscaled to `<= 512px` JPEG, and exported with Draco compression level 6.

- **Ergonomic Swivel Office Chair (`public/models/bedroom-chair.glb`)**
  - **Original Asset:** "Office Chair" by `saravieira` (`pmndrs/market-assets`)
  - **Source URL:** https://github.com/pmndrs/market-assets/tree/main/_files/too-big/office-chair
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Normalized in Blender 5.3.0 to `1.02m` height (`min.y = 0`), shaded dark charcoal fabric & matte dark metal base, decimated to ~2,796 triangles, and exported with Draco compression level 6.

- **Hinged Ultrabook Laptop (`public/models/bedroom-laptop.glb`)**
  - **Origin:** Custom hinged ultrabook rig authored in Blender 5.3.0 (inspired by Arrangemonk's CC0 "Classic Laptop" proportions, `0.36m × 0.244m`, `min.y = 0`)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Details:** Built with a dedicated `Anim_Laptop_Lid` hinge pivot (`105°` open to `0°` flat closed), beveled aluminum chassis, planar-UV `Laptop_Deck` backlit keyboard/trackpad, planar-UV 16:10 `Laptop_Screen` paired with a 1024×640 Windows 11 desktop texture, exported with Draco compression level 6 (`7.5 KB`).

- **Wooden Dresser (`public/models/bedroom-dresser.glb`)**
  - **Original Asset:** "Vintage Wooden Drawer 01" (`vintage_wooden_drawer_01`) by James Ray Cock (Poly Haven)
  - **Source URL:** https://polyhaven.com/a/vintage_wooden_drawer_01
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Normalized in Blender 5.3.0 to `1.16m × 0.95m × 0.54m` (`min.y = 0`), decimated to ~2,394 triangles, textures downscaled to `<= 512px` JPEG, and exported with Draco compression level 6.

- **Bedroom Bookshelf (`public/models/bedroom-bookshelf.glb`)**
  - **Original Asset:** "Wooden Bookshelf Worn" (`wooden_bookshelf_worn`) by Ulan Cabanilla (Poly Haven)
  - **Source URL:** https://polyhaven.com/a/wooden_bookshelf_worn
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Normalized in Blender 5.3.0 to `0.78m × 1.05m × 0.36m` (`min.y = 0`), decimated to ~2,200 triangles, textures downscaled to `<= 512px` JPEG, and exported with Draco compression level 6.

- **Articulated Desk Lamp (`public/models/bedroom-lamp.glb`)**
  - **Original Asset:** "Desk Lamp Arm 01" (`desk_lamp_arm_01`) by Kuutti Siitonen & Yann Kervran (Poly Haven)
  - **Source URL:** https://polyhaven.com/a/desk_lamp_arm_01
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Removed under-desk clamp bolt, added weighted circular desk base (`min.y = 0`), oriented shade toward `+Z`, normalized to `0.44m` height, decimated to ~1,398 triangles, textures downscaled to `<= 256px` JPEG, and exported with Draco compression level 6.

- **Potted Indoor Plants (`public/models/bedroom-plants.glb`)**
  - **Original Asset:** "Potted Plant 02" (`potted_plant_02`) by Rico Cilliers (Poly Haven)
  - **Source URL:** https://polyhaven.com/a/potted_plant_02
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Normalized in Blender 5.3.0 to `0.72m` height (`min.y = 0`), decimated to ~1,897 triangles, diffuse textures downscaled to `<= 256px` JPEG, and exported with Draco compression level 6.

- **Ergonomic Wireless Mouse (`public/models/bedroom-mouse.glb`)**
  - **Origin:** Custom ergonomic contoured wireless mouse sculpted in headless Blender 5.3.0 (`~0.105m × 0.034m × 0.061m`, `min.y = 0`, 684 triangles)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Details:** Contoured palm arch with subtle thumb recess, beveled split L/R button seam, recessed knurled scroll wheel, side thumb buttons, matte charcoal finish (`roughness: 0.62`, `metalness: 0.08`), exported with Draco compression level 6 (`4.4 KB`).

## Original Bespoke Sculpts

- **Carved Stone Komainu — A-gyō & Un-gyō (`public/models/komainu-agyo.glb`, `public/models/komainu-ungyo.glb`)**
  - Original bespoke sculpts authored in headless Blender 5.3.0.

- **3D Relief Daruma (`public/models/daruma.glb`)**
  - Original bespoke sculpt authored in headless Blender 5.3.0, repacked into 3 meshes (`Daruma_Body_Merged`, `Daruma_PaintedEye_L`, `Daruma_PaintedEye_R`) with baked vertex colors and Draco compression level 6 (`74.6 KB`).

## Audio & Music Credits

All background piano tracks and kitchen/companion sound effects in `public/audio/` are original compositions or genuinely licensed **CC0 1.0 Universal** / **Public Domain** recordings, trimmed and loudness-normalized with FFmpeg (`loudnorm=I=-16:TP=-1.5:LRA=11`).

### Background Piano Music (`public/audio/music/`)

Original slow felt-piano and airy warm pad ambient compositions created specifically for **Shirogane Ramen** (60–68 BPM, sparse nostalgic voicings, zero copyrighted third-party audio).

- **`public/audio/music/track-1-still-noren.mp3`** — *"Still Noren" (`静かな暖簾`)*
  - **Composer / Origin:** Original composition for Shirogane Ramen (`Shirogane Original`)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Character:** 60 BPM · Cmaj7–Fmaj7–Am9–G6 · Calm, nostalgic felt-piano motif with warm low-passed pad
  - **Processing:** Smooth 0.9s head / 2.0s tail fades, loudness-normalized (`loudnorm=I=-16:TP=-1.5:LRA=11`), 44.1 kHz 160 kbps stereo MP3, metadata stripped.

- **`public/audio/music/track-2-midnight-lanterns.mp3`** — *"Midnight Lanterns" (`深夜の提灯`)*
  - **Composer / Origin:** Original composition for Shirogane Ramen (`Shirogane Original`)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Character:** 64 BPM · D Dorian / G13sus4 · Contemplative late-night voicings and spacious pauses
  - **Processing:** Smooth 0.9s head / 2.0s tail fades, loudness-normalized (`loudnorm=I=-16:TP=-1.5:LRA=11`), 44.1 kHz 160 kbps stereo MP3, metadata stripped.

- **`public/audio/music/track-3-rain-on-hinoki.mp3`** — *"Rain on Hinoki" (`檜の雨音`)*
  - **Composer / Origin:** Original composition for Shirogane Ramen (`Shirogane Original`)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Character:** 58 BPM · Fmaj7–C/E–Dm9–Bbmaj7 · Gentle breathing broken chords for rainy nights
  - **Processing:** Smooth 0.9s head / 2.0s tail fades, loudness-normalized (`loudnorm=I=-16:TP=-1.5:LRA=11`), 44.1 kHz 160 kbps stereo MP3, metadata stripped.

- **`public/audio/music/track-4-warm-broth-dawn.mp3`** — *"Warm Broth Dawn" (`朝湯気の記憶`)*
  - **Composer / Origin:** Original composition for Shirogane Ramen (`Shirogane Original`)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Character:** 68 BPM · Gmaj7–Em9–Cmaj7–D6 · Warm, hopeful morning lullaby
  - **Processing:** Smooth 0.9s head / 2.0s tail fades, loudness-normalized (`loudnorm=I=-16:TP=-1.5:LRA=11`), 44.1 kHz 160 kbps stereo MP3, metadata stripped.

- **`public/audio/music/track-5-paper-moonlight.mp3`** — *"Paper Moonlight" (`障子の月影`)*
  - **Composer / Origin:** Original composition for Shirogane Ramen (`Shirogane Original`)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Character:** 62 BPM · Ebmaj7–Cm9–Abmaj7–Bb6 · Floating sustained felt chords and soft reverb tail
  - **Processing:** Smooth 0.9s head / 2.0s tail fades, loudness-normalized (`loudnorm=I=-16:TP=-1.5:LRA=11`), 44.1 kHz 160 kbps stereo MP3, metadata stripped.

- **`public/audio/music/track-6-last-train-home.mp3`** — *"Last Train Home" (`終電のあと`)*
  - **Composer / Origin:** Original composition for Shirogane Ramen (`Shirogane Original`)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Character:** 65 BPM · Amaj9–F#m9–Dmaj7–E6 · Tender, bittersweet closing theme
  - **Processing:** Smooth 0.9s head / 2.0s tail fades, loudness-normalized (`loudnorm=I=-16:TP=-1.5:LRA=11`), 44.1 kHz 160 kbps stereo MP3, metadata stripped.

#### Swapping in Custom Local `.mp3` Tracks

To replace or add tracks in the Counter Radio playlist:
1. Place your stereo `.mp3` files (recommended: 44.1 kHz, 128–160 kbps, normalized to `-16 LUFS` with `ffmpeg -af "loudnorm=I=-16:TP=-1.5:LRA=11"`) inside `public/audio/music/`.
2. Update the `RADIO_TRACKS` array in `src/ramen/ramenAudio.js` with each track's `id`, `title`, `jpTitle`, `artist`, `license`, and `src` (`/audio/music/<filename>.mp3`). Both the non-repeating shuffle player and the 3D Counter Radio tuning needle scale automatically to `RADIO_TRACKS.length`.

### Kitchen, Ambience & Companion SFX (`public/audio/sfx/`)

- **`public/audio/sfx/night-ambience.mp3`** — *"AMB Rain Loop 1"*
  - **Creator:** `Kresiek The Furry`
  - **Source:** [OpenGameArt.org — AMB Rain Loop 1](https://opengameart.org/content/amb-rain-loop-1)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Trimmed to 34s loop, 4.8 kHz lowpass warmth, loudness-normalized, 0.4s boundary fades, encoded to 96 kbps 44.1 kHz stereo MP3.

- **`public/audio/sfx/boiling-simmer.mp3`** — *"Boiling lentils"*
  - **Creator:** `hugh` (Wikimedia Commons)
  - **Source:** [Wikimedia Commons — File:Boiling_lentils.ogg](https://commons.wikimedia.org/wiki/File:Boiling_lentils.ogg)
  - **License:** Public Domain (`PD-self`)
  - **Modifications:** Trimmed trailing silence (`0.20s–9.50s`), 90 Hz–3.6 kHz bandpass, loudness-normalized, 0.2s boundary fades, encoded to 96 kbps 44.1 kHz mono MP3.

- **`public/audio/sfx/pot-stirring.mp3`** — *"R18-29-Scrub with Brush and Water"* (Red Library: Foley Props 2)
  - **Creator:** Red Library (Internet Archive)
  - **Source:** [Internet Archive — Red Library: Foley Props 2](https://archive.org/details/Red_Library_Foley_Props_2)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Extracted 0.76s liquid swish (`4.52s–5.28s`), 180 Hz–3.2 kHz bandpass, loudness-normalized, smooth fades, encoded to 96 kbps 44.1 kHz mono MP3.

- **`public/audio/sfx/wood-footsteps.mp3`** — *"R10-24-Footsteps on Wooden Floor"* (Red Library: Footsteps 1)
  - **Creator:** Red Library (Internet Archive)
  - **Source:** [Internet Archive — Red Library: Footsteps 1](https://archive.org/details/Red_Library_Footsteps_1)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Extracted single wooden floor footstep (`3.98s–4.36s`), 80 Hz highpass, loudness-normalized, smooth fades, encoded to 128 kbps 44.1 kHz mono MP3.

- **`public/audio/sfx/knife-chop-meat.mp3`** — *"Chopping leeks"*
  - **Creator:** `hugh` (Wikimedia Commons)
  - **Source:** [Wikimedia Commons — File:Chopping_leeks.ogg](https://commons.wikimedia.org/wiki/File:Chopping_leeks.ogg)
  - **License:** Public Domain (`PD-self`)
  - **Modifications:** Extracted single firm wooden cutting-board chop (`4.05s–4.43s`), 90 Hz–5.5 kHz bandpass, loudness-normalized, smooth fades, encoded to 128 kbps 44.1 kHz mono MP3.

- **`public/audio/sfx/knife-chop-veg.mp3`** — *"Cutting beet greens"*
  - **Creator:** `hugh` (Wikimedia Commons)
  - **Source:** [Wikimedia Commons — File:Cutting_beet_greens.ogg](https://commons.wikimedia.org/wiki/File:Cutting_beet_greens.ogg)
  - **License:** Public Domain (`PD-self`)
  - **Modifications:** Extracted single crisp chop (`3.67s–4.03s`), 180 Hz highpass, loudness-normalized, smooth fades, encoded to 128 kbps 44.1 kHz mono MP3.

- **`public/audio/sfx/cat-meow-adult.mp3`** — *"Meow of a Siamese cat"*
  - **Creator:** `freemaster2` (Freesound / Wikimedia Commons)
  - **Source:** [Wikimedia Commons — File:Meow_of_a_Siamese_cat_-_freemaster2.wav](https://commons.wikimedia.org/wiki/File:Meow_of_a_Siamese_cat_-_freemaster2.wav)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Trimmed to 0.95s (`0.20s–1.15s`), 120 Hz highpass, loudness-normalized, smooth fades, encoded to 96 kbps 44.1 kHz mono MP3.

- **`public/audio/sfx/cat-meow-kitten.mp3`** — *"Kitten Meow"* (The Designer's Choice UCS Collection - ANIMALS)
  - **Creator:** Nicholas Judy / The Designer's Choice
  - **Source:** [Internet Archive — The Designer's Choice UCS Collection - ANIMALS](https://archive.org/details/Designers-Choice-Collection-Animals)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Extracted 0.65s kitten meow (`0.00s–0.65s`), 200 Hz highpass, loudness-normalized, smooth fades, encoded to 96 kbps 44.1 kHz mono MP3.

- **`public/audio/sfx/dog-bark.mp3`** — *"Dog barking mono"*
  - **Creator:** `HaelDB` (Brandon Morris)
  - **Source:** [OpenGameArt.org — Dog barking mono](https://opengameart.org/content/dog-barking-mono)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Extracted single bark (`0.47s–0.91s`), 90 Hz highpass, loudness-normalized, smooth fades, encoded to 128 kbps 44.1 kHz mono MP3.
