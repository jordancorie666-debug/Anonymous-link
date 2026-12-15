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
| `SITE_NAME` | Name shown on the page, e.g. "Amina". |
| `DATA_DIR` | Folder where `messages.json` is saved. Point this at a persistent disk. |
| `SESSION_SECRET` | Optional extra secret for login cookies. |

## Deploy so anyone can open your link
Any host that runs Node works (Render, Railway, Fly.io, a VPS). General steps:
1. Put this folder in a GitHub repo.
2. Create a new "Web Service" from the repo. Build command: none (or `npm install`). Start command: `npm start`.
3. Add the environment variables above (at least `ADMIN_PASSWORD`).
4. The host gives you a public https URL. Send that URL to people.

### Important: keep your messages
Messages are saved in a file. Many free hosting tiers wipe local files when the app restarts or redeploys, which would erase your inbox. Either attach a persistent disk/volume and set `DATA_DIR` to its mount path, or switch storage to a free hosted database. Check your host's current free-tier terms.

## Notes
- Limits: 1,000 characters per message, 5 sends per 10 minutes per visitor, 10 login tries per 15 minutes.
- Visitors' tracking is limited, but anonymity also depends on your host's own logs, which can record IPs.
