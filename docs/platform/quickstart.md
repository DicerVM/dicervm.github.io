# Quickstart

This page creates a VM, runs a command, copies files and deletes the VM, first with the `dicer` CLI and then with `curl`. Both use the same REST API. It assumes DicerVM is [installed](/docs/getting-started/install).

## Host group

Write a config with one host group and no VMs at startup:

```bash
dicer new sandbox \
  --count 0 \
  --graceful-shutdown=false \
  > sandbox.yaml
```

`--graceful-shutdown=false` stops VMs at once instead of asking the guest to shut down, which suits throwaway VMs.

Start the daemon:

```bash
sudo dicer up sandbox.yaml
```

## API token

With authentication on, the daemon writes a token to `/var/lib/dicer/auth/token` on first start. The CLI reads it when it can; otherwise pass it:

```bash
export DICER_TOKEN=$(sudo cat /var/lib/dicer/auth/token)
export TOKEN=$DICER_TOKEN
```

From another machine, copy it over SSH:

```bash
export TOKEN=$(ssh user@dicer-host 'sudo cat /var/lib/dicer/auth/token')
```

## Create a VM

```bash
dicer vm add sandbox --wait --rm
```

```text
Hostname: sandbox-1
IP:       192.168.137.2
```

`--wait` returns once the guest agent answers. The CLI makes persistent VMs unless `--rm` is given; the API makes ephemeral VMs unless `persistent` is true. See [VM lifecycle](/docs/platform/lifecycle).

With `curl`, `wait=agent` holds the response until the agent is ready:

```bash
curl -sf -H "Authorization: Bearer $TOKEN" \
  -X POST \
  "http://127.0.0.1:8080/hostgroup/sandbox/nodes?wait=agent&timeout=60s" \
  -d '{}'
```

```json
{"hostname":"sandbox-1","hostgroup":"sandbox","ip":"192.168.137.2/24","created_at":"2026-12-10T15:22:09.841202329Z","arch":"amd64","persistent":false}
```

If the timeout passes first, the daemon answers `408` and deletes the VM.

Ask for less CPU or RAM than the host group's defaults with `--cpus` and `--ram-gb`, or in the body:

```json
{"cpus": 1, "ram_bytes": 1073741824}
```

Asking for more than the host group's defaults gets `400`.

Tags connect a VM to records in your system:

```bash
dicer vm add sandbox --wait --rm --tag user=alice --tag job=convert-123
```

```json
{"tags": ["user=alice", "job=convert-123"]}
```

## Run a command

```bash
dicer vm exec sandbox-1 -- uname -s
```

The CLI runs the command through `/bin/bash -lc`, so pipes work in one quoted argument:

```bash
dicer vm exec sandbox-1 -- "head -2 /etc/os-release"
```

With `curl`, each argument is a separate `args` parameter. The response is newline-delimited JSON, streamed while the command runs:

```bash
curl -sf -H "Authorization: Bearer $TOKEN" \
  -X POST \
  "http://127.0.0.1:8080/vm/sandbox-1/exec?cmd=uname&args=-s"
```

```json
{"timestamp":"2026-12-10T15:22:09.848897113Z","type":"started","pid":312,"started_at":"2026-12-10T15:22:09.848897113Z","exit_code":0}
{"timestamp":"2026-12-10T15:22:09.849210962Z","type":"stdout","stdout":"Linux\n","exit_code":0}
{"timestamp":"2026-12-10T15:22:09.849316912Z","type":"exit","pid":312,"ended_at":"2026-12-10T15:22:09.849319722Z","exit_code":0}
```

`buffered=true` returns one object when the command has exited:

```json
{"stdout":"Linux\n","pid":313,"started_at":"2026-12-10T15:22:09.854049046Z","ended_at":"2026-12-10T15:22:09.855116722Z","exit_code":0}
```

Without `uid`, commands run as the guest's default user (`ubuntu`); `uid=0` runs as root. `shell=/bin/bash` runs the command through a shell. See [Execute commands](/docs/tasks/execute-commands) and the [API reference](/docs/reference/api#execute-commands).

## Copy files

```bash
echo "hello from the host" > greeting.txt
dicer vm cp greeting.txt sandbox-1:/tmp/greeting.txt
dicer vm cp sandbox-1:/tmp/greeting.txt greeting-back.txt
```

With `curl`:

```bash
curl -sf -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/octet-stream" \
  -X POST \
  "http://127.0.0.1:8080/vm/sandbox-1/cp?path=/tmp/greeting.txt&mode=binary" \
  --data-binary @greeting.txt

curl -sf -H "Authorization: Bearer $TOKEN" \
  "http://127.0.0.1:8080/vm/sandbox-1/cp?path=/tmp/greeting.txt&mode=binary"
```

For directories, use `-r` with the CLI or `mode=tar` with the API. See [Copy files](/docs/tasks/copy-files).

## Userdata

A userdata script runs once at first boot. `--wait-userdata` returns when it has finished:

```bash
cat > setup.sh <<'SH'
#!/bin/bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -qy
apt-get install -qy jq
SH

dicer vm add sandbox --rm --wait-userdata --timeout 5m --userdata-file setup.sh
```

With `curl`, pass the script in `userdata` and `wait=userdata`:

```bash
curl -sf -H "Authorization: Bearer $TOKEN" \
  -X POST \
  "http://127.0.0.1:8080/hostgroup/sandbox/nodes?wait=userdata&timeout=5m" \
  -d "{\"userdata\": $(jq -Rs . < setup.sh)}"
```

## Delete the VM

```bash
dicer vm delete sandbox-1
```

```bash
curl -sf -H "Authorization: Bearer $TOKEN" \
  -X DELETE \
  http://127.0.0.1:8080/hostgroup/sandbox/nodes/sandbox-1
```

```json
{"message":"Node deleted","disk_removed":"true"}
```

## See also

* [VM lifecycle](/docs/platform/lifecycle)
* [Go SDK](/docs/platform/go-sdk)
* [TypeScript SDK](/docs/platform/typescript-sdk)
* [REST API reference](/docs/reference/api)
* [Networking](/docs/reference/networking)
