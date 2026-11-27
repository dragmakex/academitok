#!/usr/bin/env bash
# Run on this VPS as: sudo bash deploy/native/install-host.sh
set -euo pipefail
export PATH="/usr/sbin:/usr/bin:/bin:${PATH}"

if [[ $(id -u) -ne 0 ]]; then
  echo "Run this script with sudo from an interactive SSH session." >&2
  exit 1
fi

contact_email=${1:-}
if [[ -z $contact_email ]]; then
  read -r -p "Contact email for OpenAlex and Let's Encrypt: " contact_email
fi
if [[ ! $contact_email =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]]; then
  echo "Enter a valid contact email for OpenAlex and Let's Encrypt." >&2
  exit 1
fi

release_dir=/home/sticky/releases/academitok/current
var_dir=/home/sticky/var/academitok
env_file=$var_dir/academitok.env
password_file=$var_dir/db-password
repo_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)

if [[ ! -f $release_dir/.output/server/index.mjs ]]; then
  echo "The built release is missing: $release_dir/.output/server/index.mjs" >&2
  exit 1
fi
for name in academitok.com www.academitok.com; do
  if ! getent ahostsv4 "$name" >/dev/null; then
    echo "DNS for $name does not resolve yet. Add the domain records and retry." >&2
    exit 1
  fi
done

install -d -m 700 -o sticky -g sticky "$var_dir"
if [[ ! -f $password_file ]]; then
  openssl rand -hex 24 > "$password_file"
  chown sticky:sticky "$password_file"
  chmod 600 "$password_file"
fi
db_password=$(<"$password_file")
if [[ ! $db_password =~ ^[0-9a-f]{48}$ ]]; then
  echo "The stored database password has an unexpected format." >&2
  exit 1
fi

systemctl enable --now postgresql
pg_ctlcluster 17 main start 2>/dev/null || pg_isready -h 127.0.0.1 -p 5432 >/dev/null

if [[ $(runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='academitok'") != 1 ]]; then
  runuser -u postgres -- psql -v ON_ERROR_STOP=1 -c "CREATE ROLE academitok LOGIN PASSWORD '$db_password'" >/dev/null
else
  runuser -u postgres -- psql -v ON_ERROR_STOP=1 -c "ALTER ROLE academitok PASSWORD '$db_password'" >/dev/null
fi
if [[ $(runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname='academitok'") != 1 ]]; then
  runuser -u postgres -- createdb -O academitok academitok
fi

if [[ ! -f $env_file ]]; then
  umask 077
  printf 'DATABASE_URL=postgresql://academitok:%s@127.0.0.1:5432/academitok\nOPENALEX_MAILTO=%s\n' \
    "$db_password" "$contact_email" > "$env_file"
  chown sticky:sticky "$env_file"
  chmod 600 "$env_file"
elif ! grep -Fxq "OPENALEX_MAILTO=$contact_email" "$env_file"; then
  echo "Existing $env_file has a different contact email. Update it, then retry." >&2
  exit 1
fi

install -m 644 "$repo_dir/deploy/native/academitok-web.service" /etc/systemd/system/academitok-web.service
install -m 755 "$repo_dir/deploy/native/academitok-backup.sh" /home/sticky/bin/academitok-backup.sh
install -m 644 "$repo_dir/deploy/native/academitok-backup.service" /etc/systemd/system/academitok-backup.service
install -m 644 "$repo_dir/deploy/native/academitok-backup.timer" /etc/systemd/system/academitok-backup.timer
install -d -m 700 -o sticky -g sticky /home/sticky/backups/academitok
systemctl daemon-reload
systemctl enable academitok-web
systemctl restart academitok-web

ready=0
for _ in {1..30}; do
  if [[ $(curl -fsS http://127.0.0.1:3002/api/health 2>/dev/null || true) == OK ]] \
    && [[ $(curl -fsS http://127.0.0.1:3002/api/ready 2>/dev/null || true) == OK ]]; then
    ready=1
    break
  fi
  sleep 1
done
if [[ $ready -ne 1 ]]; then
  systemctl status academitok-web --no-pager -l >&2 || true
  echo "AcademiTok did not become ready on localhost:3002." >&2
  exit 1
fi
systemctl start academitok-backup.service
systemctl enable --now academitok-backup.timer

install -m 644 "$repo_dir/deploy/native/academitok.http.conf" /etc/nginx/sites-available/academitok
ln -sfn /etc/nginx/sites-available/academitok /etc/nginx/sites-enabled/academitok
nginx -t
systemctl reload nginx

certbot certonly --nginx --non-interactive --agree-tos \
  --email "$contact_email" -d academitok.com -d www.academitok.com

install -m 644 "$repo_dir/deploy/native/academitok.https.conf" /etc/nginx/sites-available/academitok
nginx -t
systemctl reload nginx

public_health=$(curl -fsS --max-time 15 https://academitok.com/api/health)
if [[ $public_health != OK ]]; then
  echo "Public health returned a different service: $public_health" >&2
  exit 1
fi
echo "AcademiTok is deployed at https://academitok.com"
