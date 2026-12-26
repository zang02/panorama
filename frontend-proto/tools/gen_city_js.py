#!/usr/bin/env python3
"""Карта города для витрин: js/shared/city-almaty.js (модуль js/shared/citymap.js, 3D-окружение js/shared/citymodel.js).

Данные — OpenStreetMap, © участники OpenStreetMap, лицензия ODbL 1.0 (производная база — на тех же условиях, см. docs/city-map.md).
Источник — готовая нарезка OSM по Алматы в формате «City data v1» (каталог public/city репозитория etozhealkhipce/almaty-2026: overview.bin, t/*.bin, graph.bin,
streets.json) и указатель остановок stops-index.json репозитория bess1lie/bus_almaty_212. Взяты только данные OSM; чтение формата написано здесь заново.

    python3 frontend-proto/tools/gen_city_js.py --city ПУТЬ/public/city --stops ПУТЬ/stops-index.json

Система координат: метры от (lat0, lon0), x — восток, z — юг. Весь город — улицы, вода, парки, железная дорога; вокруг ЖК (радиус DETAIL) — дома с высотой и номерами,
проезды и дорожки. Маршруты от ЖК до ориентиров посчитаны по графу дорог (без пробок).
"""
import argparse
import base64
import gzip
import heapq
import json
import math
import pathlib
import re
import struct
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'frontend-proto' / 'js' / 'shared' / 'city-almaty.js'
LA0, LO0 = 43.2588, 76.9532
KX, KZ = 111320 * math.cos(math.radians(LA0)), 110574
DETAIL = 1700.0
BOUNDS = (-17500, 9500, -15500, 14500)       # x0, x1, z0, z1 — город и предгорья
KINDS = {'metro': 'Метро', 'transport': 'Вокзалы и аэропорт', 'shop': 'ТРЦ и рынки', 'park': 'Парки и вода', 'sport': 'Спорт',
         'culture': 'Культура и центр', 'mount': 'Горы', 'study': 'Вузы', 'health': 'Больницы'}


def ll(lat, lon):
    return (lon - LO0) * KX, -(lat - LA0) * KZ


# Ориентиры: (вид, название, x, z) или (вид, название, lat, lon). Точка — здание, вход или ближайшая остановка OSM с этим названием; у станций метро — перекрёсток
# или остановка у входа (точность 100–200 м).
LANDMARKS = [
    ('metro', 'Метро «Райымбек батыра»', 43.2703, 76.9448), ('metro', 'Метро «Жибек Жолы»', 43.2602, 76.9464), ('metro', 'Метро «Алмалы»', 43.2515, 76.9471),
    ('metro', 'Метро «Абая»', 43.2424, 76.9483), ('metro', 'Метро «Байконур»', 43.2411, 76.9273), ('metro', 'Метро «Театр имени Ауэзова»', 43.2404, 76.9175),
    ('metro', 'Метро «Алатау»', 43.2391, 76.8972), ('metro', 'Метро «Сайран»', 43.2368, 76.8773), ('metro', 'Метро «Москва»', 43.2294, 76.8657),
    ('metro', 'Метро «Сарыарка»', 43.2234, 76.8568), ('metro', 'Метро «Бауыржан Момышулы»', 43.2165, 76.8380), ('metro', 'Метро «Калкаман»', 43.2110, 76.8130),
    ('transport', 'Вокзал Алматы-2', 43.2735, 76.9394), ('transport', 'Вокзал Алматы-1', 43.3406, 76.9490), ('transport', 'Автовокзал «Сайран»', 43.2446, 76.8575),
    ('transport', 'Аэропорт Алматы', 4774, -9708),
    ('shop', 'ТРЦ «MEGA»', 43.2044, 76.8943), ('shop', 'Esentai Mall', 43.2175, 76.9280), ('shop', 'Almaty Mall', 43.2073, 76.8604), ('shop', 'ТРЦ «Asia Park»', 43.2424, 76.8382),
    ('shop', 'ТРЦ «Спутник»', 43.2136, 76.8409), ('shop', 'ТЦ «Апорт»', 43.2324, 76.7799), ('shop', 'Барахолка', -4460, -6379), ('shop', 'Зелёный базар', 150, -470),
    ('park', 'Озеро Сайран', -7007, 1898), ('park', 'Парк Первого Президента', -5402, 8200), ('park', 'Ботанический сад', -3011, 4700), ('park', 'Парк 28 гвардейцев-панфиловцев', 43.2590, 76.9543),
    ('sport', 'Алматы Арена', -10998, -550), ('sport', 'Халык Арена', 43.2894, 76.9896), ('sport', 'Центральный стадион', 43.2395, 76.9226), ('sport', 'Каток «Медеу»', 8543, 11112),
    ('culture', 'Арбат (улица Жибек Жолы)', -908, -428), ('culture', 'Театр оперы и балета имени Абая', -606, 1062), ('culture', 'Театр имени Ауэзова', -2857, 1948),
    ('culture', 'Цирк', -2911, 2169), ('culture', 'Площадь Республики', -631, 2238), ('culture', 'Центральный музей', -199, 2534), ('culture', 'Театр «Алатау»', 43.2617, 76.8200),
    ('mount', 'Кок-Тобе', 1841, 2728), ('mount', 'Шымбулак, канатная дорога', 7974, 10618),
    ('study', 'КазНУ имени аль-Фараби', 43.2210, 76.9237), ('study', 'Университет Нархоз', 43.2144, 76.8726),
    ('health', 'Городская больница № 7', 43.2340, 76.7999), ('health', 'Городская больница № 12', 43.2360, 76.9104), ('health', 'Детская больница № 2', 43.2317, 76.8558),
    ('health', 'Поликлиника № 14', 43.2750, 76.8451), ('health', 'Поликлиника № 23', 43.2970, 76.8706),
]


