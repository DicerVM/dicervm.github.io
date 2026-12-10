# Highly available Kubernetes with K3s

This example sets up a three-node K3s cluster with [K3sup Pro](https://k3sup.dev) from your workstation. An optional load balancer on the DicerVM host spreads API, HTTP and HTTPS traffic across the nodes.

For a single node, use `--count 1`.

Create `k3s-ha.yaml`:

```bash
dicer new k3s \
  --cpu 2 \
  --ram 4 \
  --count 3 \
  --cidr 192.168.137.0/24 \
  > k3s-ha.yaml
sudo dicer up k3s-ha.yaml
```

`dicer new` adds your `~/.ssh/*.pub` keys, which K3sup uses to log in as `ubuntu`. The VMs get these addresses:

* `192.168.137.2`
* `192.168.137.3`
* `192.168.137.4`

## Setup Kubernetes with K3sup Pro

Download K3sup Pro:

```bash
curl -sSL https://get.k3sup.dev | PRO=true sudo -E sh
```

On the DicerVM host, save the VM list from the API:

```bash
curl -sSf -H "Authorization: Bearer $(sudo cat /var/lib/dicer/auth/token)" \
  http://127.0.0.1:8080/nodes > devices.json
```

Copy `devices.json` to your workstation. If the workstation is another machine, add a route to the VMs' subnet through the DicerVM host; `dicer vm route k3s-ha.yaml` prints the command.

Create a plan. `--traefik=false` leaves out Traefik, for example to install another ingress controller:

```bash
k3sup-pro plan --help

k3sup-pro plan --traefik=false --user ubuntu
```

Review `plan.yaml`, then run `k3sup-pro apply`. It installs the first server, then the other two in parallel. Merge the kubeconfig:

```bash
mkdir -p ~/.kube
cp ~/.kube/config ~/.kube/config.bak || true

k3sup-pro get-config \
 --local-path ~/.kube/config \
 --merge \
 --context dicer-k3s-ha
```

Switch to it with `kubectl config use-context dicer-k3s-ha`.

## Load balancer

[mixctl](https://github.com/inlets/mixctl) is a TCP load balancer. Install it on the DicerVM host, for example with `arkade get mixctl`.

Create a config named `k3s.yaml`:

```yaml
version: 0.1

rules:
- name: k3s-api
  from: 127.0.0.1:6443
  to:
    - 192.168.137.2:6443
    - 192.168.137.3:6443
    - 192.168.137.4:6443

- name: k3s-http
  from: 127.0.0.1:80
  to:
    - 192.168.137.2:80
    - 192.168.137.3:80
    - 192.168.137.4:80

- name: k3s-tls
  from: 127.0.0.1:443
  to:
    - 192.168.137.2:443
    - 192.168.137.3:443
    - 192.168.137.4:443
```

Then run `mixctl ./k3s.yaml`

Add the DicerVM host's address to the API server certificate, here `192.168.1.100`:

```bash
k3sup-pro plan --tls-san 192.168.1.100 \
  --update

k3sup-pro apply
```

In `~/.kube/config`, replace `192.168.137.2:6443` with `192.168.1.100:6443`. `kubectl` then goes through mixctl to all three servers.
