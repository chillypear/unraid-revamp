/* unraid-revamp - page enhancements. Loaded on every page by unraid-revamp.plg.
   1. Drive bay view on Main > Array Devices, built from bays.json (serial -> column/row/HBA).
      It reads the live Array Devices table, so temps, spin state and usage stay current. */
/* 0. Temperatures. Unraid shows them in the user's unit (Settings > Display Settings > Temperature unit);
      SMART raw values and the bays.json warm/hot thresholds are Celsius. So: read everything into °C,
      compare in °C, show in the user's unit. The unit comes from the plugin's .page (Unraid's setting);
      without it, any "°F" seen in Unraid's own text switches to Fahrenheit. */
window.rvTemp = (function () {
  var unit = window.unraidRevampUnit === 'F' ? 'F' : window.unraidRevampUnit === 'C' ? 'C' : '';
  function u() { return unit || 'C'; }
  /* Unraid text ("31 °C", "88 °F", "31", "*") -> °C, or NaN */
  function toC(text) {
    var m = /(-?\d+(?:\.\d+)?)\s*(°\s*([CF]))?/i.exec(String(text == null ? '' : text));
    if (!m) return NaN;
    var v = parseFloat(m[1]), f = m[3] ? m[3].toUpperCase() === 'F' : u() === 'F';
    if (m[3] && !unit) unit = m[3].toUpperCase();
    return f ? (v - 32) * 5 / 9 : v;
  }
  function fromC(c) { return u() === 'F' ? c * 9 / 5 + 32 : c; }
  /* °C -> "88 °F" (withUnit) or "88°" */
  function show(c, withUnit) { return isNaN(c) ? '—' : Math.round(fromC(c)) + (withUnit ? ' °' + u() : '°'); }
  /* 'hot' / 'warm' / '' against the bays.json thresholds (°C) */
  function level(c) {
    var cfg = window.unraidRevampBays || {};
    return isNaN(c) ? '' : c >= (+cfg.tempHot || 55) ? 'hot' : c >= (+cfg.tempWarn || 45) ? 'warm' : '';
  }
  return { toC: toC, fromC: fromC, show: show, level: level, unit: u };
})();

(function () {
  'use strict';
  var cfg = window.unraidRevampBays;
  if (!/^\/Main\/?$/.test(location.pathname)) return;
  if (!cfg || !cfg.bays || !cfg.bays.length) {            /* no layout on this server yet: offer the configurator */
    var setup = function (n) {
      var t = document.getElementById('array_devices');
      if (!t) { if (n > 0) setTimeout(function () { setup(n - 1); }, 300); return; }
      if (document.querySelector('.rv-bays-setup')) return;
      var c = document.createElement('a');
      c.className = 'rv-bays-setup'; c.href = '/Settings/DriveBays';
      c.innerHTML = '<i class="fa fa-th"></i><span><b>Set up your drive bays</b><em>Map this server\'s disks to its chassis to get the bay view here, on the Dashboard and on disk pages.</em></span><span class="rv-btn rv-btn-primary">Open Drive Bays</span>';
      var tbl = t.closest('table'); tbl.parentNode.insertBefore(c, tbl);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setup(40); }); else setup(40);
    return;
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function num(s) {                      /* "6.16 TB" / "963 GB" -> bytes-ish number for ratios */
    var m = /([\d.]+)\s*([KMGTP]?)B/i.exec(s || '');
    if (!m) return NaN;
    return parseFloat(m[1]) * Math.pow(1000, 'KMGTP'.indexOf(m[2].toUpperCase()) + 1);
  }

  /* I/O cells hold the rate plus a hidden byte counter; keep the rate */
  function io(td) { if (!td) return ''; var r = td.querySelector('.diskio'); return (r || td).textContent.trim(); }

  /* Read every array device row, and every pool device row, into { serial: info }.
     Pool rows have no space columns: those come from the pool's header row (shared by its devices). */
  function readTable() {
    var out = {};
    document.querySelectorAll('#array_devices > tr:not(.tr_last)').forEach(function (tr) { readRow(tr, out, null); });
    /* the boot row has no device link; its page is Device?name=flash */
    document.querySelectorAll('#boot_device > tr').forEach(function (tr) { readRow(tr, out, null, 'flash'); });
    document.querySelectorAll('tbody[id^="pool_device"]').forEach(function (tb) {
      var h = [].filter.call(tb.rows, function (r) { return r.classList.contains('pool_header'); })[0];
      [].forEach.call(tb.rows, function (tr) { if (tr !== h) readRow(tr, out, h); });
    });
    return out;
  }
  function cellText(td) { if (!td) return ''; var r = td.querySelector('.usage-disk > span:last-child'); return ((r || td).innerText || '').trim(); }
  function readRow(tr, out, poolHead, key) {
      var td = tr.children;
      if (td.length < 3) return;
      var link = td[0].querySelector('a[href*="/Main/Device?name="]');
      var ident = (td[1].innerText || '').trim();
      var m = /_([^\s_]+)\s+-\s+([\d.]+\s*[KMGTP]?B)\s*\((\w+)\)/.exec(ident);
      if ((!link && !key) || !m) return;
      var orb = td[0].querySelector('i.orb');
      var orbCls = orb ? orb.className : '';
      var state = /green-orb/.test(orbCls) ? 'active'
                : /grey-orb|gray-orb/.test(orbCls) ? 'standby'
                : /yellow-orb|blue-orb/.test(orbCls) ? 'warn'
                : /red-orb/.test(orbCls) ? 'error' : 'unknown';
      out[m[1]] = {
        name: link ? link.textContent.trim() : key.charAt(0).toUpperCase() + key.slice(1),
        href: link ? link.getAttribute('href') : '/Main/Device?name=' + key,
        size: m[2].replace(/\s+/, ' '),
        dev: m[3],
        model: (ident.split('_')[1] || '').split('-')[0],
        temp: (td[2].innerText || '').trim(),
        errors: td[5] ? (td[5].innerText || '').trim() : '0',
        used: poolHead ? cellText(poolHead.cells[5]) : td[8] ? (td[8].innerText || '').trim() : '',
        sizeCol: poolHead ? cellText(poolHead.cells[4]) : td[7] ? (td[7].innerText || '').trim() : '',
        free: poolHead ? cellText(poolHead.cells[6]) : td[9] ? (td[9].innerText || '').trim() : '',
        reads: io(td[3]),
        writes: io(td[4]),
        fs: poolHead ? cellText(poolHead.cells[3]) : td[6] ? (td[6].innerText || '').trim() : '',
        pool: poolHead ? cellText(poolHead.cells[0].querySelector('a:not(.view)') || poolHead.cells[0]) : '',
        browse: (td[0].querySelector('a.view') || {}).href || '',
        orbId: orb ? orb.id : '',
        serial: m[1],
        state: state,
        parity: !!link && /parity/i.test(link.textContent)
      };
  }

  var grid, legendHot;
  function build(host) {
    var wrap = el('section', 'rv-bays');
    var head = el('div', 'rv-bays-head');
    var title = el('div', 'rv-bays-title');
    title.appendChild(el('span', 'rv-bays-name', 'Drive bays'));
    title.appendChild(el('span', 'rv-bays-sub', cfg.columns + ' × ' + cfg.rows + ' chassis · front view'));
    head.appendChild(title);
    var legend = el('div', 'rv-bays-legend');
    [['active', 'Spinning'], ['standby', 'Spun down'], ['parity', 'Parity'], ['hot', 'Warm / hot']].forEach(function (l) {
      var i = el('span', 'rv-leg rv-leg-' + l[0]);
      i.appendChild(el('i'));
      i.appendChild(document.createTextNode(l[1]));
      legend.appendChild(i);
    });
    head.appendChild(legend);
    var tog = el('div', 'rv-view-toggle');
    [['bays', 'Bays'], ['list', 'List']].forEach(function (v) {
      var b = el('button', 'rv-view-btn', v[1]);
      b.type = 'button';
      b.dataset.view = v[0];
      b.addEventListener('click', function () { setView(v[0]); });
      tog.appendChild(b);
    });
    head.appendChild(tog);
    wrap.appendChild(head);
    summary = el('div', 'rv-array-sum');
    wrap.appendChild(summary);
    var body = el('div', 'rv-bays-body');
    grid = el('div', 'rv-bay-grid');
    grid.style.setProperty('--rv-cols', cfg.columns);
    grid.style.setProperty('--rv-rows', cfg.rows);
    body.appendChild(grid);
    detail = el('aside', 'rv-disk-detail');
    body.appendChild(detail);
    wrap.appendChild(body);
    host.parentNode.insertBefore(wrap, host);
    setView(view);
  }

  /* ---- desktop: Bays view (bays + summary + detail pane) or List view (Unraid's table) ---- */
  var summary, detail, lastDisks = {}, sel = null;
  var wideMQ = window.matchMedia('(min-width: 1100px)');
  var view = 'bays';
  try { view = localStorage.getItem('rvMainView') || 'bays'; sel = sessionStorage.getItem('rvMainSel'); } catch (e) {}
  function setView(v) {
    view = v;
    try { localStorage.setItem('rvMainView', v); } catch (e) {}
    document.documentElement.classList.toggle('rv-main-bays', v === 'bays');
    document.documentElement.classList.toggle('rv-main-list', v === 'list');
    document.querySelectorAll('.rv-view-btn').forEach(function (b) { b.classList.toggle('rv-on', b.dataset.view === v); });
  }
  function selecting() { return view === 'bays' && wideMQ.matches; }

  function stat(label, value, cls) {
    var s = el('div', 'rv-stat' + (cls ? ' ' + cls : ''));
    s.appendChild(el('span', 'rv-stat-label', label));
    s.appendChild(el('span', 'rv-stat-value', value || '—'));
    return s;
  }
  function renderSummary() {
    var last = document.querySelector('#array_devices > tr.tr_last');
    summary.textContent = '';
    if (!last) return;
    var c = last.children, t = function (i) { if (!c[i]) return ''; var r = c[i].querySelector('.diskio, .usage-disk > span:last-child'); return (r || c[i]).textContent.replace(/\s+/g, ' ').trim(); };
    var title = el('div', 'rv-sum-title', t(1) || 'Array');
    summary.appendChild(title);
    var usedPct = parseFloat(((c[8] && c[8].querySelector('span[style*="width"]')) || { style: {} }).style.width);
    var stats = el('div', 'rv-sum-stats');
    stats.appendChild(stat('Capacity', t(7)));
    var u = stat('Used', t(8)); 
    if (!isNaN(usedPct)) { var ub = el('div', 'rv-mini-bar' + (usedPct >= 90 ? ' rv-full' : '')); var uf = el('span'); uf.style.width = usedPct.toFixed(1) + '%'; ub.appendChild(uf); u.appendChild(ub); u.querySelector('.rv-stat-value').textContent += ' · ' + Math.round(usedPct) + '%'; }
    stats.appendChild(u);
    stats.appendChild(stat('Free', t(9)));
    stats.appendChild(stat('Avg temp', t(2)));
    stats.appendChild(stat('Reads', t(3)));
    stats.appendChild(stat('Writes', t(4)));
    stats.appendChild(stat('Errors', t(5), t(5) && t(5) !== '0' ? 'rv-bad' : ''));
    summary.appendChild(stats);
    var acts = el('div', 'rv-sum-actions');
    var ctr = c[0] ? c[0].querySelectorAll('i.control') : [];
    [['Spin all down', 0, 'fa-toggle-down'], ['Spin all up', 1, 'fa-toggle-up']].forEach(function (a) {
      if (!ctr[a[1]]) return;
      var b = el('button', 'rv-btn');
      b.type = 'button';
      b.appendChild(el('i', 'fa ' + a[2]));
      b.appendChild(document.createTextNode(' ' + a[0]));
      b.addEventListener('click', function () { var live = document.querySelectorAll('#array_devices > tr.tr_last > td:first-child i.control')[a[1]]; if (live) live.click(); });
      acts.appendChild(b);
    });
    summary.appendChild(acts);
  }
  function renderDetail() {
    var d = sel && lastDisks[sel];
    if (!d) {                                   /* default: first parity drive */
      var first = Object.keys(lastDisks).filter(function (k) { return lastDisks[k].parity; })[0] || Object.keys(lastDisks)[0];
      sel = first; d = lastDisks[first];
    }
    detail.textContent = '';
    if (!d) return;
    var bay = cfg.bays.filter(function (b) { return b.serial === d.serial; })[0] || {};
    grid.querySelectorAll('.rv-bay').forEach(function (b) { b.classList.toggle('rv-selected', b.dataset.serial === d.serial); });
    var h = el('div', 'rv-dd-head');
    h.appendChild(el('span', 'rv-led rv-dd-led rv-' + d.state));
    var nm = el('div', 'rv-dd-name');
    nm.appendChild(el('h3', null, d.name));
    nm.appendChild(el('span', 'rv-dd-state', { active: 'Spinning', standby: 'Spun down', warn: 'Attention', error: 'Faulty', unknown: 'Unknown' }[d.state]));
    h.appendChild(nm);
    detail.appendChild(h);
    detail.appendChild(el('div', 'rv-dd-id', d.model + ' · ' + d.size));
    var ids = el('div', 'rv-dd-tags');
    ['Serial ' + d.serial, '/dev/' + d.dev, bay.hba ? 'HBA port ' + bay.hba : '', bay.col ? 'Column ' + bay.col + ', row ' + bay.row : '', d.fs].forEach(function (x) { if (x) ids.appendChild(el('span', 'rv-tag', x)); });
    detail.appendChild(ids);
    var t = rvTemp.toC(d.temp), tl = rvTemp.level(t);
    var grid2 = el('div', 'rv-dd-stats');
    grid2.appendChild(stat('Temperature', isNaN(t) ? (d.temp || '—') : rvTemp.show(t, true), tl === 'hot' ? 'rv-bad' : tl === 'warm' ? 'rv-warmv' : ''));
    grid2.appendChild(stat('Errors', d.errors, d.errors && d.errors !== '0' ? 'rv-bad' : ''));
    grid2.appendChild(stat('Reads', d.reads));
    grid2.appendChild(stat('Writes', d.writes));
    detail.appendChild(grid2);
    if (!d.parity) {
      var used = num(d.used), size = num(d.sizeCol), pct = used && size ? Math.min(100, used / size * 100) : 0;
      var cap = el('div', 'rv-dd-cap');
      var row = el('div', 'rv-dd-cap-row');
      row.appendChild(el('span', null, d.used + ' used'));
      row.appendChild(el('span', null, d.free + ' free'));
      cap.appendChild(row);
      var bar = el('div', 'rv-mini-bar rv-big' + (pct >= 90 ? ' rv-full' : ''));
      var f = el('span'); f.style.width = pct.toFixed(1) + '%'; bar.appendChild(f);
      cap.appendChild(bar);
      cap.appendChild(el('span', 'rv-dd-cap-pct', Math.round(pct) + '% of ' + d.sizeCol));
      detail.appendChild(cap);
    } else {
      detail.appendChild(el('div', 'rv-dd-note', 'Parity drive — holds no files, protects the array.'));
    }
    var acts = el('div', 'rv-dd-actions');
    if (d.orbId && (d.state === 'active' || d.state === 'standby')) {
      var sp = el('button', 'rv-btn', d.state === 'active' ? 'Spin down' : 'Spin up');
      sp.type = 'button';
      sp.addEventListener('click', function () { var o = document.getElementById(d.orbId); if (o) o.click(); });
      acts.appendChild(sp);
    }
    if (d.browse) { var br = el('a', 'rv-btn', 'Browse files'); br.href = d.browse; acts.appendChild(br); }
    var rowEl = d.orbId && document.getElementById(d.orbId) && document.getElementById(d.orbId).closest('tr');
    var logA = rowEl && rowEl.children[1] && rowEl.children[1].querySelector('a.info.hand, a[onclick*="Log"]');
    if (logA) { var lg = el('button', 'rv-btn', 'Disk log'); lg.type = 'button'; lg.addEventListener('click', function (e) { logA.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: e.clientX, clientY: e.clientY })); }); acts.appendChild(lg); }
    var st = el('a', 'rv-btn rv-btn-primary', 'Disk settings'); st.href = d.href; acts.appendChild(st);
    detail.appendChild(acts);
  }

  function render() {
    var disks = readTable();
    lastDisks = disks;
    /* remember slot name -> bay for the Dashboard's mini bay map */
    try {
      var names = {};
      cfg.bays.forEach(function (b) {
        var d = disks[b.serial], k = d && (/name=([^&]+)/.exec(d.href) || [])[1];
        if (k) names[k] = b.serial;
      });
      if (Object.keys(names).length) localStorage.setItem('rvBayNames', JSON.stringify(names));
      var snap = {};
      Object.keys(disks).forEach(function (ser) {
        var d = disks[ser], k = (/name=([^&]+)/.exec(d.href) || [])[1];
        if (k) snap[k] = { used: d.used, free: d.free, size: d.sizeCol, temp: d.temp, state: d.state, t: Date.now() };
      });
      localStorage.setItem('rvDiskSnap', JSON.stringify(snap));
    } catch (e) { /* storage off: bays.json names are the fallback */ }
    grid.textContent = '';
    for (var c = 1; c <= cfg.columns; c++) {
      var cage = el('div', 'rv-cage');
      cage.appendChild(el('div', 'rv-cage-label', 'Column ' + c));
      for (var r = 1; r <= cfg.rows; r++) {
        var rowIdx = cfg.row1 === 'bottom' ? cfg.rows + 1 - r : r;
        var bay = cfg.bays.filter(function (b) { return b.col === c && b.row === rowIdx; })[0];
        var d = bay && disks[bay.serial];
        var a = el(d ? 'a' : 'div', 'rv-bay');
        a.style.order = r;
        if (!d) {
          a.classList.add('rv-empty');
          a.appendChild(el('span', 'rv-bay-slot', 'C' + c + '·R' + rowIdx));
          a.appendChild(el('span', 'rv-bay-disk', bay ? 'Not assigned' : 'Empty'));
          if (bay) a.title = 'Serial ' + bay.serial;
          cage.appendChild(a);
          continue;
        }
        a.href = d.href;
        a.dataset.serial = bay.serial;
        a.addEventListener('click', function (e) {
          if (!selecting()) return;
          e.preventDefault();
          sel = this.dataset.serial;
          try { sessionStorage.setItem('rvMainSel', sel); } catch (x) {}
          renderDetail();
        });
        a.classList.add('rv-' + d.state);
        if (d.parity) a.classList.add('rv-parity');
        var t = rvTemp.toC(d.temp), tl = rvTemp.level(t);
        if (tl) a.classList.add('rv-' + tl);
        if (d.errors && d.errors !== '0') a.classList.add('rv-errors');
        a.title = d.name + '\n' + d.model + ' · ' + d.size + '\nSerial ' + bay.serial + ' (' + d.dev + ')\nColumn ' + c + ', row ' + rowIdx + ' · HBA port ' + bay.hba;

        var top = el('div', 'rv-bay-top');
        top.appendChild(el('span', 'rv-led'));
        top.appendChild(el('span', 'rv-bay-disk', d.name));
        top.appendChild(el('span', 'rv-bay-short', d.name.replace(/^Parity\s*(\d*)$/i, function (_, n) { return 'P' + (n || '1'); }).replace(/^Disk\s*/i, 'D')));
        top.appendChild(el('span', 'rv-bay-temp', rvTemp.show(t)));
        a.appendChild(top);

        var meta = el('div', 'rv-bay-meta');
        meta.appendChild(el('span', 'rv-bay-size', d.size));
        var hba = el('span', 'rv-bay-hba');
        hba.appendChild(el('span', 'rv-hba-word', 'HBA '));
        hba.appendChild(document.createTextNode(bay.hba));
        meta.appendChild(hba);
        a.appendChild(meta);

        var bar = el('div', 'rv-bay-bar');
        var fill = el('span');
        var used = num(d.used), size = num(d.sizeCol);
        var pct = d.parity ? 100 : (used && size ? Math.min(100, used / size * 100) : 0);
        fill.style.width = pct.toFixed(1) + '%';
        if (!d.parity && pct >= 90) bar.classList.add('rv-full');
        bar.appendChild(fill);
        a.appendChild(bar);
        a.appendChild(el('span', 'rv-bay-slot', 'C' + c + '·R' + rowIdx + (d.parity ? '' : ' · ' + Math.round(pct) + '% used')));
        cage.appendChild(a);
      }
      grid.appendChild(cage);
    }
    renderSummary();
    renderDetail();
  }

  var timer;
  function schedule() { clearTimeout(timer); timer = setTimeout(render, 150); }

  function init() {
    var table = document.getElementById('array_devices');
    if (!table || document.querySelector('.rv-bays')) return false;
    var tableEl = table.closest('table');
    build(tableEl);
    render();
    /* Unraid rewrites the table live (nchan); follow it */
    new MutationObserver(schedule).observe(tableEl, { childList: true, subtree: true, characterData: true });
    /* pool devices can sit in bays too: follow their table, which may arrive after the array's */
    (function watchPools(n) {
      var p = document.querySelector('tbody[id^="pool_device"]'), pt = p && p.closest('table');
      if (pt && pt !== tableEl) { new MutationObserver(schedule).observe(pt, { childList: true, subtree: true, characterData: true }); schedule(); }
      else if (!pt && n > 0) setTimeout(function () { watchPools(n - 1); }, 500);
    })(20);
    return true;
  }
  function tryInit(n) { if (!init() && n > 0) setTimeout(function () { tryInit(n - 1); }, 300); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { tryInit(40); });
  else tryInit(40);
})();

