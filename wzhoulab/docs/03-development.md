# Development environment

This is the official eLabFTW hybrid dev setup (`containers/elabdev`) with a
wzhoulab isolation layer. The PHP/JS source is bind-mounted from this checkout
and served by a local Docker container; nothing is shared with the live WSL
instance.

## 1. Prerequisites

- Docker Engine and the Compose plugin, usable without `sudo`.
- `openssl` (present on the WSL host).
- Optional: `mkcert`. Upstream recommends it, but this host cannot install a
  system CA (no usable `sudo`), so `wzhoulab/dev/init.sh` falls back to a
  self-signed certificate for `elab.localhost`.

## 2. First start

```bash
cd /home/yangeforever/HUB_Devlopment
./wzhoulab/dev/init.sh
```

The script creates `.dev/`, generates a certificate, builds the dev images,
starts the containers, installs Yarn/Composer dependencies, builds assets,
creates a **Dev-only representative dataset** with `bin/init db:populate`
(the seed may be replaced independently), and installs the wzhoulab header logo.

Then open:

- <https://elab.localhost:3148>
- Demo user: `toto@yopmail.com` / `totototototo` (created by `db:populate`)

The certificate is self-signed, so the browser shows a warning once. This is a
local development instance; it does not affect the live site.

## 3. Daily commands

```bash
./wzhoulab/dev/up.sh       # start, wait for health
./wzhoulab/dev/down.sh     # stop; .dev/ is kept
./wzhoulab/dev/apply-branding.sh  # re-apply header logo after a DB reset
```

Useful direct commands:

```bash
docker compose \
  -p wzhoulab-hub-dev \
  -f containers/elabdev/docker-compose.yml \
  -f wzhoulab/dev/compose.override.yml ps

docker logs -f wzhoulab-hub-dev-web
docker exec -it wzhoulab-hub-dev-web sh
docker exec -it wzhoulab-hub-dev-mysql \
  sh -c 'mysql -uelabftw -p"$MYSQL_PASSWORD" elabftw'
```

The upstream docs use plain `elabftw` container names. Here every container is
prefixed, because `elabftw` is already the live container name. Always use the
wrapper scripts or the `-p wzhoulab-hub-dev` form above.

## 4. Isolation from the live instance

| Resource | Live | Development |
| --- | --- | --- |
| Compose project | `elabftw` | `wzhoulab-hub-dev` |
| Web container | `elabftw` | `wzhoulab-hub-dev-web` |
| Database container | `elabftw-mysql` | `wzhoulab-hub-dev-mysql` |
| Network | `elabftw_elabftw-net` | `wzhoulab-hub-dev-net` |
| Web port | `127.0.0.1:8443` | `127.0.0.1:3148` |
| Site URL | `https://localhost:8443` | `https://elab.localhost:3148` |
| Data | `/home/yangeforever/elabftw/data` | `.dev/` (gitignored) |
| Database | real lab data | Dev-only representative data, disposable |
| DB password | live secret, not in repo | dev-only `secr3t` from upstream dev compose |

The dev override also names the network explicitly, so Compose cannot attach
the dev containers to the live network even if the project name is changed.

## 5. Working on the source

The whole checkout is mounted at `/elabftw`. PHP and Twig edits are visible
immediately. Frontend assets must be rebuilt:

```bash
docker exec -w /elabftw wzhoulab-hub-dev-web yarn buildall:dev
# or, while iterating on JS/SCSS:
docker exec -w /elabftw wzhoulab-hub-dev-web yarn watchjs
```

Run focused checks:

```bash
docker exec -w /elabftw wzhoulab-hub-dev-web yarn csslint
docker exec -w /elabftw wzhoulab-hub-dev-web yarn buildall:dev
```

Generated files (`web/assets/*.min.css`, `*.br`, `*.bundle.js`, `vendor/`,
`node_modules/`) are ignored, as in upstream. The tracked branding source is
`src/scss/_wzhoulab.scss` plus the import at the end of `src/scss/main.scss`.

The header logo is not a compiled asset. eLabFTW stores it in the `branding`
table, so it is installed by `wzhoulab/dev/apply-branding.sh` after the database
exists. The source asset and provenance are in `wzhoulab/branding/`.

## 6. Database reset

A reset only affects `.dev/`; it cannot touch the live database.

```bash
./wzhoulab/dev/down.sh
# The MySQL data directory is owned by the container's mapped MySQL UID,
# so the host user cannot delete it directly. Remove it through a one-shot
# container, then delete the rest of .dev/ as the host user.
docker run --rm -v "$PWD/.dev:/target" --entrypoint sh mysql:8.4 \
  -c 'rm -rf /target/mysql'
rm -rf .dev
./wzhoulab/dev/init.sh
```

This is intentionally manual and destructive only inside `.dev/`. There is no
broad `clean.sh` wrapper, to avoid a dangerous helper in a repository that also
sits next to real data.

## 7. Updating from upstream

```bash
git fetch upstream --tags
git switch -c wzhoulab/update-6.x
git merge 6.x.y
```

Then resolve conflicts around the final `meta.load-css('wzhoulab')` import,
rebuild assets, re-run the branding script and repeat the smoke checks in
[`04-stage0-report.md`](04-stage0-report.md).

**Before applying any upstream migration**, run
[`../dev/check-upstream-migration.sh`](../dev/check-upstream-migration.sh).
It intentionally stops because upstream schema 225–228 collide with wHub's
Projects/activity/plans/members migrations. Never assume upstream 225–228 were
applied from the wHub schema number. See
[05-upstream-migrations.md](05-upstream-migrations.md). Do not deploy an
upstream version to the live instance as part of this repository's development.

## 8. Known limitations

- TLS is self-signed; no mkcert CA was installed because system-level changes
  were unavailable. `curl` needs `-k` / `--resolve`.
- The development image is built locally from source and is not identical to
  the published `elabimg:6.0.9` digest.
- OpenCloning runs as an internal dev dependency; its version may differ from
  the live addon until pinned in a later stage.
- Dev data is disposable fake data. Real lab data must not be copied into it.
- The private `origin` is configured; pushing development changes requires
  explicit authorization.
- The CSS uses a broad `!important` font rule inherited from the live
  customisation. It is preserved for parity, not presented as ideal styling.
