#!/usr/bin/env bash
# Rebuild ../data from open map data. Downloads about 1.5 GB into ./work (not committed).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p work/tiles
ln -sfn "$(cd .. && pwd)" work/site
cd work
[ -f pt.parquet ] || python3 ../pull_roads.py
[ -f lu.parquet ] || python3 ../pull_protected.py
[ -f dv.parquet ] || python3 ../pull_places.py
[ -f pl.parquet ] || python3 ../pull_services.py
if [ ! -d wa ]; then npm pack world-atlas@2.0.2; mkdir wa; tar xzf world-atlas-2.0.2.tgz -C wa; fi
python3 ../build_routes.py
python3 ../finish_data.py
