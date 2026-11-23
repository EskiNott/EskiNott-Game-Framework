# EskiNott Game Framework

- Read [README.md](README.md) for the product scope and package layout. Use [GLOSSARY.md](GLOSSARY.md) for project terminology.
- Put shared runtime and integrations in `packages/framework/src`. Game rules, levels, and rendering belong in each game's repository.
- For consumer visual-asset work, use the packaged [art-production skill](packages/framework/agent/skills/art-production/SKILL.md); game projects keep their own art direction, assets, and single example index.
- Run `npm run build` and `npm test` for framework changes. See [docs/acceptance.md](docs/acceptance.md) for package verification and desktop support criteria.
