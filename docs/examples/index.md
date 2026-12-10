# Examples

Complete setups built on DicerVM. Each one stands on its own.

They use the `dicer-systemd` image (Ubuntu 24.04), which does not include arkade, Docker or Node.js; the examples install what they need. Most use bridge networking, where VMs have NAT to the internet and the host reaches them at `192.168.137.x`. In isolated mode with egress dropped, route installs through the [egress proxy](/docs/proxy/overview).

## Sections

* **AI and agents**: [coding agents](/docs/examples/coding-agents) in VMs.
* **Containers and CI**: [Docker](/docs/examples/docker), [BuildKit](/docs/examples/buildkit), a [Jenkins](/docs/examples/jenkins) controller and [remote VS Code](/docs/examples/remote-vscode).
* **Home lab**: a [Pi-hole](/docs/examples/pihole-adblock) ad blocker.
* **Kubernetes**: [HA K3s](/docs/examples/ha-k3s) on one host and [K3s across machines](/docs/examples/multiple-machine-k3s).
* **OpenFaaS**: [OpenFaaS on K3s](/docs/examples/openfaas) and [OpenFaaS Edge](/docs/examples/openfaas-edge).

New to DicerVM? Start with the [walkthrough](/docs/getting-started/walkthrough).
