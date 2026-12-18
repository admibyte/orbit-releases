// Ersetzt in der Handy-App die PC-Brücke (preload-module.js): window.orbit kommt von der Hülle.
(() => {
  let host = null;
  try { host = window.parent !== window ? window.parent.OrbitHost : null; } catch { host = null; }
  if (!host) { location.replace(new URL('../../', location.href).href); return; }
  const mod = location.pathname.split('/').slice(-2)[0];
  window.orbit = host.bridge(mod, window);
  window.close = () => host.close(window);
  document.documentElement.classList.add('web', `p-${location.pathname.split('/').pop().replace('.html', '')}`);
  const vp = document.createElement('meta');
  vp.name = 'viewport';
  vp.content = 'width=device-width, initial-scale=1, maximum-scale=1, interactive-widget=resizes-content';
  document.head.append(vp);
})();
