# Deployment & Operations Runbook (Ubuntu VPS)

This guide covers launching AcademiTok on an Ubuntu 22.04 / 24.04 VPS with Docker Compose, automatic HTTPS via Caddy, PostgreSQL 16, verified daily backups, strict startup environment validation, and end-to-end smoke testing.

## Architecture on the VPS

- **Caddy (`caddy:2-alpine`)** binds public ports `80` and `443`, provisions and renews Let's Encrypt TLS certificates automatically, sets the transport and framing headers (HSTS, `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), and proxies to `app:3000` over the private Docker bridge network. It sends no `Content-Security-Policy`; the app does (see [Content Security Policy](#content-security-policy)).
- **App (`Dockerfile`, `production` stage)** runs as the non-root `bun` user, binds only `127.0.0.1:3000` for local health checks, and validates all required production environment variables at boot before opening a listening socket.
- **PostgreSQL (`postgres:16-alpine`)** is reachable only inside the private Docker network with persistent storage in the `postgres_data` volume.
- **Backup sidecar (`postgres-backup`)** runs `scripts/db-backup.sh` daily into `/var/backups/academitok` with SHA-256 checksums and 14-day retention.

## Required Production Environment Variables

When `NODE_ENV=production`, `src/lib/server-env.ts` (invoked by Nitro's boot plugin `src/server/validate-env.ts`) aborts startup immediately if any required variable is missing or malformed:

| Variable                    | Required in prod    | Purpose                                                                   |
| --------------------------- | ------------------- | ------------------------------------------------------------------------- |
| `APP_DOMAIN`                | Yes (Compose/Caddy) | Public hostname with DNS A/AAAA pointing at the VPS                       |
| `POSTGRES_PASSWORD`         | Yes (Compose)       | Strong PostgreSQL password (`openssl rand -hex 24`)                       |
| `NODE_ENV`                  | Yes (`production`)  | Enables `Secure` cookies, strict env checks, and disables PGlite fallback |
| `DATABASE_URL`              | Yes                 | PostgreSQL URI (wired automatically by `docker-compose.yml`)              |
| `AUTH_ORIGINS`              | Yes                 | Comma-separated bare origins allowed in sign-in magic links               |
| `OPENALEX_MAILTO`           | Yes                 | Email identifying catalog requests to OpenAlex                            |
| `OPENALEX_API_KEY`          | Recommended         | Free key; gives the deployment its own daily OpenAlex budget              |
| `RESEND_API_KEY`            | Yes                 | Resend API key for sign-in email delivery                                 |
| `MAIL_FROM`                 | Yes                 | Sender identity containing a valid email address                          |
| `SENTRY_DSN`                | Optional            | Valid `http(s)://` DSN for error reporting                                |
| `SENTRY_TRACES_SAMPLE_RATE` | Optional            | Finite number in `[0, 1]`                                                 |
| `OTLP_ENDPOINT`             | Optional            | Tempo OTLP base URL                                                       |
| `LOKI_OTLP_ENDPOINT`        | Optional            | Loki OTLP base URL                                                        |

## Content Security Policy

Every document the app renders carries exactly one `Content-Security-Policy`, and the app sends it, not Caddy. The scripts TanStack Start inlines for hydration can only be named by a nonce that changes with every response, and only the renderer knows the nonce it printed: `src/router.tsx` mints one per request, the renderer prints it on each inline script, and the root route (`src/routes/__root.tsx`) sends the policy `src/content-security-policy.ts` builds around it. A policy set in `deploy/Caddyfile` as well would replace that header or be enforced on top of it, so the Caddyfile must stay without one.

With no browser analytics compiled in, the policy is:

```text
default-src 'self'; script-src 'self' 'nonce-<per response>'; style-src 'self' 'unsafe-inline';
connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'
```

- **Scripts are the strict part.** `script-src` never carries `'unsafe-inline'` or `'unsafe-eval'`: an injected `<script>`, an inline event handler and `eval` are all refused.
- **Styles allow inline declarations** because the interface animations write them.
- **Images, fonts and the manifest** are same-origin files (`/newsprint.webp`, the icons, `/fonts/chomsky.woff2`), so `default-src 'self'` covers them. A page cannot load an image, font or frame from another host.
- **Other responses carry no policy.** API answers, BibTeX downloads and static assets are not documents; `X-Frame-Options` and `nosniff` from Caddy still apply to them.
- **`vite dev` sends none.** The development server inlines its own scripts and opens its own sockets; the policy is a property of the production build.

### Browser analytics widen the policy at build time

The browser's PostHog and Sentry clients are compiled in from `VITE_*` constants, and the policy is derived from the same constants, so it names a host exactly when the bundle will call it. They are read when `bun run build` runs (the Dockerfile's `builder` stage), not at runtime: setting them on a running container changes nothing.

