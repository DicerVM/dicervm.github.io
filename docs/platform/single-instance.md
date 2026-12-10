# DicerVM per host

The simplest deployment is one daemon for all users. Your application creates VMs on demand and uses tags to track which VM belongs to which user or job.

```
┌───────────────────────────────────────────────────────┐
│  Your application                                     │
│  - receives a request                                 │
│  - creates a VM through the API                       │
│  - copies files in, runs commands, reads output       │
│  - deletes the VM                                     │
└─────────────────────────┬─────────────────────────────┘
                          │ REST API / SDK
                          ▼
┌───────────────────────────────────────────────────────┐
│  dicer up                                             │
│  ┌───────────────┐ ┌───────────────┐ ┌─────────────┐  │
│  │ sandbox-1     │ │ sandbox-2     │ │ sandbox-n   │  │
│  │ tenant=a3cf   │ │ tenant=e7d1   │ │ tenant=...  │  │
│  └───────────────┘ └───────────────┘ └─────────────┘  │
│  KVM + Firecracker, containerd devmapper              │
└───────────────────────────────────────────────────────┘
```

## When to use it

* Your backend is the only API client.
* VMs from different users do not need separate API endpoints or address ranges.

Your application is responsible for only touching the VMs it created, by the hostname returned at creation.

## Config

```bash
dicer new sandbox \
  --net isolated \
  --count 0 \
  --graceful-shutdown=false \
  --drop 192.168.1.0/24 \
  > sandbox.yaml
```

```yaml
config:
  host_groups:
  - name: sandbox
    count: 0
    vcpu: 2
    ram_gb: 4
    network:
      mode: isolated
      tap_prefix: sandbox
      drop:
      - 192.168.1.0/24
  image: ghcr.io/dicervm/dicer-systemd:6.1-x86_64-latest
  hypervisor: firecracker
  graceful_shutdown: false
  api:
    port: 8080
    bind_address: 127.0.0.1
    auth:
      enabled: true
```

In isolated mode each VM has its own network namespace and VMs cannot reach each other. The `drop` list blocks the LAN, here `192.168.1.0/24`. To control egress per host and path, add the [egress proxy](/docs/proxy/overview). See [Networking](/docs/reference/networking).

```bash
sudo dicer up sandbox.yaml
```

To keep it running, install it as a systemd service; see [Running in the background](/docs/getting-started/daemon).

## Tags

Pass tags when creating a VM:

```bash
curl -sf -H "Authorization: Bearer $TOKEN" \
  -X POST http://127.0.0.1:8080/hostgroup/sandbox/nodes \
  -d '{"tags":["user=alice","job=convert-123"]}'
```

They come back when listing VMs, and lists can be filtered with `tag` or `tag_prefix`:

```bash
curl -sf -H "Authorization: Bearer $TOKEN" "http://127.0.0.1:8080/nodes?tag=user=alice"
```

```json
[{"hostname":"sandbox-1","hostgroup":"sandbox","tags":["user=alice","job=convert-123"],"status":"Running"}]
```

For separate API endpoints per tenant, see [DicerVM per tenant](/docs/platform/instance-per-tenant).

## See also

* [Quickstart](/docs/platform/quickstart)
* [VM lifecycle](/docs/platform/lifecycle)
* [Networking](/docs/reference/networking)
