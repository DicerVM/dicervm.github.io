# Run containers with Docker

The `dicer-systemd` image does not include Docker. Install it with Docker's official installer, either with userdata on first boot or in a custom image. The example container is a [Docker registry](https://hub.docker.com/_/registry); any other image works the same way.

Docker needs outbound internet access to install and pull images. In bridge mode (the default for `dicer new`) VMs have NAT to the internet. In isolated mode with `drop: ["0.0.0.0/0"]`, route Docker through the [egress proxy](/docs/proxy/transparent#docker) instead.

## With userdata

Userdata runs once, as root, on first boot:

```yaml
config:
  host_groups:
    - name: vm
      count: 1
      userdata: |
        #!/bin/bash
        curl -fsSL https://get.docker.com | sh
        usermod -aG docker ubuntu
        systemctl enable --now docker

        docker run -d -p 5000:5000 --restart=always --name registry registry:3
```

The rest of the config comes from `dicer new vm`. Boot time grows by the time the install takes.

## In a custom image

The install then happens once, when the image is built. A systemd unit starts the container on each boot:

`docker-registry.service`:

```ini
[Unit]
Description=Run a Docker registry
After=docker.service network-online.target
Requires=docker.service
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/bin/docker run -d -p 5000:5000 --restart=always --name registry registry:3
Restart=on-failure
RestartSec=10s

[Install]
WantedBy=multi-user.target
```

`Dockerfile`:

```Dockerfile
FROM ghcr.io/dicervm/dicer-systemd:6.1-x86_64-latest

RUN curl -fsSL https://get.docker.com | sh && \
    usermod -aG docker ubuntu

COPY docker-registry.service /etc/systemd/system/docker-registry.service

RUN systemctl enable docker docker-registry
```

Build and push the image, then use it in the config:

```yaml
config:
  image: ghcr.io/your-org/dicer-docker-registry:latest
```

The image must be public; see [Build a custom image](/docs/platform/custom-images). `docker pull` does not work during a Docker build, so the container image is pulled on first boot.

## Use the registry

From the host, push to the VM's address. The host's Docker needs the address in `insecure-registries` in `/etc/docker/daemon.json`, as the registry serves plain HTTP:

```json
{ "insecure-registries": ["192.168.137.2:5000"] }
```

```bash
docker pull alpine
docker tag alpine 192.168.137.2:5000/alpine
docker push 192.168.137.2:5000/alpine
```

Inside the VM, the ubuntu user needs a new login after `usermod` before it can use `docker` without `sudo`.
