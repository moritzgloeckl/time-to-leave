import json, statistics
from datetime import datetime
def ms(s): return datetime.fromisoformat(s.replace('+0100','+01:00')).timestamp()*1000 if s else None
import sys
STEP=int(sys.argv[1]) if len(sys.argv)>1 else 4  # 4 x 5 s = the app's ~20 s refresh
rows=[json.loads(l) for l in open('log.jsonl')]; rows=[r for r in rows if 'rows' in r][::STEP]
times=[r['t'] for r in rows]
trips={}
for r in rows:
    for stop,name,planned,real,cd in r['rows']:
        trips.setdefault((stop,name,planned),[]).append((r['t'], ms(real) or ms(planned), real is not None))
BUFFER=60
RISK={'U':20,'T':45}
res={}
for (stop,name,planned),obs in trips.items():
    last_seen=obs[-1][0]
    if last_seen>=times[-1]-1: continue  # still listed at end, no outcome
    actual=obs[-1][1]  # final forecast == when the feed drops it
    kind='U' if name.startswith('U') else 'T'
    for W in (2,4,6,8):
        # user follows the app: leaves at first poll where now >= forecast - walk - buffer - risk
        leave=None
        for t,p,rt in obs:
            if t >= p - (W*60+BUFFER+RISK[kind])*1000:
                leave=t; break
        if leave is None or leave < obs[0][0]+1 and obs[0][1]-obs[0][0] < (W*60+BUFFER+RISK[kind])*1000:
            continue  # vehicle first seen already inside the leave window – no fair test
        wait=(actual-(leave+W*60*1000))/1000
        res.setdefault(kind,[]).append(wait)
for k,v in res.items():
    v.sort()
    ok=sum(1 for w in v if 20<=w<=150); miss=sum(1 for w in v if w<0)
    print(f"{'U-Bahn' if k=='U' else 'Tram/Bus'}: n={len(v)} median={statistics.median(v):.0f}s min={v[0]:.0f}s max={v[-1]:.0f}s  within 20s-2.5min: {ok}/{len(v)}  missed: {miss}")
