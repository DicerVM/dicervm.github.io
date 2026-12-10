# Walkthrough

This guide starts the DicerVM daemon, launches a VM by name and works inside it.

Each VM is a Linux machine with its own kernel and systemd, so Docker, Kubernetes and other server software run as they would on any host.

## Before you start

[Install DicerVM](/docs/getting-started/install): build the `dicer` binary, install Firecracker and set up containerd with the devmapper thin pool.

::: tip The short version
In one terminal, create a config and start the daemon:

```bash
mkdir -p ~/dicer && cd ~/dicer
dicer new vm --count 0 > dicer.yaml
sudo dicer up
```

In a second terminal, launch a VM and open a shell in it:

```bash
sudo dicer vm add vm --name dev --wait
sudo dicer shell dev
```
:::

The examples below leave out `sudo` on client commands. Add it, or set `DICER_TOKEN_FILE` as described in [Running dicer commands without sudo](/docs/getting-started/install#running-dicer-commands-without-sudo).

## How DicerVM is organised

DicerVM runs as a daemon on the host. Its default config file is `dicer.yaml` in the current directory; `dicer up` also takes a path.

The config defines one or more **host groups**. A host group is a template for VMs: the vCPUs, RAM, network range and OS image to use.

With `count: 0` the daemon starts with no VMs and you add them by name with `dicer vm add`. This is how sandboxes, coding agents and dev environments use DicerVM, and what this guide uses.

With a higher `count`, the daemon creates that many VMs (`vm-1`, `vm-2`, ...) when it starts and keeps them across restarts. That suits services that should always run, such as the nodes of a cluster.

## 1. Create a config

The first argument to `dicer new` is the host group's name:

```bash
mkdir -p ~/dicer
cd ~/dicer
dicer new vm --count 0 > dicer.yaml
```

The name is used:

- as the prefix of each VM's hostname (`vm-1`, `vm-2`),
- when launching a VM into the group (`dicer vm add vm`),
- in the names of the group's bridge and TAP devices.

`dicer new` adds the public keys in `~/.ssh/*.pub` to the config; pass `--find-ssh-keys=false` to leave them out. Without keys the result looks like this:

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
  image: ghcr.io/dicervm/dicer-systemd:6.1-x86_64-latest
  hypervisor: firecracker
  api:
    port: 8080
    bind_address: 127.0.0.1
    auth:
      enabled: true
```

- `count: 0`: no VMs at start-up.
- `vcpu`, `ram_gb`: the default size of each VM, and the most any VM in the group can be given.
- `network`: VMs join the Linux bridge `brvm0` and get addresses from `192.168.137.0/24`, with NAT to the outside.
- `image`: Ubuntu 24.04 with systemd and the guest agent. Each VM's disk is a devmapper thin snapshot of it.
- `api`: the REST API used by the `dicer` CLI, protected by the token in `/var/lib/dicer/auth/token`.

`dicer new --help` lists every option, and the [config reference](/docs/reference/config) covers every field.

## 2. Start the daemon

The daemon needs root for KVM, devmapper and networking. Run it in the foreground:

```bash
cd ~/dicer
sudo dicer up
```

The image is pulled into containerd on the first start. The API token is written to `/var/lib/dicer/auth/token` on the first start too.

Leave it running and open a second terminal. `Ctrl+C` stops the daemon and the VMs.

To run it as a systemd service instead:

```bash
cd ~/dicer
sudo dicer service generate --install dicer.yaml
```

This installs and starts a unit named `dicer` that runs `dicer up` with the absolute path of the config. Follow its logs with `journalctl -u dicer -f`. See [Running in the background](/docs/getting-started/daemon).

## 3. Launch a VM by name

```bash
dicer vm add vm --name dev --wait
```

```
Hostname: vm-1
IP:       192.168.137.2
```

- `vm` is the host group. It can be left out when the daemon has only one.
- `--name dev` sets a friendly name, stored as the tag `name=dev`. Every command that takes a VM accepts the hostname or the name.
- `--wait` returns once the guest agent is up. Without it, `dicer vm add` returns as soon as the VM is created; `dicer ready dev` waits afterwards.

List the VMs:

```bash
dicer ls
```

```
AGE  NAME  HOSTNAME  STATUS   IP             RAM   CPU  PERSIST  TAGS
5s   dev   vm-1      Running  192.168.137.2  4GiB  2    yes
```

`--tag key=value` attaches your own metadata, and `dicer ls --tag key=value` filters on it.

## 4. Work inside the VM

Open a shell:

```bash
dicer shell dev
```

You are logged in as `ubuntu`, which has passwordless `sudo`. The shell runs over the guest agent, so no SSH keys or routes are needed. `exit` or `Ctrl+]` leaves it.

Run a command:

```bash
dicer vm exec dev -- "uname -a && df -h /"
```

The command runs through `/bin/bash -lc`, and `dicer vm exec` exits with its exit code. `--uid 0` runs it as root.

Copy files in and out:

```bash
dicer cp ./notes.txt dev:~/notes.txt
dicer cp -r ./project dev:~/project
dicer cp dev:~/notes.txt ./notes.txt
```

Install a web server:

```bash
dicer vm exec dev -- "sudo apt-get update -qq && sudo apt-get install -y nginx"
```

In bridge mode the VM's address is reachable from the host:

```bash
curl -s http://192.168.137.2 | head -n 4
```

Or forward a local port to it:

```bash
dicer vm forward dev -L 3000:127.0.0.1:80
```

Then open `http://127.0.0.1:3000`. The forward runs until `Ctrl+C`. Pick a local port other than 8080, which the API uses.

