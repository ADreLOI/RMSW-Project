"""Route each survey entrance to its harbour access on the NOAA NAD83 DEM.

Usage: python coastal_native_access.py DATA_DIRECTORY coastal.tif output.json
All four-connected routes use the original DEM pixels. A two-cell shore buffer
exceeds four metres on both axes at Boston Harbor. The nearest point reachable
from the first entrance defines the water-side access for both vessels.
"""
import argparse
import hashlib
import heapq
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image

ORIGINS = {"rainsford": (-70.9495444,42.2723444), "the-narrows": (-70.9302667,42.3198333)}


def routes(image, data, site):
    grid = np.load(data/(site+"-grid.npz"))
    level = float(grid["design_level"])
    starts = json.loads((data/(site+"-passate.geojson")).read_bytes())["start_lonlat"]
    origin = ORIGINS[site]
    x0,y0 = image.tag_v2[33922][3:5]
    dx,dy = image.tag_v2[33550][:2]
    lat = math.radians(origin[1])
    # GRS80 ellipsoid meridional and prime-vertical radii, metres per pixel.
    e2 = 0.00669438002290
    d = 1-e2*math.sin(lat)**2
    ex = math.radians(dx)*6378137*math.cos(lat)/math.sqrt(d)
    ny = math.radians(dy)*6378137*(1-e2)/d**1.5
    def pixel(lon,lat):
        return math.floor((y0-lat)/dy), math.floor((lon-x0)/dx)
    cells = [pixel(*p) for p in (origin,*starts)]
    rr,cc = zip(*cells)
    top,bottom = max(0,min(rr)-math.ceil(1000/ny)),min(image.height,max(rr)+math.ceil(1000/ny)+1)
    left,right = max(0,min(cc)-math.ceil(1000/ex)),min(image.width,max(cc)+math.ceil(1000/ex)+1)
    z = np.asarray(image.crop((left,top,right,bottom)))
    wet = (z != float(image.tag_v2[42113])) & np.isfinite(z) & (level-z >= 1.28)
    safe = np.zeros_like(wet)
    safe[2:-2,2:-2] = np.lib.stride_tricks.sliding_window_view(wet,(5,5)).all(axis=(-1,-2))
    home = [(r-top,c-left) for r,c in cells[1:]]
    if any(not safe[p] for p in home):
        raise ValueError(f"Dry survey entrance at {site}")
    def distances(start, goals=()):
        dist = np.full(safe.shape,np.inf)
        dist[start] = 0
        todo = [(0,*start)]
        targets = set(goals)
        while todo:
            cost,r,c = heapq.heappop(todo)
            if cost != dist[r,c]:
                continue
            if (r,c) in targets:
                targets.remove((r,c))
                if not targets:
                    break
            for nr,nc,step in ((r-1,c,ny),(r+1,c,ny),(r,c-1,ex),(r,c+1,ex)):
                x = cost+step
                if safe[nr,nc] and x < dist[nr,nc]:
                    dist[nr,nc] = x
                    heapq.heappush(todo,(x,nr,nc))
        return dist
    reachable = np.isfinite(distances(home[0]))
    r,c = np.where(reachable)
    lon,lat = x0+(left+c+.5)*dx,y0-(top+r+.5)*dy
    gaps = np.hypot((lon-origin[0])*ex/dx,(lat-origin[1])*ny/dy)
    i = int(gaps.argmin())
    dist = distances((r[i],c[i]),home)
    approach = [float(dist[p]) for p in home]
    if not all(map(math.isfinite,approach)):
        raise ValueError("Disconnected entrance")
    return dict(design_water_level_m=level,origin_lonlat=origin,approach_lonlat=[lon[i],lat[i]],
                approach_to_start_m=approach,gap_to_reference_m=float(gaps[i]),
                shore_buffer_cells=2,dem_pixel_m=[ex,ny])


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("data","dem","output"):
        parser.add_argument(name,type=Path)
    args = parser.parse_args()
    expected = json.loads((args.data/"provenance.json").read_bytes())["sha256"]["coastal.tif"]
    with args.dem.open("rb") as f:
        if hashlib.file_digest(f,"sha256").hexdigest()!=expected:
            raise ValueError("Unexpected DEM")
    with Image.open(args.dem) as image:
        result = {site:routes(image,args.data,site) for site in ORIGINS}
    args.output.write_text(json.dumps(result,indent=2),encoding="utf-8")
