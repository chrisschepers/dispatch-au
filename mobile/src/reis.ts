type Punt = {lat:number;lon:number};

// Approximate distance to a short segment in a local equirectangular projection.
export function langsReis(p:Punt, stops:readonly Punt[], km=10) {
  const x = 111.195 * Math.cos(p.lat * Math.PI/180);
  return stops.some((a,i)=>{
    const b = stops[i+1] ?? a;
    const ax=(a.lon-p.lon)*x, ay=(a.lat-p.lat)*111.195;
    const dx=(b.lon-a.lon)*x, dy=(b.lat-a.lat)*111.195;
    const t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy || 1)));
    return Math.hypot(ax+t*dx,ay+t*dy)<=km;
  });
}
