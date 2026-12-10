# Pi-hole ad blocker

[Pi-hole](https://pi-hole.net/) is a DNS server that blocks ad and tracking domains for a home network. This example installs it in a VM with userdata.

## Userdata

Save this as `setup-pihole.sh`:

```bash
#!/usr/bin/env bash
set -euxo pipefail

# ---------- Tunables ----------
UPSTREAMS=("1.1.1.1" "9.9.9.9")   # change if you like
ENABLE_DNSSEC="true"              # "true" or "false"
# -------------------------------

retry() { i=0; while true; do if "$@"; then return 0; fi; i=$((i+1)); [ "$i" -ge 30 ] && return 1; sleep 2; done; }
wait_default_route() { for _ in $(seq 1 60); do /usr/sbin/ip -4 route show default | /usr/bin/grep -q . && return 0; sleep 1; done; return 1; }

# 1) Network ready before any fetches
wait_default_route

# 2) Bring up systemd-resolved (no stub on :53 to avoid conflict)
#    and point resolv.conf at resolved's generated file
/usr/bin/mkdir -p /etc/systemd || :
/usr/bin/tee /etc/systemd/resolved.conf >/dev/null <<EOF
[Resolve]
DNS=${UPSTREAMS[*]}
FallbackDNS=1.0.0.1 149.112.112.112
DNSStubListener=no
EOF
/bin/systemctl unmask systemd-resolved || :
/bin/systemctl enable --now systemd-resolved || :
if [ -f /run/systemd/resolve/resolv.conf ]; then
  chattr -i /etc/resolv.conf || :
  chattr -i /etc/systemd/resolved.conf || :

  /bin/ln -sf /run/systemd/resolve/resolv.conf /etc/resolv.conf
else
  # fallback if resolved isn't providing it for some reason
  /usr/bin/tee /etc/resolv.conf >/dev/null <<EOF
$(for s in "${UPSTREAMS[@]}"; do echo "nameserver $s"; done)
options timeout:2 attempts:2
EOF
fi

# 3) Speed up apt (prefer IPv4)
#    NOTE: do this BEFORE update to avoid AAAA timeouts
/usr/bin/tee /etc/apt/apt.conf.d/99force-ipv4 >/dev/null <<'EOF'
Acquire::ForceIPv4 "true";
EOF

# 4) Base tools
retry /usr/bin/apt-get update
DEBIAN_FRONTEND=noninteractive retry /usr/bin/apt-get install -y \
  curl ca-certificates iproute2 procps e2fsprogs openssl dnsutils || :

# 5) Detect primary interface + IP/CIDR
IFACE="$(/usr/sbin/ip -o -4 route show to default | /usr/bin/awk '{print $5}' | /usr/bin/head -n1)"
IP_CIDR="$(/usr/sbin/ip -o -4 addr show dev "${IFACE}" | /usr/bin/awk '{print $4}' | /usr/bin/head -n1)"
VM_IP="$(echo "$IP_CIDR" | /usr/bin/cut -d/ -f1)"

# 6) Preseed Pi-hole v6 config (TOML + setupVars)
/usr/bin/mkdir -p /etc/pihole
# pihole.toml
/usr/bin/tee /etc/pihole/pihole.toml >/dev/null <<EOF
[dns]
interface = "0.0.0.0"
upstreams = [$(printf '"%s",' "${UPSTREAMS[@]}" | sed 's/,$//')]
dnssec = ${ENABLE_DNSSEC}
EOF

# setupVars.conf (some installers still consult it)
/usr/bin/tee /etc/pihole/setupVars.conf >/dev/null <<EOF
PIHOLE_INTERFACE=${IFACE}
IPV4_ADDRESS=${IP_CIDR}
IPV6_ADDRESS=
DNSMASQ_LISTENING=single
PIHOLE_DNS_1=${UPSTREAMS[0]}
PIHOLE_DNS_2=${UPSTREAMS[1]:-${UPSTREAMS[0]}}
DNSSEC=${ENABLE_DNSSEC}
QUERY_LOGGING=true
INSTALL_WEB_SERVER=true
INSTALL_WEB_INTERFACE=true
LIGHTTPD_ENABLED=true
BLOCKING_ENABLED=true
WEBPASSWORD=
EOF

# 7) Unattended install
retry /usr/bin/curl -fsSL https://install.pi-hole.net -o /tmp/pihole-install.sh
PIHOLE_SKIP_OS_CHECK=true /bin/bash /tmp/pihole-install.sh --unattended || :

# 8) CLI path + admin password
PIHOLE_BIN="/usr/local/bin/pihole"; [ -x "$PIHOLE_BIN" ] || PIHOLE_BIN="/usr/bin/pihole"
"${PIHOLE_BIN}" setpassword  "$(cat "/run/slicer/secrets/pihole-admin-pass")" || :
"${PIHOLE_BIN}" -g || :

# 9) Ensure service enabled & started
/bin/systemctl enable pihole-FTL || :
/bin/systemctl restart pihole-FTL || :

# 10) Output & quick hints
/usr/bin/printf "Pi-hole admin: http://%s/admin\n" "${VM_IP}"
echo "Test locally: dig +short openfaas.com @127.0.0.1 || true"
```

## Admin password

Store a generated admin password as a [secret](/docs/reference/secrets). The script reads it from `/run/slicer/secrets/pihole-admin-pass`:

```bash
openssl rand -base64 18 | dicer secret create pihole-admin-pass
```

## Start the VM

Write a config with no VMs at startup, start the daemon, then create the VM with the secret granted. VMs created from `count:` get no secrets, so the VM is created with `dicer vm add`:

```bash
dicer new pihole --count 0 > pihole.yaml
sudo dicer up pihole.yaml
```

In another terminal:

```bash
dicer vm add pihole \
  --secret pihole-admin-pass \
  --userdata-file setup-pihole.sh \
  --wait-userdata --timeout 10m
```

## Use Pi-hole

The serial log, `/var/log/dicer/pihole-1.txt`, shows the install. The admin interface is on port 80 of the VM, usually `http://192.168.137.2/admin`. Read the password with:

```bash
dicer vm exec pihole-1 --uid 0 -- cat /run/slicer/secrets/pihole-admin-pass
```

Query it from the host (`nslookup` is in the `dnsutils` package):

```bash
# Should work fine
nslookup openfaas.com 192.168.137.2

# Should be blocked
nslookup doubleclick.net 192.168.137.2
```

To use Pi-hole from other machines on the LAN, either:

1. Add a static route on the router for the VM's subnet through the DicerVM host (`dicer vm route pihole.yaml` prints the route), then set the router's DHCP DNS server to the VM's IP address.
2. Forward DNS from the DicerVM host to the VM with DNAT, then set the router's DHCP DNS server to the host's IP address.

DNAT rules with iptables:

```bash
# The Pi-hole VM's IP and the host's LAN interface
export PIHOLE_IP=192.168.137.2  # the VM's IP address
export HOST_IFACE=$(ip -o -4 route show to default | awk '{print $5}' | head -n1)

# Add DNAT rules for DNS traffic coming from the external interface
sudo iptables -t nat -A PREROUTING -i $HOST_IFACE -p udp --dport 53 -j DNAT --to-destination $PIHOLE_IP:53
sudo iptables -t nat -A PREROUTING -i $HOST_IFACE -p tcp --dport 53 -j DNAT --to-destination $PIHOLE_IP:53

# Masquerade forwarded DNS so replies go back through the host
sudo iptables -t nat -A POSTROUTING -d $PIHOLE_IP -p udp --dport 53 -j MASQUERADE
sudo iptables -t nat -A POSTROUTING -d $PIHOLE_IP -p tcp --dport 53 -j MASQUERADE
```

To reach the admin interface on the host's IP address too:

```bash
# The Pi-hole VM's IP and the host's LAN interface
export PIHOLE_IP=192.168.137.2  # the VM's IP address
export HOST_IFACE=$(ip -o -4 route show to default | awk '{print $5}' | head -n1)

sudo iptables -t nat -A PREROUTING -i $HOST_IFACE -p tcp --dport 80 -j DNAT --to-destination $PIHOLE_IP:80
```
