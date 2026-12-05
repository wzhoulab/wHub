# Upstream migrations and the wHub schema collision

## Authoritative wHub lineage

The wHub database is **not** an upstream eLabFTW schema with a few extra
tables. The following schema numbers have wHub-owned meanings:

| Schema | wHub change |
| --- | --- |
| 225 | Projects |
| 226 | Users activity |
| 227 | Personal plans |
| 228 | Project members |
| 229 | Creator ownership (Experiment/Project creator) |
| 230 | Method SOP pointer, version-linked comments and scoped grants |
| 231 | Immutable Method SOP history |
| 232 | Per-user Project favorites |
| 233 | Lab Notebook classification ownership/visibility and Running identity |
| 234 | Lab Notebook Color Palette v1 normalization (40 presets) |
| 235 | Resources Foundation: Resource Tabs, tab-scoped Categories, shared access, history |
| 236 | Default Inventory Tab, product fields, fixed availability semantics |
| 237 | Team Inventory Status definitions; three protected defaults plus custom statuses |

These migrations are already applied on the isolated Dev database. Do not
renumber them.

## Collision with upstream

Upstream eLabFTW master at `e41861b32a30` reserves the same numbers for
different changes (webhooks, category colours, recurring events, step/upload
groups). A future upstream import therefore cannot assume that upstream
`schema225.sql`–`schema228.sql` have been applied just because the wHub schema
counter says 225–237.

## Gate

Before importing any upstream migration or running an upstream update against
a wHub database, run:

```bash
./wzhoulab/dev/check-upstream-migration.sh
```

The command intentionally exits **2** on a wHub 225–237 lineage. It is an
**explicitly invoked preflight / stop instruction**, not an automatic migrator.
`Update.php` only carries a warning comment; it does **not** call this script or
automatically block an update.

If an upstream update is genuinely required:

1. Work on an isolated copy of current Dev data.
2. Record the target upstream version and the exact migration files.
3. Define how the upstream changes map onto wHub's 225–228 objects, including
   any rename/merge/backfill.
4. Test the complete forward upgrade and a backup → restore on the copy.
5. Do not overwrite the wHub migration identity or apply upstream files
   blindly to a shared database.

Upstream merge and Live deployment remain separately unauthorized.
