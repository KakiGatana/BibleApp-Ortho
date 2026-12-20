/* Partage d'un verset en belle image (carte 1080 × 1350) */
(function () {
  const O = window.ORTHO, K = O.core;
  const { ic, esc } = K;
  const SITE = 'blagovest.ilann-jakubas.workers.dev';

  O.shareBtn = (v) =>
    `<button class="btn small ghost" data-act="share-img" data-ref="${esc(v.ref)}" data-fr="${esc(v.fr)}" data-cs="${esc(v.cs || '')}">${ic('share')}<span>Partager en image</span></button>`;

  function wrap(ctx, text, maxW) {
    const lines = []; let line = '';
    for (const w of String(text).split(/\s+/)) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
    }
    if (line) lines.push(line);
    return lines;
  }

  // réduit la taille de police jusqu'à ce que le texte tienne dans la hauteur donnée
  function fit(ctx, text, font, maxW, maxH, size, min, lh) {
    for (let s = size; s >= min; s -= 2) {
      ctx.font = font(s);
      const lines = wrap(ctx, text, maxW);
      if (lines.length * s * lh <= maxH) return { s, lines };
    }
    ctx.font = font(min);
    return { s: min, lines: wrap(ctx, text, maxW) };
  }

  async function render({ ref, fr, cs }) {
    const W = 1080, H = 1350, M = 110;
    const SERIF = '"EB Garamond", Georgia, serif', SANS = '"Inter", system-ui, sans-serif', CS = '"Ponomar Unicode TT", "EB Garamond", "Noto Serif", serif';
    try { await Promise.all(['500 60px "EB Garamond"', '600 40px "Inter"', '50px "Ponomar Unicode TT"'].map((f) => document.fonts.load(f, 'Aа'))); } catch (e) { /* polices non disponibles : repli */ }
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    // fond papier uni, filet fin
    ctx.fillStyle = '#f7f5f0'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(26,26,29,.12)'; ctx.lineWidth = 2; ctx.strokeRect(50, 50, W - 100, H - 100);

    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    // en-tête
    ctx.fillStyle = '#2b5aae'; ctx.font = `700 34px ${SANS}`;
    ctx.fillText('B L A G O V E S T', W / 2, 175);
    ctx.fillStyle = '#9c3a1e'; ctx.font = `36px ${CS}`; ctx.fillText('Благовѣстъ', W / 2, 225);

    // blocs de texte : on mesure d'abord, puis on centre l'ensemble entre l'en-tête et le pied
    const maxW = W - 2 * M, hasCs = !!cs;
    const frBox = fit(ctx, fr, (s) => `500 ${s}px ${SERIF}`, maxW, hasCs ? 470 : 640, hasCs ? 66 : 76, 30, 1.34);
    const csBox = hasCs ? fit(ctx, cs, (s) => `${s}px ${CS}`, maxW, 280, 48, 26, 1.4) : null;
    const frH = frBox.lines.length * frBox.s * 1.34, csH = csBox ? csBox.lines.length * csBox.s * 1.4 : 0;
    const total = frH + (csBox ? 60 + csH : 0) + 110; // + référence
    let y = 290 + Math.max(0, (H - 290 - 190 - total) / 2);
    ctx.fillStyle = '#1a1a1d'; ctx.font = `500 ${frBox.s}px ${SERIF}`;
    frBox.lines.forEach((l, i) => ctx.fillText(l, W / 2, y + frBox.s + i * frBox.s * 1.34));
    y += frH;
    if (csBox) {
      y += 60;
      ctx.fillStyle = '#9c3a1e'; ctx.font = `${csBox.s}px ${CS}`;
      csBox.lines.forEach((l, i) => ctx.fillText(l, W / 2, y + csBox.s + i * csBox.s * 1.4));
      y += csH;
    }
    ctx.fillStyle = '#2b5aae'; ctx.font = `600 38px ${SANS}`;
    ctx.fillText(ref, W / 2, y + 110);
    // pied
    ctx.fillStyle = 'rgba(26,26,29,.5)'; ctx.font = `400 28px ${SANS}`;
    ctx.fillText(SITE, W / 2, H - 110);
    return new Promise((res) => cv.toBlob(res, 'image/png'));
  }

  K.act['share-img'] = async (el) => {
    const v = { ref: el.dataset.ref, fr: el.dataset.fr, cs: el.dataset.cs };
    K.toast('Création de l’image…');
    try {
      const blob = await render(v);
      const file = new File([blob], 'verset-blagovest.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Blagovest', text: `« ${v.fr} » — ${v.ref}` });
        return;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'verset-blagovest.png'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      K.toast('Image enregistrée');
    } catch (e) {
      if (e && e.name === 'AbortError') return; // partage annulé
      K.toast('Impossible de créer l’image');
    }
  };
  O.shareImage = render;
})();
