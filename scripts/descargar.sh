#!/bin/bash
set -eu
mkdir -p .tmp
curl -fsSL 'https://tiles.openfreemap.org/planet' -o .tmp/ofm.json
base=$(node -p "require('./.tmp/ofm.json').tiles[0].split('{z}')[0]")
for x in 4754 4755 4756 4757; do
  for y in 7960 7961; do
    curl --compressed -fsSL --retry 2 "${base}14/$x/$y.pbf" -o ".tmp/$x-$y.pbf"
  done
done
for x in 2377 2378; do
  curl -fsSL --retry 2 "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/$x/3980.png" -o ".tmp/$x-3980.png"
done
curl -fsSL 'https://datosdelterremoto.org/data/public/municipios/manizales/evidencia.json' -o .tmp/evidencia.json
