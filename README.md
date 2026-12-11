# Alpha Desk · trading-desk

하루에 몇 번 열어 보는 개인 대시보드 — 세계 시황 공부, 자동매매 봇 성적, 월 1회 자산 점검, 연구 결과 지도.
GitHub Pages 로 열리고 (<https://onepine-e.github.io/trading-desk/>), 기록은 비공개 저장소 `tsb7-paper` 에서 토큰으로 읽어요.

## 구조

```
index.html     화면 틀 · 스타일
app.js         화면 전체 (시황 · 자동매매 · 자산 · 검증)
engine.js      Claude 연습 계좌 통계 (tsb7-paper/desk/engine.js 와 같은 파일)
data/
  research.json  검증 지도 — 코인·주식 전략 판정 (mkt: "stock" = 주식)
  learn.json     경제 공부 — 하루 한 개념
  regime.json    시황 역사 기준표 (tsb7-paper/stocklab/desk_stats.py 로 생성)
  bands.json     봇별 정상 범위 (자동매매 탭)
vendor/        lightweight-charts
```

## 탭

| 탭 | 내용 | 읽는 곳 |
|---|---|---|
| 시황 `#home` | 크로스에셋 레짐(7축) · 브리핑 요약 · 핵심 지표 · 금리 기대 · 섹터 지도·시장 폭 · 밸류에이션(CAPE) · 이번 주 일정(실제값·서프라이즈) · 주요 종목 · 뉴스 · 경제 공부 · 세계 지표 36개 · 브리핑(30일 + 월별 요약). 지표를 누르면 정의·요인·읽는 법, 백분위·실현 변동성·상관, 역사 기준표, 2년 차트 | `desk/macro.json` · `news.json` · `briefings/` + 장중 실시간 (CNBC · 바이낸스, 브라우저 직접) |
| 자동매매 `#auto` | 코인: 봇 A~I · Claude 계좌 · 기준선, 수익률 그래프, TSB7 대기판 · 주식: 적립 + 위험 관리 안내 | `paper/*` · `desk/claude/` · `desk/market.json` |
| 자산 `#asset` | 월 1회 순자산 · 마통 상환 진행 · 돈 계획 4단계 (마통 → 단기 칸 → 장기 칸 → 코인 칸) | `desk-ledger` 가지 `desk/ledger.json` (화면이 씀) |
| 검증 `#lab` | 연구 결과 지도 (코인 83 · 주식 20 + 주식 연구 요약) | `data/research.json` |

## 처음 연결 (기기마다 한 번)

오른쪽 위 ⚙ → 저장소 주인 `onepine-e` · 저장소 `tsb7-paper` · 가지 `main` · 토큰 → 저장하고 연결.
토큰: GitHub → Settings → Developer settings → Fine-grained token, 저장소 `tsb7-paper` 하나만, **Contents: Read and write**. 토큰은 그 브라우저에만 저장돼요 — 공용 PC 에는 넣지 마세요.

## 고칠 때

- 배포는 `main` 에 올리면 끝 (Pages 1~2분). 올릴 때 `index.html` 의 `?v=` 를 바꿔야 브라우저가 새 파일을 받아요.
- 역사 기준표 새로 만들기: `python3 tsb7-paper/stocklab/desk_stats.py --data <stock_fetch 데이터> --out data/regime.json`

## 변경 기록

- v3.5 (2026-12-11) 첫 화면 3층 구조 — 1층 '오늘 한눈에'(내 계획 · 오늘 할 일 · 오늘 밤 일정 · 크게 움직인 것 · 눈여겨볼 것, 국면 7축은 접기) + 최신 브리핑 / 2층 '시장 깊이' 탭(핵심 지표·일정·금리·섹터·밸류에이션·뉴스) / 3층 접기(주요 종목·세계 지표·공부·코인) · 간편/프로 모드 · '매매 타이밍 신호 아님' 표시 · 일정은 지난 발표 숨김
- v3.4 (2026-12-11) 시장 구조 카드 4개 — 이번 주 일정(예상·이전·실제·서프라이즈, 대형주 실적), 금리 기대(실효·3개월·2년·10년), 섹터 지도·시장 폭(11개 섹터 · RSP/SPY), 밸류에이션(실러 CAPE 위치 · 초과 CAPE 수익률 · 구간별 10년 수익) · 막혀 있던 지표 출처 교체(실질금리·VIX3M·MOVE → CNBC, HY → 하이일드÷국채 ETF) · 브리핑 월별 요약 보기
- v3.3 (2026-12-06) 이름 'Alpha Desk' · 자산 탭 돈 계획(이자 반영 상환 예상, 12월 연금저축 알림) · 자동매매 '주식' = 원화 자산배분 결과 · 검증 '주식' 요약에 자산배분·전체 포트폴리오
- v3.2 (2026-12-06) 시황 전문판 — 정의·요인·읽는 법, 백분위·z·실현 변동성·상관, 역사 기준표, 크로스에셋 레짐, 코인 펀딩비·미결제약정 · 새 지표 VIX3M·MOVE·HY·실질금리·기대 인플레 · 검증 '주식' 연구 요약 · 정적 데이터 `data/` 로
- v3.1 (12-05) 장중 실시간 시세 · 상세 창 X · 코인|주식 전환 · '오늘' → '시황'
- v3 (12-05) 첫 화면을 시황·공부 중심으로 새로 · 자산 탭 월 1회 점검판
- v2 이전: 가계부 · 거래 탭 (12-04 정리)
