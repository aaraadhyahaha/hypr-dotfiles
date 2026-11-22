# Compare a grim ppm against the 1920x60 test pattern, one 60-row band per name arg.
# Usage: check.py shot.ppm "band at rows 0-59" ["band at rows 60-119" ...]
import sys
d=open(sys.argv[1],"rb").read(); h=d.split(maxsplit=4); W=int(h[1]); px=h[4]
at=lambda x,y: tuple(px[(y*W+x)*3:(y*W+x)*3+3])
def exp(x,y,FW=1920,FH=60):
  r=min(x,y,FW-1-x,FH-1-y)
  return (255,0,0) if r==0 else (0,255,0) if r==1 else ((255,)*3 if (x%2 if x<FW//2 else y%2)==0 else (0,)*3)
for i,name in enumerate(sys.argv[2:]):
  bad=[(x,y) for y in range(60) for x in range(1920) if at(x,60*i+y)!=exp(x,y)]
  print(f"  {name}: mismatched {len(bad)}", ("first: %s got %s want %s"%(bad[0],at(bad[0][0],60*i+bad[0][1]),exp(*bad[0])) if bad else ""))
