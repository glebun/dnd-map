import { UI_TEXT } from '../content/uiText'

export interface ImageDimensions {
  width: number
  height: number
}

/**
 * Определяет натуральные размеры изображения (включая SVG с width/height или viewBox)
 * через new Image(). Обработчики снимаются после завершения/таймаута, чтобы не было утечек.
 */
export function detectImageDimensions(url: string, timeoutMs = 12000): Promise<ImageDimensions> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    let settled = false

    const cleanup = (): void => {
      window.clearTimeout(timer)
      image.onload = null
      image.onerror = null
    }

    const finishError = (): void => {
      if (settled) return
      settled = true
      cleanup()
      reject(new Error(UI_TEXT.studioDimensionsError))
    }

    const timer = window.setTimeout(finishError, timeoutMs)

    image.onload = (): void => {
      if (settled) return
      const width = image.naturalWidth
      const height = image.naturalHeight
      if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        finishError()
        return
      }
      settled = true
      cleanup()
      resolve({ width: Math.round(width), height: Math.round(height) })
    }

    image.onerror = (): void => {
      finishError()
    }

    image.src = url
  })
}
