# Give your agent its own computer

The coding agent keeps running on your machine. When it needs somewhere to build, test or install software, it launches a DicerVM VM with the `dicer` CLI and works there.

Uses:

- testing changes end to end in a clean environment,
- trying packages and tools without installing them on your machine,
- running code with egress filtering or auditing through the [egress proxy](/docs/proxy/overview).

To run the agent itself inside a VM instead, see [Sandbox your agent in a microVM](/docs/getting-started/agent-sandbox).

## Before you start

The daemon has to be running; follow the [walkthrough](/docs/getting-started/walkthrough) up to step 2. Starting it needs `sudo`, so start it yourself rather than asking the agent to.

The agent runs `dicer` as your user, so it needs to read the API token. Set `DICER_TOKEN_FILE` in the agent's environment as described in [Running dicer commands without sudo](/docs/getting-started/install#running-dicer-commands-without-sudo).

## Install the agent skills

[DicerVM/agent-skills](https://github.com/DicerVM/agent-skills) teaches the agent to launch VMs, run commands in them, copy files in and out, and clean up.

For agents that support the `skills` installer:

```bash
npx skills add DicerVM/agent-skills
```

In Claude Code:

```
/plugin marketplace add DicerVM/agent-skills
/plugin install use-dicer@dicer
```

## What the agent runs

Given a task such as "Spin up a VM using the dicer skill, clone alexellis/arkade into it and build it", the agent uses the same commands you would:

```bash
# Find the host groups
dicer vm group

# Launch a named VM and wait for its agent
dicer vm add vm --name arkade --tag workflow=arkade --wait

# Work inside it
dicer vm exec arkade -- "git clone https://github.com/alexellis/arkade.git"

# Run a long build in the background and wait for it
dicer vm bg exec arkade --cwd /home/ubuntu/arkade --shell /bin/bash -- "make build"
dicer vm bg wait arkade EXEC_ID --timeout 10m

# Copy the result back
dicer cp -r arkade:~/arkade/bin ./bin
```

`dicer vm bg exec` prints the exec ID that `bg wait` and `bg logs` take. A background command keeps running when the client exits, so a slow build does not depend on the agent's own command timeout.

## Check its work

The VM is still there afterwards:

```bash
dicer ls
dicer shell arkade
```

VMs created with `dicer vm add` are persistent, so you and the agent can return to them. Delete them when done with `dicer vm delete arkade`, or ask the agent for VMs with `--rm`, which are deleted when they stop.

## Tips

- Ask for VMs by name ("in a VM called tests"). The agent passes `--name`, and both of you can use the name afterwards.
- Ask for throwaway VMs when nothing needs to be kept.
- For repositories, `dicer wt push` and `dicer wt pull` move a git worktree into the VM and its commits back. See [Worktrees](/docs/tasks/worktrees).
