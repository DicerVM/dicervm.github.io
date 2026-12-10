# Build a custom image

A VM can be customised in two ways:

1. [Userdata](/docs/tasks/userdata), run on first boot.
2. A custom image: an OCI image built `FROM` a DicerVM image with extra `RUN` and `COPY` steps.

A custom image moves slow setup steps out of every VM's boot, and every VM in the host group starts from the same state.

## Writing the Dockerfile

The image's filesystem becomes the VM's root disk, and systemd runs as PID 1 in the VM. During `docker build`, however, nothing is running: treat the build as you would any Dockerfile.

- Enable services with `systemctl enable NAME`, not `systemctl enable --now NAME`. Nothing can be started during the build.
- Steps that need a running system (a started service, the VM's network or hostname) belong in userdata or a oneshot systemd unit that runs at boot.
- Leave `CMD` and `ENTRYPOINT` alone; they are not used.
- Keep `/boot/vmlinux` from the base image. DicerVM boots the kernel it finds there unless the config sets `kernel_image` or `kernel_file`.

Start from the image for your host's architecture:

```Dockerfile
FROM ghcr.io/dicervm/dicer-systemd:6.1-x86_64-latest

RUN apt-get update && apt-get install -y nginx && rm -rf /var/lib/apt/lists/*
RUN systemctl enable nginx
COPY ./my-website /var/www/html
```

To preinstall Docker with the default user in the `docker` group:

```Dockerfile
RUN curl -fsSL https://get.docker.com | sh && usermod -aG docker ubuntu
```

## Publishing and using the image

Build and push it to a registry:

```bash
docker build -t ghcr.io/example/dicer-nginx:6.1-x86_64 .
docker push ghcr.io/example/dicer-nginx:6.1-x86_64
```

Then set it in the daemon's config, for all host groups or for one:

```yaml
config:
  image: ghcr.io/example/dicer-nginx:6.1-x86_64
  host_groups:
  - name: web
    image: ghcr.io/example/dicer-nginx:6.1-x86_64
```

The daemon pulls the image into containerd (namespace `dicer`) and unpacks it into the devmapper snapshotter when the host group is prepared at start-up. An image that is already unpacked is not pulled again, so push a new tag for each change, or remove the old image with `sudo dicer image remove REF` before restarting the daemon.

The daemon pulls anonymously over HTTPS. Registries that need credentials are not supported.

For a registry with a self-signed certificate or plain HTTP, list it in `insecure_registry` as `host[:port]`, the way it appears in image references, or set `insecure_registry: true` for every registry:

```yaml
config:
  insecure_registry: ["registry.lan:5000"]
  image: registry.lan:5000/dicer-nginx:1
```

Pulls from those registries try HTTPS without certificate checks, then plain HTTP. The daemon writes a containerd `hosts.toml` for each of them under `/var/lib/dicer/registry-hosts/` and uses that directory for their pulls, so containerd's own registry config in `/etc/containerd/certs.d` is not read for them.

## Rebuilding the base images

The base images are built from the DicerVM repository; see `images/README.md` there:

```bash
docker build -t dicer-kernel:6.1-x86_64 images/kernel
docker build -f images/dicer-systemd/Dockerfile \
  --build-arg KERNEL_IMAGE=dicer-kernel:6.1-x86_64 \
  -t dicer-systemd:6.1-x86_64-latest .
```

The root filesystem build uses the repository root as its context because it compiles `dicer-agent`. See [Images for microVMs](/docs/reference/images).
