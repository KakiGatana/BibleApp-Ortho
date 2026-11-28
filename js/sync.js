/* Sauvegarde et synchronisation entre appareils, par code secret (via le serveur de worker/) */
(function () {
  const O = window.ORTHO, K = O.core;
  const { S, esc } = K;
  const CFG = window.BLAGOVEST_PUSH || {};
  const FIELDS = ['fav', 'notes', 'cards', 'done', 'visits', 'quiz', 'mile', 'jesus', 'psalter', 'learn', 'chants', 'qstat'];
  S.sync = S.sync || {};

  const ok = () => !!CFG.server;
  const url = (p) => CFG.server.replace(/\/$/, '') + p;
  const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';
  // tirage sans biais : on écarte les octets au-delà du plus grand multiple de 31 (sinon certaines lettres sortiraient plus souvent)
  function newCode() {
    const lim = 256 - (256 % ALPHA.length);
    let s = '';
    while (s.length < 16) {
      for (const b of crypto.getRandomValues(new Uint8Array(32))) { if (b < lim && s.length < 16) s += ALPHA[b % ALPHA.length]; }
    }
    return s.match(/.{4}/g).join('-');
  }
  const normCode = (c) => String(c || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '').match(/.{1,4}/g);
  const fmtCode = (c) => { const g = normCode(c); return g ? g.join('-') : ''; };

  async function post(path, body) {
    const r = await fetch(url(path), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.message || 'Erreur ' + r.status); e.status = r.status; throw e; }
    return j;
  }

  /* Chiffrement : le serveur ne reçoit ni le code ni tes données en clair.
     Du code on dérive (PBKDF2) un jeton d'identification et une clé AES-GCM qui reste sur l'appareil. */
  const te = new TextEncoder();
  const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');
  const b64 = (u8) => btoa(String.fromCharCode(...u8));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function derive(code) {
    const raw = (normCode(code) || []).join('');
    const base = await crypto.subtle.importKey('raw', te.encode('blagovest|' + raw), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode('blagovest-sync-v2'), iterations: 200000 }, base, 512));
    return { token: hex(bits.slice(0, 32)), aes: await crypto.subtle.importKey('raw', bits.slice(32, 64), 'AES-GCM', false, ['encrypt', 'decrypt']) };
  }
  async function seal(code, plain) {
    const { token, aes } = await derive(code), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, te.encode(plain)));
    return { token, data: JSON.stringify({ v: 2, iv: b64(iv), ct: b64(ct) }) };
  }
  async function open(code, data) {
    const j = K.safeJSON(data);
    if (!j || j.v !== 2) return data; // ancien format : texte en clair
    const { aes } = await derive(code);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(j.iv) }, aes, unb64(j.ct)));
  }

  const snapshot = () => { const d = {}; FIELDS.forEach((k) => { d[k] = S[k]; }); d.style = S.settings.style; d.t = Date.now(); return d; };

  async function upload(quiet) {
    if (!S.sync.code) return;
    try {
      const sl = await seal(S.sync.code, JSON.stringify(snapshot()));
      await post('/backup/put', { code: sl.token, data: sl.data });
      S.sync.last = new Date().toISOString(); K.save();
      if (!quiet) K.toast('Sauvegarde envoyée');
    } catch (e) { if (!quiet) K.toast(e.message || 'Sauvegarde impossible'); }
  }

  // fusion : on garde ce qui existe des deux côtés (favoris réunis, notes et progression les plus complètes)
  function merge(remote) {
    const uniq = (a, b) => Array.from(new Set([...(a || []), ...(b || [])]));
    S.fav = uniq(S.fav, remote.fav);
    S.visits = uniq(S.visits, remote.visits).sort().slice(-400);
    S.notes = Object.assign({}, remote.notes || {}, S.notes || {});
    S.quiz = Object.assign({}, remote.quiz || {}, S.quiz || {});
    S.mile = Object.assign({}, remote.mile || {}, S.mile || {});
    const done = Object.assign({}, remote.done || {});
    Object.keys(S.done || {}).forEach((d) => { done[d] = Object.assign({}, done[d] || {}, S.done[d]); });
    S.done = done;
    const cards = Object.assign({}, remote.cards || {});
    Object.keys(S.cards || {}).forEach((i) => { const a = S.cards[i], b = cards[i]; cards[i] = !b || (a.n || 0) >= (b.n || 0) ? a : b; });
    S.cards = cards;
    // psautier, fiches lues, playlists de chants, statistiques de quiz : on réunit sans rien perdre
    const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
    if (remote.psalter) { S.psalter = S.psalter || { k: 1, done: {} }; const d = Object.assign({}, obj(remote.psalter.done)); Object.keys(obj(S.psalter.done)).forEach((k) => { d[k] = !!(d[k] || S.psalter.done[k]); }); S.psalter.done = d; }
    if (remote.learn) { S.learn = S.learn || { done: {} }; const d = Object.assign({}, obj(remote.learn.done)); Object.keys(obj(S.learn.done)).forEach((k) => { d[k] = !!(d[k] || S.learn.done[k]); }); S.learn.done = d; }
    if (remote.chants && Array.isArray(remote.chants.lists)) {
      S.chants = S.chants || { lists: [] };
      const have = new Set((S.chants.lists || []).map((c) => c.open));
      remote.chants.lists.forEach((c) => { if (c && typeof c.open === 'string' && typeof c.t === 'string' && !have.has(c.open)) S.chants.lists.push({ t: c.t.slice(0, 60), kind: c.kind, open: c.open, embed: c.embed, h: c.h }); });
    }
    if (remote.qstat) { const q = Object.assign({}, obj(remote.qstat)); Object.keys(obj(S.qstat)).forEach((i) => { const a = S.qstat[i] || {}, b = q[i] || {}; q[i] = { ok: Math.max(a.ok || 0, b.ok || 0), ko: Math.max(a.ko || 0, b.ko || 0) }; }); S.qstat = q; }
    if (remote.jesus && remote.jesus.days) { S.jesus = S.jesus || { days: {} }; const d = Object.assign({}, remote.jesus.days); Object.keys(S.jesus.days || {}).forEach((k) => { d[k] = Math.max(d[k] || 0, S.jesus.days[k]); }); S.jesus.days = d; }
  }

  async function download(code) {
    let r;
    try { r = await post('/backup/get', { code: (await derive(code)).token }); } catch (e) {
      if (e.status !== 404) throw e;
      r = await post('/backup/get', { code }); // sauvegarde faite avec l'ancien format (sans chiffrement)
    }
    let plain; try { plain = await open(code, r.data); } catch (e) { throw new Error('Impossible de lire la sauvegarde (mauvais code ?).'); }
    const remote = K.safeJSON(plain);
    if (!remote || typeof remote !== 'object') throw new Error('Sauvegarde invalide.');
    merge(remote); K.sanitize(S); K.save();
    return r.t;
  }

  function card() {
    if (!ok()) return '';
    const c = S.sync.code;
    return `<article class="card set">
      <div class="card-k">Mes appareils : sauvegarde</div>
      <p class="muted small">Retrouve tes favoris, notes et ta progression sur un autre téléphone ou ordinateur, ou après une réinstallation. Un code secret relie tes appareils : ne le partage pas, il donne accès à tes notes.</p>
      ${c ? `<p class="center">Mon code : <b class="sync-code" id="syncCode">${esc(fmtCode(c))}</b></p>
        <p class="muted xs center">${S.sync.last ? 'Dernier envoi : ' + new Date(S.sync.last).toLocaleString('fr-FR') : 'Pas encore envoyée'} · l’envoi se refait tout seul chaque jour.</p>
        <div class="row center"><button class="btn small" data-act="sync-up">Sauvegarder maintenant</button><button class="btn small ghost" data-act="sync-down">Récupérer</button><button class="btn small ghost danger" data-act="sync-forget">Oublier ce code</button></div>`
      : `<div class="row center"><button class="btn" data-act="sync-create">Créer mon code et sauvegarder</button></div>
        <p class="muted small center">Tu as déjà un code sur un autre appareil ?</p>
        <div class="row center"><input id="syncJoin" class="sel sync-in" placeholder="xxxx-xxxx-xxxx-xxxx" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn small" data-act="sync-join">Récupérer</button></div>`}
    </article>`;
  }

  K.act['sync-create'] = async () => { S.sync.code = newCode(); K.save(); await upload(); K.render(); };
  K.act['sync-up'] = async () => { await upload(); K.render(); };
  K.act['sync-down'] = async () => {
    if (!confirm('Fusionner la sauvegarde du serveur avec cet appareil ? Rien n’est supprimé : les favoris et notes des deux côtés sont réunis.')) return;
    try { const t = await download(S.sync.code); K.toast('Sauvegarde du ' + new Date(t).toLocaleDateString('fr-FR') + ' récupérée'); K.render(); } catch (e) { K.toast(e.message); }
  };
  K.act['sync-join'] = async () => {
    const el = document.getElementById('syncJoin'), code = fmtCode(el && el.value);
    if (code.length < 19) return K.toast('Code incomplet');
    try { await download(code); S.sync.code = code; S.sync.last = new Date().toISOString(); K.save(); K.toast('Appareil relié, données récupérées'); K.render(); } catch (e) { K.toast(e.message); }
  };
  K.act['sync-forget'] = () => { if (confirm('Oublier ce code sur cet appareil ? Ta sauvegarde reste sur le serveur tant que tu connais le code.')) { delete S.sync.code; delete S.sync.last; K.save(); K.render(); } };

  // envoi automatique discret, au plus une fois par jour
  setTimeout(() => {
    if (!S.sync.code || !navigator.onLine) return;
    if (!S.sync.last || Date.now() - new Date(S.sync.last).getTime() > 20 * 3600 * 1000) upload(true);
  }, 4000);

  O.sync = { card, upload };
})();
