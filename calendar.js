// Lê um arquivo .ics (Google Agenda) e devolve as ocorrências num intervalo,
// expandindo eventos recorrentes, exceções e cancelamentos.
(function (root) {
  function parseIcs(text, rangeStart, rangeEnd, calMeta) {
    var ICALlib = root.ICAL || (typeof ICAL !== 'undefined' ? ICAL : null);
    var comp = new ICALlib.Component(ICALlib.parse(text));

    comp.getAllSubcomponents('vtimezone').forEach(function (tz) {
      try { ICALlib.TimezoneService.register(tz); } catch (e) {}
    });

    var masters = {}, exceptions = [], out = [];
    comp.getAllSubcomponents('vevent').forEach(function (ve) {
      var ev = new ICALlib.Event(ve);
      if (ev.isRecurrenceException()) exceptions.push(ev);
      else masters[ev.uid] = masters[ev.uid] ? masters[ev.uid].concat([ev]) : [ev];
    });
    exceptions.forEach(function (exc) {
      var list = masters[exc.uid];
      if (list && list[0].isRecurring()) list[0].relateException(exc);
      else masters[exc.uid + '#' + Math.random()] = [exc]; // exceção órfã: trata como evento solto
    });

    function cancelled(ev) {
      var s = ev.component.getFirstPropertyValue('status');
      return s && String(s).toUpperCase() === 'CANCELLED';
    }
    function push(ev, s, e) {
      if (cancelled(ev)) return;
      var start = s.toJSDate();
      var end = e ? e.toJSDate() : new Date(start.getTime() + (s.isDate ? 86400000 : 3600000));
      if (end <= rangeStart || start >= rangeEnd) return;
      out.push({
        title: ev.summary || '(sem título)',
        location: ev.location || '',
        start: start, end: end, allDay: !!s.isDate,
        calendar: calMeta ? calMeta.name : '', color: calMeta ? calMeta.color : '#4F8EF7'
      });
    }

    Object.keys(masters).forEach(function (uid) {
      masters[uid].forEach(function (ev) {
        if (!ev.isRecurring()) { push(ev, ev.startDate, ev.endDate); return; }
        var it = ev.iterator(), next, guard = 0;
        while ((next = it.next()) && guard++ < 5000) {
          if (next.toJSDate() >= rangeEnd) break;
          var d = ev.getOccurrenceDetails(next);
          push(d.item, d.startDate, d.endDate);
        }
      });
    });
    return out;
  }
  root.parseIcs = parseIcs;
  if (typeof module === 'object') module.exports = { parseIcs: parseIcs };
})(typeof window !== 'undefined' ? window : globalThis);
