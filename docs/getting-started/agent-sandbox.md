# Sandbox your agent in a microVM

`dicer claude`, `dicer codex` and the other agent commands run a coding agent inside a VM of its own. The agent can install packages and run in its most permissive mode without access to your SSH keys, cloud credentials or other files on your machine. When it is done, you pull its commits back and push them yourself.

To keep the agent on your machine and have it launch VMs for its work, see [Give your agent its own computer](/docs/getting-started/agent-computer).

## Commands

| Command | Agent | Credentials through the proxy |
|---------|-------|-------------------------------|
| `dicer claude` | [Claude Code](https://code.claude.com/docs/en/overview) | yes |
| `dicer codex` | [Codex](https://github.com/openai/codex) | yes |
| `dicer opencode` | [OpenCode](https://opencode.ai/) | yes |
| `dicer copilot` | [GitHub Copilot CLI](https://github.com/github/copilot-cli) | yes |
| `dicer amp` | [Amp](https://ampcode.com/) | no |
| `dicer pi` | Pi | no |
| `dicer workspace` (`ws`) | none, a plain shell | no |

All of them take the same flags. Agents start in their permissive modes (`claude --dangerously-skip-permissions`, `codex --dangerously-bypass-approvals-and-sandbox`, `copilot --allow-all-tools`, `amp --dangerously-allow-all`), since the VM is the sandbox.

## Host group setup

The agent's login stays on the host. The daemon's egress proxy holds it and adds it to the agent's API requests, so the VM only gets placeholder credentials. This needs a host group with a proxy, preferably in isolated mode with all other egress dropped:

```bash
dicer new agents --count 0 --net isolated --drop 0.0.0.0/0 --proxy > dicer.yaml
sudo dicer up
```

The host group in the generated config:

```yaml
  - name: agents
    count: 0
    vcpu: 2
    ram_gb: 4
    network:
      mode: isolated
      tap_prefix: agents
      drop:
      - 0.0.0.0/0
    ca:
      generate: true
    proxy: {}
```

`proxy: {}` uses the defaults: the proxy listens on 192.168.222.1, ports 3128 and 3129, and the VMs are allowed to reach those ports despite the `drop` rule. See [Proxy](/docs/proxy/overview) for the proxy's settings.

Amp, Pi and `dicer workspace` get no credentials; log in inside the VM. `--copy-credentials` copies the agent's credential files from your home into the VM instead of using the proxy. Anything in the VM can then read them.

## Just the agent

```bash
dicer opencode
```

```
Provisioned VM: agents-1 (no workspace copied)
Push a worktree: dicer wt push agents-1 .
Attach:          dicer opencode agents-1
To delete:       dicer vm delete agents-1
```

This creates a VM, installs the agent and stops. Nothing from the current directory is copied. Attach when ready:

```bash
dicer opencode agents-1
```

`--name` gives the VM a name to use instead of the hostname. `--hostgroup` picks the host group when the daemon has more than one.

On the first launch of an agent with proxy credentials, the agent's own login runs on the host, with its configuration in `~/.config/dicer/logins/AGENT`. `--login` logs in again, `--credentials FILE` hands an existing credentials file to the proxy, and `--adopt-host-credentials` hands over the agent's own login on the host (which logs that agent out once the proxy refreshes the token).

## With your repository

From a git repository, add `--worktree`:

```bash
cd ~/src/arkade
dicer opencode --worktree . --name arkade-sbx
```

The repository is pushed into the VM with a self-contained `.git`, as `dicer wt push` does, at the same path relative to the guest user's home (`~/src/arkade` becomes `/home/ubuntu/src/arkade`). Your git `user.name`, `user.email` and harmless preferences are copied; credential helpers, URL rewrites and signing settings are not. The agent can commit as it works.

To bring the commits back, run from your checkout:

```bash
dicer wt pull arkade-sbx .
git log --oneline -2
```

Your branch is fast-forwarded to the VM's. Review the changes and push them from your machine. See [Worktrees](/docs/tasks/worktrees).

## Without a git repository

Pass a directory without `--worktree` to copy it in, for example `dicer claude ./my-project`, or `dicer workspace ./my-project` for a shell. Patterns in `.dicerignore` at the directory's root (gitignore syntax without `!`) are left out. Copy results back with `dicer cp -r`.

## Sessions

`--tmux` picks how the session runs:

- `none` (default): the agent runs on a terminal in the guest. Quitting the agent, or `Ctrl+]`, ends the session.
- `remote`: the agent runs in tmux inside the VM, so it keeps running when you detach. Running the command again reattaches.
- `local`: tmux on the host, with the agent in one pane and a shell in the VM in the other.

## Coming back later

Sandboxes are persistent. Reattach by name, or open a shell alongside the agent:

```bash
dicer opencode arkade-sbx
dicer shell arkade-sbx
```

Delete the sandbox when you have what you need. `dicer vm delete` leaves the VM's proxy client in place; remove it too:

```bash
dicer vm delete arkade-sbx
dicer proxy client delete agents-1
```

The proxy client is named after the VM's hostname. With `--rm` at launch, the VM is non-persistent and is deleted, with its proxy client, when the session ends.

## Network access

The VM's proxy client allows the agent's API host, DNS over HTTPS to `cloudflare-dns.com`, and for 30 minutes the download hosts the install step needs. Nothing else is allowed. Add rules for package registries and the like:

```bash
dicer proxy allow agents-1 --host registry.npmjs.org
```

See [Proxy](/docs/proxy/overview).
