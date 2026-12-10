<script setup lang="ts">
import AnimatedTerminal, { type TermLine } from './AnimatedTerminal.vue'
import CodePanel from './CodePanel.vue'

const heroSession: TermLine[] = [
  { kind: 'cmd', text: 'dicer vm add --name web --wait' },
  { kind: 'out', text: 'Hostname: sbox-1' },
  { kind: 'out', text: 'IP:       192.168.137.2' },
  { kind: 'cmd', text: 'dicer vm exec web -- uname -sr' },
  { kind: 'out', text: 'Linux 6.1.194' },
  { kind: 'cmd', text: "dicer vm exec web -- 'nproc; whoami'" },
  { kind: 'out', text: '2' },
  { kind: 'out', text: 'ubuntu' },
  { kind: 'cmd', text: 'dicer ls' },
  { kind: 'note', text: 'AGE  NAME  HOSTNAME  STATUS   IP             RAM   CPU  PERSIST  TAGS' },
  { kind: 'out', text: '9s   web   sbox-1    Running  192.168.137.2  2GiB  2    yes' },
]

const agentSession: TermLine[] = [
  { kind: 'cmd', text: 'dicer codex --worktree .' },
  { kind: 'note', text: ' INFO Created VM sbox-2 in host group sbox' },
  { kind: 'note', text: ' INFO VM sbox-2 is ready' },
  { kind: 'note', text: ' INFO Proxy: 192.168.222.1 (client sbox-2)' },
  { kind: 'note', text: ' INFO Copied git identity' },
  { kind: 'note', text: ' INFO Pushed worktree /home/ubuntu/src/app (branch fix-retry)' },
  { kind: 'note', text: ' INFO Installing Codex in sbox-2' },
]

const proxyCode = `# dicer.yaml: an isolated host group with a proxy
#   network: { mode: isolated, drop: ["0.0.0.0/0"] }
#   proxy: {}
sudo dicer up dicer.yaml

# a client for the VM; it reaches nothing yet
TOKEN=$(dicer proxy client create web-1)

# the proxy adds the API key, the VM never sees it
dicer proxy secret create llm \\
  --host api.example.com --value-file ./key
dicer proxy allow web-1 --host api.example.com \\
  --secret llm --path '/v1/*'

# read-only access to a package index for an hour
dicer proxy allow web-1 --host pypi.org \\
  --method GET --ttl 1h`

const sdkCode = `import { SlicerClient, GiB } from '@slicervm/sdk'

// SLICER_URL=http://127.0.0.1:8080
// SLICER_TOKEN=$(sudo cat /var/lib/dicer/auth/token)
const client = SlicerClient.fromEnv()

const vm = await client.vms.create(
  'sbox',
  { cpus: 1, ramBytes: GiB(1) },
  { wait: 'agent' },
)
const res = await vm.execBuffered({
  command: 'uname',
  args: ['-r'],
})
console.log(res.stdout)
await vm.delete()`

const quickStart = `git clone https://github.com/DicerVM/dicervm && cd dicervm
sudo scripts/setup-devmapper.sh --install --restart
cargo build --release -p dicerd
sudo ./target/release/dicer up examples/dicer.yaml`

const services = [
  { title: 'Docker', text: 'Docker installed by userdata or built into a custom image.', link: '/docs/examples/docker' },
  { title: 'Remote builds', text: 'A BuildKit instance in a VM for remote image builds.', link: '/docs/examples/buildkit' },
  { title: 'Jenkins', text: 'A Jenkins controller, or ephemeral build agents for an existing one.', link: '/docs/examples/jenkins' },
  { title: 'Kubernetes', text: 'A three-node k3s cluster with an optional load balancer.', link: '/docs/examples/ha-k3s' },
  { title: 'OpenFaaS', text: 'OpenFaaS CE or Pro with faas-cli, helm and stern.', link: '/docs/examples/openfaas' },
  { title: 'Pi-hole', text: 'A DNS ad blocker for the home network, set up by userdata.', link: '/docs/examples/pihole-adblock' },
  { title: 'Remote VS Code', text: 'VS Code server behind Microsoft\'s tunnels, for editing from any device.', link: '/docs/examples/remote-vscode' },
]
</script>

