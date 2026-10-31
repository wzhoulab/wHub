# wzhoulabHUB branding assets

## `logo-header.png`

- Role: eLabFTW header logo (`branding` table row id 1).
- Dimensions: 330×120 px, RGBA PNG.
- Size: 21,407 bytes.
- sha256: `7f4eb6ad8e2de16a92ead2d3e125bafe792dddb4a7b1562ce8513f8f78676e03`.
- Provenance: extracted byte-for-byte from the live eLabFTW 6.0.9 database
  (`branding` row 1, `image/png`, last modified 2026-10-26 23:21:11).
- Not redrawn or re-encoded.

Rows 2–4 (light logo, dark logo, favicon) were untouched in the live instance
and match the stock eLabFTW 6.0.9 assets. They are not duplicated here.

## `web/assets/images/wzhoulab-emblem.png` (previous emblem)

- Role: collapsed/top-of-sidebar emblem for the Stage 1A navigation shell.
- Dimensions: 100×100 px, RGBA PNG.
- Size: 17,330 bytes.
- sha256: `bdcf737e5e7f6cd82b190897574f571d0876fb6a8df9808f187990d0e8ec3c25`.
- Provenance: lossless crop of the left emblem from `logo-header.png`
  (source rectangle x=6, y=10, 100×100). No redrawing or colour changes.
- Served as a normal static asset because the sidebar needs the round emblem
  in both collapsed and expanded states, independent of the branding API.
- Superseded by `logo_wzhoulab_v2.png`; retained for rollback/history.

## `web/assets/images/logo_wzhoulab_v2.png`

- Role: current collapsed/expanded sidebar emblem for the Stage 2A shell.
- Dimensions: 670×670 px, RGBA PNG.
- Size: 78,235 bytes.
- sha256: `214fad37a92c1a4cec1c5f43f4d4b43a1b53216b6bb26074da0b7ca28b5e9345` (verify with `sha256sum`).
- Provenance: supplied by the Owner as
  `Lab_Software_Development/logo_wzhoulab_v2.png` on 2026-10-31 and copied
  byte-for-byte into the source tree; not redrawn or re-encoded.
- Applied by `src/scss/_hub-nav.scss` at 40×40 px inside the existing 40 px
  circular emblem; used in both collapsed and expanded sidebar states.

## How it is applied

eLabFTW serves the full header branding from its database through
`/api/v2/instance/branding/<id>?format=binary`; it does not read the header logo
from the source tree at runtime. Therefore the full header image is not dropped
into `web/assets/images/`. The sidebar emblem is a separate static asset used only by the
navigation shell; the current one is `logo_wzhoulab_v2.png`.

`wzhoulab/dev/apply-branding.sh` writes the PNG into row 1 of the development
database, verifies the SHA-256 after writing, and is safe to re-run. This keeps
the runtime state identical to the live instance while keeping the asset under
version control.

The SCSS colour/font overrides are tracked separately in
`src/scss/_wzhoulab.scss`.
