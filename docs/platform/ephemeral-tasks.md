# Run a task in DicerVM

Background jobs, scheduled tasks, CI builds and headless agents can each run in a microVM that is created for the job and removed when it ends. This page uses the `dicer` CLI; the same calls are available through the REST API and the SDKs.

A task VM has no time limit. Create it as ephemeral (`--rm` on the CLI, `"persistent": false` in the API) so it and its disk are removed as soon as the guest exits.

## Host group

```bash
mkdir -p ~/dicer-tasks && cd ~/dicer-tasks

dicer new task \
  --count 0 \
  --graceful-shutdown=false \
  --api-port 8081 \
  > tasks.yaml
```

* `--count 0` creates no VMs at startup.
* `--api-port 8081` keeps the API apart from another daemon on port 8080. A second daemon on the same host also needs its own state, run and log directories:

```bash
sudo dicer up tasks.yaml \
  --state-dir /var/lib/dicer-tasks \
  --run-dir /run/dicer-tasks \
  --log-dir /var/log/dicer-tasks
```

With a single daemon, `sudo dicer up tasks.yaml` is enough.

The group uses bridge networking, so VMs reach the host at the bridge gateway, `192.168.137.1`.

## Collect results

Save this HTTP server as `receiver.py`. It prints what the tasks send:

```python
import http.server

class Handler(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        print(body.decode().strip(), flush=True)
        self.send_response(200)
        self.end_headers()

    def log_message(self, *args):
        pass

http.server.HTTPServer(("0.0.0.0", 9000), Handler).serve_forever()
```

Run it in another terminal. It listens on every interface; stop it with Ctrl+C when done.

```bash
python3 receiver.py
```

In a real system the task would write to your API, a queue or object storage.

## The task

The task is a userdata script, run once after boot. Save it as `task.sh`:

```bash
#!/bin/bash
curl -sS -X POST --data-binary "$(hostname) ran its task. $(uptime)" \
  http://192.168.137.1:9000/

reboot
```

It ends with `reboot`: Firecracker exits when the guest reboots, and the daemon then removes the ephemeral VM.

## Run it

```bash
export DICER_URL=http://127.0.0.1:8081
export DICER_TOKEN=$(sudo cat /var/lib/dicer-tasks/auth/token)

dicer vm add task --rm --userdata-file ./task.sh
```

```text
Hostname: task-1
IP:       192.168.137.2
```

Run a batch:

```bash
for i in {1..5}; do
  dicer vm add task --rm --userdata-file ./task.sh
done
```

The receiver prints a line as each task finishes:

```text
task-1 ran its task.  09:03:24 up 0 min,  0 users,  load average: 0.00, 0.00, 0.00
task-2 ran its task.  09:03:29 up 0 min,  0 users,  load average: 0.00, 0.00, 0.00
```

Once they have exited, `dicer ls` shows no VMs.

## With curl

```bash
curl -sSf http://127.0.0.1:8081/hostgroup/task/nodes \
  -H "Authorization: Bearer $DICER_TOKEN" \
  --data-binary "{
    \"persistent\": false,
    \"userdata\": $(jq -Rs . < ./task.sh)
  }"
```

`jq` turns the script into a JSON string. See the [REST API reference](/docs/reference/api), the [Go SDK](/docs/platform/go-sdk) and the [TypeScript SDK](/docs/platform/typescript-sdk).
