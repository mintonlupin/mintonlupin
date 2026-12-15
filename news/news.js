(function () {
  var DAY = 86400000;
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
      var b = el('button', 'chip' + (c === state.cat ? ' on' : ''), c);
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
      var b = el('button', 'hook');
      b.type = 'button';
      b.appendChild(el('b', null, pair[0]));
      b.appendChild(el('span', null, pair[1]));
      b.title = '클릭하면 복사됩니다';
      b.addEventListener('click', function () {
        var t = pair[1];
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(t).then(function () {
            b.style.background = '#e4f4ec';
            setTimeout(function () { b.style.background = ''; }, 900);
          });
        }
      });
      container.appendChild(b);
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

  fetch('data.json?v=20261215a')
    .then(function (r) { return r.json(); })
    .then(render)
    .catch(function () {
      document.getElementById('updated').textContent = '소식을 불러오지 못했습니다.';
    });
})();
