# wzhoulabHUB

This repository is the versioned source baseline for **wzhoulabHUB**, built
from the official [eLabFTW](https://github.com/elabftw/elabftw) 6.0.9 source
(AGPL-3.0-only). Stage 0 deliberately keeps the upstream backend and feature
set; the goal is a reproducible development baseline, not a rewrite.

## Status

- Upstream baseline: tag `6.0.9`, commit `ee270cacf8b745ad2783168cad11dcb55f2e80a6`.
- Local branch: `wzhoulab/stage0`.
- Remote: `origin` → <https://github.com/wzhoulab/wzhoulabHUB> (private);
  `upstream` → <https://github.com/elabftw/elabftw>.
- Accepted Stage 0 baseline: `f5127670f`; the naming update follows it on
  `origin/main` without rewriting history.
- Live instance: Docker Compose in `/home/yangeforever/elabftw`, untouched.
- Dev instance: isolated Compose project `wzhoulab-hub-dev` on
  `https://elab.localhost:3148`.
- Branding: recovered header logo plus the recovered 705-byte colour/font CSS,
  now tracked as source.

Future independent-frontend and wzhoulab CRAFT work is **not** part of Stage 0.

## Quick start (development)

```bash
cd /home/yangeforever/Lab_Software_Development/HUB
./wzhoulab/dev/init.sh     # first time only
./wzhoulab/dev/up.sh       # later starts
./wzhoulab/dev/down.sh     # stop, keep data
```

Open <https://elab.localhost:3148> and log in with the fake demo account
`toto@yopmail.com` / `totototototo`. The certificate is local/self-signed.

The live instance remains at <https://localhost:8443> and is not used by any
development command.

## Layout

| Path | Purpose |
| --- | --- |
| `src/scss/_wzhoulab.scss` | Tracked colour/font overrides recovered from the live CSS |
| `src/scss/main.scss` | Upstream entry point plus the final wzhoulab import |
| `wzhoulab/branding/` | Exact header logo extracted from the live database |
| `wzhoulab/dev/` | Isolated dev compose override and lifecycle scripts |
| `wzhoulab/docs/` | Baseline, backup, development and Stage 0 verification records |
| `.backups/` | Local-only verified backup (gitignored, contains real data/secrets) |
| `.dev/` | Local-only development volumes (gitignored) |

## Documentation

1. [Baseline and source provenance](docs/01-baseline.md)
2. [Backup and restore record](docs/02-backup.md)
3. [Development environment](docs/03-development.md)
4. [Stage 0 report and limitations](docs/04-stage0-report.md)

## Upstream licence and attribution

The upstream source, copyright notices, `LICENSE` (AGPL-3.0-only), `CITATION.cff`
and documentation are retained. wzhoulab-specific files are additions on top of
that baseline. The eLabFTW name and logo remain subject to the upstream
trademark policy; the wzhoulab header logo is a local branding asset.
