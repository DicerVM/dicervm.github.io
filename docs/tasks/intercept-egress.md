# Intercept VM egress with Squid

DicerVM has its own egress proxy, run by the daemon, that filters VM traffic by host and injects credentials. See [Proxy](/docs/proxy/overview); it is the simpler option.

This page shows the alternative: an external Squid on the host with SSL-bump, using the host group's CA. Squid terminates TLS with certificates signed by that CA, sees the full URL of each HTTPS request and applies its ACLs. The VMs trust the certificates because the daemon installs the group's CA into each VM at boot.

## Prerequisites

- Squid built with TLS support. On Debian and Ubuntu: `sudo apt install squid-openssl`. On Fedora and RHEL: `sudo dnf install squid`.
- A DicerVM host group as below.

## DicerVM config

Generate a host group, then add a CA and restrict egress so that only Squid's port on the bridge gateway is reachable:

```sh
dicer new agents --count 0 --cidr 192.168.137.0/24 \
  --drop 0.0.0.0/0 --allow 192.168.137.1:3129 > agents.yaml
```

Add `ca` to the host group:

```yaml
config:
  host_groups:
  - name: agents
    ca:
      generate: true
    network:
      bridge: bragents0
      tap_prefix: agents
      gateway: 192.168.137.1/24
      drop:
      - 0.0.0.0/0
      allow:
      - 192.168.137.1:3129
```

Start the daemon:

```sh
sudo dicer up ./agents.yaml
```

With `ca.generate: true` the daemon creates the group's CA in `/var/lib/dicer/ca/agents/ca.crt` and `ca.key`, and every VM in the group trusts it. `sudo dicer ca init --hostgroup agents` creates it ahead of time without starting the daemon. See [Custom Certificate Authority](/docs/reference/ca-trust).

## Give Squid the CA

Copy the certificate and key where Squid's service user can read them:

```sh
sudo install -m 0644 /var/lib/dicer/ca/agents/ca.crt /etc/squid/dicer-ca.crt
sudo install -m 0600 /var/lib/dicer/ca/agents/ca.key /etc/squid/dicer-ca.key
sudo chown proxy:proxy /etc/squid/dicer-ca.*
```

`proxy:proxy` is Squid's service account on Debian and Ubuntu; on Fedora and RHEL it is `squid:squid`.

Create Squid's certificate database once:

```sh
sudo rm -rf /var/spool/squid/ssl_db
sudo /usr/lib/squid/security_file_certgen -c -s /var/spool/squid/ssl_db -M 4MB
sudo chown -R proxy:proxy /var/spool/squid/ssl_db
```

## Squid config

`/etc/squid/squid.conf`:

```
http_port 192.168.137.1:3129 \
    ssl-bump \
    cert=/etc/squid/dicer-ca.crt \
    key=/etc/squid/dicer-ca.key \
    generate-host-certificates=on \
    dynamic_cert_mem_cache_size=4MB

sslcrtd_program /usr/lib/squid/security_file_certgen -s /var/spool/squid/ssl_db -M 4MB
sslcrtd_children 5

acl step1 at_step SslBump1
ssl_bump peek step1
ssl_bump bump all

acl banned dstdomain .wikipedia.org
http_access deny banned
http_access allow all

access_log /var/log/squid/access.log squid
```

The bridge `bragents0` and its address exist only while the daemon runs, so start Squid after the daemon:

```sh
sudo systemctl restart squid
sudo ss -tln | grep 3129
```

## Test from a VM

```sh
dicer vm add agents --wait
dicer shell agents-1
```

Inside the VM:

```sh
export HTTPS_PROXY=http://192.168.137.1:3129

# Allowed: 200
curl -sS -o /dev/null -w '%{http_code}\n' https://example.com/

# Banned: 403 from Squid
curl -sS -o /dev/null -w '%{http_code}\n' https://en.wikipedia.org/
```

The certificate Squid presents for each site is signed by the group's CA, which the guest agent installed into the system trust store at boot, so `curl` accepts it. Node.js ignores the system store; set `NODE_EXTRA_CA_CERTS=/runner/ca.crt` for it.

`/var/log/squid/access.log` records each request with its full URL.

## Extending

- `url_regex` ACLs match URL paths within an allowed domain.
- For an allow list, define `dstdomain` ACLs, then `http_access allow <acl>` followed by `http_access deny all`.
