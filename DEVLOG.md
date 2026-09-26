cd ~/nexa
cat > DEVLOG.md << 'EOF'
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

**Email confirmation turned off during development.** The free tier allows
only a handful of confirmation emails per hour, which makes testing
impossible. This goes back on before submission.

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
EOF
