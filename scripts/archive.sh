#!/bin/bash
set -euo pipefail

day=$(date -u -d yesterday +%F)
[ "$(date -u +%H)" -ge 1 ] || exit 0
[ ! -d "tn3w.dev/$day" ] || exit 0

for site in tn3w.dev shlf.bid; do
    folder=$site/$day
    mkdir -p "$folder"
    for kind in minute hour day probe world traffic-hour traffic-day; do
        curl --fail --silent --show-error --retry 3 --max-time 60 \
            "https://status.$site/api/$kind/$day" -o "$folder/$kind.json"
    done
done

git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git add .
git commit --quiet --message "Add $day"
git push --quiet
