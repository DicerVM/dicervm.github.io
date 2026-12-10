# Remote Docker builds

[BuildKit](https://docs.docker.com/build/buildkit/) is the build backend behind `docker buildx`. This example runs BuildKit in a VM, so a developer can build images on a faster machine or another architecture, with the builds kept out of the host.

The steps:

- install BuildKit with a userdata script on first boot
- connect Docker buildx to it, either through a socket forwarded with `dicer vm forward` or over SSH

## BuildKit installation script

Create `buildkit.sh`. It installs BuildKit, adds a `buildkit` group and runs `buildkitd` as a systemd service:

```bash
#!/usr/bin/env bash
set -euxo pipefail

# arkade is not in the dicer-systemd image
curl -SLs https://get.arkade.dev | sh

# Install buildkit
arkade system install buildkitd

# Add a buildkit group
sudo groupadd buildkit

# Add ubuntu user to buildkit group
sudo usermod -aG buildkit ubuntu

# Systemd service for buidlkit (daemonized under systemd)
cat <<'EOF' | sudo tee /etc/systemd/system/buildkitd.service > /dev/null
[Unit]
Description=BuildKit Daemon
After=network.target

[Service]
Type=simple
ExecStart=/usr/local/bin/buildkitd --addr unix:///run/buildkit/buildkitd.sock --group buildkit
Restart=always
User=root

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now buildkitd
```

## VM configuration

Use `dicer new` to generate a configuration file:

```bash
dicer new buildkit \
  --userdata-file buildkit.sh \
  > buildkit.yaml
```

If you plan to connect to buildkit over SSH, use the `--ssh-key` or `--github` flags to add SSH keys. SSH is not needed when the socket is forwarded with `dicer vm forward`.

For faster builds, raise the VM's resources in `buildkit.yaml`:

```yaml
    vcpu: 4
    ram_gb: 8
```

## Start the VM

Start the VM with the following command:

```bash
sudo dicer up ./buildkit.yaml
```

## Configure Docker buildx

For more information about Docker builders, see the [Docker builders documentation](https://docs.docker.com/build/builders/).

### Option 1: Forward the BuildKit Unix socket

Forward the BuildKit Unix socket from the VM to a local Unix socket:

```bash
dicer vm forward buildkit-1 \
  -L ./buildkitd.sock:/run/buildkit/buildkitd.sock
```

Point buildx to the forwarded socket with a `unix://` URL (the `driver-opt` value is passed directly to buildx):

```bash
docker buildx create \
  --name dicer \
  --driver remote \
  unix://$(pwd)/buildkitd.sock
```

### Option 2: Connect over SSH

#### Add VM to known hosts

First, add the VM to your SSH known hosts to avoid connection issues:

```bash
# Replace with your actual VM IP if different
ssh-keyscan 192.168.137.2 >> ~/.ssh/known_hosts
```

#### Create the remote builder

Create a new buildx builder instance that connects to your VM:

```bash
# Create a new builder named 'dicer' using the remote driver
docker buildx create \
  --name dicer \
  --driver remote \
  ssh://ubuntu@192.168.137.2
```

### Verify the builder

After configuring either option above, check that your new builder is available and working:

```bash
# List available builders
docker buildx ls

# Inspect the dicer builder for detailed information
docker buildx inspect dicer
```

When buildx can successfully connect to the builder, the status should show as `running`:

```
dicer          remote
 \_ dicer0       \_ ssh://ubuntu@192.168.137.2    running   v0.24.0    linux/amd64 (+3), linux/386
```

The `inspect` command will show additional details about supported platforms, driver configuration, and connection status.

## Use the remote builder

Builds with `--builder dicer` run in the VM.

Create a simple Dockerfile:

```dockerfile
FROM alpine:3.19

CMD ["echo", "Hello, BuildKit!"]
```

Build a container using your remote BuildKit instance:

```bash
# Build and tag an image using the remote builder
docker buildx build \
  --builder dicer \
  -t hello-buildkit \
  .
```

You can also set the remote builder as your default to avoid specifying `--builder` on every command:

```bash
docker buildx use dicer
```

## Troubleshooting

If you're having trouble connecting to the remote builder:

1. **Check VM status**: Ensure the VM is running and BuildKit service is active
   ```bash
   # Open a shell in the VM and check service status
   dicer vm shell buildkit-1
   sudo systemctl status buildkitd
   ```

2. **Check BuildKit socket**: Verify the socket is accessible
   ```bash
   dicer vm exec buildkit-1 -- "sudo -u ubuntu -g buildkit buildctl --addr unix:///run/buildkit/buildkitd.sock debug info"
   ```

3. **Check SSH** (option 2 only):
   ```bash
   ssh ubuntu@192.168.137.2 "echo 'SSH connection successful'"
   ```

## Further thoughts

Possible extensions:

- **TCP connection**: Run BuildKit over TCP with mTLS in the VM to avoid SSH key management
- **Ephemeral VMs**: Use the [DicerVM REST API](/docs/reference/api) to provision temporary VMs for each build, then destroy them.
- **BuildKit pools**: Create pools of BuildKit instances for native multi-platform builds (avoiding QEMU emulation) and shared persistent caching.
