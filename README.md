# 학령인구 현황

전국 229개 시군구의 초·중·고 학년별 학생 수를 대학 입학 학년도별로 보여주는 대시보드입니다.
기존 Data Studio 보고서 「학령인구 현황」(2023년 기준)을 최신 자료로 다시 만든 것입니다.

## 실행

```bash
npm start
```

브라우저에서 http://localhost:8000 을 엽니다. `site/` 폴더는 빌드 없이 그대로 정적 호스팅에 올릴 수 있습니다.

## 검증

```bash
npm test
```

2023년 합계가 기존 보고서와 같은지, 2026년 합계가 교육부 발표와 같은지, 표와 지도의 시군구가 일치하는지 확인합니다.

## 자료 갱신 (매년 8~11월 KESS 공개 후)

1. [KESS 학교/학과별 데이터셋](https://kess.kedi.re.kr/contents/dataset)에서
   「유초중등 학교별 학년별 학생수 …」 파일을 받아 `raw/kess/2027.xlsx`처럼 기준연도 이름으로 저장합니다.
2. 행정구역이 바뀌었으면 [vuski/admdongkor](https://github.com/vuski/admdongkor)의 `parquet/sgg_날짜.parquet`을 받습니다.
3. 아래를 실행한 뒤 `npm test`로 확인합니다.

```bash
pip install python-calamine pyarrow shapely
python scripts/build_data.py --kess raw/kess --boundary raw/sgg_20260401.parquet
```

원자료(`raw/`)는 용량이 커서 저장소에 넣지 않습니다.

## 집계 기준

- 초·중·고등학교만 집계합니다(특수·각종·방송통신학교 제외). 4월 1일 기준, 학교 소재지 기준입니다.
- 입학 학년도는 현재 학년이 그대로 진급한다고 본 값입니다.
- 행정구역은 2026년 4월 1일 기준입니다. 2026년 7월의 전남광주통합특별시 출범과 인천 자치구 개편은
  2026년 통계(4월 기준)에 없으므로 2027년 자료를 넣을 때 `build_data.py`의 `MOVED`와 경계 파일을 함께 바꿔야 합니다.

## 출처

- 학생 수: 한국교육개발원 교육통계서비스(KESS)
- 경계: 통계청 통계지리정보서비스(SGIS, 공공누리 제1유형)를 가공한 vuski/admdongkor(CC BY 4.0)
