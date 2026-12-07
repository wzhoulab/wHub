# Post Stage 4 status

- Source baseline: eLabFTW **6.0.9**.
- Accepted Lab Notebook stages: **4A–4J**, Issues #22–#31, all Owner accepted
  and closed.
- Current work: **Post Stage 4**, Issue #32 (reliability, read-only Spreadsheet,
  migration guard, restore rehearsal).
- Dev: isolated Compose project `wzhoulab-hub-dev`, schema **237**,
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

## Stage 5A Resources Foundation

- Issue #33 implements lab-shared Resource Tabs, tab-scoped Categories and a
  minimal tab-aware Item directory.
- Schema **235** adds `resource_tabs`, tab ownership on Items/Categories,
  per-team `resources_editor` and personal `resource_tab_order`, plus an
  append-only `resource_history`.
- All prior Dev Resources demo data was backed up and removed with Owner
  authorization before rebuilding a small Stage 5A fixture set through the new
  entry paths.
- Schema **236** adds one permanent system Inventory Tab per Team plus
  `items.brand`, `items.catalog_number`, `items.inventory_status`, and
  `items.inventory_note`. Inventory is flat (no Categories), has a five-column
  directory, and uses initializer idempotency for existing/new Teams.
- Schema **237** adds Team-scoped `inventory_statuses`: the three protected
  defaults (Available, Reorder Needed, Out of Stock) plus custom Team Statuses.
  Custom Status deletion is blocked while Items reference it.
- Final Stage 5A Resources behavior: Inventory is flat and permanent; the
  directory uses Item Name / Vendor / Catalog No. / Status / Last modified,
  native Item URL links, search, status filter and Last-modified sorting.
- Inventory Status Manager keeps the three system keys/labels protected.
  Admins may recolor system rows and create/rename/recolor/soft-delete unused
  custom statuses; deletion is rejected while any retained (including deleted)
  Item references the key. Status definition create/update/recolor/delete now
  commits ResourceHistory in the same transaction under the Team Inventory Tab
  lock. Initialization remains history-free and distinguishable from user edits.
- **Historical coverage limit:** Inventory Status definitions created or changed
  before the closeout implementation were not recorded by ResourceHistory. No
  past changes are fabricated; reliable status-definition history starts with
  the closeout candidate. Existing Item history already records status keys and
  the display label/color at mutation time.
- Tab and Category update/delete now acquire their transaction locks before
  reading authoritative prior state and writing history. Category deletion
  detaches affected Items and records each detach under one operation ID.
- A custom Tab with only soft-deleted Category definitions and no retained Items
  can be soft-deleted; active Categories or active/deleted Items continue to
  block deletion. Inventory is never deletable.
- Manager save/refresh follows committed-write semantics: a committed write is
  never re-enabled for a duplicate retry after a failed list read. Status
  delete uses the shared in-place confirmation panel; all three managers guard
  active drafts/pending changes on close and refresh authoritative dependent
  selectors where applicable.
- A failed Status Manager authoritative read invalidates the visible status
  list and all mutation controls until a successful close/reopen refresh;
  rejected writes keep their draft. A successful Status Save/Delete refreshes
  in place. Category create/rename/delete refresh the server-rendered directory
  under the preserved Tab/search/sort/valid filter (including Uncategorized)
  while keeping the Manager open. If that dependent directory read fails after
  a committed Category write, the page reloads with an explicit notice rather
  than accepting further mutations against stale rows.
- The allowlisted Lucide icon set now includes 67 real symbols from the existing
  Lucide static version, including microscope, test tubes, pipette, animal,
  syringe, cold storage and laboratory container choices.
- My Resources, Resource Templates UI, attachments, the full Item document and
  the History browser/restore engine remain future work.
