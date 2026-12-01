# 생기포털 v3 — 로컬 Claude Code 반영용 패키지 (최신)

갱신일: 2026-12-01 (통합 로드맵 2차 고도화)

## 파일
- `생기포털 v3.dc.html` — 최신 기준 소스 (단일 파일). 브라우저로 열면 화면과 인터랙션을 바로 확인 가능
- `support.js`, `image-slot.js` — 실행에 필요한 런타임 (HTML과 같은 폴더에 둘 것)
- `RUN_PROMPT.md` — **Claude Code에 붙여넣을 실행 프롬프트(① 분석 → ② 구현 → ③ 확인)와 반영 방법**
- `CHANGES_2026-12-01.md` — 이번 변경 내역(통합 로드맵 2차)과 적용 체크리스트
- `CHANGES_2026-11-24.md`, `CHANGES_2026-10-24.md` — 이전 변경 내역
- `rodmap_policy.txt` — 통합 로드맵 기획 정책 원문
- `SCREENS_INVENTORY.md` — 메뉴 구조, 화면 16개, 팝업 목록

## 반영 방법
1. 이 폴더 전체를 로컬 리포지토리 `src/frontend/design-import/` 에 덮어쓰기
2. 커밋
   ```
   git add src/frontend/design-import
   git commit -m "design-import: 통합 로드맵 2차 고도화 (2026-12-01)"
   ```
3. 리포지토리 루트에서 `claude` 실행 후 `RUN_PROMPT.md` 의 ① → ② → ③ 순서로 붙여넣기

## 참고
- 화면의 데이터는 모두 목업(샘플) 값입니다. 실제 구현은 API 필드 설계가 필요합니다.
- 소스와 문서가 다르면 소스가 우선이고, 문서끼리 충돌하면 날짜가 최신인 `CHANGES` 가 우선입니다.
