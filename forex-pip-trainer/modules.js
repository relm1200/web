/* Candlestick, market-structure and study-quiz sections. */
(function () {
  'use strict';
  const V = window.FXVisuals, A = window.FXApp, QB = window.FXQuizBank;
  const { $, el, store } = A;
  const kpi = A.kpi;
  const svgNew = () => document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  function scoreStats(key) { return Object.assign({ a: 0, c: 0, streak: 0, best: 0 }, store.get(key, {})); }
  function bump(s, ok) { s.a++; if (ok) s.c++; s.streak = ok ? s.streak + 1 : 0; s.best = Math.max(s.best, s.streak); }
  function renderScore(node, s) {
    node.replaceChildren(kpi('Answered', String(s.a)), kpi('Accuracy', s.a ? Math.round(s.c / s.a * 100) + '%' : '–'),
      kpi('Streak', String(s.streak)), kpi('Best streak', String(s.best)));
  }
  function modeToggle(learnBtn, quizBtn, learnPane, quizPane, onQuiz) {
    function set(q) {
      learnBtn.setAttribute('aria-pressed', String(!q)); quizBtn.setAttribute('aria-pressed', String(q));
      learnPane.hidden = q; quizPane.hidden = !q;
      if (q) onQuiz();
    }
    learnBtn.addEventListener('click', () => set(false));
    quizBtn.addEventListener('click', () => set(true));
    return set;
  }
  // Keyboard A–D / 1–4 for whichever MCQ is visible, Enter for "next".
  // One registered question per section; keys act on whichever one is on screen.
  const live = {};
  function register(key, mcq, next) { live[key] = { mcq, next }; }
  document.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const cur = Object.values(live).find((x) => x && x.mcq && x.mcq.buttons[0] && x.mcq.buttons[0].offsetParent !== null);
    if (!cur) return;
    const k = e.key.toLowerCase();
    const idx = 'abcde'.indexOf(k) >= 0 ? 'abcde'.indexOf(k) : '12345'.indexOf(k);
    if (idx >= 0 && idx < cur.mcq.buttons.length && !cur.mcq.isDone()) { cur.mcq.choose(idx); e.preventDefault(); }
    else if (e.key === 'Enter' && cur.mcq.isDone() && cur.next && !(e.target && e.target.tagName === 'BUTTON')) { cur.next(); e.preventDefault(); }
  });

  /* ============================================================ CANDLES */
  const groupName = { 1: 'Single candle', 2: 'Two candles', 3: 'Three candles' };
  const trendName = { up: 'after an uptrend', down: 'after a downtrend', none: 'in any market' };
  (function candles() {
    const gallery = $('cd-gallery'), filter = $('cd-filter');
    const filters = [['all', 'All 22'], ['g1', 'Single'], ['g2', 'Two-candle'], ['g3', 'Three-candle'],
      ['bull', 'Bullish'], ['bear', 'Bearish'], ['indecision', 'Indecision']];
    let current = store.get('cdFilter', 'all');
    const cards = V.PATTERNS.map((p, i) => {
      const svg = svgNew(); svg.setAttribute('class', 'chart'); svg.setAttribute('role', 'img');
      const data = V.patternChart(p, V.seededRng(1000 + i * 17));
      V.renderCandles(svg, data.candles, { highlight: data.highlight, width: 420, height: 200, title: p.name + ' example' });
      const card = el('article', { cls: 'panel pcard' }, [
        el('header', null, [el('h3', { text: p.name }), el('span', { cls: 'tag ' + p.signal, text: V.SIGNALS[p.signal] })]),
        svg,
        el('div', { cls: 'tags' }, [el('span', { cls: 'tag', text: groupName[p.group] }), el('span', { cls: 'tag', text: trendName[p.trend] })]),
        el('dl', null, [el('dt', { text: 'How to spot it' }), el('dd', { text: p.spot }),
          el('dt', { text: 'What it means' }), el('dd', { text: p.means }),
          el('dt', { text: 'Confirmation' }), el('dd', { text: p.confirm })]),
      ]);
      gallery.appendChild(card);
      return { p, card };
    });
    function applyFilter() {
      cards.forEach(({ p, card }) => {
        let show = true;
        if (current[0] === 'g') show = p.group === Number(current[1]);
        else if (current === 'bull') show = /^bull/.test(p.signal);
        else if (current === 'bear') show = /^bear/.test(p.signal);
        else if (current === 'indecision') show = p.signal === 'indecision';
        card.hidden = !show;
      });
      Array.from(filter.children).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === current)));
      store.set('cdFilter', current);
    }
    filters.forEach(([f, t]) => {
      const b = el('button', { cls: 'chip', type: 'button', text: t }); b.dataset.f = f;
      b.addEventListener('click', () => { current = f; applyFilter(); });
      filter.appendChild(b);
    });
    applyFilter();

    // ---- quiz
    let stats = scoreStats('cdStats'); renderScore($('cdq-stats'), stats);
    let started = false;
    function next() {
      started = true;
      const rng = Math.random;
      const p = V.PATTERNS[Math.floor(rng() * V.PATTERNS.length)];
      const data = V.patternChart(p, rng);
      V.renderCandles($('cdq-chart'), data.candles, { highlight: data.highlight, width: 720, height: 300, title: 'Which pattern is highlighted?' });
      const askSignal = rng() < 0.3;
      let options, correct;
      if (askSignal) {
        const all = Object.keys(V.SIGNALS);
        const others = V.shuffle(all.filter((s) => s !== p.signal), rng).slice(0, 3);
        options = V.shuffle([p.signal].concat(others), rng);
        correct = options.indexOf(p.signal);
        options = options.map((s) => V.SIGNALS[s]);
        $('cdq-kind').textContent = 'What does it signal?';
        $('cdq-q').textContent = 'What is the highlighted ' + (p.group === 1 ? 'candle' : p.group + '-candle pattern') + ' most likely signalling?';
      } else {
        // prefer look-alike distractors from the same candle count
        const same = V.PATTERNS.filter((x) => x !== p && x.group === p.group);
        const rest = V.PATTERNS.filter((x) => x !== p && x.group !== p.group);
        const pool = V.shuffle(same, rng).slice(0, 2).concat(V.shuffle(rest, rng)).slice(0, 3);
        const opts = V.shuffle([p].concat(pool), rng);
        options = opts.map((x) => x.name); correct = opts.indexOf(p);
        $('cdq-kind').textContent = 'Name the pattern';
        $('cdq-q').textContent = 'Which candlestick pattern is inside the dashed box?';
      }
      const explain = el('div', null, [
        el('div', null, [el('b', { text: p.name + ': ' }), p.spot]),
        el('div', { cls: 'muted', text: 'Signal: ' + V.SIGNALS[p.signal] + ' ' + trendName[p.trend] + '. ' + p.means }),
      ]);
      register('candles', V.mcq($('cdq-opts'), { options, correct, explain, onAnswer: (ok) => { bump(stats, ok); store.set('cdStats', stats); renderScore($('cdq-stats'), stats); } }), next);
    }
    $('cdq-next').addEventListener('click', next);
    $('cdq-reset').addEventListener('click', () => { stats = scoreStats('__none'); store.set('cdStats', stats); renderScore($('cdq-stats'), stats); });
    modeToggle($('cd-mode-learn'), $('cd-mode-quiz'), $('cd-learn'), $('cd-quiz'), () => { if (!started) next(); });
  })();

  /* ========================================================== STRUCTURE */
  (function structure() {
    const g = $('ms-gallery');
    const order = ['up', 'down', 'range', 'chochUp', 'chochDown'];
    const seeds = { up: 11, down: 23, range: 7, chochUp: 41, chochDown: 5 };
    order.forEach((type) => {
      const s = V.STRUCTURES[type];
      const svg = svgNew(); svg.setAttribute('class', 'chart'); svg.setAttribute('role', 'img');
      let seed = seeds[type];
      const draw = () => { const d = V.structureChart(type, V.seededRng(seed)); V.renderCandles(svg, d.candles, { labels: d.labels, lines: d.lines, width: 560, height: 260, title: s.name + ' example' }); };
      draw();
      const btn = el('button', { cls: 'btn', type: 'button', text: 'New example' });
      btn.addEventListener('click', () => { seed = Math.floor(Math.random() * 1e9); draw(); });
      const cls = /up/i.test(type) ? 'up' : /down/i.test(type) ? 'down' : 'indecision';
      g.appendChild(el('article', { cls: 'panel pcard' }, [
        el('header', null, [el('h3', { text: s.name }), el('span', { cls: 'tag ' + cls, text: s.side })]),
        svg,
        el('dl', null, [el('dt', { text: s.short }), el('dd', { text: s.text })]),
        el('div', null, [btn]),
      ]));
    });

    let stats = scoreStats('msStats'); renderScore($('msq-stats'), stats);
    let started = false;
    function next() {
      started = true;
      const rng = Math.random;
      const type = order[Math.floor(rng() * order.length)];
      const d = V.structureChart(type, rng);
      const labelQ = (type === 'up' || type === 'down') && rng() < 0.45;
      const reveal = () => V.renderCandles($('msq-chart'), d.candles, { labels: d.labels, lines: d.lines, width: 760, height: 320, title: 'Answer with swing labels' });
      let options, correct, explainText;
      if (labelQ) {
        const last = d.labels[d.labels.length - 1];
        const shown = d.labels.slice(0, -1).concat([{ i: last.i, v: last.v, text: '?', pos: last.pos, cls: 'ask' }]);
        V.renderCandles($('msq-chart'), d.candles, { labels: shown, width: 760, height: 320, title: 'Label the swing marked ?' });
        options = ['HH (higher high)', 'HL (higher low)', 'LH (lower high)', 'LL (lower low)'];
        correct = ['HH', 'HL', 'LH', 'LL'].indexOf(last.text);
        $('msq-kind').textContent = 'Label the swing';
        $('msq-q').textContent = 'What is the swing point marked "?"';
        explainText = 'Compare it with the previous ' + (last.isHigh ? 'swing high' : 'swing low') + '. It is ' +
          (/^H/.test(last.text) ? 'higher' : 'lower') + ', so it is a ' + last.text + '. ' + V.STRUCTURES[type].name + ': ' + V.STRUCTURES[type].short.toLowerCase() + '.';
      } else {
        V.renderCandles($('msq-chart'), d.candles, { width: 760, height: 320, title: 'Identify the market structure' });
        const opts = order.slice();
        options = opts.map((t) => V.STRUCTURES[t].name + ': ' + V.STRUCTURES[t].short.toLowerCase());
        correct = opts.indexOf(type);
        $('msq-kind').textContent = 'Identify the structure';
        $('msq-q').textContent = 'What market structure does this chart show?';
        explainText = V.STRUCTURES[type].text + ' The chart now shows the swing labels.';
      }
      register('structure', V.mcq($('msq-opts'), { options, correct, explain: explainText,
        onAnswer: (ok) => { bump(stats, ok); store.set('msStats', stats); renderScore($('msq-stats'), stats); reveal(); } }), next);
    }
    $('msq-next').addEventListener('click', next);
    $('msq-reset').addEventListener('click', () => { stats = scoreStats('__none'); store.set('msStats', stats); renderScore($('msq-stats'), stats); });
    modeToggle($('ms-mode-learn'), $('ms-mode-quiz'), $('ms-learn'), $('ms-quiz'), () => { if (!started) next(); });
  })();

  /* =============================================================== QUIZ */
  (function studyQuiz() {
    const topicsEl = $('qz-topics');
    const allTopics = Object.keys(QB.TOPICS);
    const guideOf = (t) => (QB.BANK.find((q) => q.topic === t) || {}).guide;
    let selected = new Set(store.get('qzTopics2', allTopics).filter((t) => QB.TOPICS[t]));
    if (!selected.size) selected = new Set(allTopics);
    const presets = el('div', { cls: 'chips' });
    [['all', 'All sources']].concat(Object.keys(QB.GUIDES).map((g) => [g, QB.GUIDES[g]])).forEach(([g, label]) => {
      const b = el('button', { cls: 'btn', type: 'button', text: label });
      b.addEventListener('click', () => {
        selected = new Set(allTopics.filter((t) => g === 'all' || guideOf(t) === g));
        syncChips(); store.set('qzTopics2', Array.from(selected));
      });
      presets.appendChild(b);
    });
    topicsEl.appendChild(presets);
    Object.keys(QB.GUIDES).forEach((g) => {
      const row = el('div', { cls: 'chips' });
      row.appendChild(el('span', { cls: 'src', text: QB.GUIDES[g] + ':', style: 'align-self:center;margin-right:4px' }));
      allTopics.filter((t) => guideOf(t) === g).forEach((t) => {
        const n = QB.BANK.filter((q) => q.topic === t).length;
        const b = el('button', { cls: 'chip', type: 'button', text: QB.TOPICS[t] + ' · ' + n }); b.dataset.t = t;
        b.addEventListener('click', () => {
          if (selected.has(t) && selected.size > 1) selected.delete(t); else selected.add(t);
          syncChips(); store.set('qzTopics2', Array.from(selected));
        });
        row.appendChild(b);
      });
      topicsEl.appendChild(row);
    });
    function syncChips() { topicsEl.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-pressed', String(selected.has(b.dataset.t)))); }
    syncChips();
    $('qz-len').value = store.get('qzLen', '10');

    let record = Object.assign({ a: 0, c: 0, quizzes: 0, best: 0, byTopic: {} }, store.get('qzRecord', {}));
    function renderRecord() {
      $('qz-stats').replaceChildren(kpi('Quizzes', String(record.quizzes)), kpi('Best score', record.quizzes ? record.best + '%' : '–'),
        kpi('Answered', String(record.a)), kpi('Accuracy', record.a ? Math.round(record.c / record.a * 100) + '%' : '–'));
      const tb = $('qz-bytopic').querySelector('tbody'); tb.replaceChildren();
      Object.keys(QB.TOPICS).forEach((t) => {
        const r = record.byTopic[t];
        tb.appendChild(el('tr', null, [el('td', { text: QB.TOPICS[t] }), el('td', { cls: 'num', text: r ? r.c + '/' + r.a : '–' })]));
      });
    }
    renderRecord();

    let session = null;
    function start(questions) {
      const len = $('qz-len').value; store.set('qzLen', len);
      let pool = questions || QB.BANK.filter((q) => selected.has(q.topic));
      pool = V.shuffle(pool, Math.random);
      if (!questions && len !== 'all') pool = pool.slice(0, Number(len));
      session = { qs: pool, i: 0, results: [] };
      $('qz-result').hidden = true; $('qz-card').hidden = false;
      show();
    }
    function show() {
      const q = session.qs[session.i];
      const order = V.shuffle(q.options.map((_, i) => i), Math.random);
      const options = order.map((i) => q.options[i]);
      $('qz-topic').textContent = QB.TOPICS[q.topic] + ' · ' + ({ fmi: 'FMI', levelg: 'Level G', research: 'Participants', quotes: 'Quotes' })[q.guide];
      $('qz-count').textContent = 'Question ' + (session.i + 1) + ' of ' + session.qs.length;
      $('qz-bar').style.width = (session.i / session.qs.length * 100) + '%';
      $('qz-q').textContent = q.q;
      $('qz-src').textContent = '';
      $('qz-next').disabled = true;
      $('qz-next').textContent = session.i + 1 === session.qs.length ? 'See results →' : 'Next question →';
      register('quiz', V.mcq($('qz-opts'), { options, correct: order.indexOf(0), explain: q.why,
        onAnswer: (ok, idx) => {
          session.results.push({ q, ok, picked: options[idx] });
          record.a++; if (ok) record.c++;
          const t = record.byTopic[q.topic] || (record.byTopic[q.topic] = { a: 0, c: 0 }); t.a++; if (ok) t.c++;
          store.set('qzRecord', record); renderRecord();
          $('qz-src').textContent = 'Source: ' + q.src;
          $('qz-next').disabled = false; $('qz-next').focus({ preventScroll: true });
          $('qz-bar').style.width = ((session.i + 1) / session.qs.length * 100) + '%';
        } }), advance);
    }
    function advance() {
      if (!session) return;
      if (session.i + 1 < session.qs.length) { session.i++; show(); return; }
      finish();
    }
    function finish() {
      const right = session.results.filter((r) => r.ok).length, n = session.results.length;
      const pct = Math.round(right / n * 100);
      record.quizzes++; record.best = Math.max(record.best, pct); store.set('qzRecord', record); renderRecord();
      $('qz-card').hidden = true; $('qz-result').hidden = false;
      $('qz-score').textContent = right + ' / ' + n;
      $('qz-verdict').textContent = pct + '% correct. ' + (pct >= 90 ? 'Excellent. You know this material.' : pct >= 70 ? 'Solid. Review the misses below.' : 'Keep going. Read the explanations and retry the missed questions.');
      const rv = $('qz-review'); rv.replaceChildren();
      const missed = session.results.filter((r) => !r.ok);
      $('qz-retry-missed').hidden = !missed.length;
      if (!missed.length) rv.appendChild(el('p', { cls: 'muted', text: 'No misses. Every answer was correct.' }));
      missed.forEach((r) => rv.appendChild(el('div', { cls: 'review-item' }, [
        el('b', { text: r.q.q }),
        el('div', { cls: 'note bad', text: 'You chose: ' + r.picked }),
        el('div', { cls: 'note good', text: 'Answer: ' + r.q.options[0] }),
        el('p', { cls: 'muted', text: r.q.why, style: 'margin:8px 0 0' }),
        el('div', { cls: 'src', text: 'Source: ' + r.q.src }),
      ])));
      session.missed = missed.map((r) => r.q);
      live.quiz = null;
    }
    $('qz-start').addEventListener('click', () => start());
    $('qz-again').addEventListener('click', () => start());
    $('qz-retry-missed').addEventListener('click', () => start(session.missed));
    $('qz-next').addEventListener('click', advance);
    $('qz-reset').addEventListener('click', () => { record = { a: 0, c: 0, quizzes: 0, best: 0, byTopic: {} }; store.set('qzRecord', record); renderRecord(); });
    start();
  })();

  /* sidebar decoration: a short random-walk candle strip */
  (function strip() {
    const s = $('side-strip'); if (!s) return;
    const rng = V.seededRng(2026); const cs = []; let v = 0;
    for (let i = 0; i < 26; i++) { const o = v, c = v + V.rand(rng, -1, 1.1); cs.push({ o, c, h: Math.max(o, c) + V.rand(rng, 0.1, 0.5), l: Math.min(o, c) - V.rand(rng, 0.1, 0.5) }); v = c; }
    V.renderCandles(s, cs, { width: 232, height: 64, grid: false });
  })();
})();