/* 2. Dashboard gauges: Unraid paints the RAM/boot/log/docker rings, the load text and the
      CPU/network graphs from hard-coded colours on every update. Re-point those sources at the
      theme once they exist, so every later update uses the new palette. */
(function () {
  'use strict';
  if (!/^\/Dashboard\/?$/.test(location.pathname)) return;
  var T = {
    accent: '#7b93ff', track: '#232833', text: '#e7eaf0', muted: '#7f8899',
    ok: '#34d399', warn: '#fbbf24', err: '#f87171'
  };
  /* ring segments: [0] main/system, [1] free track, [2..] extra RAM consumers (Docker, VMs, ZFS...) */
  var RING = [T.accent, T.track, '#38bdf8', '#a78bfa', '#f472b6', '#2dd4bf', '#fbbf24', '#a3e635', '#fb923c', '#94a3b8', '#e879f9', '#60a5fa'];
  var done = { colors: false, font: false, charts: false };

  function patchColors() {
    if (done.colors || !Array.isArray(window.colors)) return;
    for (var i = 0; i < RING.length; i++) window.colors[i] = RING[i];
    if (typeof window.blue === 'string') window.blue = RING[2];
    done.colors = true;
  }
  function patchFont() {
    if (done.font || typeof window.fontColor !== 'function') return;
    window.fontColor = function (l, t1, t2) {
      if (t1 > 0 && l >= t1) return T.err;
      if (t2 > 0 && l >= t2) return T.warn;
      return T.text;
    };
    done.font = true;
  }
  function styleChart(ch, series) {
    if (!ch || !ch.options) return false;
    var o = ch.options;
    o.grid = o.grid || {};
    o.grid.fillStyle = 'transparent';
    o.grid.strokeStyle = 'rgba(255,255,255,0.05)';
    o.grid.borderVisible = false;
    o.labels = o.labels || {};
    o.labels.fillStyle = T.muted;
    o.labels.fontFamily = 'ui-monospace, "Cascadia Mono", Consolas, monospace';
    o.labels.fontSize = 10;
    (ch.seriesSet || []).forEach(function (s, i) {
      var c = series[i] || series[series.length - 1];
      s.options.strokeStyle = c[0];
      s.options.fillStyle = c[1];
      s.options.lineWidth = 1.6;
    });
    return true;
  }
  function patchCharts() {
    if (done.charts) return;
    var a = styleChart(window.cpuchart, [[T.accent, 'rgba(123,147,255,0.16)']]);
    var b = styleChart(window.netchart, [[T.ok, 'rgba(52,211,153,0.12)'], [T.accent, 'rgba(123,147,255,0.12)']]);
    done.charts = a && b;
  }
  /* repaint what is already on screen with the new colours */
  function recolourNow() {
    document.querySelectorAll('#dynamic i.ups').forEach(function (i) {
      var map = { '#606e7f': RING[0], '#232523': RING[1], '#d77e0d': RING[2], '#d4ac0d': RING[3] };
      var c = (i.getAttribute('style') || '').match(/#[0-9a-f]{6}/i);
      if (c && map[c[0].toLowerCase()]) i.style.color = map[c[0].toLowerCase()];
    });
    document.querySelectorAll('div.pie').forEach(function (p) {
      var bg = p.style.background || '';
      p.style.background = bg
        .replace(/rgb\(96, 110, 127\)/g, RING[0]).replace(/rgb\(35, 37, 35\)/g, RING[1])
        .replace(/rgb\(215, 126, 13\)/g, RING[2]).replace(/rgb\(212, 172, 13\)/g, RING[3]);
    });
    document.querySelectorAll('#db_box1 .load, #db_box2 .load, #db_box3 .load, div.pie > span:first-child').forEach(function (s) {
      if (/rgb\(79, 138, 16\)/.test(s.style.color)) s.style.color = T.text;
    });
  }
  function tick(n) {
    patchColors(); patchFont(); patchCharts(); recolourNow();
    if ((!done.colors || !done.font || !done.charts) && n > 0) setTimeout(function () { tick(n - 1); }, 300);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { tick(40); });
  else tick(40);
})();

/* 3. Dashboard rebuild
      - a live status strip on top (Array with mini bay map, CPU, memory, containers, network, UPS)
      - the stock tiles flow into one balanced masonry grid instead of three fixed columns.
      Tiles are not moved in the DOM (the column tables just stop drawing boxes), so Unraid's
      live updates, tile buttons and settings keep working. */
(function () {
  'use strict';
  if (!/^\/Dashboard\/?$/.test(location.pathname)) return;
  var cfg = window.unraidRevampBays || {};
  var root = document.documentElement;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function T(title) { return document.querySelector('tbody[title="' + title + '"]'); }
  function txt(e) { return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }
  function rate(s) {                       /* "614.5 Kbps" -> bits per second */
    var m = /([\d.]+)\s*([KMG]?)bps/i.exec(s || '');
    return m ? parseFloat(m[1]) * Math.pow(1000, ' KMG'.indexOf((m[2] || ' ').toUpperCase())) : NaN;
  }

  /* ---------- status strip ---------- */
  var K = {};
  function card(key, href, icon, label) {
    var a = el('a', 'rv-kpi rv-kpi-' + key);
    a.href = href;
    var head = el('div', 'rv-kpi-head');
    var ic = el('i', 'fa ' + icon);
    head.appendChild(ic);
    head.appendChild(el('span', 'rv-kpi-label', label));
    var note = el('span', 'rv-kpi-note');
    head.appendChild(note);
    var big = el('div', 'rv-kpi-big');
    var sub = el('div', 'rv-kpi-sub');
    var bar = el('div', 'rv-kpi-bar');
    var fill = el('span');
    bar.appendChild(fill);
    a.appendChild(head); a.appendChild(big); a.appendChild(sub); a.appendChild(bar);
    K[key] = { a: a, big: big, sub: sub, bar: bar, fill: fill, note: note };
    return a;
  }
  function setBar(k, pct, warnAt, hotAt) {
    if (isNaN(pct)) { K[k].bar.style.display = 'none'; return; }
    K[k].bar.style.display = '';
    K[k].fill.style.width = Math.max(0, Math.min(100, pct)).toFixed(1) + '%';
    K[k].bar.classList.toggle('rv-warn', pct >= warnAt && pct < hotAt);
    K[k].bar.classList.toggle('rv-hot', pct >= hotAt);
  }
  function spark(k, points, max) {
    var svg = K[k].svg;
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'rv-spark');
      svg.setAttribute('viewBox', '0 0 100 30');
      svg.setAttribute('preserveAspectRatio', 'none');
      K[k].svg = svg;
      K[k].a.insertBefore(svg, K[k].bar);
    }
    svg.textContent = '';
    points.forEach(function (series, si) {
      if (series.length < 2) return;
      var m = max || Math.max.apply(null, points.reduce(function (a, s) { return a.concat(s); }, [1]));
      var step = 100 / (HIST - 1), off = HIST - series.length;
      var pts = series.map(function (v, i) { return ((off + i) * step).toFixed(1) + ',' + (29 - (v / m) * 27).toFixed(1); });
      var area = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      area.setAttribute('points', ((off) * step).toFixed(1) + ',30 ' + pts.join(' ') + ' 100,30');
      area.setAttribute('class', 'rv-spark-area rv-s' + si);
      var line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      line.setAttribute('points', pts.join(' '));
      line.setAttribute('class', 'rv-spark-line rv-s' + si);
      svg.appendChild(area); svg.appendChild(line);
    });
  }
  var HIST = 40, cpuHist = [], rxHist = [], txHist = [];
  /* the Interface tile's status line for one port (#main0, #main1, ... each follow a "name" label) */
  function nicStatus(nic) {
    for (var i = 0; i < 16; i++) {
      var m = document.getElementById('main' + i); if (!m) break;
      var lab = m.parentElement && m.parentElement.querySelector('span.w26');
      if (lab && txt(lab) === nic) return m;
    }
    return document.getElementById('main0');
  }
  function push(a, v) { if (!isNaN(v)) { a.push(v); if (a.length > HIST) a.shift(); } }

  /* mini bay map inside the Array card */
  var bayBox;
  function slotSerials() {
    var map = {};
    (cfg.bays || []).forEach(function (b) { if (b.name) map[b.name] = b.serial; });
    try { var live = JSON.parse(localStorage.getItem('rvBayNames') || 'null'); if (live) map = live; } catch (e) {}
    var bySerial = {};
    Object.keys(map).forEach(function (n) { bySerial[map[n]] = n; });
    return bySerial;
  }
  function renderBays() {
    if (!cfg.bays || !cfg.bays.length || !cfg.columns) return;
    if (!bayBox) {
      bayBox = el('div', 'rv-mini-bays');
      bayBox.style.setProperty('--rv-cols', cfg.columns);
      K.array.a.insertBefore(bayBox, K.array.bar.nextSibling);
    }
    var serialToSlot = slotSerials();
    var rows = {};
    document.querySelectorAll('#array_list tr, tbody[id^="pool_list"] tr').forEach(function (tr) {
      var a = tr.querySelector('a[href*="name="]');
      if (!a) return;
      var k = (/name=([^&]+)/.exec(a.getAttribute('href')) || [])[1];
      var orb = tr.querySelector('i.orb');
      var temp = rvTemp.toC((/-?\d+(?:\.\d+)?\s*°\s*[CF]?/i.exec(tr.textContent) || [''])[0]);
      rows[k] = { label: a.textContent.trim(), orb: orb ? orb.className : '', temp: temp };
    });
    bayBox.textContent = '';
    for (var r = 1; r <= cfg.rows; r++) {
      var rowIdx = cfg.row1 === 'bottom' ? cfg.rows + 1 - r : r;
      for (var c = 1; c <= cfg.columns; c++) {
        var bay = cfg.bays.filter(function (b) { return b.col === c && b.row === rowIdx; })[0];
        var slot = bay && serialToSlot[bay.serial];
        var d = slot && rows[slot];
        var s = el('span', 'rv-mini');
        if (!d) { s.classList.add('rv-empty'); bayBox.appendChild(s); continue; }
        var state = /green-orb/.test(d.orb) ? 'active' : /grey-orb|gray-orb/.test(d.orb) ? 'standby' : /red-orb/.test(d.orb) ? 'error' : /yellow-orb|blue-orb/.test(d.orb) ? 'warn' : 'standby';
        s.classList.add('rv-' + state);
        if (/^parity/.test(slot)) s.classList.add('rv-parity');
        var tl = rvTemp.level(d.temp); if (tl) s.classList.add('rv-' + tl);
        s.appendChild(el('i'));
        s.appendChild(el('b', null, d.label.replace(/^Parity\s*(\d*)$/i, function (_, n) { return 'P' + (n || '1'); }).replace(/^Disk\s*/i, 'D')));
        s.appendChild(el('em', null, rvTemp.show(d.temp)));
        s.title = d.label + (isNaN(d.temp) ? '' : ' · ' + rvTemp.show(d.temp, true)) + ' · column ' + c + ', row ' + rowIdx;
        bayBox.appendChild(s);
      }
    }
  }

  function update() {
    /* Array */
    var arr = T('Array Information');
    if (arr) {
      var h = txt(arr.querySelector('.tile-header .section > span'));
      var m = /([\d.]+\s*\w?B)\s+used of\s+([\d.]+\s*\w?B)\s*\(([\d.]+)\s*%\)/i.exec(h);
      if (m) {
        K.array.big.textContent = Math.round(parseFloat(m[3])) + '%';
        K.array.sub.textContent = m[1] + ' used of ' + m[2];
        setBar('array', parseFloat(m[3]), 90, 97);
      } else { K.array.big.textContent = 'Stopped'; K.array.sub.textContent = h; setBar('array', NaN); }
      var par = T('Parity Information');
      var pv = txt(par && par.querySelector('.tile-header .section > span'));
      K.array.note.textContent = pv;
      K.array.note.className = 'rv-kpi-note' + (/valid/i.test(pv) ? ' rv-ok' : pv ? ' rv-warn' : '');
      renderBays();
    }
    /* CPU */
    var load = parseFloat(txt(document.querySelector('.cpu_.load')));
    K.cpu.big.textContent = isNaN(load) ? '—' : load + '%';
    var temp = txt(document.getElementById('cpu-temp0'));
    var pw = (/([\d.]+\s*W)/.exec(txt(document.getElementById('cpu-total-power'))) || [])[1];
    K.cpu.sub.textContent = [temp && !/⋅/.test(temp) ? temp : '', pw].filter(Boolean).join(' · ') || 'Processor';
    push(cpuHist, load);
    spark('cpu', [cpuHist], 100);
    setBar('cpu', NaN);
    /* Memory */
    var ram = parseFloat(txt(document.querySelector('.sys0')));
    K.mem.big.textContent = isNaN(ram) ? '—' : ram + '%';
    var usable = (/Usable size:\s*([\d.]+\s*\w+)/.exec(txt(document.querySelector('.tile-system-memory-labels'))) || [])[1];
    K.mem.sub.textContent = txt(document.querySelector('.var0')) + (usable ? ' of ' + usable : '');
    setBar('mem', ram, 80, 90);
    /* Containers */
    var ct = txt(document.querySelector('#docker_view .apps.switch'));
    var cm = /Started:\s*(\d+),\s*Stopped:\s*(\d+)(?:,\s*Paused:\s*(\d+))?/i.exec(ct);
    if (cm) {
      var st = +cm[1], sp = +cm[2], pa = +(cm[3] || 0);
      K.docker.big.textContent = st;
      K.docker.sub.textContent = 'running · ' + sp + ' stopped' + (pa ? ' · ' + pa + ' paused' : '');
      setBar('docker', (st / Math.max(1, st + sp + pa)) * 100, 101, 101);
      K.docker.bar.classList.add('rv-good');
    } else { K.docker.big.textContent = '—'; K.docker.sub.textContent = 'Docker'; setBar('docker', NaN); }
    /* Network */
    var rx = txt(document.getElementById('inbound')), tx = txt(document.getElementById('outbound'));
    K.net.big.textContent = '';
    var d1 = el('span', 'rv-net-in'); d1.textContent = '↓ ' + (rx || '—');
    var d2 = el('span', 'rv-net-out'); d2.textContent = '↑ ' + (tx || '—');
    K.net.big.appendChild(d1); K.net.big.appendChild(d2);
    var nicSel = nicSelect();
    var nic = nicSel ? nicSel.value || 'eth0' : 'eth0';
    var multi = nicSel && nicSel.options.length > 1;
    K.net.a.classList.toggle('rv-kpi-cycle', !!multi);
    K.net.a.title = multi ? 'Showing ' + nic + ' · click for the next interface' : '';
    K.net.sub.textContent = nic + ' · ' + (txt(nicStatus(nic)).split(',')[0] || '');
    push(rxHist, rate(rx)); push(txHist, rate(tx));
    spark('net', [rxHist, txHist]);
    setBar('net', NaN);
    /* UPS */
    var ups = txt(T('Power Status'));
    if (ups) {
      var us = (/UPS status:\s*([A-Za-z ]+?)(?=\s+UPS|\s+Battery|$)/.exec(ups) || [])[1] || (/Power\s+(\w+)/.exec(ups) || [])[1] || '—';
      var ul = (/UPS Load:\s*([\d.]+\s*W)/.exec(ups) || [])[1];
      var bc = parseFloat((/Battery charge:\s*([\d.]+)/.exec(ups) || [])[1]);
      var rt = (/Runtime left:\s*([\d]+\s*\w+)/.exec(ups) || [])[1];
      K.ups.big.textContent = us;
      K.ups.sub.textContent = [ul, isNaN(bc) ? '' : bc + '% battery', rt ? rt.replace('minutes', 'min') + ' runtime' : ''].filter(Boolean).join(' · ');
      K.ups.a.classList.toggle('rv-alert', !/online/i.test(us));
      setBar('ups', bc, 101, 101);
      K.ups.bar.classList.toggle('rv-low', bc < 50);
    } else K.ups.a.style.display = 'none';
    /* server line */
    var sv = txt(document.querySelector('tbody.system tr:nth-child(2)'));
    var up = (/Uptime\s+(.+)$/.exec(sv) || [])[1];
    if (K.title) K.title.textContent = up ? 'Up ' + up.replace(/(\d+) days?, (\d+) hours?.*/, '$1 d $2 h') : '';
  }

  function buildStrip(grid) {
    var strip = el('section', 'rv-strip');
    var head = el('div', 'rv-strip-head');
    var h = el('h2', 'rv-strip-name', (document.querySelector('tbody.system .tile-header-main') || {}).textContent || 'Server');
    head.appendChild(h);
    K.title = el('span', 'rv-strip-up');
    head.appendChild(K.title);
    strip.appendChild(head);
    var row = el('div', 'rv-kpis');
    row.appendChild(card('array', '/Main', 'fa-hdd-o', 'Array'));
    row.appendChild(card('cpu', '/Dashboard', 'fa-microchip', 'CPU'));
    row.appendChild(card('mem', '/Dashboard', 'fa-tasks', 'Memory'));
    row.appendChild(card('docker', '/Docker', 'fa-cubes', 'Containers'));
    row.appendChild(card('net', '/Dashboard', 'fa-exchange', 'Network'));
    row.appendChild(card('ups', '/Settings/UPSsettings', 'fa-plug', 'UPS'));
    strip.appendChild(row);
    grid.parentNode.insertBefore(strip, grid);
    netCycle();
  }

  /* Network card: click steps to the next interface. It drives Unraid's own port_select on the
     Interface tile (hidden in Panels mode), so the stock portSelect() saves the choice in its
     cookie and the live rx/tx figures follow it. */
  function nicSelect() { return document.querySelector('tbody[title="Interface Information"] select[name="port_select"]'); }
  function netCycle() {
    var a = K.net.a;
    a.removeAttribute('href');
    a.setAttribute('role', 'button');
    a.tabIndex = 0;
    function next(e) {
      e.preventDefault();
      var sel = nicSelect();
      if (!sel || sel.options.length < 2) return;
      sel.selectedIndex = (sel.selectedIndex + 1) % sel.options.length;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      rxHist.length = 0; txHist.length = 0;
      document.getElementById('inbound') && (document.getElementById('inbound').textContent = '');
      document.getElementById('outbound') && (document.getElementById('outbound').textContent = '');
      if (window.lastNetValues) window.lastNetValues = { inbound: '', outbound: '' };
      update();
    }
    a.addEventListener('click', next);
    a.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') next(e); });
  }

  /* ---------- masonry for the tiles ---------- */
  var ROW = 8, GAP = 18, ro;
  var wide = window.matchMedia('(min-width: 769px)');
  function layout(grid) {
    grid.querySelectorAll('table.dashboard > tbody').forEach(function (tb) {
      if (!wide.matches || getComputedStyle(tb).display === 'none') { tb.style.gridRowEnd = ''; return; }
      var hgt = tb.getBoundingClientRect().height;
      var v = 'span ' + Math.max(1, Math.ceil((hgt + GAP) / ROW));
      if (tb.style.gridRowEnd !== v) tb.style.gridRowEnd = v;
    });
  }

  function init() {
    var grid = document.querySelector('#displaybox div.grid');
    if (!grid || !grid.querySelector('table.dashboard') || document.querySelector('.rv-strip')) return false;
    root.classList.add('rv-dash');
    buildStrip(grid);
    update();
    setInterval(update, 2000);
    var pending;
    function relayout() { cancelAnimationFrame(pending); pending = requestAnimationFrame(function () { layout(grid); }); }
    if ('ResizeObserver' in window) {
      ro = new ResizeObserver(relayout);
      grid.querySelectorAll('table.dashboard > tbody').forEach(function (tb) { ro.observe(tb); });
      ro.observe(grid);
    }
    new MutationObserver(relayout).observe(grid, { childList: true, subtree: true });
    if (wide.addEventListener) wide.addEventListener('change', relayout);
    relayout();
    return true;
  }
  function tryInit(n) { if (!init() && n > 0) setTimeout(function () { tryInit(n - 1); }, 300); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { tryInit(40); });
  else tryInit(40);
})();

