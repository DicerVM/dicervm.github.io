# OpenFaaS on K3s

These userdata scripts boot a VM with K3s and [OpenFaaS](https://www.openfaas.com/) Pro or CE, plus `faas-cli`, `helm` and `stern`. They install the tools with arkade, which the `dicer-systemd` image does not include, so its installer runs first.

The gateway is at `http://127.0.0.1:31112` in the VM, and `OPENFAAS_URL` is set in the `ubuntu` user's `.bashrc`. Other machines reach it at the VM's address, for example `http://192.168.137.2:31112`.

For several nodes, set up K3s from outside the VMs as in [HA Kubernetes](/docs/examples/ha-k3s), then follow the [OpenFaaS for Kubernetes instructions](https://docs.openfaas.com/deployment/).

## OpenFaaS CE

OpenFaaS CE is licensed for personal, non-commercial use, or a single 60-day commercial trial per company.

`openfaas-ce.sh`:

```bash
#!/bin/bash
set -euxo pipefail

export HOME=/home/ubuntu
export USER=ubuntu
cd /home/ubuntu/

curl -SLs https://get.arkade.dev | sh
arkade get kubectl helm faas-cli k3sup stern --path /usr/local/bin
mkdir -p .kube .openfaas

k3sup install --local
mv ./kubeconfig ./.kube/config

kubectl apply -f https://raw.githubusercontent.com/openfaas/faas-netes/master/namespaces.yml

helm repo add openfaas https://openfaas.github.io/faas-netes/
helm repo update
helm upgrade --install openfaas openfaas/openfaas --namespace openfaas

chown -R $USER $HOME
echo "export OPENFAAS_URL=http://127.0.0.1:31112" >> $HOME/.bashrc
```

```bash
dicer new openfaas-ce --userdata-file openfaas-ce.sh > openfaas-ce.yaml
sudo dicer up openfaas-ce.yaml
```

`dicer new` adds your `~/.ssh/*.pub` keys; `--github USER` or `--ssh-key` add others. See [SSH access to VMs](/docs/reference/ssh).

## OpenFaaS Pro

Store the license as a [secret](/docs/reference/secrets):

```bash
dicer secret create openfaas-license --from-file ~/.openfaas/LICENSE
```

`openfaas-pro.sh` is the CE script with the license secret and the Pro values file:

```bash
#!/bin/bash
set -euxo pipefail

export HOME=/home/ubuntu
export USER=ubuntu
cd /home/ubuntu/

curl -SLs https://get.arkade.dev | sh
arkade get kubectl helm faas-cli k3sup stern --path /usr/local/bin
mkdir -p .kube

k3sup install --local
mv ./kubeconfig ./.kube/config

kubectl apply -f https://raw.githubusercontent.com/openfaas/faas-netes/master/namespaces.yml

kubectl create secret generic \
  -n openfaas \
  openfaas-license \
  --from-file license=/run/slicer/secrets/openfaas-license

helm repo add openfaas https://openfaas.github.io/faas-netes/
helm repo update
helm upgrade --install openfaas openfaas/openfaas \
  --namespace openfaas \
  -f https://raw.githubusercontent.com/openfaas/faas-netes/refs/heads/master/chart/openfaas/values-pro.yaml

chown -R $USER $HOME
echo "export OPENFAAS_URL=http://127.0.0.1:31112" >> $HOME/.bashrc
```

Secrets are granted when a VM is created, and VMs created from `count:` get none, so create this VM with `dicer vm add`:

```bash
dicer new openfaas-pro --count 0 > openfaas-pro.yaml
sudo dicer up openfaas-pro.yaml
```

In another terminal:

```bash
dicer vm add openfaas-pro \
  --secret openfaas-license \
  --userdata-file openfaas-pro.sh \
  --wait-userdata --timeout 15m
```

## Deploy a function

Open a shell in the VM with `dicer vm shell openfaas-ce-1` (or `openfaas-pro-1`), or `ssh ubuntu@192.168.137.2`. Log in:

```bash
PASSWORD=$(kubectl get secret -n openfaas basic-auth -o jsonpath="{.data.basic-auth-password}" | base64 --decode)
echo -n $PASSWORD | faas-cli login --username admin --password-stdin
```

Deploy, describe and invoke a function:

```bash
faas-cli store deploy figlet
faas-cli describe figlet
faas-cli invoke figlet <<< "DicerVM"
```
