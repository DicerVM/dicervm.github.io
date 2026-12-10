# Secrets

Secrets are small files, such as API keys, database credentials or TLS keys, that the daemon stores on the host and writes into the VMs that are granted them.

To keep a credential out of the VM altogether and have it added to outgoing requests instead, use the [egress proxy](/docs/proxy/overview).

## How it works

1. A secret is created through the CLI or the [API](/docs/reference/api#secrets). The daemon stores its value in `/var/lib/dicer/secrets/` (mode 0600) with its permissions and ownership.
2. A VM is granted secrets by name when it is created or forked.
3. At boot, the guest agent fetches the VM's secrets from the host over vsock and writes them to `/run/dicer/secrets/NAME` with the secret's mode, uid and gid. Files in that directory that are not granted secrets are removed.

A VM gets no secrets unless they are granted.

SlicerVM writes secrets to `/run/slicer/secrets`. DicerVM uses `/run/dicer/secrets` and does not link the old path, so scripts written for SlicerVM need the new path.

## Create

```bash
# From stdin
echo -n "my-api-key" | dicer secret create api-key

# From a literal
dicer secret create api-key --from-literal "my-api-key"

# From a file
dicer secret create tls-key --from-file ./server.key
```

`--permissions` (default `0600`), `--uid` and `--gid` (default `0`) set the file in the guest. For a secret the default `ubuntu` user can read:

```bash
dicer secret create api-key --from-literal "my-api-key" --uid 1000 --gid 1000
```

Names that exist already are refused.

## Grant to a VM

```bash
dicer vm add vm --secret api-key --secret tls-key
```

`--secret` is repeatable and takes comma-separated names. In the API it is the `secrets` list of the create or fork request. `dicer vm fork` keeps the source VM's secrets unless `--secret` or `--no-secrets` is given.

Inside the VM:

```bash
ls -l /run/dicer/secrets/
```

## List, update and remove

```bash
dicer secret list
dicer secret list -v                     # size, permissions and ownership
dicer secret update api-key --from-literal "new-value"
dicer secret remove api-key
```

`update` needs a new value; ownership and permissions not given on the command line are kept. Values are never returned by the API.

After an update or removal, the daemon asks running VMs that were granted the secret to sync, so the file is rewritten or removed in them. `POST /vm/{hostname}/secrets/sync` triggers a sync for one VM.
