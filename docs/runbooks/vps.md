# VPS runbook

## Access

SSH to the server only as `deploy`. The account is in the `sudo` group and uses a password for sudo; it is also in the `docker` group. The deploy user's `authorized_keys` contains two ed25519 keys: Devin admin and GitHub Actions. Their corresponding organization secrets are `VPS_DEPLOY_SSH_KEY` and `VPS_GHA_DEPLOY_SSH_KEY`; `VPS_HOST` identifies the server and `VPS_DEPLOY_SUDO_PASSWORD` supplies the sudo password. Root login and SSH password login are disabled.

## SSH hardening

`/etc/ssh/sshd_config.d/00-zenthor-hardening.conf` contains:

```text
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AuthenticationMethods publickey
MaxAuthTries 3
X11Forwarding no
AllowUsers deploy
```

The `00-` prefix is required: sshd uses the first matching value, while `50-cloud-init.conf` enables passwords.

## Firewall and updates

UFW defaults to denying incoming traffic and allows only `22/tcp`, `80/tcp`, and `443/tcp`.

Unattended upgrades are enabled through `/etc/apt/apt.conf.d/20auto-upgrades`. A fail2ban `sshd` jail bans an address for one hour after five retries.

## Docker and application ports

Docker CE 29 and the Compose v5 plugin are installed from the official Docker apt repository. `/etc/docker/daemon.json` configures the `json-file` log driver with a 10 MB maximum per file and five files, and enables `live-restore`. The application directory is `/opt/zenthor`, owned by `deploy`.

Docker-published ports bypass UFW. Only Caddy publishes ports `80` and `443`; every other service uses an internal network or binds to `127.0.0.1`.

## Lockout recovery

If SSH access is unavailable, use the Hostinger hPanel browser terminal to recover the server.