/* 4. Users rebuild: profile cards with role and per-share access (read from each user's edit page) */
(function () {
  'use strict';
  if (!/^\/Users\/?$/.test(location.pathname)) return;
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  var HUES = [228, 262, 190, 160, 330, 30, 205, 285];
  function hue(name) { var h = 0; for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0; return HUES[h % HUES.length]; }
  function avatar(u) {
    var a = el('div', 'rv-avatar');
    if (u.img && !/\/webGui\/images\/user\.png/.test(u.img)) {
      var im = el('img'); im.src = u.img; im.alt = ''; a.appendChild(im);
    } else {
      var hh = hue(u.name);
      a.style.background = 'linear-gradient(135deg, hsl(' + hh + ' 80% 68%), hsl(' + (hh + 40) + ' 70% 48%))';
      a.textContent = u.name.slice(0, 2).toUpperCase();
    }
    return a;
  }
  function readUsers(panel, role) {
    return [].map.call(panel ? panel.querySelectorAll('a.info[href*="UserEdit?name="]') : [], function (a) {
      var name = (/name=([^&]+)/.exec(a.getAttribute('href')) || [])[1] || '';
      var desc = (a.querySelector('span') || {}).textContent || '';
      var img = a.querySelector('img');
      return { name: decodeURIComponent(name), desc: desc.trim(), img: img ? img.getAttribute('src') : '', href: a.getAttribute('href'), role: role };
    });
  }
  function loadAccess(u, box) {
    fetch(u.href, { credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (h) {
      var d = new DOMParser().parseFromString(h, 'text/html');
      var rows = [];
      d.querySelectorAll('form table.unraid tbody tr').forEach(function (tr) {
        var td = tr.children, sel = tr.querySelector('select');
        if (td.length < 3 || !sel) return;
        var opt = sel.querySelector('option[selected]') || sel.options[sel.selectedIndex] || sel.options[0];
        rows.push({ share: td[0].textContent.trim(), sec: td[1].textContent.trim(), access: opt ? opt.textContent.trim() : '', val: opt ? opt.value : '' });
      });
      box.textContent = '';
      if (!rows.length) { box.appendChild(el('span', 'rv-u-muted', 'No exported shares')); return; }
      var rw = rows.filter(function (r) { return /write/i.test(r.val); }).length;
      var ro = rows.filter(function (r) { return /read-only|^read$/i.test(r.val); }).length;
      var cnt = el('div', 'rv-u-access-count', rw + ' read/write · ' + ro + ' read-only · ' + (rows.length - rw - ro) + ' no access');
      box.appendChild(cnt);
      var chips = el('div', 'rv-u-chips');
      rows.forEach(function (r) {
        var kind = /write/i.test(r.val) ? 'rw' : /read/i.test(r.val) ? 'ro' : 'no';
        var c = el('span', 'rv-chip rv-chip-' + kind);
        c.appendChild(el('b', null, r.share));
        c.appendChild(el('em', null, { rw: 'R/W', ro: 'Read', no: 'None' }[kind]));
        c.title = r.share + ' · ' + r.sec + ' · ' + r.access;
        chips.appendChild(c);
      });
      box.appendChild(chips);
    }).catch(function () { box.textContent = 'Could not read share access'; });
  }
  function card(u) {
    var c = el('article', 'rv-ucard rv-ucard-' + u.role);
    var top = el('div', 'rv-u-top');
    top.appendChild(avatar(u));
    var id = el('div', 'rv-u-id');
    id.appendChild(el('h3', null, u.name));
    id.appendChild(el('span', 'rv-u-desc', u.desc || '—'));
    top.appendChild(id);
    top.appendChild(el('span', 'rv-badge rv-badge-' + u.role, u.role === 'admin' ? 'Administrator' : 'Share user'));
    c.appendChild(top);
    if (u.role === 'admin') {
      var perks = el('ul', 'rv-u-perks');
      ['Signs in to this web UI and the console', 'Full control of the array, Docker, VMs and settings', 'Not used for SMB/NFS share access'].forEach(function (t) { perks.appendChild(el('li', null, t)); });
      c.appendChild(perks);
    } else {
      var box = el('div', 'rv-u-access');
      box.appendChild(el('span', 'rv-u-muted', 'Reading share access…'));
      c.appendChild(box);
      loadAccess(u, box);
    }
    var acts = el('div', 'rv-u-actions');
    var e = el('a', 'rv-btn', u.role === 'admin' ? 'Edit · password' : 'Edit user'); e.href = u.href; acts.appendChild(e);
    if (u.role !== 'admin') {
      var s = el('a', 'rv-btn', 'Share security'); s.href = '/Shares'; acts.appendChild(s);
      /* Unraid deletes users on their edit page (Delete checkbox + confirm); take the user straight there */
      var del = el('a', 'rv-btn rv-btn-danger', 'Delete…'); del.href = u.href + '#rv-delete'; del.title = 'Open ' + u.name + ' with the Delete option highlighted'; acts.appendChild(del);
    }
    c.appendChild(acts);
    return c;
  }

  function init() {
    var db = document.querySelector('#displaybox');
    var panels = db && db.querySelectorAll('.Panels');
    if (!panels || panels.length < 1 || document.querySelector('.rv-users')) return false;
    var admins = [], users = [];
    panels.forEach(function (p) {
      var t = p.previousElementSibling && p.previousElementSibling.textContent || '';
      var list = readUsers(p, /management/i.test(t) ? 'admin' : 'user');
      list.forEach(function (u) { (u.role === 'admin' ? admins : users).push(u); });
    });
    if (!admins.length && !users.length) return false;
    var root = el('section', 'rv-users');
    var head = el('div', 'rv-users-head');
    var h = el('div');
    h.appendChild(el('h2', null, 'Users'));
    h.appendChild(el('span', 'rv-u-muted', (admins.length + users.length) + ' accounts · ' + admins.length + ' administrator · ' + users.length + ' share user' + (users.length === 1 ? '' : 's')));
    head.appendChild(h);
    root.appendChild(head);
    if (admins.length) {
      root.appendChild(el('div', 'rv-users-label', 'Management access'));
      var g1 = el('div', 'rv-users-grid rv-users-admin');
      admins.forEach(function (u) { g1.appendChild(card(u)); });
      root.appendChild(g1);
    }
    root.appendChild(el('div', 'rv-users-label', 'Share access'));
    var g2 = el('div', 'rv-users-grid');
    users.forEach(function (u) { g2.appendChild(card(u)); });
    var addBtn = db.querySelector('form[action="/Users/UserAdd"] input[type="submit"]');
    if (addBtn) {
      var add = el('button', 'rv-ucard rv-ucard-add');
      add.type = 'button';
      add.appendChild(el('span', 'rv-add-plus', '+'));
      add.appendChild(el('b', null, 'Add user'));
      add.appendChild(el('span', 'rv-u-muted', 'A share account for SMB / NFS access'));
      add.addEventListener('click', function () { addBtn.click(); });
      g2.appendChild(add);
    }
    root.appendChild(g2);
    var content = db.querySelector('.content') || db;
    content.insertBefore(root, content.firstChild);
    document.documentElement.classList.add('rv-users-on');
    return true;
  }
  function tryInit(n) { if (!init() && n > 0) setTimeout(function () { tryInit(n - 1); }, 300); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { tryInit(20); });
  else tryInit(20);
})();

/* 5. Dashboard panels: our own panels replace Unraid's tiles (which stay in the page, off-screen
      and live, as the data source). "Classic" brings the stock tiles back. */
(function () {
  'use strict';
  if (!/^\/Dashboard\/?$/.test(location.pathname)) return;
  var html = document.documentElement;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function T(t) { return document.querySelector('tbody[title="' + t + '"]'); }
  function tx(e) { return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }
  function spans(tr) { var td = tr && tr.cells[0]; return td ? [].filter.call(td.children, function (s) { return s.tagName === 'SPAN'; }) : []; }
  function orbState(e) { var o = e && e.querySelector('i.orb'); var c = o ? o.className : ''; return /green-orb/.test(c) ? 'ok' : /red-orb/.test(c) ? 'err' : /yellow-orb|blue-orb/.test(c) ? 'warn' : 'idle'; }
  function bar(pct, cls) { var b = el('div', 'rv-pbar' + (cls ? ' ' + cls : '')); var f = el('span'); f.style.width = Math.max(0, Math.min(100, pct || 0)) + '%'; b.appendChild(f); return b; }

  var P = {};
  function panel(key, icon, title, href, span) {
    var s = el('section', 'rv-panel rv-panel-' + key);
    if (span) s.dataset.span = span;
    var h = el('header', 'rv-panel-head');
    var i = el('i', 'fa ' + icon); h.appendChild(i);
    var t = el('div', 'rv-panel-title'); t.appendChild(el('h3', null, title)); var sub = el('span', 'rv-panel-sub'); t.appendChild(sub); h.appendChild(t);
    if (href) { var a = el('a', 'rv-panel-link', 'Open'); a.href = href; h.appendChild(a); }
    s.appendChild(h);
    var body = el('div', 'rv-panel-body'); s.appendChild(body);
    P[key] = { s: s, sub: sub, body: body };
    return s;
  }

  /* ---- renderers ---- */
  function diskRows(tbody, box) {
    if (!tbody) return;
    [].forEach.call(tbody.querySelectorAll('tr.updated'), function (tr) {
      var sp = spans(tr); if (sp.length < 4) return;
      var a = sp[0].querySelector('a');
      var row = el('a', 'rv-drow rv-' + orbState(sp[1]));
      row.href = a ? a.getAttribute('href').replace(/^\/Dashboard/, '') : '#';
      row.appendChild(el('i', 'rv-dot'));
      row.appendChild(el('b', null, a ? a.textContent.trim() : tx(sp[0])));
      var tC = rvTemp.toC(tx(sp[2])), tl = rvTemp.level(tC);
      row.appendChild(el('span', 'rv-dtemp' + (tl ? ' rv-' + tl : ''), rvTemp.show(tC)));
      var smart = tx(sp[3]);
      var sm = el('span', 'rv-dsmart' + (/healthy|pass/i.test(smart) ? '' : ' rv-bad')); sm.appendChild(el('i', 'fa ' + (/healthy|pass/i.test(smart) ? 'fa-check' : 'fa-exclamation-triangle'))); sm.appendChild(document.createTextNode(' ' + (smart || '—')));
      row.appendChild(sm);
      var u = parseFloat(tx(sp[4] && sp[4].querySelector('.load')));
      var uc = el('span', 'rv-dutil');
      if (!isNaN(u)) { uc.appendChild(bar(u, u >= 90 ? 'rv-full' : '')); uc.appendChild(el('em', null, Math.round(u) + '%')); } else uc.appendChild(el('em', 'rv-muted', 'parity'));
      row.appendChild(uc);
      box.appendChild(row);
    });
  }
  function rDrives() {
    var b = P.drives.body; b.textContent = '';
    var arr = document.getElementById('array_list');
    var g = el('div', 'rv-dgroup'); g.appendChild(el('div', 'rv-dgroup-title', 'Array'));
    diskRows(arr, g); b.appendChild(g);
    document.querySelectorAll('tbody[id^="pool_list"]').forEach(function (pl) {
      var name = tx(pl.querySelector('.tile-header-main')) || 'Pool';
      var pg = el('div', 'rv-dgroup'); var tt = el('div', 'rv-dgroup-title', name.replace(/\s*Status:.*$/i, ''));
      var used = tx(pl.querySelector('.tile-header .section > span:not(.tile-header-main)'));
      if (used) tt.appendChild(el('span', null, used.replace(/^Used:\s*/i, '')));
      pg.appendChild(tt); diskRows(pl, pg); b.appendChild(pg);
    });
    P.drives.sub.textContent = tx(arr && arr.querySelector('.tile-header .section > span'));
  }
  function rCpu() {
    var b = P.cpu.body; b.textContent = '';
    var live = window.cpuchart && window.cpuchart.customData && window.cpuchart.customData.cpuData;
    var pt = T('Processor Information');
    P.cpu.sub.textContent = tx(pt && pt.querySelector('.tile-header .section')).replace(/^Processor\s*/i, '');
    var info = el('div', 'rv-kv-inline');
    var temp = tx(document.getElementById('cpu-temp0')), pw = (/([\d.]+\s*W)/.exec(tx(document.getElementById('cpu-total-power'))) || [])[1];
    var load = live && typeof live.percentTotal === 'number' ? Math.round(live.percentTotal) + '%' : tx(document.querySelector('.cpu_.load'));
    [['Load', load], ['Temp', temp], ['Power', pw]].forEach(function (p) { if (p[1] && !/⋅/.test(p[1])) { var d = el('div'); d.appendChild(el('span', null, p[0])); d.appendChild(el('b', null, p[1])); info.appendChild(d); } });
    b.appendChild(info);
    /* Unraid only refreshes the per-core text while its own tile is on screen, but it keeps the live
       per-thread numbers in the chart's data: read those first, fall back to the text. */
    var cells;
    if (live && live.cpus && live.cpus.length) {
      cells = live.cpus.map(function (c, i) { return { n: i, v: typeof c.percentTotal === 'number' ? c.percentTotal : NaN }; });
    } else {
      cells = [].filter.call(document.querySelectorAll('span.load.resize'), function (s) { return /^cpu\d+$/.test(s.classList[0]); })
        .map(function (s) { return { n: +s.classList[0].slice(3), v: parseFloat(s.textContent) }; }).sort(function (a, c) { return a.n - c.n; });
    }
    var grid = el('div', 'rv-heat');
    cells.forEach(function (c) {
      var d = el('div', 'rv-heat-cell'); var v = isNaN(c.v) ? 0 : c.v;
      d.style.setProperty('--l', Math.min(1, v / 100));
      if (v >= 90) d.classList.add('rv-hot'); else if (v >= 70) d.classList.add('rv-warm');
      d.appendChild(el('span', null, c.n)); d.appendChild(el('b', null, isNaN(c.v) ? '–' : Math.round(v)));
      d.title = 'Thread ' + c.n + ': ' + (isNaN(c.v) ? 'n/a' : Math.round(v) + '%');
      grid.appendChild(d);
    });
    b.appendChild(grid);
  }
  function rSystem() {
    var b = P.system.body; b.textContent = '';
    var mt = T('Memory Utilization');
    P.system.sub.textContent = tx(mt && mt.querySelector('.tile-header .section > span'));
    var parts = [], total = 0;
    document.querySelectorAll('#dynamic i.ups').forEach(function (i) {
      var line = i.nextSibling ? i.nextSibling.textContent || '' : '';
      var m = /([^:]+):\s*([\d.]+)\s*(\w+)/.exec(line); if (!m) return;
      var v = parseFloat(m[2]) * (/^T/i.test(m[3]) ? 1024 : /^M/i.test(m[3]) ? 1 / 1024 : 1);
      parts.push({ name: m[1].trim(), v: v, label: m[2] + ' ' + m[3], color: i.style.color }); total += v;
    });
    if (parts.length) {
      var st = el('div', 'rv-stack');
      parts.forEach(function (p) { var s = el('span'); s.style.width = (p.v / total * 100).toFixed(2) + '%'; s.style.background = /free/i.test(p.name) ? 'transparent' : p.color; s.title = p.name + ': ' + p.label; st.appendChild(s); });
      var lg = el('div', 'rv-legend');
      parts.forEach(function (p) { var l = el('span'); var d = el('i'); d.style.background = /free/i.test(p.name) ? 'var(--rv-border-strong)' : p.color; l.appendChild(d); l.appendChild(document.createTextNode(p.name + ' ' + p.label)); lg.appendChild(l); });
      var lab = el('div', 'rv-meter-label'); lab.appendChild(el('span', null, 'Memory')); lab.appendChild(el('b', null, tx(document.querySelector('.sys0')) + ' · ' + tx(document.querySelector('.var0'))));
      b.appendChild(lab); b.appendChild(st); b.appendChild(lg);
    }
    [1, 2, 3].forEach(function (k) {
      var pie = document.getElementById('sys' + k); if (!pie) return;
      var name = tx(pie.closest('span') && pie.closest('span').querySelector('a.info') && pie.closest('span').querySelector('a.info').firstChild);
      var pct = parseFloat(tx(document.querySelector('.sys' + k)));
      var lab2 = el('div', 'rv-meter-label'); lab2.appendChild(el('span', null, name)); lab2.appendChild(el('b', null, Math.round(pct) + '% · ' + tx(document.querySelector('.var' + k))));
      b.appendChild(lab2); b.appendChild(bar(pct, pct >= 90 ? 'rv-hot' : pct >= 80 ? 'rv-full' : ''));
    });
  }
  function rDocker() {
    var b = P.docker.body; b.textContent = '';
    P.docker.sub.textContent = tx(document.querySelector('#docker_view .apps.switch')).replace(/^Containers\s*--\s*/i, '');
    var items = document.querySelectorAll('#docker_view .folder-showcase-outer > span.outer, #docker_view td > span.outer');
    var grid = el('div', 'rv-dock');
    [].forEach.call(items, function (o) {
      var name = tx(o.querySelector('[class*="appname"]')); if (!name) return;
      var state = tx(o.querySelector('[class*="-state"], .state'));
      var img = o.querySelector(':scope > span img, img');
      var a = el('a', 'rv-dock-item' + (/started/i.test(o.className) ? ' rv-on' : ' rv-off'));
      a.href = '/Docker';
      if (img) { var im = el('img'); im.src = img.getAttribute('src'); im.alt = ''; a.appendChild(im); }
      var t = el('div'); t.appendChild(el('b', null, name)); t.appendChild(el('span', null, state)); a.appendChild(t);
      grid.appendChild(a);
    });
    b.appendChild(grid);
  }
  function rParity() {
    var b = P.parity.body; b.textContent = '';
    var pt = T('Parity Information'); if (!pt) return;
    var status = tx(pt.querySelector('.tile-header .section > span'));
    P.parity.sub.textContent = status;
    P.parity.s.classList.toggle('rv-bad', !!status && !/valid/i.test(status));
    var last = document.getElementById('parity'), next = document.getElementById('program');
    function kv(label, value, extra) { var r = el('div', 'rv-kv'); r.appendChild(el('span', null, label)); var v = el('b', null, value); if (extra) v.appendChild(el('em', null, ' ' + extra)); r.appendChild(v); b.appendChild(r); }
    if (last) {
      var lt = tx(last);
      var when = (/on\s+(.+?)\s*\((\d+ \w+ ago)\)/.exec(lt) || []);
      kv('Last check', when[1] || (tx(last.querySelector('b')) || lt.slice(0, 60)), when[2] || '');
      var dur = (/Duration:\s*([^.]+)/.exec(lt) || [])[1], sp = (/Average speed:\s*([\d.]+\s*\S+)/.exec(lt) || [])[1], er = (/Finding\s+(\d+)\s+errors/.exec(lt) || [])[1];
      if (dur) kv('Duration', dur.replace(/(\d+) days?, (\d+) hours?, (\d+) minutes?.*/, '$1 d $2 h $3 m'), sp ? '· ' + sp : '');
      if (er != null) kv('Errors', er);
    }
    if (next) { var nt = tx(next); kv('Next check', ((/on\s+(.+?)\s*(Due|$)/.exec(nt) || [])[1] || tx(next.querySelector('b'))), ((/Due in:\s*(\d+ days?)/.exec(nt) || [])[1] || '') ? 'in ' + (/Due in:\s*(\d+ days?)/.exec(nt) || [])[1] : ''); }
  }
  function listRows(tbody, box, cols) {
    if (!tbody) return 0;
    var n = 0, seen = {};
    var trs = tbody.querySelectorAll('tr.smb'); if (!trs.length) trs = tbody.querySelectorAll('tr:not(.header)');
    [].forEach.call(trs, function (tr) {
      var sp = spans(tr); if (sp.length < 2 || !sp[0].querySelector('a')) return;
      var a = sp[0].querySelector('a');
      if (seen[a.textContent.trim()]) return; seen[a.textContent.trim()] = 1;
      var r = el('a', 'rv-lrow'); r.href = a.getAttribute('href').replace(/^\/Dashboard/, '');
      r.appendChild(el('b', null, a.textContent.trim()));
      r.appendChild(el('span', 'rv-lrow-desc', tx(sp[1]) === '-' ? '' : tx(sp[1])));
      cols.forEach(function (c) { var v = tx(sp[c[0]]); r.appendChild(el('span', 'rv-lrow-' + c[1], v === '-' ? '' : v)); });
      box.appendChild(r); n++;
    });
    return n;
  }
  function rShares() { var b = P.shares.body; b.textContent = ''; var t = T('Shares Information'); P.shares.sub.textContent = tx(t && t.querySelector('.tile-header .section > span:last-of-type')).replace(/^Share count:\s*/i, ''); listRows(t, b, [[2, 'pill'], [3, 'num']]); }
  function rUsers() { var b = P.users.body; b.textContent = ''; var t = T('Users Information'); P.users.sub.textContent = tx(t && t.querySelector('.tile-header .section > span:last-of-type')).replace(/^User count:\s*/i, ''); listRows(t, b, [[2, 'num'], [3, 'num']]); }
  function rKv(key, tbody, sub) {
    var b = P[key].body; b.textContent = '';
    if (!tbody) { P[key].s.style.display = 'none'; return; }
    P[key].sub.textContent = sub || '';
    [].forEach.call(tbody.rows, function (tr, i) {
      if (i === 0 || tr.classList.contains('header')) return;
      var sp = spans(tr);
      if (sp.length && sp[0].classList.contains('w26')) {
        var label = tx(sp[0]);
        var cc = tr.cells[0].cloneNode(true); [].forEach.call(cc.querySelectorAll('span.w26'), function (x) { x.remove(); }); [].forEach.call(cc.querySelectorAll('br'), function (br) { br.replaceWith(' · '); });
        var val = tx(cc).replace(/^[·\s]+|[·\s]+$/g, '');
        if (!label) return;
        var r = el('div', 'rv-kv'); r.appendChild(el('span', null, label)); r.appendChild(el('b', null, val || '—')); b.appendChild(r);
      } else {
        var c0 = tr.cells[0] ? tr.cells[0].cloneNode(true) : null;
        if (c0) [].forEach.call(c0.querySelectorAll('br'), function (br) { br.replaceWith('\n'); });
        var lines = (c0 ? c0.textContent : '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
        lines.forEach(function (l) { var m = /^([^:]{2,40}):\s*(.+)$/.exec(l); var r = el('div', 'rv-kv'); if (m) { r.appendChild(el('span', null, m[1])); r.appendChild(el('b', null, m[2])); } else r.appendChild(el('b', 'rv-kv-wide', l)); b.appendChild(r); });
      }
    });
  }
  function rNet() {
    var b = P.net.body; b.textContent = '';
    var t = T('Interface Information'); if (!t) return;
    for (var i = 0; i < 8; i++) {
      var m = document.getElementById('main' + i); if (!m) break;
      var nmEl = m.parentElement && m.parentElement.querySelector('span.w26'); var name = nmEl ? tx(nmEl) : 'if' + i;
      var st = tx(m); var down = /down/i.test(st);
      var r = el('div', 'rv-kv' + (down ? ' rv-dim' : '')); var nm = el('span'); nm.appendChild(el('i', 'rv-dot ' + (down ? 'rv-idle' : /loopback/i.test(st) ? 'rv-idle' : 'rv-ok'))); nm.appendChild(document.createTextNode(name)); r.appendChild(nm); r.appendChild(el('b', null, st)); b.appendChild(r);
    }
    P.net.sub.textContent = '↓ ' + tx(document.getElementById('inbound')) + '   ↑ ' + tx(document.getElementById('outbound'));
  }

  /* ---- masonry for our panels ---- */
  var ROW = 8, GAP = 18, wide = window.matchMedia('(min-width: 769px)');
  function layout(box) {
    [].forEach.call(box.children, function (p) {
      if (!wide.matches || p.style.display === 'none') { p.style.gridRowEnd = ''; return; }
      var v = 'span ' + Math.max(1, Math.ceil((p.getBoundingClientRect().height + GAP) / ROW));
      if (p.style.gridRowEnd !== v) p.style.gridRowEnd = v;
    });
  }

  var mode = 'panels';
  try { mode = localStorage.getItem('rvDashMode') || 'panels'; } catch (e) {}
  function setMode(m) {
    mode = m; try { localStorage.setItem('rvDashMode', m); } catch (e) {}
    html.classList.toggle('rv-dash-panels', m === 'panels');
    html.classList.toggle('rv-dash-classic', m === 'classic');
    document.querySelectorAll('.rv-dash-mode button').forEach(function (b) { b.classList.toggle('rv-on', b.dataset.m === m); });
    if (m === 'classic') window.dispatchEvent(new Event('resize'));
  }

  function controls(head) {
    var bar2 = el('div', 'rv-strip-tools');
    var sw = el('div', 'rv-dash-mode');
    [['panels', 'Panels'], ['classic', 'Classic tiles']].forEach(function (v) { var b = el('button', null, v[1]); b.type = 'button'; b.dataset.m = v[0]; b.addEventListener('click', function () { setMode(v[0]); }); sw.appendChild(b); });
    bar2.appendChild(sw);
    var srv = document.querySelector('tbody.system .tile-ctrl');
    if (srv) [].forEach.call(srv.querySelectorAll('span.fa'), function (orig) {
      var b = el('button', 'rv-icon-btn'); b.type = 'button'; b.title = orig.getAttribute('title') || '';
      b.appendChild(el('i', orig.className.replace(/\bhand\b/, '').trim()));
      b.addEventListener('click', function () { orig.click(); });
      bar2.appendChild(b);
    });
    head.appendChild(bar2);
  }

  function renderAll() {
    [rDrives, rCpu, rSystem, rDocker, rParity, rShares, rUsers, rNet].forEach(function (f) { try { f(); } catch (e) { /* keep other panels alive */ } });
    try { rKv('ts', T('Tailscale'), ''); var mbs = tx(T('Motherboard Information') && T('Motherboard Information').querySelector('.tile-header .section > span')); rKv('mb', T('Motherboard Information'), /⋅/.test(mbs) ? '' : mbs); } catch (e) {}
  }

  function init() {
    var strip = document.querySelector('.rv-strip'), grid = document.querySelector('#displaybox div.grid');
    if (!strip || !grid || document.querySelector('.rv-panels')) return false;
    controls(strip.querySelector('.rv-strip-head'));
    var box = el('div', 'rv-panels');
    box.appendChild(panel('drives', 'fa-hdd-o', 'Drives', '/Main', 'tall'));
    box.appendChild(panel('cpu', 'fa-microchip', 'Processor', null));
    box.appendChild(panel('docker', 'fa-cubes', 'Docker', '/Docker'));
    box.appendChild(panel('system', 'fa-tasks', 'Memory & system storage', null));
    box.appendChild(panel('parity', 'fa-shield', 'Parity', '/Main'));
    box.appendChild(panel('shares', 'fa-folder-o', 'Shares', '/Shares'));
    box.appendChild(panel('net', 'fa-exchange', 'Network', '/Settings/NetworkSettings'));
    box.appendChild(panel('users', 'fa-users', 'Users', '/Users'));
    box.appendChild(panel('ts', 'fa-globe', 'Tailscale', '/Settings/Tailscale'));
    box.appendChild(panel('mb', 'fa-server', 'Motherboard', null));
    strip.parentNode.insertBefore(box, grid);
    setMode(mode);
    renderAll();
    var pend; function relayout() { cancelAnimationFrame(pend); pend = requestAnimationFrame(function () { layout(box); }); }
    if ('ResizeObserver' in window) { var ro = new ResizeObserver(relayout); [].forEach.call(box.children, function (p) { ro.observe(p); }); }
    setInterval(function () { if (mode === 'panels') { renderAll(); relayout(); } }, 2000);
    relayout();
    return true;
  }
  function tryInit(n) { if (!init() && n > 0) setTimeout(function () { tryInit(n - 1); }, 300); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { tryInit(50); });
  else tryInit(50);
})();

/* 5b. Main > Array Operation: the parity-check (line0..5) and mover (moverrow0..4) progress rows were one card
      per "label: value" line. Gather each set into one panel (progress bar + compact stat grid) that copies
      Unraid's live values; the original rows stay in the page, hidden, and keep being updated by Unraid. */
(function () {
  'use strict';
  if (!/^\/Main\/?$/.test(location.pathname)) return;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function txt(e) { return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }
  /* rows: [{ tr, label, value }] ; pctFrom: the value element whose text holds "(88.6 %)" */
  function panel(key, title, rows, pctFrom) {
    var first = rows[0].tr, tb = first.parentNode;
    var tr = tb.querySelector('tr.rv-prog[data-key="' + key + '"]');
    if (!tr) {
      tr = el('tr', 'rv-prog'); tr.dataset.key = key;
      var td = el('td'); td.colSpan = 3; tr.appendChild(td);
      var head = el('div', 'rv-prog-head'); head.appendChild(el('b', null, title)); head.appendChild(el('span', 'rv-prog-pct')); td.appendChild(head);
      var bar = el('div', 'rv-mini-bar rv-big rv-prog-bar'); bar.appendChild(el('span')); td.appendChild(bar);
      td.appendChild(el('div', 'rv-prog-grid'));
      tb.insertBefore(tr, first);
    }
    var grid = tr.querySelector('.rv-prog-grid'); grid.textContent = '';
    rows.forEach(function (r) {
      r.tr.classList.add('rv-prog-src');
      var v = txt(r.value); if (!v) return;
      var c = el('div', 'rv-prog-kv'); c.appendChild(el('span', null, r.label.replace(/:\s*$/, ''))); c.appendChild(el('b', null, v)); grid.appendChild(c);
    });
    var m = /([\d.]+)\s*%/.exec(txt(pctFrom));
    tr.querySelector('.rv-prog-pct').textContent = m ? m[1] + '%' : '';
    tr.querySelector('.rv-prog-bar').style.display = m ? '' : 'none';
    tr.querySelector('.rv-prog-bar > span').style.width = m ? Math.min(100, parseFloat(m[1])) + '%' : '0';
    tr.hidden = !grid.children.length;
  }
  function scan() {
    var lines = [0, 1, 2, 3, 4, 5].map(function (i) { return document.getElementById('line' + i); }).filter(Boolean);
    if (lines.length) {
      var head = lines[0].closest('tbody') && [].filter.call(lines[0].closest('tbody').rows, function (r) { return /in progress|paused/i.test(txt(r.cells[0])); })[0];
      panel('parity', head ? txt(head.cells[0]).replace(/\.$/, '') : 'Progress',
        lines.map(function (v) { var tr = v.closest('tr'); return { tr: tr, label: txt(tr.cells[0]), value: v }; }), document.getElementById('line2'));
    }
    var movers = [0, 1, 2, 3, 4].map(function (i) { return document.getElementById('moverrow' + i); }).filter(Boolean);
    if (movers.length) {
      var live = movers.filter(function (tr) { return !tr.hidden; });
      var mt = document.querySelector('tr.rv-prog[data-key="mover"]');
      if (!live.length) { if (mt) mt.hidden = true; movers.forEach(function (tr) { tr.classList.add('rv-prog-src'); }); }
      else panel('mover', 'Mover running', live.map(function (tr, i) {
        var t = tr.querySelector('[id^="movertitle"]'), v = tr.querySelector('[id^="moverline"]');
        return { tr: tr, label: txt(t), value: v };
      }), document.getElementById('moverline2'));
    }
  }
  function init() {
    var anyTable = document.querySelector('table.ArrayOperation-Table');
    if (!anyTable) return false;
    scan();
    var t; var mo = new MutationObserver(function (recs) {
      if (recs.every(function (r) { return r.target.closest && r.target.closest('tr.rv-prog'); })) return;
      clearTimeout(t); t = setTimeout(scan, 150);
    });
    document.querySelectorAll('table.ArrayOperation-Table').forEach(function (tb) { mo.observe(tb, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] }); });
    return true;
  }
  function tryInit(n) { if (!init() && n > 0) setTimeout(function () { tryInit(n - 1); }, 300); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { tryInit(30); });
  else tryInit(30);
})();

