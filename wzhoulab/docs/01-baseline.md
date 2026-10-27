# Stage 0 baseline — live instance and source provenance

Recorded: 2026-10-26 (America/New_York), before any change to the live stack.
Host: WSL2, Ubuntu 26.04.1 LTS, kernel `6.18.54.1-microsoft-standard-WSL2`.

## 1. Live deployment

The live instance is a Docker Compose deployment in `/home/yangeforever/elabftw`
(Compose project `elabftw`). It is **not** a source checkout: the directory only
contains Compose/TLS/config files plus bind-mounted data. There is no `.git`
there and no application source tree.

| Item | Value |
| --- | --- |
| Web image | `elabftw/elabimg:6.0.9` |
| Web image digest | `sha256:4c81f752585fff42b3a1773305c35117c4756baa31263957cc965aa91ae1000d` |
| App version (image env/label) | `6.0.9` |
| Web container | `elabftw`, `127.0.0.1:8443->8080/tcp` |
| Web container user | `1000:1000`, `read_only: true` |
| Web hardening | `cap_drop: ALL`, `no-new-privileges`, tmpfs `/run` |
| Database image | `mysql:8.4` (server `8.4.13`) |
| Database container | `elabftw-mysql`, no published port |
| OpenCloning image | `manulera/opencloning:v1.3.5-baseurl-opencloning` |
| OpenCloning container | `elabftw-opencloning`, internal network only |
| Network | `elabftw_elabftw-net` |
| Named volumes | none (all state is bind-mounted) |
| Public URL | `https://localhost:8443` (self-signed TLS) |

Bind mounts:

| Host path | Container path | Mode |
| --- | --- | --- |
| `/home/yangeforever/elabftw/certs` | `/etc/elabftw/certs` | ro |
| `/home/yangeforever/elabftw/cache` | `/var/cache/elabftw` | rw |
| `/home/yangeforever/elabftw/theme/main.min.css` | `/elabftw/web/assets/main.min.css` | ro |
| `/home/yangeforever/elabftw/theme/main.min.css.br` | `/elabftw/web/assets/main.min.css.br` | ro |
| `/home/yangeforever/elabftw/data/web` | `/var/lib/elabftw/uploads` | rw |
| `/home/yangeforever/elabftw/data/exports` | `/var/lib/elabftw/exports` | rw |
| `/home/yangeforever/elabftw/data/mysql` | `/var/lib/mysql` | rw |

`docker-compose.yml` is mode `0600` because it contains the database passwords
and `SECRET_KEY`. Those secrets are deliberately not reproduced in this
repository or in this document.

## 2. Data snapshot (read-only inventory)

| Table/area | Count |
| --- | --- |
| Users | 1 |
| Teams | 1 (`Default team`) |
| Experiments | 0 |
| Experiment templates | 0 |
| Resources (`items`) | 22 |
| Resource types | 3 |
| Uploaded files | 11 (all `.gbk`; 344 KB total) |
| Branding rows | 4 |

Resource types and counts:

| id | Type | Items |
| --- | --- | --- |
| 1 | `Plasmid Entry` | 11 |
| 2 | `资源入库 - 质粒` | 10 |
| 3 | `Primer Entry` | 1 |

The live instance was left running and untouched. No database write, migration,
container recreation or data move was performed during this inventory.

## 3. Branding changes found

### 3.1 Custom header logo (database)

eLabFTW 6.0.9 stores branding in the `branding` table, not in the source tree.
Only row 1 (header logo) differs from stock:

| Row | Role | Live value | Comparison with upstream asset |
| --- | --- | --- | --- |
| 1 | Header logo | `image/png`, 330×120, 21,407 bytes, sha256 `7f4eb6ad8e2de16a92ead2d3e125bafe792dddb4a7b1562ce8513f8f78676e03` | custom (stock is `logo-header.svg`) |
| 2 | Light logo | `image/svg+xml`, 8,457 bytes | identical to `web/assets/images/logo-light.svg` |
| 3 | Dark logo | `image/svg+xml`, 1,684 bytes | identical to `web/assets/images/logo-dark.svg` |
| 4 | Favicon | `image/svg+xml`, 2,614 bytes | identical to `web/assets/images/favicon.svg` |

The image is the Tianjin University / Peiyang University `wzhoulab` lockup.
It was extracted byte-for-byte from the database and is kept at
[`wzhoulab/branding/logo-header.png`](../branding/logo-header.png).

### 3.2 Custom CSS (bind-mounted compiled file)

The live container serves a modified compiled stylesheet. It is the stock
eLabFTW 6.0.9 `main.min.css` with a 705-byte block appended:

| File | Size | sha256 |
| --- | --- | --- |
| Stock image CSS | 681,638 | `72164307b5735dcd1c7b420b332408c3e4f4c23044468cef520f66ca2d118795` |
| Live `main.min.css` | 682,343 | `67c7c56879f65fea5345e0a06bcd9f72674642bab0698734aa5f845322782494` |
| Appended branding block | 705 | `1aff3c1d64bc59bc6217c5a24601c8a2f7504afc89f1b3223c77286b3de1229c` |

The live file passes `dep.startswith(stock)` exactly; the only delta is the
appended block. Its effects are:

- navbar background `#4d4c4c` in light, dark and midnight themes;
- light-mode page background `#f4f3ee`;
- a CJK-first font stack (`Microsoft YaHei`, `Noto Sans CJK SC`, etc.) applied
  broadly with `!important`, plus the AG Grid font variable.

The live `main.min.css.br` decompresses to exactly the same 682,343-byte CSS
(sha256 `67c7c568…`), so Brotli clients receive the branding too.

### 3.3 Other settings

No other visual change was found. The site language is `en_GB`, the user
language is `zh_CN`, the theme variant is default (`0`), and the per-user primary
colors are unset. The HTML title remains `Login - eLabFTW`.

## 4. Source baseline

| Item | Value |
| --- | --- |
| Upstream repository | <https://github.com/elabftw/elabftw> |
| Upstream tag | `6.0.9` (annotated tag object `ffc3da99…`, commit `ee270cac…`) |
| Upstream commit | `ee270cacf8b745ad2783168cad11dcb55f2e80a6` |
| Commit date | 2026-10-21 12:18:42 +0200 |
| License | AGPL-3.0-only (`LICENSE` retained unmodified) |
| Local branch | `wzhoulab/stage0` |
| Git remote | `upstream` → `https://github.com/elabftw/elabftw.git` (no push remote configured) |

The source checkout is a full clone with upstream history, not a tarball. The
6.0.9 tag is the closest verifiable source for the running image; the image
itself was built and published by upstream, so this repository does not claim
to reproduce the image digest bit-for-bit.

## 5. Recovered vs reconstructed

| Item | Status |
| --- | --- |
| Header logo | **Recovered byte-for-byte** from `branding` row 1 (no redraw). |
| Colour/font CSS | **Recovered byte-for-byte** as the appended delta between the stock image CSS and the live CSS. |
| Brotli payload | **Recovered content**: the live `.br` decompresses to the recovered CSS exactly. It was not re-compressed into the repository. |
| SCSS form of the CSS | **Reconstructed for source maintenance** from the recovered block, with selectors and values preserved. It is not an upstream file. |
| Service configuration | **Recovered** as the live Compose file and container inspection, captured in the backup. |
| Application code | No custom application code was found in the live instance; upstream 6.0.9 is the baseline. |

The source-level changes are therefore limited to a new SCSS partial, its import,
the branding asset, project tooling and documentation. No backend, database
schema or business feature was changed.
