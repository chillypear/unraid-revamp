# Design decisions

This records what was changed in the Unraid UI, and **why**, so later changes keep
the same reasoning. It covers the brief, the design language, the engineering rules
the whole thing depends on, then each page.

## 1. The brief

- A **fresh dark design** for the whole Unraid web UI, not a recolour. The user's
  words: *"You can REALLY revamp the UI"* and, later, *"a lot of pages got color
  upgrades, but not rewrites"*: every page should get a new structure.
- It must work on an **iPhone 16 Pro (402×874)** and a **2560×1440 desktop**. A
  mockup at both sizes was produced for every change (`mockups/`).
- The 3×5 drive chassis should be visible as it physically is.
- Delivered as a **small local plugin**: survives reboots; uninstalling reverts
  everything. FolderView3's CSS injection was ruled out because it only reaches
  Docker, VMs and Dashboard.

## 2. Design language

| Token | Value | Use |
|---|---|---|
| `--rv-bg` | `#0b0d11` | Page background, sunken wells (inputs, bay cages, stat tiles) |
| `--rv-surface` | `#12151b` | Cards and panels |
| `--rv-raised` | `#191d25` | Raised elements, card gradients, buttons |
| `--rv-hover` | `#1f242e` | Hover states |
| `--rv-border` / `-strong` | `#232833` / `#313847` | Dividers / control borders |
| `--rv-text` / `-2` / `muted` | `#e7eaf0` / `#b4bbc8` / `#7f8899` | Primary / secondary / labels |
| `--rv-accent` / `-2` | `#7b93ff` / `#a5b4ff` | Periwinkle: selection, primary buttons, bars |
| `--rv-ok` / `warn` / `err` | `#34d399` / `#fbbf24` / `#f87171` | Status only (never decoration) |

Why:

- **Blue-black instead of Unraid grey/orange.** A cool near-black reads as
  modern and makes the status colours pop. Unraid's orange did double duty as brand
  colour *and* warning colour, which made warnings hard to see.
- **One accent (periwinkle).** It's distinct from green, amber and red, so a
  coloured element is either "selected / primary" or a status, never ambiguous.
- **Status colours are reserved.** Amber means *attention* (temp ≥ 45 °C, disk ≥ 90 %
  full, an update available), red means *problem* (≥ 55 °C, errors, failing SMART,
  Stop/Shutdown on hover). Descriptive help text that Unraid colours orange is
  muted instead, because it isn't a warning.
- **Cards with 14 px / 9 px radii**, subtle top-left gradients and 1 px borders: the
  same card language on every page, so rebuilt pages feel like one product.
- **Numbers are tabular** (`font-variant-numeric: tabular-nums`), so live values don't
  jitter as they update.
- Unraid's own variables (`--background-color`, `--brand-orange` …) and the Vue
  components' HSL tokens (`--background`, `--primary` …) are re-pointed to the same
  palette, so parts I never touched directly (header menu, drawer) follow
  automatically.

## 3. Engineering rules (the important part)

These came from real breakages during the work and are what keep the theme safe
across Unraid's live updates.

1. **Never move or delete Unraid's elements; hide them and read them.**
   Unraid's pages update themselves live (nchan) by element id and class. Every
   rebuilt view (`revamp.js`) builds *new* markup next to the original, reads the
   original for data, and hides the original (`display:none` or off-screen). Moving
   tiles or rows would break those updates and drag-sorting.
2. **Every action in a hidden element must stay reachable.** A rebuilt card once
   dropped the flash drive's link to its SMB settings. Now each rebuild exposes
   every link and control of what it hides (settings, browse, disk log, spin, flash
   settings), and buttons call the *original* element's `click()`, so behaviour,
   confirmations and permissions are Unraid's own.
3. **Off-screen, not `display:none`, where Unraid checks visibility.** Some Unraid
   code only updates while visible (share stream counts, per-core CPU text). The
   Dashboard's stock tiles are therefore moved off-screen, and the CPU heat grid
   reads Unraid's live chart data (`cpuchart.customData.cpuData`) because the
   per-core text is only refreshed when its tile is on screen.
4. **A way back.** Where a rebuild hides a whole Unraid view, a switch restores it:
   Main **Bays / List**, Dashboard **Panels / Classic tiles** (remembered per browser).
5. **CSS specificity.** Unraid styles bare `button`/`input` with `#displaybox` and
   `!important`. Theme components therefore use `html body #displaybox …` selectors
   with `!important` where they compete (this fixed the misaligned detail-panel
   buttons and the invisible Bays/List selection).
6. **Stickiness needs a non-scrolling ancestor.** Unraid's `.content` is a scroll
   box, which traps `position: sticky`. On form pages it's switched to
   `overflow-x: clip` so the Apply/Done bar can pin to the viewport.
7. **Structure varies; target by intent, not depth.** Share and user pages wrap rows
   in `div.shade` groups; plugins add their own grids and inline widths. Rules cover
   these variants explicitly, and phones cap hard-coded widths (`max-width:100%`).
8. **Everything is reversible.** Rename a file to `.off`, use the view switches, or
   uninstall. Each step was backed up (`*.bak-vN`), and the project is now in git.

