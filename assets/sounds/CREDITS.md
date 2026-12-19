# Sound credits

Every sound here comes from a source released under CC0 (Creative Commons Zero, public domain). CC0 needs no credit; this list records where each sound came from. The files were downloaded on 2026-12-15 without an account.

Each file is mixed with `ffmpeg`: one channel, 44.1 kHz, MP3 at 96 kbit/s, loudness-normalised. Nobody has listened to them yet: each sound was chosen by its file name, length and loudness.

| File | What it holds | Source files | Source page | Author | Licence |
|---|---|---|---|---|---|
| `EV1-1.mp3` | A motor on the drive (fades in, 3 s), then a door shuts | `car acceleration.wav`; `doorClose_1.ogg` | https://opengameart.org/content/car-acceleration ; https://opengameart.org/content/50-rpg-sound-effects | mikeask; Kenney | CC0 |
| `EV1-2.mp3` | A lid thumping | `wood_slam_02.ogg` | https://opengameart.org/content/100-cc0-metal-and-wood-sfx | rubberduck | CC0 |
| `EV1-3.mp3` | A drawer pushed shut | `wood_close_02.ogg` | https://opengameart.org/content/100-cc0-metal-and-wood-sfx | rubberduck | CC0 |
| `EV2-1.mp3` | A key turns in a lock | `key_open_01.ogg` | https://opengameart.org/content/100-cc0-sfx | rubberduck | CC0 |
| `EV2-3.mp3` | A knife on leather (0 s), a catch (1 s), paper torn three times (2 s, 2.55 s, 3.1 s) | `drawKnife3.ogg`, `metalLatch.ogg`; `Rip_01.wav` | https://opengameart.org/content/50-rpg-sound-effects ; https://opengameart.org/content/58-random-sound-effects | Kenney; TokyoGeisha | CC0 |
| `EV2-4.mp3` | A small chink of china (0 s), then the lock turns (3 s) | `Spoon_On_Cup_01.wav`; `key_open_02.ogg` | https://opengameart.org/content/58-random-sound-effects ; https://opengameart.org/content/100-cc0-sfx | TokyoGeisha; rubberduck | CC0 |
| `EV2-creak.mp3` | A floorboard creaks | `creak1.ogg` | https://opengameart.org/content/50-rpg-sound-effects | Kenney | CC0 |
| `notice.mp3` | A soft two-note chime, quieter than the rest | `confirmation_002.ogg` | https://opengameart.org/content/interface-sounds | Kenney | CC0 |
| `meow.mp3` | Crumpet's meow, about 1.1 s (the call for Poirot); downloaded 2026-12-18 | `cat_mewfood.wav` | https://opengameart.org/content/cat-purr-meow | kerzoven | CC0 |

## Known weak matches

- **The motor car (`EV1-1`)** is a modern car, not a 1917 one. No CC0 recording of an early motor car was found (`docs/phase0/services.md`, section 4, rated this match as weak before).
- **"A loud voice in the hall"** is not in `EV1-1`: sound effects are not used for speech. The caption carries it.

## Music

The background music in play is under **CC BY-SA 4.0**, not CC0, so it needs its credit (on the title screen) and stays under the same licence: anyone may reuse `music-reverie.mp3` on the same terms.

| File | What it holds | Source file | Source page | Performer | Licence |
|---|---|---|---|---|---|
| `music-reverie.mp3` | Claude Debussy, *Rêverie* (1890), solo piano, 4:14, looped quietly under play (src/client/music.ts); downloaded 2026-12-18 | `PMLP2404-Y2Mate.is_-_Luis_Kolodin_plays_Debussy's_Rêverie-DiC0EEvFE3g-160k-1660024770846.mp3` (IMSLP #805131) | https://imslp.org/wiki/Rêverie_(Debussy,_Claude) | Luis Kolodin | CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/) |
| `intro-satie.mp3` | Erik Satie, *Gymnopédie No. 1* (1888), solo piano, looped under the intro film (src/client/film/); downloaded 2026-12-18 | `satie-gymnopedie-1-musopen.ogg` | https://commons.wikimedia.org/wiki/File:Erik_Satie_-_gymnopedies_-_la_1_ere._lent_et_douloureux.ogg (released into the public domain by the performer; first published by Musopen) | Robin Alciatore | Public domain (Musopen) |

Changes made to the recording: the silence at both ends trimmed (4.8 s at the start, 5.7 s at the end), a 0.5 s fade in and a 2 s fade out, mixed to one channel, loudness-normalised to -23 LUFS (the voices sit near -19), 24 kHz MP3 at 40 kbit/s. The composition is in the public domain (Debussy died in 1918). The Satie recording is in the public domain and needs no credit; it is mixed to one channel, 24 kHz MP3 at 48 kbit/s.
