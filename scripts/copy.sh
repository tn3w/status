#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

fetch() { curl --fail --silent --show-error --retry 3 --max-time 60 "$@"; }

for site in tn3w.dev shlf.bid; do
    copy=_site/$site
    mkdir -p "$copy/api/page"
    cp -r public/. "$copy"
    rm -r "$copy/.well-known"
    grep -rlF '{{' "$copy" | xargs sed -i "s/{{host}}/status.$site/g; s/{{site}}/$site/g"
    for path in status page/24h page/30d; do
        fetch "https://status.$site/api/$path" -o "$copy/api/$path"
    done
done
echo '<!doctype html><title>Status</title><a href="tn3w.dev/">tn3w.dev</a> <a href="shlf.bid/">shlf.bid</a>' \
    > _site/index.html
