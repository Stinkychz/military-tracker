#!/usr/bin/env bash
# Works through the last N UTC days, oldest first, and saves each day that isn't in the archive branch yet.
set -euo pipefail
N=${1:-7}; OUT=$PWD/_archive; TMP=${RUNNER_TEMP:-/tmp}/day
git config --global user.name 'github-actions[bot]'
git config --global user.email '41898282+github-actions[bot]@users.noreply.github.com'
found=$(git ls-remote --heads origin refs/heads/archive)
if [ -n "$found" ]; then git fetch --depth 1 origin archive && git worktree add --detach "$OUT" FETCH_HEAD && rm -f "$OUT/.git"; else mkdir -p "$OUT"; fi
failed=0
for i in $(seq "$N" -1 1); do
  day=$(date -u -d "-$i day" +%F); [ -f "$OUT/events/$day.json" ] && continue
  year=${day%%-*}
  list=$(curl -fsSL --retry 3 "https://raw.githubusercontent.com/adsblol/globe_history_$year/main/PREFERRED_RELEASES.txt")
  urls=$(grep "/v${day//-/.}-planes-readsb-" <<<"$list" | head -1 | tr ',' '\n' || true)
  if [ -z "$urls" ]; then echo "$day: not published yet"; continue; fi
  rm -rf "$TMP" && mkdir -p "$TMP" && echo "$day: downloading" && date -u
  # One bad day must not stop the others; it is tried again on the next run.
  if (for u in $urls; do curl -fsSL --retry 3 "$u" || exit 1; done) | tar -xf - -C "$TMP" --wildcards '*trace_full_*' \
     && node --max-old-space-size=12000 recorder/backfill.mjs --src "$TMP" --day "$day" --out "$OUT"; then
    cutoff=$(date -u -d '-30 day' +%F)
    for d in "$OUT"/tracks/*; do [[ "$(basename "$d")" < "$cutoff" ]] && rm -rf "$d"; done
    (cd "$OUT" && rm -rf .git && git init -q -b archive && git add -A && git commit -qm "Archive through $day" && git push -qf "$PUSH_URL" archive; rm -rf .git)
  else echo "::warning::$day failed"; failed=1; fi
  date -u; df -h "$TMP" | tail -1
done
rm -rf "$TMP"; exit $failed
