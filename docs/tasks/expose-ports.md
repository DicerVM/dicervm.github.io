# Expose ports from a VM

There are three ways to reach a service listening inside a VM.

## The VM's IP address

In bridge mode, the host can reach each VM's address directly. With nginx installed in a VM at `192.168.137.2`, `http://192.168.137.2` works from the host, and `ssh ubuntu@192.168.137.2` reaches its SSH server.

Other machines on the LAN need a route to the host group's subnet through the DicerVM host. `dicer vm route dicer.yaml` prints the commands to add one; run them on the other machine, never on the DicerVM host. See [Networking](/docs/reference/networking).

In isolated mode the address is not meant to be reached from outside, and in macvtap mode the host itself cannot reach the VM. Use port forwarding for both.

## Port forwarding through the API

`dicer vm forward` opens a local listener and carries each connection over the API to the guest agent, which connects to the target inside the VM. It needs no route to the VM, and works in every network mode.

```bash
# Same port on both sides
dicer vm forward vm-1 127.0.0.1:3000

# Local port 8080 to port 80 in the VM
dicer vm forward vm-1 -L 8080:127.0.0.1:80

# Listen on all interfaces, for other machines on the LAN
dicer vm forward vm-1 -L 0.0.0.0:8080:127.0.0.1:80

# A random free local port
dicer vm forward vm-1 -L 0:127.0.0.1:80
```

The listening addresses are printed, and forwarding runs until `Ctrl+C`. `-L` is repeatable. The API itself uses port 8080 on the DicerVM host, so pick another local port when forwarding on that host.

### Unix sockets

Either side can be a Unix socket:

```bash
# A local TCP port for the guest's Docker socket
dicer vm forward vm-1 -L 2375:/var/run/docker.sock

# A local Unix socket for the guest's Docker socket
dicer vm forward vm-1 -L /tmp/docker.sock:/var/run/docker.sock
DOCKER_HOST=unix:///tmp/docker.sock docker ps

# A local Unix socket for a TCP port in the guest
dicer vm forward vm-1 -L /tmp/web.sock:127.0.0.1:80
```

## SSH tunnels

With SSH access to the VM, an SSH tunnel reaches a service that listens only on `127.0.0.1` inside the VM:

```bash
ssh -L 3000:127.0.0.1:3000 ubuntu@192.168.137.2
curl http://127.0.0.1:3000
```

## Public access

DicerVM does not publish VM ports to the Internet itself. Use a reverse proxy or tunnel on the host, pointed at the VM's address or at a `dicer vm forward` listener.
