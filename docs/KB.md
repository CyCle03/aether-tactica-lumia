# Aether Tactica — Project Knowledge Base (KB)

## 1. 아키텍처 개요
외부 빌드 도구나 런타임 의존성 없이 순수 HTML5 / CSS3 / Vanilla JS로 구성된 정적 웹앱입니다.

| 파일 | 역할 |
| :--- | :--- |
| `index.html` | 진입점, 모바일/PC 공용 HUD, 6탭 하단 네비게이션, 배틀 보드, 튜토리얼/로그/승패 모달 |
| `css/style.css` | `100dvh` 모바일 풀스크린 레이아웃 + `960px+` PC 반응형 와이드 레이아웃, VFX 애니메이션 |
| `js/audio.js` | `AudioEngine` — Web Audio API 기반 로비/전투 루프 BGM 및 10종 레이어드 SFX |
| `js/art.js` | `CardArt` — 종족·속성별 오리지널 SVG 카드 아트워크 렌더러 |
| `js/cards.js` | `CARD_DB`(87), `STARTER_DECKS`(8), `SHOP_PACKS`(6), `STORY_STAGES`(6), `ITEM_DB`(8), `MISSIONS`(4) |
| `js/game.js` | 2×3 전투 엔진, AI, VFX, 골드/소울 경제, 3D 팩 개봉, 앨범 UR 소환, 장비/강화, 안전 저장(`localStorage`) |
| `assets/` | 오리지널 키아트(`cover-16x9.jpg`), 스토어 아이콘(`thumb-1x1.jpg`), 전장 배경(`arena-bg.jpg`) |
| `scripts/test-engine.js` | Node.js 헤드리스 자동화 테스트 (에셋 대소문자, 데이터 무결성, 전투 규칙, 경제/앨범/장비) |
| `scripts/build-zip.ps1` | LumiA. Worlds 업로드용 `dist/aether-tactica-lumia.zip` 생성 스크립트 |

---

## 2. 핵심 전투 및 경제 공식
- **진영 인덱스 (`slots[0..5]`):** `0, 1(마스터), 2` = 후열 / `3, 4, 5` = 전열
- **공격 대상 규칙 (`getValidAttackTargets`):**
  - 전열(`3..5`)에 생물이 존재하면 근접 유닛은 전열만 공격 가능 (`[수호]`가 있으면 `[수호]` 우선).
  - `[원거리]` 유닛은 전열을 무시하고 후열 생물 및 마스터(`slot 1`) 직접 타격 가능.
- **속성 상성 (`ELEMENT_ADV`):** `light > dark > water > fire > forest > light` (우위 시 공격 피해 `+1`).
- **소울 봉인:** 플레이어 마스터(`isMaster`)가 적 생물 처치 시 50% 확률로 해당 카드 1장 컬렉션 획득.
- **재화 환전 (`SOUL_EXCHANGE_RATE`):** `1 소울 = 5,000 G`.
- **카드팩 확률 (`buyPack`):**
  - 골드 팩(5장): `SR 14%`, `R 31%`, `N 55%`
  - 레어 상자(1 소울, 1장): `SR 25%`, `R 75%`
  - 슈퍼레어 상자(5 소울, 1장): `SR 100%`
- **울티메이트(`UR`) 해금:** `N`, `R`, `SR` 전체 카드를 앨범에 1장씩 등록 시 미보유 우선 랜덤 `UR` 1장 획득 후 하위 등급 앨범 초기화.
- **중복 카드 분해 (`disenchantAllDuplicates`):** 4장 이상 초과분만 분해 (`N 200G`, `R 500G`, `SR 1,200G`, `UR 3,000G`).

---

## 3. 운영 배포 런북 (Oracle / Caddy)
- **운영 도메인:** `https://scm.elcherlab.com`
- **서버 배포 경로:** `/home/ubuntu/aether-tactica-lumia`
- **웹 서버 설정:** `/etc/caddy/Caddyfile` (`scm.elcherlab.com` 블록, `root * /home/ubuntu/aether-tactica-lumia`, `Cache-Control: no-cache`, `.git`·`/docs` 차단 권장)
- **업데이트 절차:**
  1. 로컬 테스트: `node .\scripts\test-engine.js`
  2. 커밋 & 푸시: `git push origin main`
  3. 서버 반영: `ssh oracle "git -C /home/ubuntu/aether-tactica-lumia pull --ff-only"`
  4. 헬스 체크: `curl -sI https://scm.elcherlab.com` (`200 OK` 확인)
