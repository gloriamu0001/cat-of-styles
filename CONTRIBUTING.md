# Contributing to The Cat of Styles

Thank you for playing and for helping. The most useful reports come from real play.

## Report a problem in play

[Open a "Something went wrong" issue](https://github.com/gloriamu0001/cat-of-styles/issues/new?template=play-problem.yml) for a bug, a dead end where nothing more can be found, a clue that doesn't add up, or text that shows before you could have known it. Include your browser and device, the language, and what you did just before. A screenshot helps. Please mark spoilers.

## Suggest a change

1. Open an issue first, so we can agree on the problem before anyone writes code or text.
2. Every on-screen string exists in English, Dutch and Chinese. A new or changed string needs all three.
3. Voices are recorded in English. A change to a voiced line means a new recording, so say why the wording must change.
4. Keep the rule that nothing shows before the player has found its source. The tests check it.
5. Run `npm test` and `npm run build` before you open a pull request.

## Releases

Every push to `main` runs the checks and publishes the game to GitHub Pages. Write what changed under `## [Unreleased]` in `CHANGELOG.md`.

## License of contributions

By contributing code, you agree that it is licensed under the [MIT License](LICENSE). Contributions to the story, pictures or voices fall under [CONTENT-NOTICE.md](CONTENT-NOTICE.md).

## Conduct

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).
