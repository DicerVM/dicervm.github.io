# Images for microVMs

VM root filesystems are OCI images. The daemon pulls them into containerd and unpacks them into the devmapper snapshotter; each VM's disk is a snapshot of the unpacked image.

## Published images

| Image | Contents |
|---|---|
| `ghcr.io/dicervm/dicer-systemd:6.1-x86_64-latest` | Ubuntu 24.04 with systemd, OpenSSH, the `dicer-agent` service, and a Linux 6.1 kernel at `/boot/vmlinux` |
| `ghcr.io/dicervm/dicer-kernel:6.1-x86_64` | The kernel alone: `/boot/vmlinux` and `/boot/config` |

The kernel is built from Firecracker's guest config plus DicerVM's additions. CI publishes both images from the main branch of the DicerVM repository. CI also attempts `-aarch64` builds, which `dicer new` selects on arm64 hosts; they are not yet tested.

Ubuntu 24.04 is the only distribution. Other images can be built, as long as they run systemd and start `dicer-agent` at boot, but none are published.

## Inside the VM

- The default user is `ubuntu` (uid 1000) with passwordless `sudo` and no password. The root account is locked.
- The network is configured from the kernel's `ip=` argument.
- At boot, `dicer-agent` sets the hostname and DNS, installs SSH keys and CA certificates, writes secrets to `/run/slicer/secrets`, and runs userdata.
- The root filesystem is `/dev/vda`.

## Kernel

The daemon boots the kernel at `/boot/vmlinux` in the VM's image. The config can use another one:

- `kernel_image`: an OCI image with the kernel at `/boot/vmlinux`.
- `kernel_file`: a kernel file on the host.

## Custom images

Extend `dicer-systemd` with a Dockerfile; see [Build a custom image](/docs/tasks/custom-image). To build the base images from source, see `images/README.md` in the DicerVM repository.
