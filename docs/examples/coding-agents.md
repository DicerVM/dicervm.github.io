# Sandboxing coding agents

A coding agent in a VM gets its own kernel and filesystem, and cannot read your SSH keys, cloud credentials or browser sessions. It can run in its most permissive mode, since the VM is the boundary.

## Agent commands

`dicer claude`, `dicer codex`, `dicer opencode`, `dicer copilot`, `dicer amp`, `dicer pi` and `dicer workspace` create a VM, install the agent, copy in a directory or push a git worktree, and attach to the session. For Claude Code, Codex, OpenCode and Copilot the login stays on the host: the daemon's egress proxy adds it to the agent's API requests, and the VM gets placeholder credentials. See [Sandbox your agent in a microVM](/docs/getting-started/agent-sandbox).

```bash
cd ~/src/app
dicer claude --worktree .
```

`dicer workspace` does the same with a plain shell and no agent, for tools the commands do not cover.

## Run an agent without attaching

Without an argument, an agent command creates the VM, installs the agent and stops. The VM is then driven with `dicer wt` and `dicer vm exec`:

```bash
cd ~/src/app
dicer claude --name job-1
dicer wt push job-1 .
```

The worktree lands at the same path under the guest's home, here `/home/ubuntu/src/app`. `~/.dicer/claude.sh` sets the agent's environment, including the proxy settings; arguments to it run instead of the agent:

```bash
cat > task.sh <<'EOF'
cd ~/src/app
claude --dangerously-skip-permissions -p "Write tests for main.go"
EOF

dicer vm cp task.sh job-1:/home/ubuntu/task.sh
dicer vm exec job-1 -- ~/.dicer/claude.sh bash /home/ubuntu/task.sh
```

Bring the agent's commits back, then delete the VM and its proxy client, which is named after the VM's hostname:

```bash
dicer wt pull job-1 .

HOST=$(dicer vm describe job-1 --json | jq -r .hostname)
dicer vm delete job-1
dicer proxy client delete "$HOST"
```

## Install an agent by hand

In a VM created with `dicer vm add`, install agents yourself. The `dicer-systemd` image does not include arkade; install it first:

```bash
dicer vm shell sbox-1
curl -SLs https://get.arkade.dev | sudo bash
sudo arkade get claude opencode --path /usr/local/bin
```

Credentials are then up to you: log in inside the VM, set an API key in the VM's environment, or keep the key on the host with [secret injection](/docs/proxy/secret-injection) and route the VM through the proxy with the [guest helper](/docs/proxy/transparent).

## See also

* [Sandbox your agent in a microVM](/docs/getting-started/agent-sandbox)
* [Give your agent its own computer](/docs/getting-started/agent-computer)
* [Worktrees](/docs/tasks/worktrees)
