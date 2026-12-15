(function () {
  var DAY = 86400000;
  var REPO = 'mintonlupin/mintonlupin';
  var SITE = 'https://mintonlupin.github.io/mintonlupin/news/';
  var today = new Date();
  today.setHours(0, 0, 0, 0);

  function fmtDate(iso) {
    if (!iso) return '';
    var p = iso.split('-');
    return p[0].slice(2) + '.' + p[1] + '.' + p[2];
  }
  function dday(iso) {
    if (!iso) return null;
    var d = new Date(iso + 'T00:00:00');
    return Math.round((d - today) / DAY);
  }
  function ddayLabel(n) {
    if (n === null) return null;
    if (n < 0) return { text: '종료', cls: 'past' };
    if (n === 0) return { text: 'D-DAY', cls: 'soon' };
    if (n <= 3) return { text: 'D-' + n, cls: 'soon' };
    return { text: 'D-' + n, cls: '' };
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  var SPEC_SHORTS = [
    'A) 숏폼 (모션그래픽 · 1080×1920 · 30~45초)',
    '- 출력: output/<YYYY-MM-DD>-<id>/shorts/script.md, render.py, 결과 mp4',
    '- render.py: Pillow 로 모션 카드 프레임 생성 → ffmpeg 로 1080×1920 30fps mp4 합성',
    '- 안전 영역(필수): 3사 공통 안전 박스(x 120~888, y 288~1248) 안에만 배치 — 상단에 잘리지 않게 정중앙(x=504, y=768) 정렬',
    '- 컬러(4색): 화이트(#FFFFFF) 바탕 / 블랙(#111111) 글자·테두리 / 민트(#76DEC8) 포인트 / 레드(#E03E3E) 경고·취소선 전용',
    '- 구성: 0~3초 훅 / 핵심 3장면 / 마무리·출처, 자막 8자 이내'
  ].join('\n');

  var SPEC_CAROUSEL = [
    'B) 캐러셀 (1080×1350 · 6장)',
    '- 출력: output/<YYYY-MM-DD>-<id>/carousel/cards.html, card-1..6.png, captions.md',
    '- 여백·정렬: 상하 80px · 좌우 72px 이상 비우고 모든 요소(아이콘·텍스트·이미지) 정중앙 배치',
    '- 카드: 1 표지(후킹 제목) / 2~5 본문(장당 60자 이내, 숫자 크게) / 6 마무리(요약 + 출처 + 저장 유도)',
    '- 컬러: 민트(#76DEC8)·블랙(#111111)·화이트(#FFFFFF), 경고만 레드(#E03E3E). captions.md 에 해시태그 5개'
  ].join('\n');

  function cmdFor(it) {
    return [
      'cd mintonlupin',
      'git pull',
      'claude "/make-news ' + it.id + '"'
    ].join('\n');
  }

  function buildPrompt(it, kinds) {
    var lines = [];
    lines.push('[실행 명령]');
    lines.push(cmdFor(it));
    lines.push('');
    lines.push('[작업] 민턴루팡 배드민턴 소식 콘텐츠 생성');
    lines.push('');
    lines.push('저장소: https://github.com/' + REPO);
    lines.push('소식 페이지: ' + SITE);
    lines.push('디자인 가이드: CLAUDE.md 및 .claude/commands/make-news.md (반드시 먼저 읽을 것)');
    lines.push('데이터: news/data.json 의 items 중 id="' + it.id + '"');
    lines.push('');
    lines.push('[소식]');
    lines.push('- 제목: ' + (it.title || ''));
    lines.push('- 분류: ' + (it.category || '') + ' / 날짜: ' + (it.date || ''));
    lines.push('- 요약: ' + (it.summary || ''));
    if (it.why) lines.push('- 콘텐츠 각도: ' + it.why);
    if (it.hooks && it.hooks.longform) lines.push('- 롱폼 훅: ' + it.hooks.longform);
    if (it.hooks && it.hooks.shorts) lines.push('- 숏폼 훅: ' + it.hooks.shorts);
    lines.push('- 출처: ' + (it.source || '') + (it.url ? ' / ' + it.url : ''));
    lines.push('');
    lines.push('[만들 것]');
    if (kinds.shorts) lines.push(SPEC_SHORTS);
    if (kinds.carousel) lines.push(SPEC_CAROUSEL);
    lines.push('');
    lines.push('[규칙]');
    lines.push('- 데이터에 없는 사실을 새로 만들지 말 것. 확인 못 한 수치는 "확인 필요"로 표기.');
    lines.push('- 3×15점제는 국제대회 규정으로만 표기하고 국내 동호인 대회 규정과 섞지 말 것.');
    lines.push('- 안세영·선수 관련 표현은 사실만. 비하·조롱·추측 금지.');
    lines.push('- [자료 수집] 소식 원문(url)·공식 사이트(BWF·협회)·무료 스톡에서 관련 사진·영상 클립을 직접 검색·수집해 output/<YYYY-MM-DD>-<id>/assets/ 에 저장하고 숏폼·캐러셀에 반영(출처 표기, 없으면 모션그래픽 대체).');
    lines.push('- 완료 후 output/ 경로 두 개와 한 줄 요약을 보고.');
    return lines.join('\n');
  }

  function issueUrl(it, kinds) {
    var kindsTxt = [kinds.shorts ? '숏폼' : null, kinds.carousel ? '캐러셀' : null].filter(Boolean).join('+');
    var title = '[콘텐츠] ' + (it.title || it.id) + ' — ' + kindsTxt;
    var body = buildPrompt(it, kinds) + '\n\nmake-news ' + it.id;
    return 'https://github.com/' + REPO + '/issues/new'
      + '?title=' + encodeURIComponent(title)
      + '&body=' + encodeURIComponent(body)
      + '&labels=' + encodeURIComponent('claude-code');
  }

  function copyText(text, btn, note) {
    var labelNode = btn.querySelector('span:last-child');
    var original = labelNode ? labelNode.textContent : btn.textContent;
    function done() {
      if (labelNode) labelNode.textContent = note || '복사 완료';
      else btn.textContent = note || '복사 완료';
      btn.classList.add('ok', 'copied');
      setTimeout(function () {
        if (labelNode) labelNode.textContent = original;
        else btn.textContent = original;
        btn.classList.remove('ok', 'copied');
      }, 1400);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallback(text, done); });
    } else {
      fallback(text, done);
    }
  }

  function fallback(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { alert('복사에 실패했습니다.'); }
    document.body.removeChild(ta);
  }

  function actionBar(it) {
    var wrap = el('div', 'make');
    wrap.appendChild(el('div', 'make-label', '콘텐츠 만들기'));
    var bar = el('div', 'actions');

    var both = el('button', 'btn btn-primary');
    both.type = 'button';
    both.appendChild(el('span', 'btn-ico', '⚡'));
    both.appendChild(el('span', null, '숏폼 + 캐러셀'));
    both.title = '작업 지시서를 복사합니다 — 클로드 코드에 붙여넣으세요';
    both.addEventListener('click', function () {
      copyText(buildPrompt(it, { shorts: true, carousel: true }), both, '복사 완료');
    });
    bar.appendChild(both);

    var s1 = el('button', 'btn btn-ghost');
    s1.type = 'button';
    s1.appendChild(el('span', 'btn-ico', '🎬'));
    s1.appendChild(el('span', null, '숏폼만'));
    s1.addEventListener('click', function () {
      copyText(buildPrompt(it, { shorts: true, carousel: false }), s1, '복사 완료');
    });
    bar.appendChild(s1);

    var c1 = el('button', 'btn btn-ghost');
    c1.type = 'button';
    c1.appendChild(el('span', 'btn-ico', '🖼'));
    c1.appendChild(el('span', null, '캐러셀만'));
    c1.addEventListener('click', function () {
      copyText(buildPrompt(it, { shorts: false, carousel: true }), c1, '복사 완료');
    });
    bar.appendChild(c1);

    var cmd = el('button', 'btn btn-ghost');
    cmd.type = 'button';
    cmd.appendChild(el('span', 'btn-ico', '⌨'));
    cmd.appendChild(el('span', null, '명령어'));
    cmd.title = cmdFor(it);
    cmd.addEventListener('click', function () {
      copyText(cmdFor(it), cmd, '복사 완료');
    });
    bar.appendChild(cmd);

    var a = el('a', 'btn btn-link');
    a.href = issueUrl(it, { shorts: true, carousel: true });
    a.target = '_blank';
    a.rel = 'noopener';
    a.appendChild(el('span', 'btn-ico', '↗'));
    a.appendChild(el('span', null, '이슈로 실행'));
    a.title = 'GitHub 이슈를 열고 제출하면 클로드 코드가 대신 실행합니다';
    bar.appendChild(a);

    wrap.appendChild(bar);
    return wrap;
  }

  var state = { cat: '전체', data: null };

  function render(data) {
    state.data = data;
    document.getElementById('updated').textContent =
      (data.meta.updatedLabel || '') + ' · ' + (data.meta.subtitle || '');
    if (data.meta.nextUpdateLabel) {
      document.getElementById('nextUpdate').textContent = data.meta.nextUpdateLabel.replace('다음 업데이트 · ', '');
    }
    renderPicks(data);
    renderChips(data);
    renderList();
    renderTournaments(data);
    renderPolicy(data);
  }

  function renderPicks(data) {
    var box = document.getElementById('pick');
    box.innerHTML = '';
    var picks = (data.items || []).filter(function (i) { return i.featured; });
    if (!picks.length) picks = (data.items || []).slice(0, 1);
    picks.forEach(function (it, idx) {
      var c = el('article', 'pick-card');
      c.appendChild(el('div', 'pick-label', idx === 0 ? '오늘의 픽 · 최상단 노출' : '오늘의 픽'));
      c.appendChild(el('h2', null, it.title));
      c.appendChild(el('p', 'sum', it.summary || ''));
      if (it.why) c.appendChild(el('p', 'why', '왜 쓰나 — ' + it.why));
      var hooks = el('div', 'hooks');
      addHooks(hooks, it);
      if (hooks.childNodes.length) c.appendChild(hooks);
      c.appendChild(actionBar(it));
      box.appendChild(c);
    });
  }

  function renderChips(data) {
    var cats = ['전체'];
    (data.items || []).forEach(function (i) {
      if (i.category && cats.indexOf(i.category) < 0) cats.push(i.category);
    });
    var box = document.getElementById('chips');
    box.innerHTML = '';
    cats.forEach(function (c) {
      var b = el('button', 'chip' + (c === state.cat ? ' on ' : ''), c);
      b.type = 'button';
      b.addEventListener('click', function () {
        state.cat = c;
        renderChips(data);
        renderList();
      });
      box.appendChild(b);
    });
  }

  function addHooks(container, it) {
    var h = it.hooks || {};
    [['롱폼', h.longform], ['쇼츠', h.shorts]].forEach(function (pair) {
      if (!pair[1]) return;
      var row = el('div', 'hook-row');
      row.appendChild(el('b', null, pair[0]));
      row.appendChild(el('span', 'hook-txt', pair[1]));
      var b = el('button', 'mini');
      b.type = 'button';
      b.textContent = '복사';
      b.title = '제목 복사';
      b.addEventListener('click', function () {
        copyText(pair[1], b, '✓');
      });
      row.appendChild(b);
      container.appendChild(row);
    });
  }

  function renderList() {
    var box = document.getElementById('list');
    box.innerHTML = '';
    var items = (state.data.items || []).filter(function (i) {
      return state.cat === '전체' || i.category === state.cat;
    });
    items.sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); });
    if (!items.length) {
      box.appendChild(el('p', 'empty', '해당 분류의 소식이 아직 없습니다.'));
      return;
    }
    items.forEach(function (it) {
      var card = el('article', 'item');
      card.id = it.id;
      var head = el('div', 'item-head');
      if (it.category) head.appendChild(el('span', 'tag ' + it.category, it.category));
      head.appendChild(el('span', 'date', fmtDate(it.date)));
      if (it.status === '확인 필요') head.appendChild(el('span', 'badge need', '확인 필요'));
      card.appendChild(head);
      card.appendChild(el('h3', null, it.title));
      if (it.summary) card.appendChild(el('p', 'sum', it.summary));
      if (it.why) card.appendChild(el('p', 'why', '콘텐츠 각도 — ' + it.why));
      var hooks = el('div', 'hooks');
      addHooks(hooks, it);
      if (hooks.childNodes.length) card.appendChild(hooks);
      card.appendChild(actionBar(it));
      var src = el('div', 'src');
      if (it.source) src.appendChild(el('span', null, '출처 · ' + it.source));
      if (it.url) {
        var a = el('a', null, '원문 열기 ↗');
        a.href = it.url;
        a.target = '_blank';
        a.rel = 'noopener';
        src.appendChild(a);
      }
      card.appendChild(src);
      box.appendChild(card);
    });
  }

  function renderTournaments(data) {
    var box = document.getElementById('tournaments');
    box.innerHTML = '';
    var list = (data.tournaments || []).slice().sort(function (a, b) {
      return (a.start || '').localeCompare(b.start || '');
    });
    if (!list.length) { box.appendChild(el('p', 'empty', '등록된 대회가 없습니다.')); return; }
    list.forEach(function (t) {
      var row = el('div', 'tmt');
      var n = dday(t.start);
      var lab = ddayLabel(n);
      var name = el('div', 't-name');
      if (lab) name.appendChild(el('span', 'dday ' + lab.cls, lab.text));
      name.appendChild(document.createTextNode(t.name));
      row.appendChild(name);
      var meta = [];
      if (t.start) meta.push(fmtDate(t.start) + (t.end && t.end !== t.start ? '~' + fmtDate(t.end) : ''));
      if (t.region) meta.push(t.region);
      if (t.deadline) {
        var dn = dday(t.deadline);
        meta.push('접수 ' + fmtDate(t.deadline) + (dn < 0 ? ' (마감)' : dn === 0 ? ' (오늘 마감)' : ' (D-' + dn + ')'));
      }
      row.appendChild(el('div', 't-meta', meta.join(' · ')));
      if (t.url) {
        var a = el('a', 't-meta', '요강 보기 ↗');
        a.href = t.url; a.target = '_blank'; a.rel = 'noopener';
        row.appendChild(a);
      }
      box.appendChild(row);
    });
  }

  function renderPolicy(data) {
    var box = document.getElementById('policy');
    box.innerHTML = '';
    (data.meta.policy || []).forEach(function (p) {
      box.appendChild(el('li', null, p));
    });
  }

  fetch('data.json?v=20261216d')
    .then(function (r) { return r.json(); })
    .then(render)
    .catch(function () {
      document.getElementById('updated').textContent = '소식을 불러오지 못했습니다.';
    });
})();
