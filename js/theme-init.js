// Applique le thème avant le premier rendu (évite le flash)
  try { var s = JSON.parse(localStorage.getItem('blagovest:v1') || '{}').settings || {};
    if (s.theme === 'light' || s.theme === 'dark') document.documentElement.setAttribute('data-theme', s.theme);
    document.documentElement.setAttribute('data-lang', s.lang || 'both');
    var P = { night: '#2f2650', leather: '#4a2f22', slate: '#2c3440', bronze: '#4a3a1c', coal: '#1c1c21' };
    var base = s.palette === 'custom' && /^#[0-9a-f]{6}$/i.test(s.custom || '') ? s.custom : P[s.palette];
    if (base) {
      var n = parseInt(base.slice(1), 16), lum = (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
      if (lum > 0.32) { var f = 0.32 / lum, c = function (v) { return ('0' + Math.round(v * f).toString(16)).slice(-2); }; base = '#' + c(n >> 16) + c((n >> 8) & 255) + c(n & 255); }
      document.documentElement.setAttribute('data-palette', s.palette); document.documentElement.style.setProperty('--base', base);
    } } catch (e) {}
// Anti « clickjacking » : GitHub Pages ne permet pas d'interdire l'affichage dans un cadre (en-tête X-Frame-Options),
// donc si l'appli est chargée dans le cadre d'un autre site, elle en sort ou ne s'affiche pas.
if (window.top !== window.self) {
  try { window.top.location.replace(window.self.location.href); } catch (e) { document.documentElement.style.display = 'none'; }
}
