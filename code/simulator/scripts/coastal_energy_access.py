"""Reconstruct the two original harbour access approaches on the archived NOAA DEM."""

import json
import math
import sys
from collections import deque
from pathlib import Path

import numpy as np
import rasterio
from rasterio.transform import from_origin
from rasterio.warp import reproject, Resampling
from pyproj import Transformer

# Reference access coordinates used by prepare_coastal_design.py (WGS84).
ORIGINS = {"rainsford": (-70.9495444, 42.2723444), "the-narrows": (-70.9302667, 42.3198333)}
STEP=4
TO_UTM=Transformer.from_crs(4326,32619,always_xy=True).transform
TO_LONLAT=Transformer.from_crs(32619,4326,always_xy=True).transform

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from usv_sim.coastal_survey import Survey


def access(site, dataset):
    s = Survey(site)
    origin = np.array(TO_UTM(*ORIGINS[site]))
    entries = [(s.left+STEP/2+c, s.top-STEP/2-r) for r,c in s.starts]
    points = np.array([origin,*entries])
    # Keep the 4 m raster aligned with the survey and allow channels on both sides.
    left,bottom = STEP*np.floor(points.min(axis=0)/STEP)-1000
    right,top = STEP*np.ceil(points.max(axis=0)/STEP)+1000
    terrain = np.full((round((top-bottom)/STEP),round((right-left)/STEP)),np.nan,"float32")
    reproject(rasterio.band(dataset,1),terrain,dst_transform=from_origin(left,top,STEP,STEP),
              dst_crs="EPSG:32619",dst_nodata=np.nan,resampling=Resampling.bilinear)
    depth_ok = s.design_level-terrain >= 2*.64
    wet = np.zeros_like(depth_ok)
    wet[1:-1,1:-1] = np.lib.stride_tricks.sliding_window_view(depth_ok,(3,3)).all(axis=(-1,-2))
    starts = [(math.floor((top-y)/STEP),math.floor((x-left)/STEP)) for x,y in entries]
    def distances(start):
        if not wet[start]:
            raise ValueError(f"Dry survey entry at {site}")
        distance = np.full(wet.shape,-1,dtype=int)
        distance[start]=0
        todo=deque([start])
        while todo:
            r,c=todo.popleft()
            for n in ((r-1,c),(r+1,c),(r,c-1),(r,c+1)):
                if wet[n] and distance[n]<0:
                    distance[n]=distance[r,c]+1
                    todo.append(n)
        return distance
    first=distances(starts[0])
    rr,cc=np.nonzero(first>=0)
    xs,ys=left+(cc+.5)*STEP,top-(rr+.5)*STEP
    i=int(np.argmin((xs-origin[0])**2+(ys-origin[1])**2))
    dist=distances((rr[i],cc[i]))
    if any(dist[p]<0 for p in starts):
        raise ValueError("Disconnected survey entries")
    return dict(site=site,origin_lonlat=ORIGINS[site],approach_lonlat=TO_LONLAT(xs[i],ys[i]),
                gap_to_reference_m=math.hypot(xs[i]-origin[0],ys[i]-origin[1]),
                approach_to_start_m=[float(STEP*dist[p]) for p in starts],
                design_water_level_m=s.design_level)


if __name__=="__main__":
    with rasterio.open(sys.argv[1]) as dataset:
        result={site:access(site,dataset) for site in ORIGINS}
    print(json.dumps(result,indent=2))
