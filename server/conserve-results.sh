#!/bin/bash
# Conserves the results of a finished season in the "Results" table.
#
# Usage: ./conserve-results.sh <year> [options]
#   --apply          Write to the database (default: only create the SQL file)
#   --ssh <host>     Run psql on a remote docker host (default: this machine)
#   --replace        Overwrite results which are already stored for that season
#   --allow-empty    Accept rankings without any entry
#
# Env: BASE_URL (default https://xccup.net/api), DB_CONTAINER (default xccup-db)
#
# The server only reads stored results for seasons older than
# CURRENT_SCORING_VERSION_YEAR (service/ResultService.ts).

set -euo pipefail

BASE_URL=${BASE_URL:-https://xccup.net/api}
DB_CONTAINER=${DB_CONTAINER:-xccup-db}

die() {
  echo "Error: $*" >&2
  exit 1
}

usage() {
  sed -n '2,/^$/s/^# \{0,1\}//p' "$0"
  exit 1
}

YEAR=""
SSH_HOST=""
APPLY=false
REPLACE=false
ALLOW_EMPTY=false

while [ $# -gt 0 ]; do
  case "$1" in
    --apply) APPLY=true ;;
    --replace) REPLACE=true ;;
    --allow-empty) ALLOW_EMPTY=true ;;
    --ssh)
      [ $# -ge 2 ] || usage
      SSH_HOST=$2
      shift
      ;;
    [0-9][0-9][0-9][0-9]) YEAR=$1 ;;
    *) usage ;;
  esac
  shift
done

[ -n "$YEAR" ] || usage
for cmd in curl jq; do
  command -v "$cmd" >/dev/null || die "$cmd is not installed"
done

# For the current year the API answers with the active season, which may be a different one
[ "$YEAR" -lt "$(date +%Y)" ] || die "Only seasons of past years can be conserved"

fetch() {
  curl --fail --silent --show-error --retry 3 --max-time 120 "$BASE_URL/$1"
}

WORK_DIR=$(mktemp -d)
trap 'rm -rf "$WORK_DIR"' EXIT

SEASON=$(fetch seasons | jq -c --argjson year "$YEAR" '.[] | select(.year == $year)')
[ -n "$SEASON" ] || die "No season $YEAR found"

is_active() {
  jq -e --arg type "$1" '.activeRankings | index($type) != null' <<<"$SEASON" >/dev/null
}

# "type path" per line; type is the value of Results.type
rankings() {
  local class
  is_active overall && echo "overall results?year=$YEAR"
  is_active ladies && echo "ladies results?year=$YEAR&gender=F"
  for class in $(jq -r '.rankingClasses | keys[]' <<<"$SEASON"); do
    echo "$class results?year=$YEAR&rankingClass=$class"
  done
  is_active club && echo "club results/clubs?year=$YEAR"
  is_active team && echo "team results/teams?year=$YEAR"
  is_active seniors && echo "seniors results/seniors?year=$YEAR"
  is_active newcomer && echo "newcomer results/newcomer?year=$YEAR"
  is_active LUX && echo "LUX results/state/LUX?year=$YEAR"
  is_active RP && echo "RP results/state/RP?year=$YEAR"
  is_active HE && echo "HE results/state/HE?year=$YEAR"
  return 0
}

rankings >"$WORK_DIR/rankings"

SQL_FILE="results_$YEAR.sql"
TYPES=""
EMPTY=""

while read -r type path; do
  fetch "$path" >"$WORK_DIR/response.json" || die "Request failed: $path"
  jq -e '.values | type == "array"' "$WORK_DIR/response.json" >/dev/null ||
    die "Unexpected response: $path"

  count=$(jq '.values | length' "$WORK_DIR/response.json")
  printf '%-16s %5s entries\n' "$type" "$count"
  [ "$count" -gt 0 ] || EMPTY="$EMPTY $type"

  values=$(jq -c '.values' "$WORK_DIR/response.json")
  case "$values" in
    *'$xccup$'*) die "Data of $type contains the SQL quote delimiter" ;;
  esac

  printf 'INSERT INTO "Results" ("season", "type", "result", "createdAt", "updatedAt") VALUES (%s, '\''%s'\'', $xccup$%s$xccup$, now(), now());\n' \
    "$YEAR" "$type" "$values" >>"$WORK_DIR/inserts.sql"
  TYPES="$TYPES${TYPES:+, }'$type'"
done <"$WORK_DIR/rankings"

[ -n "$TYPES" ] || die "Season $YEAR has no active rankings"

{
  echo "BEGIN;"
  if [ "$REPLACE" = true ]; then
    echo "DELETE FROM \"Results\" WHERE \"season\" = $YEAR AND \"type\" IN ($TYPES);"
  else
    cat <<SQL
DO \$\$ BEGIN
  IF EXISTS (SELECT 1 FROM "Results" WHERE "season" = $YEAR AND "type" IN ($TYPES)) THEN
    RAISE EXCEPTION 'Results for season $YEAR are already stored (use --replace)';
  END IF;
END \$\$;
SQL
  fi
  cat "$WORK_DIR/inserts.sql"
  echo "COMMIT;"
} >"$SQL_FILE"

echo "SQL written to $SQL_FILE"

if [ -n "$EMPTY" ] && [ "$ALLOW_EMPTY" = false ]; then
  die "Empty rankings:$EMPTY - check them and rerun with --allow-empty if this is correct"
fi

if [ "$APPLY" = false ]; then
  echo "Dry run. Use --apply to write to the database."
  exit 0
fi

read -r -p "Write season $YEAR to the database on ${SSH_HOST:-this machine}? Type the year to confirm: " answer
[ "$answer" = "$YEAR" ] || die "Aborted"

# The credentials are taken from the environment of the db container
PSQL="docker exec -i $DB_CONTAINER sh -c 'psql --quiet -v ON_ERROR_STOP=1 -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\"'"

if [ -n "$SSH_HOST" ]; then
  ssh "$SSH_HOST" "$PSQL" <"$SQL_FILE"
else
  bash -c "$PSQL" <"$SQL_FILE"
fi

echo "Results of season $YEAR stored."
