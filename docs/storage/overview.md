# Storage

DicerVM keeps VM disks in containerd's [devmapper snapshotter](https://github.com/containerd/containerd/blob/main/docs/snapshotters/devmapper.md). It is the only storage backend.

## How VM disks are made

1. When a host group is prepared at start-up, the daemon pulls its image into containerd (namespace `dicer`) and unpacks it into the devmapper snapshotter. This happens once per image.
2. Each VM's root disk is a writable thin snapshot of the unpacked image, attached to Firecracker as `/dev/vda`. Creating it is a copy-on-write operation that takes milliseconds, whatever the disk size.
3. The disk only uses pool space for blocks the VM writes.

A containerd lease holds each disk's snapshot, so removing an image does not break VMs built on it.

- A persistent VM keeps its disk across daemon restarts and shutdowns.
- A non-persistent VM's disk is removed when the VM stops.
- `dicer vm delete` removes the VM and its disk.
- `dicer vm commit` saves a stopped persistent VM's disk as a commit, and `dicer vm fork` starts new VMs from it.

## Disk size

A disk starts at the snapshotter's `base_image_size`, 10GB with `scripts/setup-devmapper.sh`. To give a host group's VMs larger disks, set `storage_size` on the group:

```yaml
config:
  host_groups:
    - name: vm
      storage_size: 25G
```

`dicer new --storage-size 25G` writes the same. Sizes take `K`, `M`, `G` or `T`, optionally followed by `B` or `iB`; all are powers of 1024, as in containerd's `base_image_size`.

The devmapper snapshotter has no per-disk size, so DicerVM grows the disk itself:

1. Each time a disk is handed to a VM, the daemon grows the thin device to `storage_size` by reloading its device-mapper table. This repeats on every start because containerd activates devices at the base size again after a host reboot.
2. At boot, the guest agent grows an ext4 root filesystem online to fill the disk, as `resize2fs` does. `df -h /` in the VM then shows the full size. Other filesystems are left alone.

Rules:

- Disks never shrink. A `storage_size` below `base_image_size` makes VM creation fail with `storage_size ... is smaller than the base disk size ...`. Lowering `storage_size` later leaves existing disks as they are.
- Commits and forks keep the size of the disk they came from, or grow to the group's `storage_size` when that is larger.
- The API has no per-VM disk size; every VM in a group gets the group's size.
- A large disk costs nothing until the VM writes to it, but all disks share the thin pool. Size the pool's data file (`DICER_POOL_DATA_SIZE`) for what the VMs will actually write.

`storage` may only be `devmapper` (or `image`, which is treated the same). See [Devmapper](/docs/storage/devmapper).

## Inspecting images and disks

These commands talk to containerd directly and need root. They work without a running daemon.

```bash
sudo dicer image list          # images, their size, and the disks and commits built on them
sudo dicer image remove REF    # remove an image nothing is built on (--force for the rest)
sudo dicer image wipe          # remove every image nothing is built on (--dry-run first)
sudo dicer disk list           # VM disks: VM state, snapshot key, size, space used, device
```

## Exporting a disk

```bash
sudo dicer disk export vm-1 --output vm-1.img
```

copies a stopped VM's root disk to a raw image file. All-zero blocks are left as holes, so the file is sparse. The export is refused for a running VM, or when the daemon cannot be asked, unless `--force` is given; a running VM's disk may then be copied in an inconsistent state.
