# ADR-0009: Organizers approve everything Participants add or change

- **Status:** accepted; amended by
  [ADR-0010](0010-past-meetups-come-from-the-import-and-held-meetups.md), which
  removes the pending Past meetup
- **Date:** 2026-11-27
- **Amends:** the "no moderation queue" access rule in `CONTEXT.md`, and who may
  replace a Place image in [ADR-0008](0008-one-image-per-place.md)

## Context

`CONTEXT.md` said there is no moderation: the club is small and trust is high,
so any signed-in Participant writes directly.

That trust only holds if the people who can sign in are club members. Two ways
to keep it were considered:

- check people: an Organizer lets each new account in once, and after that the
  Participant writes freely;
- check content: anyone may register, and what a Participant submits waits for
  an Organizer.

Checking people puts a gate in front of registration, which is the step that
already puts people off. Reading stays open either way. Checking only new
Places was also considered and rejected: with open registration, anyone could
then rename an approved Place, change its attributes or replace its image.

## Decision

- **Registration is open.** Anyone may sign up. Reading still needs no login;
  writing needs one.
- **Everything a Participant adds or changes waits for an Organizer's
  approval** before anyone else sees it:
  - a new Place (a **pending Place**);
  - an edit to an approved Place — name, point, description, Place attributes
    (a **pending edit**);
  - a new or replacement Place image (a **pending image**);
  - a new Past meetup (a **pending Past meetup**).
- Until approved, a submission is visible only to its author and to Organizers.
  The public map, Place pages and link previews show only approved data. The
  author sees their own submissions marked "waiting for approval".
- A pending edit stores only the fields the Participant changed. On approval
  those fields are written over the current values; other fields stay as they
  are. If two pending edits change the same field, the one approved last wins.
- One person's changes to one Place are **one pending edit**: the next change
  joins the one that waits, and an Organizer approves or rejects them together.
  Setting a field back to the Place's current value takes it out of the edit; an
  edit with nothing left is gone.
- A pending image does not replace the current image until approved. On
  approval the old file is deleted; on rejection the new file is deleted.
- One person has **one pending image** per Place: their next image replaces the
  one that waits. For an approved Place it is a submission of its own, apart from
  their pending edit, so an Organizer decides on the picture and the facts
  separately.
- **A new Place and its image are one submission.** The image is optional and is
  chosen in the form that adds the Place, or added later by the author while the
  Place waits. Approving the Place publishes the image with it; rejecting it
  deletes both. If the author changed the image since the Organizer looked,
  approving is refused, so nobody approves an image they have not seen.
- A Participant suggests an image only for a Place that has an address. Only
  seeded Places lack one, until someone edits them.
- An Organizer **approves** or **rejects** each submission. Rejecting deletes
  it (a rejected Place is deleted with its image). There is no reason or
  message to the author in this version.
- **Organizers act without approval**: what they add or change is applied at
  once. Places and Past meetups loaded by the seed are approved.
- The author may change their own submission while it waits.
- The approving role is the existing **Organizer**. Several people can be
  Organizers; any one of them may approve or reject any submission. There is no
  separate admin or moderator role.
- Approval is enforced by row-level security, not only in the UI: a Participant
  cannot write approved data directly.

## Consequences

- Nothing a stranger submits reaches the public map without an Organizer seeing
  it first, including edits and images on Places that are already approved.
- Organizers get a recurring task: one review list of all pending submissions.
  This is real load on the people the app means to help; several Organizers
  share it. If they are slow, a Participant's contribution waits, but its
  author still sees it.
- Contributing one attribute is still one small action for the Participant;
  it just becomes public later.
- The data model has to keep submissions apart from approved data: a status on
  Places and Past meetups, and separate records for pending edits and pending images.
- The Organizer role is assigned by hand in the database in this version.
