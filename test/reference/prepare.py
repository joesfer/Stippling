import re,os,subprocess
# the last commit with the C# application
COMMIT='92bb4cd'
def show(path): return subprocess.run(['git','show',f'{COMMIT}:{path}'],capture_output=True,check=True).stdout
# Bugs in the C# code that the port fixes: (file, original, fixed)
FIXES = [
    ('AIS.cs', 'if (r2 > P.radius) continue;', 'if (r2 > P.radius * P.radius) continue;'),
    ('Tiles.cs', 'tiles[upperRow[j]].edgeColors[(int)WangTile.neighbour_e.EAST]', 'tiles[previous].edgeColors[(int)WangTile.neighbour_e.EAST]'),
    ('Stipple.cs', 'tile = subd[i, j];', 'tile = subd[j, i];'),
    ('Tiles.cs', 'NORTH = 0,', 'NORTH = 1,'),
    ('Tiles.cs', 'SOUTH = 1,', 'SOUTH = 0,'),
    ('Graph.cs', 'case WangTile.neighbour_e.NORTH', 'case WangTile.neighbour_e.@'),
    ('Graph.cs', 'case WangTile.neighbour_e.SOUTH', 'case WangTile.neighbour_e.NORTH'),
    ('Graph.cs', 'case WangTile.neighbour_e.@', 'case WangTile.neighbour_e.SOUTH'),
    ('Tiles.cs', 'alpha * (float)Math.Sqrt(i)', 'alpha / (float)Math.Sqrt(i)'),
    ('Tiles.cs', 'foreach (PoissonSample s in toMerge) candidates.Add(new MergeCandidate(s, 1));', 'foreach (PoissonSample s in toMerge) candidates.Add(new MergeCandidate(new PoissonSample(s.x, s.y, s.radius, s.ranking), 1));'),
]

def load(f): return show(f'source/{f}').decode('utf-8-sig').replace('\r\n','\n')
open('tiles.xml','wb').write(show('bin/wangTileSet_1024spt_3cols.xml'))
files=['AIS.cs','Stipple.cs','Tiles.cs','Poisson.cs','Graph.cs','Voronoi.cs','Delaunay.cs','GeomUtils.cs','Matrix.cs']
# 'float' only seeds the random numbers. 'double' also makes the arithmetic the same as JavaScript's
for mode in ('float','double'):
    os.makedirs(mode,exist_ok=True)
    for f in files:
        s=load(f)
        for file, original, fixed in FIXES:
            if file == f:
                assert original in s
                s=s.replace(original, fixed)
        s=s.replace('new Random()','Rng.Shared')   # one seeded generator instead of time-seeded ones
        if mode=='double':
            s=s.replace('.GetBrightness()','.Lightness()')
            s=s.replace('PointF','PointD').replace('float.IsInfinity','double.IsInfinity')
            s=re.sub(r'\bfloat\b','double',s)
            s=re.sub(r'(?<![\w])(\d+(?:\.\d+)?(?:e-?\d+)?)f\b',r'\1',s)
            # drawing calls still want floats: route through helpers
            s=s.replace('distribution.Sort();','distribution = distribution.OrderBy(q => q.ranking).ToList();')
            if f=='AIS.cs':
                s=re.sub(r'dgb\.FillEllipse\(.*\);','Soft.FillDisk(Soft.Target, d.center.X, d.center.Y, d.radius);',s)
                s=s.replace('Graphics dgb = Graphics.FromImage(diskBuffer);','Graphics dgb = Graphics.FromImage(diskBuffer); Soft.Target = diskBuffer;')
            # debug drawing isn't part of the comparison
            s=re.sub(r'\bg(rph|Bmp)?\.(DrawLine|FillEllipse|DrawEllipse)\(','Soft.Nop(',s)
            s=s.replace('new RectangleF(','Soft.Rect(').replace('RectangleF rect','object rect')
        open(f'{mode}/{f}','w').write(s)
