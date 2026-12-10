# VM lifecycle

How VMs are named and how long they live both follow from the host group they belong to.

## Host groups

A host group is a set of VMs with the same CPU and RAM limits, image and network. The daemon reads its host groups from `dicer.yaml` at startup; they cannot be added through the API. To give each tenant its own groups, run a [daemon per tenant](/docs/platform/instance-per-tenant).

A common layout is one group for long-lived services and one for VMs created through the API:

```yaml
config:
  host_groups:
    # Created at startup and kept running.
    - name: ctrl
      count: 1
      vcpu: 4
      ram_gb: 8
      userdata: |
        apt-get update -qy
        apt-get install -qy nginx postgresql
      network:
        bridge: brctrl0
        tap_prefix: ctrl
        gateway: 192.168.137.1/24

    # Created through the API only, each VM in its own network namespace.
    - name: sbox
      count: 0
      vcpu: 2
      ram_gb: 4
      network:
        mode: isolated
        drop: ["192.168.1.0/24"]

  image: ghcr.io/dicervm/dicer-systemd:6.1-x86_64-latest
  hypervisor: firecracker
  api:
    port: 8080
    bind_address: 127.0.0.1
    auth:
      enabled: true
```

`dicer new NAME > dicer.yaml` writes a config with one group; `dicer new --help` lists its flags.

### count

* `count: N`: the daemon creates N VMs (`NAME-1` to `NAME-N`) at startup if they do not exist yet. They are persistent unless the group sets `persistent: false`; then they are removed when they stop or the daemon exits, and created again at the next start.
* `count: 0`: no VMs at startup. VMs are created with `POST /hostgroup/NAME/nodes`.

`max_count` caps how many VMs a group may hold.

### VM size

The group's `vcpu` and `ram_gb` are the default and the maximum. A create request can leave `cpus` and `ram_bytes` out to get the defaults, or ask for the same or less. Asking for more gets `400`. For bigger VMs, define another group.

## Names and tags

The daemon picks each hostname: `GROUP-N`, using the lowest free number. Callers cannot choose it.

Track meaning with tags, a list of strings set at creation:

```bash
curl -sf -H "Authorization: Bearer $TOKEN" \
  -X POST http://127.0.0.1:8080/hostgroup/sbox/nodes \
  -d '{"tags": ["user=alice", "job=build-4821"]}'
```

`key=value` is the usual form. Tags can be changed later with `PATCH /vm/HOSTNAME/tags`, and the `name=VALUE` tag is a friendly name that the CLI accepts wherever it takes a hostname (`dicer vm add --name`, `dicer vm tag name`).

List VMs by tag, exactly or by prefix:

```text
GET /nodes?tag=user=alice
GET /nodes?tag_prefix=user=
GET /hostgroup/sbox/nodes?tag_prefix=user=
```

A product that shows VMs to users can store the hostname as its internal handle, show a tag value, and scope lists with `tag_prefix=owner=` or similar on a shared daemon.

## Ephemeral VMs

VMs created through the API are ephemeral unless the request sets `persistent: true`. An ephemeral VM and its disk are removed when:

* it is deleted through the API
* the guest exits, for example with `reboot` or a kernel panic
* the daemon starts and finds it left from a previous run

The CLI's `dicer vm add` makes persistent VMs unless `--rm` is given.

## Persistent VMs

```bash
curl -sf -H "Authorization: Bearer $TOKEN" \
  -X POST http://127.0.0.1:8080/hostgroup/sbox/nodes \
  -d '{"persistent": true, "tags": ["user=alice"]}'
```

or

```bash
dicer vm add sbox --tag user=alice
```

Persistent VMs:

* keep their disk when they stop, and show as `Stopped`
* are booted again when the daemon starts, if they were running when it stopped, or restored from their snapshot with `suspend_on_shutdown`
* stay until they are deleted; deleting removes the disk

Start a stopped persistent VM again with:

```bash
dicer vm relaunch HOSTNAME
```

or `POST /vm/HOSTNAME/relaunch`.

## Power states

* `POST /vm/HOSTNAME/pause` and `/resume` freeze and unfreeze the vCPUs. The VM keeps its memory.
* `POST /vm/HOSTNAME/suspend` writes a snapshot of memory and devices to disk and stops the VMM. `POST /vm/HOSTNAME/restore` resumes it. Persistent VMs only.
* `POST /vm/HOSTNAME/shutdown` asks the guest to shut down, or reboot with `action=reboot`, and kills the VM after `shutdown_timeout` (default `1m`). `force=true` kills it at once.

`restore` also sets the guest clock to the host's, through the guest agent.

When the daemon exits, it stops every VM the same way, unless `graceful_shutdown: false` is set. With `suspend_on_shutdown: true` (or `dicer up --suspend-on-shutdown`), it suspends running persistent VMs instead and restores them on the next start. See [Suspend VMs on shutdown](/docs/getting-started/daemon#suspend-vms-on-shutdown).

## Choosing a setup

| Use | Lifecycle | Deployment | Networking |
| --- | --- | --- | --- |
| Code execution, agent sandboxes | Ephemeral | [Per tenant](/docs/platform/instance-per-tenant) | Isolated, with the [egress proxy](/docs/proxy/overview) |
| CI jobs | Ephemeral | [Per host](/docs/platform/single-instance) | Isolated |
| Batch processing | Ephemeral | [Per host](/docs/platform/single-instance) | Bridge |
| Dev environments | Persistent | [Per tenant](/docs/platform/instance-per-tenant) | Bridge |
| Shared services | Persistent | [Per host](/docs/platform/single-instance) | Bridge |

For untrusted code, use isolated mode with restricted egress rather than bridge mode. See [Networking](/docs/reference/networking).

## See also

* [Build once, fork many](/docs/platform/forking)
* [Go SDK](/docs/platform/go-sdk)
* [TypeScript SDK](/docs/platform/typescript-sdk)
* [REST API reference](/docs/reference/api)
