#!/usr/bin/env bash
# Puts DIR/aircraft.json on branch "live" as its only commit. Does nothing when there is no new file.
set -euo pipefail
cd "$1"; [ -f aircraft.json ] || exit 0
rm -rf .git; git init -q -b live; git add aircraft.json
git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit -qm "Aircraft $(date -u +%FT%TZ)"
git push -qf "https://x-access-token:$GITHUB_TOKEN@github.com/$GITHUB_REPOSITORY" live
