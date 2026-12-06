/* 민턴루팡 운영 대시보드 — data.json 기반 렌더링 */
(function () {
  "use strict";

  var TASK_KEY = "ml.tasks.v1";
  var TASK_DAY_KEY = "ml.tasks.day.v1";
  var BOARD_KEY = "ml.board.v2";
  var TABS = [
    { id: "today", icon: "✅", label: "오늘의 업무" },
    { id: "status", icon: "📊", label: "채널·경쟁사" },
    { id: "tracking", icon: "📈", label: "영상 트래킹" },
    { id: "shop", icon: "🛒", label: "쇼핑·수익" },
    { id: "board", icon: "🗂️", label: "기획 보드" },
    { id: "trend", icon: "🔥", label: "트렌드·이슈" }
  ];
  var CATEGORIES = [
    { id: "레슨", hint: "레슨 · 교정 · 기술" },
    { id: "A vs B 연습경기", hint: "연습경기 · 대결" },
    { id: "대회·모임 스케치", hint: "대회 · 모임 · 현장" }
  ];
  var TYPES = ["롱폼", "쇼츠", "릴스"];

  var DATA = null;
  var METRICS = null;
  var state = { tasks: [], board: [] };
  var trackFilter = "all";

  /* ---------- 기본 유틸 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      if (c === "&") return "&amp;";
      if (c === "<") return "&lt;";
      if (c === ">") return "&gt;";
      if (c === "\"") return "&quot;";
      return "&#39;";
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

  /* ---------- 알림 / 복사 ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = $("#toast");
    if (!t) {
      t = el("div", "toast");
      t.id = "toast";
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 1800);
  }

  function copyText(text, btn, okMsg) {
    var done = function (ok) {
      if (btn) {
        var label = btn.getAttribute("data-label") || btn.textContent;
        btn.setAttribute("data-label", label);
        btn.textContent = ok ? "복사됨 ✓" : "복사 실패";
        btn.classList.toggle("copied", ok);
        setTimeout(function () {
          btn.textContent = label;
          btn.classList.remove("copied");
        }, 1600);
      }
      toast(ok ? (okMsg || "클로드 코드에 붙여넣을 프롬프트를 복사했습니다.") : "복사에 실패했습니다. 미리보기를 펼쳐 직접 선택해 주세요.");
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(legacyCopy(text)); });
    } else {
      done(legacyCopy(text));
    }
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  /* ---------- 프롬프트 ---------- */
  function promptBlock(text, title) {
    if (!text) return el("div");
    var box = el("details", "prompt-wrap");
    box.innerHTML = "<summary>" + esc(title || "클로드 코드 편집 프롬프트 미리보기") + "</summary>" +
      '<pre class="prompt-pre">' + esc(text) + "</pre>";
    return box;
  }

  function defaultPrompt(hook, type, category) {
    var kind = type === "롱폼" ? "롱폼(12분, 1920x1080)" : "세로 " + type + "(22~28초, 1080x1920)";
    return "[역할] 너는 배드민턴 채널 '민턴루팡'의 편집자다. 원본은 ./input 의 촬영본(mp4)이다.\n" +
      "[목표] \"" + hook + "\" — " + kind + " 1편을 ffmpeg로 만들어라. (카테고리: " + category + ")\n" +
      "1) 무음·대기 구간 자동 컷: ffmpeg -i input.mp4 -af silencedetect=noise=-32dB:d=0.7 -f null - 로 구간을 확인하고 0.2초 여유만 남겨 이어 붙여라.\n" +
      "2) 0~1.2초 훅 자막: 제목 문장 그대로, 흰 글씨 + 검정 외곽선 6px.\n" +
      "3) 롱폼이면 하단 자막(y=0.82h, 2줄 이내), 세로면 상단 훅 + 하단 y=0.70h 자막.\n" +
      "4) 세로는 -vf \"crop=ih*9/16:ih,scale=1080:1920\" 로 크롭하고 얼굴이 잘리면 x 좌표를 조정해라.\n" +
      "5) 오디오 loudnorm I=-16 LUFS, H.264 CRF 20, 30fps.\n" +
      "6) 마지막에 결과 파일 경로·길이·용량과 사용한 컷 타임코드 목록을 보고해라.\n" +
      "[규칙] 원본 파일 수정·삭제 금지. 불확실한 스코어·이름은 자막에 넣지 말고 목록으로 보고.";
  }

  /* ---------- 초기 상태 ---------- */
  function dataDay() {
    return String((DATA && DATA.meta && DATA.meta.updatedAt) || "").slice(0, 10);
  }
  function initState() {
    var saved = read(TASK_KEY, null);
    var savedDay = read(TASK_DAY_KEY, "");
    var day = dataDay();
    if (saved && saved.length && savedDay && savedDay === day) {
      state.tasks = saved;
    } else {
      /* 날짜가 바뀌면 data.json 의 새 할 일 목록으로 교체. 사용자가 직접 추가한 항목은 유지 */
      var manual = (saved && savedDay) ? saved.filter(function (t) { return t.tag === "직접 추가"; }) : [];
      state.tasks = (DATA.opsTasks || []).map(function (t) {
        return { id: uid(), text: t.text, tag: t.tag || "", done: false };
      }).concat(manual);
      write(TASK_KEY, state.tasks);
      write(TASK_DAY_KEY, day);
    }
    var savedBoard = read(BOARD_KEY, null);
    if (savedBoard && savedBoard.length) {
      state.board = savedBoard;
    } else {
      state.board = (DATA.boardSeeds || []).map(function (b) {
        return {
          id: uid(), category: b.category, type: b.type, hook: b.hook,
          memo: b.memo || "", prompt: b.prompt || defaultPrompt(b.hook, b.type, b.category), source: ""
        };
      });
      write(BOARD_KEY, state.board);
    }
  }

  function addToBoard(item) {
    state.board.push({
      id: uid(),
      category: item.category,
      type: item.type,
      hook: item.hook,
      memo: item.memo || "",
      prompt: item.prompt || defaultPrompt(item.hook, item.type, item.category),
      source: item.source || ""
    });
    write(BOARD_KEY, state.board);
    drawBoard();
  }

  /* ---------- 헤더 ---------- */
  function pill(v, label, extra) {
    return '<div class="pill' + (extra || "") + '"><b>' + esc(v) + "</b><span>" + esc(label) + "</span></div>";
  }
  function renderHeader() {
    var c = DATA.channel;
    $("#updated").textContent = DATA.meta.updatedLabel;
    $("#topStats").innerHTML =
      pill(fmtNum(c.subscribers), "구독자") +
      pill(fmtNum(c.videoCount), "영상") +
      pill(fmtViews(c.totalViews), "누적 조회") +
      '<div class="pill accent"><b>' + fmtNum(DATA.instagram.followers) + "</b><span>IG 팔로워</span></div>";
  }

  /* ---------- 탭 ---------- */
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
    $all(".tab").forEach(function (b) {
      b.setAttribute("aria-selected", b.dataset.tab === id ? "true" : "false");
    });
    $all(".view").forEach(function (v) {
      v.classList.toggle("active", v.id === "view-" + id);
    });
    if (location.hash.slice(1) !== id) history.replaceState(null, "", "#" + id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- 1. 오늘의 업무 ---------- */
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
    hint.textContent = "초기 5개 항목은 2026.11.29 기준 실제 채널 상황(6시간 전 업로드, 3주 전 EP1, 1.7만 쇼츠 성과, 12월 대회 접수 마감, 경쟁사 제작 방식)에서 뽑았습니다.";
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
      ul.appendChild(el("li", "empty", "할 일이 없습니다. 아래에서 추가해 보세요."));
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

  /* ---------- 2. 채널 · 경쟁사 ---------- */
  function stat(k, v, unit) {
    return '<div class="stat"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) +
      (unit ? "<small>" + esc(unit) + "</small>" : "") + "</div></div>";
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

  function renderStatus() {
    var v = $("#view-status");
    v.innerHTML = "";
    var head = el("div", "view-head");
    head.innerHTML =
      "<h2>유튜브 · 인스타 통합 현황</h2>" +
      "<p>공개 채널에서 직접 확인한 수치입니다. 인스타 게시물별 조회수는 로그인 없이 볼 수 없어 표시하지 않았습니다.</p>";
    v.appendChild(head);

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

    var two = el("div", "grid two wide-left");
    two.appendChild(cardLatest());
    two.appendChild(cardTop());
    v.appendChild(two);

    var two2 = el("div", "grid two");
    two2.appendChild(cardShorts("최근 쇼츠 반응", DATA.shortsLatest, "최신순 상단 8편"));
    two2.appendChild(cardShorts("조회수 상위 쇼츠", DATA.shortsTop, "채널 인기순 기준"));
    v.appendChild(two2);

    v.appendChild(cardInstagram());

    var pat = el("div", "card");
    pat.innerHTML = '<div class="card-head"><div><div class="card-title">조회수가 잘 나온 패턴</div>' +
      '<div class="card-sub">위 실제 수치에서 읽은 것 — 다음 기획에 그대로 적용</div></div></div>' +
      '<div id="patternList" style="display:grid;gap:14px"></div>';
    v.appendChild(pat);
    var pl = pat.querySelector("#patternList");
    DATA.patterns.forEach(function (p) {
      var item = el("div", "pattern " + (p.tone || ""));
      item.innerHTML = "<h4>" + esc(p.title) + "</h4><p>" + esc(p.body) +
        '</p><div class="ev">근거: ' + esc(p.evidence) + "</div>";
      pl.appendChild(item);
    });

    v.appendChild(cardCompetitors());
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

  function cardShorts(title, list, sub) {
    var card = el("div", "card");
    var headHtml = '<div class="card-head"><div><div class="card-title">' + esc(title) + "</div>" +
      '<div class="card-sub">' + esc(sub) + '</div></div><span class="badge blue">Shorts</span></div>';
    card.innerHTML = headHtml + "<div></div>";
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

  function cardCompetitors() {
    var card = el("div", "card");
    card.innerHTML =
      '<div class="card-head"><div><div class="card-title">경쟁 채널 비교</div>' +
      '<div class="card-sub">' + esc(DATA.comparison.headline) + " · 구독자는 채널 페이지 공개값(2026-11-29)</div></div>" +
      '<span class="badge red">BENCH</span></div><div id="compList"></div>';
    var list = card.querySelector("#compList");

    DATA.comparison.insights.forEach(function (ins) {
      var d = el("div", "insight");
      d.innerHTML = "<h4>" + esc(ins.title) + "</h4><p>" + esc(ins.body) + "</p>";
      list.appendChild(d);
    });

    DATA.competitors.forEach(function (cp) {
      var box = el("div", "comp");
      var top = cp.topTitles.map(function (t) {
        return '<div class="vrow sm"><div class="vrow-main"><div class="vrow-title">' + esc(t.title) +
          '</div><div class="vrow-meta">' + esc(t.note || "") + "</div></div>" +
          '<div class="vrow-views">' + fmtViews(t.views) + "</div></div>";
      }).join("");
      box.innerHTML =
        '<div class="comp-head"><div><div class="comp-name">' + esc(cp.name) + "</div>" +
        '<div class="comp-handle">' + esc(cp.handle) + " · 구독자 " + esc(cp.subsLabel) + " · 영상 " + fmtNum(cp.videos) + "</div></div>" +
        '<a class="badge gray" href="' + cp.url + '" target="_blank" rel="noopener">채널 ↗</a></div>' +
        '<div class="chips">' + cp.formats.map(function (f) { return '<span class="chip">' + esc(f) + "</span>"; }).join("") + "</div>" +
        '<div class="comp-block"><b>잘 나간 포맷</b><p>' + esc(cp.says) + "</p></div>" +
        '<div class="comp-block"><b>민턴루팡과의 차이</b><p>' + esc(cp.difference) + "</p></div>" +
        '<div class="comp-block take"><b>가져올 것</b><p>' + esc(cp.takeaway) + "</p></div>" +
        '<div class="comp-top">' + top + "</div>" +
        '<div class="comp-meta">' + esc(cp.cadence) + " · 누적 조회 " + esc(cp.totalViewsLabel) + "</div>" +
        '<div class="btn-row"></div>';
      var btnRow = box.querySelector(".btn-row");
      var copyBtn = el("button", "btn green sm", "클로드 코드 편집 프롬프트 복사");
      copyBtn.type = "button";
      copyBtn.addEventListener("click", function () { copyText(cp.prompt, copyBtn); });
      var addBtn = el("button", "btn ghost sm", "기획 보드에 추가");
      addBtn.type = "button";
      addBtn.addEventListener("click", function () {
        addToBoard({
          category: cp.category || "레슨",
          type: cp.benchType || "롱폼",
          hook: cp.benchHook || (cp.name + " 포맷 벤치마킹"),
          memo: cp.takeaway,
          prompt: cp.prompt,
          source: cp.name
        });
        toast("기획 보드에 추가했습니다.");
      });
      btnRow.appendChild(copyBtn);
      btnRow.appendChild(addBtn);
      box.appendChild(promptBlock(cp.prompt, "편집 프롬프트 미리보기 (ffmpeg 기준)"));
      list.appendChild(box);
    });

    var note = el("p", "hint");
    note.textContent = "경쟁 채널 수치는 유튜브 공개 페이지에서 확인했고, 유니콕 누적 조회·주간 평균은 공개 통계 페이지(dhesy, 2026-11-29) 값을 표기했습니다. UNITON(@uniton_yoon)은 윤이콕의 영문 채널로 구독자 2.21만·영상 208·조회 370만(channeldb, 2026-11-21 갱신)입니다.";
    card.appendChild(note);
    return card;
  }

  /* ---------- 3. 기획 보드 ---------- */
  function renderBoard() {
    var v = $("#view-board");
    v.innerHTML = "";
    var head = el("div", "view-head");
    head.innerHTML =
      "<h2>콘텐츠 · 업로드 기획 보드</h2>" +
      "<p>카테고리별로 다음 롱폼·쇼츠·릴스 제목 훅과 촬영 메모를 관리합니다. 각 후보의 '프롬프트 복사'를 누르면 클로드 코드에 그대로 붙여넣을 편집 지시가 복사됩니다.</p>";
    v.appendChild(head);

    var wrap = el("div", "board");
    CATEGORIES.forEach(function (cat) { wrap.appendChild(boardColumn(cat)); });
    v.appendChild(wrap);

    var foot = el("p", "hint");
    foot.textContent = "기본 후보는 실제 조회수 상위 영상(황지만 시범경기 7.3천, 준자강 연습경기 8.1천, '역동작' 쇼츠 5만)과 경쟁 채널 상위 포맷(유니콕 시즌 서사 · 풀스윙 금기형 훅 · 콕콕 실명 코치)에서 뽑았습니다.";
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
      var type = form.elements.type.value;
      addToBoard({
        category: cat.id,
        type: type,
        hook: hook,
        memo: form.elements.memo.value.trim(),
        prompt: defaultPrompt(hook, type, cat.id)
      });
      form.reset();
      toast("후보를 추가했습니다. 프롬프트가 함께 생성됐습니다.");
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
      if (!items.length) list.appendChild(el("p", "empty", "아직 후보가 없습니다."));
      items.forEach(function (b) {
        var d = el("div", "plan");
        d.innerHTML =
          '<div class="plan-top"><span class="badge ' + typeClass(b.type) + '">' + esc(b.type) + "</span>" +
          (b.source ? '<span class="chip sm">' + esc(b.source) + "</span>" : "") +
          '<button class="plan-del" type="button" title="삭제" aria-label="삭제">×</button></div>' +
          '<div class="plan-hook">' + esc(b.hook) + "</div>" +
          (b.memo ? '<div class="plan-memo">' + esc(b.memo) + "</div>" : "") +
          '<div class="btn-row"></div>';
        var btnRow = d.querySelector(".btn-row");
        var copyBtn = el("button", "btn ghost sm", "프롬프트 복사");
        copyBtn.type = "button";
        copyBtn.addEventListener("click", function () {
          copyText(b.prompt || defaultPrompt(b.hook, b.type, b.category), copyBtn);
        });
        btnRow.appendChild(copyBtn);
        d.appendChild(promptBlock(b.prompt || defaultPrompt(b.hook, b.type, b.category)));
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

  /* ---------- 4. 트렌드 · 이슈 ---------- */
  function renderTrend() {
    var v = $("#view-trend");
    v.innerHTML = "";
    var head = el("div", "view-head");
    head.innerHTML =
      "<h2>트렌드 · 이슈 · 대회</h2>" +
      "<p>동호인 이슈에서 뽑은 후킹 제목과 편집 프롬프트, 장비·콘텐츠 트렌드, 부산·경남 중심 12월 대회 일정입니다.</p>";
    v.appendChild(head);

    var ic = el("div", "card");
    ic.innerHTML =
      '<div class="card-head"><div><div class="card-title">이슈 → 후킹 제목 자동 추출</div>' +
      '<div class="card-sub">각 이슈마다 롱폼용·쇼츠/릴스용 제목과 클로드 코드 편집 프롬프트가 함께 생성되어 있습니다.</div></div>' +
      '<span class="badge lime">' + DATA.issues.length + "건</span></div><div id='issueList'></div>";
    v.appendChild(ic);
    var il = ic.querySelector("#issueList");
    DATA.issues.forEach(function (iss) { il.appendChild(issueCard(iss)); });

    var card = el("div", "card");
    card.innerHTML = '<div class="card-head"><div><div class="card-title">트렌드 · 레퍼런스</div>' +
      '<div class="card-sub">출처와 날짜를 함께 확인하세요</div></div><span class="badge">' + DATA.trends.length + "건</span></div>" +
      '<div id="trendList"></div>';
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

  function issueCard(iss) {
    var d = el("div", "issue");
    d.innerHTML =
      '<div class="issue-top"><span class="badge">' + esc(iss.tag) + "</span>" +
      '<span class="chip sm">' + esc(iss.category) + "</span></div>" +
      '<p class="issue-body">' + esc(iss.issue) + "</p>" +
      '<div class="hook-row"><span class="hook-label">롱폼</span><div class="hook-text">' + esc(iss.longformHook) + "</div></div>" +
      '<div class="hook-row"><span class="hook-label">쇼츠·릴스</span><div class="hook-text">' + esc(iss.shortsHook) + "</div></div>" +
      '<div class="btn-row"></div>' +
      '<div class="src">출처: <a href="' + iss.url + '" target="_blank" rel="noopener">' + esc(iss.source) + "</a></div>";
    var btnRow = d.querySelector(".btn-row");

    var addBtn = el("button", "btn green sm", "기획 보드에 추가");
    addBtn.type = "button";
    addBtn.addEventListener("click", function () {
      addToBoard({
        category: iss.category, type: "롱폼", hook: iss.longformHook,
        memo: iss.issue, prompt: iss.prompt, source: iss.tag
      });
      addToBoard({
        category: iss.category, type: "쇼츠", hook: iss.shortsHook,
        memo: "쇼츠·릴스용 후킹 제목 (같은 소재, 22~28초)", prompt: iss.prompt, source: iss.tag
      });
      toast("롱폼·쇼츠 2개를 기획 보드에 추가했습니다.");
    });

    var copyBtn = el("button", "btn ghost sm", "프롬프트 복사");
    copyBtn.type = "button";
    copyBtn.addEventListener("click", function () { copyText(iss.prompt, copyBtn); });

    btnRow.appendChild(addBtn);
    btnRow.appendChild(copyBtn);
    d.appendChild(promptBlock(iss.prompt, "클로드 코드 편집 프롬프트 미리보기"));
    return d;
  }

  /* ---------- 5. 영상 트래킹 ---------- */
  function toNum(v) { return v == null || isNaN(Number(v)) ? 0 : Number(v); }
  function meanOf(arr) { return arr.length ? arr.reduce(function (s, x) { return s + x; }, 0) / arr.length : 0; }
  function snapshotsSorted() {
    var list = (METRICS && METRICS.snapshots) ? METRICS.snapshots.slice() : [];
    return list.sort(function (a, b) { return String(a.date) < String(b.date) ? -1 : 1; });
  }
  function latestSnapshot() { var s = snapshotsSorted(); return s.length ? s[s.length - 1] : null; }
  function previousSnapshot() { var s = snapshotsSorted(); return s.length > 1 ? s[s.length - 2] : null; }
  function typeBadge(t) { return '<span class="badge ' + (t === "쇼츠" ? "blue" : "") + '">' + esc(t) + "</span>"; }
  function fmtWon(v) { return fmtNum(Math.round(v)) + "원"; }
  function fmtUsd(v) {
    return "$" + Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  /* S = 같은 포맷 최고의 70% 이상 · A = 포맷 평균 이상 · B = 평균 미만 */
  function gradeOf(views, list) {
    var nums = list.map(function (x) { return toNum(x.views); });
    var max = Math.max.apply(null, nums) || 1;
    var avg = meanOf(nums);
    if (views >= max * 0.7) return { g: "S", cls: "s" };
    if (views >= avg) return { g: "A", cls: "a" };
    return { g: "B", cls: "b" };
  }
  function deltaChip(cur, prevViews) {
    if (prevViews == null) {
      return '<span class="delta first" title="첫 스냅샷이라 비교 기준이 없습니다. 다음 갱신부터 전일 대비가 표시됩니다.">Δ —</span>';
    }
    var diff = cur - prevViews;
    if (diff === 0) return '<span class="delta zero">Δ ±0</span>';
    return '<span class="delta ' + (diff > 0 ? "up" : "down") + '">Δ ' + (diff > 0 ? "+" : "−") + fmtNum(Math.abs(diff)) + "</span>";
  }
  function statKpi(label, value, delta, unit) {
    var d;
    if (delta == null) d = '<div class="kpi-delta none">첫 기록</div>';
    else if (delta === 0) d = '<div class="kpi-delta none">변동 없음</div>';
    else d = '<div class="kpi-delta ' + (delta > 0 ? "up" : "down") + '">' + (delta > 0 ? "+" : "−") + fmtNum(Math.abs(delta)) + " <small>전일 대비</small></div>";
    return '<div class="stat"><div class="k">' + esc(label) + '</div><div class="v">' + esc(value) +
      (unit ? "<small>" + esc(unit) + "</small>" : "") + "</div>" + d + "</div>";
  }
  function gapRow(label, val, ratio, kind) {
    return '<div class="gap-row"><span class="gap-label">' + esc(label) + '</span>' +
      '<span class="gap-track"><i class="' + kind + '" style="width:' + Math.max(2, Math.round(ratio * 100)) + '%"></i></span>' +
      '<b class="gap-val">' + fmtNum(val) + "</b></div>";
  }

  function renderTracking() {
    var v = $("#view-tracking");
    v.innerHTML = "";
    var head = el("div", "view-head");
    head.innerHTML =
      "<h2>영상 트래킹 · 수치화</h2>" +
      "<p>매일 08:00 자동 갱신으로 영상별 조회수를 누적 기록합니다. 전일 대비 증감(Δ), 성과 등급(S/A/B), 롱폼·쇼츠 격차를 한 화면에서 봅니다.</p>";
    v.appendChild(head);

    var snap = latestSnapshot();
    if (!snap) {
      var nc = el("div", "card");
      nc.innerHTML = '<div class="card-title">아직 기록이 없습니다</div>' +
        '<p class="card-sub">metrics-history.json 을 읽지 못했습니다. 같은 폴더에 파일이 있는지 확인해 주세요.</p>';
      v.appendChild(nc);
      return;
    }

    var prev = previousSnapshot();
    var prevMap = {};
    if (prev && prev.videos) prev.videos.forEach(function (x) { prevMap[x.title] = toNum(x.views); });
    var lf = (snap.videos || []).filter(function (x) { return x.type === "롱폼"; });
    var sh = (snap.videos || []).filter(function (x) { return x.type === "쇼츠"; });
    var lfViews = lf.map(function (x) { return toNum(x.views); });
    var shViews = sh.map(function (x) { return toNum(x.views); });
    var lfMax = lfViews.length ? Math.max.apply(null, lfViews) : 0;
    var shMax = shViews.length ? Math.max.apply(null, shViews) : 0;
    var lfAvg = Math.round(meanOf(lfViews));
    var shAvg = Math.round(meanOf(shViews));
    var maxGap = lfMax ? shMax / lfMax : 0;
    var avgGap = lfAvg ? shAvg / lfAvg : 0;
    var scale = shMax || 1;
    var shHigh = shViews.filter(function (x) { return x >= 40000; }).length;
    var lfOver10k = lfViews.filter(function (x) { return x >= 10000; }).length;

    var c = snap.channel || {};
    var cp = prev && prev.channel ? prev.channel : null;
    var kpi = el("div", "card");
    kpi.innerHTML =
      '<div class="card-head"><div><div class="card-title">채널 전체 수치</div>' +
      '<div class="card-sub">' + esc(snap.date) + " 기준" + (cp ? " · 직전 " + esc(prev.date) + " 대비" : " · 첫 스냅샷") + "</div></div>" +
      '<span class="badge lime">스냅샷 ' + snapshotsSorted().length + "회</span></div>" +
      '<div class="stat-row">' +
      statKpi("구독자", fmtNum(c.subscribers), cp ? toNum(c.subscribers) - toNum(cp.subscribers) : null, "명") +
      statKpi("영상 수", fmtNum(c.videoCount), cp ? toNum(c.videoCount) - toNum(cp.videoCount) : null, "개") +
      statKpi("누적 조회", fmtNum(c.totalViews), cp ? toNum(c.totalViews) - toNum(cp.totalViews) : null, "회") +
      stat("추적 영상", String(lf.length + sh.length), "편") +
      "</div>";
    v.appendChild(kpi);

    var gap = el("div", "card");
    gap.innerHTML =
      '<div class="card-head"><div><div class="card-title">롱폼 vs 쇼츠 — 조회수 격차</div>' +
      '<div class="card-sub">최고 조회수 ' + maxGap.toFixed(1) + "배 · 평균 " + avgGap.toFixed(1) + "배 (막대는 쇼츠 최고 = 100%)</div></div>" +
      '<span class="badge amber">GAP</span></div>' +
      '<div class="gap-big">' + maxGap.toFixed(1) + '<small>×</small><span>쇼츠 최고 ' + fmtViews(shMax) +
      " vs 롱폼 최고 " + fmtViews(lfMax) + "</span></div>" +
      '<div class="gap-rows">' +
      gapRow("롱폼 평균", lfAvg, lfAvg / scale, "lf") +
      gapRow("롱폼 최고", lfMax, lfMax / scale, "lf") +
      gapRow("쇼츠 평균", shAvg, shAvg / scale, "sh") +
      gapRow("쇼츠 최고", shMax, shMax / scale, "sh") +
      "</div>" +
      '<p class="hint">롱폼 최고 ' + fmtViews(lfMax) + " vs 쇼츠 최고 " + fmtViews(shMax) + ". 쇼츠 " + shHigh +
      "편이 4만 회를 넘었고, 롱폼은 1만 회를 넘은 편이 " + (lfOver10k ? lfOver10k + "편" : "아직 없습니다") +
      ". 같은 촬영본에서 쇼츠를 1~2편 더 뽑는 편이 노출을 가장 크게 늘립니다.</p>";
    v.appendChild(gap);

    var listCard = el("div", "card");
    listCard.innerHTML =
      '<div class="card-head"><div><div class="card-title">영상별 조회수 · Δ · 성과 등급</div>' +
      '<div class="card-sub">표본 ' + (lf.length + sh.length) + "편 · 막대는 같은 포맷 최고 대비 · 등급 S는 포맷 최고의 70% 이상</div></div>" +
      '<div class="chips" id="trackFilter"></div></div><div id="trackList"></div>';
    v.appendChild(listCard);
    var fb = listCard.querySelector("#trackFilter");
    [{ id: "all", label: "전체" }, { id: "롱폼", label: "롱폼 " + lf.length }, { id: "쇼츠", label: "쇼츠 " + sh.length }].forEach(function (f) {
      var b = el("button", "chip filter" + (trackFilter === f.id ? " on" : ""), esc(f.label));
      b.type = "button";
      b.addEventListener("click", function () { trackFilter = f.id; renderTracking(); });
      fb.appendChild(b);
    });
    drawTrackList(lf, sh, prevMap);

    var hist = el("div", "card");
    var snaps = snapshotsSorted().slice().reverse();
    var rows = snaps.map(function (s, i) {
      var p = snaps[i + 1];
      var sc = s.channel || {};
      var pc = p && p.channel ? p.channel : null;
      function dcell(cur, before) {
        if (before == null) return '<span class="delta first">—</span>';
        var diff = toNum(cur) - toNum(before);
        if (diff === 0) return '<span class="delta zero">±0</span>';
        return '<span class="delta ' + (diff > 0 ? "up" : "down") + '">' + (diff > 0 ? "+" : "−") + fmtNum(Math.abs(diff)) + "</span>";
      }
      return '<div class="hist-row">' +
        '<div class="hist-date">' + esc(s.date) + (s.isBaseline ? "<small>기준점</small>" : "") + "</div>" +
        '<div class="hist-cell">' + fmtNum(sc.subscribers) + dcell(sc.subscribers, pc ? pc.subscribers : null) + "</div>" +
        '<div class="hist-cell">' + fmtNum(sc.videoCount) + dcell(sc.videoCount, pc ? pc.videoCount : null) + "</div>" +
        '<div class="hist-cell">' + fmtNum(sc.totalViews) + dcell(sc.totalViews, pc ? pc.totalViews : null) + "</div>" +
        "</div>";
    }).join("");
    hist.innerHTML =
      '<div class="card-head"><div><div class="card-title">스냅샷 기록</div>' +
      '<div class="card-sub">매일 08:00 누적 · 파일: metrics-history.json</div></div>' +
      '<span class="badge">' + snaps.length + "일</span></div>" +
      '<div class="hist-row head"><div>날짜</div><div>구독자</div><div>영상</div><div>누적 조회</div></div>' +
      rows +
      '<p class="hint">첫 스냅샷(' + esc(snaps[snaps.length - 1].date) + ')은 기준점입니다. 다음 자동 갱신(매일 08:00)부터 전일 대비 Δ가 채워집니다.' +
      " 영상별 값은 채널의 최근·인기 롱폼 " + lf.length + "편, 쇼츠 " + sh.length + "편 표본이며 전체 " + fmtNum(c.videoCount) + "편 전수는 아닙니다.</p>";
    v.appendChild(hist);
  }

  function drawTrackList(lf, sh, prevMap) {
    var box = $("#trackList");
    if (!box) return;
    box.innerHTML = "";
    var groups = [];
    if (trackFilter === "all" || trackFilter === "롱폼") groups.push({ type: "롱폼", items: lf });
    if (trackFilter === "all" || trackFilter === "쇼츠") groups.push({ type: "쇼츠", items: sh });
    groups.forEach(function (g) {
      if (trackFilter === "all") box.appendChild(el("div", "track-group", esc(g.type) + " " + g.items.length + "편"));
      var list = g.items.slice().sort(function (a, b) { return toNum(b.views) - toNum(a.views); });
      var max = list.length ? Math.max.apply(null, list.map(function (x) { return toNum(x.views); })) : 1;
      list.forEach(function (x) {
        var gi = gradeOf(toNum(x.views), g.items);
        var meta = [];
        if (x.duration) meta.push(x.duration);
        if (x.published) meta.push(x.published);
        if (x.category) meta.push(x.category);
        var d = el("div", "trow");
        d.innerHTML =
          '<div class="trow-badge">' + typeBadge(x.type) + "</div>" +
          '<div class="trow-main"><div class="trow-title">' + esc(x.title) + "</div>" +
          (meta.length ? '<div class="trow-meta">' + esc(meta.join(" · ")) + "</div>" : "") +
          '<div class="bar"><i style="width:' + Math.max(2, Math.round(toNum(x.views) / max * 100)) + '%"></i></div></div>' +
          '<div class="trow-right"><div class="trow-views">' + fmtNum(x.views) + "<small>회</small></div>" +
          deltaChip(toNum(x.views), prevMap[x.title]) + "</div>" +
          '<span class="grade ' + gi.cls + '" title="S: 포맷 최고의 70% 이상 / A: 포맷 평균 이상 / B: 평균 미만">' + gi.g + "</span>";
        box.appendChild(d);
      });
    });
  }

  /* ---------- 6. 쇼핑 · 수익 ---------- */
  function renderShop() {
    var v = $("#view-shop");
    v.innerHTML = "";
    var head = el("div", "view-head");
    head.innerHTML =
      "<h2>숏폼 쇼핑 · 수익 구조</h2>" +
      "<p>쇼츠에 붙일 상품과, 유튜브 쇼핑 제휴 승인(2026-12-01) 뒤에 실제로 적용되는 요율을 함께 봅니다. 제품 태그는 쿠팡 9%·G마켓 9%·롯데홈쇼핑/CJ온스타일 10%·현대홈쇼핑 15%로, 쿠팡 파트너스 3%의 3배 안팎입니다.</p>";
    v.appendChild(head);
    v.appendChild(roadmapCard());
    var rc = rateCard();
    if (rc) v.appendChild(rc);
    var bc = bonusCard();
    if (bc) v.appendChild(bc);
    v.appendChild(simulatorCard());

    var pros = DATA.shoppingRecommendations || [];
    var pc = el("div", "card");
    pc.innerHTML =
      '<div class="card-head"><div><div class="card-title">숏폼 고전환 추천 상품 ' + pros.length + "종</div>" +
      '<div class="card-sub">1~3만 원대 소모품·보호대 · 가격은 2026-11-29 확인, 판매처에 따라 달라짐</div></div>' +
      '<span class="badge lime">쿠팡 9% 기준</span></div><div id="shopList"></div>';
    v.appendChild(pc);
    var box = pc.querySelector("#shopList");
    pros.forEach(function (p) { box.appendChild(shopItem(p)); });

    v.appendChild(guideCard());
    var note = el("p", "hint");
    note.textContent = "쿠팡 검색 링크는 상품을 찾는 용도입니다. 수수료가 붙는 건 ① 유튜브 스튜디오에서 붙이는 제품 태그(제휴처 9~15%) ② 파트너스에서 발급한 내 링크(zzirabbing, 3%)입니다. 쇼츠는 제품 태그·고정댓글·프로필 링크를 함께 쓰는 방식이 가장 안전합니다.";
    v.appendChild(note);
  }

  function roadmapCard() {
    var rm = DATA.revenueModel || {};
    var tiers = rm.tiers || [];
    var road = tiers.map(function (t, i) {
      return (i ? '<div class="road-arrow" aria-hidden="true">→</div>' : "") +
        '<div class="road-step ' + (t.tone || "") + '">' +
        '<div class="road-top"><span class="road-name">' + esc(t.name) + '</span><span class="road-status">' + esc(t.status || "") + "</span></div>" +
        '<div class="road-rate">' + esc(t.rateLabel) + "</div>" +
        '<div class="road-cond">' + esc(t.requirements) + "</div>" +
        (t.attribution ? '<div class="road-attr">' + esc(t.attribution) + "</div>" : "") +
        "</div>";
    }).join("");
    var card = el("div", "card");
    card.innerHTML =
      '<div class="card-head"><div><div class="card-title">수익 구조 3단계</div>' +
      '<div class="card-sub">' + esc(rm.headline || "") + "</div></div>" +
      '<span class="badge gray">' + esc((rm.account || {}).id || "") + " · " + esc((rm.account || {}).status || "") + "</span></div>" +
      '<div class="road">' + road + "</div>" +
      approvalBlock(rm) +
      '<ul class="rule-list">' + (rm.rules || []).map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("") + "</ul>";
    return card;
  }

  /* 제휴 승인 상태 · 구독자 게이트(남아 있으면) */
  function approvalBlock(rm) {
    var ap = rm.approval || {};
    if (ap.status) {
      var snap = rm.statusSnapshot || {};
      var line = snap.period
        ? '<div class="gate-line">' + esc(snap.period) + " 제품 클릭 " + fmtNum(snap.productClicks) + "회 · 예상 수익 " + fmtUsd(snap.estimatedRevenueUsd) +
          " · 주문 " + (snap.orders == null ? "—" : fmtNum(snap.orders)) + " · 자동 태그 영상 " + (snap.autoTaggedVideos ? fmtNum(snap.autoTaggedVideos) + "편" : "없음") +
          " (" + esc(snap.asOf || "") + " 기준)</div>"
        : "";
      return '<div class="gate"><div class="gate-head"><b>' + esc(ap.program || "유튜브 쇼핑 제휴") + " · " + esc(ap.status) + "</b>" +
        "<span>" + esc(ap.approvedOn || "") + " 승인 · 구독자 조건 없음</span></div>" +
        (ap.note ? '<div class="gate-line">' + esc(ap.note) + "</div>" : "") + line + "</div>";
    }
    var gate = rm.subscriberGate || {};
    if (!gate.required) return "";
    var pct = Math.min(100, Math.round(toNum(gate.current) / toNum(gate.required) * 100));
    return '<div class="gate"><div class="gate-head"><b>구독자 1만 명 게이트</b><span>' + fmtNum(gate.current) + " / " + fmtNum(gate.required) + " · " + esc(gate.label || "") + "</span></div>" +
      '<div class="progress"><i style="width:' + pct + '%"></i></div></div>';
  }

  /* 제휴처별 수수료율 */
  function rateCard() {
    var rm = DATA.revenueModel || {};
    var rows = (rm.storeRates || []).slice().sort(function (a, b) { return toNum(b.rate) - toNum(a.rate); });
    if (!rows.length) return null;
    var list = rows.map(function (r) {
      return '<div class="rate-row' + (toNum(r.rate) >= 0.1 ? " hi" : "") + '">' +
        '<div class="rate-main"><b>' + esc(r.store) + '</b><span>' + esc(r.items || "") + "</span></div>" +
        '<div class="rate-num">' + esc(r.rateLabel) + "</div></div>";
    }).join("");
    var card = el("div", "card");
    card.innerHTML =
      '<div class="card-head"><div><div class="card-title">제휴처별 수수료율 (배드민턴 용품)</div>' +
      '<div class="card-sub">2026-12-01 유튜브 스튜디오 ‘제품 태그하기’ 조회 · 상품·카테고리마다 다름</div></div>' +
      '<span class="badge lime">최대 ' + esc(rows[0].rateLabel) + "</span></div>" +
      '<div class="rate-list">' + list + "</div>" +
      (rm.storeRateNote ? '<p class="hint">' + esc(rm.storeRateNote) + "</p>" : "");
    return card;
  }

  /* 제휴 실적 보너스 프로모션 */
  function daysLeft(dateStr) {
    var end = new Date(String(dateStr) + "T23:59:59+09:00");
    if (isNaN(end.getTime())) return null;
    return Math.floor((end.getTime() - Date.now()) / 86400000);
  }

  function bonusCard() {
    var rm = DATA.revenueModel || {};
    var p = rm.promotion;
    if (!p) return null;
    var ms = (p.milestones || []).map(function (m) {
      return '<div class="ms"><b>' + esc(m.label) + "</b><small>순매출</small></div>";
    }).join("");
    var last = (p.milestones || []).slice(-1)[0] || {};
    var prog = p.progress || {};
    var pct = last.netSalesUsd ? Math.min(100, Math.round(toNum(prog.netSalesUsd) / toNum(last.netSalesUsd) * 100)) : 0;
    var left = daysLeft(p.end);
    var badge = left == null ? "기간 한정" : (left >= 0 ? "D-" + left : "종료");
    var card = el("div", "card");
    card.innerHTML =
      '<div class="card-head"><div><div class="card-title">' + esc(p.name || "제휴 실적 보너스") + "</div>" +
      '<div class="card-sub">' + esc(p.start) + " ~ " + esc(p.end) + " · 구간을 넘길 때마다 보너스, 최대 " + fmtUsd(p.maxBonusUsd) + " 추가</div></div>" +
      '<span class="badge ' + (left != null && left <= 7 ? "red" : "amber") + '">' + esc(badge) + "</span></div>" +
      '<div class="ms-row">' + ms + "</div>" +
      '<div class="gate"><div class="gate-head"><b>진행 상황</b><span>순매출 ' + fmtUsd(prog.netSalesUsd) + " · 보너스 " + fmtUsd(prog.bonusUsd) +
      (prog.asOf ? " · " + esc(prog.asOf) + " 기준" : "") + "</span></div>" +
      '<div class="progress"><i style="width:' + pct + '%"></i></div></div>' +
      '<ul class="rule-list">' + (p.conditions || []).map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("") + "</ul>";
    return card;
  }

  function simInput(id, label, value, unit) {
    var step = id === "simAov" || id === "simViews" ? "1000" : "0.1";
    return '<label class="sim-input"><span>' + esc(label) + '</span>' +
      '<span class="sim-field"><input type="number" id="' + id + '" value="' + esc(value) + '" min="0" step="' + step + '" inputmode="decimal">' +
      "<em>" + esc(unit) + "</em></span></label>";
  }

  function simulatorCard() {
    var rm = DATA.revenueModel || {};
    var d = rm.simulatorDefaults || {};
    var card = el("div", "card");
    card.innerHTML =
      '<div class="card-head"><div><div class="card-title">예상 수익 시뮬레이터</div>' +
      '<div class="card-sub">값을 바꾸면 제휴처별 월 예상 수수료가 바로 계산됩니다</div></div><span class="badge blue">SIM</span></div>' +
      '<div class="sim-inputs">' +
      simInput("simViews", "월 쇼츠 조회수", d.monthlyViews, "회") +
      simInput("simCtr", "링크 클릭률", d.clickRatePct, "%") +
      simInput("simConv", "구매 전환율", d.conversionPct, "%") +
      simInput("simAov", "평균 결제액", d.avgOrderValue, "원") +
      "</div><div id=\"simOut\"></div>";
    return card;
  }

  function updateSim() {
    var out = $("#simOut");
    if (!out) return;
    var views = Math.max(0, Number($("#simViews").value) || 0);
    var ctr = Math.max(0, Number($("#simCtr").value) || 0);
    var conv = Math.max(0, Number($("#simConv").value) || 0);
    var aov = Math.max(0, Number($("#simAov").value) || 0);
    var clicks = views * ctr / 100;
    var orders = clicks * conv / 100;
    var gmv = orders * aov;
    var tiers = (DATA.revenueModel && DATA.revenueModel.tiers) || [];
    var stores = ((DATA.revenueModel && DATA.revenueModel.storeRates) || []).slice().sort(function (a, b) {
      return toNum(b.rate) - toNum(a.rate);
    });
    var rows = "";
    if (stores.length) {
      rows += '<div class="sim-sep">유튜브 쇼핑 제품 태그 — 제휴처별</div><div class="sim-thead"><span>제휴처</span><span>수수료</span><span>월 예상</span></div>' +
        stores.map(function (s) {
          return simRow(s.store, s.items, s.rateLabel, gmv * toNum(s.rate), toNum(s.rate) >= 0.1 ? "active" : "");
        }).join("");
    }
    var links = tiers.filter(function (t) { return !(stores.length && t.id === "youtube-shopping"); });
    if (links.length) {
      rows += '<div class="sim-sep">같은 조건에서 링크로 걸면</div>' +
        links.map(function (t) {
          return simRow(t.short || t.name, t.status || "", t.rateLabel, gmv * toNum(t.rate), t.tone === "active" ? "active" : "next");
        }).join("");
    }
    out.innerHTML =
      '<div class="sim-flow">클릭 <b>' + fmtNum(Math.round(clicks)) + "</b>회 → 구매 <b>" + fmtNum(Math.round(orders * 10) / 10) +
      "</b>건 → 결제액 <b>" + fmtWon(gmv) + "</b></div>" +
      '<div class="sim-table">' + rows + "</div>" +
      '<p class="hint">예상치입니다. 실제 수수료는 취소·반품과 실제 결제 금액에 따라 달라지고, 태그·링크 화면의 실제 요율이 기준입니다. 보너스 프로모션은 따로 계산됩니다.</p>';
  }

  function simRow(name, small, rateLabel, rev, tone) {
    return '<div class="sim-row' + (tone ? " " + tone : "") + '">' +
      '<div class="sim-name"><b>' + esc(name) + "</b>" + (small ? "<small>" + esc(small) + "</small>" : "") + "</div>" +
      '<div class="sim-rate">' + esc(rateLabel) + "</div>" +
      '<div class="sim-rev">' + fmtWon(rev) + "</div></div>";
  }

  function copyBtn(label, text, msg) {
    var b = el("button", "btn ghost sm", label);
    b.type = "button";
    b.addEventListener("click", function () { copyText(text || "", b, msg); });
    return b;
  }

  function shopItem(p) {
    var d = el("div", "shop-item");
    var url = "https://www.coupang.com/np/search?q=" + encodeURIComponent(p.coupangQuery || p.name);
    var topics = (p.shortsTopics || []).map(function (t) { return '<span class="chip">' + esc(t) + "</span>"; }).join("");
    var src = p.priceSource || {};
    d.innerHTML =
      '<div class="shop-head">' +
      '<span class="shop-rank">' + esc(String(p.rank)) + "</span>" +
      '<div class="shop-main"><div class="shop-name">' + esc(p.brand ? p.brand + " " : "") + esc(p.name) + "</div>" +
      '<div class="shop-meta"><span class="chip sm">' + esc(p.category) + "</span>" +
      (p.model ? '<span class="chip sm">' + esc(p.model) + "</span>" : "") +
      (p.affiliate ? '<span class="chip sm">' + esc(p.affiliate.store + " " + p.affiliate.rate + " · " + p.affiliate.estimate + "/건") + "</span>" : "") + "</div></div>" +
      '<div class="shop-price"><b>' + esc(p.priceRange) + "</b><small>" + esc(p.priceNote) + "</small></div>" +
      "</div>" +
      '<div class="shop-point"><b>전환 포인트</b><p>' + esc(p.conversionPoint) + "</p></div>" +
      '<div class="shop-topics"><span class="shop-label">매칭 숏폼</span>' + topics + "</div>" +
      '<div class="shop-match">' + esc(p.matchContent) + "</div>" +
      '<div class="tag-tip"><b>유튜브 쇼핑 태그 팁</b><p>' + esc(p.youtubeShoppingTag) + "</p></div>" +
      '<div class="btn-row"></div>' +
      '<div class="src">가격 출처: <a href="' + src.url + '" target="_blank" rel="noopener">' + esc(src.label || "상품 페이지") + "</a></div>";
    var rowEl = d.querySelector(".btn-row");
    var a = el("a", "btn green sm", "쿠팡에서 찾기 ↗");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener nofollow sponsored";
    rowEl.appendChild(a);
    rowEl.appendChild(copyBtn("3초 훅 복사", p.opening3s, "3초 오프닝 훅 문구를 복사했습니다."));
    rowEl.appendChild(copyBtn("고정댓글 복사", p.pinnedComment, "고정댓글 문구를 복사했습니다."));
    return d;
  }

  function guideCard() {
    var g = DATA.shoppingGuide || {};
    var card = el("div", "card");
    var steps = (g.steps || []).map(function (s) {
      return '<div class="step"><b>' + esc(s.title) + "</b><p>" + esc(s.body) + "</p></div>";
    }).join("");
    var facts = (g.facts || []).map(function (f) {
      return '<div class="fact"><div class="fact-k">' + esc(f.label) + '</div><div class="fact-v">' + esc(f.value) + "</div>" +
        '<a class="fact-src" href="' + f.url + '" target="_blank" rel="noopener">' + esc(f.source) + " ↗</a></div>";
    }).join("");
    card.innerHTML =
      '<div class="card-head"><div><div class="card-title">유튜브 쇼핑 붙이는 순서</div>' +
      '<div class="card-sub">태그·고정댓글·프로필 링크를 함께 써야 클릭이 살아남습니다</div></div><span class="badge lime">GUIDE</span></div>' +
      '<div class="steps">' + steps + "</div>" +
      '<div class="disclosure"><b>공정위 대가성 문구</b><p>' + esc(g.disclosure || "") + "</p></div>" +
      '<div class="btn-row" id="discRow"></div>' +
      '<div class="card-sub" style="margin:16px 0 8px">확인한 근거</div>' +
      '<div class="facts">' + facts + "</div>";
    var b = el("button", "btn green sm", "고지 문구 복사");
    b.type = "button";
    b.addEventListener("click", function () { copyText(g.disclosure || "", b, "공정위 대가성 문구를 복사했습니다."); });
    card.querySelector("#discRow").appendChild(b);
    return card;
  }

  function safeRender(fn, viewId, label) {
    try {
      fn();
    } catch (e) {
      var box = $("#" + viewId);
      if (box) {
        box.innerHTML = '<div class="card"><div class="card-title">' + esc(label) + ' 화면을 그리지 못했습니다</div>' +
          '<p class="card-sub">' + esc(e && e.message ? e.message : String(e)) + "</p></div>";
      }
    }
  }

  /* ---------- 시작 ---------- */
  function boot(data, metrics) {
    DATA = data;
    METRICS = metrics;
    initState();
    renderHeader();
    renderTabs();
    renderToday();
    renderStatus();
    safeRender(renderTracking, "view-tracking", "영상 트래킹");
    safeRender(renderShop, "view-shop", "쇼핑·수익");
    renderBoard();
    renderTrend();
    drawBoard();
    ["simViews", "simCtr", "simConv", "simAov"].forEach(function (id) {
      var i = $("#" + id);
      if (i) i.addEventListener("input", updateSim);
    });
    updateSim();
    switchTab((location.hash || "#today").slice(1));
  }

  function loadJson(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  Promise.all([
    loadJson("data.json"),
    loadJson("metrics-history.json").catch(function () { return null; })
  ])
    .then(function (res) { boot(res[0], res[1]); })
    .catch(function (err) {
      var v = $("#view-today");
      v.classList.add("active");
      v.innerHTML = '<div class="card"><div class="card-title">데이터를 불러오지 못했습니다</div>' +
        '<p class="card-sub">data.json 을 읽지 못했습니다 (' + esc(err.message) + "). 같은 폴더에 data.json 이 있는지 확인해 주세요.</p></div>";
      $("#updated").textContent = "데이터 로드 실패";
    });
})();
