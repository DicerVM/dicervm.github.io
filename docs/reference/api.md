# REST API

The daemon serves an HTTP API that follows the SlicerVM API, so the SlicerVM Go SDK (`github.com/slicervm/sdk`) and TypeScript SDK (`@slicervm/sdk`) work as clients. The `dicer` CLI uses the same API.

An [OpenAPI specification](/docs/platform/openapi) is also available.

## Listening and authentication

The API listens on `127.0.0.1:8080` by default, or on a Unix socket (`api.socket`, or a path in `api.bind_address`). See [api in the config reference](/docs/reference/config#api).

With `api.auth.enabled: true` (the default), every request over TCP needs the token, which the daemon writes to `/var/lib/dicer/auth/token` on first start:

```
Authorization: Bearer TOKEN
```

Other requests get 401. `GET /healthz` and requests over a Unix socket are not authenticated.

```bash
TOKEN=$(sudo cat /var/lib/dicer/auth/token)
curl -s -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8080/nodes
```

The SDKs read `SLICER_URL` and `SLICER_TOKEN`.

The API is plain HTTP. To reach it from other machines, keep it bound to `127.0.0.1` and put a TLS-terminating reverse proxy or a tunnel in front of it. The `dicer` CLI does not support `https` URLs yet; the SDKs do.

## Conventions

- Request and response bodies are JSON unless noted.
- Errors are `{"error": "message"}` with a matching status code: 400 for bad requests and requests exceeding host group limits, 404 for unknown VMs, 409 for conflicts such as acting on a paused VM.
- Times are RFC 3339. Durations in query strings use Go syntax: `500ms`, `90s`, `2m`.
- Paths have no trailing slash.
- `{hostname}` is the VM's hostname, such as `vm-1`. Friendly names are resolved by the CLI, not the API.

## Daemon

| Request | Response |
|---|---|
| `GET /info` | `{"version","git_commit","platform":"linux","arch":"amd64"}` |
| `GET` or `HEAD /healthz` | `OK`, no authentication |
| `GET /metrics` | Prometheus text; see [Logs and monitoring](/docs/tasks/monitoring#prometheus-metrics) |
| `POST /daemon/shutdown` | 202; the daemon stops its VMs and exits |

## Host groups

`GET /hostgroup` lists the host groups from the config:

```json
[{"name":"vm","count":0,"ram_bytes":4294967296,"cpus":2,"arch":"amd64"}]
```

Host groups cannot be created through the API.

## VMs

### List VMs

`GET /nodes` lists all VMs, `GET /hostgroup/{group}/nodes` those of one group. `?tag=key=value` filters on an exact tag, `?tag_prefix=` on a prefix; the two are exclusive.

```json
[{
  "hostname": "vm-1",
  "hostgroup": "vm",
  "ip": "192.168.137.2/24",
  "ram_bytes": 4294967296,
  "cpus": 2,
  "created_at": "2026-12-10T10:00:00Z",
  "arch": "amd64",
  "tags": ["name=dev"],
  "status": "Running",
  "persistent": true
}]
```

`status` is `Running`, `Paused` or `Stopped`.

### Create a VM

`POST /hostgroup/{group}/nodes`

```json
{
  "cpus": 1,
  "ram_bytes": 2147483648,
  "persistent": true,
  "userdata": "apt-get update",
  "ssh_keys": ["ssh-ed25519 AAAA..."],
  "ip": "192.168.137.20",
  "tags": ["name=dev", "project=web"],
  "secrets": ["api-key"],
  "network": {"mode": "native", "allow": ["10.0.0.0/8"], "drop": []}
}
```

Every field is optional; an empty body creates a VM with the group's defaults.

- `cpus` and `ram_bytes` may not exceed the group's `vcpu` and RAM (400 otherwise).
- `persistent` defaults to false through the API: the VM is removed when it stops or the daemon exits. The CLI sends `true` unless `--rm` is given.
- `userdata` replaces the group's userdata.
- `ssh_keys` are added to the config's `ssh_keys`.
- `network.mode` is `native` (the group's networking) or `none` (no network device). `allow` and `drop` replace the group's lists; leaving them out inherits the group's, and `[]` clears them.
- `import_user` adds a GitHub user's public keys. An invalid user name returns 400; if the keys cannot be fetched, the VM is created without them. See [SSH access to VMs](/docs/reference/ssh#from-github).
- `disk_image` must be empty. `gpu_count` is accepted and ignored.

Hostnames are `GROUP-N` and cannot be chosen. The response is 201:

```json
{"hostname":"vm-1","hostgroup":"vm","ip":"192.168.137.2/24","created_at":"…","arch":"amd64"}
```

Query parameters:

- `wait=agent`: return once the guest agent answers.
- `wait=userdata`: return once userdata has finished.
- `timeout`: how long to wait, default `5m`. When it passes, the VM is deleted and the request returns 408.

```bash
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://127.0.0.1:8080/hostgroup/vm/nodes?wait=agent&timeout=60s" -d '{}'
```

### Delete a VM

`DELETE /hostgroup/{group}/nodes/{hostname}` returns `{"message":"Node deleted","disk_removed":"true"}`. The guest gets up to `shutdown_timeout` to shut down first, unless `graceful_shutdown` is false or `?force=true` is given.

### Describe a VM

`GET /vm/{hostname}` returns the list fields plus `image`, `commit_id`, the network policy (`network.host_group`, `network.override` and `network.effective` allow and drop lists), `open_agent_connections`, and `bg_execs` when the agent answers.

### Tags

`GET /vm/{hostname}/tags` returns `{"hostname","tags":[]}`. `PATCH /vm/{hostname}/tags` changes them atomically:

```json
{"add": ["env=dev"], "remove": ["old"], "name": "dev"}
```

- `replace` sets the whole list and cannot be combined with `add` or `remove`. It keeps an existing `name=` tag unless the new list has one.
- `name` sets the `name=` tag; `""` removes it.

### Health

`GET` or `HEAD /vm/{hostname}/health` returns 200 once the guest agent is ready, and an error status before:

```json
{"hostname":"vm-1","agent_version":"…","agent_uptime":1200000000,"system_uptime":1500000000,"userdata_ran":true,"userdata_exit_code":0}
```

Uptimes are nanoseconds. The request does not wait.

### Console log

`GET /vm/{hostname}/logs?lines=N` returns `{"hostname","lines","content"}` with the end of the serial console log. The default is 20 lines; `lines=0` returns all of it.

### Resource usage

`GET /nodes/stats` and `GET /node/{hostname}/stats` both return an array:

```json
[{"hostname":"vm-1","ip":"…","created_at":"…","snapshot":{"totalCpus":2,"loadAvg1":0.1,"memoryUsed":…,"diskSpaceFree":…},"error":""}]
```

`snapshot` has the guest's uptime, CPU count, load averages, memory, disk space and cumulative disk and network counters, in camelCase. It is `null` when the agent did not answer.

## Lifecycle

| Request | Effect |
|---|---|
| `POST /vm/{hostname}/shutdown` | Shut down or reboot. Query `action=shutdown|reboot` and `force=true`, or a JSON body `{"action":"reboot"}`. |
| `POST /vm/{hostname}/pause` | Pause the VM's vCPUs. |
| `POST /vm/{hostname}/resume` | Resume a paused VM. |
| `POST /vm/{hostname}/suspend` | Snapshot memory to disk and stop the VMM. Persistent VMs only. |
| `POST /vm/{hostname}/restore` | Restore a suspended VM. `?wait=agent&timeout=` waits for the agent. |
| `POST /vm/{hostname}/relaunch` | Start a stopped persistent VM again. |

A shutdown always asks the guest first and kills the VM when `shutdown_timeout` runs out; `force=true` kills it at once. A persistent VM is left `Stopped` and can be relaunched; a non-persistent one is removed. Requests that need the guest agent return 409 on a paused VM.

## Commit a VM

`POST /vm/{hostname}/commit` saves a VM's disk, and optionally its memory, as a commit that new VMs can be forked from.

```json
{"mode": "disk", "tags": ["base"], "labels": {"os": "ubuntu"}, "cache_key": "deps-v1"}
```

- `disk` (default): the VM must be persistent and stopped (409 otherwise).
- `memory`: the VM must be persistent, running and have a network device. It is paused while its disk and memory are captured, then resumed.

Response:

```json
{"hostname":"vm-1","commit_id":"cmt-vm-1-0123456789abcdef","status":"committed","parent_status":"stopped","mode":"disk"}
```

`GET /vm/commits` lists commits, filtered by repeated `tag`, `cache_key`, `source` and `mode`. `DELETE /vm/commits/{id}` deletes one.

### Fork

`POST /vm/commits/{id}/fork?wait=agent|none&timeout=` starts a new VM from a commit. The optional body:

```json
{
  "tags": ["fork"],
  "tag_mode": "append",
  "secrets": ["api-key"],
  "persistent": true,
  "fixups": ["hostname", "machine-id", "ssh-host-keys"],
  "vcpu": 2,
  "ram_bytes": 4294967296,
  "network": {"mode": "native"}
}
```

- Fields left out are inherited from the commit's source; an empty list clears.
- `fixups` give the child its own identity; `["all"]` and `["none"]` are accepted.
- `persistent` defaults to true.
- A memory commit resumes the captured RAM. Its children must keep the source's size and network and all three fixups. Until the agent has applied the child's identity, the VM shows `fork_finalisation_pending: true` and its network is down.

The response is `{"hostname","source_hostname","status":"forked","child_status","mode","persistent"}`. See [Build once, fork many](/docs/platform/forking).

## Execute commands

`POST /vm/{hostname}/exec` with all parameters in the query string:

| Parameter | Meaning |
|---|---|
| `cmd` | program |
| `args` | one per argument, repeated |
| `env` | `KEY=VALUE`, repeated |
| `uid`, `gid` | absent: the guest's default user; `0`: root |
| `cwd` | working directory; `~` is the user's home |
| `shell` | when set, run `SHELL -lc "cmd args..."`; when empty, run the program directly |
| `stdin` | `true`: the request body is streamed to the command's stdin |
| `stdio` | `text` (default) or `base64` |
| `buffered` | `true`: one JSON response after the command exits |

The streaming response is `application/x-ndjson`, one frame per line:

```
{"type":"started","pid":123,"started_at":"…","timestamp":"…","exit_code":0}
{"type":"stdout","data":"hello\n","timestamp":"…","exit_code":0}
{"type":"stderr","data":"…","timestamp":"…","exit_code":0}
{"type":"exit","exit_code":0,"ended_at":"…","timestamp":"…"}
```

There is exactly one `exit` frame, sent last. When the program cannot be started, the only frame is `{"type":"exit","error":"…","exit_code":127}`. With `stdio=base64`, `data` is base64 and `encoding` is `base64`.

With `buffered=true` the response is `{"stdout","stderr","exit_code",...}`. It cannot be combined with `stdin`.

```bash
curl -s -H "Authorization: Bearer $TOKEN" -X POST \
  "http://127.0.0.1:8080/vm/vm-1/exec?cmd=uname&args=-a&buffered=true"
```

### Background commands

| Request | Response |
|---|---|
| `POST /vm/{hostname}/exec?background=true&cmd=…[&ring_bytes=N]` | 201 `{"exec_id","pid","started_at","ring_bytes"}`; 503 when the agent's 256 MiB budget is used up |
| `GET /vm/{hostname}/exec` | all background commands |
| `GET /vm/{hostname}/exec/{id}` | status: `running`, `exit_code`, `signal`, bytes written and dropped; 410 once removed |
| `GET /vm/{hostname}/exec/{id}/logs[?follow=true&from_id=N]` | NDJSON frames with an `id`; a `gap` frame reports evicted output |
| `POST /vm/{hostname}/exec/{id}/kill` | body `{"signal":"TERM","grace_ms":5000}`; KILL after the grace period |
| `GET /vm/{hostname}/exec/{id}/wait-exit?timeout=S` | waits up to S seconds (default 30, at most 600); `timed_out` in the response |
| `DELETE /vm/{hostname}/exec/{id}` | removes an exited command's record; 409 while it runs |

## Copy files to and from the microVM

`GET` (download) and `POST` (upload) `/vm/{hostname}/cp?path=…&mode=…`.

| Mode | Download | Upload |
|---|---|---|
| `binary` (default) | the file's bytes, with its mode in a response header; 400 for a directory | writes exactly `path`, creating parents |
| `tar` | a tar of the directory's contents | extracts into the directory `path` |

Uploads take `uid`, `gid`, `permissions` and repeated `exclude` globs. A missing path is 404.

The `cp-v1` modes, which `dicer cp` and the Go SDK use, add `cp`-like placement (`copy_semantics=cp-v1`, `source_name`, `source_type`, `copy_contents`). Downloads then report the source's type and name in response headers.

## Filesystem

| Request | Response |
|---|---|
| `GET /vm/{hostname}/fs/readdir?path=` | entries |
| `GET /vm/{hostname}/fs/stat?path=` | one entry; 404 when missing |
| `POST /vm/{hostname}/fs/mkdir` | body `{"path","recursive","mode"}` |
| `DELETE /vm/{hostname}/fs/remove?path=&recursive=true` | |
| `GET /vm/{hostname}/fs/watch?paths=…` | server-sent events |

An entry is `{"name","type":"file|directory|symlink","size","mtime","mode":"0644"}`. `~` is the default user's home.

`fs/watch` takes repeated `paths` and `patterns`, `events` (`create`, `write`, `remove`, `rename`, `chmod`, `all`), `recursive`, `one_shot`, `debounce` (default 200ms), `timeout` and `max_events`, and sends a heartbeat comment every 15 seconds.

## Secrets

| Request | Response |
|---|---|
| `GET /secrets` | `[{"name","size","permissions","uid","gid","modified_at"}]`; values are never returned |
| `POST /secrets` `{"name","data","permissions","uid","gid"}` | 201; 409 when the name exists |
| `PATCH /secrets/{name}` `{"data","permissions","uid","gid"}` | 200 |
| `DELETE /secrets/{name}` | 200 |
| `POST /vm/{hostname}/secrets/sync` | the VM fetches its secrets again |

`data` is base64. See [Secrets](/docs/reference/secrets).

## Interactive shell

`GET /vm/{hostname}/shell?uid=&gid=&cwd=&shell=` upgrades to a WebSocket. Messages are binary, each `[type:u8][length:u32 big-endian][payload]`:

| Type | Direction | Payload |
|---|---|---|
| `0x01` data | both | terminal bytes |
| `0x02` window size | client to server | columns and rows, u32 big-endian each |
| `0x03` shutdown | client to server | none |
| `0x04` heartbeat | client to server, every 30 s | none |
| `0x05` session close | server to client | none |

DicerVM extension: with `cmd` (and repeated `args` and `env`) in the URL, the terminal runs that command instead of a login shell. After it exits, the server sends type `0x06` with the exit code as an i32 big-endian, then session close.

## Port forwarding

`GET /vm/{hostname}/forward` upgrades to a WebSocket that the guest agent connects to the upstream given in the `X-Inlets-Upstream` header (`host:port` or `unix:/path`), with `X-Inlets-Mode: local`. Each WebSocket carries one connection, as binary messages in both directions. `dicer vm forward` opens one per accepted connection.

## Egress proxy

The proxy's clients, rules and secrets are managed under `/proxy/v1/` with the same token. When no host group has a proxy, these routes return 503. See [Proxy](/docs/proxy/overview).
