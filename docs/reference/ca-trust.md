# Custom Certificate Authority

A host group can make its VMs trust extra certificate authorities, for internal services or for an intercepting proxy such as the [egress proxy](/docs/proxy/overview) or [Squid](/docs/tasks/intercept-egress).

## Config

```yaml
config:
  host_groups:
  - name: agents
    ca:
      generate: true
      files:
      - ./my-ca.pem
      - /etc/squid/ssl_cert/squid-ca.pem
```

| Field | Meaning |
|-------|---------|
| `generate` | `true`: the daemon loads or creates the group's own CA in `/var/lib/dicer/ca/GROUP/ca.crt` and `ca.key` (under `--state-dir`; the directory is 0700 root). A generated CA is valid for three years and is replaced at start-up when it expires within seven days. |
| `files` | PEM files, absolute or relative to the directory `dicer up` runs in. Every `CERTIFICATE` block in them is trusted. |

Both may be set; the VMs then trust all of them. The files are read when the daemon starts, and a missing or empty file stops it. A `proxy` block on the group turns on `generate`.

## The group's own CA

Create it ahead of time, or replace it, without starting the daemon:

```sh
sudo dicer ca init --hostgroup agents
sudo dicer ca init --hostgroup agents --force    # replace
```

Issue a server certificate for a name or address, for a service the VMs connect to:

```sh
sudo dicer ca issue --hostgroup agents --host 192.168.137.1 --out server
sudo chown "$USER:" server.crt server.key
```

This writes `server.crt` and `server.key`. `--days` sets the validity (default 365). Both commands work on the daemon's state directory and take `--state-dir` when the daemon uses another one.

## An existing CA

List its certificate in `files`. Certificates for services are then issued by whatever tool owns that CA; DicerVM only distributes the CA certificate.

## In the VM

The certificates reach each VM with its boot configuration. At every boot the guest agent:

1. writes each certificate to `/usr/local/share/ca-certificates/dicer-SHORT.crt`, where `SHORT` is the first 12 hex digits of the certificate's SHA-256,
2. runs `update-ca-certificates`,
3. writes all of them to `/runner/ca.crt` for programs that ignore the system store.

Installing only adds: a CA removed from the config stays trusted in VMs that already have it, until it is removed there.

| Runtime | How it picks up the CA |
|---------|------------------------|
| curl, Go, Python `ssl` | the system trust store |
| Node.js | `NODE_EXTRA_CA_CERTS=/runner/ca.crt` |
| Python `requests` | `REQUESTS_CA_BUNDLE=/runner/ca.crt` |
| others | often `SSL_CERT_FILE=/runner/ca.crt` |

Programs read the trust store when they start; restart long-running programs after a change.

## Managing installed CAs

`dicer-agent` in the VM manages the CAs DicerVM installed. It needs root:

```sh
dicer vm exec vm-1 --uid 0 -- dicer-agent ca list
dicer vm exec vm-1 --uid 0 -- dicer-agent ca list --json
dicer vm exec vm-1 --uid 0 -- dicer-agent ca show SHORT
dicer vm exec vm-1 --uid 0 -- dicer-agent ca remove SHORT
dicer vm exec vm-1 --uid 0 -- dicer-agent ca wipe
dicer vm exec vm-1 --uid 0 -- dicer-agent ca install [FILE...]
```

- `list` shows each CA's short ID, subject and expiry.
- `remove` and `wipe` remove one or all CAs DicerVM installed. The distribution's own CA bundle is not touched.
- `install` without files fetches the group's CAs from the host again.

## Revoking a CA

1. Remove it from the config (`files`), or replace the generated CA with `dicer ca init --force`, and restart the daemon. Otherwise it is installed again at the next boot.
2. Remove it from each running VM with `dicer-agent ca remove SHORT`.
3. Restart programs in the VMs that hold TLS connections or have read the trust store.

Certificates issued from the revoked CA stop validating; issue replacements from the new one.