| Build constant                                | Adds to the policy                                                                                                                                                                                            |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_POSTHOG_KEY` (with `VITE_POSTHOG_HOST`) | PostHog Cloud: `https://<region>.i.posthog.com` and `https://<region>-assets.i.posthog.com` in `connect-src`, the assets host in `script-src`. Any other host: its origin in both. `worker-src 'self' blob:`. |
| `VITE_SENTRY_DSN`                             | The DSN's origin in `connect-src` (never its key). `worker-src 'self' blob:` for the replay worker.                                                                                                           |

That is what the two clients need to start, report and record. A feature that pulls images, fonts or frames from another host is refused until `contentSecurityPolicy` names that host (with a test in `src/content-security-policy.test.ts`). The server-side `SENTRY_DSN`, `POSTHOG_HOST` and OTLP endpoints are requests the server makes; a browser policy does not concern them.

### Check the header

```bash
curl -sI https://academitok.example.com/ | grep -i content-security-policy
```

One line must come back, with a `nonce-` that differs on every request. `bun run smoke:staging` asserts the same, then loads the deck in Chromium and fails on any `securitypolicyviolation`.

## Ubuntu VPS Launch Steps

### 1. Point DNS at the VPS

Create an `A` (and optionally `AAAA`) record for your domain (e.g. `academitok.example.com` or `staging.academitok.example.com`) pointing to the VPS IP address.

### 2. Bootstrap the Ubuntu VPS (one time)

SSH into the VPS and run the bootstrap script (installs Docker Engine + Compose plugin, configures UFW for SSH + 80/443 only, enables unattended security upgrades, and creates `/opt/academitok` and `/var/backups/academitok`):

```bash
git clone https://github.com/dragmakex/academitok.git /opt/academitok
cd /opt/academitok
sudo bash deploy/vps-bootstrap.sh
```

_(Optional) Install the systemd unit so the stack starts automatically after reboots:_

```bash
sudo cp deploy/academitok.service /etc/systemd/system/academitok.service
sudo systemctl daemon-reload
sudo systemctl enable academitok.service
```

Log out and back in after bootstrap (or run `newgrp docker`) so the deploy user's new `docker` group membership applies before running Compose.

### 3. Configure `.env.production`

```bash
cd /opt/academitok
cp deploy/.env.production.example .env.production
chmod 600 .env.production
# Generate a strong DB password:
openssl rand -hex 24
# Edit .env.production with real values:
nano .env.production
```

### 4. Deploy & Verify

```bash
cd /opt/academitok
bash deploy/vps-deploy.sh
```

For subsequent updates (takes a pre-deploy PostgreSQL snapshot automatically):

```bash
cd /opt/academitok
bash deploy/vps-deploy.sh --pull
```

### 5. Run the End-to-End Smoke Test Against the VPS

From your laptop (or any machine with Playwright installed):

```bash
BASE_URL="https://academitok.example.com" bun run smoke:staging
```

The run checks the health endpoints and the document's `Content-Security-Policy` (exactly one, scripts named by a per-response nonce, `connect-src` naming hosts only), then drives Chromium through onboarding, the account gate on a like, sharing a clipping, paging the deck, `/saved`, a permalink and both BibTeX exports. It fails on any uncaught page error or policy violation.

## Health Endpoints

- `GET /api/health` — process liveness (`200 OK`)
- `GET /api/ready` — database readiness (`SELECT 1`, `200 OK`)

## Backups & Restore Drills

Automated daily compressed dumps (`.dump` + `.sha256`) land in `/var/backups/academitok` (configurable via `HOST_BACKUP_DIR`). Sync `/var/backups/academitok` off-host (e.g. `rclone` to S3/Backblaze B2 or `rsync` to another machine) so backups survive VPS loss.

```bash
# Trigger an on-demand backup on the VPS
docker compose --env-file .env.production exec -T postgres-backup sh /usr/local/bin/db-backup.sh

# Restore a backup into PostgreSQL
docker compose --env-file .env.production exec -T postgres-backup \
  sh -c 'DATABASE_URL="$DATABASE_URL" sh /usr/local/bin/db-restore.sh --yes /backups/academitok-<timestamp>.dump'
```

_(For local / direct PostgreSQL restore outside Docker, use `DATABASE_URL="postgresql://..." bun run db:restore -- --yes ./backups/academitok-<timestamp>.dump`.)_