/* 5c. Main > Array Operation, "parity first": a ring (days since the last check, or progress during one),
      parity stats and actions beside it, and one row for the array state and every other action.
      Built from Unraid's live controls, which stay in the page (hidden): our buttons press theirs, and their
      labels / disabled states are copied on every change. Only when the array is Started with nothing
      unusual on the page (no Format prompt); any other state keeps the per-row cards. */
(function () {
  'use strict';
  if (!/^\/Main\/?$/.test(location.pathname)) return;
  var NS = 'http://www.w3.org/2000/svg', C = 2 * Math.PI * 42;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function txt(e) { return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }
  function proxy(orig, label, cls, title) {
    var b = el('button', 'rv-btn' + (cls ? ' ' + cls : ''), label || orig.value || txt(orig));
    b.type = 'button'; b.disabled = !!orig.disabled; if (title) b.title = title;
    b.addEventListener('click', function () { if (!orig.disabled) orig.click(); });
    return b;
  }
  function check(orig, label) {
    var l = el('label', 'rv-aop-check'), c = el('input'); c.type = 'checkbox'; c.checked = orig.checked;
    c.addEventListener('change', function () { orig.checked = c.checked; orig.dispatchEvent(new Event('change', { bubbles: true })); });
    l.appendChild(c); l.appendChild(document.createTextNode(' ' + label)); return l;
  }
  function kv(box, k, v, cls) { if (!v) return; var d = el('div', cls || ''); d.appendChild(el('span', null, k)); d.appendChild(el('b', null, v)); box.appendChild(d); }
  var DAYWORDS = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen','twenty','twenty-one','twenty-two','twenty-three','twenty-four','twenty-five','twenty-six','twenty-seven','twenty-eight','twenty-nine','thirty'];
  function shortDur(s) {                       /* "2 days, 14 hours, 44 minutes, 47 seconds" -> "2 d 14 h" */
    var parts = []; (s || '').replace(/(\d+)\s*(day|hour|minute|second)s?/g, function (_, n, u) { parts.push(n + ' ' + { day: 'd', hour: 'h', minute: 'min', second: 's' }[u]); });
    return parts.slice(0, 2).join(' ') || s;
  }
  function ring(pct, mode, big, small) {
    var svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('class', 'rv-aop-ring rv-' + mode);
    [['rv-ring-track', 0], ['rv-ring-fill', 1]].forEach(function (c) {
      var k = document.createElementNS(NS, 'circle'); k.setAttribute('cx', 50); k.setAttribute('cy', 50); k.setAttribute('r', 42); k.setAttribute('class', c[0]);
      if (c[1]) { k.setAttribute('stroke-dasharray', C.toFixed(1)); k.setAttribute('stroke-dashoffset', (C * (1 - Math.max(0, Math.min(1, pct)))).toFixed(1)); k.setAttribute('transform', 'rotate(-90 50 50)'); }
      svg.appendChild(k);
    });
    [[big, small ? 47 : 55, 'rv-ring-big'], [small, 63, 'rv-ring-small']].forEach(function (t) {
      if (!t[0]) return; var e = document.createElementNS(NS, 'text'); e.setAttribute('x', 50); e.setAttribute('y', t[1]); e.setAttribute('text-anchor', 'middle'); e.setAttribute('class', t[2]); e.textContent = t[0]; svg.appendChild(e);
    });
    return svg;
  }

  var host, box;
  function render() {
    var stop = document.getElementById('stop-button');
    if (!stop || document.getElementById('btnFormat')) { if (host) host.classList.remove('rv-aop-on'); return; }
    host = stop.closest('.content') || stop.closest('[role=tabpanel]'); if (!host) return;
    host.classList.add('rv-aop-on');
    if (!box || !box.isConnected) { box = el('section', 'rv-aop'); host.insertBefore(box, host.firstChild); }
    box.textContent = '';
    var statusTb = stop.closest('tbody');
    var rows = statusTb ? [].slice.call(statusTb.rows) : [];
    var hist = statusTb && statusTb.querySelector('input[onclick*="parityHistory"]');
    var histRow = hist && hist.closest('tr');
    var pause = document.getElementById('pauseButton'), cancel = document.getElementById('cancelButton');
    var running = !!(pause || cancel);
    var paused = running && pause && /resume/i.test(pause.getAttribute('onclick') || '');

    /* ---- parity block ---- */
    var top = el('div', 'rv-aop-top');
    var main = el('div', 'rv-aop-main');
    var head = el('div', 'rv-aop-head');
    var title = el('div', 'rv-aop-title'); head.appendChild(title);
    var acts = el('div', 'rv-aop-acts'); head.appendChild(acts);
    var stats = el('div', 'rv-aop-kv');
    var note = el('div', 'rv-aop-note');
    var svg;
    if (running) {
      var runRow = rows.filter(function (r) { return r.contains(pause || cancel); })[0];
      var pos = txt(document.getElementById('line2')), m = /([\d.]+)\s*%/.exec(pos), pct = m ? parseFloat(m[1]) : 0;
      var size = txt(document.getElementById('line0'));
      title.textContent = (txt(runRow && runRow.cells[0]).replace(/\.$/, '') || 'Parity operation') + (paused ? ' (paused)' : '');
      svg = ring(pct / 100, paused ? 'paused' : 'running', m ? (pct >= 100 ? '100' : pct.toFixed(1)) + '%' : '…', paused ? 'paused' : '');
      kv(stats, 'Position', pos.replace(/\s*\([\d.\s%]+\)/, '') + (size ? ' of ' + size : ''));
      kv(stats, 'Speed', txt(document.getElementById('line3')).replace(/sec$/, 's'));
      kv(stats, 'Finishes in', txt(document.getElementById('line4')));
      kv(stats, 'Elapsed', txt(document.getElementById('line1')));
      var errL = document.getElementById('line5'); if (errL) kv(stats, txt(errL.closest('tr').cells[0]).replace(/:$/, ''), txt(errL), txt(errL) !== '0' && txt(errL) ? 'rv-bad' : '');
      if (pause) acts.appendChild(proxy(pause, null, 'rv-btn-primary'));
      if (cancel) acts.appendChild(proxy(cancel, null, 'rv-btn-danger'));
      var startedTxt = histRow ? txt(histRow.cells[2]) : '';
      if (startedTxt) note.textContent = startedTxt;
    } else {
      var checkBtn = statusTb && statusTb.querySelector('input[name="cmdCheck"], input[name="cmdCheckSync"], input[name="cmdCheckClear"]');
      var checkRow = checkBtn && checkBtn.closest('tr');
      var lastTd = histRow && histRow.cells[2], last = txt(lastTd);
      var t0 = checkRow ? txt(checkRow.cells[0]).replace(/\.$/, '') : '';
      var incomplete = /incomplete/i.test(last), errs = (/(\d+)\s*error/i.exec(last) || [])[1];
      var bad = incomplete || (errs && errs !== '0');
      title.textContent = t0 || (checkBtn ? 'Parity' : 'Array');
      var ago = (/\(([^)]*)\)/.exec(last) || [])[1] || '';
      /* stock day_count() spells 2-30 as words ("two days ago", "twenty-one days ago") and uses digits above 30 */
      var dm = /([a-z\d-]+)\s*days?\s*ago/i.exec(ago), dn = dm ? (/^\d+$/.test(dm[1]) ? +dm[1] : DAYWORDS.indexOf(dm[1].toLowerCase())) : -1;
      var big = dn > 1 ? dn + ' d' : dn === 1 || /yesterday/i.test(ago) ? '1 d' : dn === 0 || /today/i.test(ago) ? 'today' : '';
      svg = ring(1, bad ? 'warn' : 'ok', big || (last ? '✓' : '–'), big && big !== 'today' ? 'since check' : (big ? 'checked' : ''));
      var date = lastTd && lastTd.querySelector('b, strong');
      kv(stats, incomplete ? 'Last check (incomplete)' : 'Last check', date ? txt(date).replace(/\s*\([^)]*\)\s*$/, '') : '');
      var dur = (/Duration:\s*([^.]+?)(?:\.|$)/i.exec(last) || [])[1]; kv(stats, 'Duration', dur ? shortDur(dur) : '');
      var spd = (/Average speed:\s*([\d.]+\s*\S+)/i.exec(last) || [])[1]; kv(stats, 'Avg speed', spd);
      if (errs != null) kv(stats, 'Errors', errs, errs !== '0' ? 'rv-bad' : '');
      var code = (/Error code:\s*([^.]+)/i.exec(last) || [])[1]; kv(stats, 'Error code', code, 'rv-bad');
      if (checkBtn) acts.appendChild(proxy(checkBtn, null, 'rv-btn-primary'));
      var corr = checkRow && checkRow.querySelector('input[name="optionCorrect"]');
      if (corr) main.appendChild(check(corr, 'Write corrections to parity'));
    }
    if (hist) acts.appendChild(proxy(hist, 'History'));
    var sched = statusTb && statusTb.querySelector('a[href*="Scheduler"]');
    if (sched) { var sl = el('a', 'rv-aop-link', 'Schedule'); sl.href = sched.getAttribute('href'); acts.appendChild(sl); }
    main.insertBefore(head, main.firstChild);
    main.insertBefore(stats, head.nextSibling);
    if (note.textContent) main.appendChild(note);
    top.appendChild(svg); top.appendChild(main);
    box.appendChild(top);

    /* mover progress, when it runs */
    var mv = [0, 1, 2, 3, 4].map(function (i) { return document.getElementById('moverrow' + i); }).filter(function (r) { return r && !r.hidden; });
    if (mv.length) {
      var mp = el('div', 'rv-aop-mover'); mp.appendChild(el('b', null, 'Mover running'));
      var mk = el('div', 'rv-aop-kv'); mv.forEach(function (r) { kv(mk, txt(r.querySelector('[id^="movertitle"]')).replace(/:$/, ''), txt(r.querySelector('[id^="moverline"]'))); });
      mp.appendChild(mk); box.appendChild(mp);
    }

    /* ---- array state + everything else ---- */
    var foot = el('div', 'rv-aop-foot');
    var st = el('div', 'rv-aop-state');
    var orb = rows[0] && rows[0].querySelector('i[class*="orb"], i.fa-circle, i.fa-warning, i.fa-square');
    var oc = orb ? orb.className : '';
    st.appendChild(el('span', 'rv-aop-dot ' + (/green/.test(oc) ? 'rv-ok' : /yellow|orange/.test(oc) ? 'rv-warn' : /red/.test(oc) ? 'rv-err' : 'rv-ok')));
    /* the cell holds the orb's tooltip ("Started, array protected") plus a short <strong>Started</strong> */
    var sc = rows[0] && rows[0].cells[0], tip = sc && sc.querySelector('a.info > span'), strong = sc && sc.querySelector('strong, b');
    st.appendChild(el('b', null, txt(tip) || txt(strong) || 'Started'));
    if (strong && /maintenance/i.test(txt(sc))) st.appendChild(el('span', 'rv-aop-note', 'Maintenance mode'));
    var stopTxt = txt(document.getElementById('stop-text')).replace(/^[\s-]+/, '');
    st.appendChild(proxy(stop, 'Stop array', 'rv-btn-danger', stopTxt || 'Takes the array and its shares offline'));
    foot.appendChild(st);
    var ops = el('div', 'rv-aop-ops');
    var up = document.getElementById('spinup-button'), dn = document.getElementById('spindown-button');
    var grp = function (label, items) { items = items.filter(Boolean); if (!items.length) return; var g = el('div', 'rv-aop-grp'); g.appendChild(el('span', null, label)); items.forEach(function (i) { g.appendChild(i); }); ops.appendChild(g); };
    grp('Disks', [up && proxy(up, 'Spin up', '', 'Spin up all disks'), dn && proxy(dn, 'Spin down', '', 'Spin down all disks')]);
    var mover = document.getElementById('mover-button');
    var mtxt = txt(document.getElementById('mover-text'));
    grp('Mover', [mover && proxy(mover, mover.value, '', mtxt.replace(/^Disabled\s*--\s*/i, '') || 'Move cached files to the array')]);
    var rb = document.querySelector('input[name="reboot"]'), sd = document.querySelector('input[name="shutdown"]'), safe = document.querySelector('input[name="safemode"]');
    grp('Power', [rb && proxy(rb, null, '', 'Clean system reset'), sd && proxy(sd, null, '', 'Clean power down'), safe && check(safe, 'Safe mode')]);
    foot.appendChild(ops);
    box.appendChild(foot);
  }
  function init() {
    var stop = document.getElementById('stop-button');
    var any = document.querySelector('table.ArrayOperation-Table');
    if (!any) return false;
    render();
    var panel = (stop && (stop.closest('.content') || stop.closest('[role=tabpanel]'))) || any.closest('.content') || any.parentNode;
    var t; new MutationObserver(function (recs) {
      if (recs.every(function (r) { return r.target.closest && r.target.closest('.rv-aop'); })) return;
      clearTimeout(t); t = setTimeout(render, 120);
    }).observe(panel, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'value', 'onclick'] });
    return true;
  }
  function tryInit(n) { if (!init() && n > 0) setTimeout(function () { tryInit(n - 1); }, 300); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { tryInit(30); });
  else tryInit(30);
})();

