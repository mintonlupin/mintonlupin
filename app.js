/* 민턴루팡 운영 대시보드 — data.json 기반 렌더링 */
(function () {
  "use strict";

  var TASK_KEY = "ml.tasks.v1";
  var BOARD_KEY = "ml.board.v1";
  var TABS = [
    { id: "today", icon: "✅", label: "오늘의 업무" },
    { id: "status", icon: "📊", label: "채널 현황" },
    { id: "board", icon: "🗂️", label: "기획 보드" },
    { id: "trend", icon: "🏸", label: "트렌드·대회" }
  ];

  var DATA = null;

  /* ---------- utils ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtViews(v) {
    if (v == null) return "-";
    if (v >= 10000) return (Math.round(v / 1000) / 10).toFixed(1).replace(/\.0$/, "") + "만";
    if (v >= 1000) return (Math.round(v / 100) / 10).toFixed(1).replace(/\.0$/, "") + "천";
    return String(v);
  }
  function fmtNum(v) { return Number(v).toLocaleString("ko-KR"); }
  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function write(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* 저장 불가 시 무시 */ }
  }
  function uid() {
    return "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  function todayMidnight() {
    var d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }
  function parseDate(s) {
    var p = String(s || "").split("-");
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }

  /* ---------- state ---------- */
  var state = { tasks: [], board: [] };

  function initState() {
    var saved = read(TASK_KEY, null);
    if (saved && saved.length) {
      state.tasks = saved;
    } else {
      state.tasks = (DATA.opsTasks || []).map(function (t) {
        return { id: uid(), text: t.text, tag: t.tag || "", done: false };
      });
      write(TASK_KEY, state.tasks);
    }
    var savedBoard = read(BOARD_KEY, null);
    if (savedBoard && savedBoard.length) {
      state.board = savedBoard;
    } else {
      state.board = (DATA.boardSeeds || []).map(function (b) {
        return { id: uid(), category: b.category, type: b.type, hook: b.hook, memo: b.memo || "" };
      });
      write(BOARD_KEY, state.board);
    }
  }

  /* ---------- header ---------- */
  function renderHeader() {
    var c = DATA.channel;
    $("#updated").textContent = DATA.meta.updatedLabel;
    var pills = $("#topStats");
    pills.innerHTML =
      pill(fmtNum(c.subscribers), "구독자") +
      pill(fmtNum(c.videoCount), "영상") +
      pill(fmtViews(c.totalViews), "누적 조회") +
      '<div class="pill accent"><b>' + fmtNum(DATA.instagram.followers) + '</b><span>IG 팔로워</span></div>';
  }
  function pill(v, label) {
    return '<div class="pill"><b>' + esc(v) + '</b><span>' + esc(label) + '</span></div>';
  }

  /* ---------- tabs ---------- */
  function renderTabs() {
    var nav = $("#tabs");
    nav.innerHTML = "";
    TABS.forEach(function (t) {
      var b = el("button", "tab");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.dataset.tab = t.id;
      b.innerHTML = '<span class="ico" aria-hidden="true">' + t.icon + "</span>" + esc(t.label);
      b.addEventListener("click", function () { switchTab(t.id); });
      nav.appendChild(b);
    });
  }
  function switchTab(id) {
    if (!TABS.some(function (t) { return t.id === id; })) id = "today";
    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (b) {
      b.setAttribute("aria-selected", b.dataset.tab === id ? "true" : "false");
    });
    Array.prototype.forEach.call(document.querySelectorAll(".view"), function (v) {
      v.classList.toggle("active", v.id === "view-" + id);
    });
    if (location.hash.slice(1) !== id) history.replaceState(null, "", "#" + id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- view 1: today ---------- */
  function renderToday() {
    var v = $("#view-today");
    v.innerHTML = "";
    var head = el("div", "view-head");
    head.innerHTML =
      "<h2>오늘의 핵심 운영 업무 TOP 5</h2>" +
      "<p>촬영 · 컷편집 · 쇼츠/릴스 업로드 · 댓글 관리 중 급한 것부터. 체크와 추가 내용은 이 브라우저에 자동 저장됩니다.</p>";
    v.appendChild(head);

    var card = el("div", "card");
    var head2 = el("div", "card-head");
    head2.innerHTML =
      '<div><div class="card-title">지금 처리할 일</div>' +
      '<div class="card-sub">왼쪽 체크박스로 완료 처리 · 오른쪽 × 로 삭제</div></div>' +
      '<span class="badge" id="todayCount">0 / 5</span>';
    card.appendChild(head2);

    var pw = el("div", "progress-wrap");
    pw.innerHTML = '<div class="progress"><i id="todayBar"></i></div><div class="progress-label" id="todayPct">0%</div>';
    card.appendChild(pw);

    var ul = el("ul", "task-list");
    ul.id = "taskList";
    card.appendChild(ul);

    var add = el("div", "add-row");
    add.innerHTML =
      '<input type="text" id="taskInput" placeholder="할 일 직접 추가 (예: 12월 대회 촬영 장비 점검)" maxlength="120" aria-label="할 일 추가">' +
      '<button class="btn green" id="taskAdd" type="button">추가</button>';
    card.appendChild(add);
    v.appendChild(card);

    var hint = el("p", "hint");
    hint.textContent = "초기 5개 항목은 2026.11.29 기준 실제 채널 상황(6시간 전 업로드, 3주 전 EP1, 1.7만 쇼츠 성과, 12월 대회 접수 마감)에서 뽑았습니다.";
    v.appendChild(hint);

    drawTasks();
    $("#taskAdd").addEventListener("click", addTask);
    $("#taskInput").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); addTask(); }
    });
  }

  function drawTasks() {
    var ul = $("#taskList");
    if (!ul) return;
    ul.innerHTML = "";
    if (!state.tasks.length) {
      var li = el("li", "empty", "할 일이 없습니다. 아래에서 추가해 보세요.");
      ul.appendChild(li);
    }
    state.tasks.forEach(function (t) {
      var li = el("li", "task" + (t.done ? " done" : ""));
      var cb = el("input", "task-check");
      cb.type = "checkbox";
      cb.checked = !!t.done;
      cb.setAttribute("aria-label", t.text);
      cb.addEventListener("change", function () {
        t.done = cb.checked;
        write(TASK_KEY, state.tasks);
        li.classList.toggle("done", t.done);
        updateTaskProgress();
      });
      var body = el("div", "task-body");
      body.innerHTML = '<div class="task-text">' + esc(t.text) + "</div>" +
        (t.tag ? '<div class="task-meta"><span class="badge gray">' + esc(t.tag) + "</span></div>" : "");
      var del = el("button", "task-del", "×");
      del.type = "button";
      del.title = "삭제";
      del.setAttribute("aria-label", "삭제: " + t.text);
      del.addEventListener("click", function () {
        state.tasks = state.tasks.filter(function (x) { return x.id !== t.id; });
        write(TASK_KEY, state.tasks);
        drawTasks();
      });
      li.appendChild(cb);
      li.appendChild(body);
      li.appendChild(del);
      ul.appendChild(li);
    });
    updateTaskProgress();
  }

  function updateTaskProgress() {
    var total = state.tasks.length;
    var done = state.tasks.filter(function (t) { return t.done; }).length;
    var pct = total ? Math.round((done / total) * 100) : 0;
    var bar = $("#todayBar"), label = $("#todayPct"), count = $("#todayCount");
    if (bar) bar.style.width = pct + "%";
    if (label) label.textContent = pct + "%";
    if (count) count.textContent = done + " / " + total;
  }

  function addTask() {
    var input = $("#taskInput");
    var text = (input.value || "").trim();
    if (!text) { input.focus(); return; }
    state.tasks.push({ id: uid(), text: text, tag: "직접 추가", done: false });
    write(TASK_KEY, state.tasks);
    input.value = "";
    drawTasks();
    input.focus();
  }

  /* ---------- view 2: status ---------- */
  function renderStatus() {
    var v = $("#view-status");
    v.innerHTML = "";
    var head = el("div", "view-head");
    head.innerHTML =
      "<h2>유튜브 · 인스타 통합 현황</h2>" +
      "<p>공개 채널에서 직접 확인한 수치입니다. 인스타 게시물별 조회수는 로그인 없이 볼 수 없어 표시하지 않았습니다.</p>";
    v.appendChild(head);

    /* 채널 카드 */
    var c = DATA.channel;
    var ch = el("div", "card");
    ch.innerHTML =
      '<div class="card-head"><div><div class="card-title">유튜브 ' + esc(c.name) + " " + esc(c.handle) + "</div>" +
      '<div class="card-sub">' + esc(c.description) + "</div></div>" +
      '<a class="badge lime" href="' + c.url + '" target="_blank" rel="noopener">채널 열기 ↗</a></div>' +
      '<div class="stat-row">' +
      stat("구독자", fmtNum(c.subscribers), "명") +
      stat("동영상", fmtNum(c.videoCount), "개") +
      stat("누적 조회", fmtViews(c.totalViews), "회") +
      stat("개설", "2013.02.10", "") +
      "</div>";
    v.appendChild(ch);

    /* 최근 롱폼 + 상위 롱폼 */
    var two = el("div", "grid two wide-left");
    two.appendChild(cardLatest());
    two.appendChild(cardTop());
    v.appendChild(two);

    /* 쇼츠 */
    var two2 = el("div", "grid two");
    two2.appendChild(cardShorts("최근 쇼츠 반응", DATA.shortsLatest, "최신순 상단 8편"));
    two2.appendChild(cardShorts("조회수 상위 쇼츠", DATA.shortsTop, "채널 인기순 기준"));
    v.appendChild(two2);

    /* 인스타 */
    v.appendChild(cardInstagram());

    /* 패턴 */
    var pat = el("div", "card");
    pat.innerHTML = '<div class="card-head"><div><div class="card-title">조회수가 잘 나온 패턴</div>' +
      '<div class="card-sub">위 실제 수치에서 읽은 것 — 다음 기획에 그대로 적용</div></div></div>' +
      '<div id="patternList" style="display:grid;gap:14px"></div>';
    v.appendChild(pat);
    var pl = $("#patternList");
    DATA.patterns.forEach(function (p) {
      var item = el("div", "pattern " + (p.tone || ""));
      item.innerHTML = '<h4>' + esc(p.title) + "</h4><p>" + esc(p.body) + '</p><div class="ev">근거: ' + esc(p.evidence) + "</div>";
      pl.appendChild(item);
    });
  }

  function stat(k, v, unit) {
    return '<div class="stat"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) +
      (unit ? "<small>" + esc(unit) + "</small>" : "") + "</div></div>";
  }

  function cardLatest() {
    var card = el("div", "card");
    card.innerHTML = '<div class="card-head"><div><div class="card-title">최근 롱폼</div>' +
      '<div class="card-sub">최신순 10편 · 조회수는 확인 시점 기준</div></div><span class="badge">롱폼</span></div>' +
      '<div id="lfList"></div>';
    var box = card.querySelector("#lfList");
    var max = Math.max.apply(null, DATA.longformLatest.map(function (x) { return x.views; }));
    DATA.longformLatest.forEach(function (x, i) {
      box.appendChild(row(i + 1, x.title, x.duration + " · " + x.published + " · " + x.category, fmtViews(x.views), x.views / max));
    });
    return card;
  }

  function cardTop() {
    var card = el("div", "card");
    card.innerHTML = '<div class="card-head"><div><div class="card-title">롱폼 조회수 상위</div>' +
      '<div class="card-sub">채널 인기순 정렬 상단 8편</div></div><span class="badge amber">TOP</span></div>' +
      '<div id="topList"></div>';
    var box = card.querySelector("#topList");
    var max = Math.max.apply(null, DATA.longformTop.map(function (x) { return x.views; }));
    DATA.longformTop.forEach(function (x, i) {
      box.appendChild(row(i + 1, x.title, x.duration, fmtViews(x.views), x.views / max));
    });
    return card;
  }

  function row(rank, title, meta, views, ratio) {
    var d = el("div", "vrow");
    d.innerHTML =
      '<div class="rank' + (rank <= 3 ? " top" : "") + '">' + rank + "</div>" +
      '<div class="vrow-main"><div class="vrow-title">' + esc(title) + "</div>" +
      '<div class="vrow-meta">' + esc(meta) + "</div>" +
      '<div class="bar"><i style="width:' + Math.max(3, Math.round((ratio || 0) * 100)) + '%"></i></div></div>' +
      '<div class="vrow-views">' + esc(views) + "<small>조회</small></div>";
    return d;
  }

  function cardShorts(title, list, sub) {
    var card = el("div", "card");
    card.innerHTML = '<div class="card-head"><div><div class="card-title">' + esc(title) + "</div>" +
      '<div class="card-sub">' + esc(sub) + "</div></div><span class="badge blue">Shorts</span></div><div></div>';
    var box = card.lastElementChild;
    var max = Math.max.apply(null, list.map(function (x) { return x.views; }));
    list.forEach(function (x, i) {
      box.appendChild(row(i + 1, x.title, "Shorts", fmtViews(x.views), x.views / max));
    });
    return card;
  }

  function cardInstagram() {
    var ig = DATA.instagram;
    var card = el("div", "card");
    var dates = ig.recentPosts.map(function (p) {
      return '<span class="chip">' + esc(p.date.slice(5).replace("-", ".")) + " " + esc(p.type) + "</span>";
    }).join("");
    card.innerHTML =
      '<div class="card-head"><div><div class="card-title">인스타그램 ' + esc(ig.handle) + "</div>" +
      '<div class="card-sub">' + esc(ig.displayName) + " · " + esc(ig.bio) + "</div></div>" +
      '<a class="badge" href="' + ig.url + '" target="_blank" rel="noopener">프로필 열기 ↗</a></div>' +
      '<div class="stat-row">' +
      stat("팔로워", fmtNum(ig.followers), "명") +
      stat("팔로잉", fmtNum(ig.following), "명") +
      stat("게시물", fmtNum(ig.posts), "개") +
      stat("최근 업로드", ig.recentPosts[0].date.slice(5).replace("-", "."), "") +
      "</div>" +
      '<div class="card-sub" style="margin:14px 0 6px">최근 게시물 (최신순)</div>' +
      '<div class="chips">' + dates + "</div>" +
      '<p class="hint">' + esc(ig.note) + "</p>" +
      '<p class="hint">프로필 링크: ' + esc(ig.profileLink) + " · 하이라이트: " + esc(ig.highlights.join(", ")) + "</p>";
    return card;
  }

  /* ---------- view 3: board ---------- */
  var CATEGORIES = [
    { id: "레슨", hint: "레슨 · 교정 · 기술" },
    { id: "A vs B 연습경기", hint: "연습경기 · 대결" },
    { id: "대회·모임 스케치", hint: "대회 · 모임 · 현장" }
  ];
  var TYPES = ["롱폼", "쇼츠", "릴스"];

  function renderBoard() {
    var v = $("#view-board");
    v.innerHTML = "";
    var head = el("div", "view-head");
    head.innerHTML =
      "<h2>콘텐츠 · 업로드 기획 보드</h2>" +
      "<p>카테고리별로 다음 롱폼·쇼츠·릴스 제목 훅 후보와 촬영 메모를 관리합니다. 추가·삭제 내용은 이 브라우저에 자동 저장됩니다.</p>";
    v.appendChild(head);

    var wrap = el("div", "board");
    CATEGORIES.forEach(function (cat) { wrap.appendChild(boardColumn(cat)); });
    v.appendChild(wrap);

    var foot = el("p", "hint");
    foot.textContent = "기본 후보는 실제 조회수 상위 영상(황지만 시범경기 7.3천, 준자강 연습경기 8.1천, '역동작' 쇼츠 5만)과 2026년 레슨 콘텐츠 트렌드에서 뽑았습니다.";
    v.appendChild(foot);
  }

  function boardColumn(cat) {
    var col = el("div", "col");
    var head = el("div", "col-head");
    head.innerHTML = "<h3>" + esc(cat.id) + '</h3><span class="count" data-count="' + esc(cat.id) + '"></span>';
    col.appendChild(head);

    var list = el("div");
    list.dataset.list = cat.id;
    col.appendChild(list);

    var form = el("form", "board-form");
    form.innerHTML =
      '<input type="text" name="hook" placeholder="제목 훅 후보" maxlength="160" aria-label="' + esc(cat.id) + ' 제목 훅">' +
      '<textarea name="memo" rows="2" placeholder="촬영 메모 (장소·인원·컷)" maxlength="300" aria-label="' + esc(cat.id) + ' 촬영 메모"></textarea>' +
      '<div class="row2">' +
      '<select name="type" aria-label="형식">' + TYPES.map(function (t) { return "<option>" + t + "</option>"; }).join("") + "</select>" +
      '<button class="btn green sm" type="submit">추가</button>' +
      "</div>";
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var hook = form.elements.hook.value.trim();
      if (!hook) { form.elements.hook.focus(); return; }
      state.board.push({
        id: uid(),
        category: cat.id,
        type: form.elements.type.value,
        hook: hook,
        memo: form.elements.memo.value.trim()
      });
      write(BOARD_KEY, state.board);
      form.reset();
      drawBoard();
    });
    col.appendChild(form);
    return col;
  }

  function drawBoard() {
    CATEGORIES.forEach(function (cat) {
      var list = document.querySelector('[data-list="' + cat.id + '"]');
      if (!list) return;
      list.innerHTML = "";
      var items = state.board.filter(function (b) { return b.category === cat.id; });
      var count = document.querySelector('[data-count="' + cat.id + '"]');
      if (count) count.textContent = items.length + "개";
      if (!items.length) {
        list.appendChild(el("p", "empty", "아직 후보가 없습니다."));
      }
      items.forEach(function (b) {
        var d = el("div", "plan");
        d.innerHTML =
          '<div class="plan-top"><span class="badge ' + typeClass(b.type) + '">' + esc(b.type) + "</span>" +
          '<button class="plan-del" type="button" title="삭제" aria-label="삭제">×</button></div>' +
          '<div class="plan-hook">' + esc(b.hook) + "</div>" +
          (b.memo ? '<div class="plan-memo">' + esc(b.memo) + "</div>" : "");
        d.querySelector(".plan-del").addEventListener("click", function () {
          state.board = state.board.filter(function (x) { return x.id !== b.id; });
          write(BOARD_KEY, state.board);
          drawBoard();
        });
        list.appendChild(d);
      });
    });
  }

  function typeClass(t) {
    if (t === "쇼츠") return "blue";
    if (t === "릴스") return "amber";
    return "";
  }

  /* ---------- view 4: trends ---------- */
  function renderTrend() {
    var v = $("#view-trend");
    v.innerHTML = "";
    var head = el("div", "view-head");
    head.innerHTML =
      "<h2>배드민턴 트렌드 · 대회 소식</h2>" +
      "<p>동호인 콘텐츠 흐름과 장비 이슈, 그리고 부산·경남 중심 12월 생활체육 대회 일정입니다.</p>";
    v.appendChild(head);

    var card = el("div", "card");
    card.innerHTML = '<div class="card-head"><div><div class="card-title">트렌드 · 레퍼런스</div>' +
      '<div class="card-sub">출처와 날짜를 함께 확인하세요</div></div><span class="badge">6건</span></div><div id="trendList"></div>';
    v.appendChild(card);
    var tl = card.querySelector("#trendList");
    DATA.trends.forEach(function (t) {
      var d = el("div", "trend");
      d.innerHTML =
        '<span class="badge ' + (t.tag === "대회" ? "amber" : t.tag === "장비" ? "blue" : "") + '">' + esc(t.tag) + "</span>" +
        "<h4>" + esc(t.title) + "</h4><p>" + esc(t.body) + "</p>" +
        '<div class="action"><b>민턴루팡 적용:</b> ' + esc(t.action) + "</div>" +
        '<div class="src">출처: <a href="' + t.url + '" target="_blank" rel="noopener">' + esc(t.source) + "</a></div>";
      tl.appendChild(d);
    });

    var tc = el("div", "card");
    tc.innerHTML = '<div class="card-head"><div><div class="card-title">12월 생활체육 대회 일정</div>' +
      '<div class="card-sub">부산·경남 우선, 전국 주요 대회 포함 · 접수 마감은 주최 공고 확인</div></div><span class="badge amber">일정</span></div><div id="tourList"></div>';
    v.appendChild(tc);
    var box = tc.querySelector("#tourList");
    var items = DATA.tournaments.slice().sort(function (a, b) { return a.start < b.start ? -1 : 1; });
    var today = todayMidnight();
    items.forEach(function (t) {
      var start = parseDate(t.start), end = parseDate(t.end);
      var diff = Math.round((start - today) / 86400000);
      var dday, cls = "";
      if (diff > 0) dday = "D-" + diff;
      else if (diff === 0) dday = "오늘";
      else if (end >= today) dday = "진행";
      else { dday = "종료"; cls = " past"; }
      var d = el("div", "tour");
      var deadline = t.deadline ? "접수 ~" + t.deadline.slice(5).replace("-", ".") : "접수 마감 확인 필요";
      d.innerHTML =
        '<div class="tour-dday' + cls + '">' + dday + "<small>" + t.start.slice(5).replace("-", ".") + "</small></div>" +
        '<div class="tour-main"><div class="tour-name">' + esc(t.name) + "</div>" +
        '<div class="tour-meta">' + esc(t.region) + " · " + esc(t.place) + " · " + esc(t.fee) + " · " + esc(deadline) + "</div>" +
        '<div class="tour-tags"><span class="chip">' + esc(t.type) + '</span><a class="chip" href="' + t.source + '" target="_blank" rel="noopener">요강/출처 ↗</a></div></div>';
      box.appendChild(d);
    });
    var note = el("p", "hint");
    note.textContent = "일정·장소는 주최 측 사정으로 바뀔 수 있습니다. 참가 전 대회 요강과 접수 마감을 다시 확인하세요. (배드민톡 2026-11-28 갱신 / BKPLAY / 콕뭉치 / 대전시협회 기준)";
    v.appendChild(note);
  }

  /* ---------- boot ---------- */
  function boot(data) {
    DATA = data;
    renderHeader();
    renderTabs();
    renderToday();
    renderStatus();
    renderBoard();
    renderTrend();
    drawBoard();
    switchTab((location.hash || "#today").slice(1));
  }

  fetch("data.json", { cache: "no-store" })
    .then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then(boot)
    .catch(function (err) {
      var v = $("#view-today");
      v.classList.add("active");
      v.innerHTML = '<div class="card"><div class="card-title">데이터를 불러오지 못했습니다</div>' +
        '<p class="card-sub">data.json 을 읽지 못했습니다 (' + esc(err.message) + "). 같은 폴더에 data.json 이 있는지 확인해 주세요.</p></div>";
      $("#updated").textContent = "데이터 로드 실패";
    });
})();
