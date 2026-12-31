using System; using System.IO; using System.Linq; using System.Drawing; using System.Globalization; using System.Collections.Generic; using BlueNoise;
public static class Rng { public static Random Shared; }
public struct PointD { public double X,Y; public PointD(double x,double y){X=x;Y=y;} }
public static class Soft {
  public static Bitmap Target;
  public static double Lightness(this Color c){ return (Math.Max(c.R,Math.Max(c.G,c.B))+Math.Min(c.R,Math.Min(c.G,c.B)))/510.0; }
  public static void Nop(params object[] o){}
  public static object Rect(params object[] o){return null;}
  public static void FillDisk(Bitmap b,double cx,double cy,double r){
    for(int j=Math.Max(0,(int)Math.Ceiling(cy-r));j<=Math.Min(b.Height-1,(int)Math.Floor(cy+r));j++)
      for(int i=Math.Max(0,(int)Math.Ceiling(cx-r));i<=Math.Min(b.Width-1,(int)Math.Floor(cx+r));i++)
        if((i-cx)*(i-cx)+(j-cy)*(j-cy)<=r*r) b.SetPixel(i,j,Color.White); } }
class H {
  static Bitmap ReadPpm(string f){ var b=File.ReadAllBytes(f); int p=0; Func<string> tok=()=>{string s="";while(b[p]>32)s+=(char)b[p++];p++;return s;};
    tok(); int w=int.Parse(tok()),h=int.Parse(tok()); tok(); var bmp=new Bitmap(w,h);
    for(int j=0;j<h;j++)for(int i=0;i<w;i++){bmp.SetPixel(i,j,Color.FromArgb(b[p],b[p+1],b[p+2]));p+=3;} return bmp; }
  static void WritePbm(Bitmap b,string f){ var rows=new List<string>{"P1",b.Width+" "+b.Height};
    for(int j=0;j<b.Height;j++){var c=new char[b.Width];for(int i=0;i<b.Width;i++)c[i]=b.GetPixel(i,j).R==0?'1':'0';rows.Add(new string(c));}
    File.WriteAllText(f,string.Join("\n",rows)+"\n"); }
  static void Main(string[] a){ CultureInfo.DefaultThreadCurrentCulture=CultureInfo.CurrentCulture=CultureInfo.InvariantCulture;
    var sw=System.Diagnostics.Stopwatch.StartNew();
    Rng.Shared=new Random(1234);
    if(a[0]=="ais"){ var s=ReadPpm(a[1]); var r=new Bitmap(s.Width,s.Height); AIS.Stipple(s,int.Parse(a[2]),r); WritePbm(r,a[3]); }
    if(a[0]=="wang"){ var s=ReadPpm(a[1]); var r=new Bitmap(s.Width,s.Height); var t=WangTileSet.FromFile(a[4]); new WTStipple(s,t,int.Parse(a[2]),r); WritePbm(r,a[3]); }
    if(a[0]=="gen"){ var t=new WangTileSet(); t.Generate(int.Parse(a[1]),int.Parse(a[2]),1);
      File.WriteAllLines(a[3],t.tiles.Select(x=>string.Join(",",x.edgeColors)+" "+string.Join(" ",x.distribution.Select(q=>q.x.ToString("R")+","+q.y.ToString("R"))))); }
    Console.WriteLine(string.Join(" ",a)+" "+sw.ElapsedMilliseconds+"ms"); } }
