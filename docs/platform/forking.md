# Build once, fork many

Forking prepares a VM once and starts many independent VMs from it, without repeating the setup for each job. There are two kinds of commit:

* [Cold](#cold-forks): the disk of a stopped VM. Each fork boots from it.
* [Hot](#hot-forks): the memory and disk of a running VM. Each fork resumes the captured processes.

Cold forks work in more setups and can change CPU and RAM per fork. Use hot forks when process start-up is slow enough to be worth capturing, such as a browser that has to start, a model loaded into memory, or a runtime with a long warm-up.

Commits are made with `dicer vm commit` or `POST /vm/HOSTNAME/commit`, and forked with `dicer vm fork` or `POST /vm/commits/ID/fork`. Both SDKs cover them.

## Cold forks

A cold commit records the disk of a stopped, persistent VM. Each fork boots from that disk with a new hostname, machine ID and SSH host keys by default.

Use it when VMs need an expensive setup step before each job: installing a compiler, downloading dependencies, pulling container images.

### Host group

```bash
dicer new runners --count 0 > dicer.yaml
sudo dicer up dicer.yaml
```

### Prepare a builder

In another terminal, create a persistent VM:

```bash
BUILDER=$(dicer vm add runners --wait --tag purpose=builder --quiet)
```

Install what every fork needs. For example:

```bash
dicer vm exec "$BUILDER" --uid 0 -- \
  "apt-get update -qy && apt-get install -qy build-essential git"
dicer vm exec "$BUILDER" -- \
  "git clone https://github.com/example/app ~/app && cd ~/app && make"
```

Do not leave reusable credentials in the builder: every fork gets a copy of its disk.

### Commit

Stop the builder, then commit it:

```bash
dicer vm shutdown "$BUILDER"

COMMIT=$(dicer vm commit "$BUILDER" \
  --tag app \
  --label toolchain=gcc \
  --cache-key app-v1 \
  --quiet)
echo "$COMMIT"
```

```text
cmt-runners1-a1b2c3d4e5f6a7b8
```

A disk commit of a VM that is not stopped gets `409 source VM must be stopped`.

### Fork

```bash
RUNNER=$(dicer vm fork "$COMMIT" --tag role=runner --quiet)
dicer vm exec "$RUNNER" -- "cd ~/app && make test"
dicer vm delete "$RUNNER"
```

The fork waits for the guest agent and for the identity fix-ups by default; `--no-wait` returns as soon as the fork is accepted. The commit stays available for more forks.

Forks are persistent by default. `--rm` makes an ephemeral fork whose disk is discarded when it stops.

### Fork options

Without options, a fork inherits the commit's tags, secret grants, CPU, RAM and network policy. Userdata is not run again.

* `--tag` adds tags; `--replace-tags` replaces the inherited ones.
* `--secret` replaces the inherited secret grants; `--no-secrets` clears them and removes the inherited secret files.
* `--cpu`, `--ram-mb`, `--ram-gb` change the size, within the host group's limits.
* `--allow`, `--drop` replace the inherited egress lists; `--no-allow`, `--no-drop` clear them.
* `--network none` creates a fork with no NIC. Exec, shell, file copy and port forwarding still work over vsock.
* `--fixup hostname|machine-id|ssh-host-keys` picks the identity fix-ups; `--no-fixups` skips them all.

For a fork with no network access other than through the host's rules, clear the allow list and drop everything:

```bash
RUNNER=$(dicer vm fork "$COMMIT" --no-allow --drop 0.0.0.0/0 --quiet)
```

The rules are enforced on the host, so a root process in the VM cannot remove them.

For throughput where duplicate guest identity is acceptable:

```bash
RUNNER=$(dicer vm fork "$COMMIT" --no-fixups --no-wait --rm --quiet)
```

### Reuse a commit by cache key

A cache key lets a workflow skip the builder step when a matching commit exists:

```bash
KEY=app-v1
COMMIT=$(dicer vm commit list --cache-key "$KEY" --json | jq -r '.[0].commit_id // empty')

if [ -z "$COMMIT" ]; then
  BUILDER=$(dicer vm add runners --wait --quiet)
  # prepare the builder as above
  dicer vm shutdown "$BUILDER"
  COMMIT=$(dicer vm commit "$BUILDER" --cache-key "$KEY" --quiet)
fi

RUNNER=$(dicer vm fork "$COMMIT" --quiet)
```

Put the inputs that make the result reusable into the key, such as the toolchain version or a lock-file digest. The same lookup is `GET /vm/commits?cache_key=...`, `ListCommits()` in the Go SDK and `client.commits.list()` in the TypeScript SDK.

### Manage commits

```bash
dicer vm commit list
dicer vm commit list --tag app
dicer vm commit list --cache-key app-v1
dicer vm commit list --source "$BUILDER"
dicer vm commit list --mode memory
dicer vm commit delete "$COMMIT"
```

Tags, labels and the cache key are set when the commit is made. A commit can be deleted once no VM uses it.

### Commit, suspend or custom image

* `dicer vm commit` records a VM's disk, or its memory too with `--memory`. Each fork is a new VM.
* `dicer vm suspend` records the memory and devices of one VM, and `dicer vm restore` resumes that same VM.
* A [custom image](/docs/platform/custom-images) suits a versioned base that is built in CI and used on several hosts. A commit is local to one host and needs no Dockerfile or registry.

## Hot forks

A hot commit pauses a running VM, records its memory, device state and disk, then resumes it. Each fork resumes the captured processes with its own hostname, machine ID, address, MAC, SSH host keys and writable disk.

Requirements:

* a running, persistent source VM with a NIC (not `--network none`)
* the DicerVM guest agent, which applies the fork's identity
* the Firecracker runtime

A fork keeps the source's CPU and RAM, and all three identity fix-ups always run. `--cpu`, `--ram-*`, `--network none` and `--no-fixups` are rejected.

Until the guest agent has applied the new identity (hostname, address and MAC on eth0, machine-id, SSH host keys, clock, entropy, secrets), the fork's TAP device is down and the node shows `fork_finalisation_pending`. If finalisation fails, the fork is deleted.

### Example

For a browser automation service, start a browser in the source VM on a blank page, then commit it. Each fork resumes a running browser that is ready for a URL.

```bash
dicer new browsers --count 0 --cpu 2 --ram 2 > browsers.yaml
sudo dicer up browsers.yaml
```

In another terminal, create a persistent VM and prepare the workload:

```bash
SOURCE=$(dicer vm add browsers --wait --quiet)
dicer vm shell "$SOURCE"
```

Start the workload as a service or background process so it keeps running after the shell exits. Forks inherit its processes, files and any credentials.

Commit memory and disk:

```bash
COMMIT=$(dicer vm commit "$SOURCE" --memory --tag browser-ready --cache-key browser-v1 --quiet)
```

Fork and use it:

```bash
RUNNER=$(dicer vm fork "$COMMIT" --rm --quiet)
dicer vm shell "$RUNNER"
dicer vm delete "$RUNNER"
```

The Go SDK's [cold-fork example](https://github.com/slicervm/sdk/blob/master/examples/cold-fork/main.go) automates the cold fork workflow.

## See also

* [VM lifecycle](/docs/platform/lifecycle)
* [Networking](/docs/reference/networking)
* [REST API reference](/docs/reference/api#commit-a-vm)
