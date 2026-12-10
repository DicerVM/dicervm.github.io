# Execute commands in a VM

Commands can reach a VM in three ways:

- userdata, run once at first boot (see [Userdata](/docs/tasks/userdata)),
- SSH, when the client has a route to the VM,
- the REST API, through `dicer vm exec`, the SDKs or your own client. This goes through the guest agent and needs no network access to the VM.

## dicer vm exec

The first argument is the VM's hostname or name. `--` separates `dicer`'s options from the command.

```bash
# As the guest's default non-root user
dicer vm exec vm-1 -- whoami

# As root
dicer vm exec vm-1 --uid 0 -- whoami

# In another directory, with environment variables
dicer vm exec vm-1 --cwd /var/log --env FOO=bar -- ls -la
```

The command runs through `/bin/bash -lc` by default, so pipes and `&&` work in a single quoted argument. `--shell` picks another interpreter, and `--shell ""` runs the program directly:

```bash
dicer vm exec vm-1 -- "ls -l | sort"
dicer vm exec vm-1 --shell /bin/sh -- "echo \$0"
dicer vm exec vm-1 --shell "" -- whoami
```

stdout and stderr are streamed as they arrive, and `dicer vm exec` exits with the command's exit code.

### stdin

Local stdin is passed to the command when it is a file, or a pipe or socket that already has data or has been closed. An idle pipe is ignored. `--stdin` always attaches it and `--stdin=false` never does.

```bash
cat /etc/hostname | dicer vm exec vm-1 -- base64
```

### Interactive programs

`--tty` (`-t`) runs the command on a terminal in the guest, for editors, `top`, REPLs and `sudo` prompts. stdout and stderr arrive merged, window size changes are passed on, and `Ctrl+]` detaches. The exit code is still the command's.

```bash
dicer vm exec vm-1 --tty -- htop
```

For a login shell, use `dicer shell vm-1`.

## Through the REST API

`POST /vm/{hostname}/exec` takes the command in the query string: `cmd`, repeated `args` and `env`, and optionally `uid`, `gid`, `cwd`, `shell` and `stdin=true`.

The response is streamed as NDJSON frames (`started`, `stdout`, `stderr`, then one `exit` frame) as output arrives. With `buffered=true` it is one JSON object once the command has exited. `buffered=true` cannot be combined with `stdin`.

```bash
TOKEN=$(sudo cat /var/lib/dicer/auth/token)

# Streaming
curl -s -H "Authorization: Bearer $TOKEN" -X POST \
  "http://127.0.0.1:8080/vm/vm-1/exec?cmd=uname&args=-a"

# Buffered
curl -s -H "Authorization: Bearer $TOKEN" -X POST \
  "http://127.0.0.1:8080/vm/vm-1/exec?buffered=true&cmd=uname&args=-a"
```

See the [REST API reference](/docs/reference/api#execute-commands) for the frame format.

## Background commands

`dicer vm exec` blocks until the command exits. For a dev server or a long build, `dicer bg exec` (or `dicer vm bg exec`) starts a command that keeps running after the client exits. Its output is kept in a ring buffer in the guest agent, which the client can read and follow later.

### Giving the command

Background commands run without a shell by default. There are three forms:

```bash
# Positional: the program and its arguments as separate words
dicer bg exec vm-1 --cwd /home/ubuntu/app -- npm run dev

# Explicit: no quoting issues, for scripts and agents
dicer bg exec vm-1 -c npm -a run -a dev

# Shell: variable expansion, pipes, &&
dicer bg exec vm-1 -s /bin/bash -- "cd /home/ubuntu/app && FOO=bar npm run dev"
```

`-c`/`--cmd` is the program and `-a`/`--arg` is repeatable. The explicit form cannot be combined with positional arguments or `--shell`.

The shell form runs `<shell> -lc "<string>"`. To make sure the tracked process is your program rather than the shell, start it with `exec`: `-- "cd /app && exec ./server"`.

`bg exec` prints the exec ID. `--json` prints the full launch response, and `--follow` streams the output and exits with the command's exit code.

### Managing background commands

```bash
dicer bg list   vm-1                          # running and exited, not yet removed
dicer bg info   vm-1 EXEC_ID                  # status
dicer bg logs   vm-1 EXEC_ID --follow --from-id 0
dicer bg kill   vm-1 EXEC_ID --signal TERM --grace 5s
dicer bg wait   vm-1 EXEC_ID --timeout 10m
dicer bg remove vm-1 EXEC_ID                  # free the record and its buffer
```

- The command runs in its own session, so stopping the client does not stop it.
- stdout and stderr share a ring buffer of 1 MiB by default; `--ring-bytes 4M` sets another size. All background commands in a VM share a budget of 256 MiB.
- `bg logs --from-id N` resumes at frame N. When older output has been evicted, a `gap` frame reports how much was lost.
- `bg kill` sends `--signal` (default TERM) and sends KILL after `--grace` (default 5s).
- `bg wait` exits 0 once the command has exited, whatever its exit code, and fails on timeout.
- An exited command's output stays until `bg remove`. After that, requests for it return 410.
- Background commands do not survive a restart of the guest agent or a reboot of the VM. Use a systemd unit for services.