## 5. Launch more, and clean up

A VM can be smaller than the host group's `vcpu` and `ram_gb`, but not bigger:

```bash
dicer vm add vm --name build --cpus 1 --ram-gb 2
```

`--rm` creates a VM that is deleted when it stops.

Show the end of a VM's serial console log, then delete the VM:

```bash
dicer vm logs build --lines 20
dicer vm delete build
```

VMs created with `dicer vm add` are persistent unless `--rm` is given: when the daemon stops and starts again, `dev` is booted again with its disk intact.

When the daemon stops, it asks each VM to shut down and gives it up to `shutdown_timeout` (default 1m) before killing it. For throwaway sandboxes, `dicer new --graceful-shutdown=false` writes a config that stops VMs at once.

## Agent skills

[DicerVM/agent-skills](https://github.com/DicerVM/agent-skills) teaches coding agents to launch and use DicerVM VMs with the same commands. In Claude Code:

```
/plugin marketplace add DicerVM/agent-skills
/plugin install use-dicer@dicer
```

See [Give your agent its own computer](/docs/getting-started/agent-computer), or [Sandbox your agent in a microVM](/docs/getting-started/agent-sandbox) to run the agent itself inside a VM.

## Optional: SSH into VMs

`dicer shell`, `exec`, `cp` and `forward` do not use SSH. For tools that expect SSH, such as `rsync` or VS Code Remote SSH, the image runs an OpenSSH server. Add keys with one of these `dicer new` flags:

- `--find-ssh-keys` (on by default): the public keys in `~/.ssh/*.pub`
- `--ssh-key KEY`: a key, or a path to a `.pub` file
- `--github USER`: the keys of a GitHub user, fetched when each VM is created

They are written to the config as `ssh_keys` and `github_user`. From the host:

```bash
ssh ubuntu@192.168.137.2
```

To reach VMs from another machine on the LAN, `dicer vm route ./dicer.yaml` prints the route commands to run on that machine. Never run them on the DicerVM host itself. See [SSH access to VMs](/docs/reference/ssh).

## Optional: use DicerVM from another machine

The `dicer` CLI is a client for the REST API, which listens on `127.0.0.1:8080` by default. The client does not support `https` URLs yet, so to use it from another machine, reach the API through a tunnel, for example SSH port forwarding:

```bash
ssh -L 8080:127.0.0.1:8080 user@dicer-host
```

Then, on the other machine, with a copy of the token:

```bash
export DICER_URL=http://127.0.0.1:8080
export DICER_TOKEN_FILE=~/.config/dicer/token
dicer ls
```

## Troubleshooting

- `permission denied` reading `/var/lib/dicer/auth/token`: run the client with `sudo`, or copy the token and set `DICER_TOKEN_FILE`.
- An error that the request exceeds the host group's limits: `--cpus` and `--ram-gb` cannot exceed the group's `vcpu` and `ram_gb`. Raise them in `dicer.yaml` and restart the daemon.
- The daemon fails to start after a crash or `kill -9`, because of a leftover bridge, TAP device or Firecracker process: start it with `sudo dicer up --force`.
- Your LAN already uses `192.168.137.0/24`: generate the config with another subnet, for example `--cidr 192.168.140.0/24`.
- `connection refused` from the CLI: the daemon is not running. Check its terminal, or `systemctl status dicer`.

See [Troubleshooting](/docs/reference/troubleshooting) for more.

## Next steps

- [Customise VMs with userdata](/docs/tasks/userdata)
- [Execute commands in a VM](/docs/tasks/execute-commands)
- [Networking](/docs/reference/networking)
