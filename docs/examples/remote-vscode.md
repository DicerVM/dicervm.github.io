# Remote VS Code

Run the VS Code server in a VM and connect to it from a browser on any device, or from a local VS Code over SSH.

## VM config

Save this userdata as `vscode.sh`. It installs VS Code from Microsoft's apt repository, following the [VS Code Linux instructions](https://code.visualstudio.com/docs/setup/linux):

```bash
#!/bin/bash
set -euxo pipefail

apt-get install -qy curl gpg apt-transport-https

curl -sLS https://packages.microsoft.com/keys/microsoft.asc | gpg --dearmor > microsoft.gpg
install -D -o root -g root -m 644 microsoft.gpg /usr/share/keyrings/microsoft.gpg

cat > /etc/apt/sources.list.d/vscode.sources <<EOF
Types: deb
URIs: https://packages.microsoft.com/repos/code
Suites: stable
Components: main
Architectures: amd64,arm64,armhf
Signed-By: /usr/share/keyrings/microsoft.gpg
EOF

apt-get update
apt-get install -qy code --no-install-recommends
```

Write a config with one VM and your SSH keys (`--find-ssh-keys`, on by default, adds `~/.ssh/*.pub`; `--github USER` imports a GitHub user's keys):

```bash
dicer new vscode --userdata-file vscode.sh > vscode.yaml
sudo dicer up vscode.yaml
```

VMs created from `count` are persistent, so the install and your files survive daemon restarts. Follow the boot and the install in the serial log:

```bash
sudo tail -f /var/log/dicer/vscode-1.txt
```

## Microsoft's tunnel

Open a shell in the VM with `dicer vm shell vscode-1` or `ssh ubuntu@192.168.137.2`, then:

```bash
code tunnel --accept-server-license-terms --name $(hostname)
```

It prints a device code to sign in with GitHub, then a vscode.dev URL for the server.

## Without the tunnel

```bash
code serve-web --port 8000
```

It prints a URL with a connection token. Forward the port to your machine:

```bash
dicer vm forward vscode-1 -L 8000:127.0.0.1:8000
```

or over SSH:

```bash
ssh -L 8000:127.0.0.1:8000 ubuntu@192.168.137.2
```

Then open the printed URL with `localhost:8000`.

## VS Code over SSH

A local VS Code can edit files in the VM with the [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) extension. Add the VM to `~/.ssh/config`:

```
Host vscode-1
    HostName 192.168.137.2
    User ubuntu
```

Then pick "Remote-SSH: Connect to Host" in VS Code. Packages you install and agents you run stay in the VM.

From another machine on the LAN, add a route to the VM's subnet through the DicerVM host; `dicer vm route dicer.yaml` prints the command. See [Networking](/docs/reference/networking).
