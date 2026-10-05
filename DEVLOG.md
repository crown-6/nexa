# Nexa: development log

## Day 1, Saturday 26 September 2026

### What got built

Project skeleton, deployment pipeline, and working authentication.

- Next.js app with TypeScript, Tailwind and the App Router
- Source on GitHub at crown-6/nexa, private
- Deployed to Vercel at nexa-opal-one.vercel.app. Every push to main
  redeploys automatically.
- Supabase project in West Europe (London), the closest region to Nigeria
- A profiles table with row level security, a public_profiles view, and a
  trigger that creates a profile automatically whenever someone signs up
- Sign up, sign in, sign out, and a page showing the signed-in user

### Decisions and why

**Email sign-up instead of phone.** WhatsApp verifies by SMS, which needs a
paid provider like Twilio. Email costs nothing and meets the same
requirement here. The phone number stays on the profile as an optional
field.

**Passwords never touch my database.** Supabase Auth keeps credentials in a
schema my application cannot read. There is no password column in the
profiles table and there never will be. Someone with full read access to
my tables still could not recover a password.

**Row level security on every table.** Postgres decides who can read each
row, not my application code. The profiles table only lets you read your
own row. Everyone else reaches you through public_profiles, a view that
shows name, username, avatar and bio, and reveals your phone number only
if you have set phone_visible to true. Because the filter runs in the
database, there is no way around it through the interface.

**Automatic RLS switched on at project creation.** New tables start locked
down and I open access deliberately. Forgetting once is how real
applications leak data.

**Email confirmation turned off.** The free tier allows only a handful of
confirmation emails per hour, which makes testing impossible. It stays off.

### Problems and how I fixed them

**The AI wrote correct code but never saved it.** Antigravity reported four
files changed and showed me the diffs. All four files were zero bytes on
disk. The code it generated was right, the write silently failed. I only
caught it by running wc -l in the terminal. The lesson: the IDE shows what
the agent intends, the terminal shows what actually exists, and when they
disagree the terminal is right. I now run git status after every agent
task before trusting anything.

**One npm package was eating a quarter of my disk.** Compiling a single
page was taking 2.4 minutes. My Linux container was 90 percent full with
1.1 GB free. My own folders only accounted for 3 GB of the 8.7 GB in use,
so I checked system-wide and found n8n installed globally at 2.4 GB. I use
n8n in the cloud rather than locally, so removing it freed the space and
build times returned to normal. When something is slow, check the
environment before blaming the code.

**Failed sign-ups wiped the entire form.** Entering a username that broke
the rules cleared every other field and forced the user to start again.
The cause is that React 19 resets uncontrolled forms after a server action
runs. The fix was holding each field in React state so values survive a
failed submit. I also moved the username rules under the field
permanently, greyed out as guidance, turning red with a red border only on
the field that is actually wrong.

**An empty rules file.** The AGENTS.md I wrote for the agent was
overwritten, and I only noticed when the agent answered a question about
project rules using nothing but the Next.js boilerplate. It turns out
next dev regenerates its own section of that file, so I now append my
rules rather than replacing the whole thing.

### Known issues

- The middleware file convention is deprecated in Next.js 16 and should be
  migrated to proxy. Warning only, nothing broken.
- Environment variables are not yet set on Vercel, so the deployed site
  cannot reach Supabase. Local development works.

### Next

Phase 2: one to one messaging with real time delivery.

## Day 3 — 29 September

Built the messaging core: `conversations`, `conversation_members` and
`messages`, with row level security on all three.

Hit the first real database problem. The policy on `conversation_members`
needed to ask "is this user a member of this conversation?", which meant
querying `conversation_members`, which triggered the policy again. Infinite
recursion. The fix was a `SECURITY DEFINER` function, `is_member()`, which
runs with the function owner's rights and so does not re-trigger the policy.
That one function ended up being used by almost every policy I wrote
afterwards, including the storage policies for file uploads.

Added `start_direct_conversation()` as an RPC so that opening a chat with
someone twice reuses the existing thread instead of creating a second one.
Doing it in the database rather than the app means two clicks in quick
succession cannot race each other into two threads.

Read receipts came next: `last_delivered_at` on the member row, and a
`conversation_overview` view that computes `unread_count` per conversation.

**Problem:** messages did not appear until I reloaded the tab. The realtime
subscription was firing correctly, but the chat list is a server component,
so it had rendered once on the server and had no idea new rows existed.
Fixed by calling `router.refresh()` from the client-side notification
component when a message arrives.

**Lesson:** when something "isn't updating", first work out whether the code
that should update it ever runs again at all.

Attachments went into a private storage bucket with policies keyed to the
first folder segment being the conversation id, checked with the same
`is_member()` helper. A file is therefore unreachable by anyone outside the
conversation, and that is enforced by Postgres rather than by my interface.

## Day 4 — 30 September

Editing, deleting, safety, and the first deployment.

Message editing is governed by a `BEFORE UPDATE` trigger rather than by form
validation. It refuses edits after fifteen minutes, refuses to edit a
deleted or attachment-only message, and blocks any attempt to change the id,
sender, conversation or creation time. The rule holds even if someone calls
the API directly.

