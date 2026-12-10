# Build a custom image

The default image, `ghcr.io/dicervm/dicer-systemd`, is Ubuntu 24.04 with systemd, the DicerVM guest agent and a kernel at `/boot/vmlinux`. If every VM needs the same packages, installing them with userdata on each boot wastes time. A derived image has them already.

This page builds an image locally. [Publish your own images](/docs/platform/publish-images) builds it in CI. [Build a custom root filesystem](/docs/tasks/custom-image) has more detail.

## Base image

Start from the DicerVM image for the host's architecture:

```Dockerfile
FROM ghcr.io/dicervm/dicer-systemd:6.1-x86_64-latest
```

```Dockerfile
FROM ghcr.io/dicervm/dicer-systemd:6.1-aarch64-latest
```

The kernel comes from the image's `/boot/vmlinux`, so a derived image keeps it.

## Example: Python sandbox

```Dockerfile
FROM ghcr.io/dicervm/dicer-systemd:6.1-x86_64-latest

RUN apt-get update -qy \
  && apt-get install -qy python3 python3-pip python3-venv \
  && apt-get clean
```

Build and push it:

```bash
docker build -t ghcr.io/your-org/dicer-python:x86_64 .
docker push ghcr.io/your-org/dicer-python:x86_64
```

Use it for all host groups with `image:` under `config:`, or for one group with `image:` on the group:

```yaml
config:
  host_groups:
    - name: sandbox
      count: 0
      image: ghcr.io/your-org/dicer-python:x86_64
  image: ghcr.io/dicervm/dicer-systemd:6.1-x86_64-latest
```

The daemon pulls images through containerd without registry credentials, so the image must be public.

## Dockerfile rules

systemd is PID 1 in the VM but does not run during the build, so:

* Enable services with `systemctl enable SERVICE`, without `--now`.
* Leave out steps that need a running kernel, network setup or init system. Run them with [userdata](/docs/tasks/userdata) on first boot, or a oneshot systemd unit.
* Do not change `CMD` or `ENTRYPOINT`.

## Architecture

An x86_64 host cannot boot an arm64 root filesystem, and the other way round. Docker on Apple Silicon builds arm64 by default; use `docker buildx build --platform linux/amd64` or build on a matching machine. The images are not multi-arch: build and tag one per architecture.

## Test the image

```bash
dicer new sandbox --count 0 > sandbox.yaml
```

Set `image:` in `sandbox.yaml` to your image, start the daemon, and check:

```bash
sudo dicer up sandbox.yaml
```

```bash
dicer vm add sandbox --rm --wait
dicer vm exec sandbox-1 -- python3 --version
```

`dicer image list` shows the images containerd holds for DicerVM and which VMs use them.

## See also

* [Publish your own images](/docs/platform/publish-images)
* [Images for microVMs](/docs/reference/images)
* [Userdata](/docs/tasks/userdata)
* [Build once, fork many](/docs/platform/forking): prepare a VM and commit it instead of building an image
