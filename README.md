# unraid-revamp: a dark redesign of the Unraid web UI

A small plugin that restyles and restructures the whole Unraid 7 web UI.
It's a fresh dark design with a periwinkle accent, a top navigation
bar on desktop and a bottom tab bar on phones. Most pages are rebuilt, not just
recoloured.

Nothing is downloaded and no Unraid file is modified. Removing the plugin puts the
stock UI back exactly as it was.

## Files

| File | What it is |
|---|---|
| `unraid-revamp.plg` | The plugin. It installs one tiny `.page` file that injects the three files below into every page. |
| `revamp.css` | The theme: design tokens, layout, and every page's styling (47 numbered sections). |
| `revamp.js` | The structural rebuilds (10 numbered sections): drive bays, Dashboard panels, page headers, disk headers, pool/boot cards and so on. |
| `bays.json` | This server's drive chassis: serial → column, row, HBA port (plus the slot name last seen). Written by the Drive Bays configurator. Per server, so not in git. |
| `drivebays.php`, `bays-save.php` | The Drive Bays configurator page and its save endpoint (loaded by two small stubs the plugin installs). |
| `docs/DESIGN.md` | Design decisions and the reasoning behind them. |
| `docs/VALIDATION.md` | How the work was tested, and the latest end-to-end results. |
| `mockups/` | Before/after screenshots for every change (iPhone 16 Pro + desktop). Kept locally, not in the public repo. |

On the server this folder is `/boot/config/plugins/unraid-revamp/` (the X: drive
on Windows is `/boot/config/plugins`).

## Install, update, turn off, remove

- **Install**: Plugins → Install Plugin → paste
  `https://raw.githubusercontent.com/chillypear/unraid-revamp/main/unraid-revamp.plg`
  → Install. This needs the repo to be **public**: Unraid downloads without
  logging in. The installer downloads `revamp.css`, `revamp.js`, `drivebays.php`
  and `bays-save.php` into `/boot/config/plugins/unraid-revamp/`.
- **Update**: Plugins → Check for Updates → Update, then refresh the browser.
  Unraid offers an update only when the `version` in the `.plg` changes, so
  **bump it (and add a CHANGES entry) with every push**. `bays.json` is never
  downloaded or overwritten.
- **Change the theme**: edit `revamp.css`, `revamp.js` or `bays.json` and refresh
  the browser. The plugin reads them from the flash on every page load, so no
  reinstall is needed. On a server installed from GitHub, the next update
  overwrites local edits to the downloaded files: make changes in the repo.
- **Turn it off temporarily**: rename `revamp.css` to `revamp.css.off` (and/or
  `revamp.js` to `revamp.js.off`), then refresh. Updates refresh the `.off`
  copy and leave it off.
- **Remove**: Plugins tab → unraid-revamp → Remove. Everything reverts.

## Drive bays: any chassis, any server

**Settings → User Utilities → Drive Bays** maps disks to bays:

1. Set the chassis: **columns** (the vertical cages as you face the case), **rows**,
   whether **row 1** is the top or bottom row, and the temperature thresholds.
2. Click **Auto-fill** to place parity, then the data disks, then pools, column by
   column. Or pick a disk in each bay from its dropdown. The list comes live from
   *this* server, and a disk can only sit in one bay.
3. Optionally type the **HBA / controller port** for each bay.
4. **Save layout.** The server validates it and writes `bays.json`; the previous
   layout is kept as `bays.json.prev`. Main, the Dashboard and disk pages update
   on the next refresh.

A server without a saved layout shows a *Set up your drive bays* card on Main
instead of empty bays.

## Using it on another Unraid server

The code lives in the public GitHub repo `chillypear/unraid-revamp`. Each server keeps
its own `bays.json`; it is not in the repo (see `.gitignore`), so a fresh install
starts with no layout and updates never touch a server's bays.

**Normal setup:** install from the GitHub URL above, then open
**Settings → User Utilities → Drive Bays**, set up the chassis and save.

