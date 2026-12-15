# Anonymous Inbox

A public page where anyone can send you an anonymous message (no sign-in), plus a password-protected inbox for you.

- `/`       the page you share with people
- `/inbox`  your private inbox (password login) — don't share this one

No IP addresses or device info are ever saved with messages.

## Run it on your computer
Needs Node 18+.

    ADMIN_PASSWORD="pick-a-long-password" SITE_NAME="Your Name" node server.js

Open http://localhost:3000

## Settings (environment variables)
| Name | What it does |
|---|---|
| `ADMIN_PASSWORD` | **Required.** Your inbox password (8+ characters). |
| `DATABASE_URL` | Postgres connection string. If set, messages are stored in the database (use this when hosting). If not set, messages go in a local file. |
| `SITE_NAME` | Name shown on the page, e.g. "Amina". |
| `DATA_DIR` | File mode only: folder for `messages.json`. |
| `SESSION_SECRET` | Optional extra secret for login cookies. |

## Deploy on Render + Neon (free, no credit card)
1. **Database:** sign up at neon.com, create a project, and copy its connection string (starts with `postgresql://`).
2. **App:** put this folder in a GitHub repo. On render.com choose New > Web Service, pick the repo.
   - Build command: `npm install`  Start command: `npm start`  Instance type: Free
   - Environment variables: `ADMIN_PASSWORD`, `DATABASE_URL` (the Neon string), `SITE_NAME`
3. Render gives you a public https URL. Share that; keep `/inbox` private.

The app creates its table automatically on first start.

## Notes
- Free Render services sleep after ~15 minutes idle; the first visitor after a quiet spell waits about a minute.
- Limits: 1,000 characters per message, 5 sends per 10 minutes per visitor, 10 login tries per 15 minutes.
- No IP or device info is stored with messages, but your host's own logs may record IPs.
