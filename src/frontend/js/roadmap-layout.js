/*
 * SCR-006 mTRM(통합로드맵) 간트 — 막대 위치/겹침 계산 순수 함수
 * 근거: design-import/생기포털 v3.dc.html rmRange()/rmLanes/measureRmLinks 계산 로직(2026-11-24, 2026-12-01),
 *       CHANGES_2026-11-24.md 2~5번, CHANGES_2026-12-01.md 2·3·5번, rodmap_policy.txt.
 * 모든 계산은 "월 컬럼" 기준이다: 축은 2025-01 ~ 2030-12 고정 72개월(컬럼 1 = 2025-01).
 * DOM/state에 의존하지 않으므로 node에서도 단독 실행·검증할 수 있다.
 */
(function (global) {
  'use strict';

  var BASE_YEAR = 2025;
  var MAX_YEAR = 2030;
  var TOTAL_MONTHS = (MAX_YEAR - BASE_YEAR + 1) * 12; // 72

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // 조회 기간 보정: 2025~2030 범위, 시작 > 종료이면 종료를 시작에 맞춘다.
  // 반환: from/to(연도), years, N(기간 월 수), off(기간 시작 전 월 수)
  function normalizeRange(fromYear, toYear) {
    var from = Math.min(MAX_YEAR, Math.max(BASE_YEAR, Number(fromYear) || BASE_YEAR));
    var to = Math.min(MAX_YEAR, Math.max(from, Number(toYear) || MAX_YEAR));
    var years = to - from + 1;
    return { from: from, to: to, years: years, N: years * 12, off: (from - BASE_YEAR) * 12 };
  }

  // 막대 기간을 월 단위로: m{start,span}(월)이 있으면 우선, 없으면 분기 start/span x3
  function barMonths(bar) {
    if (bar.m) return { start: bar.m.start, span: bar.m.span };
    return { start: (bar.start - 1) * 3 + 1, span: bar.span * 3 };
  }

  // 조회 기간 기준 컬럼 배치. 기간 밖이면 visible=false, 경계에 걸치면 경계에서 자른다.
  // colStart/colSpan은 72컬럼 격자 기준(기간 시작 = 컬럼 1)
  function placeInRange(bar, range) {
    var mm = barMonths(bar);
    var s0 = mm.start - range.off;
    var visible = s0 + mm.span > 1 && s0 <= range.N;
    var s = Math.max(1, s0);
    var e = Math.min(range.N + 1, s0 + mm.span);
    return { visible: visible, colStart: s, colSpan: Math.max(1, e - s) };
  }

  // 같은 줄 배치: row 값이 같으면 같은 줄, 없으면 막대마다 새 줄. 반환: 막대 순서대로 1-based 줄 번호
  function rowKeyOf(bar, idx) { return bar.row != null ? bar.row : ('u' + idx); }
  function assignRows(bars) {
    var ids = {};
    var count = 0;
    return bars.map(function (bar, idx) {
      var k = rowKeyOf(bar, idx);
      if (!(k in ids)) ids[k] = ++count;
      return ids[k];
    });
  }

  // 진행상태: P1~P3은 모든 상세과제, P4는 p4:true만. milestones 없으면 P1만 완료
  function phaseSeq(bar) { return bar.p4 ? ['P1', 'P2', 'P3', 'P4'] : ['P1', 'P2', 'P3']; }
  function donePhases(bar) { return bar.milestones || ['P1']; }
  function pendingPhases(bar) {
    var done = donePhases(bar);
    return phaseSeq(bar).filter(function (p) { return done.indexOf(p) === -1; });
  }

  // ---- 2026-12-01 진행상태 배지(P1~P4) 규칙 — 근거: v3.dc.html leftOf/rightOf/stOf, rodmap_policy.txt ----
  var LATE_COLOR = '#e8a33d'; // mock color 값: 보고일에 실적 미등록(지연)
  function isLate(bar) { return bar.color === LATE_COLOR; }
  function currentPhase(bar) { var d = donePhases(bar); return d[d.length - 1]; }

  // 막대 왼쪽 배지: P1은 항상, P2는 등록됐거나 보고일 미등록(현재 P2 단계·지연)이면 왼쪽
  function leftPhases(bar) {
    var done = donePhases(bar);
    var p2Left = done.indexOf('P2') !== -1 || isLate(bar);
    return p2Left ? ['P1', 'P2'] : ['P1'];
  }
  // 막대 오른쪽 배지: 나머지 단계(P3·P4는 항상 오른쪽)
  function rightPhases(bar) {
    var left = leftPhases(bar);
    return phaseSeq(bar).filter(function (p) { return left.indexOf(p) === -1; });
  }
  // 배지 상태: 'done'(초록) | 'late'(노랑) | 'todo'(흰색). P1 항상 초록, P4 항상 흰색,
  // 지연 과제는 첫 미등록 단계(P2→P3) 하나만 노랑
  function phaseState(bar, p) {
    var done = donePhases(bar);
    if (p === 'P1' || (p !== 'P4' && done.indexOf(p) !== -1)) return 'done';
    if (isLate(bar)) {
      var lateP = ['P2', 'P3'].filter(function (q) { return done.indexOf(q) === -1; })[0];
      if (p === lateP) return 'late';
    }
    return 'todo';
  }
  // 상세과제 막대 색: 일정/실적 등록=초록, 보고일에 실적 미등록=노랑
  function taskBarColor(bar) { return isLate(bar) ? '#e0a21b' : '#12842f'; }

  // ---- 2026-12-01 노출 규칙 — 근거: v3.dc.html show 조건, CHANGES_2026-12-01.md 2번 ----
  // 분과가 없는 레인(분과 미매핑)은 노출하지 않는다
  function isMappedLane(lane) { return !!lane && !lane.unmapped && !!lane.label; }
  // 같은 분과 로드맵의 tasks 목록에 이름이 있는 상세과제만 노출
  function isLinkedTask(lane, bar) {
    return lane.bars.some(function (r) {
      return r.kind === 'roadmap' && (r.tasks || []).some(function (t) { return t[0] === bar.label; });
    });
  }
  // 진행상태 필터(''=전체, P1~P4): 현재 단계 일치. P4는 p4 대상만, p4 대상은 P4 선택 시에만(소스 동일)
  function passesPhaseFilter(bar, phase) {
    if (!phase) return true;
    if (phase === 'P4') return !!bar.p4;
    if (bar.p4) return false;
    return currentPhase(bar) === phase;
  }
  // ---- 2026-12-01b 검색어 조회 — 근거: v3.dc.html show 조건(rmAppQ), CHANGES_2026-12-01b.md ----
  // 검색어 정규화: 앞뒤 공백 제거 + 소문자(대소문자 무시)
  function normalizeQuery(q) { return String(q == null ? '' : q).trim().toLowerCase(); }
  // 검색 일치: 빈 검색어는 전체 통과. 부분 일치.
  //  - 분과명 일치: 그 분과의 모든 막대
  //  - 로드맵: 자기 이름 또는 연계 상세과제(tasks) 이름이 일치
  //  - 상세과제: 자기 이름 일치, 또는 이름이 일치하는 로드맵에 연계됨
  function matchesQuery(lane, barIdx, q) {
    var Q = normalizeQuery(q);
    if (!Q) return true;
    var m = function (s) { return String(s || '').toLowerCase().indexOf(Q) !== -1; };
    if (m(lane.label)) return true;
    var b = lane.bars[barIdx];
    if (b.kind === 'roadmap') return m(b.label) || (b.tasks || []).some(function (t) { return m(t[0]); });
    return m(b.label) || lane.bars.some(function (r) {
      return r.kind === 'roadmap' && m(r.label) && (r.tasks || []).some(function (t) { return t[0] === b.label; });
    });
  }

  // 막대 노출 종합 판정(AND): 검색어 + 연계 상세과제 + 체크박스(mTRM/기술과제) + 진행상태 + 조회 기간.
  // filters: { q, phase, showMtrm, showTask, range, prevVer }. prevVer면 이전 버전(prev) 기간으로 기간 판정
  function isBarShown(lane, barIdx, filters) {
    var f = filters || {};
    var bar = lane.bars[barIdx];
    if (!matchesQuery(lane, barIdx, f.q)) return false;
    if (bar.kind === 'roadmap') {
      if (f.showMtrm === false) return false;
    } else {
      if (f.showTask === false || !isLinkedTask(lane, bar) || !passesPhaseFilter(bar, f.phase || '')) return false;
    }
    var period = (f.prevVer && bar.prev) ? Object.assign({}, bar, bar.prev) : bar;
    return placeInRange(period, f.range || normalizeRange()).visible;
  }
  // 분과 행 노출: 분과가 있고, 표시할 막대가 하나 이상(검색 결과 없음 등 빈 행은 제거)
  function isLaneShown(lane, filters) {
    if (!isMappedLane(lane)) return false;
    return lane.bars.some(function (b, i) { return isBarShown(lane, i, filters); });
  }

  // 로드맵 hover 팝업 연계과제: 차트에 막대가 있는 과제만, 단계는 막대의 현재 단계.
  // idx = 원본 tasks 배열 인덱스(과제 클릭 시 상세 팝업 연결용)
  function hoverTasks(lane, roadmap) {
    return (roadmap.tasks || []).reduce(function (acc, t, idx) {
      var x = lane.bars.filter(function (y) { return y.kind === 'task' && y.label === t[0]; })[0];
      if (x) acc.push({ idx: idx, name: t[0], phase: currentPhase(x), status: t[2], start: t[3], span: t[4], who: t[5] });
      return acc;
    }, []);
  }

  // ---- 2026-12-01 로드맵 연계선 — 근거: v3.dc.html measureRmLinks, CHANGES_2026-12-01.md 5번 ----
  // 부모 노드 id 목록: linkFromNode 문자열/배열 중 같은 레인('li-')에 속한 것만
  function parentNodes(bar, laneIdx) {
    return [].concat(bar.linkFromNode || []).filter(function (p) { return String(p).indexOf(laneIdx + '-') === 0; });
  }
  // 그려야 할 연결 목록: { from, to, parentCount, kidCount }. 상세과제끼리는 연결하지 않음(로드맵만)
  function linkPairs(lanes) {
    var out = [];
    lanes.forEach(function (lane, li) {
      if (!isMappedLane(lane)) return;
      lane.bars.forEach(function (b, bi) {
        if (b.kind !== 'roadmap') return;
        var parents = parentNodes(b, li);
        parents.forEach(function (pn) {
          var kids = lane.bars.filter(function (o) { return o.kind === 'roadmap' && [].concat(o.linkFromNode || []).indexOf(pn) !== -1; }).length;
          out.push({ from: pn, to: li + '-' + bi, parentCount: parents.length, kidCount: kids });
        });
      });
    });
    return out;
  }
  // 연결선 경로(SVG d) + 오른쪽 화살촉. 좌표는 간트 기준(base) 상대값.
  // f/t: 부모/자식 막대 {left,right,top,height}, fCell/tCell: 막대 셀(왼쪽 기준선) {left}
  function linkPath(pair, f, t, fCell, tCell) {
    var r = function (v) { return Math.round(v * 10) / 10; };
    var x1 = fCell.left - 2, y1 = f.top + f.height / 2;
    var x2 = tCell.left - 2, y2 = t.top + t.height / 2;
    var gx = Math.min(x1, x2) - 14;
    var d, cx, cy, kind;
    if (Math.abs(y1 - y2) < 3 && f.right < t.left) {
      // 1) 같은 줄 1:1 — 부모 오른쪽 끝 → 자식 왼쪽 끝 직선
      kind = 'same-row'; d = 'M ' + r(f.right) + ' ' + r(y1) + ' H ' + r(t.left); cx = r(t.left); cy = r(y2);
    } else if (pair.parentCount > 1 && f.right < t.left) {
      // 5) 여러 부모 → 1자식 — 각 부모 오른쪽 끝에서 자식 앞(16px)에서 합쳐져 자식 왼쪽으로
      var mx = t.left - 16;
      kind = 'multi-parent'; d = 'M ' + r(f.right) + ' ' + r(y1) + ' H ' + r(mx) + ' V ' + r(y2) + ' H ' + r(t.left); cx = r(t.left); cy = r(y2);
    } else if (pair.parentCount === 1 && pair.kidCount > 1) {
      // 4) 1부모 → 여러 자식 — 자식에서 시작해 부모에서 화살표로 끝남
      kind = 'multi-child'; d = 'M ' + r(x2) + ' ' + r(y2) + ' H ' + r(gx) + ' V ' + r(y1) + ' H ' + r(x1); cx = r(x1); cy = r(y1);
    } else {
      // 2) 아래 줄 1:1, 3) 체인 — 부모 왼쪽에서 꺾어 자식 왼쪽으로
      kind = 'elbow'; d = 'M ' + r(x1) + ' ' + r(y1) + ' H ' + r(gx) + ' V ' + r(y2) + ' H ' + r(x2); cx = r(x2); cy = r(y2);
    }
    return { kind: kind, d: d, cx: cx, cy: cy, head: 'M ' + cx + ' ' + cy + ' L ' + (cx - 8) + ' ' + (cy - 4.5) + ' L ' + (cx - 8) + ' ' + (cy + 4.5) + ' Z' };
  }

  // 단계를 막대 아래 줄로 내릴지: 기간 1분기(3개월) 이하이거나,
  // 같은 줄에서 뒤따르는 막대가 "막대 끝 + 오른쪽 배지 표시 폭" 안에서 시작하면 true
  function isCompact(bars, idx) {
    var b = bars[idx];
    if (!b || b.kind !== 'task') return false;
    var mb = barMonths(b);
    if (mb.span <= 3) return true;
    var key = rowKeyOf(b, idx);
    var reach = mb.start + mb.span + 3 * Math.ceil(rightPhases(b).length * 0.7 + 0.5);
    return bars.some(function (o, j) {
      if (j === idx || rowKeyOf(o, j) !== key) return false;
      var mo = barMonths(o);
      return mo.start >= mb.start && mo.start < reach;
    });
  }

  // 월 인덱스(0 = 2025-01) -> 'YYYY-MM'
  function ymOf(i) { return (BASE_YEAR + Math.floor(i / 12)) + '-' + pad2((i % 12) + 1); }
  function lastDayOf(i) { return new Date(BASE_YEAR + Math.floor(i / 12), (i % 12) + 1, 0).getDate(); }

  // 툴팁용 일자: 계획일정(막대 시작일) / 완료일정(막대 종료일) / P1 기간 문자열
  function barDates(bar) {
    var mm = barMonths(bar);
    var s = mm.start - 1;
    var e = s + mm.span - 1;
    return {
      planStart: ymOf(s) + '-01',
      planEnd: ymOf(e) + '-' + pad2(lastDayOf(e)),
      periodLabel: ymOf(s) + ' ~ ' + ymOf(e),
      startYm: ymOf(s),
    };
  }

  // 오늘선 위치: 72컬럼 중 비율. 조회 기간 밖이면 null(숨김)
  function todayFraction(todayMonths, range) {
    var f = (todayMonths - range.off) / TOTAL_MONTHS;
    if (f < 0 || f > range.N / TOTAL_MONTHS) return null;
    return f;
  }

  // 분기/월 서브헤더 셀: 기간 안의 칸만 만든다(기간 밖은 빈 공간)
  function timeCells(scale, range) {
    var month = scale === 'month';
    var n = month ? range.N : range.N / 3;
    var cells = [];
    for (var i = 0; i < n; i++) {
      cells.push({
        label: month ? String((i % 12) + 1) : ((i % 4) + 1) + 'Q',
        yearEnd: month ? (i % 12 === 11) : (i % 4 === 3),
        quarterEnd: !month || i % 3 === 2,
      });
    }
    return cells;
  }

  var api = {
    BASE_YEAR: BASE_YEAR, MAX_YEAR: MAX_YEAR, TOTAL_MONTHS: TOTAL_MONTHS,
    normalizeRange: normalizeRange, barMonths: barMonths, placeInRange: placeInRange,
    assignRows: assignRows, phaseSeq: phaseSeq, donePhases: donePhases, pendingPhases: pendingPhases,
    isCompact: isCompact, barDates: barDates, todayFraction: todayFraction, timeCells: timeCells,
    isLate: isLate, currentPhase: currentPhase, leftPhases: leftPhases, rightPhases: rightPhases,
    phaseState: phaseState, taskBarColor: taskBarColor,
    isMappedLane: isMappedLane, isLinkedTask: isLinkedTask, passesPhaseFilter: passesPhaseFilter, hoverTasks: hoverTasks,
    parentNodes: parentNodes, linkPairs: linkPairs, linkPath: linkPath,
    normalizeQuery: normalizeQuery, matchesQuery: matchesQuery, isBarShown: isBarShown, isLaneShown: isLaneShown,
  };

  global.PNDES = global.PNDES || {};
  global.PNDES.rmLayout = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
