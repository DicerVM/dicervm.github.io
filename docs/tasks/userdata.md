# Userdata

Userdata is a shell script that customises a VM on its first boot: installing packages, configuring services, adding users. To bake the same changes into an image instead, see [Build a custom image](/docs/tasks/custom-image).

## How it runs

The guest agent runs userdata at boot, after it has applied the hostname, DNS, SSH keys, CA certificates and secrets:

- as root, with `/bin/bash` (or `/bin/sh` when bash is missing), from `/`,
- with a minimal environment: `PATH`, `HOME=/root`, `USER=root`, `LANG=C.UTF-8`, and `TARGET_USER` set to the guest's default user (`ubuntu`),
- with stdout and stderr appended to `/var/log/dicer-userdata.log` in the VM.

It runs once per VM. The agent records the exit code and does not run the same script again on later boots. The guest agent is ready for commands before userdata finishes.

## In the config file

```yaml
config:
  host_groups:
  - name: agent
    userdata: |
      curl -fsSL https://get.docker.com | sh
      usermod -aG docker "$TARGET_USER"
```

Or from a file, relative to the directory `dicer up` runs in:

```yaml
config:
  host_groups:
  - name: agent
    userdata_file: ./userdata.sh
```

The file is read each time a VM is created. `dicer new --userdata-file ./userdata.sh` copies the file's contents into the generated config as `userdata`.

## Per VM, with the CLI

```bash
dicer vm add agent --userdata-file ./userdata.sh --wait-userdata
```

`--userdata` takes the script inline. `--wait-userdata` returns once the script has finished. Userdata given on the command line replaces the host group's.

To wait for a VM that is already starting:

```bash
dicer ready agent-1 --userdata
```

`dicer vm health agent-1` shows whether userdata has run and its exit code.

## Per VM, with the API

```bash
TOKEN=$(sudo cat /var/lib/dicer/auth/token)

curl -sf -H "Authorization: Bearer $TOKEN" \
  "http://127.0.0.1:8080/hostgroup/agent/nodes?wait=userdata&timeout=5m" \
  -d "{\"userdata\": $(jq -Rs . < userdata.sh)}"
```

With `wait=userdata` the request returns once userdata has finished. If `timeout` passes first, the API returns 408 and deletes the VM.
