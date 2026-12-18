# University Engineering League

A complete Node.js, Express, PostgreSQL/SQLite-compatible and vanilla JavaScript football tournament platform.

## Run

```powershell
npm install
$env:ADMIN_PASSWORD = "choose-a-unique-password-of-at-least-12-characters"
npm run seed
Remove-Item Env:ADMIN_PASSWORD
npm start
```

On macOS/Linux, set the variable for the seed command like this:

```sh
ADMIN_PASSWORD="choose-a-unique-password-of-at-least-12-characters" npm run seed
npm start
```

Use your own strong password (at least 12 characters). The seed command hashes it before storing it. To change the admin password on an already-seeded database, set `ADMIN_PASSWORD` and run `npm run seed` again; existing league data is left unchanged. If the variable is omitted on an already-seeded database, the seed command does nothing.

Open http://localhost:3000

## Persistent hosting storage

The app uses `data/league.db` and `server/uploads` by default. On a hosting
platform, mount a persistent disk and configure both paths to locations on that
disk:

```text
DB_PATH=/persistent-data/league.db
UPLOADS_PATH=/persistent-data/uploads
```

The directories are created automatically. Keep the same disk mounted across
restarts and deployments. If only `DB_PATH` is configured, uploaded images still
use the default `server/uploads` directory and may be lost during replacement.

## Admin

- Login: http://localhost:3000/admin/login.html
- Username: `admin`
- Password: the value supplied as `ADMIN_PASSWORD`

`ADMIN_PASSWORD` is the source of truth when it is configured. Changing it and restarting the service immediately changes the admin login password; the database does not need to be reset. The password must contain at least 12 characters.

### Recover an existing deployment

Set `ADMIN_PASSWORD` in the hosting environment to a new unique password with at least 12 characters, then restart or redeploy the service. Log in with username `admin` and that new environment password.

If `ADMIN_PASSWORD` is not configured, the server falls back to the password hash stored in the SQLite database. Never commit the password or expose it in frontend code.

## Features

- Public home, groups, teams, players, team details, matches, standings, top scorers and about pages
- Exactly six fixed groups
- Automatically calculated standings and goal rankings
- Protected session-based admin dashboard
- Team, player, group, match, score, goal and Man of the Match management
- Logo and player photo uploads
- SQLite for local development and Supabase PostgreSQL for persistent hosting
- PostgreSQL transaction-based match updates

## Supabase and Render migration

The application uses SQLite when `DATABASE_URL` is not set. Set `DATABASE_URL` to use Supabase PostgreSQL in local and deployed environments.

### 1. Create Supabase resources

1. Create a free Supabase project.
2. Open Supabase SQL Editor and run `supabase/schema.sql`.
3. The app creates a public Storage bucket named `league-images` on the first image upload. The Supabase service-role key must be allowed to manage Storage buckets. To use a different bucket, set `SUPABASE_STORAGE_BUCKET` to its name; the app creates that bucket as well.
4. Copy the project URL and service-role key. The service-role key is server-only and must never be placed in public JavaScript or GitHub.

### 2. Get the database connection string

In Supabase, open Project Settings → Database → Connect. Prefer the direct/session connection string for migrations and a pooler connection string for Render runtime traffic. Set it as `DATABASE_URL` and keep `PGSSLMODE=require` unless your specific connection configuration requires a different setting.

### 3. Back up and migrate SQLite

The SQLite database is at `data/league.db`. The migration script creates a timestamped backup automatically before writing to Supabase:

```powershell
$env:DATABASE_URL = "your-supabase-postgresql-connection-string"
$env:PGSSLMODE = "require"
$env:SUPABASE_URL = "https://your-project.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY = "your-service-role-key"
$env:SUPABASE_STORAGE_BUCKET = "league-images"
npm run migrate:postgres
Remove-Item Env:DATABASE_URL
```

The migration is rerunnable and uses stable document IDs. It does not delete or overwrite `data/league.db`. It preserves existing table IDs and resets PostgreSQL sequences after import.

After migration, verify table counts and referential integrity without changing data:

```powershell
npm run verify:postgres
```

For existing local `/uploads/...` team logos and player photos, configure Supabase Storage before running the migration. The script uploads those files and replaces image references with public Supabase URLs.

### 4. Configure Render

Set these Render environment variables:

```text
DATABASE_URL=<Supabase PostgreSQL connection string>
PGSSLMODE=require
SESSION_SECRET=<long-random-secret>
ADMIN_PASSWORD=<password-of-at-least-12-characters>
SUPABASE_URL=<Supabase project URL>
SUPABASE_SERVICE_ROLE_KEY=<service-role key>
SUPABASE_STORAGE_BUCKET=league-images
DB_POOL_MAX=10
```

Do not set `DB_PATH` or `UPLOADS_PATH` if PostgreSQL and Supabase Storage are fully configured. Redeploy after environment variables are saved.

### 5. Verify persistence

1. Open the admin login and confirm the dashboard loads.
2. Add a temporary team, player, and match.
3. Confirm they appear through the public pages and in Supabase tables.
4. Restart or redeploy the Render service.
5. Confirm the temporary records still exist.
6. Delete the temporary test records through the dashboard.

### 6. Free-tier limitations

Supabase Free and Render Free can sleep or pause services and impose database, bandwidth, backup, and compute quotas. They do not guarantee high traffic capacity. The application uses a small connection pool and indexed PostgreSQL tables, but sustained 5,000–50,000 monthly visitors depend on bandwidth and database usage. Check current provider quotas before production use.

## Structure

- `public/` — HTML, CSS, JavaScript and assets
- `server/routes/` — public, authentication and admin APIs
- `server/database/` — SQLite/PostgreSQL adapter, migration and seed code
- `server/uploads/` — local development uploads fallback
- `server/middleware/` — admin route protection
- `scripts/migrate-sqlite-to-postgres.js` — explicit SQLite-to-Supabase migration
- `scripts/verify-postgres.js` — read-only PostgreSQL record and integrity verification
- `supabase/schema.sql` — PostgreSQL schema for Supabase SQL Editor