<template>
  <div class="dv-home">
    <!-- Hero -->
    <section class="hero">
      <div class="wrap hero-grid">
        <div class="hero-text">
          <p class="kicker">MPL-2.0 &middot; Linux &middot; Firecracker</p>
          <h1>Open-source microVMs on Firecracker</h1>
          <p class="lede">
            DicerVM is an open-source replacement for the SlicerVM daemon. It serves the same REST
            API, so the SlicerVM Go and TypeScript SDKs work with it unchanged.
          </p>
          <p class="compat">
            VMs run on Firecracker, with root filesystems in containerd's devmapper snapshotter,
            and are managed with the <code>dicer</code> CLI or the API.
          </p>
          <div class="actions">
            <a class="btn primary" href="/docs/getting-started/install">Get started</a>
            <a class="btn" href="https://github.com/DicerVM/dicervm">GitHub</a>
          </div>
        </div>
        <AnimatedTerminal
          class="hero-term"
          :lines="heroSession"
          title="dicer"
          label="Terminal session: create a VM and run commands in it"
        />
      </div>
    </section>

    <!-- Agent sandboxes -->
    <section class="band alt">
      <div class="wrap">
        <div class="split top">
          <div>
            <p class="kicker mono">dicer claude | codex | opencode | copilot | amp | pi</p>
            <h2>A VM for each coding agent</h2>
            <p class="intro">
              The agent commands create a VM, install the agent, bring your code in and attach to
              the session. The agent runs without permission prompts, since the VM is the boundary.
            </p>
            <a class="more" href="/docs/examples/coding-agents">Coding agents documentation</a>
          </div>
            <AnimatedTerminal
              :lines="agentSession"
              title="~/src/app"
              label="Terminal session: start Codex in a VM with the current git worktree"
            />
        </div>
          <div class="cards four">
            <div class="card">
              <h3>Credentials stay on the host</h3>
              <p>
                Claude Code, Codex, OpenCode and Copilot get placeholder credentials. The egress
                proxy adds the real token to their API requests and refreshes it.
              </p>
            </div>
            <div class="card">
              <h3>Worktrees in and out</h3>
              <p>
                <code>--worktree</code> pushes a git worktree with a <code>.git</code> of its own.
                <code>dicer wt pull</code> fetches the VM's commits and updates the host branch.
              </p>
            </div>
            <div class="card">
              <h3>Kept or thrown away</h3>
              <p>
                Sandboxes persist by default. With <code>--rm</code> the VM and its proxy client
                are deleted when the session ends.
              </p>
            </div>
            <div class="card">
              <h3>Detach and reattach</h3>
              <p>
                <code>--tmux remote</code> keeps the agent running in tmux inside the VM. Run the
                command again with the VM's name to attach.
              </p>
            </div>
          </div>
      </div>
    </section>

    <!-- Egress proxy -->
    <section class="band">
      <div class="wrap split reverse">
        <div>
          <p class="kicker mono">proxy: in dicer.yaml</p>
          <h2>Egress through an allow-list proxy</h2>
          <p class="intro">
            The daemon runs the proxy itself, for each host group with a <code>proxy:</code> block.
            With isolated networking and a drop rule, VMs can reach only the proxy, and the proxy
            forwards only what a rule allows.
          </p>
          <dl class="facts">
            <dt>Deny by default</dt>
            <dd>
              A client with no rules reaches nothing. Rules match a host and optionally methods,
              paths, ports and a TTL.
            </dd>
            <dt>Credential injection</dt>
            <dd>
              Bearer and basic secrets, and OAuth logins adopted from Claude Code, Codex, GitHub
              Copilot, xAI or a GitHub App, which the proxy refreshes. A secret is only sent to
              its own host.
            </dd>
            <dt>Audit mode</dt>
            <dd>
              <code>mode: audit</code> logs the first request of a denied connection and answers
              403 without sending it upstream, to find out which paths a workload needs.
            </dd>
            <dt>Transparent helper</dt>
            <dd>
              <code>dicer-agent proxy</code> in the guest routes traffic through the proxy for
              programs that ignore <code>HTTPS_PROXY</code>.
            </dd>
          </dl>
          <a class="more" href="/docs/proxy/overview">Proxy documentation</a>
        </div>
        <CodePanel :code="proxyCode" lang="sh" title="host" />
      </div>
    </section>

    <!-- Platform -->
    <section class="band alt">
      <div class="wrap split">
        <div>
          <p class="kicker mono">REST API</p>
          <h2>Build your own platform on it</h2>
          <p class="intro">
            The CLI is a client of the REST API, which follows SlicerVM's. The SlicerVM Go SDK
            (<code>github.com/slicervm/sdk</code>) and TypeScript SDK (<code>@slicervm/sdk</code>)
            work with DicerVM; their end-to-end tests are used to check compatibility.
          </p>
          <dl class="facts">
            <dt>Commits and forks</dt>
            <dd>
              <code>vm commit</code> saves a stopped VM's disk, or a running VM's memory as well
              with <code>--memory</code>. <code>vm fork</code> starts new VMs from a commit.
            </dd>
            <dt>Suspend and restore</dt>
            <dd>Persistent VMs can be suspended to disk and restored later.</dd>
            <dt>Exec, files and shells</dt>
            <dd>
              Commands, background jobs, file copies, shells and port forwards go through the guest
              agent over vsock.
            </dd>
          </dl>
          <a class="more" href="/docs/platform/overview">Platform documentation</a>
        </div>
        <CodePanel :code="sdkCode" lang="ts" title="main.ts" />
      </div>
    </section>

    <!-- Services -->
    <section class="band">
      <div class="wrap">
        <p class="kicker mono">examples</p>
        <h2>Long-running services</h2>
        <p class="intro">
          Persistent VMs keep their disks across daemon restarts. The examples set up common
          services:
        </p>
        <div class="cards services">
          <a v-for="s in services" :key="s.link" class="card link" :href="s.link">
            <h3>{{ s.title }}</h3>
            <p>{{ s.text }}</p>
          </a>
        </div>
      </div>
    </section>

    <!-- Open source -->
    <section class="band alt">
      <div class="wrap">
        <p class="kicker mono">MPL-2.0</p>
        <h2>Open source</h2>
        <p class="intro">
          DicerVM is licensed under MPL-2.0 and developed on GitHub. Bug reports and pull requests
          are welcome.
        </p>
        <ul class="repos">
          <li>
            <a href="https://github.com/DicerVM/dicervm">DicerVM/dicervm</a>
            <span>Daemon, CLI, guest agent, egress proxy and guest images.</span>
          </li>
          <li>
            <a href="https://github.com/DicerVM/agent-skills">DicerVM/agent-skills</a>
            <span>Skills that teach coding agents to use the <code>dicer</code> CLI.</span>
          </li>
          <li>
            <a href="https://github.com/DicerVM/dicervm.github.io">DicerVM/dicervm.github.io</a>
            <span>This site. The docs are forked from docs.slicervm.com under MIT.</span>
          </li>
          <li>
            <a href="https://github.com/DicerVM/dicervm/issues">Issues</a>
            <span>Bugs, missing API endpoints and SDK incompatibilities.</span>
          </li>
        </ul>
      </div>
    </section>

    <!-- Quick start -->
    <section class="band">
      <div class="wrap split">
        <div>
          <p class="kicker mono">quick start</p>
          <h2>Build and run</h2>
          <p class="intro">
            DicerVM needs a Linux host with <code>/dev/kvm</code>, containerd 2.x, Firecracker 1.10
            or newer, and a Rust toolchain with protoc and Node.js for the build.
          </p>
          <p class="intro">
            Then create a VM from a second terminal with
            <code>sudo ./target/release/dicer vm add --wait --shell</code>.
          </p>
          <div class="actions">
            <a class="btn primary" href="/docs/getting-started/install">Installation guide</a>
            <a class="btn" href="/docs/">Read the docs</a>
          </div>
        </div>
        <CodePanel :code="quickStart" lang="sh" title="host" />
      </div>
    </section>
  </div>
