<?php
/* unraid-revamp: Settings > User Utilities > Drive Bays.
   A configurator for bays.json, so the bay views work on any server and chassis.
   Loaded by the DriveBays.page stub that the plugin installs; edits here take effect on refresh.
   Disks come from Unraid's live state (/var/local/emhttp/disks.ini + devs.ini). Saving posts to
   /plugins/unraid-revamp/save-bays.php with Unraid's csrf_token. */

$rv_dir  = '/boot/config/plugins/unraid-revamp';
$rv_cfg  = @json_decode(@file_get_contents("$rv_dir/bays.json"), true);
if (!is_array($rv_cfg)) $rv_cfg = [];
$rv_var  = @parse_ini_file('/var/local/emhttp/var.ini') ?: [];
$rv_tok  = $rv_var['csrf_token'] ?? '';
/* the user's temperature unit (Settings > Display Settings), for showing thresholds */
$rv_unit = $GLOBALS['display']['unit'] ?? '';
if ($rv_unit === '') { $rv_dc = @parse_ini_file('/boot/config/plugins/dynamix/dynamix.cfg', true) ?: []; $rv_unit = $rv_dc['display']['unit'] ?? 'C'; }
$rv_unit = strtoupper($rv_unit) === 'F' ? 'F' : 'C';

function rv_label($name) {
  if (preg_match('/^parity(\d*)$/', $name, $m)) return 'Parity' . ($m[1] !== '' ? ' ' . $m[1] : '');
  if (preg_match('/^disk(\d+)$/', $name, $m)) return 'Disk ' . $m[1];
  if (preg_match('/^([a-z_-]+?)(\d+)$/i', $name, $m)) return ucfirst($m[1]) . ' ' . $m[2];
  return ucfirst($name);
}
function rv_serial($id) { $p = strrpos($id, '_'); return $p === false ? $id : substr($id, $p + 1); }
function rv_size($bytes) {
  if (!$bytes) return '';
  $u = ['B','KB','MB','GB','TB','PB']; $i = 0;
  while ($bytes >= 1000 && $i < count($u) - 1) { $bytes /= 1000; $i++; }
  return ($bytes >= 100 ? round($bytes) : round($bytes, 1)) . ' ' . $u[$i];
}

$rv_disks = [];
$ini = @parse_ini_file('/var/local/emhttp/disks.ini', true) ?: [];
foreach ($ini as $key => $d) {
  $id = $d['id'] ?? ''; $type = $d['type'] ?? '';
  if ($id === '' || $type === 'Flash' || ($d['status'] ?? '') === 'DISK_NP_DSBL') continue;
  $name = $d['name'] ?? $key;
  $rv_disks[] = [
    'name' => $name, 'label' => rv_label($name), 'serial' => rv_serial($id), 'id' => $id,
    'model' => preg_replace('/_[^_]*$/', '', $id), 'dev' => $d['device'] ?? '',
    'size' => rv_size(((float)($d['size'] ?? 0)) * 1024), 'type' => $type,
  ];
}
$devs = @parse_ini_file('/var/local/emhttp/devs.ini', true) ?: [];
foreach ($devs as $key => $d) {
  $id = $d['id'] ?? ''; if ($id === '') continue;
  $bytes = ((float)($d['sectors'] ?? 0)) * ((float)($d['sector_size'] ?? 512));
  $rv_disks[] = [
    'name' => '', 'label' => 'Unassigned ' . ($d['device'] ?? ''), 'serial' => rv_serial($id), 'id' => $id,
    'model' => preg_replace('/_[^_]*$/', '', $id), 'dev' => $d['device'] ?? '', 'size' => rv_size($bytes), 'type' => 'Unassigned',
  ];
}
$rv_payload = json_encode(['cfg' => $rv_cfg, 'disks' => $rv_disks, 'token' => $rv_tok, 'unit' => $rv_unit], JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS);
?>
<div class="rv-cfg" id="rv-cfg">
  <section class="rv-cfg-head">
    <div class="rv-dh-left">
      <div class="rv-dh-icon"><i class="fa fa-th"></i></div>
      <div class="rv-dh-title"><h2>Drive bays</h2><span class="rv-dh-sub">Map this server's disks to the bays of its chassis. Used by Main, the Dashboard and disk pages.</span></div>
    </div>
  </section>

  <section class="rv-cfg-card">
    <h3>Chassis</h3>
    <div class="rv-cfg-fields">
      <label>Columns <input type="number" id="rv-cols" min="1" max="12"></label>
      <label>Rows <input type="number" id="rv-rows" min="1" max="30"></label>
      <label>Row 1 is
        <select id="rv-row1"><option value="top">at the top</option><option value="bottom">at the bottom</option></select>
      </label>
      <label>Warm at <span class="rv-unit"><input type="number" id="rv-warn"> °<?= $rv_unit ?></span></label>
      <label>Hot at <span class="rv-unit"><input type="number" id="rv-hot"> °<?= $rv_unit ?></span></label>
    </div>
    <p class="rv-cfg-help">Columns are the vertical cages as you face the front of the case; each bay can also record which HBA/controller port it's cabled to.</p>
  </section>

  <section class="rv-cfg-card">
    <div class="rv-cfg-bar">
      <h3>Bays</h3>
      <div class="rv-cfg-tools">
        <button type="button" class="rv-btn" id="rv-auto"><i class="fa fa-magic"></i> Auto-fill</button>
        <button type="button" class="rv-btn" id="rv-clear"><i class="fa fa-eraser"></i> Clear</button>
      </div>
    </div>
    <div class="rv-cfg-grid" id="rv-grid"></div>
    <div class="rv-cfg-unplaced" id="rv-unplaced"></div>
  </section>

  <div class="rv-cfg-save">
    <span id="rv-msg" class="rv-cfg-msg"></span>
    <a class="rv-btn" href="/Main">View on Main</a>
    <button type="button" class="rv-btn rv-btn-primary" id="rv-save" disabled><i class="fa fa-check"></i> Save layout</button>
  </div>
