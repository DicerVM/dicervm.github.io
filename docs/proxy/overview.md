# Egress proxy

The DicerVM daemon can run an HTTP(S) proxy for each host group that has a `proxy:` block in `dicer.yaml`. VMs in the group reach the internet only through it, and only where an allow rule lets them. The proxy can also add credentials to requests, so the VM never holds them.

It can:

* log each allowed and denied request
* allow hosts, paths, methods and ports per client, and deny everything else
* expire rules after a TTL
* inject credentials: bearer tokens, basic auth, and adopted OAuth logins for Claude Code, Codex (ChatGPT), GitHub Copilot, xAI, OAuth client credentials, GitHub App user tokens and GitHub App installation tokens
* pass TCP through without inspection, for SSH, databases and clients that pin certificates
* run in audit mode, to find out which HTTPS paths a workload requests
* redirect a VM's traffic through the proxy with a guest helper, for programs that ignore `HTTP_PROXY`

Clients, secrets and rules are managed with `dicer proxy`, the `/proxy/v1` REST API, or the Go and TypeScript SDKs.

See [Setup](/docs/proxy/linux) to turn it on.

## Concepts

```
┌─ client ──────────┐         ┌─ secret ─────────────┐
│  name             │         │  name                │
│  token            │         │  host                │
└─────────┬─────────┘         │  type                │
          │                   │  value               │
          │ owns              └──────────┬───────────┘
          │                              │ optional
┌─────────▼──────────────────────────────▼───────────┐
│  allow rule                                        │
│  host, methods, paths, ports, ttl, passthrough     │
└────────────────────────────────────────────────────┘
```

* A client is a name and a token. The VM sends the token in `Proxy-Authorization`, which is how the proxy knows which client it is. curl does this for `HTTPS_PROXY=https://proxy:TOKEN@192.168.222.1:3129`. Requests without a valid token get `407`.
* A secret is a credential for one host: an exact name, `*.suffix` or `*`.
* An allow rule belongs to a client and names a host, and optionally methods, paths, ports, a TTL and a secret, or `passthrough`. A client with no rules reaches nothing. Rules are checked in the order they were added and the first match wins.

Clients, secrets and rules are shared by every host group's proxy. A rule change applies to the next request, including on connections that are already open.

## Network layout

```
┌─ Host ───────────────────────────────────────────────────────────┐
│                                                                  │
│   dicer up                                                       │
│   ├─ REST API  127.0.0.1:8080                                    │
│   └─ proxy for host group sbox, on 192.168.222.1                 │
│        :3128  HTTP proxy                                         │
│        :3129  HTTP proxy over TLS                                │
│                                        ▲                         │
└────────────────────────────────────────┼─────────────────────────┘
                                         │
┌─ network namespace (isolated mode) ────┼─────────────────────────┐
│   microVM                                                        │
│     drop   0.0.0.0/0                                             │
│     allow  192.168.222.1:3128, 192.168.222.1:3129                │
│     HTTPS_PROXY=https://proxy:TOKEN@192.168.222.1:3129           │
└──────────────────────────────────────────────────────────────────┘
```

To give a VM filtered egress:

1. Create a client and keep its token.
2. Create any secrets it needs, for example an API token.
3. Allow the client to reach specific hosts, optionally with a secret.
4. Pass the token to the VM in `HTTPS_PROXY`, or install the [guest helper](/docs/proxy/transparent).

Rules can be added and revoked while the VM runs.

## How requests are handled

A `CONNECT` is checked against the client's rules by host and port. Rules without ports cover 80 and 443. Without a match the client gets `403`.

With a matching passthrough rule, the proxy connects to the destination and copies bytes both ways without looking at them.

Otherwise the proxy answers `200`, ends the client's TLS itself with a certificate for the requested name, issued by the host group's CA, and reads the HTTP/1.1 requests inside. HTTP/2 clients fall back to HTTP/1.1. Each request is checked against the rules again with its method and path, and one that matches no rule gets `403`. A matching request is sent to the destination over TLS, verified against the host's system CAs.

Plain `http://` requests go through the same checks. WebSocket handshakes are checked and get secrets injected like other requests; after `101 Switching Protocols` the frames are passed through.

Matching:

* Hosts: exact, `*.example.com` for any subdomain (not `example.com` itself), or `*` for every host.
* Paths: exact, `*` for any path, or `PREFIX/*` for anything under `PREFIX/`. Paths with `.` or `..` segments are refused.
* Methods: compared without case.

The proxy never connects to the addresses in `deny_cidrs`, whatever the rules say. By default these are private, loopback and link-local ranges and the host's own subnets.

Each decision is logged by the daemon:

```text
allow client=web-1 method=GET scheme=https host=example.com port=443 path=/ status=200
deny client=web-1 method=CONNECT scheme=https host=other.example port=443 mode=strict reason=no-rule
```

## Strict and audit modes

The `mode` field of `proxy:` selects one of two modes:

* `strict` (default): a `CONNECT` that no rule allows gets `403`, and only the host and port are logged.
* `audit`: a `CONNECT` that no rule allows is still intercepted. The first request inside is logged with its method and path and answered with `403`; nothing is sent upstream.

```yaml
      proxy:
        mode: audit
```

Use audit mode while porting a workload to find the paths it needs, then add allow rules and switch back to `strict`:

```text
deny client=web-1 method=GET scheme=https host=api.example.com port=443 path=/v1/models mode=audit reason=no-rule
```

If the client does not trust the CA, or pins the upstream certificate, only the failed TLS handshake is logged.

## Passthrough

A passthrough rule lets a client open a TCP connection to a host and port through the proxy without TLS interception. Use it for:

* programs that pin a certificate or CA
* traffic that is not HTTP, such as SSH or PostgreSQL

```bash
dicer proxy allow web-1 \
  --host ssh-host.example.com \
  --port 22 \
  --passthrough
```

A passthrough rule cannot have a secret, methods or paths. Inside the VM, use a [tunnel or `dicer-agent proxy connect`](/docs/proxy/transparent#tunnels) to reach the host.

## Admin API

The daemon serves the proxy's admin API under `/proxy/v1` on its own REST API, with the same token. The routes match the SlicerVM proxy API, so the SDKs' proxy clients work unchanged. When no host group has a proxy, every route answers `503`.

`GET /proxy/v1/info?hostgroup=G` returns where group G's proxy listens:

```json
{"bind": "192.168.222.1", "http_port": 3128, "https_port": 3129, "hostgroup": "sbox", "mode": "strict"}
```

## Commands

* `dicer proxy client create NAME [--token T]`: prints the token.
* `dicer proxy client list [--json]`, `dicer proxy client delete NAME`. Deleting a client removes its rules.
* `dicer proxy allow CLIENT --host H [--secret S] [--method M]... [--path P]... [--port N]... [--ttl 1h] [--passthrough]`. Adding a rule with the same host, methods, paths, ports and passthrough as an existing one updates its secret and expiry.
* `dicer proxy rules CLIENT [--json]`: the client's rules in match order.
* `dicer proxy revoke CLIENT --host H`: removes every rule for H. With `--method`, `--path`, `--port` or `--passthrough` it removes only the rule created with the same flags.
* `dicer proxy secret create|list|delete`: see [Secret injection](/docs/proxy/secret-injection).
* `dicer proxy oauth xai|github-app-user`: log in on the host and print JSON to adopt as a secret.
