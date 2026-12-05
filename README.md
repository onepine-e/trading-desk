# 트레이딩 데스크 (v3.1 · 2026-12-05)

하루에 몇 번 열어서 세계 시장·뉴스를 보고, 자동매매 봇 성적과 내 돈 흐름을 확인하는 개인 대시보드입니다. GitHub Pages(이 공개 저장소)에는 화면 코드만 두고, 기록은 비공개 저장소 `tsb7-paper`에서 읽고 씁니다.

- **페이지:** PC 는 위쪽 탭, 폰은 아래 탭. 주소 끝 `#home` 처럼 남아서 새로고침해도 그 페이지가 열립니다 (예전 `#mkt` 는 `#home` 으로).
  - **시황** (`#home`, 첫 화면 · v3.1 에서 '오늘' → '시황'): 날짜 · 미국장/한국장 열림 여부 · 시장 분위기(7개 신호로 위험 선호/회피) · 최신 브리핑 요약 · 핵심 지표 8개(S&P·나스닥·코스피·원/달러·미국 10년·VIX·비트코인·금, 지금 수준 해설) · 주요 종목 11개(애플~SK하이닉스) · 여러 언론이 함께 다룬 뉴스 · 뉴스(증시·경제·세계·코인·해외) · 경제 공부(하루 한 개념, `learn.json`) · 코인 시장 · 세계 시장 전체 29개 · 브리핑 기록. 지표를 누르면 "이게 뭐예요 / 어떻게 읽어요" 설명과 2년 차트.
  - **자동매매** (`#auto`): 봇 A~I · Claude · 기준선을 전략 묶음별로 (수익률 막대 · 평가액 · 최대 낙폭 · 거래·승률 · 보유 · 추이 · 정상 범위) + 수익률 그래프 + TSB7 대기판 + 규칙. 폰에서는 카드형.
  - **자산** (`#asset`): 한 달에 한 번 점검판 — 순자산(지난달 말 대비), 마통 상환 진행 막대와 끝나는 시점, 월말 순자산·마통 그래프, '잔액 한 번에 넣기'. 하루하루 지출은 은행 앱에 맡깁니다. 예전 가계부 기록은 지우지 않고 그대로 저장돼 있습니다 (설정 → 자산 기록 내려받기).
  - **검증** (`#lab`): 연구 결과 지도 (`research.json`).
- **v3.1 실시간 시세:** 시황 탭을 보고 있을 때 브라우저가 직접 받아요 (장중 15초 · 아니면 60초). 미국 지수·종목·금리·환율·원자재 = CNBC 지금 시세(`quote.cnbc.com`, CORS `*`), 삼성전자·SK하이닉스 = CNBC 차트 1분봉(`ts-api.cnbc.com`, 국장 시간 + 마감 뒤 1시간), BTC·ETH = 바이낸스. 바뀐 칸만 다시 그리고 잠깐 테두리가 빛나요. 장중 실시간 값 옆에는 초록 점.
- **v3.1 그 밖:** 상세 창 오른쪽 위 X (스크롤해도 따라옴 · Esc · 바깥 누르기). 자동매매·검증 탭 위 '코인 | 주식' 전환 (주식은 준비 중 — 검증 항목은 research.json 의 `mkt: "stock"`).
- **기록이 있는 곳 (모두 비공개 `tsb7-paper`):**
  - 봇: `paper/*/equity.csv` · `trades.csv` · `reconcile.csv` · `watch.json`
  - Claude 계좌·브리핑: `desk/claude/state.json` · `desk/briefings/` (매일 09:20·21:20 예약 작업)
  - 코인 숫자: `desk/market.json`
  - 세계 시장 지표: `desk/macro.json` · 뉴스: `desk/news.json` — `macro_snap.py` (v1.1). 봇 워크플로가 4시간마다, `macro.yml` 이 그 사이 2시간마다(한국시간 홀수시 40분) 받음. 지표는 CNBC 일봉 + 지금 시세, 코인은 바이낸스. 뉴스는 연합뉴스·한국경제·매일경제·블록미디어·구글 뉴스(코인)·CNBC·미국 연준 RSS.
  - 자산: **`desk-ledger` 브랜치의 `desk/ledger.json`** — 화면에서 바꾸면 1초쯤 뒤 저장, 두 기기에서 동시에 바꾸면 항목별로 합침.
