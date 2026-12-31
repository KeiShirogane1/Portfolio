# 3D Asset Credits & Attributions

This portfolio's interactive 3D Ramen Book Nook scene uses a combination of open-source 3D base assets (modified and optimized in Blender with Draco compression) and original bespoke sculpts.

## Third-Party Open-Source Assets

- **Ronin Shiba Inu (`public/models/shiba-ronin.glb`)**
  - **Base Mesh:** "Shiba" by `zixisun02` (Sketchfab / mirrored via `visionwx/3D-models`)
  - **License:** [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/)
  - **Modifications:** Adapted in Blender with a custom Ronin *haori*, *kasa* straw hat, katana, and perched sparrow.

- **Ramen Chef (`public/models/ramen-chef.glb`)**
  - **Base Rig:** `Male_Adult_08` from the **Microsoft Rocketbox Avatar Library** (`microsoft/Microsoft-Rocketbox`)
  - **License:** [MIT License](https://github.com/microsoft/Microsoft-Rocketbox/blob/master/LICENSE)
  - **Modifications:** Adapted in Blender with a Japanese indigo *happi* recolor, white apron, *hachimaki* headband, and proxy animation rig.

- **Sailor Moon Cats Trio (`public/models/luna-cat.glb`, `public/models/artemis-cat.glb`, `public/models/diana-cat.glb`)**
  - **Base Rig:** `toon_cat_free.glb` from `DevTakao/threejs-cat`
  - **Modifications:** Re-skinned and re-proportioned in Blender into Luna, Artemis, and Diana with gold crescent moons and collar/bell accessories.

## Original Bespoke Sculpts

- **Carved Stone Komainu — A-gyō & Un-gyō (`public/models/komainu-agyo.glb`, `public/models/komainu-ungyo.glb`)**
  - Original bespoke sculpts authored in headless Blender 5.3.0.

- **3D Relief Daruma (`public/models/daruma.glb`)**
  - Original bespoke sculpt authored in headless Blender 5.3.0.

## Audio & Music Credits

All background piano tracks and kitchen/companion sound effects in `public/audio/` are sourced from genuinely licensed **CC0 1.0 Universal** or **Public Domain** recordings, trimmed and loudness-normalized with FFmpeg.

### Background Piano Music (`public/audio/music/`)

- **`public/audio/music/track-1-kataware-piano.mp3`** — *"Emotional Piano Loop"*
  - **Creator:** `extenz`
  - **Source:** [OpenGameArt.org — Emotional piano loop](https://opengameart.org/content/emotional-piano-loop)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Stripped metadata, loudness-normalized (`-16 LUFS`), subtle loop boundary fades applied, encoded to 128 kbps 44.1 kHz stereo MP3.

- **`public/audio/music/track-2-midnight-noren-piano.mp3`** — *"Calm Piano 1 (Vaporware)"*
  - **Creator:** `cynicmusic` (The Cynic Project)
  - **Source:** [OpenGameArt.org — Calm Piano 1 (Vaporware)](https://opengameart.org/content/calm-piano-1-vaporware)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Trimmed leading silence (`1.72s–79.72s`), loudness-normalized (`-16 LUFS`), smooth fade-in/out applied, encoded to 128 kbps 44.1 kHz stereo MP3.

- **`public/audio/music/track-3-sakura-rain-piano.mp3`** — *"JRPG Piano"*
  - **Creator:** `Joth`
  - **Source:** [OpenGameArt.org — JRPG Piano](https://opengameart.org/content/jrpg-piano)
  - **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Stripped metadata, loudness-normalized (`-16 LUFS`), subtle loop boundary fades applied, encoded to 128 kbps 44.1 kHz stereo MP3.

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
