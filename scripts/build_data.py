"""KESS 학교별 원자료(xlsx)와 시군구 경계(parquet)로 site/*.json 을 만든다.

사용법:
  python scripts/build_data.py --kess raw/kess --boundary raw/sgg_20260401.parquet
raw/kess 안에는 2023.xlsx, 2024.xlsx 처럼 '기준연도.xlsx' 파일을 둔다.
"""
import argparse
import json
import re
from collections import defaultdict
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / "site"
SHEET = "학교별 주요통계"
# 초·중·고만 집계한다(특수·각종·방송통신·고등기술·고등공민학교 제외). 기존 보고서와 같은 기준.
LEVELS = {"고등학교": 0, "중학교": 3, "초등학교": 6}
GRADES = {"고등학교": 3, "중학교": 3, "초등학교": 6}
# 지난 자료를 최신 행정구역으로 맞춘다. 군위군은 2023-07-01 대구로 편입.
MOVED = {("경북", "군위군"): ("대구", "군위군")}
SIDO = {
    "서울특별시": "서울", "부산광역시": "부산", "대구광역시": "대구", "인천광역시": "인천",
    "광주광역시": "광주", "대전광역시": "대전", "울산광역시": "울산", "세종특별자치시": "세종",
    "경기도": "경기", "강원특별자치도": "강원", "충청북도": "충북", "충청남도": "충남",
    "전북특별자치도": "전북", "전라남도": "전남", "경상북도": "경북", "경상남도": "경남",
    "제주특별자치도": "제주",
}
ORDER = list(SIDO.values())


def aggregate(rows):
    """원자료 행 → {(시도, 시군구): [고3, 고2, 고1, 중3 … 초1]}. 열 위치는 연도마다 달라 이름으로 찾는다."""
    top = next(i for i, r in enumerate(rows) if "학교급" in r and "행정구" in r)
    head = [str(c).strip() for c in rows[top]]
    col = {name: head.index(name) for name in ("시도", "행정구", "학교급")}
    grade = [head.index(f"{n}학년_학생수_계") for n in range(1, 7)]
    out = defaultdict(lambda: [0] * 12)
    for r in rows[top + 1:]:
        level = r[col["학교급"]]
        if level not in LEVELS:
            continue
        key = (r[col["시도"]], r[col["행정구"]])
        key = MOVED.get(key, key)
        n = GRADES[level]
        for g in range(1, n + 1):  # 높은 학년이 앞에 온다
            out[key][LEVELS[level] + n - g] += int(r[grade[g - 1]] or 0)
    return dict(out)


def write_records(path, records):
    body = ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in records)
    path.write_text(f"[\n{body}\n]\n", encoding="utf-8")


def build_students(folder):
    from python_calamine import CalamineWorkbook

    records = []
    for f in sorted(folder.glob("20[0-9][0-9].xlsx")):
        rows = CalamineWorkbook.from_path(f).get_sheet_by_name(SHEET).to_python()
        for (s, g), v in sorted(aggregate(rows).items(), key=lambda x: (ORDER.index(x[0][0]), x[0][1])):
            records.append({"y": int(f.stem), "s": s, "g": g, "v": v})
    write_records(SITE / "students.json", records)
    return records


def build_map(boundary):
    import pyarrow.parquet as pq
    import shapely
    from shapely.affinity import translate

    t = pq.read_table(boundary).to_pydict()
    groups = defaultdict(list)
    for nm, sido, geom in zip(t["sggnm"], t["sidonm"], t["geom"]):
        groups[SIDO[sido], re.sub(r"^(\S+?시)\s*\S+구$", r"\1", nm)].append(shapely.from_wkb(geom))
    keys = sorted(groups, key=lambda k: (ORDER.index(k[0]), k[1]))
    shapes = [shapely.union_all(groups[k], grid_size=1) for k in keys]
    shapes = list(shapely.coverage_simplify(shapes, 700))  # 이웃과 맞닿은 경계를 유지한 채 단순화

    def tidy(key, g):
        parts = list(g.geoms) if hasattr(g, "geoms") else [g]
        if key == ("경북", "울릉군"):  # 울릉도·독도는 육지 가까이로 옮긴다
            orig = shapely.union_all(groups[key])
            parts = []
            for p in getattr(orig, "geoms", [orig]):
                far = p.centroid.x > 1_340_000
                if far or p.area > 1e6:
                    parts.append(translate(p.buffer(900) if far else p, -150_000 if far else -90_000, 0).simplify(300))
            return parts
        big = max(p.area for p in parts)
        return [p for p in parts if p.area > 1.5e6 or p.area == big]

    parts = {k: tidy(k, g) for k, g in zip(keys, shapes)}
    b = shapely.total_bounds([p for ps in parts.values() for p in ps])
    k = 1000 / (b[3] - b[1])
    fx, fy = (lambda x: round((x - b[0]) * k, 1)), (lambda y: round((b[3] - y) * k, 1))

    def path(ps):
        d = ""
        for p in ps:
            for ring in (p.exterior, *p.interiors):
                d += "M" + "L".join(f"{fx(x):g} {fy(y):g}" for x, y in ring.coords[:-1]) + "Z"
        return d

    def box(ps):
        x0, y0, x1, y1 = shapely.total_bounds(ps)
        return [fx(x0), fy(y1), fx(x1), fy(y0)]

    recs = []
    for key in keys:
        c = max(parts[key], key=lambda p: p.area).representative_point()
        recs.append({"s": key[0], "g": key[1], "c": [fx(c.x), fy(c.y)], "b": box(parts[key]), "d": path(parts[key])})
    for s in ORDER:  # 시도 외곽선: g 가 빈 문자열
        ps = [p for q in keys if q[0] == s for p in parts[q]]
        u = shapely.union_all(ps, grid_size=1)
        us = [shapely.Polygon(p.exterior) if s not in ("경기", "충남", "전남", "경북", "경남") else p
              for p in getattr(u, "geoms", [u])]
        recs.append({"s": s, "g": "", "b": box(us), "d": path(us)})
    write_records(SITE / "map.json", recs)
    return recs


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--kess", type=Path)
    a.add_argument("--boundary", type=Path)
    o = a.parse_args()
    if o.kess:
        r = build_students(o.kess)
        for y in sorted({x["y"] for x in r}):
            v = [x["v"] for x in r if x["y"] == y]
            print(y, len(v), [sum(c) for c in zip(*v)])
    if o.boundary:
        r = build_map(o.boundary)
        print("map", len(r), max(x["b"][2] for x in r))
