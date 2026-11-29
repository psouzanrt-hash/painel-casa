(function () {
  var DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  var DIAS_CURTO = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var DEMO = CONFIG.demo || /[?&]demo=1/.test(location.search) || !CONFIG.calendars.length;
  var $ = function (id) { return document.getElementById(id); };

  // ---------- Tema (vem do settings.json) ----------
  function applyTheme() {
    var t = CONFIG.theme || {}, r = document.documentElement.style;
    var map = { background: '--bg', text: '--text', muted: '--muted', dim: '--dim', line: '--line', accent: '--accent', warn: '--warn' };
    Object.keys(map).forEach(function (k) { if (t[k]) r.setProperty(map[k], t[k]); });
    if (t.font) {
      r.setProperty('--font', '"' + t.font + '", "SamsungOne", "Roboto", Arial, sans-serif');
      if (t.googleFont !== false) {
        var l = document.createElement('link'); l.rel = 'stylesheet';
        l.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(t.font) + ':wght@200;300;400;500;600;700&display=swap';
        document.head.appendChild(l);
      }
    }
    var bg = $('bg');
    if (t.backgroundImage) {
      bg.style.backgroundImage = 'linear-gradient(rgba(0,0,0,' + (t.backgroundDim == null ? 0.6 : t.backgroundDim) + '),rgba(0,0,0,' +
        (t.backgroundDim == null ? 0.6 : t.backgroundDim) + ')),url("' + t.backgroundImage + '")';
    }
    if (CONFIG.banner) { $('banner').textContent = CONFIG.banner; $('banner').className = ''; }
    var cc = CONFIG.calendarColors || {};
    CONFIG.calendars.forEach(function (c) { if (cc[c.name]) c.color = cc[c.name]; });
    var seen = {}, leg = CONFIG.calendars.filter(function (c) { return !seen[c.name] && (seen[c.name] = 1); });
    if (DEMO) leg = [{ name: 'Pessoal', color: cc.Pessoal || '#F2F0EC' }, { name: 'USP', color: cc.USP || '#CDB38B' }, { name: 'Feriados', color: cc.Feriados || '#6E7C74' }];
    $('legend').innerHTML = leg.map(function (c) { return '<span><i class="dot" style="background:' + c.color + '"></i>' + esc(c.name) + '</span>'; }).join('');
  }
  var state = { events: [], calError: null, calUpdated: null, wUpdated: null, wError: null };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hm(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function dayStart(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---------- TV: manter a tela acordada ----------
  function keepAwake() {
    try {
      webapis.appcommon.setScreenSaver(webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_OFF, function () {}, function () {});
    } catch (e) {}
  }
  document.addEventListener('keydown', function (e) {
    if (e.keyCode === 10009) { // botão Voltar fecha o app
      try { tizen.application.getCurrentApplication().exit(); } catch (err) {}
    }
    if (e.keyCode === 13) { // botão OK: atualiza agenda e clima na hora
      $('status').textContent = 'Atualizando…';
      loadCalendars(); loadWeather(); loadMarkets();
    }
  });

  // ---------- Relógio ----------
  function tickClock() {
    var now = new Date();
    $('clock').innerHTML = pad(now.getHours()) + '<span class="colon">:</span>' + pad(now.getMinutes());
    $('date').textContent = cap(DIAS[now.getDay()].split('-')[0]) + ' · ' + now.getDate() + ' de ' + MESES[now.getMonth()];
    var n = CONFIG.night;
    var h = now.getHours();
    var isNight = n && (n.from <= n.to ? (h >= n.from && h < n.to) : (h >= n.from || h < n.to));
    $('night').style.opacity = isNight ? n.dim : 0;
  }

  // ---------- Agenda ----------
  function fetchText(url) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('GET', url + (url.indexOf('?') < 0 ? '?' : '&') + '_=' + Date.now());
      x.timeout = 30000;
      x.onload = function () { x.status >= 200 && x.status < 300 ? resolve(x.responseText) : reject(new Error('HTTP ' + x.status)); };
      x.onerror = function () { reject(new Error('sem conexão')); };
      x.ontimeout = function () { reject(new Error('tempo esgotado')); };
      x.send();
    });
  }

  function loadCalendars() {
    var from = dayStart(new Date()), to = addDays(from, CONFIG.lookAheadDays || 60);
    if (DEMO) { state.events = demoEvents(from); state.calUpdated = new Date(); renderAgenda(); return; }
    var errors = [];
    Promise.all(CONFIG.calendars.map(function (c) {
      return fetchText(c.url).then(function (t) { return parseIcs(t, from, to, c); })
        .catch(function (e) { errors.push(c.name + ': ' + e.message); return null; });
    })).then(function (lists) {
      var ok = lists.filter(function (l) { return l; });
      if (ok.length) {
        var seen = {};
        state.events = [].concat.apply([], ok).filter(function (e) { // mesmo evento em duas agendas aparece uma vez só
          var k = e.title + '|' + e.start.getTime(); if (seen[k]) return false; return (seen[k] = true);
        });
        state.calUpdated = new Date();
      }
      state.calError = errors.length ? errors.join(' · ') : null;
      renderAgenda();
    });
  }

  function evRow(e, d0, now) {
    var past = !e.allDay && e.end <= now;
    var live = !e.allDay && e.start <= now && e.end > now;
    var time = e.allDay ? 'dia todo' : (e.start < d0 ? 'até ' + hm(e.end) : hm(e.start));
    return '<div class="ev' + (past ? ' past' : '') + (live ? ' live' : '') + '">' +
      '<span class="tm">' + time + '</span><i class="dot" style="background:' + (past ? 'var(--dim)' : e.color) + '"></i>' +
      '<span class="t">' + esc(e.title) + '</span><span class="loc">' + (e.location ? esc(e.location.split(',')[0]) : '') + '</span></div>';
  }
  function dayLabel(d0, today) {
    var diff = Math.round((d0 - today) / 86400000);
    if (diff === 0) return ['Hoje', ''];
    if (diff === 1) return ['Amanhã', ''];
    if (diff < 7) return [cap(DIAS[d0.getDay()]), ''];
    return [cap(DIAS_CURTO[d0.getDay()]) + ', ' + d0.getDate() + ' ' + MESES[d0.getMonth()].slice(0, 3), 'em ' + diff + ' dias'];
  }

  function renderAgenda() {
    var now = new Date(), today = dayStart(now), tomorrow = addDays(today, 1);
    var evs = state.events.slice().sort(function (a, b) {
      return (a.start - b.start) || (b.allDay - a.allDay);
    });
    // Hoje: sempre aparece
    var todayEvs = evs.filter(function (e) { return e.start < tomorrow && e.end > today; });
    var html = '<div class="day"><div class="day-h"><b>Hoje</b><small>' +
      today.getDate() + ' ' + MESES[today.getMonth()].slice(0, 3) + '</small></div>';
    html += todayEvs.length ? todayEvs.map(function (e) { return evRow(e, today, now); }).join('')
      : '<div class="ev empty">Nada marcado hoje</div>';
    html += '</div>';

    // Próximos: os N compromissos seguintes, quando forem
    var next = evs.filter(function (e) { return e.start >= tomorrow; }).slice(0, CONFIG.maxUpcoming || 12);
    if (!next.length) {
      html += '<div class="day"><div class="ev empty">Nenhum compromisso nos próximos ' + (CONFIG.lookAheadDays || 60) + ' dias</div></div>';
    }
    var groups = [];
    next.forEach(function (e) {
      var d0 = dayStart(e.start), g = groups[groups.length - 1];
      if (!g || g.day.getTime() !== d0.getTime()) groups.push(g = { day: d0, evs: [] });
      g.evs.push(e);
    });
    groups.forEach(function (g) {
      var lbl = dayLabel(g.day, today);
      html += '<div class="day"><div class="day-h"><b>' + lbl[0] + '</b><small>' +
        (lbl[1] || (g.day.getDate() + ' ' + MESES[g.day.getMonth()].slice(0, 3))) + '</small></div>' +
        g.evs.map(function (e) { return evRow(e, g.day, now); }).join('') + '</div>';
    });
    $('agenda').innerHTML = html;

    var upcoming = evs.filter(function (e) { return !e.allDay && e.end > now; })[0];
    if (upcoming) {
      var mins = Math.round((upcoming.start - now) / 60000), when;
      if (mins <= 0) when = 'Agora';
      else if (mins < 60) when = 'Próximo · em ' + mins + ' min';
      else if (upcoming.start < addDays(today, 1)) when = 'Próximo · hoje';
      else if (upcoming.start < addDays(today, 2)) when = 'Próximo · amanhã';
      else if (upcoming.start < addDays(today, 7)) when = 'Próximo · ' + DIAS[upcoming.start.getDay()].split('-')[0];
      else when = 'Próximo · ' + DIAS_CURTO[upcoming.start.getDay()] + ', ' + upcoming.start.getDate() + ' ' + MESES[upcoming.start.getMonth()].slice(0, 3);
      $('next-title').textContent = upcoming.title;
      $('next-when').textContent = when;
      $('next-sub').textContent = hm(upcoming.start) + ' – ' + hm(upcoming.end) + (upcoming.location ? ' · ' + upcoming.location.split(',')[0] : '');
      $('next').className = mins <= 15 ? 'soon' : '';
    } else {
      $('next').className = 'hidden';
    }
    renderStatus();
  }

  // ---------- Mercados ----------
  function fmt(n, dec) { return n.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  function mkCell(label, value, pct) {
    var cls = pct > 0.005 ? 'up' : pct < -0.005 ? 'down' : '';
    var sign = pct > 0 ? '+' : '';
    return '<div class="mk"><div class="n">' + label + '</div><div class="v">' + value + '</div>' +
      '<div class="c ' + cls + '">' + (pct == null || isNaN(pct) ? '—' : sign + fmt(pct, 2) + '%') + '</div></div>';
  }
  function yahoo(sym) {
    return fetchText('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) + '?range=1d&interval=1d')
      .then(function (t) {
        var m = JSON.parse(t).chart.result[0].meta, prev = m.chartPreviousClose || m.previousClose;
        var pct = m.regularMarketChangePercent != null ? m.regularMarketChangePercent : (prev ? (m.regularMarketPrice / prev - 1) * 100 : null);
        return { price: m.regularMarketPrice, pct: pct };
      });
  }
  var MK = {};
  function loadMarkets() {
    if (CONFIG.markets === false) return;
    var jobs = [
      fetchText('https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,BTC-BRL').then(function (t) {
        var d = JSON.parse(t);
        MK.USD = { v: fmt(+d.USDBRL.bid, 2), p: +d.USDBRL.pctChange };
        MK.EUR = { v: fmt(+d.EURBRL.bid, 2), p: +d.EURBRL.pctChange };
        MK.BTC = { v: fmt(+d.BTCBRL.bid / 1000, 0) + ' mil', p: +d.BTCBRL.pctChange };
      }),
      yahoo('^BVSP').then(function (r) { MK.IBOV = { v: fmt(r.price / 1000, 1) + ' mil', p: r.pct }; }),
      yahoo('^IXIC').then(function (r) { MK.NASDAQ = { v: fmt(r.price, 0), p: r.pct }; })
    ].map(function (p) { return p.catch(function () {}); });
    Promise.all(jobs).then(renderMarkets);
  }
  function renderMarkets() {
    var order = [['USD', 'Dólar'], ['EUR', 'Euro'], ['BTC', 'Bitcoin'], ['IBOV', 'Ibov'], ['NASDAQ', 'Nasdaq']];
    if (DEMO && !MK.USD) MK = { USD: { v: '5,56', p: -1.65 }, EUR: { v: '6,08', p: -1.96 }, BTC: { v: '337 mil', p: 0.64 }, IBOV: { v: '176,6 mil', p: -0.13 }, NASDAQ: { v: '19.842', p: 0.52 } };
    var html = order.map(function (o) { var m = MK[o[0]]; return mkCell(o[1], m ? m.v : '—', m ? m.p : null); }).join('');
    $('markets').innerHTML = html;
    $('markets').className = '';
  }

  // ---------- Clima ----------
  var WMO = {
    0: ['Céu limpo', 'sun'], 1: ['Poucas nuvens', 'sun'], 2: ['Parcialmente nublado', 'part'], 3: ['Nublado', 'cloud'],
    45: ['Neblina', 'fog'], 48: ['Neblina', 'fog'], 51: ['Garoa fraca', 'rain'], 53: ['Garoa', 'rain'], 55: ['Garoa forte', 'rain'],
    61: ['Chuva fraca', 'rain'], 63: ['Chuva', 'rain'], 65: ['Chuva forte', 'rain'], 80: ['Pancadas fracas', 'rain'],
    81: ['Pancadas de chuva', 'rain'], 82: ['Pancadas fortes', 'rain'], 95: ['Tempestade', 'storm'], 96: ['Tempestade', 'storm'], 99: ['Tempestade', 'storm']
  };
  var CLOUD = '<path d="M7 16a4 4 0 1 1 .7-7.94A5.5 5.5 0 0 1 18 10a3.5 3.5 0 0 1 0 7H7"/>';
  var ICONS = {
    sun: '<circle cx="12" cy="12" r="4.2" stroke="var(--accent)"/><path stroke="var(--accent)" d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    cloud: CLOUD,
    part: '<path stroke="var(--accent)" d="M8.5 3.5v1.2M3.9 5.4l.9.9M2.5 10h1.2M12.2 6.3a4 4 0 0 0-7 3.3"/>' + CLOUD,
    rain: CLOUD + '<path stroke="var(--accent)" d="M9 19l-1 2M13 19l-1 2M17 19l-1 2"/>',
    storm: CLOUD + '<path stroke="var(--accent)" d="M13 17l-2 3h3l-2 3"/>',
    fog: '<path d="M4 9h16M3 13h18M5 17h14"/>'
  };
  function wmo(code) { return WMO[code] || (code >= 71 && code <= 86 ? ['Frio intenso', 'cloud'] : ['—', 'cloud']); }
  function icon(name, size, sw) { return '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="none" stroke="var(--text)" stroke-width="' + (sw || 1) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>'; }

  // Códigos do wttr.in (WWO) -> ícone
  function wwoIcon(c) {
    c = +c;
    if (c === 113) return 'sun';
    if (c === 116) return 'part';
    if (c === 119 || c === 122) return 'cloud';
    if ([143, 248, 260].indexOf(c) >= 0) return 'fog';
    if ([200, 386, 389, 392, 395].indexOf(c) >= 0) return 'storm';
    if ([176, 263, 266, 281, 284, 293, 296, 299, 302, 305, 308, 311, 314, 353, 356, 359].indexOf(c) >= 0) return 'rain';
    return 'cloud';
  }
  function ymdDate(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }

  function fromOpenMeteo(d) {
    var c = d.current, info = wmo(c.weather_code), days = [];
    for (var i = 1; i < d.daily.time.length; i++) {
      days.push({ date: ymdDate(d.daily.time[i]), icon: wmo(d.daily.weather_code[i])[1],
        max: d.daily.temperature_2m_max[i], min: d.daily.temperature_2m_min[i], rain: d.daily.precipitation_probability_max[i] || 0 });
    }
    return { temp: c.temperature_2m, feels: c.apparent_temperature, desc: info[0], icon: info[1], days: days, src: 'Open-Meteo' };
  }
  function fromWttr(d) {
    var c = d.current_condition[0], days = [];
    var desc = (c.lang_pt && c.lang_pt[0] && c.lang_pt[0].value) || (c.weatherDesc && c.weatherDesc[0].value) || '';
    for (var i = 1; i < d.weather.length; i++) {
      var w = d.weather[i], h = w.hourly || [], rain = 0, mid = h[Math.floor(h.length / 2)] || h[0] || {};
      h.forEach(function (x) { rain = Math.max(rain, +x.chanceofrain || 0); });
      days.push({ date: ymdDate(w.date), icon: wwoIcon(mid.weatherCode), max: +w.maxtempC, min: +w.mintempC, rain: rain });
    }
    return { temp: +c.temp_C, feels: +c.FeelsLikeC, desc: desc, icon: wwoIcon(c.weatherCode), days: days, src: 'wttr.in' };
  }

  function loadWeather() {
    var w = CONFIG.weather;
        var om = 'https://api.open-meteo.com/v1/forecast?latitude=' + w.lat + '&longitude=' + w.lon +
      '&current=temperature_2m,weather_code,apparent_temperature' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=America%2FSao_Paulo&forecast_days=5';
    var wt = 'https://wttr.in/' + w.lat + ',' + w.lon + '?format=j1&lang=pt';
    fetchText(om).then(function (t) { return fromOpenMeteo(JSON.parse(t)); })
      .catch(function () { return fetchText(wt).then(function (t) { return fromWttr(JSON.parse(t)); }); })
      .then(function (n) {
        state.wError = null; renderWeather(n);
        try { localStorage.setItem('painel-weather', JSON.stringify({ at: Date.now(), n: n })); } catch (e) {}
      })
      .catch(function (e) {
        if (DEMO) { renderWeather(fromOpenMeteo(demoWeather())); return; }
        var cached = null;
        try { cached = JSON.parse(localStorage.getItem('painel-weather')); } catch (err) {}
        if (cached && !state.wUpdated) {
          cached.n.days.forEach(function (d) { d.date = new Date(d.date); });
          renderWeather(cached.n);
        }
        state.wError = e.message; renderStatus();
        setTimeout(loadWeather, 5 * 60000); // tenta de novo em 5 min
      });
  }

  function renderWeather(n) {
    $('w-icon').innerHTML = icon(n.icon, 76, 1);
    $('w-temp').textContent = Math.round(n.temp) + '°';
    $('w-desc').textContent = n.desc + ' · sensação ' + Math.round(n.feels) + '°';
    $('w-days').innerHTML = n.days.slice(0, 4).map(function (d) {
      return '<div class="wd"><div class="n">' + DIAS_CURTO[d.date.getDay()] + '</div><div class="mx">' + Math.round(d.max) + '°</div><div>' + Math.round(d.min) + '°</div></div>';
    }).join('');
    state.wUpdated = new Date();
    renderStatus();
  }

  function renderStatus() {
    var parts = [];
    if (window.PAINEL) parts.push('v' + PAINEL.version + (PAINEL.source !== 'online' ? ' (' + PAINEL.source + ')' : ''));
    if (DEMO) parts.push('prévia com dados de demonstração');
    if (state.calUpdated) parts.push('agenda ' + hm(state.calUpdated));
    if (state.calError) parts.push('⚠ ' + state.calError);
    if (state.wError && !DEMO) parts.push('⚠ clima: ' + state.wError);
    $('status').textContent = parts.join('   ·   ');
  }

  // ---------- Dados de demonstração ----------
  function at(base, dayOffset, h, m, durMin) {
    var s = addDays(base, dayOffset); s.setHours(h, m, 0, 0);
    return { start: s, end: new Date(s.getTime() + durMin * 60000) };
  }
  function demoEvents(base) {
    var B = '#F2F0EC', O = '#CDB38B', G = '#6E7C74';
    var list = [
      [0, 7, 30, 120, 'Aula', 'Faculdade', O],
      [0, 12, 0, 60, 'Almoço', '', G],
      [0, 19, 0, 60, 'Academia', '', B],
      [1, 9, 0, 90, 'Entrevista', 'Escritório', B],
      [1, 14, 0, 120, 'Aula', 'Faculdade', O],
      [2, 10, 0, 60, 'Reunião de projeto', 'Google Meet', G],
      [3, 8, 0, 180, 'Prova', 'Faculdade', O],
      [4, 20, 30, 150, 'Jantar', '', B],
      [12, 15, 0, 60, 'Consulta', '', B]
    ];
    var out = list.map(function (r) {
      var t = at(base, r[0], r[1], r[2], r[3]);
      return { title: r[4], location: r[5], start: t.start, end: t.end, allDay: false, color: r[6] };
    });
    var a = addDays(base, 5);
    out.push({ title: 'Entrega de trabalho', location: '', start: a, end: addDays(a, 1), allDay: true, color: O });
    return out;
  }
  function demoWeather() {
    var t = [], base = new Date();
    for (var i = 0; i < 5; i++) { var d = addDays(base, i); t.push(d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())); }
    return { current: { temperature_2m: 26.4, weather_code: 2, apparent_temperature: 28 },
      daily: { time: t, weather_code: [2, 80, 3, 1, 95], temperature_2m_max: [29, 27, 25, 28, 30],
        temperature_2m_min: [18, 19, 17, 16, 20], precipitation_probability_max: [10, 70, 30, 5, 85] } };
  }

  // ---------- Início ----------
  applyTheme();
  keepAwake();
  tickClock();
  loadCalendars();
  loadWeather();
  setInterval(tickClock, 5000);
  setInterval(renderAgenda, 60000);
  setInterval(keepAwake, 5 * 60000);
  setInterval(loadCalendars, CONFIG.calendarRefreshMin * 60000);
  setInterval(loadWeather, CONFIG.weatherRefreshMin * 60000);
  loadMarkets();
  setInterval(loadMarkets, (CONFIG.marketsRefreshMin || 5) * 60000);
  setTimeout(function () { location.reload(); }, CONFIG.fullReloadHours * 3600000);
})();
