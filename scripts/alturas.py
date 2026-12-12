"""Cruza las plantas de Manizales con las alturas estimadas de 2023.

Requiere Python 3, numpy, tifffile, imagecodecs y curl.
Fuente Google Open Buildings 2.5D Temporal, CC BY 4.0 (recorte y mediana).
https://sites.research.google/gr/open-buildings/temporal/
https://creativecommons.org/licenses/by/4.0/
El modelo emplea imágenes Sentinel-2 de 2023. Las alturas son orientativas.
"""

import io
import json
import math
import statistics
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import tifffile


ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".tmp"
DATA = ROOT / "public/data"
# Índice v1/manifests/8f_EPSG_32618_2023_06_30.json del catálogo de Google.
BASE = "https://storage.googleapis.com/open-buildings-temporal-data/v1/geotiffs/8e474_2023_06_30"
TILES = ("OCFiloigr_Q", "2nVzMz5dnaI", "8OJ_IRImWag", "f0SdHq0z2bo")
STEP = 2  # La pirámide a 2 m conserva el detalle efectivo del modelo (~4 m).
WGS84 = 6378137


def utm18n(lon, lat):
    """Proyección WGS 84 a EPSG:32618 en el sector de Manizales."""
    ecc = 0.0066943799901413165
    phi = np.radians(lat)
    t = np.tan(phi) ** 2
    e = ecc / (1 - ecc)
    c = e * np.cos(phi) ** 2
    a = np.cos(phi) * np.radians(lon + 75)
    n = WGS84 / np.sqrt(1 - ecc * np.sin(phi) ** 2)
    m = WGS84 * (
        (1 - ecc / 4 - 3 * ecc**2 / 64 - 5 * ecc**3 / 256) * phi
        - (3 * ecc / 8 + 3 * ecc**2 / 32 + 45 * ecc**3 / 1024) * np.sin(2 * phi)
        + (15 * ecc**2 / 256 + 45 * ecc**3 / 1024) * np.sin(4 * phi)
        - 35 * ecc**3 / 3072 * np.sin(6 * phi)
    )
    x = 5e5 + 0.9996 * n * (a + (1 - t + c) * a**3 / 6
                            + (5 - 18*t + t*t + 72*c - 58*e) * a**5 / 120)
    y = 0.9996 * (m + n * np.tan(phi) * (a**2 / 2
        + (5 - t + 9*c + 4*c*c) * a**4 / 24
        + (61 - 58*t + t*t + 600*c - 330*e) * a**6 / 720))
    return x, y


def window(tile, offset, length):
    """Lee únicamente los bytes que cubren la ventana requerida."""
    cached = CACHE / f"ob-{tile}-{offset}-{length}.bin"
    if cached.exists() and cached.stat().st_size == length:
        return cached.read_bytes()
    blob = subprocess.check_output([
        "curl", "-fsS", "--retry", "2", "--max-time", "45", "--max-filesize", str(length),
        "-r", f"{offset}-{offset + length - 1}", f"{BASE}/tile_{tile}.tif",
    ])
    if len(blob) != length:
        raise ValueError(f"Rango incompleto para {tile}")
    cached.write_bytes(blob)
    return blob


def heights_grid(x0, y0, width, height):
    grid = np.zeros((2, height, width), dtype=np.float32)
    with ThreadPoolExecutor(max_workers=5) as pool:
        for tile in TILES:
            with tifffile.TiffFile(io.BytesIO(window(tile, 0, 90_000))) as tif:
                page = next(p for p in tif.pages if p.imagewidth == 12500 // STEP)
                east, north = tif.pages[0].tags[33922].value[3:5]
                left, top = int((east - x0) / STEP), int((y0 - north) / STEP)
                size = page.tilewidth
                nt = math.ceil(page.imagewidth / size)
                assert page.tilelength == size and page.planarconfig == 2
                first = max(0, -left // size)
                last = min(nt, math.ceil((width - left) / size))
                if first >= last:
                    continue
                jobs = []
                for band in (1, 2):  # altura y confianza de presencia
                    for row in range(max(0, -top // size), min(nt, math.ceil((height - top) / size))):
                        index = band * nt**2 + row * nt
                        begin = page.dataoffsets[index + first]
                        end = page.dataoffsets[index + last - 1] + page.databytecounts[index + last - 1]
                        jobs.append((band - 1, row, index, begin, pool.submit(window, tile, begin, end - begin)))
                for band, row, index, begin, job in jobs:
                    blob = job.result()
                    for col in range(first, last):
                        i = index + col
                        offset = page.dataoffsets[i] - begin
                        data = page.decode(blob[offset:offset + page.databytecounts[i]], i)[0]
                        x, y = left + col*size, top + row*size
                        x1, y1 = max(0, x), max(0, y)
                        x2 = min(width, x + size, left + page.imagewidth)
                        y2 = min(height, y + size, top + page.imagelength)
                        grid[band, y1:y2, x1:x2] = data[0, y1-y:y2-y, x1-x:x2-x, 0]
    # Umbrales de visualización de la demo, sin equivalencia probabilística.
    h, presence = grid
    return np.where((presence >= 0.6) & (h >= 2.0) & (h <= 100), h, 0)


def sample(footprint, grid):
    """Mediana robusta de los centros de píxel interiores al polígono."""
    edges = list(zip(footprint, footprint[1:] + footprint[:1]))
    ys = [y for x, y in footprint]
    samples = []
    for row in range(math.ceil(min(ys) - 0.5), math.ceil(max(ys) - 0.5)):
        y = row + 0.5
        xs = sorted(math.ceil(x1 + (x2-x1)*(y-y1)/(y2-y1) - 0.5)
                    for (x1, y1), (x2, y2) in edges if (y1 > y) != (y2 > y))
        for start, stop in zip(xs[::2], xs[1::2]):
            samples.extend(grid[row, start:stop].tolist())
    valid = [v for v in samples if v]
    if len(valid) < max(3, len(samples) * 0.4):
        return 0
    return round(statistics.median(valid))


def main():
    CACHE.mkdir(exist_ok=True)
    city = json.loads((DATA / "manizales.json").read_text())
    footprints = city["buildings"]
    points = np.array([v for p in footprints for v in p[1:]]).reshape(-1, 2)
    phi = math.radians(city["lat"])
    radius = WGS84 * math.cos(phi)
    lon = city["lon"] + np.degrees(points[:, 0] / radius)
    lat = np.degrees(np.arctan(np.sinh(math.asinh(math.tan(phi)) - points[:, 1] / radius)))
    x, y = utm18n(lon, lat)
    x0, y0 = math.floor(x.min()/STEP)*STEP, math.ceil(y.max()/STEP)*STEP
    px, py = (x - x0) / STEP, (y0 - y) / STEP
    grid = heights_grid(x0, y0, math.ceil(px.max()), math.ceil(py.max()))
    vertices = list(zip(px.tolist(), py.tolist()))
    values = []
    offset = 0
    for building in footprints:
        end = offset + len(building) // 2
        values.append(sample(vertices[offset:end], grid))
        offset = end
    assert offset == len(vertices) and any(values)
    (DATA / "alturas.json").write_text(json.dumps(values, separators=(",", ":")))
    print(f"Alturas estimadas para {sum(bool(i) for i in values)} de {len(values)} plantas")


if __name__ == "__main__":
    main()
