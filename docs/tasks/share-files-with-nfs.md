# Share files over NFS

DicerVM has no shared folders between the host and VMs. To share a directory, export it from the host over NFS and mount it in the VMs. For one-off transfers, [`dicer cp`](/docs/tasks/copy-files) needs no setup.

This page assumes a host group in bridge mode with the default subnet `192.168.137.0/24`, where the host is `192.168.137.1`. If the group has `allow` or `drop` rules, they must let the VMs reach the host's NFS port (2049).

## NFS server on the host

```bash
sudo apt install -y nfs-kernel-server
sudo mkdir -p /srv/dicer_share
sudo chown nobody:nogroup /srv/dicer_share
```

Add the export to `/etc/exports`, using your host group's subnet:

```
/srv/dicer_share 192.168.137.0/24(rw,sync,no_subtree_check)
```

Apply it and start the server:

```bash
sudo exportfs -ra
sudo systemctl enable --now nfs-server
sudo exportfs -v
```

## Mount the share in a VM

```bash
dicer vm exec vm-1 --uid 0 -- "apt-get update && apt-get install -y nfs-common"
dicer vm exec vm-1 --uid 0 -- "mkdir -p /mnt/dicer_share && mount -t nfs 192.168.137.1:/srv/dicer_share /mnt/dicer_share"
dicer vm exec vm-1 -- "echo hello | sudo tee /mnt/dicer_share/test.txt"
```

The file appears on the host as `/srv/dicer_share/test.txt`.

To mount it at every boot, add it to the VM's `/etc/fstab`:

```bash
dicer vm exec vm-1 --uid 0 -- \
  "echo '192.168.137.1:/srv/dicer_share /mnt/dicer_share nfs defaults,_netdev 0 0' >> /etc/fstab"
```

## For every VM, with userdata

```yaml
config:
  host_groups:
  - name: vm
    userdata: |
      apt-get update && apt-get install -y nfs-common
      mkdir -p /mnt/dicer_share
      echo "192.168.137.1:/srv/dicer_share /mnt/dicer_share nfs defaults,_netdev 0 0" >> /etc/fstab
      mount -a
```

Each new VM in the group then mounts the share on first boot and after every reboot.
