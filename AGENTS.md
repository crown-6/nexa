<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Nexa

A real-time messaging platform. Users message privately, join groups and
channels, share media, post temporary statuses, and control their privacy.

## Stack

- Next.js (App Router), TypeScript, Tailwind CSS
- Supabase: Auth, Postgres, Realtime, Storage
- Deployed on Vercel, source on GitHub

## Hard rules

- Supabase is the only database. Never add another, never store app data
  in local files or in-memory objects.
- Row Level Security is ON for every table. Every table needs policies
  before it is used. No exceptions.
- Never read or write the service_role or secret key in client code. Only
  NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY belong in
  the browser.
- Passwords are handled entirely by Supabase Auth. Never create a password
  column, never hash a password yourself, never log one.
- The profiles table is private to its owner. Other users are read through
  the public_profiles view, which hides phone and last_seen unless the
  owner has made them visible.

## Working rules

- Build one feature at a time. Do not touch files outside the feature
  being asked for.
- Do not refactor, rename, or reorganise existing working code unless
  explicitly asked.
- Before changing the database schema, show me the SQL and wait for
  approval.
- Prefer server components. Use "use client" only where interactivity
  genuinely requires it.
- When unsure about a product decision, ask rather than guess.

## Brand

- Ink #0B0F14, Paper #F6F7F5, Dark surface #0E1318
- Jade #0B8A68 (light mode accent), #22C79A (dark mode accent)
- Display font: Sora. UI font: Manrope. Both from Google Fonts.
- Dark mode is a first-class feature. Every screen works in both themes.

## Current state

Phase 0 complete: deployed to Vercel, Supabase connected.
Phase 1 in progress: profiles table and RLS done, auth UI next.
