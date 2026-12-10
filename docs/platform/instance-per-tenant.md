# DicerVM per tenant

For stronger separation, run one daemon per tenant. Each has its own API socket, state directory, address range and host group, and one tenant's API cannot list or reach another tenant's VMs.

```
┌───────────────────────────────────────────────────────┐
│  Your application                                     │
│  tenant A ──► /run/dicer/a3cf.sock                    │
│  tenant B ──► /run/dicer/e7d1.sock                    │
└───────────┬───────────────────────────┬───────────────┘
            ▼                           ▼
┌─────────────────────┐   ┌─────────────────────┐
│ dicer up (a3cf)     │   │ dicer up (e7d1)     │
│ 169.254.100.0/22    │   │ 169.254.104.0/22    │
│ ┌────────┐┌────────┐│   │ ┌────────┐┌────────┐│
│ │ a3cf-1 ││ a3cf-2 ││   │ │ e7d1-1 ││ e7d1-2 ││
│ └────────┘└────────┘│   │ └────────┘└────────┘│
└─────────────────────┘   └─────────────────────┘
```

## When to use it

* Each tenant's API calls must only reach that tenant's VMs.
* Tenants need separate network ranges.
* A daemon restart for one tenant must not affect the others.

## Config

Each tenant gets a host group with a unique name, isolated networking, its own range in 169.254.0.0/16 and a Unix socket:

```bash
dicer new a3cf \
  --net isolated \
  --isolated-range 169.254.100.0/22 \
  --socket /run/dicer/a3cf.sock \
  --count 0 \
  --graceful-shutdown=false \
  --drop 192.168.1.0/24 \
  > tenant-a.yaml

dicer new e7d1 \
  --net isolated \
  --isolated-range 169.254.104.0/22 \
  --socket /run/dicer/e7d1.sock \
  --count 0 \
  --graceful-shutdown=false \
  --drop 192.168.1.0/24 \
  > tenant-b.yaml
```

`tenant-a.yaml`:

```yaml
config:
  host_groups:
  - name: a3cf
    count: 0
    vcpu: 2
    ram_gb: 4
    network:
      mode: isolated
      tap_prefix: a3cf
      range: 169.254.100.0/22
      drop:
      - 192.168.1.0/24
  image: ghcr.io/dicervm/dicer-systemd:6.1-x86_64-latest
  hypervisor: firecracker
  graceful_shutdown: false
  api:
    port: 8080
    bind_address: 127.0.0.1
    socket: /run/dicer/a3cf.sock
    auth:
      enabled: false
```

Use ranges that do not overlap, such as `169.254.100.0/22`, `169.254.104.0/22`, `169.254.108.0/22`. Without `--isolated-range`, the range is derived from the host group name.

The API is on the Unix socket only, without token checks; access is controlled by the socket's file permissions.

## Start the daemons

Each daemon needs its own state, run and log directories:

```bash
sudo dicer up tenant-a.yaml \
  --state-dir /var/lib/dicer-a3cf \
  --run-dir /run/dicer-a3cf \
  --log-dir /var/log/dicer-a3cf

sudo dicer up tenant-b.yaml \
  --state-dir /var/lib/dicer-e7d1 \
  --run-dir /run/dicer-e7d1 \
  --log-dir /var/log/dicer-e7d1
```

To run them as systemd services, pass the same flags after `--`:

```bash
sudo dicer service generate tenant-a.yaml --name dicer-a3cf --install \
  -- --state-dir /var/lib/dicer-a3cf --run-dir /run/dicer-a3cf --log-dir /var/log/dicer-a3cf
```

See [Running in the background](/docs/getting-started/daemon).

## Use

Your application sends each tenant's requests to that tenant's socket:

```bash
sudo curl -sf --unix-socket /run/dicer/a3cf.sock \
  -X POST http://localhost/hostgroup/a3cf/nodes \
  -d '{"tags":["user=alice"]}'

sudo curl -sf --unix-socket /run/dicer/e7d1.sock \
  -X POST http://localhost/hostgroup/e7d1/nodes \
  -d '{"tags":["user=bob"]}'

sudo curl -sf --unix-socket /run/dicer/a3cf.sock http://localhost/nodes
```

The last call lists only `a3cf-1`.

The CLI and SDKs take the socket path as the URL, for example `dicer --url /run/dicer/a3cf.sock vm list` or `SLICER_URL=/run/dicer/a3cf.sock`.

## See also

* [DicerVM per host](/docs/platform/single-instance)
* [Networking](/docs/reference/networking)
* [REST API reference](/docs/reference/api)
