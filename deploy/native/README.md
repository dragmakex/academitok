# Native deployment on this host

This host already runs nginx on 80/443, so use the existing nginx and systemd
instead of the repository's Docker/Caddy deployment. AcademiTok listens on
`127.0.0.1:3002`, and the installed PostgreSQL 17 cluster provides its database.

The only required user value is a contact email for `OPENALEX_MAILTO`. Database
credentials are generated on the host. Optional observability variables can be
added to the mode-0600 environment file later.

The service and nginx templates in this directory are ready for installation.
Build with `bun install --frozen-lockfile --backend copyfile`, make the local
`node_modules` files writable, run `bun run prepare`, then `bun run build`.
This is necessary because the repository's TypeScript prepare hook and Nitro's
dependency tracer write to package files that Bun otherwise installs read-only.

Use a versioned snapshot of `.output` under
`/home/sticky/releases/academitok/<timestamp>/.output` and point `current` to it.
Keep the secret environment file at `/home/sticky/var/academitok/academitok.env`.

After the domain's DNS records point here, install `academitok.http.conf`,
issue a Let's Encrypt certificate with `certbot certonly --nginx -d
academitok.com -d www.academitok.com`, and install
`academitok.https.conf`. Run `nginx -t` before each reload. The certificate
must exist before the HTTPS configuration is enabled.

Check `http://127.0.0.1:3002/api/health` and `/api/ready` locally, then
`https://academitok.com/api/health` publicly. Certbot's existing renewal timer
handles renewal once the certificate is installed.

On this VPS, the built release is already staged. Once the DNS records and
contact email are ready, run from the repository root in an interactive SSH
session:

```sh
sudo bash deploy/native/install-host.sh your-contact@example.com
```

The installer creates a dedicated PostgreSQL role and database, stores the
generated password and application variables outside the repository, starts
the app, obtains the certificate, and enables daily database backups under
`/home/sticky/backups/academitok`. It leaves existing nginx sites and services
in place. A failed certificate request leaves an HTTP vhost returning 503;
rerun the installer after fixing DNS.
