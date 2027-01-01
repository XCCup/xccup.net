#!/bin/bash
set -euo pipefail

# Set these in the environment or configure the defaults on the backup host.
DB_PASSWORD=${DB_PASSWORD-}
DB_USERNAME=${DB_USERNAME-}
DB_NAME=${DB_NAME-}
PROJECT_FOLDER=${PROJECT_FOLDER-}

: "${DB_USERNAME:?Set DB_USERNAME}"
: "${DB_NAME:?Set DB_NAME}"
: "${PROJECT_FOLDER:?Set PROJECT_FOLDER}"

# Restrict newly created backups and temporary files to the backup user.
umask 077
cd -- "$PROJECT_FOLDER"
backup_dir="$PWD/backups"
filename=postgres_$(date +'%A')
sql_backup="$backup_dir/$filename.sql.gz"
data_backup="$backup_dir/xccup-data-backup.tar.gz"

# Stage both archives on the same filesystem as their final destinations.
# Never truncate a previously successful backup while generating a new one.
sql_tmp=
data_tmp=
cleanup() {
    if [[ -n "$sql_tmp" ]]; then rm -f -- "$sql_tmp"; fi
    if [[ -n "$data_tmp" ]]; then rm -f -- "$data_tmp"; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
sql_tmp=$(mktemp "$backup_dir/.$filename.sql.gz.XXXXXX")
data_tmp=$(mktemp "$backup_dir/.xccup-data-backup.tar.gz.XXXXXX")

# pipefail ensures a failed pg_dump fails the entire pipeline.
# Pass the password via the environment instead of interpolating shell code.
PGPASSWORD="$DB_PASSWORD" docker exec -i --env PGPASSWORD xccup-db \
    pg_dump --no-password --username="$DB_USERNAME" --dbname="$DB_NAME" \
    | gzip > "$sql_tmp"
gzip -t -- "$sql_tmp"

tar -czf "$data_tmp" data/
tar -tzf "$data_tmp" > /dev/null

# Publish only after both commands and archive checks have succeeded.
# Each replacement is atomic; the legacy filenames/rotation remain unchanged.
mv -fT -- "$sql_tmp" "$sql_backup"
sql_tmp=
mv -fT -- "$data_tmp" "$data_backup"
data_tmp=
echo "Dump OK"
echo "All done"

# Archive checks do not prove that the database can be restored.
# Regularly restore a copy into an isolated database and fail on SQL errors,
# e.g. using psql -X -v ON_ERROR_STOP=1 against that isolated target.