# ---------- чтение формата City data v1 ----------
class R:
    def __init__(self, b):
        self.b, self.i, self.x, self.z = b, 0, 0, 0

    def u8(self):
        v = self.b[self.i]
        self.i += 1
        return v

    def v(self):
        r = k = 0
        while True:
            c = self.b[self.i]
            self.i += 1
            r |= (c & 127) << k
            k += 7
            if c < 128:
                return r

    def s(self):
        v = self.v()
        return (v >> 1) ^ -(v & 1)

    def st(self):
        n = self.u8()
        t = self.b[self.i:self.i + n].decode()
        self.i += n
        return t

    def pt(self):
        self.x += self.s()
        self.z += self.s()
        return self.x, self.z

    def run(self):
        return [self.pt() for _ in range(self.v())]


def sections(path):
    b, i, o = gzip.decompress(pathlib.Path(path).read_bytes()), 4, {}
    while i < len(b):
        n = struct.unpack('<I', b[i + 1:i + 5])[0]
        o[b[i]] = b[i + 5:i + 5 + n]
        i += 5 + n
    return o


def items(o, k, f):
    if k not in o:
        return []
    r = R(o[k])
    return [f(r) for _ in range(r.v())]


def overview(src):
    o = sections(src / 'overview.bin')
    return dict(roads=items(o, 1, lambda r: (r.u8(), r.v(), r.run())), areas=items(o, 2, lambda r: (r.u8(), [r.run() for _ in range(r.v())])),
                rivers=items(o, 3, lambda r: (r.v(), r.run())), districts=items(o, 4, lambda r: (r.st(), r.s(), r.s(), [r.run() for _ in range(r.v())])[:3]),
                rail=items(o, 5, lambda r: r.run()))


def tile(src, i, j):
    p = src / 't' / f'{i}_{j}.bin'
    if not p.exists():
        return None
    o = sections(p)
    w = lambda P: [(512 * i + x * .05, 512 * j + z * .05) for x, z in P]  # noqa: E731

    def house(r):
        fl, kd, lv, h = r.u8(), r.u8(), r.u8(), r.v()
        r.i += 3
        st, num = r.v(), r.st()
        mn = r.v() if fl & 1 else 0
        return dict(fl=fl, kind=kd, h=h / 10, min=mn / 10, st=st, num=num, rings=[w(r.run()) for _ in range(r.v())])
    surf = []
    for code, polys in items(o, 1, lambda r: (r.u8(), [[r.run() for _ in range(r.v())] for _ in range(r.v())])):
        surf += [(code, [w(q) for q in rings]) for rings in polys]
    lines = items(o, 3, lambda r: (r.u8(), r.u8(), r.v() / 10, r.u8(), r.v(), r.v(), r.v(), w(r.run())))
    return dict(surf=surf, lines=lines, houses=items(o, 5, house))


