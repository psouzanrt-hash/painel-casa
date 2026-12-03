(function () {
  // ============================================================
  //  Painel Casa — modos Manhã / Dia / Noite
  // ============================================================
  var DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  var DC = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var DEMO = CONFIG.demo || /[?&]demo=1/.test(location.search) || !CONFIG.calendars.length;
  var MODES = ['manha', 'dia', 'noite'], MODE_NAMES = { manha: 'Manhã', dia: 'Dia', noite: 'Noite' };
  var $ = function (id) { return document.getElementById(id); };
  var S = { events: [], calUpdated: null, calError: null, wx: null, wxError: null, mk: {}, spark: {},
    brief: null, mode: null, manual: null, manualAt: 0, card: 0, reveal: false };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hm(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function dayStart(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function fmt(n, dec) { return n.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  function dur(min) { var h = Math.floor(min / 60), m = Math.round(min % 60); return h ? h + 'h' + (m ? pad(m) : '') : m + ' min'; }
  function dayName(d) { return cap(DIAS[d.getDay()].split('-')[0]); }
  function setHTML(id, h) { var el = $(id); if (el) el.innerHTML = h; }
  function setText(id, t) { var el = $(id); if (el) el.textContent = t; }
  // Sem cortes com "…": primeiro reduz a fonte com elegância; se ainda não couber, quem chama decide mostrar menos itens.
  function over(el) { return el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1; }
  function fit(el, min) {
    if (typeof el === 'string') el = $(el);
    if (!el || !el.offsetParent) return true;
    el.style.fontSize = '';
    var fs = parseFloat(getComputedStyle(el).fontSize);
    while (over(el) && fs > min) { fs -= 1; el.style.fontSize = fs + 'px'; }
    return !over(el);
  }
  function dropUntilFits(box, itemSel, keep) {
    if (typeof box === 'string') box = $(box);
    if (!box || !box.offsetParent) return;
    var items = box.querySelectorAll(itemSel), i = items.length - 1;
    while (over(box) && i >= (keep || 0)) { var it = items[i--]; var parent = it.parentNode; parent.removeChild(it);
      if (parent !== box && parent.classList.contains('day') && !parent.querySelector('.ev')) parent.parentNode.removeChild(parent); }
  }

  // ---------- Tema ----------
  function applyTheme() {
    var t = CONFIG.theme || {}, r = document.documentElement.style;
    var map = { background: '--bg', text: '--text', muted: '--muted', dim: '--dim', line: '--line', accent: '--accent', warn: '--warn' };
    Object.keys(map).forEach(function (k) { if (t[k]) r.setProperty(map[k], t[k]); });
    if (t.font) {
      r.setProperty('--font', '"' + t.font + '", "Inter Tight", "SamsungOne", "Roboto", Arial, sans-serif');
      if (t.googleFont !== false) {
        var l = document.createElement('link'); l.rel = 'stylesheet';
        l.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(t.font) + ':wght@200;300;400;500;600;700&display=swap';
        document.head.appendChild(l);
      }
    }
    if (t.backgroundImage) {
      var d = t.backgroundDim == null ? 0.6 : t.backgroundDim;
      $('bg').style.backgroundImage = 'linear-gradient(rgba(0,0,0,' + d + '),rgba(0,0,0,' + d + ')),url("' + t.backgroundImage + '")';
    }
    if (CONFIG.banner) { setText('banner', CONFIG.banner); $('banner').className = ''; }
    var cc = CONFIG.calendarColors || {};
    CONFIG.calendars.forEach(function (c) { if (cc[c.name]) c.color = cc[c.name]; });
    var seen = {}, leg = CONFIG.calendars.filter(function (c) { return !seen[c.name] && (seen[c.name] = 1); });
    if (DEMO) leg = [{ name: 'Pessoal', color: cc.Pessoal || '#F2F0EC' }, { name: 'USP', color: cc.USP || '#CDB38B' }, { name: 'Feriados', color: cc.Feriados || '#6E7C74' }];
    setHTML('legend', leg.map(function (c) { return '<span><i class="dot" style="background:' + c.color + '"></i>' + esc(c.name) + '</span>'; }).join(''));
  }

  // ---------- TV ----------
  function keepAwake() {
    try { webapis.appcommon.setScreenSaver(webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_OFF, function () {}, function () {}); } catch (e) {}
  }
  try { tizen.tvinputdevice.registerKeyBatch(['MediaPlayPause', 'MediaPlay', 'MediaPause']); } catch (e) {}
  var mbTimer;
  function showModebar() { $('modebar').className = 'show'; clearTimeout(mbTimer); mbTimer = setTimeout(function () { $('modebar').className = ''; }, 6000); }
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode;
    if ([13, 19, 37, 38, 39, 40, 415, 10252].indexOf(k) >= 0) showModebar();
    if (k === 10009) { try { tizen.application.getCurrentApplication().exit(); } catch (err) {} }
    if (k === 10252 || k === 415 || k === 19) { setText('status', 'Atualizando…'); loadCalendars(); loadWeather(); loadMarkets(); loadSparks(); loadBrief(); } // Play/Pause: atualiza tudo
    if (k === 13) { // OK: pede um novo
      if (S.mode === 'dia') newCard();
      else if (S.mode === 'manha') { S.mWords = [newWord('pt'), newWord('en')].filter(Boolean); renderAll(); }
      else { if (!S.reveal) S.reveal = true; else { S.nWord = newWord(Math.random() < 0.5 ? 'pt' : 'en'); S.reveal = false; } restartReveal(); renderNoite(); }
    }
    if (k === 37 || k === 39) { // ◀ ▶ troca de modo
      var i = MODES.indexOf(S.mode);
      S.manual = MODES[(i + (k === 39 ? 1 : MODES.length - 1)) % MODES.length];
      S.manualAt = Date.now(); applyMode();
    }
    if (k === 38 || k === 40) { restartRotation(); advance(k === 40 ? 1 : -1); } // ▲ ▼ troca o cartão
  });

  // ---------- Modos ----------
  function autoMode() {
    var h = new Date().getHours(), m = CONFIG.modes || { manha: [5, 10], dia: [10, 21] };
    if (h >= m.manha[0] && h < m.manha[1]) return 'manha';
    if (h >= m.dia[0] && h < m.dia[1]) return 'dia';
    return 'noite';
  }
  function applyMode() {
    var auto = autoMode();
    if (S.manual && (Date.now() - S.manualAt > 60 * 60000 || S.manual === auto)) S.manual = null;
    var mode = S.manual || auto;
    if (mode !== S.mode) {
      S.mode = mode;
      MODES.forEach(function (m) { $('m-' + m).className = 'mode' + (m === mode ? ' active' : ''); });
      setTimeout(function () { try { renderAll(); } catch (e) {} }, 50);
    }
    setHTML('modebar', MODES.map(function (m) { return '<span' + (m === mode ? ' class="on"' : '') + '>' + MODE_NAMES[m] + '</span>'; }).join('') +
      '<span class="hint">' + ({ dia: '▲▼ outro cartão · OK novo', manha: 'OK novas palavras', noite: 'OK revelar · próxima palavra' }[mode]) + ' · ◀▶ modo' + (S.manual ? ' · manual por 1h' : '') + '</span>');
  }

  // ---------- Relógio ----------
  function tick() {
    var now = new Date(), c = pad(now.getHours()) + '<span class="colon">:</span>' + pad(now.getMinutes());
    ['mm-clock', 'md-clock', 'mn-clock'].forEach(function (id) { setHTML(id, c); });
    var dl = dayName(now) + ' · ' + now.getDate() + ' de ' + MESES[now.getMonth()];
    ['mm-date', 'md-date', 'mn-date'].forEach(function (id) { setText(id, dl); });
    var h = now.getHours();
    setText('mm-greet', (h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite') + (CONFIG.name ? ', ' + CONFIG.name : '') + '.');
    var n = CONFIG.night;
    var isNight = n && (n.from <= n.to ? (h >= n.from && h < n.to) : (h >= n.from || h < n.to));
    $('night').style.opacity = isNight ? n.dim : 0;
    applyMode();
  }

  // ---------- Rede ----------
  function fetchText(url, noBust) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('GET', noBust ? url : url + (url.indexOf('?') < 0 ? '?' : '&') + '_=' + Date.now());
      x.timeout = 30000;
      x.onload = function () { x.status >= 200 && x.status < 300 ? resolve(x.responseText) : reject(new Error('HTTP ' + x.status)); };
      x.onerror = function () { reject(new Error('sem conexão')); };
      x.ontimeout = function () { reject(new Error('tempo esgotado')); };
      x.send();
    });
  }

  // ============================================================
  //  AGENDA
  // ============================================================
  function loadCalendars() {
    var from = addDays(dayStart(new Date()), -7), to = addDays(dayStart(new Date()), CONFIG.lookAheadDays || 60);
    if (DEMO) { S.events = demoEvents(dayStart(new Date())); S.calUpdated = new Date(); renderAll(); return; }
    var errors = [];
    Promise.all(CONFIG.calendars.map(function (c) {
      return fetchText(c.url).then(function (t) { return parseIcs(t, from, to, c); })
        .catch(function (e) { errors.push(c.name + ': ' + e.message); return null; });
    })).then(function (lists) {
      var ok = lists.filter(function (l) { return l; });
      if (ok.length) {
        var seen = {};
        var hide = (CONFIG.hideTitles || []).map(function (p) { return new RegExp(p, 'i'); });
        S.events = [].concat.apply([], ok).filter(function (e) {
          if (hide.some(function (r) { return r.test(e.title); })) return false;
          var k = e.title.trim().toLowerCase() + '|' + e.start.getTime(); if (seen[k]) return false; return (seen[k] = true);
        }).sort(function (a, b) { return (a.start - b.start) || (b.allDay - a.allDay); });
        S.calUpdated = new Date();
      }
      S.calError = errors.length ? errors.join(' · ') : null;
      renderAll();
    });
  }
  function eventsOn(day) {
    var d1 = addDays(day, 1);
    return S.events.filter(function (e) { return e.start < d1 && e.end > day; });
  }
  function busyMinutes(day) {
    var d1 = addDays(day, 1), tot = 0;
    eventsOn(day).forEach(function (e) { if (!e.allDay) tot += (Math.min(e.end, d1) - Math.max(e.start, day)) / 60000; });
    return tot;
  }
  function freeBlocks(day, fromH, toH, after) {
    var start = new Date(day); start.setHours(fromH, 0, 0, 0);
    var end = new Date(day); end.setHours(toH, 0, 0, 0);
    if (after && after > start) start = new Date(after);
    var busy = eventsOn(day).filter(function (e) { return !e.allDay; }).sort(function (a, b) { return a.start - b.start; });
    var out = [], cur = start;
    busy.forEach(function (e) {
      if (e.start > cur) out.push({ s: new Date(cur), e: new Date(Math.min(e.start, end)) });
      if (e.end > cur) cur = new Date(e.end);
    });
    if (cur < end) out.push({ s: cur, e: end });
    return out.filter(function (b) { return b.e - b.s >= 45 * 60000; });
  }
  function period(d) { var h = d.getHours(); return h < 12 ? 'de manhã' : h < 18 ? 'à tarde' : 'à noite'; }

  function evRow(e, d0, now) {
    var past = !e.allDay && e.end <= now, live = !e.allDay && e.start <= now && e.end > now;
    var time = e.allDay ? 'dia todo' : (e.start < d0 ? 'até ' + hm(e.end) : hm(e.start));
    return '<div class="ev' + (past ? ' past' : '') + (live ? ' live' : '') + '"><span class="tm">' + time + '</span>' +
      '<i class="dot" style="background:' + (past ? 'var(--dim)' : e.color) + '"></i><span><span class="t">' + esc(e.title) + '</span>' +
      (e.location ? '<span class="loc">' + esc(e.location.split(',')[0]) + '</span>' : '') + '</span></div>';
  }
  function dayLabel(d0, today) {
    var diff = Math.round((d0 - today) / 86400000);
    if (diff === 0) return ['Hoje', ''];
    if (diff === 1) return ['Amanhã', ''];
    if (diff < 7) return [dayName(d0), ''];
    return [cap(DC[d0.getDay()]) + ', ' + d0.getDate() + ' ' + MESES[d0.getMonth()].slice(0, 3), 'em ' + diff + ' dias'];
  }

  // ============================================================
  //  CLIMA
  // ============================================================
  var WMO = { 0: ['Céu limpo', 'sun'], 1: ['Poucas nuvens', 'sun'], 2: ['Parcialmente nublado', 'part'], 3: ['Nublado', 'cloud'],
    45: ['Neblina', 'fog'], 48: ['Neblina', 'fog'], 51: ['Garoa fraca', 'rain'], 53: ['Garoa', 'rain'], 55: ['Garoa forte', 'rain'],
    61: ['Chuva fraca', 'rain'], 63: ['Chuva', 'rain'], 65: ['Chuva forte', 'rain'], 80: ['Pancadas fracas', 'rain'],
    81: ['Pancadas de chuva', 'rain'], 82: ['Pancadas fortes', 'rain'], 95: ['Tempestade', 'storm'], 96: ['Tempestade', 'storm'], 99: ['Tempestade', 'storm'] };
  function wmo(c) { return WMO[c] || ['—', 'cloud']; }
  function wwoIcon(c) {
    c = +c;
    if (c === 113) return 'sun'; if (c === 116) return 'part'; if (c === 119 || c === 122) return 'cloud';
    if ([143, 248, 260].indexOf(c) >= 0) return 'fog'; if ([200, 386, 389, 392, 395].indexOf(c) >= 0) return 'storm';
    return [176, 263, 266, 281, 284, 293, 296, 299, 302, 305, 308, 311, 314, 353, 356, 359].indexOf(c) >= 0 ? 'rain' : 'cloud';
  }
  function ymd(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function fromOpenMeteo(d) {
    var c = d.current, info = wmo(c.weather_code), days = [], hours = [], today = d.daily.time[0];
    for (var i = 1; i < d.daily.time.length; i++) days.push({ date: ymd(d.daily.time[i]), icon: wmo(d.daily.weather_code[i])[1],
      max: d.daily.temperature_2m_max[i], min: d.daily.temperature_2m_min[i], rain: d.daily.precipitation_probability_max[i] || 0 });
    d.hourly.time.forEach(function (t, i) { if (t.slice(0, 10) === today) hours.push({ h: +t.slice(11, 13), t: d.hourly.temperature_2m[i], p: d.hourly.precipitation_probability[i] || 0 }); });
    return { temp: c.temperature_2m, feels: c.apparent_temperature, desc: info[0], icon: info[1], days: days, hours: hours,
      max: d.daily.temperature_2m_max[0], min: d.daily.temperature_2m_min[0] };
  }
  function fromWttr(d) {
    var c = d.current_condition[0], days = [], hours = [];
    var desc = (c.lang_pt && c.lang_pt[0] && c.lang_pt[0].value) || (c.weatherDesc && c.weatherDesc[0].value) || '';
    (d.weather[0].hourly || []).forEach(function (x) { hours.push({ h: Math.round(+x.time / 100), t: +x.tempC, p: +x.chanceofrain || 0 }); });
    for (var i = 1; i < d.weather.length; i++) {
      var w = d.weather[i], h = w.hourly || [], rain = 0, mid = h[Math.floor(h.length / 2)] || {};
      h.forEach(function (x) { rain = Math.max(rain, +x.chanceofrain || 0); });
      days.push({ date: ymd(w.date), icon: wwoIcon(mid.weatherCode), max: +w.maxtempC, min: +w.mintempC, rain: rain });
    }
    return { temp: +c.temp_C, feels: +c.FeelsLikeC, desc: desc, icon: wwoIcon(c.weatherCode), days: days, hours: hours,
      max: +d.weather[0].maxtempC, min: +d.weather[0].mintempC };
  }
  function loadWeather() {
    var w = CONFIG.weather;
    var om = 'https://api.open-meteo.com/v1/forecast?latitude=' + w.lat + '&longitude=' + w.lon +
      '&current=temperature_2m,weather_code,apparent_temperature&hourly=temperature_2m,precipitation_probability' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=America%2FSao_Paulo&forecast_days=5';
    var wt = 'https://wttr.in/' + w.lat + ',' + w.lon + '?format=j1&lang=pt';
    fetchText(om).then(function (t) { return fromOpenMeteo(JSON.parse(t)); })
      .catch(function () { return fetchText(wt).then(function (t) { return fromWttr(JSON.parse(t)); }); })
      .then(function (n) {
        S.wx = n; S.wxError = null; renderAll();
        try { localStorage.setItem('painel-wx', JSON.stringify(n)); } catch (e) {}
      })
      .catch(function (e) {
        if (DEMO) { S.wx = demoWeather(); renderAll(); return; }
        if (!S.wx) { try { var c = JSON.parse(localStorage.getItem('painel-wx')); c.days.forEach(function (d) { d.date = new Date(d.date); }); S.wx = c; } catch (err) {} }
        S.wxError = e.message; renderAll(); setTimeout(loadWeather, 5 * 60000);
      });
  }
  var CLOUD = '<path d="M7 16a4 4 0 1 1 .7-7.94A5.5 5.5 0 0 1 18 10a3.5 3.5 0 0 1 0 7H7"/>';
  var ICONS = {
    sun: '<circle cx="12" cy="12" r="4.2" stroke="var(--accent)"/><path stroke="var(--accent)" d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    cloud: CLOUD, part: '<path stroke="var(--accent)" d="M8.5 3.5v1.2M3.9 5.4l.9.9M2.5 10h1.2M12.2 6.3a4 4 0 0 0-7 3.3"/>' + CLOUD,
    rain: CLOUD + '<path stroke="var(--accent)" d="M9 19l-1 2M13 19l-1 2M17 19l-1 2"/>',
    storm: CLOUD + '<path stroke="var(--accent)" d="M13 17l-2 3h3l-2 3"/>', fog: '<path d="M4 9h16M3 13h18M5 17h14"/>'
  };
  function icon(name, size) { return '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="none" stroke="var(--text)" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || CLOUD) + '</svg>'; }

  // ============================================================
  //  MERCADOS
  // ============================================================
  var SYMS = { USD: 'USDBRL=X', EUR: 'EURBRL=X', BTC: 'BTC-BRL', IBOV: '^BVSP', NASDAQ: '^IXIC' };
  var MK_ORDER = [['USD', 'Dólar'], ['EUR', 'Euro'], ['BTC', 'Bitcoin'], ['IBOV', 'Ibov'], ['NASDAQ', 'Nasdaq']];
  function yahoo(sym, range, interval) {
    return fetchText('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) + '?range=' + range + '&interval=' + interval)
      .then(function (t) { return JSON.parse(t).chart.result[0]; });
  }
  function loadMarkets() {
    if (DEMO) { S.mk = demoMarkets(); renderAll(); return; }
    var jobs = [
      fetchText('https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,BTC-BRL').then(function (t) {
        var d = JSON.parse(t);
        S.mk.USD = { v: fmt(+d.USDBRL.bid, 2), p: +d.USDBRL.pctChange };
        S.mk.EUR = { v: fmt(+d.EURBRL.bid, 2), p: +d.EURBRL.pctChange };
        S.mk.BTC = { v: fmt(+d.BTCBRL.bid / 1000, 0) + ' mil', p: +d.BTCBRL.pctChange };
      }),
      yahoo('^BVSP', '1d', '1d').then(function (r) { var m = r.meta; S.mk.IBOV = { v: fmt(m.regularMarketPrice / 1000, 1) + ' mil', p: pctOf(m) }; }),
      yahoo('^IXIC', '1d', '1d').then(function (r) { var m = r.meta; S.mk.NASDAQ = { v: fmt(m.regularMarketPrice, 0), p: pctOf(m) }; })
    ].map(function (p) { return p.catch(function () {}); });
    Promise.all(jobs).then(renderAll);
  }
  function pctOf(m) {
    if (m.regularMarketChangePercent != null) return m.regularMarketChangePercent;
    var prev = m.chartPreviousClose || m.previousClose; return prev ? (m.regularMarketPrice / prev - 1) * 100 : null;
  }
  function setSpark(k, c) {
    c = (c || []).filter(function (v) { return v != null && !isNaN(v); });
    if (c.length < 2) throw new Error('sem dados');
    var step = Math.max(1, Math.floor(c.length / 40)), out = [];
    for (var i = 0; i < c.length; i += step) out.push(c[i]);
    out.push(c[c.length - 1]);
    S.spark[k] = out; renderAll();
  }
  function yahooSpark(sym) { return yahoo(sym, '5d', '60m').then(function (r) { return r.indicators.quote[0].close; }); }
  function loadSparks() {
    if (DEMO) return;
    Object.keys(SYMS).forEach(function (k) {
      if (k === 'BTC') return;
      yahooSpark(SYMS[k]).then(function (c) { setSpark(k, c); }).catch(function () {});
    });
    loadBtcSpark();
  }
  // Bitcoin: o Yahoo deixou de ter BTC-BRL. Tenta várias fontes em sequência.
  function loadBtcSpark() {
    var srcs = [
      function () { return fetchText('https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=brl&days=5').then(function (t) { return JSON.parse(t).prices.map(function (p) { return p[1]; }); }); },
      function () { return fetchText('https://api.binance.com/api/v3/klines?symbol=BTCBRL&interval=1h&limit=120', true).then(function (t) { return JSON.parse(t).map(function (k) { return +k[4]; }); }); },
      function () { return fetchText('https://economia.awesomeapi.com.br/json/daily/BTC-BRL/7').then(function (t) { return JSON.parse(t).map(function (d) { return +d.bid; }).reverse(); }); },
      function () { return yahooSpark('BTC-USD'); }
    ];
    (function next(i) {
      if (i >= srcs.length) { setTimeout(loadBtcSpark, 2 * 60000); return; } // nenhuma respondeu: tenta de novo em 2 min
      srcs[i]().then(function (c) { setSpark('BTC', c); }).catch(function () { next(i + 1); });
    })(0);
  }
  function spark(vals, w, h, color) {
    if (!vals || vals.length < 2) return '<svg width="' + w + '" height="' + h + '"></svg>';
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), rg = mx - mn || 1;
    var pts = vals.map(function (v, i) { return (i / (vals.length - 1) * w).toFixed(1) + ',' + (h - 2 - (v - mn) / rg * (h - 4)).toFixed(1); }).join(' ');
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><polyline points="' + pts + '" fill="none" stroke="' + color + '" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  }
  function pctTxt(p) { return p == null || isNaN(p) ? '—' : (p > 0 ? '+' : '') + fmt(p, 2) + '%'; }
  function pctCls(p) { return p > 0.005 ? 'up' : p < -0.005 ? 'down' : ''; }

  // ============================================================
  //  BRIEFING (gerado todo dia às 6h)
  // ============================================================
  function loadBrief() {
    var base = (window.PAINEL && PAINEL.base) || './';
    fetchText(base + 'briefing.json').then(function (t) { S.brief = JSON.parse(t); renderAll(); }).catch(function () {});
    fetchText(base + 'bank.json').then(function (t) { S.bank = JSON.parse(t); daySet(); }).catch(function () {});
  }
  // Palavras e citações do dia: um conjunto fixo por dia, e nada volta antes de GAP_DAYS.
  // O histórico fica no localStorage da TV (sobrevive a reinícios do app).
  var HIST_KEY = 'painel-hist-v1', DAY_KEY = 'painel-day-v1', GAP_DAYS = 14, PER_DAY = { pt: 6, en: 6, q: 4 };
  function lsGet(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return S['_' + k] || d; } }
  function lsSet(k, v) { S['_' + k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function dayNum() { var d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }
  function wKey(w) { return 'w:' + w.word.toLowerCase(); }
  function qKey(q) { return 'q:' + q.text; }
  function drawFresh(list, keyFn) {
    if (!list.length) return null;
    var hist = lsGet(HIST_KEY, {}), today = dayNum();
    var ok = list.filter(function (x) { var h = hist[keyFn(x)]; return h == null || today - h >= GAP_DAYS; });
    if (!ok.length) ok = list.slice().sort(function (a, b) { return (hist[keyFn(a)] || 0) - (hist[keyFn(b)] || 0); }).slice(0, Math.max(1, Math.ceil(list.length / 4)));
    var it = ok[Math.floor(Math.random() * ok.length)];
    hist[keyFn(it)] = today; lsSet(HIST_KEY, hist);
    return it;
  }
  function bankWords(lang) { return ((S.bank && S.bank.words) || []).filter(function (w) { return w.lang === lang; }); }
  function bankQuotes() { return (S.bank && S.bank.quotes) || []; }
  function daySet() {
    var d = lsGet(DAY_KEY, null), today = dayNum();
    if (!S.bank || !S.bank.words) return d || { day: today, pt: [], en: [], q: [], idx: { pt: 0, en: 0, q: 0 } };
    if (!d || d.day !== today || !d.pt.length) {
      // as palavras do briefing de hoje também entram no histórico, para não reaparecerem logo
      var hist = lsGet(HIST_KEY, {});
      ((S.brief && S.brief.words) || []).forEach(function (w) { hist[wKey(w)] = today; }); lsSet(HIST_KEY, hist);
      d = { day: today, pt: [], en: [], q: [], idx: { pt: 0, en: 0, q: 0 } };
      ['pt', 'en'].forEach(function (l) { for (var n = 0; n < PER_DAY[l]; n++) { var w = drawFresh(bankWords(l).filter(function (x) { return d[l].indexOf(x.word) < 0; }), wKey); if (w) d[l].push(w.word); } });
      for (var n = 0; n < PER_DAY.q; n++) { var q = drawFresh(bankQuotes().filter(function (x) { return d.q.indexOf(x.text) < 0; }), qKey); if (q) d.q.push(q.text); }
      lsSet(DAY_KEY, d);
    }
    return d;
  }
  function findWord(word) { var l = (S.bank && S.bank.words) || []; for (var i = 0; i < l.length; i++) if (l[i].word === word) return l[i]; return null; }
  function findQuote(t) { var l = bankQuotes(); for (var i = 0; i < l.length; i++) if (l[i].text === t) return l[i]; return null; }
  // próximo item do conjunto do dia (gira dentro dele)
  function dayNext(kind) {
    var d = daySet(), arr = d[kind]; if (!arr || !arr.length) return null;
    var it = arr[d.idx[kind] % arr.length]; d.idx[kind] = (d.idx[kind] + 1) % arr.length; lsSet(DAY_KEY, d);
    return kind === 'q' ? findQuote(it) : findWord(it);
  }
  function randWord(lang) { return dayNext(lang); }
  function randQuote() { return dayNext('q'); }
  // OK no controle: traz algo inédito (respeitando os 14 dias) e soma ao conjunto do dia
  function newWord(lang) { var d = daySet(), w = drawFresh(bankWords(lang).filter(function (x) { return d[lang].indexOf(x.word) < 0; }), wKey); if (w) { d[lang].push(w.word); d.idx[lang] = 0; lsSet(DAY_KEY, d); } return w; }
  function newQuote() { var d = daySet(), q = drawFresh(bankQuotes().filter(function (x) { return d.q.indexOf(x.text) < 0; }), qKey); if (q) { d.q.push(q.text); lsSet(DAY_KEY, d); } return q; }
  // variação de frases: muda a cada dia, estável durante o dia
  function hashStr(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
  function V(key, arr) { var d = new Date(); return arr[hashStr(d.toDateString() + key) % arr.length]; }
  function pickRandom(list, notIn) {
    var c = list.filter(function (x) { return notIn.indexOf(x) < 0; });
    if (!c.length) c = list;
    return c.length ? c[Math.floor(Math.random() * c.length)] : null;
  }

  // ============================================================
  //  INSIGHTS calculados a partir da agenda, clima e mercado
  // ============================================================
  function localInsights() {
    var now = new Date(), today = dayStart(now), out = [];
    function add(scope, title, body) { out.push({ scope: scope, title: title, body: body }); }
    var isTest = function (e) { return /prova|p\d\b|entrega|prazo|deadline|exame|apresenta|substitutiva|recupera/i.test(e.title); };
    // ---- HOJE
    var fb = freeBlocks(today, 8, 22, now).sort(function (a, b) { return (b.e - b.s) - (a.e - a.s); })[0];
    if (fb) { var a1 = hm(fb.s), a2 = hm(fb.e), dd1 = dur((fb.e - fb.s) / 60000);
      add('hoje', V('fb-t', ['Você tem ' + dd1 + ' livres ' + period(fb.s) + '.', dd1 + ' sem nada marcado ' + period(fb.s) + '.', 'Janela de ' + dd1 + ' ' + period(fb.s) + '.']),
        V('fb-b', ['Entre ' + a1 + ' e ' + a2 + '. Um bom bloco para foco profundo — estudo, leitura ou o que está adiado.',
          'De ' + a1 + ' a ' + a2 + '. Que tal atacar a tarefa mais difícil da semana?',
          'Das ' + a1 + ' às ' + a2 + '. Silencie as notificações e use para algo que exige concentração.',
          'Entre ' + a1 + ' e ' + a2 + '. Ótimo para revisar a matéria ou avançar um projeto pessoal.',
          'De ' + a1 + ' a ' + a2 + '. Escolha uma única prioridade e proteja esse tempo.'])); }
    var tEv = eventsOn(today).filter(function (e) { return !e.allDay; }), left = tEv.filter(function (e) { return e.end > now; });
    if (tEv.length) add('hoje', left.length ? (left.length === 1 ? 'Falta 1 compromisso hoje.' : 'Faltam ' + left.length + ' compromissos hoje.') : 'Agenda de hoje concluída.',
      left.length ? 'O último termina às ' + hm(left[left.length - 1].end) + '. ' + (left.length > 2 ? V('lf2', ['Reserve 10 minutos entre eles para respirar.', 'Deixe margem para deslocamentos e imprevistos.', 'Vá um de cada vez — sem olhar para o próximo antes da hora.']) : V('lf1', ['Dá para fechar o dia com folga.', 'Sobra tempo para algo que você vem adiando.', 'Um dia leve: aproveite para descansar de verdade.']))
        : V('lf0', ['Bom momento para revisar o dia e preparar amanhã.', 'Três minutos anotando o que funcionou hoje valem muito.', 'Desligue o modo trabalho — amanhã começa melhor assim.']));
    if (S.wx && S.wx.hours) {
      var rain = S.wx.hours.filter(function (x) { return x.h >= now.getHours(); }).sort(function (a, b) { return b.p - a.p; })[0];
      if (rain && rain.p >= 50) add('hoje', 'Leve guarda-chuva.', rain.p + '% de chance de chuva por volta das ' + rain.h + 'h.');
    }
    var mv = MK_ORDER.map(function (o) { return { n: o[1], p: S.mk[o[0]] && S.mk[o[0]].p }; }).filter(function (x) { return x.p != null && Math.abs(x.p) >= 1.5; })
      .sort(function (a, b) { return Math.abs(b.p) - Math.abs(a.p); })[0];
    if (mv) add('hoje', mv.n + (mv.p > 0 ? ' sobe ' : ' cai ') + fmt(Math.abs(mv.p), 1) + '% hoje.', 'O maior movimento entre os ativos que você acompanha.');
    // ---- SEMANA (próximos 7 dias)
    var best = null, total = 0, freeDays = [];
    for (var i = 0; i < 7; i++) { var d = addDays(today, i), m = busyMinutes(d); total += m; if (!best || m > best.m) best = { d: d, m: m }; if (i > 0 && !m) freeDays.push(d); }
    if (best && best.m >= 180) add('semana', (best.d.getTime() === today.getTime() ? 'Hoje' : dayName(best.d)) + ' é o dia mais cheio da semana.', dur(best.m) + ' em compromissos. ' + (best.d > today ? V('bd1', ['Vale adiantar o que puder antes.', 'Prepare na véspera o que der para preparar.', 'Durma cedo na noite anterior.']) : V('bd0', ['Proteja intervalos curtos entre um e outro.', 'Hidrate-se e coma bem entre os compromissos.', 'Priorize o essencial e deixe o resto para amanhã.'])));
    if (total) add('semana', dur(total) + ' de compromissos nos próximos 7 dias.', freeDays.length ? 'Dias livres: ' + freeDays.map(function (d) { return dayName(d).toLowerCase(); }).join(', ') + '. ' + V('fd1', ['Bons para projetos longos.', 'Reserve um deles para descansar de verdade.', 'Ótimos para estudar com calma.']) : V('fd0', ['Nenhum dia totalmente livre — escolha um bloco fixo para descanso.', 'Semana cheia: defina hoje as 3 prioridades dela.', 'Sem folga na semana — cuide do sono para manter o ritmo.']));
    var wkTests = S.events.filter(function (e) { return e.start > now && e.start < addDays(today, 7) && isTest(e); });
    if (wkTests.length) add('semana', wkTests.length + (wkTests.length === 1 ? ' avaliação ou entrega' : ' avaliações ou entregas') + ' nesta semana.', wkTests.slice(0, 3).map(function (e) { return e.title + ' (' + DC[e.start.getDay()] + ')'; }).join(' · '));
    // ---- MÊS
    var mStart = new Date(today.getFullYear(), today.getMonth(), 1), mEnd = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    if (mEnd - today < 5 * 86400000) { mStart = mEnd; mEnd = new Date(today.getFullYear(), today.getMonth() + 2, 1); }
    var mName = MESES[mStart.getMonth()], mEv = S.events.filter(function (e) { return e.start >= Math.max(mStart, today) && e.start < mEnd; });
    var mTests = mEv.filter(isTest), hol = mEv.filter(function (e) { return e.allDay && /feriado/i.test(e.calendar || '') || /feriado/i.test(e.title); });
    if (mTests.length) add('mês', mTests.length + (mTests.length === 1 ? ' prova ou entrega' : ' provas ou entregas') + ' em ' + mName + '.', 'A próxima: ' + mTests[0].title + ', ' + DC[mTests[0].start.getDay()] + ' ' + mTests[0].start.getDate() + '/' + pad(mTests[0].start.getMonth() + 1) + '.');
    var daysLeft = Math.round((mEnd - today) / 86400000);
    if (mEv.length) add('mês', daysLeft + ' dias até o fim de ' + mName + '.', mEv.filter(function (e) { return !e.allDay; }).length + ' compromissos marcados até lá. ' + (hol.length ? 'Feriados: ' + hol.slice(0, 2).map(function (e) { return e.start.getDate() + '/' + pad(e.start.getMonth() + 1); }).join(', ') + '.' : ''));
    var dl = S.events.filter(function (e) { return e.start > now && e.start < addDays(today, 30) && isTest(e); })[0];
    if (dl) { var dd = Math.round((dayStart(dl.start) - today) / 86400000); add(dd < 7 ? 'semana' : 'mês', dl.title + (dd === 0 ? ' é hoje.' : dd === 1 ? ' é amanhã.' : ' em ' + dd + ' dias.'), 'Prazo à vista: ' + dayName(dl.start).toLowerCase() + ', ' + dl.start.getDate() + ' de ' + MESES[dl.start.getMonth()] + '.'); }
    return out;
  }

  // ============================================================
  //  RENDER — MANHÃ
  // ============================================================
  function renderManha() {
    var now = new Date(), today = dayStart(now), H0 = 7, H1 = 23, span = (H1 - H0) * 60;
    function x(d) { return Math.max(0, Math.min(100, ((d.getHours() * 60 + d.getMinutes()) - H0 * 60) / span * 100)); }
    var evs = eventsOn(today).filter(function (e) { return !e.allDay; }), html = '<div class="tl-axis"></div>', lanes = [];
    var fbs = freeBlocks(today, 8, 22);
    fbs.filter(function (b) { return b.e - b.s >= 90 * 60000; }).forEach(function (b) {
      html += '<div class="tl-free" data-short="Livre" style="left:' + x(b.s) + '%;width:' + (x(b.e) - x(b.s)) + '%">Livre · ' + hm(b.s) + ' – ' + hm(b.e) + '</div>';
    });
    evs.forEach(function (e) {
      var lane = 0; while (lanes[lane] && lanes[lane] > e.start) lane++; lanes[lane] = e.end;
      var top = lane ? 76 : 28, s = e.start < today ? today : e.start;
      html += '<div class="tl-ev' + (e.end <= now ? ' past' : '') + '" data-short="' + esc(e.title.split(/[\s·:—-]+/)[0]) + '" style="left:' + x(s) + '%;width:' + Math.max(2.5, x(e.end) - x(s)) + '%;top:' + top + 'px;' + (lane ? 'height:30px;padding:5px 10px;font-size:15px;' : '') + 'background:' + e.color + '">' + esc(e.title) + '</div>';
    });
    if (now.getHours() >= H0 && now.getHours() < H1) html += '<div class="tl-now" style="left:' + x(now) + '%"><span>AGORA</span></div>';
    html += '<div class="tl-hours">';
    for (var h = H0; h <= H1; h += 2) html += '<span style="left:' + ((h - H0) / (H1 - H0) * 100) + '%">' + pad(h) + 'h</span>';
    setHTML('mm-timeline', html + '</div>');
    var big = freeBlocks(today, 8, 22, now).sort(function (a, b) { return (b.e - b.s) - (a.e - a.s); })[0];
    setText('mm-free', !evs.length ? 'Dia livre · nada marcado' : big ? dur((big.e - big.s) / 60000) + ' livres ' + period(big.s) + ' · bom bloco para foco' : 'Dia cheio · priorize o essencial');

    var w = S.wx;
    if (w) {
      setText('mm-temp', Math.round(w.temp) + '°');
      setText('mm-range', 'máx ' + Math.round(w.max) + '° · mín ' + Math.round(w.min) + '° · ' + w.desc.toLowerCase());
      var hrs = (w.hours || []).filter(function (x) { return x.h >= 6; });
      if (hrs.length > 1) {
        var W = 560, Hh = 130, ts = hrs.map(function (x) { return x.t; }), mn = Math.min.apply(null, ts) - 1, mx = Math.max.apply(null, ts) + 1;
        var hx = function (hh) { return (hh - 6) / 17 * W; }, ty = function (t) { return 96 - (t - mn) / (mx - mn) * 80; };
        var svg = '<svg width="' + W + '" height="' + Hh + '" viewBox="0 0 ' + W + ' ' + Hh + '" fill="none" aria-hidden="true">';
        hrs.forEach(function (p) { if (p.p >= 20) svg += '<rect x="' + (hx(p.h) - 9) + '" y="' + (104 - p.p / 100 * 40) + '" width="18" height="' + (p.p / 100 * 40) + '" rx="3" fill="var(--rain)" opacity="0.25"/>'; });
        svg += '<polyline points="' + hrs.map(function (p) { return hx(p.h).toFixed(1) + ',' + ty(p.t).toFixed(1); }).join(' ') + '" stroke="var(--text)" stroke-width="2" stroke-linejoin="round"/>';
        var nh = now.getHours() + now.getMinutes() / 60, cur = hrs.filter(function (p) { return p.h <= nh; }).pop();
        if (cur && nh <= 23) svg += '<circle cx="' + hx(nh) + '" cy="' + ty(cur.t) + '" r="5" fill="var(--warn)"/>';
        [6, 10, 14, 18, 22].forEach(function (hh) { svg += '<text x="' + hx(hh) + '" y="126" fill="var(--dim)" font-size="14" font-family="inherit" text-anchor="' + (hh === 6 ? 'start' : hh === 22 ? 'end' : 'middle') + '">' + hh + 'h</text>'; });
        setHTML('mm-tchart', svg + '</svg>');
      }
      var rain = (w.hours || []).filter(function (x) { return x.h >= now.getHours(); }).sort(function (a, b) { return b.p - a.p; })[0];
      setText('mm-tip', rain && rain.p >= 40 ? 'Leve guarda-chuva · ' + rain.p + '% de chuva por volta das ' + rain.h + 'h' : 'Sem chuva relevante prevista para hoje');
    }

    setHTML('mm-markets', MK_ORDER.map(function (o) {
      var m = S.mk[o[0]], p = m ? m.p : null, col = p > 0 ? 'var(--up)' : p < 0 ? 'var(--down)' : 'var(--muted)';
      return '<div class="mkr"><span class="n">' + o[1] + '</span>' + spark(S.spark[o[0]], 140, 30, col) + '<span class="v">' + (m ? m.v : '—') + '</span><span class="c ' + pctCls(p) + '">' + pctTxt(p) + '</span></div>';
    }).join(''));

    var b = S.brief;
    setHTML('mm-news', b && b.news && b.news.length ? b.news.slice(0, 3).map(function (n) { return '<div class="news"><b>' + esc(n.source) + '</b><span>' + esc(n.title) + '</span></div>'; }).join('')
      : '<div class="news"><span class="muted">As manchetes do dia chegam às 6h.</span></div>');
    var mw = S.mWords || (b && b.words) || [];
    setHTML('mm-words', mw.length ? mw.slice(0, 2).map(function (wd) {
      return '<div class="word"><small>' + (wd.lang || '').toUpperCase() + '</small><b>' + esc(wd.word) + '</b><span>' + esc(wd.meaning) + '</span></div>';
    }).join('') : '');
  }

  // ============================================================
  //  RENDER — DIA
  // ============================================================
  function wordItem(w) { return { type: 'word-' + (w.lang || 'pt'), kind: w.lang === 'en' ? 'Vocabulário · inglês' : 'Vocabulário · português', title: w.word + (w.class ? '  ·  ' + w.class : ''), body: w.meaning + (w.example ? ' — “' + w.example + '”' : '') }; }
  function quoteItem(q) { return { type: 'quote', kind: 'Para pensar', title: '“' + q.text + '”', body: '— ' + q.author }; }
  function insightItem(i) { return { type: 'insight', scope: i.scope || 'hoje', kind: 'Insight · ' + (i.scope || 'hoje'), title: i.title, body: i.body }; }
  function cardItems() {
    var b = S.brief || {}, ins = [], other = [];
    localInsights().forEach(function (i) { ins.push(insightItem(i)); });
    (b.insights || []).forEach(function (i) { ins.push(insightItem({ scope: 'hoje', title: i.title, body: i.body })); });
    if (S.weekCard) other.push(S.weekCard);
    (b.words || []).forEach(function (w) { other.push(wordItem(w)); });
    (b.news || []).forEach(function (n) { other.push({ type: 'news', kind: 'Notícia · ' + n.source, title: n.title, body: n.summary || '' }); });
    // espaços que sorteiam um item novo do banco a cada vez que aparecem
    var dyn = [{ type: 'word-pt', dyn: true }, { type: 'quote', dyn: true }, { type: 'word-en', dyn: true }, { type: 'word-pt', dyn: true }, { type: 'quote', dyn: true }, { type: 'word-en', dyn: true }];
    other = other.concat(dyn);
    var items = [], i = 0, j = 0;
    while (i < ins.length || j < other.length) { if (i < ins.length) items.push(ins[i++]); if (j < other.length) items.push(other[j++]); if (j < other.length) items.push(other[j++]); }
    return items;
  }
  function resolveDyn(it) {
    if (!it || !it.dyn) return it;
    if (it.type === 'quote') { var q = randQuote(); return q ? quoteItem(q) : null; }
    var w = randWord(it.type.slice(5)); return w ? wordItem(w) : null;
  }
  function advance(step) {
    var items = cardItems(); if (!items.length) return;
    S.override = null; S.card += step;
    for (var t = 0; t < items.length; t++) { // pula espaços que não conseguem gerar item
      var it = resolveDyn(items[((S.card % items.length) + items.length) % items.length]);
      if (it) { S.current = it; break; }
      S.card += step || 1;
    }
    renderCard();
  }
  // OK no controle: pede um novo cartão do mesmo tipo
  function newCard() {
    var items = cardItems(); if (!items.length) return;
    var cur = S.override || S.current || items[0];
    var bank = S.bank || { words: [], quotes: [] }, next = null, seenT = S.seen || (S.seen = []);
    if (cur.type === 'word-pt' || cur.type === 'word-en') {
      var w = newWord(cur.type.slice(5)); if (w) next = wordItem(w);
    } else if (cur.type === 'quote') {
      var q = newQuote(); if (q) next = quoteItem(q);
    } else if (cur.type === 'news') {
      var ns = items.filter(function (x) { return x.type === 'news' && x.title !== cur.title; }); next = pickRandom(ns, []);
    } else { // insight ou semana: alterna hoje → semana → mês
      var order = ['hoje', 'semana', 'mês'], sc = cur.scope || (cur.type === 'week' ? 'semana' : 'hoje');
      var ins = items.filter(function (x) { return x.type === 'insight' && x.title !== cur.title; });
      for (var k = 1; k <= 3 && !next; k++) { var want = order[(order.indexOf(sc) + k) % 3]; next = pickRandom(ins.filter(function (x) { return x.scope === want; }), []); }
      if (!next) next = pickRandom(ins, []);
    }
    if (!next) { restartRotation(); advance(1); return; }
    S.override = next; restartRotation(); renderCard();
  }
  function renderCard() {
    var items = cardItems();
    if (!items.length && !S.override) { $('md-card').style.visibility = 'hidden'; return; }
    $('md-card').style.visibility = 'visible';
    if (!S.current) { var first = resolveDyn(items[0]); S.current = first; }
    var i = items.length ? ((S.card % items.length) + items.length) % items.length : 0, it = S.override || S.current;
    if (!it) return;
    setText('md-card-kind', it.kind); setText('md-card-title', it.title);
    var body = $('md-card-body'); body.style.fontSize = '';
    if (it.html) { body.className = 'muted md-card-body chart'; body.innerHTML = it.html; } else { body.className = 'muted md-card-body'; body.textContent = it.body; }
    var dots = '', n = Math.min(items.length, 12);
    for (var k = 0; k < n; k++) dots += '<i' + (!S.override && k === i % n ? ' class="on"' : '') + '></i>';
    setHTML('md-card-dots', dots);
    fit('md-card-title', 28); if (!it.html) fit('md-card-body', 18);
  }
  function renderDia() {
    var now = new Date(), today = dayStart(now), tomorrow = addDays(today, 1), w = S.wx;
    setText('md-wx', w ? Math.round(w.temp) + '° · ' + w.desc.toLowerCase() : '');
    var up = S.events.filter(function (e) { return !e.allDay && e.end > now; })[0];
    if (up) {
      var mins = Math.round((up.start - now) / 60000), when;
      if (mins <= 0) when = 'Agora';
      else if (mins < 60) when = 'Próximo · em ' + mins + ' min';
      else if (up.start < tomorrow) when = 'Próximo · em ' + dur(mins);
      else if (up.start < addDays(today, 2)) when = 'Próximo · amanhã';
      else when = 'Próximo · ' + dayName(up.start).toLowerCase() + ', ' + up.start.getDate() + ' ' + MESES[up.start.getMonth()].slice(0, 3);
      setText('md-next-when', when); setText('md-next-title', up.title);
      setText('md-next-sub', hm(up.start) + ' – ' + hm(up.end) + (up.location ? ' · ' + up.location.split(',')[0] : ''));
      $('md-next').className = mins <= 15 ? 'soon' : '';
    } else $('md-next').className = 'hidden';
    renderCard();
    setHTML('md-markets', MK_ORDER.map(function (o) {
      var m = S.mk[o[0]]; return '<div class="mk"><span class="n">' + o[1] + '</span><span class="v">' + (m ? m.v : '—') + '<small class="' + pctCls(m && m.p) + '">' + pctTxt(m && m.p) + '</small></span></div>';
    }).join(''));

    // agenda: hoje + próximos
    var todayEvs = eventsOn(today);
    var html = '<div class="day"><div class="day-h"><b>Hoje</b><small>' + today.getDate() + ' ' + MESES[today.getMonth()].slice(0, 3) + '</small></div>' +
      (todayEvs.length ? todayEvs.map(function (e) { return evRow(e, today, now); }).join('') : '<div class="ev empty">Nada marcado hoje</div>') + '</div>';
    var next = S.events.filter(function (e) { return e.start >= tomorrow; }).slice(0, CONFIG.maxUpcoming || 10), groups = [];
    next.forEach(function (e) { var d0 = dayStart(e.start), g = groups[groups.length - 1]; if (!g || g.day.getTime() !== d0.getTime()) groups.push(g = { day: d0, evs: [] }); g.evs.push(e); });
    groups.slice(0, CONFIG.diaDays || 2).forEach(function (g) {
      var l = dayLabel(g.day, today);
      html += '<div class="day"><div class="day-h"><b>' + l[0] + '</b><small>' + (l[1] || g.day.getDate() + ' ' + MESES[g.day.getMonth()].slice(0, 3)) + '</small></div>' + g.evs.map(function (e) { return evRow(e, g.day, now); }).join('') + '</div>';
    });
    setHTML('md-agenda', html);

    // semana (seg–dom)
    var mon = addDays(today, -((today.getDay() + 6) % 7)), mins = [], tot = 0;
    for (var i = 0; i < 7; i++) { var m = busyMinutes(addDays(mon, i)); mins.push(m); tot += m; }
    var mx = Math.max.apply(null, mins.concat([240])), top = mins.indexOf(Math.max.apply(null, mins)), ti = (today.getDay() + 6) % 7;
    var bars = mins.map(function (m, i) {
      var h = m ? Math.max(8, m / mx * 84) : 3, cls = i === top && m ? 'top' : i === ti ? 'today' : '';
      return '<div class="wk"><em' + (cls === 'top' ? ' class="accent"' : '') + '>' + (m ? dur(m) : '') + '</em><i class="' + cls + '" style="height:' + h + 'px"></i><b class="' + (i === ti ? 'today' : '') + '">' + DC[(i + 1) % 7].toUpperCase() + '</b></div>';
    }).join('');
    S.weekCard = tot ? { type: 'week', scope: 'semana', kind: 'Sua semana', title: dur(tot) + ' de compromissos nesta semana.', html: '<div class="wkcard">' + bars + '</div>' } : null;
  }

  // ============================================================
  //  RENDER — NOITE
  // ============================================================
  function renderNoite() {
    var now = new Date(), today = dayStart(now), tom = now.getHours() < 5 ? today : addDays(today, 1);
    var tevs = eventsOn(tom), timed = tevs.filter(function (e) { return !e.allDay && e.start >= tom; });
    var first = timed[0], last = timed[timed.length - 1];
    if (first) {
      var wake = new Date(first.start - (CONFIG.wakeBufferMin || 75) * 60000);
      setText('mn-tlabel', 'Amanhã começa às ' + hm(first.start));
      setText('mn-ttitle', first.title + (first.location ? ' · ' + first.location.split(',')[0] : ''));
      setText('mn-tsub', 'Para chegar com calma, acorde por volta de ' + hm(wake) + '.');
    } else {
      setText('mn-tlabel', 'Amanhã');
      setText('mn-ttitle', tevs.length ? tevs[0].title : 'Dia livre.');
      setText('mn-tsub', tevs.length ? 'Sem horário marcado.' : 'Nada na agenda — bom dia para avançar no que importa.');
    }
    var st = ['<span><b>' + tevs.length + '</b> ' + (tevs.length === 1 ? 'compromisso' : 'compromissos') + '</span>'];
    if (last) st.push('<span>livre a partir das <b>' + hm(last.end) + '</b></span>');
    var wd = S.wx && S.wx.days && S.wx.days[0];
    if (wd) st.push('<span>' + Math.round(wd.max) + '° / ' + Math.round(wd.min) + '°' + (wd.rain >= 50 ? ' · <span style="color:var(--rain)">chuva ' + wd.rain + '%</span>' : '') + '</span>');
    setHTML('mn-tstats', st.join(''));

    var bm = busyMinutes(today), done = eventsOn(today).filter(function (e) { return !e.allDay && e.end <= now; }).length;
    var mv = MK_ORDER.map(function (o) { return { n: o[1], p: S.mk[o[0]] && S.mk[o[0]].p }; }).filter(function (x) { return x.p != null; })
      .sort(function (a, b) { return Math.abs(b.p) - Math.abs(a.p); })[0];
    setHTML('mn-nums', '<div><b>' + (bm ? dur(bm) : '0h') + '</b><span>em compromissos</span></div><div><b>' + done + '</b><span>' + (done === 1 ? 'evento concluído' : 'eventos concluídos') + '</span></div>' +
      (mv ? '<div><b class="' + pctCls(mv.p) + '">' + pctTxt(mv.p) + '</b><span>' + mv.n.toLowerCase() + ' no dia</span></div>' : ''));

    var b = S.brief || {}, rv = S.nWord || (b.review && b.review[0]) || (b.words && b.words[0]);
    if (rv) {
      var day = b.vocabDay || 1, bars = '';
      for (var i = 0; i < 14; i++) bars += '<i' + (i >= 14 - Math.min(day, 14) ? ' class="on"' : '') + '></i>';
      setHTML('mn-review', '<div class="row-between"><span class="label sm">Revisão · ' + (rv.lang === 'en' ? 'inglês' : 'português') + '</span><span class="accent" style="font-size:18px">dia ' + day + ' do vocabulário</span></div>' +
        '<div class="w">' + esc(rv.word) + '</div><div class="muted" style="font-size:22px">' + (S.reveal ? 'Significado:' : 'Lembra o significado? A resposta aparece em instantes.') + '</div>' +
        '<div class="ans" style="opacity:' + (S.reveal ? 1 : 0) + '">' + esc(rv.meaning) + '</div>' +
        (rv.example ? '<div class="ex" style="opacity:' + (S.reveal ? 1 : 0) + '">“' + esc(rv.example) + '”</div>' : '') + '<div class="streak">' + bars + '</div>');
      $('mn-review').style.display = '';
    } else $('mn-review').style.display = 'none';
    setHTML('mn-quote', b.quote ? '<div class="label sm">Para pensar</div><div class="q">“' + esc(b.quote.text) + '”</div><div class="a">— ' + esc(b.quote.author) + '</div>' : '');
  }

  // ============================================================
  function renderStatus() {
    var p = []; // só aparece algo aqui se houver problema
    if (window.PAINEL && PAINEL.source !== 'online') p.push('sem conexão · mostrando a última versão salva');
    if (S.calError) p.push('⚠ ' + S.calError);
    if (S.wxError && !DEMO) p.push('⚠ clima: ' + S.wxError);
    setText('status', p.join('   ·   '));
  }
  function fitLabels() {
    // rótulos da linha do tempo: reduz; se não couber, versão curta; se nem assim, sem texto (o compromisso está na agenda)
    Array.prototype.forEach.call(document.querySelectorAll('.tl-ev, .tl-free'), function (el) {
      if (fit(el, 13)) return;
      if (el.dataset.short) { el.textContent = el.dataset.short; el.style.fontSize = ''; if (fit(el, 13)) return; }
      el.textContent = '';
    });
  }
  function fitAll() {
    var m = S.mode;
    {
      fitLabels();
      Array.prototype.forEach.call(document.querySelectorAll('#mm-news .news span'), function (el) { fit(el, 19); });
      dropUntilFits('mm-news', '.news', 1);
      fit('mm-free', 19);
    }
    {
      fit('md-next-title', 32); fit('md-card-title', 28); fit('md-card-body', 18);
      Array.prototype.forEach.call(document.querySelectorAll('#md-agenda .ev .t'), function (el) { fit(el, 22); });
      dropUntilFits('md-agenda', '.ev', 1);
    }
    { fit('mn-ttitle', 32); fit('mn-tsub', 20); }
  }
  function renderAll() {
    try { renderManha(); } catch (e) { console.log('manha', e); }
    try { renderDia(); } catch (e) { console.log('dia', e); }
    try { renderNoite(); } catch (e) { console.log('noite', e); }
    renderStatus();
    try { fitAll(); } catch (e) { console.log('fit', e); }
  }

  // ---------- Demonstração ----------
  function demoEvents(base) {
    var B = '#F2F0EC', O = '#CDB38B', G = '#6E7C74';
    function at(d, h, m, du, t, loc, c) { var s = addDays(base, d); s.setHours(h, m, 0, 0); return { title: t, location: loc, start: s, end: new Date(s.getTime() + du * 60000), allDay: false, color: c }; }
    var list = [at(0, 7, 30, 100, 'Aula', 'Faculdade', O), at(0, 12, 0, 60, 'Almoço', '', B), at(0, 19, 0, 60, 'Academia', '', B),
      at(1, 9, 0, 90, 'Entrevista', 'Escritório', B), at(1, 14, 0, 120, 'Aula', 'Faculdade', O), at(2, 8, 0, 240, 'Aulas', 'Faculdade', O),
      at(2, 14, 0, 180, 'Reunião de projeto', 'Google Meet', B), at(3, 10, 0, 60, 'Mentoria', '', B), at(4, 20, 30, 150, 'Jantar', '', B)];
    var a = addDays(base, 5); list.push({ title: 'Entrega do trabalho', location: '', start: a, end: addDays(a, 1), allDay: true, color: O });
    return list;
  }
  function demoWeather() {
    var hours = [], ts = [18, 18, 19, 20, 22, 23, 24, 24, 23, 22, 21, 20, 19, 19, 18, 18, 18, 18];
    ts.forEach(function (t, i) { hours.push({ h: 6 + i, t: t, p: i >= 8 && i <= 11 ? 70 : 10 }); });
    var days = []; for (var i = 1; i < 5; i++) days.push({ date: addDays(new Date(), i), icon: 'part', max: 25 + i, min: 18, rain: i === 1 ? 60 : 20 });
    return { temp: 20, feels: 22, desc: 'Chuva fraca', icon: 'rain', days: days, hours: hours, max: 24, min: 18 };
  }
  function demoMarkets() {
    S.spark = { USD: [5.66, 5.65, 5.63, 5.62, 5.6, 5.58, 5.56], EUR: [6.2, 6.19, 6.16, 6.14, 6.1, 6.08], BTC: [330, 333, 329, 335, 336, 337],
      IBOV: [177.1, 176.2, 177.4, 176.5, 176.9, 176.6], NASDAQ: [19.6, 19.7, 19.65, 19.78, 19.81, 19.84] };
    return { USD: { v: '5,56', p: -1.65 }, EUR: { v: '6,08', p: -1.96 }, BTC: { v: '337 mil', p: 0.64 }, IBOV: { v: '176,6 mil', p: -0.13 }, NASDAQ: { v: '19.842', p: 0.52 } };
  }

  // ---------- Início ----------
  applyTheme(); keepAwake(); tick();
  loadCalendars(); loadWeather(); loadMarkets(); loadSparks(); loadBrief();
  setInterval(tick, 5000);
  setInterval(renderAll, 60000);
  var rotT, revT;
  function restartRotation() { clearInterval(rotT); rotT = setInterval(function () { advance(1); }, (CONFIG.cardSeconds || 20) * 1000); }
  function restartReveal() { clearInterval(revT); revT = setInterval(function () { S.reveal = !S.reveal; try { renderNoite(); } catch (e) {} }, 15000); }
  restartRotation(); restartReveal();
  setInterval(keepAwake, 5 * 60000);
  setInterval(loadCalendars, (CONFIG.calendarRefreshMin || 5) * 60000);
  setInterval(loadWeather, (CONFIG.weatherRefreshMin || 30) * 60000);
  setInterval(loadMarkets, (CONFIG.marketsRefreshMin || 5) * 60000);
  setInterval(loadSparks, 30 * 60000);
  setInterval(loadBrief, 30 * 60000);
  setTimeout(function () { location.reload(); }, (CONFIG.fullReloadHours || 6) * 3600000);
})();
