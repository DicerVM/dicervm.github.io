# Go SDK

The SlicerVM Go SDK, [`github.com/slicervm/sdk`](https://github.com/slicervm/sdk), works against DicerVM unchanged. DicerVM's Go compatibility suite (`tests/compat-go` in the DicerVM repository) runs the unmodified SDK against the daemon.

```bash
go get github.com/slicervm/sdk@latest
```

## Connect

```go
import slicer "github.com/slicervm/sdk"

client := slicer.NewSlicerClient(
    "http://127.0.0.1:8080",
    os.Getenv("SLICER_TOKEN"),
    "my-app/1.0",
    nil,
)
```

`slicer.NewSlicerClientFromEnv()` reads `SLICER_URL` and `SLICER_TOKEN` (or `SLICER_TOKEN_FILE`). The daemon writes its token to `/var/lib/dicer/auth/token`:

```bash
export SLICER_URL=http://127.0.0.1:8080
export SLICER_TOKEN=$(sudo cat /var/lib/dicer/auth/token)
```

For a daemon on a Unix socket, pass the socket path as the URL:

```go
client := slicer.NewSlicerClient("/run/dicer/api.sock", "", "my-app/1.0", nil)
```

The daemon does not check tokens on a Unix socket.

## Create a VM

```go
ctx := context.Background()

node, err := client.CreateVMWithOptions(ctx, "sandbox",
    slicer.SlicerCreateNodeRequest{
        CPUs:     2,
        RamBytes: 2 * 1024 * 1024 * 1024,
        Tags:     []string{"job=123"},
    },
    slicer.SlicerCreateNodeOptions{
        Wait:    slicer.SlicerCreateNodeWaitAgent,
        Timeout: time.Minute,
    })
if err != nil {
    log.Fatal(err)
}
fmt.Printf("hostname=%s ip=%s\n", node.Hostname, node.IP)
```

`SlicerCreateNodeWaitUserdata` waits for the userdata script as well. `CreateVM` returns without waiting; poll `GetAgentHealth` before using the VM.

## Run commands

`CommandContext` follows `os/exec`:

```go
cmd := client.CommandContext(ctx, node.Hostname, "uname", "-a")
out, err := cmd.Output()
```

`Exec` streams output on a channel:

```go
ch, err := client.Exec(ctx, node.Hostname, slicer.SlicerExecRequest{
    Command: "apt-get update && apt-get install -y nginx",
    Shell:   "/bin/bash",
})
if err != nil {
    log.Fatal(err)
}
for res := range ch {
    if res.Error != "" {
        log.Fatal(res.Error)
    }
    fmt.Print(res.Stdout)
}
```

`ExecBuffered` returns one result when the command has exited.

In `SlicerExecRequest`, a `UID` of 0 runs as root; `slicer.NonRootUser` runs as the guest's default user.

## Copy files

```go
err := client.CpToVM(ctx, node.Hostname,
    "./input.txt", "/home/ubuntu/input.txt",
    1000, 1000, "0644", "binary")

err = client.CpFromVM(ctx, node.Hostname,
    "/home/ubuntu/output.txt", "./output.txt",
    "0644", "binary")
```

Use `"tar"` for directories. `ReadFile`, `WriteFile`, `ReadDir`, `Stat`, `Mkdir` and `Remove` work on single paths.

## Delete a VM

```go
defer client.DeleteVM(context.Background(), "sandbox", node.Hostname)
```

## Methods

VMs:

| Method | Description |
|--------|-------------|
| `CreateVM`, `CreateVMWithOptions` | Create a VM, optionally waiting for the agent or userdata |
| `DeleteVM`, `DeleteVMWithOptions` | Delete a VM |
| `ListVMs`, `GetHostGroupNodes` | List VMs, optionally by tag or tag prefix |
| `GetHostGroups` | List host groups |
| `DescribeVM` | Configuration, commit lineage and effective network policy |
| `GetVMTags`, `AddVMTags`, `RemoveVMTags`, `ReplaceVMTags`, `SetVMName` | Tags |
| `PauseVM`, `ResumeVM` | Freeze and unfreeze the vCPUs |
| `SuspendVM`, `RestoreVM` | Snapshot a persistent VM to disk and resume it |
| `Shutdown`, `RelaunchVM` | Shut down or reboot; start a stopped persistent VM |
| `GetVMStats`, `GetVMLogs`, `GetAgentHealth` | Resource usage, serial console, agent readiness |

Guest:

| Method | Description |
|--------|-------------|
| `CommandContext`, `Exec`, `ExecBuffered` | Run commands |
| `ExecBackground`, `ExecLogs`, `ExecKill`, `ExecWaitExit`, `ExecDelete` | Background commands |
| `CpToVM`, `CpFromVM`, `CpToVMChunked` | Copy files and directories |
| `WatchFS` | Watch paths for changes |

Commits and forks:

| Method | Description |
|--------|-------------|
| `CommitVM`, `CommitVMWithOptions` | Disk commit of a stopped VM, or memory commit of a running one |
| `ListCommits`, `DeleteCommit` | List and delete commits |
| `ForkCommittedVM` | Fork, with options such as `WithTags`, `WithSecrets`, `WithNetwork`, `WithEphemeral`, `WithFixups`, `WithWait` |

Secrets and the egress proxy:

| Method | Description |
|--------|-------------|
| `CreateSecret`, `ListSecrets`, `PatchSecret`, `DeleteSecret` | Secrets mounted in VMs |
| `CreateProxyClient`, `ListProxyClients`, `DeleteProxyClient` | Proxy clients |
| `CreateProxySecret`, `ListProxySecrets`, `DeleteProxySecret` | Credentials the proxy injects |
| `AddProxyAllow`, `RemoveProxyAllow`, `ListProxyRules` | Allow rules |

## Examples

The SDK repository has runnable examples; run them with `go run ./examples/NAME` after setting `SLICER_URL`, `SLICER_TOKEN` and, where the example reads it, `SLICER_HOST_GROUP` (the examples default to a group named `vm`). These work with DicerVM's image:

* [create](https://github.com/slicervm/sdk/tree/master/examples/create): create a VM with the host group's defaults
* [transform](https://github.com/slicervm/sdk/tree/master/examples/transform): copy a file in, process it, copy the result out
* [cold-fork](https://github.com/slicervm/sdk/tree/master/examples/cold-fork): commit a stopped persistent VM (`--source`), fork it and clean up

See also [Video conversion (Go)](/docs/platform/video-conversion).

## See also

* [REST API reference](/docs/reference/api)
* [Quickstart](/docs/platform/quickstart)
* [TypeScript SDK](/docs/platform/typescript-sdk)
