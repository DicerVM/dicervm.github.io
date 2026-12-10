<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

export interface TermLine {
  // cmd: typed after the prompt; out: printed; note: dimmed output
  kind: 'cmd' | 'out' | 'note'
  text: string
}

const props = withDefaults(
  defineProps<{
    lines: TermLine[]
    title?: string
    prompt?: string
    label: string
  }>(),
  { title: 'bash', prompt: '$' },
)

// Lines before `step` are complete, `step` is in progress, later ones are hidden.
// Server render and reduced motion show everything.
const step = ref(props.lines.length)
const typed = ref(0)
const done = ref(true)
const root = ref<HTMLElement | null>(null)

let run = 0
let observer: IntersectionObserver | null = null

const transcript = computed(() =>
  props.lines.map((l) => (l.kind === 'cmd' ? `${props.prompt} ${l.text}` : l.text)).join('\n'),
)

const wait = (ms: number, id: number) =>
  new Promise<boolean>((resolve) => setTimeout(() => resolve(id === run), ms))

async function play() {
  const id = ++run
  done.value = false
  step.value = 0
  typed.value = 0
  if (!(await wait(500, id))) return
  for (let i = 0; i < props.lines.length; i++) {
    const line = props.lines[i]
    step.value = i
    typed.value = 0
    if (line.kind === 'cmd') {
      if (i > 0 && !(await wait(700, id))) return
      for (let c = 1; c <= line.text.length; c++) {
        typed.value = c
        if (!(await wait(28 + Math.random() * 40, id))) return
      }
      if (!(await wait(380, id))) return
    } else {
      typed.value = line.text.length
      if (!(await wait(line.kind === 'note' ? 160 : 70, id))) return
    }
  }
  step.value = props.lines.length
  done.value = true
}

function state(i: number) {
  if (i < step.value) return 'done'
  if (i === step.value) return 'active'
  return 'hidden'
}

onMounted(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduce || !root.value) return
  step.value = 0
  typed.value = 0
  done.value = false
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer?.disconnect()
        observer = null
        play()
      }
    },
    { threshold: 0.4 },
  )
  observer.observe(root.value)
})

onBeforeUnmount(() => {
  run++
  observer?.disconnect()
})
</script>

<template>
  <figure ref="root" class="dv-term" :aria-label="label">
    <div class="dv-term-bar">
      <span class="dot" /><span class="dot" /><span class="dot" />
      <span class="title">{{ title }}</span>
      <button v-if="done && step === lines.length" class="replay" type="button" @click="play">
        Replay
      </button>
    </div>
    <pre class="sr-only">{{ transcript }}</pre>
    <pre class="dv-term-body" aria-hidden="true"><code>
      <span v-for="(l, i) in lines" :key="i" class="line" :class="[l.kind, state(i)]"
        ><template v-if="l.kind === 'cmd'"
          ><span class="prompt">{{ prompt }} </span
          ><span>{{ state(i) === 'active' ? l.text.slice(0, typed) : l.text }}</span
          ><span v-if="state(i) === 'active'" class="cursor" /><span
            v-if="state(i) === 'active'"
            class="rest"
            >{{ l.text.slice(typed) }}</span
          ></template
        ><template v-else>{{ l.text }}</template></span
      >
      <span class="line" :class="done ? 'done' : 'hidden'"
        ><span class="prompt">{{ prompt }} </span><span class="cursor idle"
      /></span>
    </code></pre>
  </figure>
</template>

<style scoped>
.dv-term {
  margin: 0;
  border: 1px solid var(--dv-term-border);
  border-radius: 10px;
  background: var(--dv-term-bg);
  overflow: hidden;
  min-width: 0;
}

.dv-term-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  background: var(--dv-term-bar);
  border-bottom: 1px solid var(--dv-term-border);
}

.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #3f444e;
}

.title {
  margin-left: 8px;
  color: var(--dv-term-muted);
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
}

.replay {
  margin-left: auto;
  padding: 2px 8px;
  border: 1px solid var(--dv-term-border);
  border-radius: 4px;
  color: var(--dv-term-muted);
  font-size: 12px;
  line-height: 18px;
}

.replay:hover,
.replay:focus-visible {
  color: var(--dv-term-fg);
  border-color: var(--dv-term-muted);
}

.dv-term-body {
  margin: 0;
  padding: 14px 16px 16px;
  overflow-x: auto;
  color: var(--dv-term-fg);
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  line-height: 1.65;
  white-space: normal;
}

.dv-term-body code {
  display: block;
  font: inherit;
  color: inherit;
  background: none;
  padding: 0;
}

.line {
  display: block;
  white-space: pre;
  min-height: 1.65em;
}

.line.hidden {
  visibility: hidden;
}

.line.note {
  color: var(--dv-term-muted);
}

.prompt {
  color: var(--dv-term-prompt);
  user-select: none;
}

.rest {
  visibility: hidden;
}

.cursor {
  display: inline-block;
  width: 0.55em;
  height: 1.15em;
  margin-bottom: -0.2em;
  background: var(--dv-term-prompt);
  opacity: 0.85;
}

.cursor.idle {
  animation: dv-blink 1.1s steps(1) infinite;
}

@keyframes dv-blink {
  50% {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .cursor.idle {
    animation: none;
  }
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
