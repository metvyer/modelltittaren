import math, struct, sqlite3
def wkb(b, o=0):
    le = b[o] == 1; e = "<" if le else ">"; t = struct.unpack_from(e+"I", b, o+1)[0]; o += 5
    dim = 2; base = t
    if t > 3000: base = t - 3000; dim = 4
    elif t > 2000: base = t - 2000; dim = 3
    elif t > 1000: base = t - 1000; dim = 3
    if t & 0x80000000: base = t & 0xFF; dim = 3
    def pts(o):
        n = struct.unpack_from(e+"I", b, o)[0]; o += 4; P = []
        for i in range(n): x, y = struct.unpack_from(e+"dd", b, o); P.append((x, y)); o += 8*dim
        return P, o
    if base == 1: x, y = struct.unpack_from(e+"dd", b, o); return ("P", [[(x, y)]]), o + 8*dim
    if base == 2: P, o = pts(o); return ("L", [P]), o
    if base == 3:
        n = struct.unpack_from(e+"I", b, o)[0]; o += 4; R = []
        for i in range(n): P, o = pts(o); R.append(P)
        return ("A", R), o
    if base in (4, 5, 6, 7):
        n = struct.unpack_from(e+"I", b, o)[0]; o += 4; R = []; typ = None
        for i in range(n): (tp, r), o = wkb(b, o); typ = tp; R += r
        return (typ or "L", R), o
    raise ValueError("wkb typ %d" % t)
def geom(g):
    flags = g[3]; env = (flags >> 1) & 7; o = 8 + [0, 32, 48, 48, 64][env]
    return wkb(g, o)[0]
# SWEREF 99 TM -> lat/lon (Lantmäteriets Gauss-Krüger-formler, GRS80)
a = 6378137.0; f = 1/298.257222101; e2 = f*(2-f); n = f/(2-f); ar = a/(1+n)*(1+n*n/4+n**4/64)
d1 = n/2-2*n*n/3+37*n**3/96-n**4/360; d2 = n*n/48+n**3/15-437*n**4/1440; d3 = 17*n**3/480-37*n**4/840; d4 = 4397*n**4/161280
As = e2+e2**2+e2**3+e2**4; Bs = -(7*e2**2+17*e2**3+30*e2**4)/6; Cs = (224*e2**3+889*e2**4)/120; Ds = -(4279*e2**4)/1260
def tm2ll(E, N, k0=0.9996, lon0=15.0, FE=500000.0):
    xi = N/(k0*ar); eta = (E-FE)/(k0*ar)
    xp = xi - d1*math.sin(2*xi)*math.cosh(2*eta) - d2*math.sin(4*xi)*math.cosh(4*eta) - d3*math.sin(6*xi)*math.cosh(6*eta) - d4*math.sin(8*xi)*math.cosh(8*eta)
    ep = eta - d1*math.cos(2*xi)*math.sinh(2*eta) - d2*math.cos(4*xi)*math.sinh(4*eta) - d3*math.cos(6*xi)*math.sinh(6*eta) - d4*math.cos(8*xi)*math.sinh(8*eta)
    ps = math.asin(math.sin(xp)/math.cosh(ep)); dl = math.atan(math.sinh(ep)/math.cos(xp)); s = math.sin(ps)
    lat = ps + s*math.cos(ps)*(As + Bs*s*s + Cs*s**4 + Ds*s**6)
    return math.degrees(lat), lon0 + math.degrees(dl)
_rad = math.pi/180; _p0 = 63.3*_rad; _n = math.sin(_p0); _R = 6371000
_F = math.cos(_p0)*math.tan(math.pi/4+_p0/2)**_n/_n
RF, RHO0, X0, Y0, DX = _R*_F, _R*_F/math.tan(math.pi/4+_p0/2)**_n, -1060084, -1332517.9, 2500
KY = 1069
def ruta(lat, lon):
    rho = RF/math.tan(math.pi/4+lat*_rad/2)**_n; th = _n*(lon-15)*_rad
    return (rho*math.sin(th)-X0)/DX, (RHO0-rho*math.cos(th)-Y0)/DX
def karta(E, N):   # SWEREF -> kartans x, y
    la, lo = tm2ll(E, N); fx, fy = ruta(la, lo); return fx, KY-1-fy
