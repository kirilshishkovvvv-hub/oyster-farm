# Outstanding issues and open questions

## To confirm with the farm
- [x] **Line layout and orientation.** Confirmed: 3 columns × 2 rows (1/2 west, 3/4 middle, 5/6 east), buoy 1 at the north end, land to the west.
- [ ] **Satki positions on the rope.** Built from the owner's drawing: 2 satki on the west side and 2 on the east side of each section, one near each buoy (see DECISIONS 19). Confirm on site: sides, and whether they sit at 25 % / 75 % of the section.
- [ ] **"На суша".** Should the satka keep its position while on land? The current answer is yes.
- [ ] **GPS check on site.** The owner gave Л2 (buoy 26) and Л5 (buoy 1). Lines 1, 3, 4 and 6 are derived from a regular 3 × 2 grid (`src/config/gps.ts`). Check all six on the real-world map, and correct any that are off under Админ → Ферма и линии.
- [ ] **Old app data.** The previous app stored data in Claude artifact storage, so it cannot be read from here. If it holds real data, export it and an importer can be written.

## Verified on the live site (2026-10-29)
- Published at https://kirilshishkovvvv-hub.github.io/oyster-farm/, connected to the Supabase project.
- On the owner's phone: sign-in, installing the app (logo icon), creating a satka, and scanning its QR code with the camera all worked.

## Not verified yet
- **The message shown after denying camera access**, on a real phone.
- **`supabase/tests/checks.sql`** has not been run against the live project (optional self-check).
- **Sync between two real devices** (Realtime updates and the conflict flow) against Supabase. In demo mode the conflict flow was tested with a simulated second device.

## Two states (0.3.1)
- [ ] **Run `supabase/migrations/0005_two_states.sql`** in the live Supabase project before publishing 0.3.1.
- [x] **Placing and states stay separate** (owner, 2026-12-04): the state is always set by hand; placing or unplacing a satka does not change it.

## Placement by scanning (0.3.0)
- [x] **`supabase/migrations/0004_scan_placement.sql`** run in the live Supabase project, and 0.3.0 published (2026-12-04).
- [ ] **Label material test:** 5–10 position labels in 2 materials, for a month at sea, before ordering all 600 (see DECISIONS 25).
- [x] **Scanning on the owner's phone** (2026-12-04): creating a satka on shore, scanning a position label and a satka label, and the occupied-position question all worked.
- [ ] **Scanning in real conditions at sea** (sunlight, wet labels, rocking boat) is not tested yet.

## Known limitations
- **Free-tier Supabase pauses a project after 7 days without any requests.** Daily use prevents this. If it happens, press "Restore" in the dashboard.
- **Free tier has no point-in-time recovery.** Use the nightly encrypted backup workflow plus the weekly export (see BACKUP.md).
- **Archive is permanent**, and there is no "restore". This is by design: codes are never reused. A satka found again gets a new satka/code.
- **History older than 180 days is not stored on the phone.** "Покажи цялата история" loads it when online.
- **Map tiles are cached only for areas already viewed online.** Offline, the map shows only areas that were loaded before.
- **Admin actions need a connection.** These are users, lines, settings and export; corrections can be queued offline.
- **Publishing uses GitHub Desktop** (Git for Windows is not installed). After a change: Commit, then Push origin; the Deploy workflow rebuilds the site in about 3 minutes.
- **Nightly database backup is not switched on yet.** It needs two GitHub secrets and the `BACKUP_ENABLED` variable (see BACKUP.md). Until then, use Админ → Резервно копие weekly.

## Problems in the old app (`legacy/`), fixed by this build
1. All data was one JSON blob in artifact storage, so two devices saving at once overwrote each other. There was no real database, authentication, backups or offline sync.
2. The QR scanner used `cams[0]`, often the front camera, and showed generic errors.
3. The map was blank until GPS was entered.
4. There were 12 operation types instead of the 3 required statuses.
5. Notes were inserted with `innerHTML` (XSS risk).
6. There were no roles, and anyone could open "reset ALL data".
7. There was no way to correct a size.
8. Lines were split into groups A/B.
9. Search needed an exact ID, and the size order was wrong.
10. The Admin button sat next to the compass, and the seamark toggle shared the admin toolbar.
11. Dates used UTC, so the date was wrong after midnight local time.
