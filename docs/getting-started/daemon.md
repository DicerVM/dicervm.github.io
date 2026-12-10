# Running in the background

While trying DicerVM out, running `sudo dicer up` in a terminal, or inside `tmux` or `screen`, is enough. A systemd service starts the daemon at boot, restarts it when it fails, and sends its logs to the journal.

## Install a systemd service

Create a config, then generate and install the unit from the same directory:

```bash
mkdir -p ~/vm
cd ~/vm
dicer new vm > dicer.yaml

sudo dicer service generate --install dicer.yaml
```

`--install` writes `/etc/systemd/system/dicer.service`, reloads systemd, and enables and starts the service. An existing unit is only replaced with `--force`.

The unit:

- runs `dicer up` with the absolute paths of the binary and the config,
- runs as root, with the current directory as its working directory,
- starts after `network-online.target` and `containerd.service`, and after and requiring `dicer-thinpool.service` when that unit exists (installed by `scripts/setup-devmapper.sh --service`),
- restarts on failure,
- uses `KillMode=mixed` and `TimeoutStopSec=120`, so the daemon can shut its VMs down before systemd kills what is left.

Options:

- `--name NAME`: unit name (default `dicer`).
- `--user USER`: run as another user, through `sudo -E`. The user needs passwordless sudo for `dicer`.
- `--working-directory DIR`: working directory of the service.
- `--timeout-stop-sec N`: how long systemd waits for the daemon to stop. The daemon stops all VMs at the same time, each with up to the config's `shutdown_timeout` (default 1m), so keep this a little above `shutdown_timeout`.
- `--suspend-on-shutdown`: suspend VMs to disk when the service stops and restore them when it starts. See below.
- Arguments after `--` are added to `dicer up`, for example `-- --force` to clean up after an unclean exit on every start.

Without `--install`, the unit is printed to stdout so you can review it or save it yourself:

```bash
dicer service generate dicer.yaml
```

For a non-root `--user`, allow it to run `dicer` through sudo without a password:

```bash
echo "alex ALL=(ALL) NOPASSWD: /usr/local/bin/dicer" | sudo tee /etc/sudoers.d/alex-dicer
```

## Suspend VMs on shutdown

By default, stopping the daemon shuts down every VM, and persistent VMs boot again from their disks on the next start. With `--suspend-on-shutdown`, the daemon instead snapshots each running persistent VM's memory and devices to disk, and the next start restores it. Processes, open shells and files in tmpfs survive a daemon restart, a DicerVM upgrade or a host reboot.

```bash
sudo dicer service generate --install --suspend-on-shutdown dicer.yaml
```

This adds `--suspend-on-shutdown` to the unit's `dicer up` command. Setting `suspend_on_shutdown: true` in the config does the same, and a host group can override it with its own `suspend_on_shutdown`.

- Paused VMs are suspended too, and come back paused.
- Ephemeral VMs are stopped and removed, as without the option.
- After a restore the daemon sets the guest clock to the host's through the guest agent.
- The snapshots go to `/var/lib/dicer/snapshots/HOSTNAME/` and hold the VM's whole memory, so the state directory needs room for the RAM of every running VM.
- VMs are suspended in parallel within the config's `shutdown_timeout` (default 1m). A VM whose snapshot fails is shut down the usual way, and boots from its disk on the next start; so does one whose snapshot cannot be restored.
- `TimeoutStopSec` must be longer than `shutdown_timeout`, or systemd kills the VMs before their snapshots are written. Raise both with `--timeout-stop-sec` and `shutdown_timeout` when VMs have a lot of RAM or the disk is slow.
- Network interfaces are re-created on restore, so TCP connections the guest had open to other hosts break.

## Logs and control

```bash
sudo journalctl -u dicer -f
sudo journalctl -u dicer --since today
sudo systemctl stop dicer
sudo systemctl disable dicer
```

`--log-level` (or `DICER_LOG`, then `RUST_LOG`) sets the log filter, for example `-- --log-level debug` when generating the unit. See [Logs and monitoring](/docs/tasks/monitoring).

## Serving the API on a Unix socket

```bash
dicer new vm --socket /run/dicer.sock > dicer.yaml
```

Authentication is off by default for a Unix socket; access is controlled by the socket file's permissions. Point the client at it:

```bash
sudo dicer --url /run/dicer.sock vm list
```

## More than one daemon

Several daemons can run on one host, each with its own service. Each needs:

- host groups whose names, bridges and subnets do not overlap with the other daemons',
- its own API port or socket,
- its own state, run and log directories, since the defaults (`/var/lib/dicer`, `/run/dicer`, `/var/log/dicer`) would be shared.

```bash
sudo dicer service generate --install --name dicer2 dicer2.yaml -- \
  --state-dir /var/lib/dicer2 --run-dir /run/dicer2 --log-dir /var/log/dicer2
```

The token of the second daemon is then in `/var/lib/dicer2/auth/token`.
