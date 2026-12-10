import { defineConfig } from 'vitepress'
import { sidebar } from './sidebar.mts'

export default defineConfig({
  title: 'DicerVM',
  description: 'Open-source replacement for the SlicerVM daemon: the same REST API, on Firecracker and containerd devmapper',
  lang: 'en-US',
  base: '/',
  cleanUrls: true,
  lastUpdated: false,
  srcExclude: ['README.md'],
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    ['meta', { name: 'theme-color', content: '#0f766e' }],
  ],
  markdown: {
    theme: { light: 'github-light', dark: 'github-dark' },
  },
  themeConfig: {
    logo: { src: '/logo-mark.svg', alt: '' },
    siteTitle: 'DicerVM',
    nav: [
      { text: 'Docs', link: '/docs/', activeMatch: '^/docs/(?!examples/)' },
      { text: 'Examples', link: '/docs/examples/', activeMatch: '^/docs/examples/' },
      { text: 'GitHub', link: 'https://github.com/DicerVM/dicervm' },
    ],
    sidebar: { '/docs/': sidebar },
    search: { provider: 'local' },
    editLink: {
      pattern: 'https://github.com/DicerVM/dicervm.github.io/edit/main/:path',
      text: 'Edit this page on GitHub',
    },
    socialLinks: [{ icon: 'github', link: 'https://github.com/DicerVM/dicervm' }],
    outline: { level: [2, 3] },
    footer: {
      message:
        'SlicerVM is a trademark of OpenFaaS Ltd. DicerVM is not affiliated. ' +
        'MIT-licensed docs, forked from <a href="https://github.com/slicervm/docs.slicervm.com">docs.slicervm.com</a>.',
      copyright: 'DicerVM is licensed under MPL-2.0.',
    },
  },
})
