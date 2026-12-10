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

Every disk has the size of the snapshotter's `base_image_size`, 10GB with `scripts/setup-devmapper.sh`. The host group keys `storage` and `storage_size` are accepted for compatibility but have no effect: `storage` may only be `devmapper` (or `image`, which is treated the same), and there is no per-VM disk size. See [Devmapper](/docs/storage/devmapper).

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
