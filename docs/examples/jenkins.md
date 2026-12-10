# Jenkins

This example runs a [Jenkins](https://www.jenkins.io/) controller in a VM, installed and configured by a userdata script with [Configuration as Code](https://plugins.jenkins.io/configuration-as-code/). Add build agents to it as you would to any Jenkins controller.

## Userdata

Create `setup-master.sh`:

```sh
#!/usr/bin/env bash
set -euxo pipefail

# --- Tunables (override via env if you like) ---
: "${ADMIN_USER:=admin}"
: "${ADMIN_PASS:=$(openssl rand -base64 18)}"
: "${JENKINS_HTTP_PORT:=8080}"

# Best-guess URL (update later if you put it behind a domain/reverse-proxy)
DEFAULT_IP="$(hostname -I | awk '{print $1}')"
: "${JENKINS_URL:=http://${DEFAULT_IP}:${JENKINS_HTTP_PORT}/}"

export DEBIAN_FRONTEND=noninteractive

if command -v apt-get >/dev/null 2>&1; then
  # ----- Ubuntu/Debian path -----
  apt-get update && \
    apt-get install -qy --no-install-recommends \
      curl gnupg ca-certificates openjdk-17-jdk git

  # Add Jenkins apt repo
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://pkg.jenkins.io/debian-stable/jenkins.io-2023.key | tee /etc/apt/keyrings/jenkins-keyring.asc >/dev/null
  chmod a+r /etc/apt/keyrings/jenkins-keyring.asc
  echo "deb [signed-by=/etc/apt/keyrings/jenkins-keyring.asc] https://pkg.jenkins.io/debian-stable binary/" > /etc/apt/sources.list.d/jenkins.list

  apt-get update && \
    apt-get install -qy --no-install-recommends \
      jenkins
else
  echo "This script needs apt (Debian or Ubuntu)."
  exit 1
fi

# ----- Plugins configuration -----

# List of plugins to install (name[:version], one per line)
cat > /var/lib/jenkins/plugins.txt <<'EOF'
configuration-as-code
git
workflow-aggregator
credentials
ssh-credentials
EOF

# ----- JCasC config -----
CCFG_DIR="/var/lib/jenkins/casc_configs"
mkdir -p "$CCFG_DIR"
cat > "${CCFG_DIR}/jenkins.yaml" <<'YAML'
jenkins:
  systemMessage: "Jenkins bootstrapped by userdata\n"
  mode: EXCLUSIVE
  numExecutors: 0
  remotingSecurity:
    enabled: true
  labelString: "system"
  securityRealm:
    local:
      allowsSignup: false
      users:
        - id: "${ADMIN_USER}"
          password: "${ADMIN_PASS}"
  authorizationStrategy:
    loggedInUsersCanDoAnything:
      allowAnonymousRead: false
unclassified:
  location:
    adminAddress: "address not configured yet <nobody@nowhere>"
    url: "${JENKINS_URL}"
YAML

# Substitute vars into JCasC (simple inline envsubst using bash)
sed -i "s|\${ADMIN_USER}|${ADMIN_USER}|g" "${CCFG_DIR}/jenkins.yaml"
sed -i "s|\${ADMIN_PASS}|${ADMIN_PASS}|g" "${CCFG_DIR}/jenkins.yaml"
sed -i "s|\${JENKINS_URL}|${JENKINS_URL}|g" "${CCFG_DIR}/jenkins.yaml"

# Ensure Jenkins uses our JCasC and skips the setup wizard
install -d -m 0755 /etc/systemd/system/jenkins.service.d
cat > /etc/systemd/system/jenkins.service.d/override.conf <<EOF
[Service]
Environment=JENKINS_HOME=/var/lib/jenkins
Environment=CASC_JENKINS_CONFIG=${CCFG_DIR}/jenkins.yaml
Environment=JAVA_OPTS=-Djenkins.install.runSetupWizard=false
Environment=JENKINS_PORT=${JENKINS_HTTP_PORT}
EOF

# Download and use Jenkins Plugin Manager
PLUGIN_MANAGER_JAR="/tmp/jenkins-plugin-manager.jar"
curl -L -o "$PLUGIN_MANAGER_JAR" "https://github.com/jenkinsci/plugin-installation-manager-tool/releases/download/2.13.2/jenkins-plugin-manager-2.13.2.jar"

# Install plugins using the plugin manager
java -jar "$PLUGIN_MANAGER_JAR" -d /var/lib/jenkins/plugins --plugin-file /var/lib/jenkins/plugins.txt --verbose

# Clean up
rm -f "$PLUGIN_MANAGER_JAR"

# Permissions & start
chown -R jenkins:jenkins /var/lib/jenkins
systemctl daemon-reload
systemctl enable --now jenkins

# Wait for it to be reachable
tries=60
until curl -fsS "http://127.0.0.1:${JENKINS_HTTP_PORT}/login" >/dev/null 2>&1 || [ $tries -le 0 ]; do
  sleep 2; tries=$((tries-1))
done

# Save creds somewhere easy to grab
cat > /home/ubuntu/jenkins-admin.txt <<CREDS
Jenkins URL: ${JENKINS_URL}
Username:    ${ADMIN_USER}
Password:    ${ADMIN_PASS}

(saved by user-data at $(date -u +"%Y-%m-%dT%H:%M:%SZ"))
CREDS
sudo chown ubuntu:ubuntu /home/ubuntu/jenkins-admin.txt

echo "======================================================"
echo " Jenkins is up at: ${JENKINS_URL}"
echo " Admin credentials are in: /home/ubuntu/jenkins-admin.txt"
echo "======================================================"
```

The script generates an admin password and saves it in `/home/ubuntu/jenkins-admin.txt`.

## VM config

```bash
dicer new jenkins \
  --count 1 \
  --cpu 2 \
  --ram 4 \
  --userdata-file setup-master.sh \
  > jenkins.yaml
sudo dicer up jenkins.yaml
```

`dicer new` adds your `~/.ssh/*.pub` keys; `--github USER` or `--ssh-key KEY` add others. VMs created from `count:` are persistent, so Jenkins and its jobs survive daemon restarts.

The serial log, `/var/log/dicer/jenkins-1.txt`, shows the install. When it has finished, read the credentials:

```bash
dicer vm exec jenkins-1 -- cat /home/ubuntu/jenkins-admin.txt
```

```text
Jenkins URL: http://192.168.137.2:8080/
Username:    admin
Password:    ......
```

## Configure Jenkins

Open the URL in a browser and log in.

1. Install the Pipeline plugin under "Manage Jenkins", "Plugins", if it is not there yet.
2. Under "Manage Jenkins", "System", check that "Jenkins URL" matches the URL you use in the browser, and save it again even if it does. Jenkins needs it to build links for agents.
3. The script sets the built-in node's executors to 0 and its label to `system`, so jobs do not run on the controller. Add agents to run them.

From another machine on the LAN, add a route to the VM's subnet through the DicerVM host; `dicer vm route jenkins.yaml` prints the command.

## Logs

```bash
dicer vm exec jenkins-1 -- sudo journalctl -u jenkins.service -f
```
