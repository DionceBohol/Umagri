import { bucket } from './supabase'

const cacheKey = 'umagri.reportMedia'
type Entry = { url:string; expires:number }
const links = new Map<string,Entry>()
const pending = new Map<string,Promise<string>>()
let viewer = ''

export function setMediaViewer(id?:string) {
  viewer = import.meta.env.VITE_SUPABASE_URL + '/' + (id || 'guest')
  links.clear()
  pending.clear()
  try {
    const saved = JSON.parse(sessionStorage.getItem(cacheKey) || 'null')
    if (saved?.viewer === viewer) {
      for (const [path,entry] of saved.links) {
        if (entry.expires > Date.now() && entry.url.startsWith(import.meta.env.VITE_SUPABASE_URL + '/storage/v1/')) links.set(path,entry)
      }
    } else sessionStorage.removeItem(cacheKey)
  } catch { /* Storage may be disabled. */ }
}

function persist() {
  try {
    sessionStorage.setItem(cacheKey, JSON.stringify({viewer,links:[...links]}))
  } catch { /* Keep the in-memory cache. */ }
}

export function forgetMedia(path:string) {
  links.delete(path)
  pending.delete(path)
  persist()
}

async function signedUrl(path:string):Promise<string> {
  const hit = links.get(path)
  if (hit && hit.expires > Date.now()) return hit.url
  const existing = pending.get(path)
  if (existing) return existing
  if (!bucket) throw Error('Storage unavailable')
  // Leave five minutes for downloads and clock differences.
  const expires = Date.now() + 55 * 60 * 1000
  const request = bucket.createSignedUrl(path,3600).then(({data}) => {
    if (!data?.signedUrl) throw Error('Attachment unavailable')
    if (pending.get(path) === request) {
      links.delete(path)
      links.set(path,{url:data.signedUrl,expires})
      if (links.size > 60) links.delete(links.keys().next().value!)
      persist()
    }
    return data.signedUrl
  }).finally(() => {
    if (pending.get(path) === request) pending.delete(path)
  })
  pending.set(path,request)
  return request
}

export function reportMedia(path:string, title:string, mode:'first'|'feed'|'preview') {
  const preview = mode === 'preview'
  const media = /\.(mp4|webm|mov)$/i.test(path) ? document.createElement('video') : new Image()
  if (media instanceof HTMLVideoElement) {
    media.controls = !preview
    media.muted = preview
    media.playsInline = true
    media.preload = 'metadata'
  } else {
    media.alt = preview ? '' : title
    media.decoding = 'async'
    media.loading = mode === 'first' ? 'eager' : 'lazy'
  }

  async function load(retry = true) {
    try {
      const url = await signedUrl(path)
      if (!media.isConnected) return
      media.onerror = () => {
        if (!media.isConnected) return
        if (retry) {
          forgetMedia(path)
          void load(false)
        } else if (preview) media.remove()
        else {
          const link = document.createElement('a')
          link.href = url
          link.textContent = 'Open attachment'
          media.replaceWith(link)
        }
      }
      media.src = url
    } catch {
      if (preview) media.remove()
      else media.replaceWith('Attachment unavailable.')
    }
  }

  if (mode === 'first' || !('IntersectionObserver' in window)) void load()
  else {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect()
        void load()
      }
    },{rootMargin:'300px 0px'})
    observer.observe(media)
  }
  return media
}