/* 6. Docker page header: title, live counts and all page actions in one place
      (buttons press Unraid's own; FolderView's view toggles are moved in, not copied) */
(function () {
  'use strict';
  if (!/^\/Docker\/?$/.test(location.pathname)) return;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  var stats = {};
  function count() {
    var run = 0, total = 0, upd = 0;
    /* read only the status fields: names can hold digits or words (FolderView3's incognito mode renames
       folders "Folder 1", which turned "Folder 1" + "1/1 started" into "11/1 started") */
    document.querySelectorAll('#docker_list > tr.folder').forEach(function (tr) {
      var st = tr.querySelector('.folder-state');
      var m = /(\d+)\s*\/\s*(\d+)/.exec(st ? st.textContent : ''); if (m) { run += +m[1]; total += +m[2]; }
      var up = tr.querySelector('.folder-update'); if (up && /apply update/i.test(up.textContent)) upd++;
    });
    document.querySelectorAll('#docker_list > tr.sortable:not(.folder):not(.folder-element)').forEach(function (tr) {
      if (tr.style.display === 'none') return;
      var st = tr.querySelector('td.ct-name .state'); if (!st) return;
      total++; if (/^started/i.test(st.textContent.trim())) run++;
      var up = tr.querySelector('td.updatecolumn'); if (up && /apply update/i.test(up.textContent)) upd++;
    });
    return { run: run, stop: Math.max(0, total - run), total: total, upd: upd };
  }
  function render() {
    var c = count();
    stats.sub.textContent = c.total + ' containers in ' + document.querySelectorAll('#docker_list > tr.folder').length + ' folders';
    stats.run.querySelector('b').textContent = c.run;
    stats.stop.querySelector('b').textContent = c.stop;
    stats.stop.classList.toggle('rv-zero', !c.stop);
    stats.upd.querySelector('b').textContent = c.upd;
    stats.upd.classList.toggle('rv-zero', !c.upd);
    if (!stats.folder) {
      var fo = document.querySelector('#displaybox .js-actions input[onclick^="createFolderBtn"]');
      if (fo) { stats.folder = btn('Folder', 'fa-folder-o', fo); stats.actions.insertBefore(stats.folder, stats.actions.lastChild); }
    }
  }
  function btn(label, icon, orig, cls) {
    var b = el('button', 'rv-btn' + (cls ? ' ' + cls : '')); b.type = 'button';
    if (icon) b.appendChild(el('i', 'fa ' + icon));
    b.appendChild(document.createTextNode((icon ? ' ' : '') + label));
    b.addEventListener('click', function () { orig.click(); });
    return b;
  }
  function init() {
    var acts = document.querySelector('#displaybox .js-actions');
    var list = document.getElementById('docker_list');
    if (!acts || !list || document.querySelector('.rv-dock-head')) return false;
    var find = function (fn) { return acts.querySelector('input[onclick^="' + fn + '"], button[onclick^="' + fn + '"]'); };
    var head = el('section', 'rv-dock-head');
    var left = el('div', 'rv-dh-left');
    var ic = el('div', 'rv-dh-icon'); ic.appendChild(el('i', 'fa fa-cubes')); left.appendChild(ic);
    var tt = el('div', 'rv-dh-title'); tt.appendChild(el('h2', null, 'Docker')); stats.sub = el('span', 'rv-dh-sub'); tt.appendChild(stats.sub); left.appendChild(tt);
    head.appendChild(left);
    var chips = el('div', 'rv-dh-stats');
    [['run', 'Running', 'rv-good'], ['stop', 'Stopped', 'rv-badc'], ['upd', 'Updates', 'rv-warnc']].forEach(function (s) {
      var d = el('div', 'rv-dh-stat ' + s[2]); d.appendChild(el('b', null, '–')); d.appendChild(el('span', null, s[1])); chips.appendChild(d); stats[s[0]] = d;
    });
    head.appendChild(chips);
    var right = el('div', 'rv-dh-actions');
    var tvm = document.querySelector('#displaybox .ToggleViewMode');
    if (tvm) right.appendChild(tvm);
    var add = find('addContainer');
    stats.actions = right;
    if (add) right.appendChild(btn('Add container', 'fa-plus', add, 'rv-btn-primary'));
    head.appendChild(right);
    var bulk = el('div', 'rv-dh-bulk');
    [['startAll', 'Start all', 'fa-play'], ['stopAll', 'Stop all', 'fa-stop'], ['pauseAll', 'Pause all', 'fa-pause'], ['resumeAll', 'Resume all', 'fa-play-circle-o'],
     ['checkAll', 'Check for updates', 'fa-refresh'], ['updateAll', 'Update all', 'fa-cloud-download'], ['contSizes', 'Container sizes', 'fa-pie-chart']].forEach(function (a) {
      var o = find(a[0]); if (o) bulk.appendChild(btn(a[1], a[2], o, 'rv-btn-ghost'));
    });
    head.appendChild(bulk);
    var host = list.closest('.TableContainer') || list.closest('table');
    host.parentNode.insertBefore(head, host);
    document.documentElement.classList.add('rv-docker-on');
    render();
    new MutationObserver(function () { clearTimeout(init.t); init.t = setTimeout(render, 200); }).observe(list, { childList: true, subtree: true, characterData: true });
    setTimeout(render, 1500); setTimeout(render, 4000);
    return true;
  }
  function tryInit(n) { if (!init() && n > 0) setTimeout(function () { tryInit(n - 1); }, 300); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { tryInit(40); });
  else tryInit(40);
})();