## 4. Navigation

- **Sidebar removed.** Unraid's 64 px icon sidebar wasted width (user feedback).
  - **Desktop:** the sections became labelled tabs inside a single 60 px header row
    (logo · tabs · tool icons · array meter · server · bell · menu). It used to be
    147 px.
  - **Narrow desktops:** they progressively drop tool icons, then labels, so nothing
    clips (tested at 800–1710 px).
- **Phones:** a bottom tab bar (thumb reach), safe-area aware; the header shrinks to
  54 px.
- **Page tabs:** an underline bar instead of a boxed pill group. Inactive tabs were
  50 % opacity and unreadable. Page actions (e.g. *Check for Updates*) sit on the
  same line.
- **Footer:** a 30 px status line. "Array Started" becomes a green/amber/red pill;
  the sensor readouts hide themselves when there are no sensors ("⋅⋅⋅ °C").

## 5. Page decisions

### Dashboard (`revamp.js` §2, §3, §5; CSS §27, §28, §34)
- **Problem:** the first version put a status strip *on top of* Unraid's tiles, so
  everything appeared twice in two styles.
- **Decision:** the strip summarises, panels give detail, and Unraid's tiles are
  hidden (off-screen, still live). The panels are built from the tiles' data, so
  they show the same truth.
- **Strip:** Array (with a mini 3×5 bay map: the chassis is the identity of this
  server), CPU (sparkline), Memory, Containers, Network (in/out sparklines), UPS
  (turns red when not *Online*).
- **Panels:**
  - *Drives:* status, temp, SMART, utilisation per disk and pool.
  - *Processor:* a heat grid of all 32 threads, instead of 32 bars.
  - *Docker:* folders with their state.
  - *Memory & system storage:* a stacked RAM bar plus boot, log and Docker-folder
    usage.
  - *The rest:* Parity, Shares, Network interfaces, Users, Tailscale, Motherboard.
- **Layout:** masonry grid (JS sets row spans from measured heights): four columns
  at 1440p, one on phones.
- **Server controls:** Stop array / Reboot / Shutdown move into the strip and press
  Unraid's originals, so its confirmation dialogs still appear.

