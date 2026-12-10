# Multiple machine Kubernetes

This example spreads one K3s cluster over VMs on two DicerVM hosts, for example to mix x86_64 and arm64 nodes, or to build a cluster larger than one machine holds.

Each host's VMs get their own subnet, and routes between the hosts connect them. The same approach works for any networked service.

## Install DicerVM on each machine

Follow the [installation instructions](/docs/getting-started/install) on each machine.

## Create a YAML file for each machine

Give each machine its own subnet and host group name, so addresses and hostnames do not clash. Machine A:

```bash
dicer new k3s-a \
  --cpu 2 \
  --ram 4 \
  --count 3 \
  --cidr 192.168.137.0/24 \
  > k3s-a.yaml
```

Machine B:

```bash
dicer new k3s-b \
  --cpu 2 \
  --ram 4 \
  --count 3 \
  --cidr 192.168.138.0/24 \
  > k3s-b.yaml
```

## Start DicerVM on each machine

On each respective machine run:

```bash
sudo dicer up ./k3s-a.yaml
```

```bash
sudo dicer up ./k3s-b.yaml
```

## Enable routing between the machines and VMs

`dicer vm route CONFIG` prints the `ip route add` command that sends the config's subnet through this host. Print it on each machine:

```bash
# on machine A
dicer vm route k3s-a.yaml

# on machine B
dicer vm route k3s-b.yaml
```

Run A's output on machine B and on your workstation, and B's output on machine A and on your workstation. Never run a machine's own route on itself. `--host-ip` sets the host address when the default (the interface with the default route) is not the one the other machines reach.

## Install Kubernetes with K3sup Pro

On each host run the following:

```bash
# on machine A
curl -sSf -H "Authorization: Bearer $(sudo cat /var/lib/dicer/auth/token)" \
  http://127.0.0.1:8080/nodes > devices-a.json

# on machine B
curl -sSf -H "Authorization: Bearer $(sudo cat /var/lib/dicer/auth/token)" \
  http://127.0.0.1:8080/nodes > devices-b.json
```

Copy the two JSON files to your own workstation.

[K3sup Pro](https://k3sup.dev) takes several devices files: servers come from the first, and the rest are installed as agents in parallel.

```bash
curl -sSL https://get.k3sup.dev | PRO=true sudo -E sh
```

```bash
k3sup-pro plan --user ubuntu \
  --devices ./devices-a.json \
  --devices ./devices-b.json \
  --servers 3 \
  --traefik=false
```

Then apply `plan.yaml`:

```bash
k3sup-pro apply
```

Merge the kubeconfig:

```bash
mkdir -p ~/.kube
cp ~/.kube/config ~/.kube/config.bak || true

k3sup-pro get-config \
    --local-path ~/.kube/config \
    --merge \
    --context dicer-multi
```

Switch to it with `kubectl config use-context dicer-multi`. With mixed architectures, the nodes' labels show which is which:

```bash
kubectl get nodes --show-labels
```

Use a `nodeSelector` or affinity rules to place workloads.
