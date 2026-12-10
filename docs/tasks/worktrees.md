# Worktrees

`dicer worktree` (alias `dicer wt`) pushes a git repository or linked worktree into a VM with a self-contained `.git`, and pulls the VM's commits back into the host branch. Work, or an agent, runs in the VM; you review and push from the host under your own identity.

## Push a repository into a VM

```bash
cd ~/src/myrepo

# Launch a VM and push the repository in; the VM's hostname is printed
dicer wt push --launch .

# Work in the VM
dicer shell vm-1

# Bring the commits back and fast-forward the host branch
dicer wt pull vm-1 .

git push
```

To push into an existing VM: `dicer wt push vm-1 .`

`--launch` needs `--hostgroup` when the daemon has more than one host group. `--tag k=v` tags the new VM, `--rm` makes it ephemeral, and `--depth N` copies only the last N commits.

## Push a linked worktree

To work on a branch in a VM while the main checkout stays as it is, create a linked worktree first:

```bash
cd ~/src/myrepo
git worktree add ../myrepo-feature -b feature
cd ../myrepo-feature

dicer wt push --launch .
dicer shell vm-1
dicer wt pull vm-1 .
```

A linked worktree's `.git` is a file pointing at the host repository, so it cannot simply be copied. `dicer wt push` clones the current branch into a staging directory on the host and sends that.

::: warning Do not edit the host worktree while a VM holds it
`dicer wt pull` refuses when the host worktree has uncommitted changes that differ from those it had at the push (or the last pull), unless `--force` is given. With `--force`, host changes are overwritten.
:::

## What is pushed

- The current branch, cloned with its history (or `--depth N` commits).
- The working tree: tracked files with their uncommitted changes, and untracked files that `.gitignore` does not ignore. Untracked files matching `.dicerignore` at the top of the worktree stay on the host. Staged and unstaged changes both arrive as unstaged changes. Submodule contents are not copied.
- One remote, `origin`, pointing at the https form of the branch's upstream (or of `origin`). SSH URLs are rewritten and credentials in URLs are dropped.
- `user.name`, `user.email` and a few harmless settings. Credential helpers, URL rewrites and hooks are not copied, and commit signing is turned off, as the VM has no signing keys.

The worktree lands at the same path under the guest user's home as under yours (`~/src/app` becomes `/home/ubuntu/src/app`), or under the guest's home by directory name when it is outside your home. An existing directory there is only replaced with `--force`. Git is installed in the VM when missing.

Push tags the VM with `wt.repo`, `wt.branch`, `wt.base`, `wt.path`, `wt.hostpath` and `wt.client`, and records its state in `.git/dicer/worktree.json` in the VM.

## What pull does

1. Checks the host worktree for changes since the push, as above.
2. Bundles the VM's commits since the push, and fetches them into `refs/dicer/<vm>/<branch>` on the host. No other host refs are touched.
3. Fast-forwards the host branch to the VM's HEAD. When that is not possible, pull stops and names the ref to merge by hand. `--force` saves the host HEAD as `refs/dicer/<vm>/previous-head` and resets the branch to the VM's. `--no-merge` stops after step 2.
4. Copies the VM's working tree over the host's, so `git status` on the host shows what it shows in the VM. `--no-files` skips this.

The host must be on the branch that was pushed. `-v` prints the pulled commits and commands to review them. The VM needs GNU tar.

Without a VM argument, pull uses the VM that holds the worktree at the path, pushed from this user and machine, or the one VM matching `--tag`.

## Listing

```bash
dicer wt list
```

lists VMs holding a pushed worktree, with the repository, branch, base commit and path in the VM. A `*` marks the VM holding the worktree of the current directory.

## With the agent commands

`dicer claude`, `dicer codex` and the other agent commands take `--worktree [PATH]` (alias `--wt`) to push the worktree into the new VM and start the agent there:

```bash
cd ~/src/myrepo
dicer opencode --worktree .
# the agent works and commits in the VM
dicer wt pull agents-1 .
```

An agent VM provisioned without a directory can receive a worktree later:

```bash
dicer opencode
dicer wt push agents-1 .
dicer opencode agents-1
```

Passing a plain directory to an agent command (`dicer opencode .`) copies files without a usable `.git`. Use `--worktree` for git repositories. See [Sandbox your agent in a microVM](/docs/getting-started/agent-sandbox).
