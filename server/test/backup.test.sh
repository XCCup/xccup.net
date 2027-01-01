#!/bin/bash
# Regression test using synthetic dumps and files only, no Docker daemon.
set -euo pipefail

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
script="$script_dir/../backup.sh"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
project="$tmp/project with spaces"
mkdir -p "$tmp/bin" "$project/backups" "$project/data"

cat > "$tmp/bin/docker" <<'STUB'
#!/bin/bash
set -eu
[[ "$PGPASSWORD" == 'password with spaces $' ]]
expected=(exec -i --env PGPASSWORD xccup-db pg_dump --no-password '--username=test user' '--dbname=test db')
[[ "$#" == "${#expected[@]}" ]]
for arg in "${expected[@]}"; do
    [[ "$1" == "$arg" ]]
    shift
done
if [[ "${FAIL_DUMP:-0}" == 1 ]]; then
    printf '%s\n' '-- partial SQL output'
    exit 42
fi
printf '%s\n' '-- replacement SQL' 'SELECT 1;'
STUB
chmod +x "$tmp/bin/docker"

export PATH="$tmp/bin:$PATH"
export DB_PASSWORD='password with spaces $' DB_USERNAME='test user'
export DB_NAME='test db' PROJECT_FOLDER="$project"

# Test both the existing rotation filename and the existing data archive.
sql="$project/backups/postgres_$(date +'%A').sql.gz"
archive="$project/backups/xccup-data-backup.tar.gz"
printf '%s\n' '-- previous good SQL' | gzip > "$sql"
printf '%s\n' 'previous data' > "$project/data/sample.txt"
tar -czf "$archive" -C "$project" data/
cp -- "$sql" "$tmp/old.sql.gz"
cp -- "$archive" "$tmp/old.tar.gz"
printf '%s\n' 'replacement data' > "$project/data/sample.txt"

assert_previous_backup() {
    cmp -- "$sql" "$tmp/old.sql.gz"
    cmp -- "$archive" "$tmp/old.tar.gz"
    [[ -z "$(find "$project/backups" -maxdepth 1 -name '.*' -print)" ]]
    ! grep -Eq 'Dump OK|All done' "$tmp/log"
}

# A successful gzip must not hide a failed dump with partial output.
if FAIL_DUMP=1 bash "$script" > "$tmp/log" 2>&1; then
    echo "Expected failed dump to return nonzero" >&2
    exit 1
fi
assert_previous_backup
echo "PASS: failed dump preserves both previous archives"

# A failed data archive must also leave both previous archives intact.
mv -- "$project/data" "$project/data-unavailable"
if bash "$script" > "$tmp/log" 2>&1; then
    echo "Expected failed tar to return nonzero" >&2
    exit 1
fi
assert_previous_backup
mv -- "$project/data-unavailable" "$project/data"
echo "PASS: failed archive preserves both previous archives"

bash "$script" > "$tmp/log" 2>&1
grep -Fxq 'Dump OK' "$tmp/log"
grep -Fxq 'All done' "$tmp/log"
gzip -t -- "$sql"
[[ "$(gzip -dc -- "$sql")" == $'-- replacement SQL\nSELECT 1;' ]]
[[ "$(tar -xOzf "$archive" data/sample.txt)" == 'replacement data' ]]
[[ -z "$(find "$project/backups" -maxdepth 1 -name '.*' -print)" ]]
[[ "$(stat -c '%a' "$sql")" == 600 ]]
[[ "$(stat -c '%a' "$archive")" == 600 ]]
echo "PASS: successful run replaces both archives with valid, private files"
