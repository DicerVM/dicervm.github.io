# Devmapper

The devmapper snapshotter stores VM disks as thin devices in a device-mapper thin pool. DicerVM needs the pool and the containerd config that points at it.

## Loop-backed pool

`scripts/setup-devmapper.sh` in the DicerVM repository creates a thin pool backed by two sparse files, which suits development and single hosts:

```bash
sudo scripts/setup-devmapper.sh --install --restart --service
```

- Without flags it creates the pool and prints the containerd config for it.
- `--install` adds the config to `/etc/containerd/config.toml`. A file that already configures the devmapper snapshotter is left alone.
- `--restart` restarts containerd.
- `--service` installs `dicer-thinpool.service`. Loop devices and device-mapper tables do not survive a reboot; the service recreates them from the backing files before containerd starts. The units from `dicer service generate` require it when it exists.

Running the script again is safe: existing files, loop devices, the pool and the containerd config are reused.

Settings, as environment variables:

| Variable | Default | Meaning |
|----------|---------|---------|
| `DICER_POOL_NAME` | `dicer-thinpool` | thin pool name |
| `DICER_DEVMAPPER_DIR` | `/var/lib/dicer/devmapper` | where the backing files and snapshotter state live |
| `DICER_POOL_DATA_SIZE` | `100G` | sparse data file size, the total space for all disks |
| `DICER_POOL_META_SIZE` | `2G` | sparse metadata file size |
| `DICER_BASE_IMAGE_SIZE` | `10GB` | size of each new thin device, and so the smallest VM disk |
| `CONTAINERD_CONFIG` | `/etc/containerd/config.toml` | containerd config file |

For example, for 30GB disks in a 500G pool (a host group's `storage_size` can also make disks larger; see [Disk size](/docs/storage/overview#disk-size)):

```bash
sudo DICER_POOL_DATA_SIZE=500G DICER_BASE_IMAGE_SIZE=30GB \
  scripts/setup-devmapper.sh --install --restart --service
```

The sizes only take effect when the files and the containerd config are first written; the script reuses existing ones.

## The containerd config

The script writes this to the containerd config (version 3), with the host's platform:

```toml
[plugins."io.containerd.snapshotter.v1.devmapper"]
  pool_name = "dicer-thinpool"
  root_path = "/var/lib/dicer/devmapper/snapshotter"
  base_image_size = "10GB"
  fs_type = "ext4"
  discard_blocks = true

[[plugins."io.containerd.transfer.v1.local".unpack_config]]
  platform = "linux/amd64"
  snapshotter = "overlayfs"
  differ = "walking"

[[plugins."io.containerd.transfer.v1.local".unpack_config]]
  platform = "linux/amd64"
  snapshotter = "devmapper"
  differ = "walking"
```

containerd's transfer service only unpacks into the snapshotters listed in `unpack_config`. Setting the list replaces the default, so both `overlayfs` and `devmapper` are listed.

Check the snapshotter after a restart:

```bash
sudo ctr plugins ls | grep devmapper
```

The `STATUS` column should say `ok`. When it says `error`, `journalctl -u containerd` shows why, and `sudo dmsetup status dicer-thinpool` shows the pool.

## Production

A loop-backed pool adds a layer of indirection and depends on the backing files. For production, put the pool on a dedicated block device (for example with LVM, as described in containerd's devmapper documentation) and point the same containerd config at it. The daemon only needs the snapshotter to be named `devmapper` and working.
