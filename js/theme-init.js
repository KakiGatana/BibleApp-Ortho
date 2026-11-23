// Applique le thème avant le premier rendu (évite le flash)
  try { var s = JSON.parse(localStorage.getItem('blagovest:v1') || '{}').settings || {};
    if (s.theme === 'light' || s.theme === 'dark') document.documentElement.setAttribute('data-theme', s.theme);
    document.documentElement.setAttribute('data-lang', s.lang || 'both'); } catch (e) {}
// Anti « clickjacking » : GitHub Pages ne permet pas d'interdire l'affichage dans un cadre (en-tête X-Frame-Options),
// donc si l'appli est chargée dans le cadre d'un autre site, elle en sort ou ne s'affiche pas.
if (window.top !== window.self) {
  try { window.top.location.replace(window.self.location.href); } catch (e) { document.documentElement.style.display = 'none'; }
}
