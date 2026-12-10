# Logs and monitoring

## Daemon logs

`dicer up` logs to stderr with timestamps. Under systemd the logs go to the journal:

```bash
sudo journalctl -u dicer -f
```

`--log-level` sets the filter, for example `debug` or `warn,dicerd=debug`. Without it, `DICER_LOG` and then `RUST_LOG` are used, and the default is `info`. The same flag and variables apply to client commands, which log to stderr and print their output to stdout.

## VM console logs

The serial console of each VM, with kernel and systemd boot messages, is written to `/var/log/dicer/HOSTNAME.txt` (`--log-dir` changes the directory):

```bash
sudo tail -f /var/log/dicer/vm-1.txt
```

The CLI reads the same log through the API:

```bash
dicer vm logs vm-1               # the last 20 lines
dicer vm logs vm-1 --lines 50
dicer vm logs vm-1 --lines 0     # the whole log
```

Inside a VM, userdata output is in `/var/log/dicer-userdata.log`.

## Resource usage: dicer vm top

The guest agent reports CPU, memory, disk and network figures for its VM. `dicer vm top` prints them for every VM, or for one:

```bash
dicer vm top
dicer vm top vm-1
dicer vm top --json
```

The table has these columns:

- `CPU`: vCPUs
- `L1`, `L5`, `L15`: load average over 1, 5 and 15 minutes
- `MEM_USED`, `MEM_FREE`: memory used and available in the VM
- `DISK_USED%`, `DISK_FREE`: root filesystem usage
- `NET_RX/s`, `NET_TX/s`: network traffic per second
- `DR/s`, `DW/s`: disk reads and writes per second
- `UP`: uptime

Rates are measured over one second. `dicer vm top` prints one table and exits. The figures come from `GET /nodes/stats` and `GET /node/{hostname}/stats`.

## Prometheus metrics

`GET /metrics` returns metrics in the Prometheus text format. It needs the API token like the rest of the API.

```bash
curl -H "Authorization: Bearer $(sudo cat /var/lib/dicer/auth/token)" \
  http://127.0.0.1:8080/metrics
```

There is one metric:

- `dicer_vms` (gauge): the number of VMs, with labels `hostgroup` and `status` (`Running`, `Paused` or `Stopped`).

```
# HELP dicer_vms Number of VMs by host group and status.
# TYPE dicer_vms gauge
dicer_vms{hostgroup="vm",status="Running"} 2
```

A scrape config. The token file must be readable by the Prometheus user, so point it at a copy of the token:

```yaml
scrape_configs:
  - job_name: dicer
    metrics_path: /metrics
    authorization:
      credentials_file: /etc/prometheus/dicer-token
    static_configs:
      - targets: ["127.0.0.1:8080"]
```

`GET /healthz` returns `OK` without authentication, for liveness checks.

## Metrics from inside VMs

For detailed system metrics from each VM, run [node_exporter](https://github.com/prometheus/node_exporter) in the VMs, installed through userdata or a custom image, and scrape it from the host.