# ---------- геометрия ----------
def simplify(P, tol):
    """Дуглас — Пекер, без рекурсии."""
    if len(P) < 3:
        return P
    keep, st = {0, len(P) - 1}, [(0, len(P) - 1)]
    while st:
        a, b = st.pop()
        (x0, z0), (x1, z1) = P[a], P[b]
        dx, dz = x1 - x0, z1 - z0
        L = math.hypot(dx, dz)
        m, k = tol, None
        for i in range(a + 1, b):
            d = abs((P[i][0] - x0) * dz - (P[i][1] - z0) * dx) / L if L else math.hypot(P[i][0] - x0, P[i][1] - z0)
            if d > m:
                m, k = d, i
        if k:
            keep.add(k)
            st += [(a, k), (k, b)]
    return [P[i] for i in sorted(keep)]


def ring(P, tol):
    if len(P) < 4:
        return P
    far = max(range(len(P)), key=lambda i: (P[i][0] - P[0][0]) ** 2 + (P[i][1] - P[0][1]) ** 2)
    return simplify(P[:far + 1], tol)[:-1] + simplify(P[far:] + P[:1], tol)[:-1]


def area(P):
    return abs(sum(P[i - 1][0] * P[i][1] - P[i][0] * P[i - 1][1] for i in range(len(P)))) / 2


class W:
    """Поток чисел: varint, точки — разностями в единицах unit; перо общее на поток. В файле — base64."""
    def __init__(self, unit):
        self.o, self.unit, self.x, self.z, self.n = bytearray(), unit, 0, 0, 0

    def v(self, n):
        n = int(n)
        assert n >= 0
        while n > 127:
            self.o.append(n & 127 | 128)
            n >>= 7
        self.o.append(n)

    def s(self, n):
        self.v(n * 2 if n >= 0 else -n * 2 - 1)

    def run(self, P):
        Q = []
        for x, z in P:
            q = (round(x / self.unit), round(z / self.unit))
            if not Q or q != Q[-1]:
                Q.append(q)
        self.v(len(Q))
        for x, z in Q:
            self.s(x - self.x)
            self.s(z - self.z)
            self.x, self.z = x, z

    def pack(self):
        return dict(n=self.n, unit=self.unit, d=base64.b64encode(bytes(self.o)).decode())


# ---------- маршруты ----------
SPEED = {0: 60, 1: 42, 2: 36, 3: 30, 4: 22, 5: 12}   # км/ч без пробок, со светофорами


