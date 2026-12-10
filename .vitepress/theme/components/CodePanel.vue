<script setup lang="ts">
import { computed } from 'vue'

// A static code block with light highlighting for the landing page.
const props = defineProps<{ code: string; lang: 'ts' | 'sh'; title?: string }>()

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const KEYWORDS = /^(import|from|const|await|new|export|return)$/

const html = computed(() => {
  const re =
    props.lang === 'ts'
      ? /(\/\/[^\n]*)|('[^'\n]*'|"[^"\n]*")|([A-Za-z_$][\w$]*)|(\d+)|([\s\S])/g
      : /(#[^\n]*)|('[^'\n]*'|"[^"\n]*")|(\S+)|([\s\S])/g
  let out = ''
  let firstWord = true
  for (const m of props.code.trimEnd().matchAll(re)) {
    const [tok, comment, str, word, num] = m
    if (comment) out += `<span class="c">${esc(comment)}</span>`
    else if (str) out += `<span class="s">${esc(str)}</span>`
    else if (word && props.lang === 'ts') {
      out += KEYWORDS.test(word) ? `<span class="k">${word}</span>` : esc(word)
    } else if (word && props.lang === 'sh') {
      if (word.startsWith('-')) out += `<span class="f">${esc(word)}</span>`
      else if (firstWord && !word.includes('=')) out += `<span class="k">${esc(word)}</span>`
      else out += esc(word)
      firstWord = word === 'sudo' || word === '&&'
      continue
    } else if (num) out += `<span class="n">${num}</span>`
    else out += esc(tok)
    if (props.lang === 'sh' && tok === '\n') firstWord = true
  }
  return out
})
</script>

<template>
  <figure class="dv-code">
    <figcaption v-if="title">{{ title }}</figcaption>
    <pre><code v-html="html" /></pre>
  </figure>
</template>

<style scoped>
.dv-code {
  margin: 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
  overflow: hidden;
  min-width: 0;
}

figcaption {
  padding: 8px 16px;
  border-bottom: 1px solid var(--vp-c-divider);
  color: var(--vp-c-text-2);
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
}

pre {
  margin: 0;
  padding: 14px 16px;
  overflow-x: auto;
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  line-height: 1.65;
  color: var(--vp-c-text-1);
}

pre :deep(.k) {
  color: var(--dv-indigo);
}

pre :deep(.s) {
  color: var(--vp-c-brand-1);
}

pre :deep(.c) {
  color: var(--vp-c-text-3);
}

pre :deep(.f) {
  color: var(--vp-c-text-2);
}

pre :deep(.n) {
  color: #b45309;
}

.dark pre :deep(.n) {
  color: #fbbf24;
}
</style>
