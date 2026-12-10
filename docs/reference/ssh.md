# SSH access to VMs

`dicer shell`, `dicer vm exec`, `dicer cp` and `dicer vm forward` go through the API and the guest agent, and do not need SSH. SSH is useful for tools that expect it, such as `rsync`, `scp` or VS Code Remote SSH.

The `dicer-systemd` image runs an OpenSSH server. The client needs a route to the VM: from the host in bridge mode, or from another machine with the routes printed by `dicer vm route`. See [Networking](/docs/reference/networking).

```bash
ssh ubuntu@192.168.137.2
```

## Adding keys

Keys go into `~/.ssh/authorized_keys` of the default user at boot.

For every VM, in the config:

```yaml
config:
  ssh_keys:
  - ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIB3... user@host
  - ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQC3... user@host
```

`dicer new` adds the keys in `~/.ssh/*.pub` by default (`--find-ssh-keys=false` turns that off), and `--ssh-key KEY` adds a key or a `.pub` file.

For one VM, in addition to the config's keys:

```bash
dicer vm add vm --ssh-key "$(cat ~/.ssh/id_ed25519.pub)"
```

The API takes the same list as `ssh_keys` in the create request.

Importing keys from a GitHub profile (`github_user` in the config, `--import-user` on `dicer vm add`) is accepted but not implemented yet; list the keys in `ssh_keys` instead.

## With userdata

Userdata can also install keys. It runs as root, with `TARGET_USER` set to the default user:

```yaml
config:
  host_groups:
  - name: vm
    userdata: |
      home=$(getent passwd "$TARGET_USER" | cut -d: -f6)
      mkdir -p "$home/.ssh"
      echo "ssh-ed25519 AAAA... user@host" >> "$home/.ssh/authorized_keys"
      chmod 700 "$home/.ssh" && chmod 600 "$home/.ssh/authorized_keys"
      chown -R "$TARGET_USER:" "$home/.ssh"
```