</div>

<script>
(function () {
  'use strict';
  var D = <?= $rv_payload ?>;
  var cfg = D.cfg || {};
  var disks = D.disks || [];
  var bySerial = {}; disks.forEach(function (d) { bySerial[d.serial] = d; });
  var st = {
    cols: +cfg.columns || 3, rows: +cfg.rows || 5, row1: cfg.row1 === 'bottom' ? 'bottom' : 'top',
    warn: +cfg.tempWarn || 45, hot: +cfg.tempHot || 55, bays: {}
  };
  (cfg.bays || []).forEach(function (b) { st.bays[b.col + ',' + b.row] = { serial: b.serial, hba: b.hba == null ? '' : String(b.hba) }; });
  var $ = function (id) { return document.getElementById(id); };
  var dirty = false;
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function touch() { dirty = true; $('rv-save').disabled = false; $('rv-msg').textContent = 'Unsaved changes'; $('rv-msg').className = 'rv-cfg-msg rv-warnc'; }
  function placed() { var m = {}; Object.keys(st.bays).forEach(function (k) { var b = st.bays[k]; if (b.serial) m[b.serial] = k; }); return m; }
  function order(d) { var o = { Parity: 0, Data: 1, Cache: 2, Unassigned: 4 }[d.type]; return (o == null ? 3 : o) * 1000 + (parseInt((d.name.match(/\d+/) || [0])[0], 10) || 0); }
  function optLabel(d) { return d.label + ' · ' + (d.size || '?') + ' · ' + d.serial; }

  function render() {
    var g = $('rv-grid'); g.textContent = '';
    g.style.setProperty('--rv-cols', st.cols);
    var used = placed();
    var sorted = disks.slice().sort(function (a, b) { return order(a) - order(b); });
    for (var c = 1; c <= st.cols; c++) {
      var cage = el('div', 'rv-cage'); cage.appendChild(el('div', 'rv-cage-label', 'Column ' + c));
      for (var r = 1; r <= st.rows; r++) {
        var row = st.row1 === 'bottom' ? st.rows + 1 - r : r;
        var key = c + ',' + row, b = st.bays[key] || { serial: '', hba: '' };
        var d = b.serial && bySerial[b.serial];
        var cell = el('div', 'rv-cfg-bay' + (d ? ' rv-filled' : '') + (d && d.type === 'Parity' ? ' rv-parity' : '') + (b.serial && !d ? ' rv-missing' : ''));
        var top = el('div', 'rv-cfg-baytop'); top.appendChild(el('b', null, 'C' + c + ' · R' + row));
        var hba = el('input'); hba.type = 'text'; hba.maxLength = 8; hba.placeholder = 'HBA'; hba.value = b.hba; hba.className = 'rv-cfg-hba'; hba.title = 'HBA / controller port';
        hba.dataset.key = key;
        hba.addEventListener('input', function () { var k = this.dataset.key; st.bays[k] = st.bays[k] || { serial: '', hba: '' }; st.bays[k].hba = this.value.trim(); touch(); });
        top.appendChild(hba); cell.appendChild(top);
        var sel = el('select', 'rv-cfg-sel'); sel.dataset.key = key;
        var none = el('option', null, '— empty —'); none.value = ''; sel.appendChild(none);
        if (b.serial && !d) { var gone = el('option', null, 'Missing: ' + b.serial); gone.value = b.serial; sel.appendChild(gone); }
        sorted.forEach(function (x) {
          var o = el('option', null, optLabel(x) + (used[x.serial] && used[x.serial] !== key ? '  (in ' + used[x.serial].replace(',', ' · R').replace(/^/, 'C') + ')' : ''));
          o.value = x.serial; sel.appendChild(o);
        });
        sel.value = b.serial || '';
        sel.addEventListener('change', function () {
          var k = this.dataset.key, v = this.value;
          if (v) Object.keys(st.bays).forEach(function (o) { if (o !== k && st.bays[o].serial === v) st.bays[o].serial = ''; });   /* a disk lives in one bay */
          st.bays[k] = st.bays[k] || { serial: '', hba: '' }; st.bays[k].serial = v; touch(); render();
        });
        cell.appendChild(sel);
        cell.appendChild(el('span', 'rv-cfg-meta', d ? (d.model + (d.dev ? ' · /dev/' + d.dev : '')) : (b.serial ? 'Not found on this server' : '')));
        cage.appendChild(cell);
      }
      g.appendChild(cage);
    }
    var un = $('rv-unplaced'); un.textContent = '';
    var left = sorted.filter(function (x) { return !used[x.serial] && x.type !== 'Unassigned'; });
    if (left.length) {
      un.appendChild(el('span', 'rv-cfg-unl', left.length + ' disk' + (left.length === 1 ? '' : 's') + ' not in a bay:'));
      left.forEach(function (x) { un.appendChild(el('span', 'rv-chip', x.label + ' · ' + x.size)); });
    } else un.appendChild(el('span', 'rv-cfg-unl rv-okc', 'Every array and pool disk has a bay.'));
  }

  function bind(id, key, min, max) {
    var i = $(id); i.value = st[key];
    i.addEventListener('change', function () {
      var v = this.type === 'number' ? Math.max(min, Math.min(max, parseInt(this.value, 10) || min)) : this.value;
      this.value = v; st[key] = v;
      Object.keys(st.bays).forEach(function (k) { var p = k.split(','); if (+p[0] > st.cols || +p[1] > st.rows) delete st.bays[k]; });
      touch(); render();
    });
  }
  bind('rv-cols', 'cols', 1, 12); bind('rv-rows', 'rows', 1, 30); bind('rv-row1', 'row1');
  /* thresholds are stored in °C (bays.json); shown and typed in the user's unit */
  var F = D.unit === 'F';
  function toU(c) { return F ? Math.round(c * 9 / 5 + 32) : c; }
  function toC(v) { return F ? Math.round((v - 32) * 5 / 9) : v; }
  function bindTemp(id, key, min, max) {
    var i = $(id); i.min = toU(min); i.max = toU(max); i.value = toU(st[key]);
    i.addEventListener('change', function () {
      var c = Math.max(min, Math.min(max, toC(parseInt(this.value, 10)) || min));
      st[key] = c; this.value = toU(c);
      touch(); render();
    });
  }
  bindTemp('rv-warn', 'warn', 20, 80); bindTemp('rv-hot', 'hot', 20, 90);

  $('rv-auto').addEventListener('click', function () {
    var list = disks.filter(function (x) { return x.type !== 'Unassigned'; }).sort(function (a, b) { return order(a) - order(b); });
    st.bays = {}; var i = 0;
    for (var c = 1; c <= st.cols && i < list.length; c++) for (var r = 1; r <= st.rows && i < list.length; r++) st.bays[c + ',' + r] = { serial: list[i++].serial, hba: '' };
    touch(); render();
  });
  $('rv-clear').addEventListener('click', function () { st.bays = {}; touch(); render(); });

  $('rv-save').addEventListener('click', function () {
    var out = { columns: st.cols, rows: st.rows, row1: st.row1, tempWarn: st.warn, tempHot: st.hot, bays: [] };
    Object.keys(st.bays).forEach(function (k) {
      var b = st.bays[k]; if (!b.serial) return; var p = k.split(',');
      var d = bySerial[b.serial];
      var e = { serial: b.serial, col: +p[0], row: +p[1], hba: /^\d+$/.test(b.hba) ? +b.hba : b.hba };
      if (d && d.name) e.name = d.name;
      out.bays.push(e);
    });
    out.bays.sort(function (a, b) { return a.col - b.col || a.row - b.row; });
    var btn = this; btn.disabled = true; $('rv-msg').textContent = 'Saving…'; $('rv-msg').className = 'rv-cfg-msg';
    var body = 'csrf_token=' + encodeURIComponent(D.token) + '&layout=' + encodeURIComponent(JSON.stringify(out));
    fetch('/plugins/unraid-revamp/save-bays.php', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'HTTP ' + r.status }; }); })
      .then(function (res) {
        if (res.ok) { dirty = false; $('rv-msg').textContent = 'Saved · ' + out.bays.length + ' bays'; $('rv-msg').className = 'rv-cfg-msg rv-okc'; if (window.toast && toast.success) toast.success('Drive bay layout saved'); }
        else { btn.disabled = false; $('rv-msg').textContent = 'Not saved: ' + (res.error || 'unknown error'); $('rv-msg').className = 'rv-cfg-msg rv-errc'; }
      })
      .catch(function (e) { btn.disabled = false; $('rv-msg').textContent = 'Not saved: ' + e.message; $('rv-msg').className = 'rv-cfg-msg rv-errc'; });
  });
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  render();
  if (!(cfg.bays || []).length) { $('rv-msg').textContent = 'No layout saved yet. Set the chassis size, then Auto-fill or pick a disk per bay.'; $('rv-msg').className = 'rv-cfg-msg rv-warnc'; }
})();
</script>
