# 트레이딩 데스크 (v2 · 2026-12-04)

자동매매 기록 · 세계 시황 · 가계부를 한 화면에서 보는 개인 대시보드입니다. GitHub Pages(이 공개 저장소)에는 화면 코드만 두고, 기록은 비공개 저장소 `tsb7-paper`에서 읽고 씁니다.

- **페이지:** 위쪽 탭 — 주소 끝 `#auto` 처럼 남아서 새로고침해도 그 페이지가 열립니다.
  - **자동매매** (`#auto`): 업비트 원화 가상매매 봇 A~I · 기준선 BH·BF · Claude 계좌를 한 표로 (평가액·수익률·제때 했다면·최대 낙폭·거래·승률·보유·정상 범위) + 수익률 그래프(이름을 눌러 숨기기) + TSB7 대기판 + 규칙.
  - **시황** (`#mkt`): 세계 시장 지표 13개 작은 차트(나스닥 100 · S&P 500 · 반도체 · VIX · 미국 10년 금리 · 달러 인덱스 · 원/달러 · 엔/달러 · 금 · WTI · 코스피 · 닛케이 · 비트코인, 1개월·3개월·1년, 누르면 2년 크게) + 코인 숫자 + 아침·저녁 브리핑.
  - **자산** (`#asset`): 가계부 달력(날마다 수입·지출·저축·상환), 매달 고정 항목(월급·적금·연금 등 한 번에 넣기), 계좌 잔액(입출금·마통·적금·연금·투자), 순자산·마통 그래프, 연금 세액공제 진행률, 은행 내역(CSV·엑셀) 가져오기.
  - **검증** (`#lab`): 연구 결과 지도 (`research.json`).
- **v2 에서 없앤 것:** 거래 탭(차트·호가·주문·매매 일지·통계), 성과 탭의 내 재량 계좌와 주간 매매 일지 평가 (예약 작업도 끔). 예전 내 계좌 기록(`desk-me` 브랜치의 `desk/me.json`)은 지우지 않고 그대로 남아 있습니다.
- **기록이 있는 곳 (모두 비공개 `tsb7-paper`):**
  - 봇: `paper/*/equity.csv` · `trades.csv` · `reconcile.csv` · `watch.json`
  - Claude 계좌·브리핑: `desk/claude/state.json` · `desk/briefings/` (매일 09:20·21:20 예약 작업)
  - 코인 숫자: `desk/market.json` · 세계 시장 지표: `desk/macro.json` (`macro_snap.py`, 4시간마다 봇 워크플로에서 · 수동은 Actions → Macro snapshot)
  - 가계부: **`desk-ledger` 브랜치의 `desk/ledger.json`** — 화면에서 바꾸면 1초쯤 뒤 저장, 두 기기에서 동시에 바꾸면 항목별로 합침.
- **은행 연결:** 개인이 자기 계좌를 프로그램으로 직접 읽는 은행 API 는 사업자용(오픈뱅킹 이용기관·하나은행 Open API 이용기관)이라 쓸 수 없습니다. 대신 하나은행 앱·인터넷뱅킹의 거래내역을 엑셀/CSV 로 저장해 '은행 내역 가져오기'로 넣습니다 (같은 거래는 한 번만, 가게 이름으로 분류 자동, 마지막 잔액도 반영).

## 설치 (한 번만)

1. **공개 저장소 `trading-desk` 만들기**
   - 무료 계정의 GitHub Pages는 공개 저장소에서만 됩니다. 여기에는 화면 코드만 올리고, 기록은 비공개 `tsb7-paper`에 둡니다.
   - `index.html`, `engine.js`, `app.js`, `README.md`를 올립니다.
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