/* 6b. Docker folders: the expand chevron sits right after the folder name, and a click anywhere else in
      the header row (not the name, which edits the folder, or the icon, which opens its menu) expands it.
      FolderView3's own button is moved, not copied: it finds it by class and flips the icon itself. */
(function () {
  'use strict';
  if (!/^\/Docker\/?$/.test(location.pathname)) return;
  function place() {
    document.querySelectorAll('#docker_list > tr.folder .folder-name-sub > button.folder-dropdown').forEach(function (b) {
      var name = b.parentElement.querySelector('a.folder-appname');
      if (!name) return;
      name.parentNode.insertBefore(b, name.nextSibling);
      b.classList.add('rv-fchev');
      b.setAttribute('aria-label', 'Show containers');
    });
  }
  function init() {
    var list = document.getElementById('docker_list');
    if (!list || !list.querySelector('tr.folder')) return false;
    place();
    list.addEventListener('click', function (e) {
      var head = e.target.closest('tr.folder td.folder-name');
      if (!head || e.target.closest('a, button, input, .folder-hand, .hand')) return;
      var b = head.querySelector('button.folder-dropdown');
      if (b) b.click();
    });
    /* FolderView3 rebuilds the list on reload / view toggles: put the chevrons back */
    var t; new MutationObserver(function () { clearTimeout(t); t = setTimeout(place, 100); }).observe(list, { childList: true });
    return true;
  }
  function tryInit(n) { if (!init() && n > 0) setTimeout(function () { tryInit(n - 1); }, 300); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { tryInit(40); });
  else tryInit(40);
})();

/* 7. Disk pages (/Main/Device?name=...): a header with identity, SMART health, space and bay position,
      plus compact previous/next links. Data comes from the page's own SMART tabs, bays.json and
      the last snapshot the Main page saved. */
