# Local Supabase (RC2 group testing)

An isolated Supabase stack on this machine (database, auth, PostgREST, Realtime). The
schema is built from `schema/00_base.sql` plus the repo's migrations; production is never
contacted. Every SQL command runs inside the local container (`lib.sh`). Six synthetic accounts.

## One-time machine setup (needs an administrator — UAC prompts + one reboot)

Checked 25 Dec 2026: Windows 10 Pro 22H2 (build 19045, WSL2-capable), virtualization
enabled in firmware with SLAT, 7.9 GB RAM, 27 GB free on C:, WSL and Docker **not
installed**, this account is **not** an administrator.

1. Open **PowerShell as Administrator** and run:

       wsl --install --no-distribution

   (enables "Virtual Machine Platform" + "Windows Subsystem for Linux"). **Reboot.**
2. After the reboot, in a normal PowerShell:

       winget install -e --id Docker.DockerDesktop

   Approve the UAC prompt. Start Docker Desktop once and accept its terms yourself.
   Docker Desktop is free for personal use and small businesses (under 250 staff and
   under US$10M revenue); no purchase, no account needed for this.
3. Docker Desktop → Settings → Resources (WSL): nothing to change; with 8 GB RAM the
   default WSL limit (about 4 GB) is enough because the setup turns off Studio, Storage,
   Analytics, Edge Runtime and Inbucket. Disk: images need about 4–5 GB.

## Run

    bash tools/local-supabase/setup.sh     # start stack, schema, group migration, seed
    bash tools/local-supabase/app.sh build # app built for the local API (refuses hosted URLs)
    bash tools/local-supabase/app.sh serve # http://localhost:8081 and :8082
    bash tools/local-supabase/apply-later.sh # migrations newer than groups (events, voice, calls)

Suites are in `e2e/`; set `PW_DIR` to a folder whose node_modules has playwright-core.

Accounts: ava, ben, cleo, dan, eve, fay `@purday.test`; passwords in `.accounts.json`
(generated, git-ignored, local only). Relationships: ava→ben follow, cleo→ava follow,
ava↔dan 1:1 thread, eve knows nobody, fay follows ava and blocks her.

The app only offers Google sign-in, which a local stack can't do. Tests sign in by
asking the local auth server for a session with a synthetic account's password and
storing it the way supabase-js does (`sb-127-auth-token`). Use different origins
(localhost:8081, 127.0.0.1:8081, localhost:8082) for different people at once.

Tear down: `npx supabase stop --no-backup` (from this folder).

## End-to-end matrix (results go in docs/rc2-migration-review.md)

| # | Flow | Expect |
|---|---|---|
| 1 | ava creates "Saturday" with ben (follow), cleo (followed-by), dan (1:1) | group in all four inboxes; ben/cleo/dan get "added you" |
| 2 | New-group sheet offers eve? fay? | neither (not known / blocked) |
| 3 | ava sends; ben has the thread open on another origin | message appears live (Realtime), no refresh |
| 4 | ben's notifications | one row per group, refreshed not stacked; opens the thread |
| 5 | ben mutes; ava sends | no notification for ben; message still arrives |
| 6 | ava makes ben admin; ben adds someone ben knows; ben tries to remove ava | add works; remove ava not offered / refused |
| 7 | ava hands ownership to cleo ("Make owner") | cleo owner, ava admin |
| 8 | cleo deletes her account (delete_my_account) | group survives; ava (longest admin) becomes owner |
| 9 | ava removes dan | dan loses the thread and its notifications immediately |
| 10 | eve opens /groups/<id> directly; eve calls RPCs from the console | nothing readable; every RPC refused (42501) |
| 11 | ava sends 31 messages in a minute | 31st shows the rate-limit message |
| 12 | sender unsends | message gone for everyone, notification preview gone |
| 13 | 1:1 messages and outing chat between ava and ben | unchanged |
| 14 | rollback script on the populated database | succeeds; DMs, outings, notifications intact; app hides groups again |

## Rehearsing a release and its undo

On a throwaway copy of production (its structure and rows from a backup folder outside the repository, no network):

    python tools/local-supabase/rehearse-release.py <backup folder>      # forward, checks, all the way back, forward again
    python tools/local-supabase/rehearse-older-undo.py <backup folder>   # the steps released since 25 December (replaces row 14 above)
    node tools/local-supabase/check-planner.mjs <backup folder>/after-release-venues.json

The backup folder holds `public-data.json` (from `snapshot.sql`) and `structure.json` (from `structure.sql`; both queries are in `schema/backup/`).
