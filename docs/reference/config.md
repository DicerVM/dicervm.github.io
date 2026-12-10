# YAML config reference

`dicer up` reads a YAML file, `dicer.yaml` by default. Unknown fields are logged as warnings and ignored.

Generate a config with `dicer new`:

```bash
dicer new vm > dicer.yaml
```

The argument is the host group's name. `dicer new --help` lists the options, and the output is checked with the same parser `dicer up` uses.

## Example

```yaml
config:
  host_groups:
  - name: vm
    count: 0
    vcpu: 2
    ram_gb: 4
    network:
      bridge: brvm0
      tap_prefix: vm
      gateway: 192.168.137.1/24
  ssh_keys:
  - ssh-ed25519 AAAA... user@host
  image: ghcr.io/dicervm/dicer-systemd:6.1-x86_64-latest
  hypervisor: firecracker
  shutdown_timeout: 90s
  api:
    port: 8080
    bind_address: 127.0.0.1
    auth:
      enabled: true
```

## Top-level fields

All fields live under `config:`.

| Field | Default | Description |
|---|---|---|
| `host_groups` | | List of host groups, see below. |
| `image` | | OCI image for VM root filesystems. A host group's `image` overrides it. |
| `kernel_image` | the root filesystem image | OCI image holding the kernel at `/boot/vmlinux`. |
| `kernel_file` | | Kernel file on the host. Overrides `kernel_image`. |
| `hypervisor` | `firecracker` | Only `firecracker` is accepted. |
| `graceful_shutdown` | `true` | Ask guests to shut down when the daemon stops or a VM is deleted. `false` stops them at once. |
| `shutdown_timeout` | `1m` | How long a guest may take to shut down before it is killed. A Go duration (`90s`, `2m`) or a number of seconds. |
| `suspend_on_shutdown` | `false` | When the daemon stops, suspend running persistent VMs to disk instead of stopping them, and restore them on the next start. `dicer up --suspend-on-shutdown` turns it on. See [Suspend VMs on shutdown](/docs/getting-started/daemon#suspend-vms-on-shutdown). |
| `ssh_keys` | | SSH public keys added to the default user of every VM. |
| `github_user` | | GitHub user whose public keys (`https://github.com/USER.keys`) are added to every VM. See [SSH access to VMs](/docs/reference/ssh#from-github). |
| `insecure_registry` | `false` | Registries to pull images from over HTTPS without certificate checks, or over plain HTTP: `true` for every registry, or a list of `host[:port]`. See [Build a custom image](/docs/tasks/custom-image). |
| `api` | | API listener, see below. |

## Host group fields

| Field | Default | Description |
|---|---|---|
| `name` | | Letters, digits and `-`. Prefix of VM hostnames (`vm-1`). Must be unique. |
| `count` | `1` | VMs the daemon creates at start-up, named `NAME-1` to `NAME-N`. `0` creates VMs only through the API. |
| `persistent` | `true` | Whether the `count` VMs keep their disks across daemon restarts. With `false` they are removed when they stop or the daemon exits, and created again at the next start. API-created VMs take `persistent` from the request. |
| `max_count` | `0` | Most VMs the group may hold. `0` means no limit. |
| `vcpu` (alias `cpus`) | `2` | vCPUs per VM, and the most a VM in the group can be given. |
| `ram_gb`, `ram_mb`, `ram_bytes` | 4 GiB | RAM per VM, and the most a VM can be given. `ram_bytes` wins over `ram_mb`, which wins over `ram_gb`. |
| `image` | top-level `image` | Image for this group. |
| `storage_size` | devmapper `base_image_size` | Root disk size, such as `25G` (units are powers of 1024). Cannot be below `base_image_size`. See [Disk size](/docs/storage/overview#disk-size). |
| `userdata` | | Script run as root on each VM's first boot. See [Userdata](/docs/tasks/userdata). |
| `userdata_file` | | File holding the userdata, read each time a VM is created. Overrides `userdata`. |
| `dns_servers` | `8.8.8.8`, `1.1.1.1` | DNS servers for the VMs. `dicer new --dns IP` (repeatable) sets them. |
| `network` | bridge mode | See below and [Networking](/docs/reference/networking). |
| `ca` | | CA certificates the VMs trust. See [Custom Certificate Authority](/docs/reference/ca-trust). |
| `proxy` | | Run the egress proxy for the group. See [Proxy](/docs/proxy/overview). |
| `suspend_on_shutdown` | top-level `suspend_on_shutdown` | Overrides the top-level setting for this group. |

Accepted for compatibility, with no effect:

- `storage`: only `devmapper` (or `image`, treated the same) is accepted. See [Storage](/docs/storage/overview).
- `gpu_count`: logged as unsupported.

## network

| Field | Modes | Description |
|---|---|---|
| `mode` | | `bridge` (default, also when empty), `isolated` or `macvtap`. |
| `bridge` | bridge | Bridge name. Default `brvm0`. At most 15 characters. |
| `tap_prefix` | all | Prefix of TAP device names, at most 14 characters. Default `vm`. |
| `gateway` | bridge, macvtap | Gateway with prefix length. Bridge mode: the host's address on the bridge, default `192.168.137.1/24`. Macvtap mode: the LAN router, required. |
| `range` | all | Addresses to allocate from, as `first-last` or a CIDR. In isolated mode, the block the VMs' /30s come from. |
| `addresses` | bridge, macvtap | A static list of addresses to allocate from. |
| `parent` | macvtap | Host interface to attach to. Default: the interface of the IPv4 default route. |
| `allow` | bridge, isolated | Destinations VMs may reach: CIDR or address, optionally with `:PORT`. Everything else is dropped. |
| `drop` | bridge, isolated | Destinations VMs may not reach, in the same format. |

Host groups on one host need distinct names, bridges, TAP prefixes and subnets.

## ca

| Field | Description |
|---|---|
| `generate` | `true`: create (or load) the group's own CA in `/var/lib/dicer/ca/GROUP/`. |
| `files` | PEM files whose certificates the VMs trust, absolute or relative to the directory `dicer up` runs in. |

## proxy

`proxy: {}` or `proxy: true` uses the defaults. A `proxy` block turns on `ca.generate`.

| Field | Default | Description |
|---|---|---|
| `bind` | `192.168.222.1` | Listen address, or `ADDRESS/PREFIX`. An address no interface has is put on a dummy interface while the daemon runs. Each group's proxy needs its own address. |
| `mode` | `strict` | `strict` or `audit`. |
| `http_port` | `3128` | `0` picks a free port. |
| `https_port` | `3129` | `0` picks a free port. |
| `deny_cidrs` | private and link-local ranges, and the host's own subnets | Ranges the proxy never connects to. |
| `sans` | | Extra names or addresses for the listener certificate. |
| `trace` | `false` | Log every stage of each connection. |

When `allow` or `drop` restrict traffic, the proxy's two ports are added to `allow` automatically.

## api

| Field | Default | Description |
|---|---|---|
| `port` | `8080` | TCP port. |
| `bind_address` | `127.0.0.1` | TCP address, or a Unix socket path. |
| `socket` | | Unix socket path. Takes precedence over `port` and `bind_address`. |
| `auth.enabled` | `true` | Require the bearer token on TCP. |

The token is created on first start in `/var/lib/dicer/auth/token`. Requests over a Unix socket are not authenticated; the socket's file permissions control access.

## Command-line flags of dicer up

| Flag | Default | Description |
|---|---|---|
| `--state-dir` | `/var/lib/dicer` | Token, state, CAs, secrets, snapshots and proxy data. |
| `--run-dir` | `/run/dicer` | Firecracker sockets and per-VM runtime files. |
| `--log-dir` | `/var/log/dicer` | VM console logs. |
| `--firecracker` | `firecracker` (`DICER_FIRECRACKER`) | Firecracker binary. |
| `--containerd` | `/run/containerd/containerd.sock` (`DICER_CONTAINERD`) | containerd socket. |
| `--log-level` | `info` (`DICER_LOG`, `RUST_LOG`) | Log filter. |
| `--force` | | Clean up VMMs, TAPs, bridges and firewall chains left by an unclean exit before starting. |
| `--runtime` | `firecracker` | `local` runs each "VM" as an in-process agent on the host, with no isolation, for development and tests. |