def routes(src, sites, marks):
    o = sections(src / 'graph.bin')
    r = R(o[1])
    N = [r.pt() for _ in range(r.v())]
    r = R(o[2])
    E, a = [], 0
    for _ in range(r.v()):
        a += r.s()
        b = a + r.s()
        cls, fl, _w, _l, _st, ln = r.u8(), r.u8(), r.v(), r.u8(), r.v(), r.v() / 10
        x, z = N[a]
        mid = []
        for _ in range(r.v()):
            x += r.s()
            z += r.s()
            mid.append((x, z))
        E.append((a, b, cls, fl, ln, mid))
    car, foot, big = {}, {}, set()
    for i, (a, b, cls, fl, ln, _m) in enumerate(E):
        if cls <= 5 and not fl & 128:
            t = ln / SPEED[cls] * 3.6
            car.setdefault(a, []).append((b, t, ln, i, 0))
            if not fl & 1:
                car.setdefault(b, []).append((a, t, ln, i, 1))
            if cls <= 4:
                big |= {a, b}
        if 0 < cls < 12:
            foot.setdefault(a, []).append((b, ln, ln, i, 0))
            foot.setdefault(b, []).append((a, ln, ln, i, 1))

    def nearest(p, among):
        return min(among, key=lambda n: (N[n][0] * .05 - p[0]) ** 2 + (N[n][1] * .05 - p[1]) ** 2)

    def dijkstra(G, s):
        D, P, q = {s: (0.0, 0.0)}, {}, [(0.0, 0.0, s)]
        while q:
            c, ln, n = heapq.heappop(q)
            if c > D[n][0]:
                continue
            for m, dc, dl, e, back in G.get(n, ()):
                if m not in D or c + dc < D[m][0] - 1e-9:
                    D[m] = (c + dc, ln + dl)
                    P[m] = (n, e, back)
                    heapq.heappush(q, (c + dc, ln + dl, m))
        return D, P
    big = [n for n in big if n in car]
    out = []
    for name, p in sites:
        s = nearest(p, big)
        Dc, Pc = dijkstra(car, s)
        Df, _ = dijkstra(foot, s)
        reach = [n for n in big if n in Dc]
        row = []
        for _k, _t, x, z in marks:
            e = nearest((x, z), reach)
            path, n = [N[e]], e
            while n != s:
                m, ei, back = Pc[n]
                path += (E[ei][5] if back else E[ei][5][::-1]) + [N[m]]
                n = m
            P = [(q[0] * .05, q[1] * .05) for q in path[::-1]]
            f = Df.get(e)
            row.append((round(Dc[e][1]), round(Dc[e][0] / 60, 1), round(f[1]) if f else None, simplify(P, 6)))
        out.append((name, p, row))
        print('маршруты', name, 'от узла', [round(v * .05) for v in N[s]], 'до центра ЖК', round(math.hypot(N[s][0] * .05 - p[0], N[s][1] * .05 - p[1])), 'м')
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--city', required=True, type=pathlib.Path)
    ap.add_argument('--stops', required=True, type=pathlib.Path)
    a = ap.parse_args()
    names = json.loads((a.city / 'streets.json').read_text(encoding='utf-8'))
    seed = json.loads((ROOT / 'contract' / 'seed' / 'showcase.json').read_text(encoding='utf-8'))
    sites = []
    for c in seed['complexes']:
        B = [b for b in c['buildings'] if b['kind'] == 'residential']
        gx, gz = ll(c['geo']['lat'], c['geo']['lon'])
        sites.append((c['id'], (gx + sum(b['x'] for b in B) / len(B), gz + sum(b['z'] for b in B) / len(B))))
    marks = [(k, t, *(ll(x, z) if abs(x) < 90 and abs(z) < 180 and isinstance(x, float) else (float(x), float(z)))) for k, t, x, z in LANDMARKS]
    O = overview(a.city)
    used, table = {}, []

    def name(i):
        if not i:
            return 0
        if i not in used:
            used[i] = len(table) + 1
            table.append(re.sub(r'^улица ', 'ул. ', re.sub(r'^проспект ', 'пр. ', names[i])))
        return used[i]
    x0, x1, z0, z1 = BOUNDS
    seen = lambda P: any(x0 < x < x1 and z0 < z < z1 for x, z in P)  # noqa: E731
    near = lambda x, z, r=DETAIL: any(math.hypot(x - p[0], z - p[1]) < r for _, p in sites)  # noqa: E731
    roads, areas, rivers, rail = W(1), W(1), W(1), W(1)
    for cls, st, P in sorted(O['roads'], key=lambda q: -q[0]):
        if not seen(P):
            continue
        roads.v(cls)
        roads.v(name(st))
        roads.run(simplify(P, 1.5 if near(*P[0], 2600) else 3 if cls < 4 else 5))
        roads.n += 1
    for kind, rings in sorted(O['areas'], key=lambda q: (q[0] != 3, q[0] == 1)):
        rs = [ring(q, 3 if near(*q[0], 2600) else 7) for q in rings]
        rs = [q for q in rs if len(q) > 2 and area(q) > (600 if kind == 1 else 1500)]
        if not rs or not seen(rs[0]):
            continue
        areas.v(kind)
        areas.v(len(rs))
        for q in rs:
            areas.run(q)
        areas.n += 1
    for w, P in O['rivers']:
        if seen(P):
            rivers.v(w)
            rivers.run(simplify(P, 4))
            rivers.n += 1
    for P in O['rail']:
        if seen(P):
            rail.run(simplify(P, 4))
            rail.n += 1
    houses, lines, surf, nums = W(.5), W(.5), W(.5), []
    ti = sorted({(i, j) for _, p in sites for i in range(int((p[0] - DETAIL) // 512), int((p[0] + DETAIL) // 512) + 1)
                 for j in range(int((p[1] - DETAIL) // 512), int((p[1] + DETAIL) // 512) + 1)})
    for i, j in ti:
        t = tile(a.city, i, j)
        if not t:
            continue
        for h in t['houses']:
            P = ring(h['rings'][0], .35)
            if len(P) < 3 or h['min'] > 2.5 or not near(*P[0]) or area(P) < 25:
                continue
            houses.v(max(2, round(h['h'])))
            houses.v(h['kind'])
            houses.v(name(h['st']) if h['num'] else 0)
            houses.run(P)
            houses.n += 1
            nums.append(h['num'].replace('|', '/'))
        for cls, fl, w, _l, _st, _e, _o, P in t['lines']:
            if 5 <= cls <= 9 and not fl & 16 and near(*P[0]):
                lines.v(cls)
                lines.v(round(w * 2))
                lines.run(simplify(P, .6))
                lines.n += 1
        for code, rings in t['surf']:
            if code in (5, 8, 11) and near(*rings[0][0]):
                rs = [ring(q, .7) for q in rings]
                rs = [q for q in rs if len(q) > 2 and area(q) > 30]
                if rs:
                    surf.v({5: 1, 8: 4, 11: 2}[code])
                    surf.v(len(rs))
                    for q in rs:
                        surf.run(q)
                    surf.n += 1
    stops = {}
    for s in json.loads(a.stops.read_text(encoding='utf-8'))['stops']:
        x, z = ll(s['lat'], s['lon'])
        t = s.get('name_ru') or s.get('name')
        if t and near(x, z, 2200):
            stops.setdefault(t, []).append((x, z))
    slist = []
    for t, l in sorted(stops.items()):          # пара остановок по обе стороны улицы — одна метка
        while l:
            x, z = l.pop()
            g = [q for q in l if math.hypot(q[0] - x, q[1] - z) < 160]
            l = [q for q in l if q not in g]
            g.append((x, z))
            slist.append([t, round(sum(q[0] for q in g) / len(g)), round(sum(q[1] for q in g) / len(g))])
    R_ = routes(a.city, sites, marks)
    path = W(2)
    rows = []
    for _n, p, row in R_:
        rows.append(dict(at=[round(p[0]), round(p[1])], to=[[q[0], q[1], q[2]] for q in row]))
        for q in row:
            path.run(q[3])
            path.n += 1
    data = dict(v=1, city='Алматы', lat0=LA0, lon0=LO0, kx=round(KX, 3), kz=KZ, bounds=BOUNDS, attribution='© участники OpenStreetMap', license='ODbL 1.0', kinds=KINDS,
                sites=[[round(p[0]), round(p[1])] for _, p in sites], siteNote='Место ЖК условное: проект демонстрационный', detail=DETAIL, names=table, districts=[[t.replace(' район', ''), x, z] for t, x, z in O['districts']],
                landmarks=[[k, t, round(x), round(z)] for k, t, x, z in marks], stops=slist, routes=rows, nums='|'.join(nums),
                layers=dict(roads=roads.pack(), areas=areas.pack(), rivers=rivers.pack(), rail=rail.pack(), houses=houses.pack(), lines=lines.pack(), surf=surf.pack(), paths=path.pack()))
    js = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    OUT.write_text('/* shared/city-almaty.js — карта Алматы для модуля shared/citymap.js. Данные © участники OpenStreetMap, лицензия ODbL 1.0 (https://opendatacommons.org/licenses/odbl/1-0/).\n'
                   '   Файл собран tools/gen_city_js.py, вручную не правится. */\n(function(r){(r.ZHK3D=r.ZHK3D||{}).cityData=' + js + ';})(typeof globalThis!==\'undefined\'?globalThis:this);\n', encoding='utf-8')
    print({k: (v['n'], len(v['d'])) for k, v in data['layers'].items()}, 'остановок', len(slist), 'файл', OUT.stat().st_size, 'gzip', len(gzip.compress(OUT.read_bytes())))


if __name__ == '__main__':
    sys.exit(main())
