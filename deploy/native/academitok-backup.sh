#!/usr/bin/env bash
set -euo pipefail
umask 077

backup_dir=/home/sticky/backups/academitok
password_file=/home/sticky/var/academitok/db-password
mkdir -p "$backup_dir"
export PGPASSWORD
PGPASSWORD=$(<"$password_file")
stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup_file="$backup_dir/academitok-$stamp.dump"
pg_dump -h 127.0.0.1 -p 5432 -U academitok -d academitok -Fc \
  -f "$backup_file.tmp"
mv "$backup_file.tmp" "$backup_file"
sha256sum "$backup_file" > "$backup_file.sha256"
find "$backup_dir" -maxdepth 1 -type f \
  \( -name 'academitok-*.dump' -o -name 'academitok-*.dump.sha256' \) \
  -mtime +14 -delete
