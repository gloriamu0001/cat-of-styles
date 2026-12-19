# The Cat of Styles

**A short murder mystery you play in your browser. You are Crumpet, the house cat at Styles Court in July 1917. Someone has poisoned the lady of the house, and only you were awake. Lead Hercule Poirot to what you saw, heard and smelled, then help him name the killer.**

No download, no account, no ads. In English, Nederlands and 中文.

[![Deploy to GitHub Pages](https://github.com/gloriamu0001/cat-of-styles/actions/workflows/pages.yml/badge.svg)](https://github.com/gloriamu0001/cat-of-styles/actions/workflows/pages.yml)
[![Code: MIT](https://img.shields.io/badge/code-MIT-blue.svg)](LICENSE)
[![Content: all rights reserved](https://img.shields.io/badge/story%2C%20art%2C%20voices-all%20rights%20reserved-lightgrey.svg)](CONTENT-NOTICE.md)

**[▶ Play now](https://gloriamu0001.github.io/cat-of-styles/)** · [How to play](#how-to-play) · [Run it yourself](#run-it-yourself) · [Credits](#credits)

<!-- Add a screenshot before release: docs/social-preview.png (1280x640), also set as the repository's social preview. -->

---

## Why this game

Most mystery games hand you a list of clues and a quiz. This one is built from a real detective novel, Agatha Christie's *The Mysterious Affair at Styles* (1920), broken down into its smallest facts and put back together so that every fact reaches you in an order that makes sense.

- **You are the cat.** Crumpet goes anywhere, slips under beds and overhears what people say when they think they are alone. Crumpet can read, but cannot ask questions or open locked things.
- **Poirot does the rest.** He asks the questions, opens what paws can't, and always says what he is doing and why.
- **Nothing shows before you've found it.** The notebook, the map, the people cards and the hints only show what you've actually found.
- **You solve it.** Before the reveal, you make your case: who did it, how, and why. Poirot tells you what you got right, then shows how it all fits.

## How to play

1. Open the [game](https://gloriamu0001.github.io/cat-of-styles/) on a computer, tablet or phone held sideways.
2. Click a spot in a room and Crumpet goes there and does what a cat does there: sniffs, looks, listens.
3. Click a person to have Poirot talk to them. Use **Meow** to call Poirot to the room you're in.
4. Open the **Notebook** for what you've found: Evidence, Conversations and a Timeline that marks where stories don't match.
5. Stuck? The **Hint** button lights up after a while. Poirot nudges you before he tells you.
6. When Poirot is ready, choose **Solve**.

Your game saves itself in this browser. Nothing is sent anywhere.

## Run it yourself

Needs [Node.js](https://nodejs.org/) 24.

```
git clone https://github.com/gloriamu0001/cat-of-styles.git
cd cat-of-styles
npm ci
npm run dev        # play at the address it prints
npm test           # the checks
npm run build      # the static site, in dist/
```

The pictures are here as WebP files, the size the game serves; the full-size originals are not in this repository. A few design checks run only against the author's working notes and the original artwork, so they are not included here.

The game is a static site: [Phaser 4](https://phaser.io/) and TypeScript, built with [Vite](https://vite.dev/). Each push to `main` runs the checks and publishes `dist/` to GitHub Pages ([workflow](.github/workflows/pages.yml)).

**Spoiler warning.** `content/secret/` holds the solution and the reveal. Don't open it before you've played.

| Folder | What it holds |
| --- | --- |
| `src/` | The game: `shared/` is the rules engine, `client/` the screens |
| `content/public/` | Rooms, evidence, people, talk and hints, as JSON |
| `content/i18n/` | Dutch and Chinese text |
| `content/secret/` | The solution and the reveal (spoilers) |
| `assets/` | Pictures (WebP), voices, sounds, music and fonts |
| `tests/` | Unit tests and browser checks |
| `tools/` | Build helpers |

## Limits

- **Best on a computer or tablet.** It works on a phone held sideways, but the text is small.
- **Voices are in English.** Dutch and Chinese show translated captions over the English voices.
- **One case.** It has one story and one solution. Replaying gives the same mystery.

## Privacy

The game collects no data. It has no server, no account, no analytics, no cookies and no outside fonts or scripts. Your progress is saved only in your own browser (local storage). GitHub, which hosts the page, may log standard request data under its own policy. See [privacy](docs/privacy.md).

## Not affiliated

The Cat of Styles is an unofficial fan game. It is not affiliated with, endorsed by or connected to Agatha Christie Limited or the Christie estate. "Agatha Christie" and "Poirot" are trademarks of their owners and are used here only to name the novel the game is based on and its detective.

## Made with AI

The pictures were made with Google Gemini image models, the cat's walk with Jimeng video, and the voices with Gemini text-to-speech. The author directed them and chose every one. Some older pictures carry a small "AI生成" (AI-generated) mark. The code was written with Claude Code.

## Credits

- Story after Agatha Christie, *The Mysterious Affair at Styles* (1920).
- Music: Claude Debussy, *Rêverie*, played by Luis Kolodin ([IMSLP](https://imslp.org/wiki/Rêverie_(Debussy,_Claude)), CC BY-SA 4.0). Erik Satie, *Gymnopédie No. 1*, played by Robin Alciatore (Musopen, public domain).
- Sound effects: Kenney, rubberduck, TokyoGeisha, mikeask and kerzoven on OpenGameArt (CC0). Details in [assets/sounds/CREDITS.md](assets/sounds/CREDITS.md).
- Fonts: Source Serif 4 and Bodoni Moda (SIL Open Font License).
- Engine: [Phaser](https://phaser.io/) (MIT).

## License

The code is under the [MIT License](LICENSE). The story text, translations, pictures and voices are © 2026 gloriamu0001, all rights reserved: you may play the game and read this repository, but please ask before reusing them. Third-party music, sounds and fonts keep their own licences. Full details in [CONTENT-NOTICE.md](CONTENT-NOTICE.md).

## Contributing

Found a bug, a dead end or a clue that doesn't add up? [Open an issue](https://github.com/gloriamu0001/cat-of-styles/issues/new/choose). See [CONTRIBUTING](CONTRIBUTING.md) and the [changelog](CHANGELOG.md).
