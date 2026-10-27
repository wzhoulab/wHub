# wzhoulab HUB branding assets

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

## How it is applied

eLabFTW serves branding from its database through
`/api/v2/instance/branding/<id>?format=binary`; it does not read the header logo
from the source tree at runtime. Therefore the image is not dropped into
`web/assets/images/`.

`wzhoulab/dev/apply-branding.sh` writes the PNG into row 1 of the development
database, verifies the SHA-256 after writing, and is safe to re-run. This keeps
the runtime state identical to the live instance while keeping the asset under
version control.

The SCSS colour/font overrides are tracked separately in
`src/scss/_wzhoulab.scss`.
