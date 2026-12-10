# Setup

The proxy runs inside the DicerVM daemon. Add a `proxy:` block to a host group in `dicer.yaml` and start the daemon with `dicer up`; there is no separate proxy process.

The proxy is meant for host groups in isolated network mode, where a `drop` rule leaves the proxy as the only address VMs can reach. In bridge mode VMs have NAT to the internet and can go around the proxy.

## Config

This guide uses one host group named `sbox`:

```yaml
config:
  host_groups:
    - name: sbox
      count: 0
      network:
        mode: isolated
        drop: ["0.0.0.0/0"]
      proxy:
        bind: 192.168.222.1
        deny_cidrs: ["192.168.1.0/24"]
  image: ghcr.io/dicervm/dicer-systemd:6.1-x86_64-latest
  hypervisor: firecracker
  api:
    port: 8080
    bind_address: 127.0.0.1
    auth:
      enabled: true
```

In isolated mode each VM has its own network namespace and VMs cannot reach each other. `drop: ["0.0.0.0/0"]` blocks all outgoing traffic. Because the lists restrict traffic, the daemon adds `192.168.222.1:3128` and `192.168.222.1:3129` to `allow`, so they need not be listed.

`dicer new` writes a config like this one:

```bash
dicer new sbox --count 0 \
  --net isolated \
  --drop 0.0.0.0/0 \
  --proxy \
  --proxy-deny-cidr 192.168.1.0/24 \
  > dicer.yaml
```

`--proxy-bind` and `--proxy-mode strict|audit` set the other fields. `proxy: {}` takes every default.

## Start the daemon

```bash
sudo dicer up dicer.yaml
```

The daemon starts the proxies before it boots any VM and stops them when it exits. It fails to start when a proxy cannot bind its address or ports.

A group with `proxy:` always gets `ca: {generate: true}`. The daemon loads or creates the group's CA in `/var/lib/dicer/ca/sbox`, issues the proxy's own certificate and the certificates it presents when it intercepts HTTPS, and installs the CA in each VM at boot. Inside the VM it is in the system trust store and in `/runner/ca.crt`; see [Custom Certificate Authority](/docs/reference/ca-trust).

## Fields of `proxy:`

* `bind`: an address, or ADDRESS/PREFIX. Default `192.168.222.1`. Each group needs its own. When no interface has the address, the daemon adds it to a dummy interface named `dpx` plus the address in hex (`dpxc0a8de01` for 192.168.222.1), as a /32 or with the given prefix, and deletes that interface when it stops. An address another interface already has, or a loopback address, is left alone.
* `http_port` (default 3128) and `https_port` (default 3129). Both speak the HTTP proxy protocol. On the second the client first makes a TLS connection to the proxy, whose certificate is issued by the group CA for the bind address and every `sans` entry. `0` picks a free port.
* `deny_cidrs`: addresses the proxy never connects to, whatever the rules say. The host name is resolved once and the proxy connects only to the addresses it checked. When unset, the list is 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/4, ::/128, ::1/128, fc00::/7, fe80::/10, ff00::/8 and the subnets of the host's own addresses at startup. An explicit list replaces the default; `[]` denies nothing.
* `mode`: `strict` (default) or `audit`. See [strict and audit modes](/docs/proxy/overview#strict-and-audit-modes).
* `trace`: log every stage of each connection at info level.
* `sans`: extra names or addresses for the listener certificate.

## Try it

The client commands need the API token, which only root can read by default:

```bash
export DICER_TOKEN=$(sudo cat /var/lib/dicer/auth/token)
```

Create a client and allow it to reach one host:

```bash
PROXY_TOKEN=$(dicer proxy client create test-1)
dicer proxy allow test-1 --host www.wikipedia.org
```

Launch a VM. It is named `sbox-1` when it is the group's first:

```bash
dicer vm add sbox --wait
```

Without the proxy, the request fails:

```bash
dicer vm exec sbox-1 -- curl -sS --max-time 3 https://www.wikipedia.org
```

Through the proxy, it succeeds:

```bash
dicer vm exec \
  --env HTTPS_PROXY="https://proxy:$PROXY_TOKEN@192.168.222.1:3129" \
  sbox-1 -- curl -sSI https://www.wikipedia.org
```

A host without a rule gets `403`, and the daemon logs the decision:

```bash
dicer vm exec \
  --env HTTPS_PROXY="https://proxy:$PROXY_TOKEN@192.168.222.1:3129" \
  sbox-1 -- curl -sSI https://example.com
```

```text
deny client=test-1 method=CONNECT scheme=https host=example.com port=443 mode=strict reason=no-rule
```

`HTTP_PROXY=http://proxy:TOKEN@192.168.222.1:3128` works for plain `http://` URLs. Programs that do not use the system trust store need the CA file, for example `NODE_EXTRA_CA_CERTS=/runner/ca.crt` for Node.js.

To route all of a VM's traffic through the proxy without setting variables, install the [guest helper](/docs/proxy/transparent).

## Files

The proxy keeps its state in `/var/lib/dicer/proxy` (mode 0700), or `<state-dir>/proxy` with `--state-dir`:

* `state.json`: clients (as SHA-256 hashes of their tokens), secrets and rules, sealed with AES-256-GCM. The data key is random and stored encrypted with the master key.
* `mk`: the master key, created on first start. If the state exists and the key is missing, the daemon refuses to start rather than create a new key.
* `proxy-G.crt` and `proxy-G.key`: host group G's listener certificate. It is reissued when the CA or the names change, or when it expires within 7 days.

To replace a group's CA, stop the daemon and run:

```bash
sudo dicer ca init --hostgroup sbox --force
```

The listener certificate is reissued at the next start. VMs that already trust the old CA keep it until it is removed there.