Deletion split into two behaviours:

- **Delete for me** inserts a row into `message_hides`, and the read policy
  filters those out. Only affects the person who deleted.
- **Delete for everyone** sets `deleted_at`, and the trigger nulls the body
  text. The text is genuinely gone from the row, not merely hidden by the
  interface.

Clear chat works the same way: a `cleared_before` timestamp on the member
row, and the read policy only returns messages newer than it. Clearing a
chat affects nobody else.

Then blocking and reporting: a `blocks` table, an `i_blocked()` helper, and
a `reports` table with reason and status enums.

By the end of the day the `SELECT` policy on `messages` had become the heart
of the project. One condition checks membership, excludes hidden messages,
respects the clear-chat cut-off, and filters blocked senders. Every privacy
promise Nexa makes is in that single policy.

**Problems:**

- The Supabase SQL editor silently truncated long pastes, producing
  `unterminated dollar-quoted string`. Fixed by splitting migrations into
  smaller queries and using `$fn$` instead of `$$` as the quote marker.
- Vercel marked the deployment "Blocked". The commit author email was not
  attached to any GitHub account. Fixed by using the GitHub noreply address
  and pushing a fresh commit.
- The build then failed with `The PNG is not in RGBA format`, from the
  favicon I had generated. Regenerated it properly.

**Lesson:** run `npm run build` locally before every push. A build that
passes in dev can still fail on Vercel.

## Day 5 — 1 October

Chat wallpapers, with a default.

The design is two layers. `profiles.wallpaper` is the account-wide default.
`conversation_members.wallpaper` is a per-chat override, where NULL means
"inherit". Resolution is a single coalesce:

    wallpaper  = member.wallpaper ?? profile.wallpaper ?? none
    brightness = member.wallpaper_brightness ?? profile.wallpaper_brightness

Storing NULL rather than copying the default value is what makes it behave
properly: change your default later and every chat that never had its own
wallpaper follows along, while the ones you customised stay put.

Added a brightness slider constrained to 20–140 by a check constraint, so a
dark wallpaper can be dimmed enough to read messages over.

Custom uploads go to a private `wallpapers` bucket scoped to the user's own
folder. Prepared 24 preset wallpapers (illustrated art, cityscapes, nature)
at 1200×1800 webp with thumbnails, plus ten solid colours.

A wallpaper is personal to the person who set it. The other party never sees
it. That falls out naturally from storing it on the member row rather than
on the conversation.

## Day 6 — 2 October

A day of making it feel like a real chat app rather than a message list.

**Emoji picker.** One shared component, native rendering so it uses the
system emoji font, inserting at the cursor rather than appending at the end.
Reused later in the bio field and in reactions.

**Voice notes.** `MediaRecorder` with opus, capped at five minutes.
Amplitude peaks are sampled while recording and stored as a `smallint[]`, so
the player can draw the waveform without downloading and decoding the audio
first. Added a `voice` value to the `attachment_kind` enum so a recorded
note renders as a waveform player while an uploaded MP3 stays a file card.

**Problem:** the voice bubble overflowed its own background and spilled onto
the wallpaper. The waveform was laid out at a fixed pixel width, and flex
items default to `min-width: auto`, which means they refuse to shrink below
their content. So instead of the waveform compressing, it forced the bubble
open. Fixed by drawing the waveform as a scalable SVG with a viewBox and
setting `min-width: 0` on its container.

**Bio.** 160 characters, enforced by a check constraint. The counter uses
`[...str].length` rather than `str.length`, because an emoji can be several
JavaScript code units and a naive count tells the user they have run out of
room when they have not. Gated behind `bio_visible` in the
`public_profiles` view, matching how phone and last seen were already
handled.

**Delete for me, extended to received messages.** The database had always
allowed this: `message_hides` is keyed on (message, user) and says nothing
about who sent it. The restriction was entirely in my interface, which only
offered the menu on your own messages. A good reminder that a limitation you
run into is not always where you assume it is.

Moved the profile photo actions out of the header dropdown and into
Settings, and made replacing a photo delete the old file so storage does not
fill with orphans.

## Day 7 — 3 October

**Reply.** Used `messages.reply_to_id`, which had been sitting in the schema
since Day 3, unused. Handling the awkward cases mattered more than the happy
path: a reply whose original was deleted for everyone, or hidden by the
current user, or sent by someone they have since blocked. All three now show
a graceful placeholder instead of an empty box.

**Reactions.** A `message_reactions` table with `PRIMARY KEY (message_id,
user_id)`, which makes "one reaction per person per message" a database rule
rather than something the interface politely observes. Two triggers: one
fills `conversation_id` from the message itself so a client cannot claim a
reaction belongs somewhere it does not, and one clears reactions when a
message is deleted for everyone, since a foreign key cascade does not fire
on a soft delete.

**Got the schema into the repo.** Twenty migrations had accumulated in the
Supabase dashboard while only six were in version control, and the numbering
in the two places had already drifted apart to mean different things.
Renamed the repo files to match the saved query names exactly, copied the
other fifteen across, and wrote a README explaining the convention.

