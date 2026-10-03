# Database migrations

Every file here is a query that was run against the Nexa Supabase project,
in file name order. File names match the saved query names in the Supabase
SQL editor exactly, so a file and a query can always be matched up.

Letters after a number (009a, 009b, 009c) mean the change was split across
several queries because the SQL editor truncates long pastes.

`008a_dashboard_changes.sql` is the exception: it records schema changes
made through the Supabase dashboard UI rather than through a saved query.

Most of Nexa's privacy and safety rules live in this folder rather than in
the application code: row level security policies, SECURITY DEFINER helper
functions, and triggers. They are enforced by the database, so they hold
even if the interface is bypassed.
