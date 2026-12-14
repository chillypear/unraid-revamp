<?php
/* unraid-revamp: save endpoint for the Drive Bays configurator.
   Called via the /plugins/unraid-revamp/save-bays.php stub (POST: csrf_token, layout=<json>).
   Validates everything server-side and writes bays.json atomically. Returns JSON. */

header('Content-Type: application/json');
function rv_fail($msg, $code = 400) { http_response_code($code); echo json_encode(['ok' => false, 'error' => $msg]); exit; }

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') rv_fail('POST only', 405);
$var = @parse_ini_file('/var/local/emhttp/var.ini') ?: [];
$tok = $var['csrf_token'] ?? '';
/* Unraid's own PHP prepend validates csrf_token on every POST and then unsets it from $_POST,
   so read it from the raw body to check it here as well (defence in depth). */
parse_str((string)file_get_contents('php://input'), $rv_raw);
$sent = (string)($_POST['csrf_token'] ?? ($rv_raw['csrf_token'] ?? ''));
if ($tok === '' || !hash_equals($tok, $sent)) rv_fail('Invalid or missing security token. Reload the page and try again.', 403);

$in = json_decode((string)($_POST['layout'] ?? ''), true);
if (!is_array($in)) rv_fail('Layout is not valid JSON');

$cols = (int)($in['columns'] ?? 0);
$rows = (int)($in['rows'] ?? 0);
if ($cols < 1 || $cols > 12) rv_fail('Columns must be 1-12');
if ($rows < 1 || $rows > 30) rv_fail('Rows must be 1-30');
$row1 = ($in['row1'] ?? 'top') === 'bottom' ? 'bottom' : 'top';
$warn = max(20, min(80, (int)($in['tempWarn'] ?? 45)));
$hot  = max(20, min(90, (int)($in['tempHot'] ?? 55)));
if ($hot <= $warn) rv_fail('"Hot" must be higher than "Warm"');

$bays = []; $seenPos = []; $seenSer = [];
foreach (($in['bays'] ?? []) as $b) {
  $serial = (string)($b['serial'] ?? '');
  $col = (int)($b['col'] ?? 0); $row = (int)($b['row'] ?? 0);
  if (!preg_match('/^[A-Za-z0-9._-]{1,64}$/', $serial)) rv_fail('Bad serial: ' . substr($serial, 0, 40));
  if ($col < 1 || $col > $cols || $row < 1 || $row > $rows) rv_fail("Bay C$col R$row is outside the chassis");
  $pos = "$col,$row";
  if (isset($seenPos[$pos])) rv_fail("Two disks in bay C$col R$row");
  if (isset($seenSer[$serial])) rv_fail("Disk $serial is in two bays");
  $seenPos[$pos] = $seenSer[$serial] = true;
  $hba = $b['hba'] ?? '';
  $hba = is_int($hba) ? $hba : (preg_match('/^\d+$/', (string)$hba) ? (int)$hba : substr(preg_replace('/[^A-Za-z0-9 ._:-]/', '', (string)$hba), 0, 8));
  $e = ['serial' => $serial, 'col' => $col, 'row' => $row, 'hba' => $hba];
  if (!empty($b['name']) && preg_match('/^[a-z0-9_-]{1,32}$/i', $b['name'])) $e['name'] = $b['name'];
  $bays[] = $e;
}

$out = ['columns' => $cols, 'rows' => $rows, 'row1' => $row1, 'tempWarn' => $warn, 'tempHot' => $hot, 'bays' => $bays,
        '_note' => 'Written by Settings > User Utilities > Drive Bays. serial = last part of the disk id; name = array slot last seen.'];
$dir  = '/boot/config/plugins/unraid-revamp';
$file = "$dir/bays.json";
if (!is_dir($dir) && !@mkdir($dir, 0777, true)) rv_fail('Cannot create ' . $dir, 500);
if (is_file($file)) @copy($file, "$file.prev");            /* one-step undo */
$tmp = "$file.tmp";
$json = json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n";
if (@file_put_contents($tmp, $json) === false) { @unlink($tmp); rv_fail('Could not write ' . $tmp, 500); }
if (!@rename($tmp, $file)) {                                 /* some vfat setups refuse rename-over: fall back */
  @unlink($file);
  if (!@rename($tmp, $file)) { @unlink($tmp); rv_fail('Could not write ' . $file, 500); }
}
echo json_encode(['ok' => true, 'bays' => count($bays)]);