(function () {
  'use strict';
  if (!/\/Device\/?$/.test(location.pathname) || !/[?&]name=/.test(location.search)) return;
  var cfg = window.unraidRevampBays || {};
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function label(k) { return (k || '').replace(/^parity(\d*)$/, function (_, n) { return 'Parity' + (n ? ' ' + n : ''); }).replace(/^disk(\d+)$/, 'Disk $1').replace(/^([a-z])/, function (c) { return c.toUpperCase(); }); }
  function attrs() {
    var out = {};
    document.querySelectorAll('[role=tabpanel] table.unraid tbody tr').forEach(function (tr) {
      var c = tr.cells; if (c.length < 10) return;
      out[c[0].textContent.trim()] = { name: c[1].textContent.trim(), raw: c[9].textContent.trim(), failed: c[8].textContent.trim() };
    });
    return out;
  }
  /* NVMe drives have no numbered attributes: smartctl's health log shows as "-", name, value rows */
  function nvme() {
    var out = {};
    document.querySelectorAll('[role=tabpanel] table.unraid tbody tr').forEach(function (tr) {
      var c = tr.cells; if (c.length !== 3 || c[0].textContent.trim() !== '-') return;
      out[c[1].textContent.replace(/\s+/g, ' ').trim().toLowerCase()] = c[2].textContent.trim();
    });
    return out;
  }
  function num(s) { return parseFloat(String(s || '').replace(/,/g, '')); }
  function ident() {
    var out = {};
    document.querySelectorAll('[role=tabpanel] table.unraid tr').forEach(function (tr) {
      var c = tr.cells; if (c.length !== 2) return;
      var k = c[0].textContent.trim().replace(/:$/, ''); if (k && !(k in out)) out[k] = c[1].textContent.trim();
    });
    return out;
  }
  function stat(lbl, val, sub, cls) {
    var s = el('div', 'rv-dk-stat' + (cls ? ' ' + cls : ''));
    s.appendChild(el('span', 'rv-dk-stat-l', lbl)); s.appendChild(el('b', null, val || '—')); if (sub) s.appendChild(el('em', null, sub));
    return s;
  }
  function ago(t) { var m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; }

  function build() {
    var nav = document.querySelector('nav.tabs');
    if (!nav) return false;
    var prevHead = document.querySelector('.rv-diskhead');
    if (prevHead) prevHead.remove();
    var key = (/[?&]name=([^&]+)/.exec(location.search) || [])[1] || '';
    var A = attrs(), I = ident(), N = nvme();
    /* only real health-log fields count: smartctl error messages (e.g. USB bridges) also come as "-" rows */
    var isNvme = 'percentage used' in N || 'media and data integrity errors' in N || 'available spare' in N;
    var noSmart = !isNvme && !Object.keys(A).length && !I['SMART overall-health'];
    var form = document.querySelector('[role=tabpanel] form');
    var ftxt = form ? form.innerText : '';
    var idLine = (/Identification:\s*\n?\s*(.+)/.exec(ftxt) || [])[1] || '';
    var dev = (/\((\w+)\)\s*$/.exec(idLine) || [])[1];
    var serial = I['Serial number'] || (/_([^\s_]+)\s*\(/.exec(idLine) || [])[1] || '';
    var fs = (/File system type:\s*\n?\s*(\S+)/.exec(ftxt) || [])[1];
    var fsStatus = ((/File system status:\s*\n?\s*(.+)/.exec(ftxt) || [])[1] || '').trim();
    var bay = (cfg.bays || []).filter(function (b) { return b.serial === serial; })[0];
    var health = I['SMART overall-health'] || '';

    var head = el('section', 'rv-diskhead');
    var top = el('div', 'rv-dk-top');
    var ic = el('div', 'rv-dk-icon'); ic.appendChild(el('i', 'fa fa-hdd-o')); top.appendChild(ic);
    var t = el('div', 'rv-dk-title');
    t.appendChild(el('h2', null, label(key)));
    var cap = (/\[([^\]]+)\]/.exec(I['User capacity'] || I['Total NVM capacity'] || '') || [])[1];
    var model = I['Device model'] || I['Model number'] || idLine.replace(/\s*\(\w+\)\s*$/, '').replace(new RegExp('_' + serial.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'), '').replace(/_/g, ' ');
    t.appendChild(el('span', 'rv-dk-sub', [model, cap, I['Rotation rate'] || (isNvme ? 'NVMe SSD' : '')].filter(Boolean).join(' · ')));
    top.appendChild(t);
    /* previous / next */
    var orig = document.querySelector('.menuNavButtonsTabbed');
    if (orig) {
      var links = orig.querySelectorAll('a[href*="name="]');
      var pn = el('div', 'rv-dk-nav');
      [].forEach.call(links, function (a, i) {
        var k = (/name=([^&]+)/.exec(a.getAttribute('href')) || [])[1];
        var l = el('a', 'rv-dk-navbtn' + (i === 0 ? ' rv-prev' : ' rv-next')); l.href = a.getAttribute('href');
        if (i === 0) { l.appendChild(el('i', 'fa fa-chevron-left')); l.appendChild(el('span', null, label(k))); }
        else { l.appendChild(el('span', null, label(k))); l.appendChild(el('i', 'fa fa-chevron-right')); }
        l.title = (i === 0 ? 'Previous: ' : 'Next: ') + label(k);
        pn.appendChild(l);
      });
      top.appendChild(pn);
    }
    head.appendChild(top);

    var tags = el('div', 'rv-dk-tags');
    var hp = el('span', 'rv-tag rv-dk-health ' + (/pass/i.test(health) ? 'rv-ok' : health ? 'rv-bad' : ''), health ? 'SMART ' + health.toLowerCase() : 'SMART n/a');
    tags.appendChild(hp);
    [serial ? 'Serial ' + serial : '', dev ? '/dev/' + dev : '', fs, I['Firmware version'] ? 'FW ' + I['Firmware version'] : ''].forEach(function (x) { if (x) tags.appendChild(el('span', 'rv-tag', x)); });
    head.appendChild(tags);

    var body = el('div', 'rv-dk-body');
    var stats = el('div', 'rv-dk-stats');
    var temp = A['194'] || A['190'];
    var tNow = temp ? parseFloat(temp.raw) : num(N['temperature']), tMM = temp ? (/min\/max\s*([\d/]+)/.exec(temp.raw) || [])[1] : '';
    var snap = null;
    try { snap = (JSON.parse(localStorage.getItem('rvDiskSnap') || '{}') || {})[key] || (JSON.parse(localStorage.getItem('rvPoolSnap') || '{}') || {})[key]; } catch (e) {}
    if (isNaN(tNow) && snap) tNow = rvTemp.toC(snap.temp);
    var tl = rvTemp.level(tNow);
    stats.appendChild(stat('Temperature', rvTemp.show(tNow, true), tMM ? 'min/max ' + tMM.split('/').map(function (v) { return Math.round(rvTemp.fromC(+v)); }).join(' / ') + ' °' + rvTemp.unit() : '', tl === 'hot' ? 'rv-bad' : tl === 'warm' ? 'rv-warmv' : ''));
    var pohRaw = A['9'] ? A['9'].raw : N['power on hours'];
    stats.appendChild(stat('Powered on', pohRaw ? ((/\(([^)]+)\)/.exec(pohRaw) || [])[1] || pohRaw).replace(/,\s*\d+h$/, '').replace(/(\d+)y, (\d+)m, (\d+)d/, '$1 y $2 m $3 d') : '—', pohRaw ? num(pohRaw).toLocaleString() + ' hours' : ''));
    if (isNvme) {
      /* SSD health: media errors, wear, and the controller's critical-warning flags */
      var media = N['media and data integrity errors'], mErr = num(media);
      stats.appendChild(stat('Media errors', media != null ? String(mErr) : '—', 'media and data integrity', mErr ? 'rv-bad' : media != null ? 'rv-okv' : ''));
      var wear = num(N['percentage used']);
      if (!isNaN(wear)) stats.appendChild(stat('Wear', wear + '% used', N['ssd endurance remaining'] ? N['ssd endurance remaining'].replace(/\s+%/, '%') + ' endurance left' : 'rated endurance', wear >= 100 ? 'rv-bad' : wear >= 80 ? 'rv-warmv' : 'rv-okv'));
      var cw = N['critical warning'];
      if (cw && !/^0x0+$/i.test(cw)) stats.appendChild(stat('Critical warning', cw, 'reported by the drive', 'rv-bad'));
    } else {
      var bad = ['5', '197', '198'].reduce(function (n, k) { return n + (A[k] ? num(A[k].raw) || 0 : 0); }, 0);
      var anyAttr = A['5'] || A['197'];
      stats.appendChild(stat('Bad sectors', anyAttr ? String(bad) : '—', anyAttr ? 'reallocated + pending + uncorrectable' : 'SMART not read', bad ? 'rv-bad' : anyAttr ? 'rv-okv' : ''));
      var crc = A['199'];
      if (crc) stats.appendChild(stat('Cable CRC errors', crc.raw, 'interface errors', num(crc.raw) ? 'rv-warmv' : 'rv-okv'));
    }
    if (noSmart && key === 'flash') body.appendChild(el('div', 'rv-dk-space rv-dk-note', 'USB boot device: it reports no SMART data.'));
    else body.appendChild(stats);

    if (snap && snap.used && !/^parity/.test(key)) {
      var sp = el('div', 'rv-dk-space');
      var u = parseFloat(snap.used), sz = parseFloat(snap.size);
      var unit = function (s) { var m = /([KMGTP]?)B/.exec(s || ''); return m ? Math.pow(1000, 'KMGTP'.indexOf(m[1]) + 1) : 1; };
      var pct = u && sz ? Math.min(100, u * unit(snap.used) / (sz * unit(snap.size)) * 100) : 0;
      var row = el('div', 'rv-dk-space-row'); row.appendChild(el('b', null, snap.used + ' used')); row.appendChild(el('span', null, snap.free + ' free of ' + snap.size));
      sp.appendChild(row);
      var bar = el('div', 'rv-mini-bar rv-big' + (pct >= 90 ? ' rv-full' : '')); var f = el('span'); f.style.width = pct.toFixed(1) + '%'; bar.appendChild(f); sp.appendChild(bar);
      sp.appendChild(el('em', null, [Math.round(pct) + '% full', snap.pool && snap.devices > 1 ? 'whole ' + snap.pool + ' pool' : '', fsStatus, 'from Main ' + ago(snap.t)].filter(Boolean).join(' · ')));
      body.appendChild(sp);
    } else if (/^parity/.test(key)) {
      body.appendChild(el('div', 'rv-dk-space rv-dk-note', 'Parity drive: holds no files, protects the array.'));
    }

    if (bay && cfg.columns) {
      var bx = el('div', 'rv-dk-bay');
      var g = el('div', 'rv-dk-baygrid'); g.style.setProperty('--rv-cols', cfg.columns);
      for (var r = 1; r <= cfg.rows; r++) {
        var ri = cfg.row1 === 'bottom' ? cfg.rows + 1 - r : r;
        for (var c = 1; c <= cfg.columns; c++) {
          var other = cfg.bays.filter(function (b) { return b.col === c && b.row === ri; })[0];
          var cell = el(other && other.name ? 'a' : 'span', 'rv-dk-baycell' + (other === bay ? ' rv-here' : ''));
          if (other && other.name) { cell.href = '/Main/Device?name=' + other.name; cell.title = label(other.name); }
          g.appendChild(cell);
        }
      }
      bx.appendChild(g);
      bx.appendChild(el('span', null, 'Column ' + bay.col + ', row ' + bay.row + ' · HBA port ' + bay.hba));
      body.appendChild(bx);
    }
    head.appendChild(body);
    nav.parentNode.insertBefore(head, nav);
    document.documentElement.classList.add('rv-disk-on');
    return true;
  }
  function tryInit(n) {
    if (!build()) { if (n > 0) setTimeout(function () { tryInit(n - 1); }, 300); return; }
    /* SMART tabs and the prev/next buttons arrive after load: rebuild as they do */
    var t, panels = document.querySelectorAll('[role=tabpanel]');
    var mo = new MutationObserver(function () { clearTimeout(t); t = setTimeout(build, 250); });
    panels.forEach(function (p) { mo.observe(p, { childList: true, subtree: true }); });
    var tc = document.querySelector('nav.tabs'); if (tc) mo.observe(tc, { childList: true, subtree: true });
    setTimeout(function () { mo.disconnect(); }, 30000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { tryInit(30); });
  else tryInit(30);
})();

/* 8. Main > Pool Devices and Boot Device as cards, built from Unraid's live rows (tables stay, hidden) */
(function () {
  'use strict';
  if (!/^\/Main\/?$/.test(location.pathname)) return;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function tx(e) { return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }
  function io(td) { if (!td) return ''; var r = td.querySelector('.diskio'); return tx(r || td); }
  function used(td) { var s = td && td.querySelector('.usage-disk > span:last-child'); return tx(s || td); }
  function pctOf(td) { var s = td && td.querySelector('.usage-disk > span[style*="width"]'); return s ? parseFloat(s.style.width) : NaN; }
  function state(td) { var o = td && td.querySelector('i.orb'); var c = o ? o.className : ''; return /green-orb/.test(c) ? 'ok' : /red-orb/.test(c) ? 'err' : /yellow-orb|blue-orb/.test(c) ? 'warn' : 'idle'; }
  function bar(p) { var b = el('div', 'rv-mini-bar rv-big' + (p >= 90 ? ' rv-full' : '')); var f = el('span'); f.style.width = (isNaN(p) ? 0 : p) + '%'; b.appendChild(f); return b; }
  function kv(box, l, v, cls) { var d = el('div', 'rv-pc-kv' + (cls ? ' ' + cls : '')); d.appendChild(el('span', null, l)); d.appendChild(el('b', null, v || '—')); box.appendChild(d); }

  function actions(cells, links) {
    var row = el('div', 'rv-pc-actions');
    (links || []).forEach(function (l) { var a = el('a', 'rv-btn' + (l[2] ? ' ' + l[2] : ''), l[0]); a.href = l[1]; row.appendChild(a); });
    var view = cells[0] && cells[0].querySelector('a.view[href]');
    if (view) { var b = el('a', 'rv-btn', 'Browse files'); b.href = view.getAttribute('href'); row.appendChild(b); }
    var log = cells[1] && cells[1].querySelector('a.info.hand, a[onclick*="Log"], a[title*="Log"]');
    if (log) { var lb = el('button', 'rv-btn', 'Disk log'); lb.type = 'button'; lb.addEventListener('click', function (e) { log.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: e.clientX, clientY: e.clientY })); }); row.appendChild(lb); }
    return row;
  }

  function member(tr) {
    var c = tr.cells, link = c[0].querySelector('a[href*="Device?name="]');
    var m = el('div', 'rv-pc-member rv-' + state(c[0]));
    var top = el('div', 'rv-pc-mtop');
    top.appendChild(el('i', 'rv-dot'));
    var nm = el(link ? 'a' : 'b', 'rv-pc-mname', link ? tx(link) : tx(c[0]));
    if (link) nm.href = link.getAttribute('href');
    top.appendChild(nm);
    var t = rvTemp.toC(tx(c[2])), tl = rvTemp.level(t);
    top.appendChild(el('span', 'rv-pc-temp' + (tl ? ' rv-' + tl : ''), rvTemp.show(t, true)));
    m.appendChild(top);
    m.appendChild(el('div', 'rv-pc-ident', tx(c[1]).replace(/^Disk Log Information/, '')));
    var s = el('div', 'rv-pc-mstats');
    kv(s, 'Reads', io(c[3])); kv(s, 'Writes', io(c[4])); kv(s, 'Errors', tx(c[5]), tx(c[5]) && tx(c[5]) !== '0' ? 'rv-bad' : '');
    m.appendChild(s);
    m.appendChild(actions(c, link ? [['Device settings', link.getAttribute('href')]] : []));
    return m;
  }

  function poolCard(tb) {
    var rows = [].slice.call(tb.rows), h = rows.filter(function (r) { return r.classList.contains('pool_header'); })[0];
    var card = el('section', 'rv-pcard');
    if (h) {
      var c = h.cells, a = c[0].querySelector('a[href*="name="]:not(.view)') || c[0].querySelector('a:not(.view)');
      var head = el('div', 'rv-pc-head');
      var ic = el('div', 'rv-pc-icon'); ic.appendChild(el('i', 'fa fa-database')); head.appendChild(ic);
      var tt = el('div', 'rv-pc-title'); tt.appendChild(el('h3', null, a ? tx(a) : tx(c[0]))); 
      var st = (/^[^)]*\)/.exec(tx(c[1]).replace(/View pool detail/i, '').trim()) || [tx(c[1])])[0];
      tt.appendChild(el('span', 'rv-pc-status' + (/online/i.test(st) ? ' rv-ok' : ' rv-warn'), st));
      head.appendChild(tt);
      var fsv = tx(c[3]); if (fsv) head.appendChild(el('span', 'rv-tag', fsv));
      var det = c[1].querySelector('a[href]') || a;
      if (det) { var l = el('a', 'rv-panel-link', 'Pool settings'); l.href = det.getAttribute('href'); head.appendChild(l); }
      var pv = c[0].querySelector('a.view[href]'); if (pv) { var pb = el('a', 'rv-panel-link', 'Browse'); pb.href = pv.getAttribute('href'); head.appendChild(pb); }
      card.appendChild(head);
      var p = pctOf(c[5]);
      var cap = el('div', 'rv-pc-cap');
      var r1 = el('div', 'rv-pc-caprow'); r1.appendChild(el('b', null, used(c[5]) + ' used')); r1.appendChild(el('span', null, used(c[6]) + ' free of ' + tx(c[4])));
      cap.appendChild(r1); cap.appendChild(bar(p));
      if (!isNaN(p)) cap.appendChild(el('em', null, Math.round(p) + '% full'));
      card.appendChild(cap);
    }
    var ms = el('div', 'rv-pc-members');
    var memberRows = rows.filter(function (r) { return r !== h && r.cells.length >= 6 && r.cells[0].querySelector('a[href*="Device?name="]'); });
    memberRows.forEach(function (r) { ms.appendChild(member(r)); });
    /* remember the pool's space for its devices' disk pages (rvDiskSnap holds array disks only) */
    if (h) try {
      var ps = JSON.parse(localStorage.getItem('rvPoolSnap') || '{}') || {}, hc = h.cells;
      var pname = tx(hc[0].querySelector('a[href*="name="]:not(.view)') || hc[0].querySelector('a:not(.view)') || hc[0]);
      memberRows.forEach(function (r) {
        var k = (/name=([^&]+)/.exec(r.cells[0].querySelector('a[href*="Device?name="]').getAttribute('href')) || [])[1];
        if (k) ps[k] = { used: used(hc[5]), free: used(hc[6]), size: tx(hc[4]), temp: tx(r.cells[2]), pool: pname, devices: memberRows.length, t: Date.now() };
      });
      localStorage.setItem('rvPoolSnap', JSON.stringify(ps));
    } catch (e) { /* storage off: disk pages show no space bar */ }
    if (ms.children.length) { card.appendChild(el('div', 'rv-pc-label', ms.children.length === 1 ? '1 device' : ms.children.length + ' devices')); card.appendChild(ms); }
    return card;
  }

  function bootCard(tb) {
    var r = [].filter.call(tb.rows, function (x) { return x.cells.length >= 8; })[0]; if (!r) return null;
    var c = r.cells, card = el('section', 'rv-pcard rv-bootcard');
    var head = el('div', 'rv-pc-head');
    var ic = el('div', 'rv-pc-icon'); ic.appendChild(el('i', 'fa fa-usb')); head.appendChild(ic);
    var nameA = c[0].querySelector('a[href*="name="]:not(.view)');
    var tt = el('div', 'rv-pc-title');
    var h3 = el('h3'); var na = el(nameA ? 'a' : 'span', 'rv-pc-namelink', tx(nameA || c[0]) || 'Boot'); if (nameA) na.href = nameA.getAttribute('href'); h3.appendChild(na); tt.appendChild(h3);
    tt.appendChild(el('span', 'rv-pc-status rv-' + (state(c[0]) === 'ok' ? 'ok' : 'warn'), tx(c[1]).replace(/^Disk Log Information\s*/i, '')));
    head.appendChild(tt);
    if (tx(c[6])) head.appendChild(el('span', 'rv-tag', tx(c[6])));
    card.appendChild(head);
    var p = pctOf(c[8]);
    var cap = el('div', 'rv-pc-cap');
    var r1 = el('div', 'rv-pc-caprow'); r1.appendChild(el('b', null, used(c[8]) + ' used')); r1.appendChild(el('span', null, used(c[9]) + ' free of ' + tx(c[7])));
    cap.appendChild(r1); cap.appendChild(bar(p)); card.appendChild(cap);
    var s = el('div', 'rv-pc-mstats');
    kv(s, 'Reads', io(c[3])); kv(s, 'Writes', io(c[4])); kv(s, 'Errors', tx(c[5]), tx(c[5]) && tx(c[5]) !== '0' ? 'rv-bad' : '');
    card.appendChild(s);
    card.appendChild(actions(c, nameA ? [['Flash settings · SMB', nameA.getAttribute('href'), 'rv-btn-primary']] : []));
    /* other rows in the boot table (e.g. "Internal Boot") become notes inside the card */
    [].forEach.call(tb.rows, function (x) {
      if (x === r || !tx(x)) return;
      var n = el('div', 'rv-pc-note');
      [].forEach.call(x.cells, function (cell) { if (tx(cell)) { var d = el('div'); d.innerHTML = cell.innerHTML; n.appendChild(d); } });
      card.appendChild(n);
    });
    return card;
  }

  function mount(table, cls, build) {
    var host = document.querySelector('.' + cls);
    if (!host) { host = el('div', cls); table.parentNode.insertBefore(host, table); }
    host.textContent = '';
    build(host);
  }
  function renderPools() {
    var t = document.querySelector('#pool_device0'); if (!t) return;
    var table = t.closest('table');
    mount(table, 'rv-pools', function (host) { table.querySelectorAll('tbody[id^="pool_device"]').forEach(function (tb) { host.appendChild(poolCard(tb)); }); });
  }
  function renderBoot() {
    var t = document.getElementById('boot_device'); if (!t) return;
    var table = t.closest('table');
    mount(table, 'rv-boots', function (host) { var c = bootCard(t); if (c) host.appendChild(c); });
  }
  function init() {
    var p = document.querySelector('#pool_device0'), b = document.getElementById('boot_device');
    if (!p && !b) return false;
    document.documentElement.classList.add('rv-cards-main');
    renderPools(); renderBoot();
    var tm;
    [p && p.closest('table'), b && b.closest('table')].forEach(function (t) {
      if (t) new MutationObserver(function () { clearTimeout(tm); tm = setTimeout(function () { renderPools(); renderBoot(); }, 200); }).observe(t, { childList: true, subtree: true, characterData: true });
    });
    return true;
  }
  function tryInit(n) { if (!init() && n > 0) setTimeout(function () { tryInit(n - 1); }, 300); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { tryInit(30); });
  else tryInit(30);
})();

