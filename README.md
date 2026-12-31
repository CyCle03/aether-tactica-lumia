# Aether Tactica (에테르 택티카) — LumiA. Worlds Edition

**100% 오리지널 IP·에셋·오디오**로 제작된 모바일/PC 크로스플랫폼 **2×3 전술 카드 배틀(TCG)** 웹 게임입니다. 외부 라이브러리나 서버 의존성 없이 단일 `.zip` 패키지로 **LumiA. Worlds (루미아 월드)**에 바로 제출할 수 있습니다.

- **운영 URL:** https://scm.elcherlab.com
- **기술 문서 / KB:** [docs/KB.md](docs/KB.md)

## 핵심 게임플레이
- **2×3 전술 진영 & 자리 교체:** 앞열 생물로 뒷열과 마스터를 보호하며, 아군 생물은 턴당 1회 빈 칸 이동 또는 자리 교체가 가능합니다.
- **마스터 전투 참여 & 소울 봉인:** 마스터도 자체 공격력으로 전투에 참여하며, 마스터로 적 생물에 마지막 일격을 가하면 50% 확률로 해당 카드를 획득합니다.
- **속성 상성 순환:** `✨빛 > 🌑어둠 > 💧물 > 🔥불 > 🌿숲 > ✨빛` (상성 우위 공격 시 피해 +1)
- **87종 카드 & 8종 테마 덱:** 오크, 고블린, 늑대(울프스레인), 공룡, 블리자드, 이집트 신화, 언데드, 천계
- **수집·성장 루프:**
  - 6장 스토리 캠페인 + 자유 배틀 + 반복 미션 4종
  - 골드/소울 이중 재화 (`1 소울 = 5,000 G`) 및 3D 카드팩 개봉 연출
  - 카드 앨범에 하위 등급(`N`/`R`/`SR`)을 모두 등록하면 랜덤 **UR(울티메이트)** 1장 소환
  - 전투 드랍 장비 8종 장착/판매 및 마스터 공격력·체력 영구 훈련

## 로컬 테스트 및 빌드
```powershell
# 1. 자동화 엔진·데이터·규칙 테스트 실행
node .\scripts\test-engine.js

# 2. LumiA. Worlds 제출용 ZIP 패키지 생성 (dist/aether-tactica-lumia.zip)
pwsh -NoProfile -File .\scripts\build-zip.ps1
```

## LumiA. Worlds 제출 체크리스트
- [x] `dist/aether-tactica-lumia.zip` 최상위 루트에 `index.html` 배치
- [x] 모든 경로 상대 경로 및 대소문자 일치 검증 완료 (`test-engine.js`)
- [x] 외부 CDN·외부 오디오·타사 저작권 리소스 의존성 0개
- [x] iframe 샌드박스 환경 `localStorage` 안전 래퍼 적용
- [x] 스토어 등록용 16:9 커버(`assets/cover-16x9.jpg`) 및 1:1 아이콘(`assets/thumb-1x1.jpg`) 포함
