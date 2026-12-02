"""Independent reference model of MarketClock (uses the IANA tz database via zoneinfo).
Writes test/vectors/clock.json: [[unix_time, state]] with 0 OPEN, 1 EXTENDED, 2 CLOSED."""
import json, random, datetime as dt
from zoneinfo import ZoneInfo
NY = ZoneInfo("America/New_York")
FULL = {"2026-01-01","2026-01-19","2026-02-16","2026-04-03","2026-05-25","2026-06-19","2026-07-03","2026-09-07","2026-11-26","2026-12-25",
        "2027-01-01","2027-01-18","2027-02-15","2027-03-26","2027-05-31","2027-06-18","2027-07-05","2027-09-06","2027-11-25","2027-12-24",
        "2028-01-17","2028-02-21","2028-04-14","2028-05-29","2028-06-19","2028-07-04","2028-09-04","2028-11-23","2028-12-25"}
EARLY = {"2026-11-27","2026-12-24","2027-11-26","2028-11-24"}
def state(t):
    l = dt.datetime.fromtimestamp(t, NY); d = l.date(); s = l.hour*3600 + l.minute*60 + l.second
    wd = (l.weekday() + 1) % 7  # 0 Sunday
    if wd == 6 or (wd == 5 and s >= 72000) or (wd == 0 and s < 72000): return 2
    if d.isoformat() in FULL and s < 72000: return 2
    if s >= 72000 and (d + dt.timedelta(days=1)).isoformat() in FULL: return 2
    if 1 <= wd <= 5 and d.isoformat() not in FULL:
        close = 46800 if d.isoformat() in EARLY else 57600
        if 34200 <= s < close: return 0
    return 1
random.seed(7)
lo = int(dt.datetime(2026,1,1,tzinfo=dt.timezone.utc).timestamp()); hi = int(dt.datetime(2028,12,31,tzinfo=dt.timezone.utc).timestamp())
ts = [random.randrange(lo, hi) for _ in range(3000)]
# edges: every boundary +-1 s around each day's 09:30, 13:00, 16:00, 20:00 local and DST switches, 2026-2028
for day in range((hi-lo)//86400):
    d = dt.date(2026,1,1) + dt.timedelta(days=day)
    for hh,mm in ((9,30),(13,0),(16,0),(20,0)):
        try: b = int(dt.datetime(d.year,d.month,d.day,hh,mm,tzinfo=NY).timestamp())
        except Exception: continue
        if random.random() < 0.15: ts += [b-1, b, b+1]
for y in (2026,2027,2028):
    for m in (3,11):
        for day in range(1,15):
            b = int(dt.datetime(y,m,day,6,0,tzinfo=dt.timezone.utc).timestamp())
            ts += [b + k*1800 for k in range(-2,4)]
out = [[t, state(t)] for t in sorted(set(ts))]
json.dump({"v": out}, open("test/vectors/clock.json","w"))
print(len(out), "vectors;", {k: sum(1 for _, s in out if s == k) for k in (0,1,2)})