</template>

<style scoped>
.dv-home {
  --dv-wrap: 1152px;
}

.wrap {
  max-width: var(--dv-wrap);
  margin: 0 auto;
  padding: 0 24px;
}

@media (min-width: 768px) {
  .wrap {
    padding: 0 48px;
  }
}

section {
  padding: 72px 0;
}

@media (min-width: 960px) {
  section {
    padding: 96px 0;
  }
}

.band.alt {
  background: var(--vp-c-bg-alt);
  border-top: 1px solid var(--vp-c-divider);
  border-bottom: 1px solid var(--vp-c-divider);
}

/* hero */

.hero {
  padding-top: 48px;
  position: relative;
  overflow: hidden;
}

.hero::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image: linear-gradient(var(--vp-c-divider) 1px, transparent 1px),
    linear-gradient(90deg, var(--vp-c-divider) 1px, transparent 1px);
  background-size: 32px 32px;
  mask-image: radial-gradient(ellipse 70% 60% at 70% 40%, #000 20%, transparent 75%);
  opacity: 0.55;
  pointer-events: none;
}

.hero-grid {
  position: relative;
  display: grid;
  gap: 40px;
  align-items: center;
}

@media (min-width: 960px) {
  .hero {
    padding-top: 80px;
  }

  .hero-grid {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 56px;
  }
}

