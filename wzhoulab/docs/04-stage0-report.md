# Stage 0 report

Completed: 2026-10-26 (America/New_York).
Branch: `wzhoulab/stage0`, based on upstream tag `6.0.9`
(commit `ee270cacf8b745ad2783168cad11dcb55f2e80a6`).

## Acceptance checklist

| Criterion | Result | Evidence |
| --- | --- | --- |
| Live WSL instance and entered resources intact | **Pass** | Live containers still healthy; `https://localhost:8443/login.php` → 200; counts unchanged: 1 user, 22 resources, 11 uploads, 0 experiments |
| Verifiable data backup | **Pass** | `.backups/stage0-20261026T232946/`; SQL restored into an isolated MySQL container with matching counts and branding hashes; archive/upload hashes verified |
| Current version and source provenance recorded | **Pass** | [Baseline](01-baseline.md): image `elabftw/elabimg:6.0.9`, digest `sha256:4c81f752…`, upstream tag `6.0.9`, commit `ee270cac…` |
| Independent development instance starts | **Pass** | `wzhoulab-hub-dev` project; five containers running (web/MySQL healthy); web on `127.0.0.1:3148`, isolated network `wzhoulab-hub-dev-net` |
| wzhoulab logo and colours render in development | **Pass** | Branding endpoint serves PNG sha256 `7f4eb6ad…`; served CSS contains `#4d4c4c`, `#f4f3ee`, `Microsoft YaHei`; smoke test passes |
| Experiment and resource core entry points usable | **Pass** | Demo login → dashboard; `experiments.php` 200; `database.php` 200 with fake resources |
| All source changes traceable in Git | **Pass** | Tracked SCSS partial/import, branding asset, dev tooling and docs; local commits on `wzhoulab/stage0` |
| Concise startup notes, completed items and limitations | **Pass** | [Development notes](03-development.md) and this report |

## Verification performed

### Live instance

- `docker ps`: `elabftw` healthy, `elabftw-mysql` healthy, `elabftw-opencloning` up.
- `curl -k https://localhost:8443/login.php`: HTTP 200.
- Read-only SQL counts before and after: 1 user, 1 team, 22 resources, 0
  experiments, 11 uploaded files, 4 branding rows.
- The live image tag still points to the original digest
  `sha256:4c81f752585fff42b3a1773305c35117c4756baa31263957cc965aa91ae1000d`;
  the locally built dev image is tagged separately as
  `wzhoulab-hub-dev-elabimg:latest`.

### Backup

- `mysqldump` (283,160 bytes) restored into a throw-away `mysql:8.4`
  container: users 1, items 22, experiments 0, uploads 11, branding 4.
- All four restored branding hashes matched the live rows.
- 11/11 uploaded files matched the archive by SHA-256.
- The throw-away restore container was removed afterwards.

### Development instance

```text
PASS  web container healthy
PASS  login page 200 with CSRF token
PASS  demo login reaches dashboard
PASS  experiments entry point 200
PASS  resources entry point 200
PASS  branding endpoint serves the wzhoulab logo byte-for-byte
PASS  served CSS contains wzhoulab colours and font stack
All smoke checks passed.
```

`yarn csslint` also passes for the modified SCSS.

Dev database is fake `db:populate` data: 79 users, 209 experiments, 315
resources, 67 uploads, 4 branding rows. It is not a copy of the live data.

### Visual verification

A headless Chromium run against the dev instance logged in with the demo
account and captured the header and dashboard:

![wzhoulab header in the dev instance](dev-header.png)

![Dev dashboard with branding](dev-dashboard.png)

Computed styles on the dev page (not just the stylesheet text):

```text
nav background   rgb(77, 76, 76)      # #4d4c4c
body background  rgb(244, 243, 238)   # #f4f3ee
body font        "Microsoft YaHei", 微软雅黑, "PingFang SC", ...
header logo      /api/v2/instance/branding/1?format=binary, 330×120
```

The screenshots contain only generated demo data. The debug footer at the
bottom is eLabFTW's `DEV_MODE` output and is not present in production.

The same header region was captured from the live instance and the dev
instance; the two PNGs are **pixel-identical** (sha256
`a9444d930c2bd9d63d9b5f62ef25878d4c9a6de8151d55749d3aae2328510e23`), and the
computed navbar/background/font values match. This is the direct parity check
for the recovered visual branding.

## Changes introduced

| Change | Type |
| --- | --- |
| `src/scss/_wzhoulab.scss` | New SCSS partial with the recovered colours and font stack |
| `src/scss/main.scss` | One import at the end of the entry file |
| `wzhoulab/branding/logo-header.png` | Exact recovered header logo |
| `wzhoulab/dev/compose.override.yml` | Isolated project/containers/network/volumes/ports |
| `wzhoulab/dev/*.sh` | Init, start, stop, branding and smoke-test helpers |
| `wzhoulab/docs/*` | Baseline, backup, development and this report |
| `README.md`, `.gitignore` | Project banner and local-state exclusions |

No application PHP, database schema, upstream test or business feature was
modified.

## Remaining limitations

1. **TLS trust** — no system CA was installed (no usable `sudo`); the dev site
   uses a self-signed certificate for `elab.localhost`. The browser warning is
   expected. `mkcert` is used automatically if it becomes available.
2. **Image parity** — the dev web image is built locally from source; it is not
   byte-identical to the published `elabimg:6.0.9` digest.
3. **CSS ordering** — the recovered block is a dedicated final partial of
   `main.scss`, but Webpack can append third-party CSS after it. The recovered
   rules are variable assignments and `!important` declarations, so they still
   win; the served CSS is checked by the smoke test.
4. **OpenCloning** — the dev compose reuses upstream's current dev image; its
   tag currently resolves to the same image ID as the live `v1.3.5` addon, but
   that is not a pinned guarantee.
5. **Fake data only** — the dev database contains generated data. No real lab
   record or attachment was copied into it.
6. **No remote writes** — only the `upstream` remote exists. Commits are local;
   nothing was pushed, and no release was published.
7. **Scope** — no frontend redesign, CRAFT integration, schema change, desktop
   packaging or deployment automation was attempted.

## Suggested next work

- Decide the authorized Git hosting target and push `wzhoulab/stage0`.
- Add a pinned OpenCloning dev image and a repeatable upgrade checklist.
- Add browser-level regression coverage (the current smoke test is HTTP-level).
- Plan the first frontend-only milestone against this baseline.