**Reflection:** most of the real thinking in this project lives in the
schema. The row level

## Day 8 — 3 October

A continuation of the same session as Day 7. Three things: a positioning bug
that had been quietly making the app hard to use, the schema for groups and
channels, and a first attempt at suggesting people.

**The message action menu was anchored to the wrong element.** Hovering an
older message showed a "..." button that belonged to a different message,
and the menu that opened floated over neighbouring bubbles and swallowed
clicks meant for them. Reacting to anything other than the most recent
message was effectively impossible.

The cause was two mistakes compounding. The trigger was absolutely
positioned, but the bubble it belonged to was not a positioned ancestor, so
every trigger in the list anchored to the same distant element and they all
piled up in one place. The menu then rendered inline inside the scrolling
list with no portal and no stacking context of its own.

The fix was to give each message row its own positioned wrapper, move the
menu into a portal at the document body, reduce it to a single instance
tracked by which message id is open, and add a click-capturing backdrop. It
also now flips to open upward or sideways when it would otherwise run off
screen, and closes on scroll, because a menu anchored to a position that has
scrolled away is worse than no menu at all.

**Lesson:** an absolutely positioned element that appears in the wrong place
is almost always anchored to an ancestor you did not intend. Check which
ancestor is positioned before adjusting any offsets.

### Groups and channels

Before writing the migration I queried `information_schema.columns` for the
three conversation tables rather than working from memory, and it was worth
doing. Three columns I was about to add already existed: `conversations.title`,
`conversations.avatar_url`, and `conversation_members.role`. So did
`muted_until`, which means mute has been sitting in the schema unused this
whole time and only needs an interface.

The `role` column was text rather than an enum, so rather than converting the
type I normalised the existing values and added a check constraint allowing
only member, admin and owner. Less elegant than an enum, but it does the same
job without a risky type change on live data.

**Creating a group needed its own function.** You cannot insert members into
a conversation you do not yet belong to, because the membership policy
refuses it, and you cannot belong to a conversation that does not exist yet.
`create_group()` resolves the circle by doing the whole thing inside one
`SECURITY DEFINER` function, the same pattern `start_direct_conversation()`
already used for one-to-one chats.

**The privilege escalation I found by reasoning rather than by a bug.**
Row level security operates on rows, not columns. The existing policy that
lets a member update their own membership row, which exists so people can
mute a chat, set a wallpaper and update their read position, would equally
have let them set their own role to owner. Nothing in the application offered
that, but the application was never the thing stopping it.

The fix is a trigger, `guard_member_role()`, which refuses any role change
from someone who is not an administrator and protects the owner role
separately from the rest.

**Lesson:** an update policy scoped to a row grants every column in that row.
If some columns are sensitive, a policy is not enough and a trigger is
required.

**Owner succession, and a trigger that had to break its own rule.** If the
owner leaves a group, somebody has to inherit it, otherwise the group is left
with nobody able to administer it. A trigger on member deletion promotes the
longest-standing admin, or the longest-standing member if there are no
admins. But that promotion is precisely the operation `guard_member_role()`
forbids, and the guard fires regardless of the fact that the succession
function is `SECURITY DEFINER`.

The answer was a transaction-local setting. The succession function sets
`nexa.owner_succession` to on for the length of its transaction, the guard
checks for it and stands down, and the flag disappears when the transaction
ends. It cannot be set by a client and it cannot leak into another request.

**System notices are written by the database, not by the app.** "Aanu added
Michael" is a real message row with a null sender and a jsonb `event` column,
inserted by a trigger as a side effect of the membership change. Two reasons.
The messages insert policy requires `sender_id = auth.uid()`, so the
application cannot write a null-sender row at all. And if it could, any
client could forge "Aanu removed Michael". Making the database the author
closes both.

**A channel is a group with one rule changed.** Only administrators may post.
That is enforced by a trigger on message insert that refuses anyone else,
which is the difference between hiding a composer and actually preventing a
post. The hidden composer is a courtesy; the trigger is the rule.

### People you may know

Without contact import the only graph Nexa can see is its own. The function
ranks candidates on two signals: how many groups you already share, weighted
heaviest, and how many of your contacts they have in common with you. It
excludes yourself, anyone you already have a direct chat with, and anyone
blocked in either direction, because filtering only people you blocked would
still surface you to someone who blocked you.

It runs as `SECURITY DEFINER` so it can traverse the whole membership graph,
but it returns only user ids and counts. Names and avatars are fetched
separately through `public_profiles`, so the field-level privacy controls
still apply to whatever is displayed.

Worth being honest about the limit: with a handful of test accounts there is
not enough graph for the ranking to mean anything. The weights were chosen,
not tuned, and this becomes genuinely useful at perhaps fifty users. That is
a cold start problem rather than a flaw in the approach, but it is not
something to claim otherwise in the report.

### Documentation

Caught the devlog up with days 3 to 7, and produced a full project record
covering the architecture, the complete schema, every feature with its
current state, and the twelve problems encountered so far with their actual
causes.