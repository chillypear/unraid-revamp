# Validation

How the revamp was tested, the latest results, and a checklist to re-run after an
Unraid update.

**Last full run:** 13 Dec 2026, Unraid 7.4.1, on a 3 × 5 bay server, revamp
`unraid-revamp 2026.12.13a`. All testing used a separate browser tab. Only tabs,
view switches and Info/Close were clicked; no button that changes the server was
pressed.

## 1. Static checks

| Check | Result |
|---|---|
| `unraid-revamp.plg` parses as XML; installs one `.page`, runs 2 scripts | ✅ |
| `bays.json`: 15 bays, unique serials, unique positions, all inside the 3×5 grid | ✅ |
| `revamp.css`: braces balanced (47 sections, ~170 KB) | ✅ |
| `revamp.css`: every selector valid in the browser (1,435 selectors tested, 0 invalid; 1,243 rules kept) | ✅ |
| `revamp.js`: syntax check (`node`, `new Function`) | ✅ |

## 2. End-to-end run

Each page was loaded in a hidden frame at **1280 px desktop** and **402 px
(iPhone 16 Pro)**, waited for live data, then checked for:

- **Functional asserts:** each rebuilt part exists, and every action it replaced
  is still reachable (see below).
- **Overflow:** no element spills past the viewport (scrolling tab rows, logs and
  app carousels are intentional, so they're excluded).
- **Script errors** after load.

| Page | Asserts | Desktop | Phone |
|---|---|---|---|
| Dashboard | 6 strip cards · 15 mini bays · 10 panels · ≥17 drive rows · 32 CPU cells · 3 server controls · Panels/Classic switch · ≥5 Docker folders · stock tiles still present (hidden, live) | 9/9 | 9/9 |
| Main | 15 bays · every bay links to its disk · summary · Spin all ×2 · detail actions · Bays/List switch · 2 pool cards · pool Browse + Device links · boot **Flash settings (SMB)** link · boot Browse + Disk log · Array Operation Stop button kept | 11/11 | 11/11 |
| Disk page (disk1) | header · previous/next · bay highlighted | 3/3 | 3/3 |
| Flash page | SMB Security tab present · Read/Write settings block not floating | 2/2 | 2/2 |
| Shares | header · 3 actions · share cards | 3/3 | 3/3 |
| Share edit (data) | form card · Done present | 2/2 | 2/2 |
| Users | view · admin + user cards · Add user · edit links | 4/4 | 4/4 |
| Docker | header · 7 bulk actions · Add container · FolderView toggles moved in · ≥5 folder cards | 5/5 | 5/5 |
| Plugins | plugin cards | 1/1 | 1/1 |
| Settings | index entries | 1/1 | 1/1 |
| Display Settings | form card · pinned action bar · Default button visible | 3/3 | 3/3 |
| Tools | index entries | 1/1 | 1/1 |
| **Total** | | **45/45** | **45/45** |

No overflow and no script errors were found at either width.

**Console check:** Dashboard, Main, a disk page, Docker, Users, Shares and Display
Settings were also loaded directly, and the browser console was read after each.
There were no errors. A deliberate test error confirmed that errors were being
captured.

## 3. Wider sweep (regression pass)

18 pages at both widths, adding Network, Notifications, SMB settings, user edit,
System Devices and Diagnostics. Each was checked for overflow, white boxes and
leftover stock colours (Unraid orange/green/red/blue).

Three real issues were found and fixed:

1. **CPU heat grid stuck at 0 %.** Unraid only refreshes per-core text while its
   tile is visible; the grid now reads the live chart data.
2. **Share/user edit forms on phones had no inner padding.** Rows sit in `div.shade`
   groups; those groups are now padded with dividers.
3. **Unraid's stock status-colour classes** now map to the theme.

## 4. Pop-ups

Opened and checked at 1280 px and on a phone:

- **Notifications drawer:** both the Unread and Archived lists.
- **Header menu dropdown.**
- **A SweetAlert confirmation:** a dummy preview with no action attached.
- **A banner warning and success/error/warning toasts:** client-side previews only.

Fixed during this pass:

- **Banners** were hidden behind the sticky header.
- **Toasts** overlapped the header.
- **Delete buttons:** every notification had a bright filled one.
- **Confirm vs Cancel:** the two dialog buttons looked identical.

## 5. Issues users reported, and their fixes

| Report | Cause | Fix |
|---|---|---|
| Sidebar wastes space | 64 px icon rail | Top nav in the header; bottom tab bar on phones |
| Narrow window: nav icons clipped | flex shrink + stock borders | No shrink; progressive hiding of tools/labels |
| Bays/List looked like two loose buttons | global `button` rule outranked mine | `#displaybox`-level selectors |
| Plugins tab bar: faint tabs, boxy bar, orange meter | 50 % opacity + boxed container; stock meter colour | Underline tab bar; themed meter |
| "Our stuff tacked onto old stuff" (Dashboard) | strip duplicated stock tiles | Panels replace the tiles; Classic switch |
| Detail panel buttons misaligned | `<button>` vs `<a>` styling | One `.rv-btn` style for both; even grid |
| Settings index bulky | 64 px tiles | Sectioned compact rows |
| Couldn't reach flash SMB settings | boot card dropped the stock link | Every link and action re-exposed (rule added to the design doc) |
| Read/Write settings overlapping the form | absolutely-positioned block over a widened form | Own card, in flow |
| Can't delete users from the Users tab | Unraid deletes on the edit page; the rebuilt list had no hint | *Delete…* per share user → edit page with the Delete control highlighted (not ticked) |

## 6. Drive Bays configurator (plugin 2026.12.14)

| Test | Result |
|---|---|
| Page loads under Settings → User Utilities; reads the existing 3×5 layout (15 bays, HBA ports, temps) | ✅ |
| Disk list comes from the live server (15 array + 2 pools); unplaced disks listed | ✅ |
| Save round-trip: an unchanged layout saved → identical bays, grid and temps; `bays.json.prev` kept; no temp file left | ✅ |
| Server rejects a disk in two bays (400), a bay outside the grid (400), a wrong token (403, by Unraid's own check) | ✅ |
| Different chassis on screen (4×6, row 1 at the bottom, Auto-fill → 17 disks placed), left unsaved; file untouched | ✅ |
| No layout: Main shows *Set up your drive bays*; Dashboard leaves out the mini bay map, keeps all 10 panels | ✅ |
| Phone: fields stack, bay columns swipe sideways, Save bar above the tab bar | ✅ |

Fixed during testing: Unraid's PHP prepend validates `csrf_token` and then removes it
from `$_POST`, so the endpoint now reads it from the raw request body as well.

## 6a. Rename to unraid-revamp (plugin 2026.12.14a)

After removing claude.revamp and installing unraid-revamp on the test server:

| Check | Result |
|---|---|
| Page loads `unraid-revamp` stylesheet and `unraid-revamp-js`; no old ids or `claudeRevampBays` global left | ✅ |
| Main shows all 15 bays from the carried-over `bays.json` | ✅ |
| Plugins lists unraid-revamp only | ✅ |
| Drive Bays page loads and posts to `/plugins/unraid-revamp/save-bays.php` | ✅ |
| Save endpoint: wrong token → 403; valid token with bad layout → 400 "Columns must be 1-12" (nothing written) | ✅ |
| Old endpoint `/plugins/claude.revamp/save-bays.php` is gone (404) | ✅ |

Mockups: `mockups/v24-rename` (Main at 1440p, Drive Bays on iPhone 16 Pro).

## 7. Re-run checklist (after an Unraid update)

1. **Load these pages** at desktop and phone width: Dashboard, Main (all five
   tabs), a disk page, the flash page, Shares, a share, Users, Docker, Plugins,
   Settings, a settings form, Tools, Apps.
2. **Look for missing rebuilt parts.** If one is missing, Unraid's markup changed.
   Find that page's section in `revamp.js` (the section headers name the page) and
   update the selectors it reads.
3. **Dashboard:** confirm the CPU grid numbers move, and that Stop/Reboot/Shutdown
   in the strip open Unraid's confirmation dialog. Press **Cancel**.
4. **Main:** a bay click selects the disk; **List** shows Unraid's table; the boot
   card's *Flash settings · SMB* opens the flash page.
5. **If anything is badly broken,** rename `revamp.js` to `revamp.js.off`; the CSS
   alone still gives a themed (if less rebuilt) UI.

## 8. Not covered

- **VMs page:** VMs are disabled on this server.
- **Server actions:** Start/Stop/Install/Apply flows were never executed. Their
  buttons are Unraid's own, unchanged.
- **Dashboard tile drag-sorting** in Panels mode (hidden by design).
