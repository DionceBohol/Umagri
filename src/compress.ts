// Preserve small files, videos and animated uploads. Compression is optional
// on browsers without bitmap decoding or WebP encoding.
export async function compressPhoto(file:File):Promise<File> {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) ||
      file.size < 200 * 1024 || typeof createImageBitmap !== 'function') return file
  let bitmap:ImageBitmap | undefined
  try {
    if (file.type !== 'image/jpeg') {
      const header = await file.slice(0,65536).text()
      if (file.type === 'image/webp' ? header.includes('ANIM') :
          header.includes('acTL') || !header.includes('IDAT')) return file
    }
    bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
    const blob = await new Promise<Blob|null>(resolve => canvas.toBlob(resolve,'image/webp',0.86))
    if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return file
    return new File([blob],'report.webp',{type:blob.type})
  } catch {
    return file
  } finally {
    bitmap?.close()
  }
}
