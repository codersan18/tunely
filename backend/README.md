# Tunely backend (Neon)

One Neon Function (`index.mjs`, slug `api`) plus a Postgres table and a storage bucket,
in the Neon project **tunely** (`round-pond-23269926`, branch `main` = `br-polished-mud-azcthrf7`, region Singapore).

- API: `https://br-polished-mud-azcthrf7-api.compute.c-3.ap-southeast-1.aws.neon.tech`
- Audio + covers: public bucket `songs` (`audio/<sha256>.<ext>`, `art/<sha256>.<ext>`)
- Song list: table `songs` in database `neondb`

## Endpoints

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/songs` | anyone | all songs, newest first |
| POST | `/plays` | anyone | count a play `{ songId, device }` (once per device + song per 10 min) |
| GET | `/popular?days=7&limit=20` | anyone | most played songs lately `[{ id, plays }]` |
| GET | `/listeners` | anyone | listeners per song (different devices that ever played it) `[{ id, listeners }]` |
| POST | `/plays` (phone song) | anyone | `{ songKey, device }`: songKey = first 32 hex of SHA-256 of `vr1\|title\|artist` (lower-cased, trimmed, spaces collapsed), made on the phone |
| POST | `/listeners` | anyone | `{ keys: [songKey], days? }` (up to 500 keys; `days` 1–90 counts only that many recent days) → `{ keys: { [songKey]: listeners } }` |
| POST | `/requests` | anyone | ask for a song `{ device, title, artist?, note? }` (5 a day per device) |
| POST | `/jams` | anyone | start "Listen together" → `{ code, token }` |
| POST | `/jams/:code` | host | `{ token, songKey, position, playing }`: what the host plays (hashed key, never the name) |
| GET | `/jams/:code` | anyone | `{ songKey, position, playing }`, position moved on to now; 404 when ended or 6 h quiet |
| DELETE | `/jams/:code?token=` | host | end the session |
| POST | `/crashes` | anyone | the app reports an error `{ device, message, stack?, version?, platform?, os?, model?, fatal? }` (no names, accounts or songs; 30 a day per device; kept 60 days) |
| GET | `/drive/folder?id=&rk=` | anyone | list a Google Drive folder shared as "Anyone with the link" (subfolders + audio files) |
| POST | `/me/backup` | signed in | save the app's backup (`{ kind: 'viberoom-backup', storage, theme, device, deviceLabel }`, up to 5 MB); the one before is kept when another device or a later day replaces it |
| POST | `/me/backup/info` | signed in | `{ backup: { at, size, device, label } \| null, previous: { at, size, label } \| null }` |
| POST | `/me/backup/get` | signed in | `{ which?: 'previous' }` → `{ at, backup }` |
| POST | `/admin/verify` | admin | check the password |
| POST | `/admin/prepare` | admin | duplicate check, returns 15-minute upload URLs |
| POST | `/admin/songs` | admin | save the song once the file is uploaded |
| PATCH | `/admin/songs/:id` | admin | edit title, artist, album, genre, language, mood |
| DELETE | `/admin/songs/:id` | admin | remove a song and its files |
| GET | `/admin/storage` | admin | how full object storage is (uploads stop at 90%) |
| GET | `/admin/crashes?hours=24` | admin | errors of the last hours, grouped by kind (used by `.github/workflows/crash-alert.yml`) |
| GET | `/admin/requests` | admin | song requests, open ones first |
| PATCH | `/admin/requests/:id` | admin | `{ done: true/false }` |
| DELETE | `/admin/requests/:id` | admin | remove a request |
| GET | `/admin/optimize/pending` | admin | songs not yet compressed |
| POST | `/admin/optimize/:id/prepare` | admin | upload URLs for the compressed file and embedded cover |
| POST | `/admin/optimize/:id/done` | admin | switch to the compressed file, delete the original |

Admin calls send the password in the `x-admin-key` header. It is stored only as the function's
`ADMIN_KEY` environment variable, never in the app.

## Duplicates

A song is rejected if the **same audio file** (SHA-256) or the **same title + artist**
(ignoring case and extra spaces) already exists. The app checks first, and the database enforces both
with unique constraints, so two uploads at the same moment can't both get in.

## Deploy a change

The function has no dependencies, so the zip only needs `index.mjs`:

```bash
zip -j function.zip backend/index.mjs
neon functions deploy api --src backend/index.mjs --project-id round-pond-23269926
```

## Google Drive folders

Library → Google Drive streams songs from Drive folders shared as "Anyone with the link".
The function lists the folder with the Drive API; the app then plays each file straight from
`drive.usercontent.google.com`, which needs no key for public files.

It needs a Google API key, kept only as the function's `GOOGLE_API_KEY` environment variable:

1. In Google Cloud Console, create a project (free), open **APIs & Services → Library** and enable the **Google Drive API**.
2. **APIs & Services → Credentials → Create credentials → API key.** Restrict it to the Google Drive API.
3. Deploy with the key:

```bash
neon functions deploy api --src backend/index.mjs --project-id round-pond-23269926 --env GOOGLE_API_KEY=<key>
```

Without the key, `/drive/folder` answers 503 and the app says Drive folders aren't set up yet.

## Change the admin password

```bash
neon functions deploy api --src backend/index.mjs --project-id round-pond-23269926 --env ADMIN_KEY=<new password>
```

Then tap **Lock** in the app's Manage songs screen and unlock with the new password.

## Table

```sql
CREATE TABLE songs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL, artist text NOT NULL DEFAULT 'Unknown artist',
  album text, genre text, language text, mood text, duration integer,
  optimized boolean NOT NULL DEFAULT false, original_size bigint,
  audio_key text NOT NULL, artwork_key text,
  content_hash text NOT NULL, size_bytes bigint,
  title_key text GENERATED ALWAYS AS (lower(regexp_replace(trim(title), '\s+', ' ', 'g'))) STORED,
  artist_key text GENERATED ALWAYS AS (lower(regexp_replace(trim(artist), '\s+', ' ', 'g'))) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT songs_same_file UNIQUE (content_hash),
  CONSTRAINT songs_same_title_artist UNIQUE (title_key, artist_key)
);
```

```sql
-- Plays (for "Popular this week") and song requests
CREATE TABLE plays (
  id bigserial PRIMARY KEY,
  song_id uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  device text NOT NULL,                       -- random install ID from the app
  played_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX plays_recent ON plays (played_at, song_id);
CREATE INDEX plays_device_song ON plays (device, song_id, played_at DESC);
CREATE INDEX plays_song_device ON plays (song_id, device);

-- Plays of songs saved on phones, by a hash of title + artist (the name never reaches the server)
CREATE TABLE key_plays (
  id bigserial PRIMARY KEY,
  song_key text NOT NULL,                     -- 32 hex characters, see POST /plays
  device text NOT NULL,
  played_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX key_plays_key_device ON key_plays (song_key, device);
CREATE INDEX key_plays_device_key ON key_plays (device, song_key, played_at DESC);

-- Listen together: what the host's phone plays (cleared after 6 hours without a report)
CREATE TABLE jams (
  code text PRIMARY KEY,                      -- 6 letters/digits friends type in
  token text NOT NULL,                        -- only the host's phone knows it
  song_key text, position real NOT NULL DEFAULT 0, playing boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE song_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL, artist text, note text,
  device text NOT NULL,
  done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX song_requests_device ON song_requests (device, created_at DESC);

-- Crash reports from the app (components/CrashReporter.js); rows older than 60 days are removed
CREATE TABLE crashes (
  id bigserial PRIMARY KEY,
  sig text NOT NULL,                          -- kind of error: hash of message + first stack line
  message text NOT NULL, stack text,
  version text, platform text, os text, model text,
  fatal boolean NOT NULL DEFAULT false,
  device text NOT NULL,                       -- random install ID from the app
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crashes_recent ON crashes (created_at, sig);
CREATE INDEX crashes_device ON crashes (device, created_at DESC);
```

## Accounts and sync

Neon Auth (Managed Better Auth) is enabled on the branch; users and sessions live in the `neon_auth` schema. Neon injects `NEON_AUTH_BASE_URL` into the function. `https://viberoom.expo.app` is a trusted domain (needed for sign-in requests and the Google return address).

The app never calls Neon Auth itself: `/auth/sign-up`, `/auth/sign-in`, `/auth/google`, `/auth/google/finish`, `/auth/session` and `/auth/sign-out` do it and return a `session` string (the value of Neon Auth's session cookie). The app keeps it in secure storage and sends it as the `x-session` header. This avoids cross-site cookies, which phones and Safari don't keep.

`POST /me/library` syncs a device's likes, playlists, recently played and stats:

```sql
CREATE TABLE user_library (
  user_id text PRIMARY KEY,          -- neon_auth.user.id
  doc jsonb NOT NULL DEFAULT '{}',   -- { liked, playlists, recent, removed, stats: { devices } }
  version integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
```

`POST /me/backup` keeps a whole-app backup per account (the app makes one a day, `src/utils/backup.js`):

```sql
CREATE TABLE user_backups (
  user_id text PRIMARY KEY,          -- neon_auth.user.id
  doc text NOT NULL,                 -- the backup JSON, as the app sent it
  size integer NOT NULL,
  device text,                       -- the app's random install id (to tell phones apart)
  label text,                        -- e.g. "Android phone"
  updated_at timestamptz NOT NULL DEFAULT now(),
  prev_doc text, prev_size integer, prev_label text, prev_at timestamptz  -- the one before
);
```

Google sign-in on the phone uses a hand-off, because Android doesn't reliably pass the return link to the app (Chrome blocks a page from opening an app without a tap, and the app may be restarted meanwhile). `/auth/google` with a return address containing `app=1` adds a one-time id `h` to it and keeps Google's challenge under that id. The website's return page sends the code there (`/auth/google/handoff`), and the app collects the session (`/auth/google/claim`) while it waits, when it comes back to the front, and when it starts. Rows are deleted after 15 minutes.

```sql
CREATE TABLE google_handoff (
  id text PRIMARY KEY,                -- the one-time id (32 hex)
  challenge text,                     -- Neon Auth's challenge cookie from the start
  verifier text,                      -- Google's one-time code, left by the return page
  session text,                       -- set once claimed (asking again within 15 min gives it again)
  created_at timestamptz NOT NULL DEFAULT now()
);
```

Profiles, like Netflix: an account has up to 6 (`/me/profiles`, `/me/profiles/save`, `/me/profiles/delete`), each with a name, a picture (an id from the app's `src/utils/avatars.js`, or `google` for the Google photo) and its own library: `user_library` rows are per `(user_id, profile_id)`. The first profile, `main`, holds the library from before profiles; it's created on first use (named after the nickname, else the first name) and can't be deleted. Apps that don't send `profileId` sync `main`.

```sql
CREATE TABLE account_profiles (
  user_id text NOT NULL,
  id text NOT NULL,                   -- 'main' or 'p-<random>'
  name text NOT NULL,                 -- up to 20 characters; Home greets with it
  avatar text NOT NULL DEFAULT 'headphones',
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);
ALTER TABLE user_library ADD COLUMN profile_id text NOT NULL DEFAULT 'main';  -- primary key (user_id, profile_id)
```

`POST /me/profile` (the nickname, before profiles) is kept for older app versions. Sign-in and session replies include it as `user.nickname`.

```sql
CREATE TABLE user_profile (
  user_id text PRIMARY KEY,           -- neon_auth.user.id
  nickname text NOT NULL DEFAULT '',  -- up to 30 characters; '' = use the first name
  updated_at timestamptz NOT NULL DEFAULT now()
);
```

The device sends its whole state; `mergeLibrary` merges it with the stored one (the newest change wins; deletions are kept for 180 days so an older copy can't bring something back; each device's stats are stored separately and added up), saves it with a version check (two devices syncing at once retry), and returns the result plus the other devices' stats.
