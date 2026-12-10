# Building on DicerVM

DicerVM serves a REST API for creating microVMs, running commands in them, copying files in and out, and deleting them. Your application drives the API instead of a person driving the `dicer` CLI.

The API matches SlicerVM's REST API, so the SlicerVM [Go SDK](/docs/platform/go-sdk) (`github.com/slicervm/sdk`) and [TypeScript SDK](/docs/platform/typescript-sdk) (`@slicervm/sdk`) work against DicerVM unchanged. Point them at the daemon with `SLICER_URL` and `SLICER_TOKEN`.

Every VM is a Firecracker microVM with its own kernel, running systemd, on your own hardware. The daemon has no time limits on VMs and no rate limits on the API.

## What the API covers

| Capability | Endpoint |
|---|---|
| Create a VM | `POST /hostgroup/NAME/nodes` |
| Delete a VM | `DELETE /hostgroup/NAME/nodes/HOSTNAME` |
| List VMs | `GET /nodes`, `GET /hostgroup/NAME/nodes` |
| Describe a VM | `GET /vm/HOSTNAME` |
| Run commands | `POST /vm/HOSTNAME/exec` (streaming, buffered or background) |
| Interactive shell | `GET /vm/HOSTNAME/shell` (WebSocket) |
| Copy files | `GET`, `POST /vm/HOSTNAME/cp` |
| Filesystem calls | `/vm/HOSTNAME/fs/*` |
| Agent health | `GET /vm/HOSTNAME/health` |
| Resource usage | `GET /nodes/stats` |
| Serial console log | `GET /vm/HOSTNAME/logs` |
| Tags | `GET`, `PATCH /vm/HOSTNAME/tags` |
| Pause, resume, suspend, restore | `POST /vm/HOSTNAME/{pause,resume,suspend,restore}` |
| Shut down, reboot, relaunch | `POST /vm/HOSTNAME/shutdown`, `POST /vm/HOSTNAME/relaunch` |
| Commit and fork | `POST /vm/HOSTNAME/commit`, `POST /vm/commits/ID/fork` |
| Secrets | `/secrets` |
| Port forwarding | `GET /vm/HOSTNAME/forward` (WebSocket) |
| Egress proxy | `/proxy/v1/*` |

See the [REST API reference](/docs/reference/api) for request and response shapes.

## How it works

1. Define a host group in `dicer.yaml` with `count: 0`, so no VMs are created at startup.
2. Start the daemon with `sudo dicer up dicer.yaml`.
3. Create VMs through the API.
4. Run commands, copy files, read output.
5. Delete the VM.

The host group sets defaults for CPU, RAM, image and network. A VM can ask for the same or less CPU and RAM, but not more.

Hostnames are assigned by the daemon (`sandbox-1`, `sandbox-2`, ...). Pass `tags` when creating a VM to connect it to a user, job or request in your system. See [VM lifecycle](/docs/platform/lifecycle).

A request flow for running submitted code:

1. Your backend calls `POST /hostgroup/sandbox/nodes?wait=agent`.
2. `POST /vm/HOSTNAME/cp` copies the code in.
3. `POST /vm/HOSTNAME/exec` runs it.
4. `GET /vm/HOSTNAME/cp` copies results out.
5. `DELETE /hostgroup/sandbox/nodes/HOSTNAME` removes the VM.

```
┌──────────────┐        ┌──────────────┐        ┌──────────────┐
│  Your users  │ ─────► │   Your app   │ ─────► │ DicerVM API  │
└──────────────┘        └──────────────┘        └──────┬───────┘
                                                       │
                                          create / exec / cp / delete
                                                       │
                                                       ▼
                                                ┌──────────────┐
                                                │   microVMs   │
                                                └──────────────┘
```

## Deployment patterns

| Pattern | Use | Guide |
|---|---|---|
| One-shot tasks | Background jobs, batch processing, headless agents | [Run a task in DicerVM](/docs/platform/ephemeral-tasks) |
| One daemon per host | Your backend is the only API client; tags track ownership | [DicerVM per host](/docs/platform/single-instance) |
| One daemon per tenant | Separate API sockets, state and address ranges per tenant | [DicerVM per tenant](/docs/platform/instance-per-tenant) |

## Next steps

* [Quickstart](/docs/platform/quickstart): the VM lifecycle with the CLI and curl
* [Build once, fork many](/docs/platform/forking): commit a prepared VM and fork it
* [Egress proxy](/docs/proxy/overview): restrict and audit what VMs can reach
* [Networking](/docs/reference/networking)
