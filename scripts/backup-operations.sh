#!/usr/bin/env bash
# Run as a private hosting account. Keep the destination outside all web roots.
set -euo pipefail
umask 077
: "${ALFA_BACKUP_DIR:?Set a private absolute backup directory}"
: "${ALFA_DB_CNF:?Set a private MariaDB client options file with [client] credentials}"
: "${ALFA_DB_NAME:?Set the ERP database name}"
[[ "$ALFA_DB_NAME" =~ ^[A-Za-z0-9_]+$ && "$ALFA_BACKUP_DIR" = /* && "$ALFA_DB_CNF" = /* ]]
root="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$ALFA_BACKUP_DIR"
dest="$(cd "$ALFA_BACKUP_DIR" && pwd -P)"
[[ "$dest/" != "$root/"* ]] || exit 2
temp="$(mktemp -d "$dest/.alfa-XXXXXXXX")"
trap 'rm -rf -- "$temp"' EXIT
dump=mariadb-dump
command -v "$dump" >/dev/null || dump=mysqldump
"$dump" --defaults-extra-file="$ALFA_DB_CNF" --single-transaction --quick --hex-blob --triggers --no-tablespaces "$ALFA_DB_NAME" | gzip > "$temp/database.sql.gz"
gzip -t "$temp/database.sql.gz"
tar -C "$root/server" -czf "$temp/uploads.tgz" uploads
tar -tzf "$temp/uploads.tgz" >/dev/null
(cd "$temp"; sha256sum database.sql.gz uploads.tgz > SHA256SUMS)
name="$dest/alfa-$(date -u +%Y%m%dT%H%M%SZ)-$$"
mv "$temp" "$name"
trap - EXIT
printf 'Created private snapshot in %s\n' "$name"
