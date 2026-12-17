import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

export async function downloadTextFile(name: string, contents: string, mimeType: string): Promise<void> {
  const safeName = name.replace(/[\\/\0-\x1f:*?"<>|]/g, '_').replace(/^\.+/, '').slice(0, 180) || 'kao-ai-export.txt'

  if (Capacitor.isNativePlatform()) {
    const file = await Filesystem.writeFile({
      path: safeName,
      data: contents,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
      recursive: true,
    })
    await Share.share({
      title: safeName,
      files: [file.uri],
    })
    return
  }

  const url = URL.createObjectURL(new Blob([contents], { type: mimeType }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = safeName
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