### Main (`revamp.js` §1, §8; CSS §12, §15, §30, §37, §39)
- **Bays view:** a summary bar (from Unraid's totals row, including *Spin all*),
  your chassis as 15 sleds (bay positions from `bays.json`), and a detail panel
  for the selected disk that stays in view as you scroll (sticky; the scroll-box
  ancestors are set to `overflow: visible`, or stickiness silently does nothing).
  - **Why:** the physical layout is how you think about the drives; the table is
    secondary.
  - **List view:** shows the bays over Unraid's full table.
- **Phones:** bays plus per-disk cards. A detail panel doesn't fit, so tapping a bay
  opens the disk.
- **Pool / Boot:**
  - *Cards:* capacity bars and member drives, with every original link restored.
  - *Internal Boot note:* kept inside the boot card.
- **Array Operation:** each row becomes an action card (explanation left, button
  right). *Stop* gets a red tint because it's the destructive one.
- **Unassigned Devices:** each section is a card; historical devices become a grid.

- **Array Operation, "parity first":** a ring shows days since the last parity check (green, amber if it
  was incomplete or found errors) or, during a check, its live progress; position, speed, time left and errors
  sit beside it, with Check / Pause / Cancel / History. One row underneath holds the array state, Stop, and
  the Disks, Mover and Power actions.
  - **Why:** the page is mostly about parity; a card for every action, each with a sentence repeating its
    button, gave Spin Down the same weight as Stop array. Unraid's controls stay in the page, hidden, and are
    pressed by ours, so behaviour (confirm dialogs, disabled states) is Unraid's own. Any state other than
    Started (stopped, starting, Format prompt) keeps the per-row cards.

### Disk pages (`revamp.js` §7; CSS §36)
- **Header:** identity, SMART health (pass/fail badge), temperature with lifetime
  min/max, powered-on time, bad sectors (reallocated + pending + uncorrectable),
  cable CRC errors, space and a mini bay map with this bay lit.
- **Data sources:** the SMART data comes from the page's own Attributes/Identity
  tabs (loaded asynchronously, so the header rebuilds as they arrive). Space comes
  from a snapshot that Main saves, shown with its age, because it isn't on this
  page.
- **Previous / next:** compact links named after the actual neighbouring disks,
  replacing anonymous arrows.

### Shares, Plugins (`revamp.js` §9; CSS §17, §29, §38)
- **Cards at all sizes** instead of tables: a share is a thing with a name, free
  space, security and a storage path, not a row of columns.
- **Shares header:** counts and actions (Add share / Compute all / Clean up), which
  mirror the disabled state of Unraid's originals.

### Users (`revamp.js` §4, §11; CSS §31, §47)
- **Administrator card:** root is shown separately and states plainly that it is
  not used for SMB/NFS.
- **Share-user cards:** per-share access chips (R/W, Read, None), read from each
  user's edit page.
- **Delete… on each share user:** Unraid only deletes users from their edit page
  (Delete checkbox, then confirm), which the rebuilt list didn't reveal. The button
  opens the edit page with that control outlined in red and a one-line hint. It
  never ticks or submits anything itself, so the deletion stays a deliberate,
  stock two-step action. Root has no Delete (Unraid doesn't allow it).

### Docker (`revamp.js` §6; CSS §10, §18, §35)
- **Header:** Running / Stopped / Updates counts plus every page action. This
  replaces a lone tab, a stray toggle row and nine stock buttons at the bottom.
  FolderView's own view toggles are *moved* into the header, not copied, so they
  keep working.
- **Folder cards:** FolderView3's are kept and restyled. The FV3 files themselves
  were never edited.
- **Orphaned images (§13; CSS §50):** one folder card of our own at the end of the
  list. FolderView3 folders can only hold containers. Unraid's rows stay in place,
  hidden, and Remove calls Unraid's own `rmImage()`, which asks first.
- **FolderView3's column sizing (CSS §51):** it assumes a table and, when the browser is
  zoomed, sets `max-width: 0` on every cell. It is switched off when the list is a grid.
- **Menus from the folder window (§14; CSS §52):** the window is a modal `<dialog>`, which
  covers and disables everything outside it whatever the z-index. Unraid's context menu moves
  into the window while it is shown; confirmations (`swal`) close the window first.

### Settings forms (CSS §24, §25, §32, §44)
- **Cards of rows:** every form becomes a card of rows. Labels are capped at 300 px
  (or 35 %), because a 35 % label column at 1440p left a huge gap. Phones stack the
  label above the control.
- **Pinned action bar:** the Apply/Done row sticks to the bottom of the viewport
  while its card is on screen, so long forms don't need scrolling to save. It isn't
  applied when that row also holds other fields.
- **Read / Write settings:** that block (share, user and flash SMB/NFS pages) gets
  its own card instead of floating over the form.

### Settings / Tools index (CSS §16, §41)
- **Compact rows:** the first card version was bulky (64 px tiles). It became one
  card per section with compact 40 px rows, so all of Settings fits on one screen.

### Apps (CSS §21, §42)
- **Layout:** a large sticky search bar, a category rail, section headings with
  *Show more* pills, compact app cards (52 px icon, 3-line description, actions
  along the bottom).
- **Info pop-up:** re-laid out below the header.

### Pop-ups (CSS §45, §46)
- **Drawer, header menu and Vue dialogs:** themed through their design tokens.
  Per-notification *Delete* buttons are quiet outlines; 70 bright buttons in a
  column was noise.
- **Dialogs (SweetAlert):** Confirm is the accent colour, Cancel an outline.
- **Banners and toasts:** moved below the sticky header; banners were completely
  hidden behind it. Toasts are dark cards with a status-coloured edge and step
  below an open banner.

## 6. Drive Bays configurator (`drivebays.php`, `bays-save.php`; CSS §48)

The bay layout was hard-coded for one server (3×5, its serials). To make the plugin
portable it got a settings page, Settings → User Utilities → Drive Bays.

- **Where:** a normal Unraid settings page under User Utilities, where plugin
  settings live.
- **Disk list:** comes from Unraid's live state (`disks.ini`, plus `devs.ini` for
  unassigned devices), so it reflects whichever server it runs on. Disks are keyed
  by serial, the last part of the disk id, which is what the bay views read from
  Main, because slot names change when disks are reassigned.
- **Picking disks:** a dropdown per bay rather than drag-and-drop, because it works
  the same on a phone. Choosing a disk that's already placed moves it, so a disk
  can never be in two bays. **Auto-fill** gives a sensible starting layout in one
  click.
- **The grid** uses the same cage/sled styling and row-1-top/bottom logic as Main,
  so what you configure is what you'll see.
- **Saving:**
  - It posts to a small PHP endpoint that checks Unraid's `csrf_token`, validates
    every field (grid size, positions in range, no duplicate bays or serials, safe
    characters), and writes atomically (temp file, then rename).
  - It keeps `bays.json.prev` as a one-step undo.
  - It runs no shell commands and touches no other file.
- **Editing later:** the plugin installs only stubs (`DriveBays.page`,
  `save-bays.php`) that include the real files from the flash, so later edits need
  only a refresh, like the rest of the theme.
- **Empty state:** with no layout, Main shows a *Set up your drive bays* card
  linking to the page, and the Dashboard leaves out its mini bay map.

## 7. Known limitations

- Desktop mockups were captured through a browser pane that was narrower than
  2560 px, so some are scaled overviews; 1280 px close-ups were added for detail.
- The Dashboard tiles can no longer be drag-sorted in Panels mode (they're hidden);
  use *Classic tiles* to rearrange them.
- The share edit page's Apply/Done row isn't pinned (it shares a row with the
  Delete checkbox).
- Rebuilds depend on Unraid 7.4 markup. After an Unraid update, check
  `docs/VALIDATION.md`'s checklist; if something breaks, `revamp.js.off` falls back
  to CSS-only styling.
- Disk space on disk pages comes from Main's last snapshot (shown with its age).
