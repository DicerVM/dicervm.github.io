# Guest helper

`dicer-agent proxy` is the guest side of the egress proxy. Its transparent helper sends a VM's outbound TCP and DNS through the proxy without `HTTP_PROXY` settings, for programs that ignore them. It also provides tunnels to fixed destinations and a `connect` command for SSH.

## Requirements

* A host group in isolated mode whose rules leave only the proxy reachable, as in [Setup](/docs/proxy/linux).
* The `iptables` package in the guest. The `dicer-systemd` image includes it.
* For the DNS stub, `dns_servers: ["127.0.0.1"]` on the host group (`dicer new --dns 127.0.0.1`).

```yaml
config:
  host_groups:
    - name: sbox
      count: 0
      dns_servers: ["127.0.0.1"]
      network:
        mode: isolated
        drop: ["0.0.0.0/0"]
      proxy: {}
```

The helper verifies the proxy's TLS port against the guest trust store, which holds the group's CA after boot, plus `/runner/ca.crt`.

## Install

As root in the VM, for example from userdata:

```bash
dicer-agent proxy install 192.168.222.1 --token "$PROXY_TOKEN"
```

Options:

* `--https-port` (default 3129) and `--http-port` (default 3128)
* `--dns=false` leaves DNS alone

Without an address or `--token`, both are taken from `HTTPS_PROXY` or `HTTP_PROXY` in the environment. Running `install` again updates the settings and keeps the tunnels.

`install` stores its settings in `/etc/dicer-agent/proxy.json` (mode 0600) and starts `dicer-proxy-helper.service`, which is enabled for later boots. The helper:

* adds a `DICER-PROXY` chain to the nat table's `OUTPUT` chain that redirects all outbound IPv4 TCP to itself, except traffic to loopback, to the proxy, to the guest's own addresses and to the subnets of its interfaces
* for each redirected connection reads the original destination and takes the host name from the TLS SNI or the HTTP `Host` header, falling back to the destination IP when the client sends neither within 0.5 seconds. It then sends `CONNECT host:port` to the proxy's TLS port with the token and copies data both ways.
* answers DNS on `127.0.0.1:53` by sending each query to `https://cloudflare-dns.com/dns-query` (DNS over HTTPS) through the proxy. DNS sent elsewhere on port 53 is redirected to it too. `/etc/resolv.conf` is set to `nameserver 127.0.0.1`, or a systemd-resolved drop-in is used when resolved manages it.

`install` also writes the proxy, as `http://proxy:TOKEN@IP:3128`, to `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY` in `/etc/environment`, to `/etc/apt/apt.conf.d/90dicer-proxy`, and, when Docker is installed, to the `proxies` key of `/etc/docker/daemon.json`. Restart Docker to apply it. These files are readable by every user in the VM, so any user can see the token.

Other commands:

* `dicer-agent proxy status [--json]`: the settings and whether the helper runs.
* `dicer-agent proxy uninstall`: stops and removes the service and firewall rules, and restores `/etc/environment`, the apt and Docker settings and `/etc/resolv.conf`.

## Example: install nginx through the proxy

With the config above and the daemon running, create a client that can only use the DNS endpoint and the Ubuntu archive:

```bash
PROXY_TOKEN=$(dicer proxy client create web-1)

dicer proxy allow web-1 --host cloudflare-dns.com \
  --method POST --path /dns-query
dicer proxy allow web-1 --host archive.ubuntu.com \
  --method GET --path '/ubuntu/*'
dicer proxy allow web-1 --host security.ubuntu.com \
  --method GET --path '/ubuntu/*'
```

Write userdata that installs the helper, then nginx:

```bash
cat > userdata.sh <<EOF
#!/bin/bash
set -eux

dicer-agent proxy install 192.168.222.1 --token ${PROXY_TOKEN}

export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y nginx
EOF
```

Launch a VM and wait for the userdata to finish:

```bash
VM=$(dicer vm add sbox --userdata-file userdata.sh --wait-userdata --quiet)

dicer vm exec "$VM" -- systemctl is-active nginx
dicer vm exec "$VM" -- curl -sS http://localhost
```

The ubuntu archive mirrors are reached over plain HTTP, which the proxy checks like HTTPS requests.

## Tunnels

A tunnel listens on a local address in the VM and carries each connection through the proxy to a fixed destination. For anything that is not HTTP or TLS, the proxy needs a passthrough rule:

```bash
dicer proxy allow build-1 \
  --host db.internal.example.com \
  --port 5432 \
  --passthrough
```

In the VM:

```bash
sudo dicer-agent proxy tunnel add pg \
  --listen 127.0.0.1:5432 \
  db.internal.example.com:5432
psql -h 127.0.0.1 -p 5432
```

`sudo dicer-agent proxy tunnel list` and `sudo dicer-agent proxy tunnel remove NAME` manage tunnels. They are saved in the helper's settings and served by the running helper.

## SSH

`dicer-agent proxy connect HOST:PORT` connects its standard input and output to HOST:PORT through the proxy, for use as an ssh `ProxyCommand`. Allow port 22 as passthrough:

```bash
dicer proxy allow build-1 \
  --host bastion.internal.example.com \
  --port 22 \
  --passthrough
```

In the VM:

```bash
ssh -o ProxyCommand='dicer-agent proxy connect %h:%p' \
  user@bastion.internal.example.com
```

Or in `~/.ssh/config`:

```
Host bastion
    HostName bastion.internal.example.com
    User user
    ProxyCommand dicer-agent proxy connect %h:%p
```

Root reads the helper's settings file directly. Other users go through the helper's socket, `/run/dicer-proxy-helper.sock`, so the helper must be running.

## Docker

Image pulls go through the proxy once Docker has been restarted after `install`. Containers do not see the guest's trust store, so builds that connect through the proxy need the CA in the image:

```Dockerfile
FROM ubuntu:24.04

COPY ca.crt /usr/local/share/ca-certificates/dicer-ca.crt
RUN apt-get update -y && apt-get install -y ca-certificates && update-ca-certificates
RUN apt-get install -y nginx

CMD ["nginx", "-g", "daemon off;"]
```

Copy `/runner/ca.crt` into the build context as `ca.crt` first.

## Differences from SlicerVM's helper

* All outbound TCP is redirected, not only ports 80 and 443.
* Only IPv4 is redirected; DicerVM guests have no IPv6 route.
* The DNS stub is on by default.
* `HTTP(S)_PROXY`, apt and Docker get the plain HTTP port with the token, not the TLS port, as some clients do not support HTTPS proxies.
* The helper is also reachable as `slicer-agent proxy`.
