#!/usr/bin/env bash
# Works through the last N UTC days, the latest three first, then the rest of that week, then older ones, and saves each day that isn't in the archive branch yet.
set -euo pipefail
N=${1:-55}; OUT=$PWD/_archive; TMP=${RUNNER_TEMP:-/tmp}/day
git config --global user.name 'github-actions[bot]'
git config --global user.email '41898282+github-actions[bot]@users.noreply.github.com'
found=$(git ls-remote --heads origin refs/heads/archive)
if [ -n "$found" ]; then git fetch --depth 1 origin archive && git worktree add --detach "$OUT" FETCH_HEAD && rm -f "$OUT/.git"; else mkdir -p "$OUT"; fi
node --max-old-space-size=8000 recorder/lib/clean.mjs "$OUT" || echo "::warning::The archive could not be cleaned"
RULES=$(grep -oP 'RULES_VERSION = \K\d+' recorder/backfill.mjs)
failed=0
for i in $(seq $((N < 3 ? N : 3)) -1 1) $(seq $((N < 7 ? N : 7)) -1 4) $(seq "$N" -1 8); do
  day=$(date -u -d "-$i day" +%F); have=$(node -p "try{JSON.parse(fs.readFileSync('$OUT/state/versions.json'))['$day']??0}catch{0}")
  [ "$have" = "$RULES" ] && continue
  year=${day%%-*}
  # Each year has its own archive, which can appear days after New Year. Until then its days are skipped and the older ones still load.
  list=$(curl -fsSL --retry 3 "https://raw.githubusercontent.com/adsblol/globe_history_$year/main/PREFERRED_RELEASES.txt") || { echo "::warning::$day: no list for $year yet"; continue; }
  urls=$(grep "/v${day//-/.}-planes-readsb-" <<<"$list" | head -1 | tr ',' '\n' || true)
  # Some days list a whole .tar beside the split .tar.aa, .tar.ab: two copies, and joining them breaks the archive.
  if grep -q '\.tar\.aa$' <<<"$urls"; then urls=$(grep '\.tar\.a[a-z]$' <<<"$urls"); fi
  if [ -z "$urls" ]; then echo "$day: not published yet"; continue; fi
  rm -rf "$TMP" && mkdir -p "$TMP" && echo "$day: downloading" && date -u
  # The archive's other server usually has its own copy of the day, for when the preferred one is damaged.
  if [[ $urls == *readsb-staging-* ]]; then other=${urls//readsb-staging-/readsb-prod-}; else other=${urls//readsb-prod-/readsb-staging-}; fi
  got=
  for copy in "$urls" "$other"; do
    rm -rf "$TMP" && mkdir -p "$TMP"
    if (for u in $copy; do curl -fsSL --retry 3 "$u" || exit 1; done) | tar -xf - -C "$TMP" --wildcards '*trace_full_*' \
       && node --max-old-space-size=12000 recorder/backfill.mjs --src "$TMP" --day "$day" --out "$OUT"; then got=1; break; fi
    echo "$day: this copy could not be used: ${copy%%$'\n'*}"
  done
  # One bad day must not stop the others; it is tried again on the next run.
  if [ -n "$got" ]; then
    cutoff=$(date -u -d '-60 day' +%F)
    for d in "$OUT"/tracks/* "$OUT"/state/open/*; do if [[ "$(basename "$d" .json)" < "$cutoff" ]]; then rm -rf "$d"; fi; done
    (cd "$OUT" && rm -rf .git && git init -q -b archive && git add -A && git commit -qm "Archive through $day" && git push -qf "$PUSH_URL" archive; rm -rf .git)
  else echo "::warning::$day failed"; failed=1; fi
  date -u; df -h "$TMP" | tail -1
done
rm -rf "$TMP"; exit $failed