**Development setup (a git checkout):** if `/boot/config/plugins/unraid-revamp`
contains a `.git` folder, the installer and updates download nothing, so they
never overwrite work in progress there. Update that server with `git pull`
instead. To move such a server to Plugins-page updates, copy `bays.json`
somewhere safe, delete the folder, install from the URL and put `bays.json` back.

To set up a git checkout:

1. On the other server, open a terminal and check git is there:
   `git --version`.
2. Clone into the plugins folder on the flash:

   ```
   cd /boot/config/plugins
   git clone https://github.com/chillypear/unraid-revamp.git unraid-revamp
   ```

3. Plugins → Install Plugin → the GitHub URL above (or
   `/boot/config/plugins/unraid-revamp/unraid-revamp.plg`; never the installed
   copy at `/boot/config/plugins/unraid-revamp.plg`, which the installer deletes
   before reading).
4. Open **Settings → User Utilities → Drive Bays**, set up the chassis and save.

**Updating** a git checkout: `cd /boot/config/plugins/unraid-revamp && git pull`,
then refresh the browser. Also run the Plugins-page update when the `.plg`
version changed (it may add or remove page files).

If the server has no git, clone on a PC instead, straight onto the server's
flash share (`\\<server>\flash\config\plugins\unraid-revamp`), then do steps 3–4.

Everything else (theme, rebuilt pages) reads that server's own data, so nothing
else needs changing.

## What's different, page by page

| Page | Change |
|---|---|
| Everywhere | One-row header (logo, section tabs, tools, array meter); bottom tab bar on phones; underline page tabs; slim footer status pill; themed dialogs, banners, toasts, notifications drawer and header menu. |
| Dashboard | Live status strip (Array with a mini 3×5 bay map, CPU, Memory, Containers, Network, UPS) plus ten panels: Drives, Processor heat grid, Docker folders, Memory & system storage, Parity, Shares, Network, Users, Tailscale, Motherboard. Stop/Reboot/Shutdown in the strip. **Panels / Classic tiles** switch. |
| Main → Array Devices | **Bays** view: summary bar, your chassis as 15 sleds, and a detail panel for the selected disk (spin, browse, disk log, settings). **List** view brings back Unraid's table. Phones: bays + disk cards. |
| Main → Pool / Boot | Pool and flash cards with capacity bars, members and all their links (pool settings, browse, device settings, disk log, flash settings incl. SMB). |
| Main → Array Operation | Action cards, with Stop marked as the dangerous one. |
| Main → Unassigned Devices | Sections as cards; historical devices as a card grid. |
| Disk pages | Header with SMART health, temperature (min/max), power-on time, bad sectors, cable CRC errors, space, bay position, previous/next. |
| Shares | Header with counts and actions; shares as a card grid. |
| Users | Administrator and share-user profile cards with per-share access chips. |
| Docker | Header with Running / Stopped / Updates counts and all page actions; FolderView3 folder cards restyled. |
| Plugins | Card grid. |
| Settings / Tools | Compact sectioned index; every form is a card with a pinned Apply/Done bar. |
| Apps | Search bar, category rail, compact app cards, themed Info pop-up. |

## How it stays safe

- Unraid's own elements are never moved or deleted. Rebuilt views read the
  original (still live) markup and hide it, so Unraid's live updates keep working.
- Every button in a rebuilt view presses Unraid's original button or follows the
  original link. Nothing new talks to the server.
- Each rebuilt view has a way back to Unraid's own layout where it matters
  (Main: **List**, Dashboard: **Classic tiles**).

See `docs/DESIGN.md` for the reasoning and `docs/VALIDATION.md` for test results.

## Troubleshooting

- **Something looks broken after an Unraid update**: rename `revamp.js` to
  `revamp.js.off` first. Most rebuilds live there, and the CSS alone degrades
  gracefully. If it's still wrong, rename `revamp.css` as well and report what changed.
- **A drive moved bays**: edit its `col` / `row` / `hba` in `bays.json`.
- **Rolling back one change**: every file is under git (see `git log`), so
  `git checkout <commit> -- revamp.css` restores an earlier version.