/* 9. Shares header: title, summary and the page's actions (Add share / Compute all / Clean up)
      in place of the loose stock buttons; the original form stays and does the work. */
(function () {
  'use strict';
  if (!/^\/Shares\/?$/.test(location.pathname)) return;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  var head, sub, chips, mirrors = [];
  function summary() {
    var rows = [].filter.call(document.querySelectorAll('#shareslist > tr'), function (tr) { return tr.querySelector('a[href*="Share?name="]'); });
    var sec = {}, cache = 0;
    rows.forEach(function (tr) {
      var s = (tr.cells[2] ? tr.cells[2].textContent.trim() : '') || '-'; sec[s] = (sec[s] || 0) + 1;
      if (/cache|drive/i.test(tr.cells[4] ? tr.cells[4].textContent : '')) cache++;
    });
    sub.textContent = rows.length + ' user share' + (rows.length === 1 ? '' : 's') + ' · ' + cache + ' using a cache pool';
    chips.textContent = '';
    Object.keys(sec).forEach(function (k) {
      var c = el('span', 'rv-sh-chip'); c.appendChild(el('b', null, sec[k])); c.appendChild(document.createTextNode(' ' + (k === '-' ? 'not exported (SMB)' : k + ' (SMB)'))); chips.appendChild(c);
    });
    mirrors.forEach(function (m) { m[0].disabled = !!m[1].disabled; });
  }
  function init() {
    var form = document.querySelector('form[name="share_form"]'), list = document.getElementById('shareslist');
    if (!form || !list || document.querySelector('.rv-sh-head')) return false;
    head = el('section', 'rv-sh-head');
    var left = el('div', 'rv-dh-left');
    var ic = el('div', 'rv-dh-icon'); ic.appendChild(el('i', 'fa fa-folder-open-o')); left.appendChild(ic);
    var t = el('div', 'rv-dh-title'); t.appendChild(el('h2', null, 'User shares')); sub = el('span', 'rv-dh-sub'); t.appendChild(sub); left.appendChild(t);
    head.appendChild(left);
    chips = el('div', 'rv-sh-chips'); head.appendChild(chips);
    var acts = el('div', 'rv-dh-actions');
    [['input#compute-shares', 'Compute all', 'fa-calculator', ''], ['input#cleanup-button', 'Clean up', 'fa-eraser', ''], ['input[type=submit][value="Add Share"]', 'Add share', 'fa-plus', 'rv-btn-primary']].forEach(function (a) {
      var o = form.querySelector(a[0]); if (!o) return;
      var b = el('button', 'rv-btn' + (a[3] ? ' ' + a[3] : '')); b.type = 'button';
      b.appendChild(el('i', 'fa ' + a[2])); b.appendChild(document.createTextNode(' ' + a[1]));
      b.addEventListener('click', function () { if (!o.disabled) o.click(); });
      mirrors.push([b, o]); acts.appendChild(b);
    });
    head.appendChild(acts);
    var tc = list.closest('.TableContainer') || list.closest('table');
    tc.parentNode.insertBefore(head, tc);
    document.documentElement.classList.add('rv-shares-on');
    summary();
    new MutationObserver(function () { clearTimeout(init.t); init.t = setTimeout(summary, 200); }).observe(list, { childList: true, subtree: true });
    new MutationObserver(summary).observe(form, { attributes: true, subtree: true, attributeFilter: ['disabled'] });
    return true;
  }
  function tryInit(n) { if (!init() && n > 0) setTimeout(function () { tryInit(n - 1); }, 300); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { tryInit(30); });
  else tryInit(30);
})();

/* 10. Footer: hide the temperature readouts when there are no sensors ("⋅⋅⋅ °C" / "⋅⋅⋅ °F") */
(function () {
  'use strict';
  function tidy() {
    var t = document.getElementById('temp');
    if (t) t.classList.toggle('rv-empty', !/\d/.test(t.textContent));
  }
  function start() {
    tidy();
    var f = document.getElementById('footer');
    if (f) new MutationObserver(function (recs) { if (recs.some(function (r) { return r.type !== 'attributes'; })) tidy(); }).observe(f, { childList: true, subtree: true, characterData: true });
    setTimeout(tidy, 1500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();


/* 11. User edit page: arriving from Users > Delete… highlights Unraid's own Delete control (the user still ticks and confirms) */
(function () {
  'use strict';
  if (!/\/Users\/UserEdit\/?$/.test(location.pathname) || location.hash !== '#rv-delete') return;
  function go(n) {
    var cb = document.querySelector('input[name="confirmDelete"]');
    if (!cb) { if (n > 0) setTimeout(function () { go(n - 1); }, 300); return; }
    var row = cb.closest('dl') || cb.parentElement;
    row.classList.add('rv-delete-focus');
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    try { cb.focus({ preventScroll: true }); } catch (e) {}
    var hint = document.createElement('div');
    hint.className = 'rv-delete-hint';
    hint.textContent = 'Tick Delete, then press the Delete button to remove this user. Nothing happens until you confirm.';
    row.parentNode.insertBefore(hint, row);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { go(20); }); else go(20);
})();


/* 12. Plugins > Plugin File Install Errors: split each path into folder + file name so it wraps
      at the slash (not at the hyphen in "plugins-error") and the file name stands out. Text is unchanged. */
(function () {
  'use strict';
  if (!/^\/Plugins\/?$/.test(location.pathname)) return;
  function split() {
    [].forEach.call(document.querySelectorAll('#plugin_table > tbody > tr'), function (tr) {
      if (tr.cells.length !== 3) return;
      var b = tr.cells[0].querySelector('b');
      if (!b || b.querySelector('.rv-perr-file')) return;
      var path = b.textContent, i = path.lastIndexOf('/');
      if (i < 0) return;
      var dir = document.createElement('span'); dir.className = 'rv-perr-dir'; dir.textContent = path.slice(0, i + 1);
      var file = document.createElement('span'); file.className = 'rv-perr-file'; file.textContent = path.slice(i + 1);
      b.textContent = '';
      b.appendChild(dir); b.appendChild(document.createElement('wbr')); b.appendChild(file);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', split); else split();
})();


/* 13. Docker: unused ("orphan") images share one folder card at the end of the list instead of a loose row each.
       FolderView3 folders hold containers only, so this card is ours. Unraid's own rows stay in place, hidden;
       Remove calls Unraid's own rmImage(), which asks before deleting. Like those rows, it shows in Advanced View. */
(function () {
  'use strict';
  if (!/^\/Docker\/?$/.test(location.pathname)) return;
  var list, open = false, MAX_CHIPS = 4;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function icon(name) { var i = el('i', 'fa ' + name); i.setAttribute('aria-hidden', 'true'); return i; }
  function sources() {
    /* the menu handler marks these rows in every language; the "(orphan image)" label is translated */
    return [].filter.call(list.children, function (tr) { return tr.querySelector(':scope > td:first-child [onclick^="addDockerImageContext"]'); });
  }
  function read(tr) {
    var hand = tr.querySelector('[onclick^="addDockerImageContext"]');
    var m = /addDockerImageContext\('([^']*)','([^']*)'\)/.exec(hand.getAttribute('onclick')) || [];
    var tags = (m[2] || '').split(',').filter(Boolean);
    return { id: m[1] || hand.id, arg: m[2] || '', tags: tags, name: tags[0] || 'Untagged image', created: tr.cells[tr.cells.length - 1].textContent.trim() };
  }
  function setOpen(card, on) {
    open = on;
    card.classList.toggle('rv-open', on);
    card.querySelector('.rv-orph-chev').setAttribute('aria-expanded', String(on));
  }
  function build(rows) {
    var imgs = rows.map(read);
    var card = el('tr', 'advanced rv-orphans'), td = el('td');
    td.colSpan = document.querySelectorAll('#docker_containers > thead > tr > th').length || 10;
    var head = el('div', 'rv-orph-head');
    var ic = el('span', 'rv-orph-icon'); ic.appendChild(icon('fa-clone')); head.appendChild(ic);
    var title = el('div', 'rv-orph-title'), name = el('div', 'rv-orph-name', 'Orphaned images');
    var chev = el('button', 'folder-dropdown rv-orph-chev'); chev.type = 'button'; chev.setAttribute('aria-label', 'Show orphaned images'); chev.appendChild(icon('fa-chevron-down'));
    name.appendChild(chev); title.appendChild(name);
    title.appendChild(el('div', 'rv-orph-sub', imgs.length + (imgs.length === 1 ? ' image' : ' images') + ' not used by any container'));
    head.appendChild(title);
    head.addEventListener('click', function () { setOpen(card, !open); });
    td.appendChild(head);

    var chips = el('div', 'rv-orph-chips');
    imgs.slice(0, MAX_CHIPS).forEach(function (im) { chips.appendChild(el('span', 'rv-orph-chip', im.tags.length ? im.name : im.id)); });
    if (imgs.length > MAX_CHIPS) chips.appendChild(el('span', 'rv-orph-chip', '+' + (imgs.length - MAX_CHIPS) + ' more'));
    td.appendChild(chips);

    var items = el('div', 'rv-orph-items');
    imgs.forEach(function (im) {
      var it = el('div', 'rv-orph-item'), tx = el('div', 'rv-orph-text');
      tx.appendChild(el('b', null, im.name));
      if (im.tags.length > 1) tx.appendChild(el('span', null, im.tags.slice(1).join(', ')));
      tx.appendChild(el('span', 'rv-orph-id', im.id));
      tx.appendChild(el('span', null, im.created));
      it.appendChild(tx);
      if (typeof window.rmImage === 'function') {
        var rm = el('button', 'rv-btn', 'Remove'); rm.type = 'button'; rm.setAttribute('aria-label', 'Remove ' + im.name + ' ' + im.id);
        rm.addEventListener('click', function () { window.rmImage(im.id, im.arg); });
        it.appendChild(rm);
      }
      items.appendChild(it);
    });
    td.appendChild(items);
    card.appendChild(td);
    /* Unraid shows .advanced elements itself, but only those already there when the list loads */
    card.style.display = /(?:^|;\s*)docker_listview_mode=advanced(?:;|$)/.test(document.cookie) ? 'table-row' : 'none';
    setOpen(card, open);
    return card;
  }
  /* the list is a table, or a grid of cards when FolderView3 has a card theme */
  function layout() {
    var card = list.querySelector(':scope > .rv-orphans'), cards = /grid|flex/.test(getComputedStyle(list).display);
    document.documentElement.classList.toggle('rv-dock-cards', cards);
    if (card) card.classList.toggle('rv-orph-card', cards);
  }
  function render() {
    var rows = sources(), card = list.querySelector(':scope > .rv-orphans');
    var same = card && card.rvRows.length === rows.length && rows.every(function (r, i) { return r === card.rvRows[i]; });
    if (card && !same) { card.remove(); card = null; }
    if (!rows.length) { layout(); return; }
    if (!card) {
      card = build(rows); card.rvRows = rows;
      rows.forEach(function (r) { r.classList.add('rv-orph-src'); });
    }
    /* FolderView3 re-appends its rows while sorting: stay last */
    if (list.lastElementChild !== card) list.appendChild(card);
    layout();
  }
  function init() {
    list = document.getElementById('docker_list');
    if (!list) return;
    render();
    /* not debounced: runs before the browser paints, so the loose rows never flash */
    new MutationObserver(render).observe(list, { childList: true });
    window.addEventListener('resize', layout);
    window.addEventListener('load', layout);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

/* ---------- 14. Unraid menus and alerts opened from a modal window (the Docker folder window) ----------
   A modal <dialog> sits in the browser's top layer and makes the rest of the page inert, so Unraid's context menu,
   which lives in <body>, opened blurred behind it and could not be clicked. No z-index reaches that layer. */
(function () {
  function modal() { return [].slice.call(document.querySelectorAll('dialog:modal')).pop(); }
  /* while shown, the menu is a popover inside the window: above it, clickable and not cut off at its edge */
  function lift(menu, win) {
    if (menu.parentNode !== document.body) return;
    win.appendChild(menu);
    menu.setAttribute('popover', 'manual');
    menu.showPopover();
    function lower() {
      watch.disconnect();
      win.removeEventListener('close', lower);
      menu.removeAttribute('popover');
      menu.style.display = '';
      var newer = document.getElementById(menu.id);
      if (newer && newer !== menu) menu.remove(); /* the Docker list reloaded and built a new one */
      else document.body.appendChild(menu);
    }
    /* back to <body> once it is hidden, or when the window redraws its content. After a list reload context.js handles
       the click twice and hides the menu for a moment with a second fade queued: not hidden yet */
    var watch = new MutationObserver(function () {
      if (menu.parentNode !== win || (getComputedStyle(menu).display === 'none' && !window.jQuery.queue(menu).length)) lower();
    });
    watch.observe(menu, { attributes: true, attributeFilter: ['style'] });
    watch.observe(win, { childList: true });
    win.addEventListener('close', lower);
  }
  function init() {
    var $ = window.jQuery;
    if (!$ || !HTMLElement.prototype.showPopover) return;
    /* Unraid's context.js positions the menu, then shows it with fadeIn */
    var fadeIn = $.fn.fadeIn;
    $.fn.fadeIn = function () {
      var win = this.is('.dropdown-context') && modal();
      if (win) this.each(function () { lift(this, win); });
      var out = fadeIn.apply(this, arguments);
      /* keep it on screen: the page behind the window can't be scrolled to reach the rest of it */
      if (win) this.each(function () {
        var top = parseFloat(this.style.top) - window.scrollY, max = window.innerHeight - $(this).outerHeight() - 10;
        this.style.top = Math.max(8, Math.min(top, max)) + window.scrollY + 'px';
      });
      return out;
    };
    /* Remove, Update and errors ask through swal, which has the same problem: close the window first */
    var swal = window.swal;
    if (typeof swal === 'function') {
      window.swal = window.sweetAlert = Object.assign(function () {
        var win = modal();
        if (win) win.close();
        return swal.apply(this, arguments);
      }, swal);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
