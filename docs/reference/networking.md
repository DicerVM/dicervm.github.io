# Networking

Firecracker gives each VM a virtio network device backed by a TAP device on the host. DicerVM sets up the TAP, addressing, NAT and filtering for each host group according to its `network` block. The guest's address, gateway and DNS come from the kernel's `ip=` argument, so there is no DHCP.

Modes:

- [Bridge](#bridge) (default): VMs share a Linux bridge per host group and can reach each other. The host reaches them by IP.
- [Isolated](#isolated): each VM has its own network namespace. VMs cannot reach each other.
- [Macvtap](#macvtap): VMs sit directly on a LAN, with addresses from the LAN's subnet.
- [No network](#no-network): a VM without a network device.

All modes can be combined with the [egress proxy](/docs/proxy/overview). `allow` and `drop` rules apply in bridge and isolated mode.

## Bridge

The daemon creates a bridge for the host group, gives it the `gateway` address, attaches each VM's TAP to it, and masquerades outgoing traffic.

```bash
dicer new vm --count 3 --cidr 192.168.137.0/24
```

```yaml
config:
  host_groups:
  - name: vm
    count: 3
    network:
      bridge: brvm0
      tap_prefix: vm
      gateway: 192.168.137.1/24
```

The first address of `--cidr` becomes the gateway; an address that is not the network address is used as the gateway itself. VMs get the following addresses in order.

To limit which addresses VMs get, use `range`:

```bash
dicer new vm --cidr 192.168.137.0/24 --range 192.168.137.20-192.168.137.80
```

or a static list:

```yaml
    network:
      bridge: brvm0
      tap_prefix: vm
      gateway: 192.168.137.1/24
      addresses:
      - 192.168.137.2
      - 192.168.137.3
```

`dicer vm add --ip ADDRESS` picks a specific free address.

### Reaching VMs from other machines

Other machines on the LAN need a route to the group's subnet through the DicerVM host. `dicer vm route` prints the commands:

```bash
dicer vm route dicer.yaml
dicer vm route dicer.yaml --os darwin --host-ip 192.168.1.10
```

Run them on the other machine, never on the DicerVM host itself. `--host-ip` is the DicerVM host's address as the other machine sees it; the default is the address of the interface with the default route.

## Isolated

Each VM's TAP lives in its own network namespace (`dicer-<tap>`), joined to the host by a veth pair. The host routes and filters the traffic and masquerades it on the way out. VMs cannot reach each other.

```bash
dicer new agents --net isolated --count 0
```

```yaml
    network:
      mode: isolated
      tap_prefix: agents
```

No addresses need to be configured. The group gets a /22 inside `169.254.0.0/16`, derived from its name, and each VM gets a /30 inside it. `--isolated-range` (`range` in the config) picks the block instead, for example when two groups' derived blocks collide:

```bash
dicer new agents --net isolated --isolated-range 169.254.100.0/22
```

There is no inbound access from the LAN. Use `dicer vm exec`, `dicer shell` and `dicer vm forward`, which go through the guest agent over vsock.

## Allow and drop rules

`network.allow` and `network.drop` limit where a group's VMs may connect. Each entry is a CIDR or an address, optionally with a destination port: `10.0.0.0/8`, `1.2.3.4`, `192.168.222.1:3128`, `10.0.0.0/8:443`. A port matches both TCP and UDP.

```yaml
    network:
      mode: isolated
      drop: ["0.0.0.0/0"]
      allow: ["192.168.222.1:3128", "192.168.222.1:3129"]
```

- With only `drop`, everything else is allowed.
- With `allow`, everything not allowed is dropped. DNS (port 53) to the group's `dns_servers` stays allowed unless a `drop` entry matches it first.
- Where entries overlap, the more specific one wins: a longer prefix beats a shorter one, and at the same prefix an entry with a port beats one without. At equal specificity `drop` wins.

So the example lets VMs reach only ports 3128 and 3129 of 192.168.222.1, and DNS is dropped too. `allow: [10.0.0.0/8]` with `drop: [10.1.0.0/16]` keeps 10.1.0.0/16 out.

A group with a `proxy` block gets the proxy's ports added to `allow` when the lists restrict traffic.

Per VM, `dicer vm add --allow RULE --drop RULE` (and `network.allow`/`network.drop` in the create request) replace the group's lists for that VM; an empty list in the API clears them. `dicer vm describe` shows the effective lists.

The rules are enforced in the `ip dicer` nftables table: in a `vm-<tap>` chain for forwarded traffic, and in `vm-<tap>-in` for traffic to the host's own addresses.

`dicer new` writes rules with `--allow` and `--drop`.

## Macvtap

`mode: macvtap` puts VMs directly on the LAN of a host interface, as separate machines on the same switch.

```bash
dicer new lan --net macvtap --parent eth1 --cidr 192.168.1.1/24
```

```yaml
    network:
      mode: macvtap
      parent: eth1
      gateway: 192.168.1.1/24
```

- `parent`: the host interface. Default: the interface of the IPv4 default route.
- `gateway`: the LAN router's address with the LAN's prefix length. Required.
- Addresses come from `range` or `addresses` when given, otherwise from the last 35 host addresses of the subnet (`.220` to `.254` in a /24). Keep that pool out of the router's DHCP range. `dicer vm add --ip` may pick any free address in the subnet.
- Each VM's MAC address is derived from its group and hostname, so it stays the same across restarts and can be used for reservations on the router.

Limitations:

- Addresses are static. DHCP from the LAN router is not supported.
- The host cannot reach the VMs over the network, and the VMs cannot reach the host's addresses on the parent interface. Linux does not pass frames between a macvlan device and its parent. `vm exec`, `cp`, `shell` and `forward` work, as they use vsock.
- VMs on the same parent can reach each other.
- There is no NAT, and `allow`/`drop` are not applied.

Firecracker can only attach to TAP devices, so each VM gets a TAP for Firecracker and a macvlan device (`dmv` plus eight hex digits) on the parent with the guest's MAC address. tc `mirred` redirects move frames between the two. This needs the `macvlan`, `sch_ingress`, `cls_u32` and `act_mirred` kernel modules.

## No network

```bash
dicer vm add vm --network none --wait
```

The VM has no network device, address or TAP. It cannot reach the Internet, the LAN or the proxy. `dicer vm exec`, `shell`, `cp`, health checks and forwarding to services inside the VM still work over vsock.

`--network none` is a per-VM option of `dicer vm add` and `dicer vm fork`. Leaving `--network` out uses the host group's networking.

## DNS

VMs use the group's `dns_servers`, by default `8.8.8.8` and `1.1.1.1`.

## Cleaning up after a crash

Bridges, TAPs, namespaces and nftables chains are removed when the daemon exits cleanly. After a crash, `sudo dicer up --force` removes what the previous run left behind before starting.
