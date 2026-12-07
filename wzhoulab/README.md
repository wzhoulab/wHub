# wHub

This repository is the versioned source for **wHub**, built from the official
[eLabFTW](https://github.com/elabftw/elabftw) 6.0.9 source (AGPL-3.0-only).
The accepted Lab Notebook work covers **Stage 4A–4J** (Issues #22–#31); current
work is **Stage 5A Resources Foundation** (Issue #33) in final review/closeout.
There is no release or Live deployment derived from this repository.

## Status

- Upstream source baseline: eLabFTW tag `6.0.9`
  (`ee270cacf8b745ad2783168cad11dcb55f2e80a6`).
- Accepted Lab Notebook stages: **4A–4J**, Issues #22–#31.
- Current work: **Stage 5A Resources Foundation**, Issue #33 (final review/closeout).
- Remote: `origin` → <https://github.com/wzhoulab/wHub> (private);
  `upstream` → <https://github.com/elabftw/elabftw>.
- Dev: isolated Compose project `wzhoulab-hub-dev`, schema **237**,
  <https://elab.localhost:3148>.
- The Live instance at `/home/yangeforever/elabftw` is separate and untouched.
- No tag, release or Live deployment is produced from this fork.
- Branding: recovered header logo plus the recovered 705-byte colour/font CSS,
  tracked as source.

## Quick start (development)

```bash
cd /home/yangeforever/HUB_Devlopment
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
| `wzhoulab/docs/` | Baseline, backup, development, migration gate and Post Stage 4 records |
| `.backups/` | Local-only verified backup (gitignored, contains real data/secrets) |
| `.dev/` | Local-only development volumes (gitignored) |

## Documentation

1. [Baseline and source provenance](docs/01-baseline.md)
2. [Backup and restore record](docs/02-backup.md)
3. [Development environment](docs/03-development.md)
4. [Stage 0 report and limitations](docs/04-stage0-report.md)
5. [Upstream migration collision and gate](docs/05-upstream-migrations.md)
6. [Post Stage 4 status](docs/06-post-stage4-status.md)

## Upstream licence and attribution

The upstream source, copyright notices, `LICENSE` (AGPL-3.0-only), `CITATION.cff`
and documentation are retained. wzhoulab-specific files are additions on top of
that baseline. The eLabFTW name and logo remain subject to the upstream
trademark policy; the wzhoulab header logo is a local branding asset.