h1 {
  margin: 12px 0 20px;
  font-size: 38px;
  line-height: 1.12;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--vp-c-text-1);
}

@media (min-width: 640px) {
  h1 {
    font-size: 46px;
  }
}

.lede {
  font-size: 18px;
  line-height: 1.6;
  color: var(--vp-c-text-1);
}

.compat {
  margin-top: 12px;
  font-size: 15px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}

.kicker {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--vp-c-brand-1);
}

.kicker.mono {
  font-family: var(--vp-font-family-mono);
  font-weight: 500;
  overflow-wrap: anywhere;
}

h2 {
  margin: 8px 0 16px;
  font-size: 30px;
  line-height: 1.2;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: var(--vp-c-text-1);
}

h3 {
  margin: 0 0 6px;
  font-size: 16px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.intro {
  max-width: 640px;
  font-size: 16px;
  line-height: 1.7;
  color: var(--vp-c-text-2);
}

.intro + .intro {
  margin-top: 12px;
}

code {
  font-family: var(--vp-font-family-mono);
  font-size: 0.875em;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--vp-c-gray-soft);
  color: var(--vp-c-text-1);
  overflow-wrap: anywhere;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 28px;
}

.btn {
  display: inline-block;
  padding: 0 20px;
  line-height: 40px;
  border-radius: 8px;
  border: 1px solid var(--vp-c-divider);
  font-size: 14px;
  font-weight: 600;
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg);
  transition: border-color 0.2s, background-color 0.2s;
}

.btn:hover {
  border-color: var(--vp-c-brand-2);
}

.btn.primary {
  border-color: transparent;
  color: #fff;
  background: var(--vp-button-brand-bg);
}

.btn.primary:hover {
  background: var(--vp-button-brand-hover-bg);
}

.more {
  display: inline-block;
  margin-top: 20px;
  font-size: 14px;
  font-weight: 600;
  color: var(--vp-c-brand-1);
}

.more::after {
  content: ' \2192';
}

/* layout helpers */

.split {
  display: grid;
  gap: 40px;
  align-items: start;
  margin-top: 32px;
}

.wrap.split {
  margin-top: 0;
  align-items: center;
}

@media (min-width: 960px) {
  .split {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 56px;
  }

  .split.reverse > :first-child {
    order: 2;
  }
}

.cards {
  display: grid;
  gap: 16px;
}

.cards.four {
  margin-top: 40px;
}

@media (min-width: 640px) {
  .cards.four {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (min-width: 1100px) {
  .cards.four {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.split.top {
  margin-top: 0;
  align-items: center;
}

.cards.services {
  margin-top: 32px;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
}

.card {
  padding: 18px 20px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg);
}

.card p {
  margin: 0;
  font-size: 14px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}

.card.link {
  display: block;
  transition: border-color 0.2s;
}

.card.link:hover {
  border-color: var(--vp-c-brand-2);
}

.card.link h3::after {
  content: ' \2192';
  color: var(--vp-c-brand-1);
}

.facts {
  margin: 24px 0 0;
}

.facts dt {
  font-size: 15px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.facts dd {
  margin: 2px 0 16px;
  font-size: 15px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}

.repos {
  margin: 28px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 1px;
  max-width: 760px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  overflow: hidden;
  background: var(--vp-c-divider);
}

.repos li {
  display: grid;
  gap: 4px;
  padding: 14px 20px;
  background: var(--vp-c-bg);
}

@media (min-width: 768px) {
  .repos li {
    grid-template-columns: 240px 1fr;
    gap: 16px;
  }
}

.repos a {
  font-family: var(--vp-font-family-mono);
  font-size: 14px;
  font-weight: 500;
  color: var(--vp-c-brand-1);
}

.repos span {
  font-size: 14px;
  color: var(--vp-c-text-2);
}

@media (prefers-reduced-motion: reduce) {
  .btn,
  .card.link {
    transition: none;
  }
}
</style>
