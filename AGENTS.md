# EskiNott Game Framework

- Start with [README.md](README.md) for the package layout and game creation command. Use [GLOSSARY.md](GLOSSARY.md) for project terminology.
- Put shared simulation, desktop, persistence, and transport in `packages/framework/src`. Put each game's rules, level, and rendering in its own project. Use the template's [gameplay extension guide](templates/game/README.md#extend-gameplay) for game-side interfaces.
- Add or change an example through `scripts/create-example.mjs` and `examples/`. Check behavior with the example's scenario and tests from a generated game directory.
- Run `npm run build` and `npm test` for framework changes. See [docs/acceptance.md](docs/acceptance.md) for Windows packages, renderer screenshots, and Steam acceptance.
