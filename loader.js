// Carregador do painel: baixa a versão mais recente do GitHub Pages,
// guarda uma cópia para quando a internet cair e recarrega sozinho
// quando uma nova versão é publicada.
(function () {
  var L = window.LOCAL || {};
  var BASE = L.remote || './';
  var KEY = 'painel-cache-v1';

  function get(url) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('GET', url + (url.indexOf('?') < 0 ? '?' : '&') + '_=' + Date.now());
      x.timeout = 30000;
      x.onload = function () { x.status >= 200 && x.status < 300 ? resolve(x.responseText) : reject(new Error('HTTP ' + x.status + ' ' + url)); };
      x.onerror = function () { reject(new Error('sem conexão')); };
      x.ontimeout = function () { reject(new Error('tempo esgotado')); };
      x.send();
    });
  }

  function fetchBundle() {
    return get(BASE + 'manifest.json').then(JSON.parse).then(function (m) {
      var files = ['board.html', 'settings.json'].concat(m.css, m.js);
      return Promise.all(files.map(function (f) { return get(BASE + f + '?v=' + m.version); }))
        .then(function (texts) {
          var b = { version: m.version, manifest: m, files: {} };
          files.forEach(function (f, i) { b.files[f] = texts[i]; });
          JSON.parse(b.files['settings.json']); // valida antes de aceitar
          return b;
        });
    });
  }

  function boot(b, source) {
    window.PAINEL = { version: b.version, source: source, base: BASE };
    var settings = JSON.parse(b.files['settings.json']);
    settings.calendars = (L.calendars || []).concat(settings.publicCalendars || []);
    settings.demo = !!L.demo;
    window.CONFIG = settings;
    document.body.innerHTML = b.files['board.html'];
    b.manifest.css.forEach(function (f) {
      var s = document.createElement('style'); s.textContent = b.files[f]; document.head.appendChild(s);
    });
    b.manifest.js.forEach(function (f) {
      var s = document.createElement('script'); s.text = b.files[f]; document.body.appendChild(s);
    });
  }

  function saveCache(b) { try { localStorage.setItem(KEY, JSON.stringify(b)); } catch (e) {} }
  function loadCache() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }

  fetchBundle().then(function (b) { saveCache(b); boot(b, 'online'); }).catch(function (err) {
    var c = loadCache();
    if (c) { boot(c, 'cópia offline'); return; }
    document.body.innerHTML = '<p style="color:#ccc;font:40px sans-serif;padding:80px">Sem conexão com o painel (' +
      err.message + ').<br>Tentando de novo em 1 minuto…</p>';
    setTimeout(function () { location.reload(); }, 60000);
  });

  // Procura versão nova periodicamente
  setInterval(function () {
    get(BASE + 'manifest.json').then(JSON.parse).then(function (m) {
      if (!window.PAINEL || m.version !== window.PAINEL.version) location.reload();
    }).catch(function () {});
  }, (L.pollSeconds || 120) * 1000);
})();
