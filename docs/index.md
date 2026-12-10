# Introduction to DicerVM

DicerVM runs Firecracker microVMs on Linux. Each VM has its own kernel, systemd and root filesystem, and boots from an OCI image stored in containerd's devmapper snapshotter.

DicerVM is open source under the MPL-2.0 license. Its HTTP API follows the SlicerVM API, so the SlicerVM Go and TypeScript SDKs work as clients.

## Components

- `dicer`: one binary that is both the daemon (`dicer up`) and the command-line client for its REST API.
- `dicer-agent`: the guest agent in each VM. The daemon talks to it over vsock for command execution, file copies, shells, port forwarding, secrets and shutdowns, so none of these need SSH or a network route to the VM.
- The egress proxy: run by the daemon for host groups that ask for it. It filters VM traffic by host and injects credentials, so secrets stay on the host. See [Proxy](/docs/proxy/overview).

## How it is organised

The daemon reads a YAML config, `dicer.yaml` by default. The config defines one or more **host groups**. A host group is a template for VMs: vCPUs, RAM, network range and image. Host groups are defined in the config only; the API cannot create them.

VMs are used in two ways, through the same CLI, API and SDKs:

- **Sandboxes**: short-lived VMs created on demand through the API or CLI. Their host group has `count: 0`, so no VMs start with the daemon.
- **Services**: long-running VMs. With `count: 1` or higher, the daemon starts that many VMs in the group every time it starts.

## Requirements

- Linux with KVM (`/dev/kvm`), on bare metal or with nested virtualisation.
- Firecracker v1.10 or newer.
- containerd 2.x with a devmapper thin pool.
- Root, to run the daemon.

Firecracker is the only hypervisor and devmapper is the only storage backend. There is no macOS version.

## Next steps

- [Install DicerVM](/docs/getting-started/install)
- [Walkthrough](/docs/getting-started/walkthrough): start the daemon and launch a VM
- [Platform](/docs/platform/overview): build on the REST API and SDKs
