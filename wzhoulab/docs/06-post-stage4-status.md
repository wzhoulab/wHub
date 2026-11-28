# Post Stage 4 status

- Source baseline: eLabFTW **6.0.9**.
- Accepted Lab Notebook stages: **4A–4J**, Issues #22–#31, all Owner accepted
  and closed.
- Current work: **Post Stage 4**, Issue #32 (reliability, read-only Spreadsheet,
  migration guard, restore rehearsal).
- Dev: isolated Compose project `wzhoulab-hub-dev`, schema **234**,
  <https://elab.localhost:3148>.
- Repository: `wzhoulab/wHub` (private fork).
- There is **no Live deployment, no tag and no release** from this source.
- The inherited upstream image-publishing workflows are not wHub release
  signals; the nightly schedule is disabled in the wHub repository.

## Authoritative references

- Issues: <https://github.com/wzhoulab/wHub/issues>
- Post Stage 4: <https://github.com/wzhoulab/wHub/issues/32>
- Final Stage 4 closeout: <https://github.com/wzhoulab/wHub/issues/31>
- Migration collision: [05-upstream-migrations.md](05-upstream-migrations.md)
  (manual preflight; not automatic enforcement)

Existing Dev commands remain in [03-development.md](03-development.md) and
`wzhoulab/dev/`. Backups remain local and may contain real data/secrets; do
not commit or post them.

## Lab Notebook Color Palette v1

- Owner-approved 40-color palette (10 columns × 4 tones), authoritative in
  `LabNotebookClassification::PALETTE`.
- Category/Status managers use the preset color Popover; there is no native
  free-form color input or arbitrary-color API path for these definitions.
- Schema **234** is a one-time visual-data normalization to the same palette.
  It changes only definition `color` values; identity, ownership, visibility,
  Running state and scientific records are untouched.
- The migration is deterministic CIE76 nearest-color mapping (palette order is
  the tie-breaker). Keep a pre-migration backup of
  `experiments_categories`/`experiments_status` before applying it.
