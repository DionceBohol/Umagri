import './migratePreferences'
import { compressPhoto } from './compress'
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const preference = 'umagri.remember'
// Keep temporary sign-ins tab-local, even when another tab remembers a login.
const sessionKey=url ? 'sb-'+new URL(url).hostname.split('.')[0]+'-auth-token' : ''
function storage(){
  const mode=sessionStorage.getItem(preference)
  if(mode!==null) return mode==='true'?localStorage:sessionStorage
  if(sessionStorage.getItem(sessionKey)) return sessionStorage
  return localStorage.getItem(preference)==='true'?localStorage:sessionStorage
}
export function remember(enabled:boolean){
  sessionStorage.setItem(preference,String(enabled))
}

export const db = url && key?.startsWith('sb_publishable_') ? createClient(url, key, {
  auth: {
    storageKey:sessionKey,
    storage: {
      getItem(key) { return storage().getItem(key) },
      setItem(key,value) {
        const target=storage()
        target.setItem(key,value)
        if(key===sessionKey){
          sessionStorage.setItem(preference,String(target===localStorage))
          if(target===localStorage){
            localStorage.setItem(preference,'true')
            sessionStorage.removeItem(key)
          }
        }
      },
      removeItem(key) { storage().removeItem(key) }
    }
  }
}) : null

export const formats = new Map([
  ['image/jpeg','jpg'], ['image/png','png'], ['image/webp','webp'],
  ['video/mp4','mp4'], ['video/webm','webm'], ['video/quicktime','mov']
])
export const bucket = db?.storage.from('farmsense-reports')

type Fields = { title:string; category:'Crop'|'Livestock'; details:string; shared:boolean; region:string }
export async function saveReport(userId:string, fields:Fields, file?:File) {
  if (!db || !bucket) throw Error('Sign in to submit a report.')
  const path = file ? await uploadAttachment(userId,file) : null
  const {error} = await db.from('farm_reports').insert({...fields, media_path:path})
  if (error) {
    if (path) await bucket.remove([path])
    if(error.code==='PGRST204') throw Error('Report categories need a database update. Run report-categories.sql in Supabase.')
    throw Error('Could not save the report. Check your timeline and the Supabase setup before retrying.')
  }
}

export async function uploadAttachment(userId:string,file:File){
  if(!bucket) throw Error('Storage unavailable.')
  const ext = formats.get(file.type)
  if (!ext || file.size === 0 || file.size > 25 * 1024 * 1024) {
    throw Error('Choose a JPEG, PNG, WebP, MP4, WebM or MOV file up to 25 MB.')
  }
  const upload = await compressPhoto(file)
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const id = Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('')
  const path = userId + '/' + id + '.' + formats.get(upload.type)
  const {error} = await bucket.upload(path, upload, {contentType:upload.type})
  if (error) throw Error('Upload failed. Check the file, connection and storage setup.')
  return path
}
