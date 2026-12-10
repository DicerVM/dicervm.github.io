# Troubleshooting

Problems and bugs can be reported in the [DicerVM issue tracker](https://github.com/DicerVM/dicervm/issues).

## Where to look

- Daemon log: the terminal running `dicer up`, or `journalctl -u dicer`. Add `--log-level debug` (or `DICER_LOG=debug`) for more detail.
- VM serial console: `/var/log/dicer/HOSTNAME.txt`, or `dicer vm logs HOSTNAME --lines 0`.
- Guest agent: `dicer vm health HOSTNAME` shows whether the agent answers, its uptime and the userdata result.
- Userdata output, inside the VM: `/var/log/dicer-userdata.log`.
- Boot steps of the guest agent, inside the VM: `journalctl -u dicer-agent`.

## The daemon does not start

- `hypervisor ... is not supported`: only `firecracker` is accepted.
- `storage ... is not supported`: remove `storage`, or set it to `devmapper`.
- `storage_size ... is smaller than the base disk size`: set `storage_size` to at least the devmapper `base_image_size`, or remove it. See [Disk size](/docs/storage/overview#disk-size).
- Errors about the devmapper snapshotter or pulling the image: check `sudo ctr plugins ls | grep devmapper` (the status should be `ok`) and `journalctl -u containerd`. After a host reboot, the loop-backed thin pool needs `dicer-thinpool.service` (`scripts/setup-devmapper.sh --service`). See [Devmapper](/docs/storage/devmapper).
- Errors about an existing bridge, TAP device or address in use after a crash: start with `sudo dicer up --force`, which removes what the previous run left behind. It refuses when something already answers on the API address.
- `firecracker` not found: install it in `PATH` or pass `--firecracker PATH`.

## A VM does not boot or its agent never answers

Read the serial console log. A VM created with `?wait=agent` (or `dicer vm add --wait`) that does not become ready within the timeout is deleted and the request returns 408; create it without waiting to inspect it.

## A VM cannot reach the Internet

- Check the group's `allow` and `drop` rules with `dicer vm describe HOSTNAME`. With an `allow` list, everything else is dropped, and `drop: [0.0.0.0/0]` also drops DNS.
- A route on the host for the group's subnet that points elsewhere, for example one added for another DicerVM host, breaks NAT. Check with `ip route` and remove it with `sudo ip route del SUBNET`.
- If the LAN offers IPv6 without working IPv6 connectivity, programs in the VM may try IPv6 first. Disable it in the VM, for example in userdata:

  ```bash
  sysctl -w net.ipv6.conf.all.disable_ipv6=1
  echo "net.ipv6.conf.all.disable_ipv6 = 1" >> /etc/sysctl.conf
  ```

## SSH does not connect

`dicer shell` and `dicer vm exec` do not need SSH and help find out why. Check that the key is in `ssh_keys` or the GitHub profile named by `github_user` or `--import-user` (the daemon logs a warning when it cannot fetch one), and that the client has a route to the VM: from another machine, see `dicer vm route`. In macvtap mode the host itself cannot reach VMs.

## Out of disk space

VM disks are thin devices in the devmapper pool. Check the pool's usage:

```bash
sudo dmsetup status dicer-thinpool
sudo dicer disk list
```

To free space:

- Delete VMs you no longer need with `dicer vm delete`, and commits with `dicer vm commit delete ID`.
- Remove unused images with `sudo dicer image wipe --dry-run`, then `sudo dicer image wipe`.
- Old console logs accumulate in `/var/log/dicer`.

`dicer image` and `dicer disk` work in containerd's `dicer` namespace and leave other namespaces, such as Docker's, alone.
