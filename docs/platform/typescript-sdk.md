# TypeScript SDK

The SlicerVM TypeScript SDK, [`@slicervm/sdk`](https://www.npmjs.com/package/@slicervm/sdk) ([source](https://github.com/slicervm/sdk-ts)), works against DicerVM unchanged. DicerVM's TypeScript compatibility suite (`tests/compat-ts` in the DicerVM repository) runs the SDK's own end-to-end tests against the daemon.

```bash
npm install @slicervm/sdk
```

It ships ESM and CommonJS builds with TypeScript types, and needs Node.js 18 or later.

## Quickstart

Create a VM, run a command, delete the VM:

```ts
import { SlicerClient, GiB } from '@slicervm/sdk';

const client = SlicerClient.fromEnv(); // reads SLICER_URL + SLICER_TOKEN

const vm = await client.vms.create(
  'sbox',
  { cpus: 1, ramBytes: GiB(1) },
  { wait: 'agent', waitTimeoutSec: 60 },
);
console.log(`created ${vm.hostname} (${vm.ip})`);

try {
  const result = await vm.execBuffered({ command: 'uname', args: ['-a'] });
  console.log(`exit=${result.exitCode}`);
  console.log(result.stdout.trim());
} finally {
  await vm.delete();
}
```

Run it:

```bash
export SLICER_URL=http://127.0.0.1:8080
export SLICER_TOKEN=$(sudo cat /var/lib/dicer/auth/token)
npx tsx run-command.ts
```

```
created sbox-1 (192.168.137.2/24)
exit=0
Linux sbox-1 6.1.x #1 SMP x86_64 GNU/Linux
```

The source is in [`examples/run-command/`](https://github.com/slicervm/sdk-ts/tree/master/examples/run-command).

## Shape

Operations on the daemon are grouped on `SlicerClient`:

* `client.hostGroups` - list host groups, list VMs within a group.
* `client.vms` - create, attach, list, and collect stats for VMs across host groups.
* `client.commits` - list, fork, and delete committed VM parents.
* `client.secrets` - create, list, update, delete secrets.
* `client.proxy` - egress proxy clients, secrets and allow rules.

Operations on one VM are methods of the `VM` handle returned by `client.vms.create()` or `client.vms.get()`:

* `vm.exec()` / `vm.execBuffered()` - run commands.
* `vm.fs.*` - read/write files, list directories, tar transfer.
* `vm.pause()` / `resume()` / `suspend()` / `restore()` / `shutdown()` / `relaunch()` - lifecycle.
* `vm.health()` / `waitForAgent()` / `logs()` - observability.
* `vm.delete()` - teardown.

## Examples

The SDK repository has [examples](https://github.com/slicervm/sdk-ts/tree/master/examples), each a TypeScript project run with `npm install && npm start`. They use the host group in `SLICER_HOST_GROUP`, default `sbox`. These work with DicerVM's image:

* [`run-command`](https://github.com/slicervm/sdk-ts/tree/master/examples/run-command): create a VM, run `uname -a`, delete it. The code above.
* [`nginx`](https://github.com/slicervm/sdk-ts/tree/master/examples/nginx): install nginx with userdata, forward host `127.0.0.1:8080` to port 80 in the VM, and fetch the page through the forward.
* [`ffmpeg`](https://github.com/slicervm/sdk-ts/tree/master/examples/ffmpeg): see [Video conversion (TypeScript)](/docs/platform/typescript-video-conversion).

## Connecting to the API

Pass a base URL and bearer token:

```ts
import { SlicerClient } from '@slicervm/sdk';

const client = new SlicerClient({
  baseURL: 'http://127.0.0.1:8080',
  token: process.env.SLICER_TOKEN,
});
```

The daemon writes its token to `/var/lib/dicer/auth/token`. See [authentication](/docs/reference/api#authentication).

For a daemon on a Unix socket, pass an absolute socket path or a `unix://` URL. The daemon does not check tokens on a Unix socket.

```ts
const client = new SlicerClient({ baseURL: '/run/dicer/api.sock' });
```

Or read `SLICER_URL` and `SLICER_TOKEN` from the environment:

```ts
const client = SlicerClient.fromEnv();
```

## Create a VM

Pass an empty request for the host group's defaults, or set CPU and RAM (up to the group's defaults), tags or userdata:

```ts
import { SlicerClient, GiB } from '@slicervm/sdk';

const vm = await client.vms.create('sandbox', {
  cpus: 2,
  ramBytes: GiB(2),
  userdata: '#!/bin/bash\napt update -qy && apt install -qy curl',
});

console.log(`hostname=${vm.hostname} ip=${vm.ip}`);
```

`client.vms.create()` returns a `VM` handle.

## Wait for the agent

The guest agent starts after the VM boots. You can either block server-side by passing `wait: 'agent'`, or poll from the client with `vm.waitForAgent()`:

```ts
// The daemon answers once the agent is reachable.
const vm = await client.vms.create(
  'sandbox',
  { cpus: 2, ramBytes: GiB(2) },
  { wait: 'agent', waitTimeoutSec: 60 },
);

// Or poll client-side.
const vm2 = await client.vms.create('sandbox', {});
await vm2.waitForAgent({ timeoutMs: 60_000, intervalMs: 250 });
```

If you passed userdata and need to wait for the script to finish, use `wait: 'userdata'` (server-side) or `vm.waitForUserdata()` (client-side).

## Run commands

Two ways to run commands: `execBuffered()` returns a single result once the command exits:

```ts
const r = await vm.execBuffered({ command: 'uname', args: ['-a'] });
console.log(r.stdout, 'exit=', r.exitCode);
```

For streaming output, `exec()` returns an async iterator of NDJSON frames (`started`, `stdout`, `stderr`, `exit`):

```ts
for await (const f of vm.exec({
  command: '/bin/sh',
  args: ['-c', 'apt-get update && apt-get install -y nginx'],
  uid: 0,
})) {
  if (f.type === 'stdout') process.stdout.write(f.stdout ?? f.data ?? '');
  if (f.type === 'exit') console.log('exit', f.exitCode);
}
```

For binary output (video, archives, raw protocol streams), pass `stdio: 'base64'`. The SDK auto-decodes the wire format and returns `Buffer` values:

```ts
const r = await vm.execBuffered({
  command: '/bin/sh',
  args: ['-c', 'tar -cf - /var/log'],
  stdio: 'base64',
});
// r.stdout is a Buffer when stdio === 'base64'
require('node:fs').writeFileSync('./logs.tar', r.stdout);
```

Streaming `exec()` with `stdio: 'base64'` populates `frame.stdoutBytes` / `frame.stderrBytes` / `frame.dataBytes` as decoded Buffers alongside the base64 string fields.

`exec()` supports `stdin` for commands that read input; `execBuffered()` does not - use the streaming variant for stdin.

## File operations

Filesystem calls are on `vm.fs`:

```ts
await vm.fs.mkdir({ path: '/tmp/data', recursive: true });
await vm.fs.writeFile('/tmp/data/input.txt', 'hello');

const entries = await vm.fs.readDir('/tmp/data');
const bytes = await vm.fs.readFile('/tmp/data/input.txt'); // Buffer

const info = await vm.fs.stat('/tmp/data/input.txt');
const present = await vm.fs.exists('/tmp/data/input.txt');

await vm.fs.remove('/tmp/data/input.txt');
await vm.fs.remove('/tmp/data', true); // recursive
```

For directory uploads/downloads, use tar mode:

```ts
const tar = await vm.fs.tarFrom('/etc');
await vm.fs.tarTo('/tmp/restored', tar);
```

See [copy files](/docs/reference/api#copy-files-to-and-from-the-microvm) in the API reference for the underlying HTTP endpoints.

## Delete a VM

```ts
await vm.delete();
```

Use `try/finally` to clean up VMs on program exit:

```ts
const vm = await client.vms.create('sandbox', { cpus: 1, ramBytes: GiB(1) }, { wait: 'agent' });
try {
  // ... work ...
} finally {
  await vm.delete();
}
```

## Pause, resume, and snapshots

Pause a VM to free CPU while keeping its state in memory, then resume when needed:

```ts
await vm.pause();
// later...
await vm.resume();
```

`suspend()` writes a persistent VM's memory and device state to disk and stops it; `restore()` resumes it. `relaunch()` starts a stopped persistent VM from its disk:

```ts
await vm.suspend();
await vm.restore();

await vm.shutdown();
await vm.relaunch();
```

## Secrets

```ts
await client.secrets.create({ name: 'github-token', data: process.env.GH_TOKEN });
const list = await client.secrets.list();
await client.secrets.patch('github-token', { data: newValue });
await client.secrets.delete('github-token');
```

The SDK base64-encodes `data`; pass plain text. Secrets granted to a VM appear under `/run/slicer/secrets/` in the guest.

## Method reference

### Top-level

| Method | Description |
|--------|-------------|
| `new SlicerClient({ baseURL, token?, userAgent? })` | Create a client. `baseURL` accepts `http(s)://…` or a Unix socket path |
| `SlicerClient.fromEnv()` | Build from `SLICER_URL` + `SLICER_TOKEN` |
| `client.getInfo()` | Platform, arch, version |

### Host groups

| Method | Description |
|--------|-------------|
| `client.hostGroups.list()` | List host groups |
| `client.hostGroups.find(name)` | Lookup a host group by name |
| `client.hostGroups.listVMs(name, { tag?, tagPrefix? })` | List VMs in a host group |

### VMs

| Method | Description |
|--------|-------------|
| `client.vms.create(group, req, opts?)` | Create a VM, returns a `VM` handle |
| `client.vms.get(hostname)` | Lookup a VM by hostname |
| `client.vms.attach(group, hostname)` | Build a `VM` handle without an API call |
| `client.vms.list({ tag?, tagPrefix? })` | List all VMs |
| `client.vms.stats()` | Per-VM CPU / memory / disk stats |

### Commits

| Method | Description |
|--------|-------------|
| `client.commits.list(opts?)` | List or filter committed parents |
| `client.commits.fork(commitId, opts?)` | Fork with lifecycle, resources, fix-ups, metadata, secrets, wait, or network overrides |
| `client.commits.delete(commitId)` | Delete an unused committed parent |

### VM handle - `vm.*`

| Method | Description |
|--------|-------------|
| `vm.exec(req)` | Streaming exec, yields NDJSON frames |
| `vm.execBuffered(req)` | Buffered exec, returns a single result |
| `vm.health()` | Agent readiness |
| `vm.waitForAgent(opts?)` | Poll until the agent responds |
| `vm.waitForUserdata(opts?)` | Poll until userdata completes |
| `vm.logs()` | Serial console logs |
| `vm.describe()` | Configuration, fork lineage, and effective network policy |
| `vm.commit(opts?)` | Commit a stopped persistent VM's disk, or a running one's memory and disk, and return a `CommittedVM` |
| `vm.pause() / resume()` | Pause or resume the VM in memory |
| `vm.suspend() / restore()` | Snapshot a persistent VM to disk and resume it |
| `vm.shutdown(req?) / relaunch()` | Shut down or relaunch a persistent VM |
| `vm.delete()` | Delete the VM |
| `vm.fs.*` | Filesystem operations (below) |

### Committed VM - `committed.*`

| Method | Description |
|--------|-------------|
| `committed.fork(opts?)` | Fork with optional overrides and return a `VM` handle |
| `committed.forkRaw(opts?)` | Fork and return the raw response |

`VMForkOptions` supports `wait`, `waitTimeoutSec`, `persistent`, `vcpu`, `ramBytes`, `fixups`, `tags`, `tagMode`, `secrets`, and `network`. Forks wait for agent readiness and guest finalisation by default. Use `wait: 'none'` for launch acknowledgement only, `persistent: false` for ephemeral storage, or `fixups: []` when throughput matters more than unique guest identity.

### VM filesystem - `vm.fs.*`

| Method | Description |
|--------|-------------|
| `readFile(path)` / `writeFile(path, bytes)` | Binary file transfer |
| `readDir(path)` / `stat(path)` / `exists(path)` | Directory listing and metadata |
| `mkdir({ path, recursive?, mode? })` / `remove(path, recursive?)` | Create or delete |
| `tarFrom(path)` / `tarTo(path, tar)` | Directory transfer via tar |

### Secrets

| Method | Description |
|--------|-------------|
| `client.secrets.list()` | List secrets (metadata only) |
| `client.secrets.create({ name, data, permissions?, uid?, gid? })` | Create a secret |
| `client.secrets.patch(name, { data, ... })` | Update a secret |
| `client.secrets.delete(name)` | Delete a secret |

### Egress proxy

| Method | Description |
|--------|-------------|
| `client.proxy.clients.create(name) / list() / delete(name) / rules(name)` | Proxy clients and their rules |
| `client.proxy.secrets.create(req) / list() / delete(name)` | Credentials the proxy injects |
| `client.proxy.allows.add(req) / remove(client, host) / removeByTuple(req)` | Allow rules |

See [Egress proxy](/docs/proxy/overview).

## See also

* [Go SDK](/docs/platform/go-sdk)
* [REST API reference](/docs/reference/api)
* [Quickstart](/docs/platform/quickstart)
