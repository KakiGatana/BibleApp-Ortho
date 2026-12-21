/* =========================================================
   Noyau : état persistant, routeur, composants partagés
   ========================================================= */
(function () {
  const O = (window.ORTHO = window.ORTHO || {});
  const C = O.cal;

  /* ---------- utilitaires ---------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* typographie française : espace insécable avant ; : ! ? » et après « (évite une ponctuation seule en début de ligne) */
  const nb = (s) => String(s == null ? '' : s).replace(/ ([;:!?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
  const ic = (n, cls) => `<svg class="${cls || 'ic'}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  /* ---------- état ---------- */
  const KEY = 'blagovest:v1';
  const defaults = () => ({
    settings: { theme: 'auto', style: 'new', lang: 'both', fs: 1, translit: true },
    fav: [], notes: {}, cards: {}, done: {}, visits: [], quiz: {}
  });
  /* les données viennent du stockage local, d'un fichier importé ou d'une sauvegarde : on n'accepte que des types et des valeurs attendus
     (ce qui s'affiche sans échappement, comme les compteurs, doit être un nombre) */
  /* teintes proposées (fond de l'appli, barres, cartes) ; « blue » = le bleu d'origine */
  const PALETTES = { blue: ['Bleu', '#2b5aae'], night: ['Violet nuit', '#2f2650'], leather: ['Cuir', '#4a2f22'], slate: ['Ardoise', '#2c3440'], bronze: ['Bronze', '#4a3a1c'], coal: ['Charbon', '#1c1c21'] };
  // une couleur trop claire rendrait le texte illisible la nuit : on l'assombrit
  function darkBase(hex) {
    const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    if (lum <= 0.32) return hex;
    const f = 0.32 / lum, c = (v) => Math.round(v * f).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }
  const int = (v, a, b, d) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };
  const oneOf = (v, list, d) => (list.includes(v) ? v : d);
  function sanitize(out) {
    const st = out.settings || (out.settings = {});
    st.theme = oneOf(st.theme, ['auto', 'light', 'dark'], 'auto');
    st.style = oneOf(st.style, ['new', 'old'], 'new');
    st.lang = oneOf(st.lang, ['fr', 'both', 'cs'], 'both');
    st.palette = oneOf(st.palette, Object.keys(PALETTES).concat('custom'), 'blue');
    if (!/^#[0-9a-f]{6}$/i.test(String(st.custom || ''))) st.custom = '#3a2f55';
    if (typeof st.ui !== 'undefined' && !/^[a-z]{2}$/.test(String(st.ui))) st.ui = 'fr';
    if (out.jesus && typeof out.jesus === 'object') {
      out.jesus.rope = oneOf(Number(out.jesus.rope), [33, 50, 100], 33);
      out.jesus.cur = int(out.jesus.cur, 0, out.jesus.rope, 0);
    }
    if (out.psalter && typeof out.psalter === 'object' && 'k' in out.psalter) out.psalter.k = int(out.psalter.k, 1, 20, 1);
    if (out.quiz && typeof out.quiz === 'object') {
      Object.keys(out.quiz).forEach((t) => {
        const q = out.quiz[t];
        if (!q || typeof q !== 'object' || Array.isArray(q)) { delete out.quiz[t]; return; }
        ['best', 'plays', 'streak', 'score'].forEach((f) => { if (f in q) q[f] = int(q[f], 0, 1e6, 0); });
        if ('last' in q && !/^\d{4}-\d{2}-\d{2}$/.test(String(q.last))) delete q.last;
      });
    }
    if (Array.isArray(out.ask)) out.ask = out.ask.filter((m) => m && typeof m.content === 'string' && (m.role === 'user' || m.role === 'assistant')).slice(-40);
    return out;
  }
  function load() {
    const d = defaults();
    try {
      let raw = JSON.parse(localStorage.getItem(KEY) || '{}');
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
      const out = Object.assign(d, raw, { settings: Object.assign(d.settings, raw.settings && typeof raw.settings === 'object' ? raw.settings : {}) });
      // données abîmées : on garde ce qui est valide et on remet à neuf le reste
      ['fav', 'visits', 'ask'].forEach((k) => { if (k in out && !Array.isArray(out[k])) out[k] = k === 'ask' ? [] : defaults()[k]; });
      ['notes', 'cards', 'done', 'quiz', 'qstat', 'jesus', 'psalter', 'learn', 'liturgy', 'chants', 'ambient', 'sync', 'push'].forEach((k) => { if (k in out && (!out[k] || typeof out[k] !== 'object' || Array.isArray(out[k]))) { if (defaults()[k]) out[k] = defaults()[k]; else delete out[k]; } });
      if (!Array.isArray((out.chants || {}).lists) && out.chants) delete out.chants;
      if (typeof out.settings.fs !== 'number' || !(out.settings.fs >= 0.7 && out.settings.fs <= 2)) out.settings.fs = 1;
      return sanitize(out);
    } catch (e) { return d; }
  }
  const S = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* stockage indisponible */ } }

  function applySettings() {
    const r = document.documentElement;
    if (S.settings.theme === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', S.settings.theme);
    r.setAttribute('data-lang', S.settings.lang);
    r.setAttribute('data-reading', S.settings.reading ? '1' : '0');
    r.setAttribute('data-font', S.settings.font ? 'legible' : 'normal');
    r.setAttribute('data-contrast', S.settings.contrast ? '1' : '0');
    const pal = S.settings.palette || 'blue';
    if (pal === 'blue') { r.removeAttribute('data-palette'); r.style.removeProperty('--base'); }
    else { r.setAttribute('data-palette', pal); r.style.setProperty('--base', darkBase(pal === 'custom' ? S.settings.custom : PALETTES[pal][1])); }
    r.style.setProperty('--fs', S.settings.fs);
    const lb = $('#langBadge');
    if (lb) { const uc = (S.settings.ui || 'fr').toUpperCase(); lb.textContent = { both: uc + ' · СЛ', fr: uc, cs: 'СЛ' }[S.settings.lang]; }
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', getComputedStyle(r).getPropertyValue('--bg').trim() || '#2b5aae');
  }
  function effectiveTheme() {
    if (S.settings.theme !== 'auto') return S.settings.theme;
    return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  /* ---------- séries (jours consécutifs) ---------- */
  function markVisit() {
    const t = C.isoKey(C.today());
    if (!S.visits.includes(t)) { S.visits.push(t); S.visits = S.visits.slice(-400); save(); }
  }
  function streak() {
    const set = new Set(S.visits);
    let n = 0, d = C.today();
    while (set.has(C.isoKey(d))) { n++; d = C.addDays(d, -1); }
    return n;
  }

  /* ---------- feuille modale & toast ---------- */
  const sheet = () => $('#sheet'), back = () => $('#sheetBack');
  function openSheet(html, cls) {
    const s = sheet();
    s.className = 'sheet ' + (cls || '');
    s.innerHTML = `<button class="sheet-close icon-btn" data-act="sheet-close" aria-label="Fermer">${ic('close')}</button>` + html;
    s.hidden = false; back().hidden = false;
    requestAnimationFrame(() => { s.classList.add('open'); back().classList.add('open'); });
    document.body.classList.add('noscroll');
  }
  function closeSheet() {
    const s = sheet(); s.classList.remove('open'); back().classList.remove('open');
    document.body.classList.remove('noscroll');
    setTimeout(() => { s.hidden = true; back().hidden = true; }, 220);
  }
  let toastT;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200);
  }

  /* ---------- synthèse vocale (approximation : voix russe moderne) ---------- */
  function modernize(s) {
    return s.normalize('NFD').replace(/[̀-ͯ҃-҉]/g, '').normalize('NFC')
      .replace(/ѣ/g, 'е').replace(/Ѣ/g, 'Е').replace(/ѳ/g, 'ф').replace(/Ѳ/g, 'Ф').replace(/ѵ/g, 'и').replace(/Ѵ/g, 'И')
      .replace(/і/g, 'и').replace(/І/g, 'И').replace(/ѡ/g, 'о').replace(/Ѡ/g, 'О').replace(/ѧ/g, 'я').replace(/Ѧ/g, 'Я')
      .replace(/ѯ/g, 'кс').replace(/ѱ/g, 'пс').replace(/ꙋ/g, 'у').replace(/є/g, 'е').replace(/ѿ/g, 'от').replace(/ѕ/g, 'дз')
      .replace(/(^|[^а-яё])мiр/gi, '$1мир');
  }
  let speakingText = null;
  /* JSON venant de l'extérieur (fichier importé, sauvegarde) : on retire les clés qui visent le prototype des objets */
  const safeJSON = (t) => JSON.parse(t, (k, v) => (k === '__proto__' || k === 'constructor' || k === 'prototype' ? undefined : v));
  function speak(text) {
    if (!('speechSynthesis' in window)) { toast('La synthèse vocale n’est pas disponible sur cet appareil.'); return; }
    // un second clic sur le même texte coupe le son
    if ((speechSynthesis.speaking || speechSynthesis.pending) && speakingText === text) { speechSynthesis.cancel(); speakingText = null; return; }
    speechSynthesis.cancel();
    speakingText = text;
    const u = new SpeechSynthesisUtterance(modernize(text));
    u.onend = u.onerror = () => { if (speakingText === text) speakingText = null; };
    u.lang = 'ru-RU'; u.rate = 0.82;
    const v = speechSynthesis.getVoices().find((x) => /^ru/i.test(x.lang));
    if (v) u.voice = v; else toast('Aucune voix russe installée : la lecture peut être approximative.');
    speechSynthesis.speak(u);
  }

  /* ---------- routeur ---------- */
  const routes = [];
  function route(pattern, fn) {
    routes.push([new RegExp('^' + pattern.replace(/:\w+/g, '([^/]+)') + '$'), fn]);
  }
  function go(h) { if (location.hash === h) render(); else location.hash = h; }
  /* accessibilité : donne un nom aux interrupteurs et aux champs qui n'en ont pas (lecteurs d'écran) */
  /* aller à un élément précis d'une page (depuis la recherche) : on cherche son titre dans la page,
     on filtre la liste si besoin (recherche interne de la page), puis on ouvre, on fait défiler et on surligne */
  const fnorm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[«»“”"’'(),.:;!?…\-]/g, ' ').replace(/\s+/g, ' ').trim();
  function findTarget(root, f) {
    const t = fnorm(f.t), x = fnorm(f.x).slice(0, 60);
    const els = [...root.querySelectorAll('summary, dt, .card-k, .apo-q, h2, h3, b, blockquote, .pere-t, .v-cs, p')].filter((e) => !e.closest('.page-head') && e.offsetParent !== null);
    const txt = (e) => fnorm(e.textContent);
    const heads = els.filter((e) => e.matches('summary, dt, .card-k, .apo-q, h2, h3, b, .v-cs'));
    return els.find((e) => t && txt(e) === t)
      || heads.find((e) => { const v = txt(e); return v.length >= 4 && (t.startsWith(v) || v.includes(t)); })
      || els.find((e) => t.length > 5 && txt(e).includes(t))
      || (x.length > 10 && els.find((e) => txt(e).includes(x)));
  }
  function focusOn(root, f) {
    let el = findTarget(root, f);
    if (!el) {
      const inp = root.querySelector('input[type="search"]');
      if (inp && f.t) { inp.value = f.t; inp.dispatchEvent(new Event('input', { bubbles: true })); el = findTarget(root, f); }
    }
    if (!el) return;
    const d = el.closest('details'); if (d) d.open = true;
    const box = el.closest('details, .card, li, .gl-item, article') || el;
    box.scrollIntoView({ block: 'center' });
    box.classList.remove('found'); void box.offsetWidth; box.classList.add('found');
  }

  function a11y(root) {
    root.querySelectorAll('.switch:not([aria-label])').forEach((b) => { const r = b.closest('.set-row'), t = r && r.querySelector('b'); if (t) b.setAttribute('aria-label', t.textContent.trim()); });
    root.querySelectorAll('input:not([type=hidden]):not([aria-label]), textarea:not([aria-label])').forEach((i) => {
      if ((i.id && root.querySelector('label[for="' + i.id + '"]')) || i.closest('label')) return;
      const ph = i.getAttribute('placeholder'); if (ph) i.setAttribute('aria-label', ph);
    });
  }
  /* espaces insécables de la typographie française dans le texte affiché (jamais dans les attributs ni les champs) */
  function frSpaces(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (/ [;:!?»]|« /.test(n.nodeValue) && !n.parentNode.closest('textarea, input, script, style, .cs, .ask-msg') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
    const list = []; while (w.nextNode()) list.push(w.currentNode);
    list.forEach((n) => { n.nodeValue = nb(n.nodeValue); });
  }
  function render() {
    const path = location.hash.replace(/^#/, '') || '/today';
    const view = $('#view');
    for (const [re, fn] of routes) {
      const m = re.exec(path);
      if (!m) continue;
      let out;
      try { out = fn(...m.slice(1).map(decodeURIComponent)); } catch (e) { console.error(e); out = { html: `<section class="page"><h1>Oups</h1><p>Une erreur est survenue : ${esc(e.message)}</p></section>`, nav: 'today' }; }
      view.innerHTML = out.html;
      view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter');
      document.title = (out.title ? out.title + ' · ' : '') + 'Blagovest';
      updateNav(out.nav);
      window.scrollTo(0, 0);
      if (O.PIXEL) O.PIXEL.decorate(view);
      if (out.after) out.after(view);
      if ((S.settings.ui || 'fr') === 'fr') frSpaces(view); // les autres langues passent par la traduction (js/i18n.js)
      a11y(view);
      if (O.FOCUS) { const f = O.FOCUS; O.FOCUS = null; setTimeout(() => focusOn(view, f), 80); }
      return;
    }
    go('#/today');
  }

  /* ---------- navigation ---------- */
  const NAV = [
    ['today', 'Aujourd’hui', 'sun', '#/today'],
    ['calendar', 'Calendrier', 'cal', '#/calendar'],
    ['bible', 'Écritures', 'book', '#/bible'],
    ['prayers', 'Prières', 'pray', '#/prayers'],
    ['slavonic', 'Slavon', 'slav', '#/slavonic'],
    ['theology', 'Théologie', 'theo', '#/theology'],
    ['apolo', 'Objections et réponses', 'theo', '#/apolo'],
    ['objections', 'Les 20 objections', 'theo', '#/objections'],
    ['psalter', 'Psautier', 'book', '#/psalter'],
    ['kids', 'Pour les enfants', 'saint', '#/kids'],
    ['liturgy', 'La Divine Liturgie', 'pray', '#/liturgy'],
    ['pray', 'Prier', 'pray', '#/pray'],
    ['chants', 'Chants', 'speak', '#/chants'],
    ['learn', 'Découvrir l’Orthodoxie', 'book', '#/learn'],
    ['glossary', 'Glossaire', 'book', '#/glossary'],
    ['distinctions', 'Distinctions théologiques', 'theo', '#/distinctions'],
    ['councils', 'Conciles et hérésies', 'theo', '#/councils'],
    ['parishes', 'Paroisses près de moi', 'pin', '#/parishes'],
    ['jesus', 'Prière de Jésus', 'beads', '#/jesus'],
    ['quiz', 'Quiz', 'quiz', '#/slavonic/quiz'],
    ['ask', 'Assistant IA', 'chat', '#/ask'],
    ['search', 'Recherche', 'search', '#/search'],
    ['feasts', 'Fêtes', 'feast', '#/feasts'],
    ['saints', 'Saints', 'saint', '#/saints'],
    ['favorites', 'Favoris', 'heart', '#/favorites'],
    ['install', 'Installer et partager', 'share', '#/install'],
    ['settings', 'Réglages', 'gear', '#/settings']
  ];
  const TABS = ['ask', 'calendar', 'today', 'pray']; // l’accueil au centre, en bouton doré
  const GROUP = { jesus: 'pray', prayers: 'pray', liturgy: 'pray', psalter: 'pray', chants: 'pray' }; // pages qui allument l’onglet « Prier »
  const SIDE = ['today', 'calendar', 'ask', 'pray', 'bible', 'theology', 'slavonic', 'quiz', 'feasts', 'saints', 'liturgy', 'parishes', 'favorites', 'search', 'settings', 'install'];
  const TAB_LABEL = { today: 'Accueil', calendar: 'Calendrier', ask: 'Assistant', pray: 'Prier' };
  const TAB_ICON = { today: 'home', calendar: 'cal', ask: 'chat', pray: 'pray' };
  function buildNav() {
    $('#sideNav').innerHTML = SIDE.map((id) => NAV.find((x) => x[0] === id)).filter(Boolean).map(([id, l, i, h]) => `<a href="${h}" data-nav="${id}">${ic(i)}<span>${l}</span></a>`).join('');
    const tab = (id) => {
      const n = NAV.find((x) => x[0] === id);
      return `<a href="${n[3]}" data-nav="${id}"${id === 'today' ? ' class="tab-main"' : ''}><span class="tab-ic">${ic(TAB_ICON[id])}</span><span class="tab-l">${TAB_LABEL[id]}</span></a>`;
    };
    $('#tabbar').innerHTML = TABS.map(tab).join('') +
      `<button data-act="more" data-nav="more" aria-label="Ouvrir le menu"><span class="tab-ic">${ic('menu')}</span><span class="tab-l">Menu</span></button>`;
  }
  function updateNav(id) {
    const g = GROUP[id] || id;
    $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === g || (a.dataset.nav === 'more' && id && !TABS.includes(g))));
    document.body.classList.toggle('not-home', !!id && id !== 'today');
    document.body.setAttribute('data-sec', id || '');
  }
  const TILES = [
    ['#/bible', 'book', 'Écritures'], ['#/hub/theo', 'theo', 'Théologie'], ['#/slavonic', 'slav', 'Slavon'],
    ['#/hub/church', 'feast', 'Vie de l’Église'], ['#/slavonic/quiz', 'quiz', 'Quiz'], ['#/hub/me', 'gear', 'Mon espace']
  ];
  function moreSheet() {
    openSheet(`<h2 class="sheet-title">Menu</h2>
      <div class="more-grid more-tiles">${TILES.map(([h, i, l]) => `<a href="${h}" data-act="sheet-close" class="more-item">${ic(i)}<span>${l}</span></a>`).join('')}</div>`);
  }

  /* ---------- favoris & notes ---------- */
  const isFav = (id) => S.fav.includes(id);
  function toggleFav(id) {
    const i = S.fav.indexOf(id);
    if (i >= 0) S.fav.splice(i, 1); else S.fav.unshift(id);
    save();
    $$(`[data-act="fav"][data-id="${CSS.escape(id)}"]`).forEach((b) => { b.classList.toggle('on', isFav(id)); b.setAttribute('aria-pressed', isFav(id)); });
    toast(isFav(id) ? 'Ajouté aux favoris' : 'Retiré des favoris');
  }
  function noteSheet(key, label) {
    openSheet(`<h2 class="sheet-title">Ma note</h2><p class="muted small">${esc(label || '')}</p>
      <textarea id="noteText" class="note-area" rows="7" placeholder="Une pensée, une prière, une question à poser à mon père spirituel…">${esc(S.notes[key] || '')}</textarea>
      <div class="row end"><button class="btn ghost" data-act="note-del" data-key="${esc(key)}">Effacer</button><button class="btn" data-act="note-save" data-key="${esc(key)}">Enregistrer</button></div>`);
    setTimeout(() => { const t = $('#noteText'); t && t.focus(); }, 280);
  }

  /* ---------- composants partagés ---------- */
  const U = {
    esc, ic, $, $$,
    pageHead(kicker, title, sub, extra) {
      return `<header class="page-head">${kicker ? `<div class="kicker">${/^[^<]*[Ѐ-ӿ]/.test(kicker) && !/[a-zà-ÿ]/i.test(kicker) ? `<span class="cs">${kicker}</span>` : kicker}</div>` : ''}<h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}${extra || ''}</header>`;
    },
    back(href, label) { return `<a class="back" href="${href}">${ic('left')}<span>Retour : ${esc(label)}</span></a>`; },
    sectionTitle(t, right) { return `<div class="sec-title"><h2>${t}</h2>${right || ''}</div>`; },
    seg(opts, cur, act, extra) {
      return `<div class="seg" role="tablist">${opts.map(([v, l]) => `<button role="tab" aria-selected="${v === cur}" class="${v === cur ? 'on' : ''}" data-act="${act}" data-v="${esc(v)}" ${extra || ''}>${l}</button>`).join('')}</div>`;
    },
    favBtn(id, label, small) {
      return `<button class="tool ${isFav(id) ? 'on' : ''}" data-act="fav" data-id="${esc(id)}" aria-pressed="${isFav(id)}" aria-label="Favori" title="Favori">${ic('heart')}${label ? (small ? `<small>${label}</small>` : `<span>${label}</span>`) : ''}</button>`;
    },
    tools({ id, text, cs, noteKey, noteLabel, share }) {
      return `<div class="tools">
        ${id ? U.favBtn(id, 'Favori', true) : ''}
        ${cs ? `<button class="tool" data-act="speak" data-text="${esc(cs)}" aria-label="Écouter (voix russe approximative)" title="Écouter (approximatif)">${ic('speak')}<small>Écouter</small></button>` : ''}
        ${text ? `<button class="tool" data-act="copy" data-text="${esc(text)}" aria-label="Copier" title="Copier">${ic('copy')}<small>Copier</small></button>` : ''}
        ${share ? `<button class="tool" data-act="share" data-text="${esc(share)}" aria-label="Partager" title="Partager">${ic('share')}<small>Partager</small></button>` : ''}
        ${noteKey ? `<button class="tool ${S.notes[noteKey] ? 'on' : ''}" data-act="note" data-key="${esc(noteKey)}" data-label="${esc(noteLabel || '')}" aria-label="Note" title="Note">${ic('note')}<small>Note</small></button>` : ''}
      </div>`;
    },
    /* Lignes parallèles français / slavon */
    pairs(fr, cs, offset) {
      const n = Math.max(fr.length, (cs || []).length);
      let out = '<div class="pairs">';
      for (let i = 0; i < n; i++) {
        out += `<div class="pair"><span class="vn" aria-hidden="true">${(offset || 1) + i}</span>
          <p class="fr">${esc(fr[i] || '')}</p>
          <p class="cs" data-act="speak" data-text="${esc((cs && cs[i]) || '')}" title="Toucher pour écouter">${esc((cs && cs[i]) || '')}</p></div>`;
      }
      return out + '</div>';
    },
    lines(text, cls) { return text.split('\n').map((l) => `<p class="${cls}">${esc(l)}</p>`).join(''); },
    blocks(blocks) {
      return blocks.map((b) => {
        if (b.h) return `<h3>${b.h}</h3>`;
        if (b.p) return `<p>${b.p}</p>`;
        if (b.tip) return `<aside class="tip">${ic('flame')}<div>${b.tip}</div></aside>`;
        if (b.table) return `<div class="tbl-wrap"><table class="tbl"><thead><tr>${b.table.head.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${b.table.rows.map((r) => `<tr>${r.map((c, i) => `<td${/[Ѐ-ӿ]/.test(c) ? ' class="cs"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
        if (b.ex) return `<ul class="ex">${b.ex.map(([cs, tr, fr]) => `<li><span class="cs" data-act="speak" data-text="${esc(cs)}">${esc(cs)}</span><em class="tr">${esc(tr)}</em><span class="fr">${esc(fr)}</span></li>`).join('')}</ul>`;
        return '';
      }).join('');
    },
    /* Panneau de jeûne */
    fastPanel(f, compact) {
      const MEALS = {
        1: ['Omelette aux herbes et salade', 'Gratin de légumes', 'Pâtes au fromage', 'Poisson grillé et pommes de terre', 'Risotto aux champignons'],
        2: ['Poisson au four et riz', 'Soupe de légumes avec du pain', 'Salade de lentilles', 'Pâtes aux fruits de mer', 'Tarte aux légumes sans laitage'],
        3: ['Soupe de pois chiches', 'Lentilles et riz', 'Pâtes à la tomate et à l’huile d’olive', 'Ratatouille', 'Houmous avec du pain'],
        4: ['Légumes vapeur', 'Soupe de légumes sans huile', 'Riz aux légumes', 'Pommes de terre au four', 'Haricots blancs à la tomate', 'Fruits et compote'],
        5: ['Pain et eau', 'Fruits secs et noix', 'Légumes crus ou cuits à l’eau']
      };
      const allow = [
        ['viande', '🥩', [1, 0, 0, 0, 0, 0]], ['laitages & œufs', '🧀', [1, 1, 0, 0, 0, 0]], ['poisson', '🐟', [1, 1, 1, 0, 0, 0]], ['huile', '🫒', [1, 1, 1, 1, 0, 0]], ['vin', '🍷', [1, 1, 1, 1, 2, 0]]
      ];
      return `<section class="fast fast-${f.level}" aria-label="Jeûne du jour">
        <div class="fast-head"><div class="fast-meter" aria-hidden="true">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= f.level ? 'on' : ''}"></i>`).join('')}</div>
          <div><div class="fast-label">${esc(f.label)}</div>${f.period ? `<div class="fast-period">${esc(f.period)}</div>` : ''}</div></div>
        ${compact ? '' : `<p class="fast-desc">${esc(f.note || f.desc)}</p>
        ${[['no', 0, 'À éviter aujourd’hui'], ['maybe', 2, 'Toléré'], ['yes', 1, 'Permis']].map(([c, v, t]) => { const l = allow.filter((x) => x[2][f.level] === v); return l.length ? `<div class="allow-g ${c}"><b>${t}</b><ul>${l.map(([n, e]) => `<li><span class="em" aria-hidden="true">${e}</span><span>${n}</span></li>`).join('')}</ul></div>` : ''; }).join('')}
        ${MEALS[f.level] ? `<details class="fast-ideas"><summary>Idées de repas pour aujourd’hui</summary><ul>${MEALS[f.level].map((m) => `<li>${esc(m)}</li>`).join('')}</ul><p class="muted xs">Simples suggestions. Le jeûne se vit selon ta santé et les conseils de ton père spirituel.</p></details>` : ''}`}
      </section>`;
    },
    toneBadge(t) { return t ? `<a class="chip tone" href="#/theo/tons" title="Ton de l’Octoèque : pourquoi huit tons ?">Ton ${t}</a>` : ''; },
    ordinal: C.ORD
  };

  /* ---------- actions (délégation) ---------- */
  const act = {
    'sheet-close': () => closeSheet(),
    more: () => moreSheet(),
    fav: (el) => toggleFav(el.dataset.id),
    copy: (el) => { navigator.clipboard ? navigator.clipboard.writeText(el.dataset.text).then(() => toast('Copié')) : toast('Copie indisponible'); },
    share: (el) => {
      if (navigator.share) navigator.share({ text: el.dataset.text, title: 'Blagovest' }).catch(() => {});
      else if (navigator.clipboard) navigator.clipboard.writeText(el.dataset.text).then(() => toast('Copié dans le presse-papiers'));
    },
    speak: (el) => { if (el.dataset.text) speak(el.dataset.text); },
    note: (el) => noteSheet(el.dataset.key, el.dataset.label),
    'note-save': (el) => { const v = $('#noteText').value.trim(); if (v) S.notes[el.dataset.key] = v; else delete S.notes[el.dataset.key]; save(); closeSheet(); toast('Note enregistrée'); render(); },
    'note-del': (el) => { delete S.notes[el.dataset.key]; save(); closeSheet(); toast('Note effacée'); render(); },
    'cycle-lang': () => { const o = ['both', 'fr', 'cs']; S.settings.lang = o[(o.indexOf(S.settings.lang) + 1) % 3]; save(); applySettings(); toast({ both: 'Français + slavon', fr: 'Français seulement', cs: 'Slavon seulement' }[S.settings.lang]); },
    'toggle-theme': () => { S.settings.theme = effectiveTheme() === 'dark' ? 'light' : 'dark'; save(); applySettings(); const sw = $('[data-theme-seg]'); if (sw) render(); },
    'set-palette': (el) => { S.settings.palette = el.dataset.v; save(); applySettings(); render(); },
    'set-theme': (el) => { S.settings.theme = el.dataset.v; save(); applySettings(); render(); },
    'set-style': (el) => { S.settings.style = el.dataset.v; save(); render(); },
    'set-lang': (el) => { S.settings.lang = el.dataset.v; save(); applySettings(); render(); },
    'toggle-reading': () => { S.settings.reading = !S.settings.reading; save(); applySettings(); render(); },
    'toggle-font': () => { S.settings.font = !S.settings.font; save(); applySettings(); render(); },
    'toggle-contrast': () => { S.settings.contrast = !S.settings.contrast; save(); applySettings(); render(); },
    'toggle-translit': () => { S.settings.translit = !S.settings.translit; save(); render(); }
  };
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const fn = act[el.dataset.act];
    if (fn) { if (el.tagName === 'A' && el.getAttribute('href') === '#') e.preventDefault(); fn(el, e); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet().hidden) closeSheet(); });
  document.addEventListener('click', (e) => { if (e.target.id === 'sheetBack') closeSheet(); });

  O.core = { S, save, esc, nb, ic, $, $$, clamp, route, go, render, applySettings, effectiveTheme, markVisit, streak, openSheet, closeSheet, toast, speak, safeJSON, sanitize, PALETTES, darkBase, modernize, buildNav, isFav, toggleFav, noteSheet, act, U };
})();