- **은행 연결:** 개인이 자기 계좌를 프로그램으로 직접 읽는 은행 API 는 사업자용이라 쓸 수 없습니다. 잔액은 한 달에 한 번 손으로 넣습니다.

## 설치 (한 번만)

1. **공개 저장소 `trading-desk` 만들기**
   - 무료 계정의 GitHub Pages는 공개 저장소에서만 됩니다. 여기에는 화면 코드만 올리고, 기록은 비공개 `tsb7-paper`에 둡니다.
   - `index.html`, `engine.js`, `app.js`, `learn.json`, `research.json`, `bands.json`, `vendor/`, `README.md`를 올립니다.
2. **Pages 켜기:** Settings → Pages → Source: Deploy from a branch → `main` / `(root)` → Save
   - 1~2분 뒤 `https://<아이디>.github.io/trading-desk/` 에서 열립니다.
3. **`tsb7-paper` 저장소에 `desk/` 폴더 올리기**
   - 올릴 파일: `engine.js`, `claude_engine.js`, `claude/orders.json`, `briefings/index.json`
   - 워크플로 파일 `.github/workflows/paper.yml`도 새것으로 교체합니다. Claude 계좌 체결 단계가 추가됐습니다.
4. **화면용 토큰 만들기**
   - GitHub → Settings → Developer settings → Fine-grained tokens
   - Repository access는 `tsb7-paper` 하나만 고릅니다.
   - Permissions → Repository permissions → **Contents: Read and write**를 줍니다.
   - cron-job.org에 쓴 토큰(Actions 권한)과는 따로 만드는 걸 권합니다.
5. **화면에서 연결:** 오른쪽 위 ⚙ 설정 → 저장소 주인(아이디) · `tsb7-paper` · `main` · 토큰 → "저장하고 연결"
   - 폰에서도 같은 방법으로 한 번 연결하면, 폰과 PC가 같은 계좌를 봅니다.

## 알아둘 점

- 토큰은 그 기기의 브라우저에만 저장됩니다. 공용 PC에서는 넣지 마세요.
- **"놓친 구간 확인 실패"가 뜰 때:** 브라우저가 바이낸스 REST API를 막은 경우입니다(광고 차단기, 회사망 등). 1분 뒤 자동으로 다시 시도합니다. 그때는 실시간 체결만 반영되고, 다음에 열 때 다시 확인합니다.
- **Claude 계좌의 가격:** GitHub 서버(미국)에서는 바이낸스 API가 막혀 있어서, 바이낸스 공개 시세 미러(data-api.binance.vision)의 현물 USDT 가격으로 계산합니다. 선물도 이 현물 가격을 쓰므로 차이는 보통 0.1% 안쪽이고, 펀딩비는 반영하지 않습니다.
- **v2 이전(원화 현물) 계좌:** 처음 열 때 현물만 1만 USDT로 새로 시작하고 선물 기록은 그대로 둡니다. 예전 기록은 브라우저의 `desk.me.v1`에 남겨 둡니다. Claude 계좌도 같은 이유로 새로 시작하고, 예전 상태는 `desk/claude/state.v1.json`에 남깁니다.
- **가상매매 봇(TSB7)은 그대로 업비트 원화입니다.** 실제로 돈을 넣을 거래소 기준으로 검증한 전략이라 바꾸지 않았습니다. 봇 계좌 탭의 금액은 원입니다.
- **`engine.js`는 두 곳에 같은 파일이 있습니다** (`trading-desk/engine.js`, `tsb7-paper/desk/engine.js`). 바꿀 때는 둘 다 바꿔야 화면과 Claude 계좌가 같은 규칙으로 체결됩니다.
