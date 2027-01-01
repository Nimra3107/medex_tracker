#!/bin/sh
# Database backup. DB_URL = Supabase > Connect > connection string. Requires pg_dump.
set -eu
: "${DB_URL:?Set DB_URL}"
umask 077
mkdir -p backups
pg_dump "$DB_URL" -Fc --schema=public --schema=private --schema=auth -f "backups/pharmacy-$(date +%F-%H%M).dump"
echo "Backup created. Keep this file somewhere safe."
