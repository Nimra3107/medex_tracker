import { fileURLToPath } from 'node:url'

export default {
  // For prescription photo uploads
  experimental: { serverActions: { bodySizeLimit: '5mb' } },
  // a stray package-lock.json in C:\Users\it made Next.js guess the wrong project root; pin it to this folder
  turbopack: { root: fileURLToPath(new URL('.', import.meta.url)) },
}
