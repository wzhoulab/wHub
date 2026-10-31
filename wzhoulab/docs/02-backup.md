# Stage 0 backup and restore record

## 1. Where the backup is

```
.backups/stage0-20261026T232946/
```

The directory is mode `0700`, every file is mode `0600`, and the whole
`.backups/` tree is ignored by Git. It contains real uploaded files, TLS keys,
database contents and credentials. **Never commit it, copy it into an issue, or
attach it to a chat.**

| File | Size (bytes) | sha256 |
| --- | ---: | --- |
| `elabftw.sql` | 283,160 | `8dc88732c759d4a7c3c5f89e55309eec9f0db73a578b2a2f91d18c9d82a1a02e` |
| `instance-files.tar.gz` | 333,079 | `9b2c988a7cc4d301d2fd6fb2b272ac7b3b3abcac83f8b974d76791d04838df6b` |
| `docker-compose.yml` | 2,875 | `408ede04e5c2a969dd99d06ecb161cf2ccec453c3a897d53b65267f45d1c9c67` |
| `main.min.css` | 682,343 | `67c7c56879f65fea5345e0a06bcd9f72674642bab0698734aa5f845322782494` |
| `main.min.css.br` | 113,384 | `390fa5c17c68d1c1dc6e024031e22651e81f6dc11551601b4b7dce2718869b3f` |
| `containers-inspect.json` | 36,079 | `70cf39738d80c63af467357c2ac67d52a0e0fde10d4bb4aba92575da7a6f05b0` |
| `images-inspect.json` | 14,017 | `5048b547ff610e4bf726469badfcd975b50244101da803e8bf660cd3db420dcc` |

`SHA256SUMS` inside the backup records all of the above and the four extracted
branding assets. `data/mysql` is intentionally **not** copied as raw files:
the consistent logical dump in `elabftw.sql` is the restorable database backup.

## 2. What the backup contains

- **Database** — `mysqldump` of `elabftw` with `--single-transaction`,
  `--hex-blob`, `--routines`, `--triggers`, `--events`, `--no-tablespaces`.
  Includes schema, 22 resources, 11 uploads rows, users, config and the four
  branding blobs.
- **Files** — `data/web` (11 uploaded `.gbk` files), `data/exports` (empty),
  `certs/` (TLS key and certificate), `theme/` (custom CSS and Brotli payload),
  `docker-compose.yml`, `README.md`, `install.sh`.
- **Runtime metadata** — `docker inspect` of the three live containers and
  the three pinned images, including image digests.
- **Branding** — the four raw `branding` rows (`branding-1.bin` … `-4.bin`).
  Row 1 is the exact custom header logo.

## 3. Verification performed

1. `gzip -t instance-files.tar.gz` passed.
2. Every one of the 11 uploaded files was extracted from the archive and
   SHA-256-compared with the live file: all matched.
3. The SQL dump ends with `-- Dump completed` and contains 85 `CREATE TABLE`
   statements.
4. The dump was restored into a throw-away `mysql:8.4` container with its own
   container name, database and credentials. Restored counts matched the live
   instance exactly:

   | Check | Live | Restored |
   | --- | ---: | ---: |
   | users | 1 | 1 |
   | items | 22 | 22 |
   | experiments | 0 | 0 |
   | uploads | 11 | 11 |
   | branding rows | 4 | 4 |

5. The restored branding hashes matched all four live rows, including the
   custom logo (`45f7251e…` MD5, 21,407 bytes).

The temporary restore container was removed after verification. The live
database and uploads were never written to by the backup process.

## 4. Restore procedure (do not run against the live stack casually)

Restoring over the live instance is destructive and requires explicit approval.
The safe pattern is to restore into a **new** database/container first:

```bash
cd /home/yangeforever/Lab_Software_Development/wHub
BK=.backups/stage0-20261026T232946

# 1. New, isolated MySQL container (no host port, no live network)
docker run -d --name hub-restore-test \
  -e MYSQL_ROOT_PASSWORD='change-me' \
  -e MYSQL_DATABASE=elabftw \
  -e MYSQL_USER=elabftw \
  -e MYSQL_PASSWORD='change-me' \
  mysql:8.4

# 2. Wait for readiness, then import
docker exec -i hub-restore-test \
  mysql -uelabftw -p'change-me' elabftw < "$BK/elabftw.sql"

# 3. Compare counts before touching anything real
docker exec hub-restore-test mysql -N -B -uelabftw -p'change-me' elabftw \
  -e "SELECT COUNT(*) FROM items; SELECT COUNT(*) FROM uploads; SELECT COUNT(*) FROM branding;"

# 4. Remove the scratch container when done
docker rm -f hub-restore-test
```

For a real restore, stop the live web container first, restore the database,
extract `data/web` to a **new** directory, point `docker-compose.yml` at it, and
only then start the app. Keep the current backup until the restored instance
has been checked. A complete restore runbook is intentionally deferred to a
later stage; Stage 0 only guarantees a verified, restorable snapshot.
