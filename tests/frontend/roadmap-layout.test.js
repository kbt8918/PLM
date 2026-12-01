/*
 * SCR-006 mTRM(통합로드맵) 순수 함수 단위 테스트 — src/frontend/js/roadmap-layout.js
 * 실행: node --test tests/frontend   (Node 18+ 내장 test runner, 추가 설치 없음)
 * 근거: CHANGES_2026-11-24.md, CHANGES_2026-12-01.md, rodmap_policy.txt
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const L = require(path.join(__dirname, '../../src/frontend/js/roadmap-layout.js'));
globalThis.window = globalThis;
require(path.join(__dirname, '../../src/frontend/js/mock/roadmap-overview.js'));
const LANES = globalThis.PNDES.mock.roadmapOverview.lanes;
const laneOf = (name) => LANES.find((l) => l.label === name);
const laneIdx = (name) => LANES.findIndex((l) => l.label === name);

const task = (o) => Object.assign({ kind: 'task', label: 't', start: 1, span: 4 }, o);
const LATE = '#e8a33d';

// ---------------- 막대 위치 / 겹침 ----------------
test('기간 보정: 범위 2025~2030, 시작>종료면 종료=시작', () => {
  assert.deepEqual(L.normalizeRange(2026, 2027), { from: 2026, to: 2027, years: 2, N: 24, off: 12 });
  assert.equal(L.normalizeRange(2029, 2026).to, 2029);
  assert.equal(L.normalizeRange('2024', '2031').from, 2025);
  assert.equal(L.normalizeRange('2024', '2031').to, 2030);
});

test('월 단위 우선, 분기는 x3', () => {
  assert.deepEqual(L.barMonths({ start: 2, span: 5 }), { start: 4, span: 15 });
  assert.deepEqual(L.barMonths({ start: 9, span: 1, m: { start: 25, span: 1 } }), { start: 25, span: 1 });
});

test('조회 기간 경계에서 잘리고 기간 밖은 숨김', () => {
  const r = L.normalizeRange(2026, 2026);
  assert.deepEqual(L.placeInRange({ start: 3, span: 4 }, r), { visible: true, colStart: 1, colSpan: 6 });
  assert.equal(L.placeInRange({ start: 1, span: 2 }, r).visible, false);
});

test('같은 row 키는 같은 줄, 없으면 막대마다 새 줄', () => {
  assert.deepEqual(L.assignRows([{ row: 'a' }, {}, { row: 'a' }, {}]), [1, 2, 1, 3]);
});

test('아래 줄 폴백: 1분기 이하 또는 같은 줄 뒤 과제와 겹침', () => {
  assert.equal(L.isCompact([task({ start: 1, span: 1 })], 0), true);
  const bars = [task({ row: 'x', start: 1, span: 2 }), task({ row: 'x', start: 4, span: 2 })];
  assert.equal(L.isCompact(bars, 0), true);
  const far = [task({ row: 'x', start: 1, span: 2 }), task({ row: 'x', start: 10, span: 2 })];
  assert.equal(L.isCompact(far, 0), false);
});

// ---------------- 배지 위치·색 ----------------
test('배지 케이스: P1 ═ P2 P3 / P1 P2 ═ P3 / P1 ═ P2 P3 P4 / P1 P2 ═ P3 P4', () => {
  const c1 = task({ milestones: ['P1'] });
  const c2 = task({ milestones: ['P1', 'P2'] });
  const c3 = task({ milestones: ['P1'], p4: true });
  const c4 = task({ milestones: ['P1', 'P2'], p4: true });
  assert.deepEqual([L.leftPhases(c1), L.rightPhases(c1)], [['P1'], ['P2', 'P3']]);
  assert.deepEqual([L.leftPhases(c2), L.rightPhases(c2)], [['P1', 'P2'], ['P3']]);
  assert.deepEqual([L.leftPhases(c3), L.rightPhases(c3)], [['P1'], ['P2', 'P3', 'P4']]);
  assert.deepEqual([L.leftPhases(c4), L.rightPhases(c4)], [['P1', 'P2'], ['P3', 'P4']]);
});

test('P3 등록돼도 P3·P4는 항상 오른쪽', () => {
  const b = task({ milestones: ['P1', 'P2', 'P3'], p4: true });
  assert.deepEqual(L.rightPhases(b), ['P3', 'P4']);
});

test('보고일 미등록(P2 단계)이면 P2를 왼쪽, 노랑', () => {
  const b = task({ milestones: ['P1'], color: LATE });
  assert.deepEqual(L.leftPhases(b), ['P1', 'P2']);
  assert.equal(L.phaseState(b, 'P2'), 'late');
  assert.equal(L.phaseState(b, 'P3'), 'todo');
});

test('배지 색: P1 항상 초록, 등록 초록, 첫 미등록 단계만 노랑, P4 항상 흰색', () => {
  const late = task({ milestones: ['P1', 'P2'], color: LATE, p4: true });
  assert.deepEqual(['P1', 'P2', 'P3', 'P4'].map((p) => L.phaseState(late, p)), ['done', 'done', 'late', 'todo']);
  const ok = task({ milestones: ['P1', 'P2', 'P3', 'P4'], p4: true });
  assert.equal(L.phaseState(ok, 'P4'), 'todo');
  assert.equal(L.phaseState(task({}), 'P1'), 'done');
});

test('막대 색: 초록 / 지연 노랑', () => {
  assert.equal(L.taskBarColor(task({ color: '#22a559' })), '#12842f');
  assert.equal(L.taskBarColor(task({ color: LATE })), '#e0a21b');
});

// ---------------- 노출 규칙 / 필터 ----------------
test('분과 미매핑 레인 비노출', () => {
  assert.equal(L.isMappedLane({ label: '분과 미매핑', unmapped: true, bars: [] }), false);
  assert.equal(L.isMappedLane({ label: '', bars: [] }), false);
  assert.equal(L.isMappedLane(laneOf('물류')), true);
});

test('로드맵 tasks에 있는 상세과제만 노출 (차체 연계 안 된 과제 비노출)', () => {
  const lane = laneOf('차체');
  const shown = lane.bars.filter((b) => b.kind === 'task' && L.isLinkedTask(lane, b)).map((b) => b.label);
  assert.ok(!shown.includes('1개월 과제 (2027-01)'));
  assert.ok(shown.includes('상세과제명#'));
});

test('진행상태 필터: 현재 단계 일치, P4는 p4 대상만', () => {
  const p2 = task({ milestones: ['P1', 'P2'] });
  assert.equal(L.passesPhaseFilter(p2, ''), true);
  assert.equal(L.passesPhaseFilter(p2, 'P2'), true);
  assert.equal(L.passesPhaseFilter(p2, 'P1'), false);
  assert.equal(L.passesPhaseFilter(p2, 'P4'), false);
  const p4 = task({ milestones: ['P1', 'P2'], p4: true });
  assert.equal(L.passesPhaseFilter(p4, 'P4'), true);
  assert.equal(L.passesPhaseFilter(p4, 'P2'), false);
});

test('로드맵 hover 팝업: 막대 있는 과제만, 단계=막대 현재 단계', () => {
  const lane = laneOf('물류');
  const rm = lane.bars.find((b) => b.label === '로드맵 제목02');
  const list = L.hoverTasks(lane, rm);
  assert.deepEqual(list.map((t) => t.name), ['무인지게차 자율주행 경로 최적화', 'AMR 부품 공급 자동화']);
  assert.deepEqual(list.map((t) => t.phase), ['P1', 'P3']);
  assert.deepEqual(list.map((t) => t.idx), [0, 1]);
});

// ---------------- 연계선 ----------------
test('부모 노드: 문자열/배열 모두, 다른 분과 부모는 제외', () => {
  assert.deepEqual(L.parentNodes({ linkFromNode: '2-0' }, 2), ['2-0']);
  assert.deepEqual(L.parentNodes({ linkFromNode: ['5-0', '5-1', '4-0'] }, 5), ['5-0', '5-1']);
  assert.deepEqual(L.parentNodes({}, 0), []);
});

test('연계 쌍: 로드맵끼리만, 샘플 5분과 건수', () => {
  const pairs = L.linkPairs(LANES);
  const by = (name) => pairs.filter((p) => p.to.startsWith(laneIdx(name) + '-'));
  assert.equal(by('물류').length, 1);
  assert.equal(by('지게차').length, 1);
  assert.equal(by('#A').length, 2);
  assert.equal(by('#B').length, 5);
  assert.ok(by('#B').every((p) => p.kidCount === 5 && p.parentCount === 1));
  assert.equal(by('도장').length, 2);
  assert.ok(by('도장').every((p) => p.parentCount === 2));
  pairs.forEach((p) => {
    const [li, bi] = p.to.split('-').map(Number);
    assert.equal(LANES[li].bars[bi].kind, 'roadmap');
  });
});

const rect = (left, right, top, height = 20) => ({ left, right, top, height });

test('케이스1 같은 줄 1:1: 부모 오른쪽 끝 → 자식 왼쪽 끝 직선 + 오른쪽 화살표', () => {
  const lk = L.linkPath({ parentCount: 1, kidCount: 1 }, rect(100, 200, 10), rect(300, 400, 10), { left: 100 }, { left: 300 });
  assert.equal(lk.kind, 'same-row');
  assert.equal(lk.d, 'M 200 20 H 300');
  assert.equal(lk.head, 'M 300 20 L 292 15.5 L 292 24.5 Z');
});

test('케이스2 아래 줄 1:1 / 케이스3 체인: 부모 왼쪽에서 꺾어 자식 왼쪽으로', () => {
  const lk = L.linkPath({ parentCount: 1, kidCount: 1 }, rect(100, 200, 10), rect(300, 400, 60), { left: 100 }, { left: 300 });
  assert.equal(lk.kind, 'elbow');
  assert.equal(lk.d, 'M 98 20 H 84 V 70 H 298');
  assert.equal(lk.cx, 298);
});

test('케이스4 1부모→여러 자식: 자식에서 시작해 부모에서 화살표', () => {
  const lk = L.linkPath({ parentCount: 1, kidCount: 5 }, rect(100, 200, 10), rect(300, 400, 60), { left: 100 }, { left: 300 });
  assert.equal(lk.kind, 'multi-child');
  assert.equal(lk.d, 'M 298 70 H 84 V 20 H 98');
  assert.deepEqual([lk.cx, lk.cy], [98, 20]);
});

test('케이스5 여러 부모→1자식: 부모 오른쪽 끝 → 자식 앞 16px에서 합류 → 자식 왼쪽', () => {
  const lk = L.linkPath({ parentCount: 2, kidCount: 1 }, rect(100, 200, 10), rect(300, 400, 60), { left: 100 }, { left: 300 });
  assert.equal(lk.kind, 'multi-parent');
  assert.equal(lk.d, 'M 200 20 H 284 V 70 H 300');
  assert.deepEqual([lk.cx, lk.cy], [300, 70]);
});

// ---------------- 검색어 조회 (CHANGES_2026-12-01b) ----------------
const ALL = { q: '', phase: '', showMtrm: true, showTask: true, range: L.normalizeRange(2025, 2030), prevVer: false };
const shownLabels = (lane, f) => lane.bars.filter((b, i) => L.isBarShown(lane, i, f)).map((b) => b.label);
const shownLanes = (f) => LANES.filter((l) => L.isLaneShown(l, f)).map((l) => l.label);

test('검색어 정규화: trim + 소문자, 빈 검색어는 전체 통과', () => {
  assert.equal(L.normalizeQuery('  AGV '), 'agv');
  assert.equal(L.normalizeQuery(null), '');
  const lane = laneOf('물류');
  assert.ok(lane.bars.every((b, i) => L.matchesQuery(lane, i, '   ')));
});

test('분과명 일치: 그 분과의 로드맵·연계 상세과제 전부', () => {
  const f = Object.assign({}, ALL, { q: '지게' });
  assert.deepEqual(shownLanes(f), ['물류', '지게차']); // 물류는 "무인지게차…" 과제명이 일치
  assert.deepEqual(shownLabels(laneOf('지게차'), f), ['지게차 무인화 로드맵', '상세과제명#', '지게차 2차 로드맵', '지게차 2차 적용']);
});

test('로드맵 이름 일치: 그 로드맵 + 연계 상세과제', () => {
  const f = Object.assign({}, ALL, { q: '로드맵 제목02' });
  assert.deepEqual(shownLanes(f), ['물류']);
  assert.deepEqual(shownLabels(laneOf('물류'), f), ['로드맵 제목02', '무인지게차 자율주행 경로 최적화', 'AMR 부품 공급 자동화']);
});

test('연계 상세과제 이름 일치: 그 로드맵 + 일치한 상세과제만', () => {
  const f = Object.assign({}, ALL, { q: 'amr' }); // 대소문자 무시
  assert.deepEqual(shownLanes(f), ['물류']);
  assert.deepEqual(shownLabels(laneOf('물류'), f), ['로드맵 제목02', 'AMR 부품 공급 자동화']);
});

test('상세과제 이름 일치: 그 상세과제 + 연계된 로드맵', () => {
  const f = Object.assign({}, ALL, { q: '코봇 체결' });
  assert.deepEqual(shownLanes(f), ['조립']);
  assert.deepEqual(shownLabels(laneOf('조립'), f), ['조립 자동화 로드맵', '코봇 체결 자동화']);
});

test('결과 없는 분과 행 제거, 일치 없으면 0행, 빈 검색어는 전체(11행)', () => {
  assert.deepEqual(shownLanes(Object.assign({}, ALL, { q: '없는검색어xyz' })), []);
  assert.equal(shownLanes(ALL).length, 11);
});

test('다른 필터와 AND: 진행상태 / 체크박스 / 기간', () => {
  const lane = laneOf('물류');
  // 로드맵 제목02 검색 + P3 → 로드맵 + P3 과제만
  assert.deepEqual(shownLabels(lane, Object.assign({}, ALL, { q: '로드맵 제목02', phase: 'P3' })), ['로드맵 제목02', 'AMR 부품 공급 자동화']);
  // mTRM 체크 해제 → 검색 일치 과제만, 과제 없는 분과(도장 등)는 행 제거
  const noMtrm = Object.assign({}, ALL, { showMtrm: false });
  assert.deepEqual(shownLabels(lane, Object.assign({}, noMtrm, { q: 'amr' })), ['AMR 부품 공급 자동화']);
  assert.ok(!shownLanes(noMtrm).includes('도장'));
  // 기간 2029~2030: 해당 기간 막대가 있는 #A(3차 2029-10~), #B(제목09 ~2029-06)만 남고 나머지 행 제거
  assert.deepEqual(shownLanes(Object.assign({}, ALL, { range: L.normalizeRange(2029, 2030) })), ['#A', '#B']);
  // 기간 2028: #A 3차(2029-10~)는 빠지고 2차만
  assert.deepEqual(shownLabels(laneOf('#A'), Object.assign({}, ALL, { q: '#A', range: L.normalizeRange(2028, 2028) })), ['#A 2차 로드맵']);
});

test('이전 버전(Ver.0)은 prev 기간으로 기간 판정', () => {
  const lane = laneOf('물류'); // 로드맵 제목02: 현재 start 8(2026-10~), prev start 9(2027-01~)
  const idx = lane.bars.findIndex((b) => b.label === '로드맵 제목02');
  const r2026 = L.normalizeRange(2026, 2026);
  assert.equal(L.isBarShown(lane, idx, Object.assign({}, ALL, { range: r2026 })), true);
  assert.equal(L.isBarShown(lane, idx, Object.assign({}, ALL, { range: r2026, prevVer: true })), false);
});
