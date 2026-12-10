# Copy files to and from a VM

Files can be copied in two ways:

- `dicer cp` (or `dicer vm cp`), through the REST API and the guest agent. It works wherever the client can reach the API, with no SSH server or network route to the VM.
- SSH tools such as `scp` and `rsync`, which need the VM's SSH server and a route to it. See [SSH access to VMs](/docs/reference/ssh).

## dicer cp

One side is `HOST:path`, where HOST is the VM's hostname or name; the other is a local path.

```bash
# Upload a file
dicer cp ./example.txt vm-1:~/example.txt

# Download a file
dicer cp vm-1:/home/ubuntu/example.txt .

# Directories
dicer cp -r ./project vm-1:~/project
dicer cp -r vm-1:/etc ./vm-etc
```

Placement follows `cp`:

- A file copied to an existing directory, or to a path ending in `/`, lands inside it under its own name. The same goes for a directory copied to an existing directory.
- A source ending in `/.` copies the directory's contents.
- `~` is the home of the guest's default user.

Uploads detect directories by themselves. Downloads accept a file or a directory unless `--mode` is given.

## Options

- `--mode binary|tar`: `binary` copies one file, `tar` a directory as a tar stream. `-r` is the same as `--mode tar`.
- `--uid`, `--gid`: owner of the files written in the VM. Files are owned by the guest's default user otherwise.
- `--permissions MODE`: octal mode of the written file, for example `0755`. It also sets the mode of a downloaded file.
- `--exclude GLOB`: skip matching paths in directory copies (repeatable).

```bash
dicer cp --permissions 0755 ./script.sh vm-1:/usr/local/bin/script.sh --uid 0 --gid 0
```

## Through the API

`dicer cp` uses `GET` and `POST /vm/{hostname}/cp`. The SDKs wrap the same endpoint. See the [REST API reference](/docs/reference/api#copy-files-to-and-from-the-microvm).
