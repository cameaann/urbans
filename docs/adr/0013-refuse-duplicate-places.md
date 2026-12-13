# ADR-0013: Refuse a second copy of a Place

- **Status:** accepted; replaces "duplicates are allowed" in the first-version spec (#2) and issue #8
- **Date:** 2026-12-02

## Context

The first-version spec allowed duplicate Places, to be merged later by an
Organizer, so that adding a Place would never be slowed down.

In use this went wrong at once. The map search
([ADR-0012](0012-map-search-with-photon.md)) gives the same point for the same
place every time. A second "Didrichsen Art Museum" therefore landed exactly on
the first, with its marker on top of the first one's, and the map opened the
new, empty copy. To the person it looked as if the Place had been overwritten
and what they had filled in was lost. Nothing in the app merges Places yet, and
nobody needs two copies of one Place in the database.

## Decision

- A **duplicate** is an approved Place with the **same name**, ignoring capital
  letters and extra spaces, **within 200 m** of another approved Place.
- Adding a duplicate is refused, and so is an edit (a new name or point) that
  would make one. The form says which Place is already there and links to it.
- The same name far away (two kiosks with one sign) and another name at the
  same spot (a café inside a museum) are different Places, and are allowed.
- The check lives in the database, as a trigger on `places`, so no way of
  writing gets round it ([ADR-0002](0002-supabase-for-data-auth-and-storage.md)).
  It also makes two people adding the same Place at the same moment wait for
  each other, so only one copy is made.
- Pending Places (Participants' submissions, #9) are not compared: whether one
  duplicates an approved Place is decided when an Organizer approves it.
- The database's own upkeep, with the service key (the seed command, fixes by
  hand), is not checked. The seed matches Places by name, and by the list entry
  each seeded Place remembers (issue #18), so a rerun adds no copy anyway
  ([ADR-0006](0006-cold-start-from-whatsapp-export.md)).

## Consequences

- One Place, one record: what people fill in about a Place goes to the one
  record the map shows.
- Copies made before this decision stay until someone deletes or merges them;
  only new writes are checked.
- A Place really sitting next to one of the same name, within 200 m, needs a
  name that tells them apart. That is rare, and the name is clearer for readers
  too.
- 200 m allows for picking the same place a little differently on the map. A
  copy picked further away than that, under the same name, is still let through.

## Alternatives considered

- **Warn and allow** — rejected: two records for one Place help nobody, and
  someone in a hurry clicks past a warning.
- **Same name anywhere** — rejected: different places do share names.
- **Same spot, any name** — rejected: a museum and its café are two Places.
