# EskiNott Game Framework

- Read [README.md](README.md) for the product scope and package layout. Use [GLOSSARY.md](GLOSSARY.md) for project terminology.
- Put shared runtime and integrations in `packages/framework/src`. Game rules, levels, and rendering belong in each game's repository.
- For consumer visual-asset work, use the packaged [art-production skill](packages/framework/agent/skills/art-production/SKILL.md); game projects keep their own art direction, assets, and single example index.
- For consumer feature data tables, dev companions, and workbench evolution, use the packaged [dev-workbench skill](packages/framework/agent/skills/dev-workbench/SKILL.md).
- Run `npm run build` and `npm test` for framework changes. See [docs/acceptance.md](docs/acceptance.md) for package verification and desktop support criteria.

## Agent skills

### Issue tracker

Issues and specs are tracked as local markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the five default triage role labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.
