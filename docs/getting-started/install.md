# Installation

DicerVM is installed by building it from source. There are no binary releases or install script yet.

## System requirements

- Linux on x86_64. Guest images are also built for aarch64, but that build is not yet tested.
- KVM, on bare metal or a cloud VM with nested virtualisation.
- [Firecracker](https://github.com/firecracker-microvm/firecracker) v1.10 or newer.
- [containerd](https://containerd.io/) 2.x.
- `losetup`, `dmsetup`, `blockdev` and `truncate` (util-linux and device-mapper or lvm2) for the thin pool.
- A kernel with nf_tables. The daemon sets up NAT and filtering itself through netlink.

Check that KVM is available:

```bash
ls -l /dev/kvm
```

If the device is missing, enable virtualisation (VT-x or AMD-V) in the firmware, or pick a cloud instance type with nested virtualisation.

## Build

Building needs Rust 1.90 or newer, `protoc` (for the containerd gRPC bindings) and Node.js with `npx` (the firecracker crate converts the Firecracker API spec at build time).

```bash
git clone https://github.com/DicerVM/dicervm.git
cd dicervm
cargo build --release -p dicerd
sudo install -m 0755 target/release/dicer /usr/local/bin/dicer
```

The `dicer` binary is both the daemon and the client. The guest agent ships inside the VM image, so nothing else needs to be installed on the host.

## Firecracker

Download a release from the [Firecracker releases page](https://github.com/firecracker-microvm/firecracker/releases) and put the `firecracker` binary in `PATH`, for example:

```bash
ARCH=$(uname -m)
VER=v1.10.1
curl -sSL https://github.com/firecracker-microvm/firecracker/releases/download/$VER/firecracker-$VER-$ARCH.tgz | tar -xz
sudo install -m 0755 release-$VER-$ARCH/firecracker-$VER-$ARCH /usr/local/bin/firecracker
```

`dicer up --firecracker PATH` (or `DICER_FIRECRACKER`) points the daemon at a binary elsewhere.

## containerd and the devmapper thin pool

VM disks are devmapper thin devices created by containerd's devmapper snapshotter. Install containerd 2.x, then run the setup script from the repository as root:

```bash
sudo scripts/setup-devmapper.sh --install --restart --service
```

- Without flags it creates a loop-backed thin pool named `dicer-thinpool` under `/var/lib/dicer/devmapper` and prints the containerd config for it.
- `--install` adds that config to `/etc/containerd/config.toml`.
- `--restart` restarts containerd.
- `--service` installs `dicer-thinpool.service`, which recreates the pool's loop devices at boot before containerd starts.

Running it again is safe. See [Devmapper](/docs/storage/devmapper) for the sizes and other settings.

Check that containerd loaded the snapshotter:

```bash
sudo ctr plugins ls | grep devmapper
```

The `STATUS` column should say `ok`.

## Running dicer commands without sudo

The daemon writes its API token to `/var/lib/dicer/auth/token`, readable by root only. The client reads that file when it can, so client commands work under `sudo`. To run them as your own user, copy the token somewhere you can read it after the daemon's first start and point the client at it:

```bash
mkdir -p ~/.config/dicer
sudo cat /var/lib/dicer/auth/token > ~/.config/dicer/token
chmod 600 ~/.config/dicer/token
export DICER_TOKEN_FILE=~/.config/dicer/token
```

## Updating

Pull the repository, build again, install the new binary and restart the daemon:

```bash
git pull
cargo build --release -p dicerd
sudo install -m 0755 target/release/dicer /usr/local/bin/dicer
sudo systemctl restart dicer
```

`dicer version` prints the client version, and the daemon's when it is reachable.

## Next steps

[Start your first VM with the walkthrough](/docs/getting-started/walkthrough).
