<!-- TODO: rewrite for DicerVM -->

# How to run DicerVM as a Daemon

The term "daemon" is a well established phrase from UNIX meaning a process that runs in the background. Daemons are usually managed by an init system which can monitor and restart them.

Do you need to run DicerVM as a systemd service right off the bat? It depends.

> You may not need a systemd service if you're still in the development and testing phase.
> It's easier and more convenient to start running DicerVM in a `tmux`. You can attach and detach as you like, and it'll stay running in the background. A permanent service comes in useful when you need to run DicerVM on boot-up and to ensure it gets restarted if it crashes for any reason. Learn how [Alex uses tmux to run processes in the background](https://www.youtube.com/watch?v=kOWlpUiYNlg).

Not only can we monitor DicerVM's logs via `journalctl`, but we can manage it with standard `systemctl` commands.

You can run one or many DicerVM daemons in this way, just make sure the host group CIDRs do not overlap, and that the API binds to a different UNIX socket or a different TCP port.

## Install DicerVM as a systemd service

Let's say you wanted to create a service for a hostgroup named "vm":

```bash
mkdir -p ~/vm/
cd ~/vm/
dicer new vm > ./dicer.yaml
```

To listen on a UNIX port instead, use `dicer new vm --api-auth=false --api-bind ./dicer.sock > ./dicer.yaml`.

Install and start the service:

```bash
sudo dicer service generate --install \
  --name dicer \
  ./dicer.yaml
```

The `--install` flag creates `/etc/systemd/system/dicer.service`, enables it, and starts it. It will not overwrite an existing unit unless you pass `--force`.

By default, the generated unit runs DicerVM as `root` and uses the current directory as its working directory unless you pass `--working-directory`.

The license file defaults to the invoking user's `~/.dicer/LICENSE`. If you pass `--user`, DicerVM resolves that user's license instead. Pass `--license-file` to use a specific path.

If you need the service process to run as another user, pass `--user`:

```bash
sudo dicer service generate --install \
  --name dicer \
  --user alex \
  ./dicer.yaml
```

When using a non-root service user, the generated unit runs DicerVM through `sudo`, so make sure the user has passwordless sudo permission to run DicerVM.

Run `visudo`, then add this line to the end of the file, replacing `alex` with your username:

```
alex ALL=(ALL) NOPASSWD: ALL
```

Or you could be more specific and only allow `dicer` to elevate to sudo for your user:

```bash
export USER=alex

echo "$USER ALL=(ALL) NOPASSWD: /usr/local/bin/dicer" | sudo tee /etc/sudoers.d/$USER-dicer
```

Assuming you went for the UNIX socket option, you could run i.e.

```bash
sudo dicer --url ~/vm/dicer.sock vm list
HOSTNAME                  IP              RAM          CPUS     STATUS     CREATED              TAGS                
--------                  --              ---          ----     ------     -------              -----               
vm-1                      192.168.137.2   4GiB         2        Running    2026-02-27 16:30:53      
```

For the TCP option (with the default port of 8080), you'd run:

```bash
dicer vm list
HOSTNAME                  IP              RAM          CPUS     STATUS     CREATED              TAGS                
--------                  --              ---          ----     ------     -------              -----               
vm-1                      192.168.137.2   4GiB         2        Running    2026-02-27 16:30:53      
```

To view the logs for the service run:

```bash
# Page through all logs
sudo journalctl -f --output=cat -u dicer

# Page through all logs
sudo journalctl --output=cat -u dicer

# View all logs since today/yesterday
sudo journalctl --output=cat --since today -u dicer
sudo journalctl --output=cat --since yesterday -u dicer
```

To stop the service run `sudo systemctl stop dicer`, and to prevent it loading on start-up run: `sudo systemctl disable dicer`.

You can create multiple DicerVM services to run different sets of VMs or configurations on the same host.

## Preserve VM state across host reboots

If you use the Firecracker hypervisor, you can add `--suspend-on-shutdown` to `dicer service generate` so that DicerVM suspends running VMs to disk when the daemon is stopped. On the next daemon start, DicerVM automatically restores the VMs that were suspended by the shutdown path.

This is useful for planned host maintenance, such as upgrading the host kernel and rebooting without losing in-memory VM state, long-running shell sessions, or background processes inside the VM.

To enable it, pass `--suspend-on-shutdown` when installing the service:

```bash
sudo dicer service generate --install \
  --name dicer \
  --suspend-on-shutdown \
  ./dicer.yaml
```

The generated unit defaults `TimeoutStopSec` to `120` seconds. Increase it with `--timeout-stop-sec` if your VMs need more time to suspend.

If suspend fails, DicerVM falls back to its normal graceful or forceful shutdown behavior.

## Generate a systemd unit

You can also generate the systemd unit without installing it. This is useful if you want to pipe it into another command, save it to a file, or inspect it before installing:

```bash
dicer service generate \
  --name dicer \
  ./dicer.yaml
```

To generate a unit for a non-root service user:

```bash
dicer service generate \
  --name dicer \
  --user alex \
  ./dicer.yaml
```
