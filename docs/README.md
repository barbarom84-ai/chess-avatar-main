# Chess Avatar — Documentation

## Setup & infrastructure

- [SUPABASE_SETUP.md](./SUPABASE_SETUP.md) — Local Supabase CLI and migrations
- [SUPABASE_CLOUD.md](./SUPABASE_CLOUD.md) — Cloud auth and sync
- [DEPANNAGE_SUPABASE.md](./DEPANNAGE_SUPABASE.md) — Troubleshooting
- [supabase/MIGRATIONS.md](../supabase/MIGRATIONS.md) — Migration checklist (RLS + GRANTs)

## Deploy & ops

- [DEPLOIEMENT_GUIDE.md](./DEPLOIEMENT_GUIDE.md) — Vercel deployment
- [VERIFICATION_DEPLOIEMENT.md](./VERIFICATION_DEPLOIEMENT.md) — Post-deploy checks
- [MONITORING.md](./MONITORING.md) — Sentry, PostHog, analytics

## Security & engines

- [STOCKFISH_SECURITY.md](./STOCKFISH_SECURITY.md) — Worker and CSP notes

## Desktop engine pack

`public/` only holds what users download (AvatarEngine.exe, ChessAvatarSetup.exe, AvatarEngine.py and
the install `.bat` files). Build-only sources live in [`desktop/`](../desktop): the installer script
(`npm run build:setup`), the C launcher and its compile script, and a UCI smoke-test input.

## User guides (French)

Moved from `public/` for clarity; linked from the in-app guide where applicable.

- [GUIDE_FRITZ20.md](./GUIDE_FRITZ20.md)
- [GUIDE_INSTALLATION_SIMPLIFIE.md](./guides/GUIDE_INSTALLATION_SIMPLIFIE.md)
- [OPENING_REPERTOIRE_GUIDE.md](./guides/OPENING_REPERTOIRE_GUIDE.md)
- [AVATAR_ENGINE_README.md](./guides/AVATAR_ENGINE_README.md)

## Archive

- [spec.md](./spec.md) — Original MVP specification (historical)
