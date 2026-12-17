/**
 * Solo para el navegador (usa Image y canvas).
 * Imágenes de los peces para la vista 3D. Revisa las fotos de Inventario para
 * encontrar una sin fondo (un recorte) y mide dónde está el pez dentro de cada
 * imagen, para mostrar solo esa parte y sin estirarla.
 */

/** Parte de la imagen donde está el pez, en fracciones (0 a 1) desde la esquina superior izquierda. */
export interface ImageBounds {
  x: number
  y: number
  width: number
  height: number
}

export interface ImageShape {
  /** Las cuatro esquinas son transparentes: la imagen no tiene fondo. */
  isCutout: boolean
  bounds: ImageBounds
  /** Ancho entre alto del pez, en píxeles reales. */
  aspect: number
}

/** Tamaño del canvas en el que se revisa cada imagen (lado más largo). */
const SAMPLE_SIZE = 128
/** Por debajo de este alfa (0 a 255) un píxel se cuenta como transparente. */
const CORNER_ALPHA = 10
const CONTENT_ALPHA = 24

// Resultado por URL: null si la imagen no se pudo revisar.
const shapes = new Map<string, ImageShape | null>()
const pending = new Map<string, Promise<ImageShape | null>>()

/** Mide una imagen ya cargada. Devuelve null si el canvas no la deja leer. */
function measure(image: HTMLImageElement): ImageShape | null {
  const naturalWidth = image.naturalWidth || image.width
  const naturalHeight = image.naturalHeight || image.height
  if (!naturalWidth || !naturalHeight) return null

  const ratio = Math.min(1, SAMPLE_SIZE / Math.max(naturalWidth, naturalHeight))
  const width = Math.max(1, Math.round(naturalWidth * ratio))
  const height = Math.max(1, Math.round(naturalHeight * ratio))

  try {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return null
    context.drawImage(image, 0, 0, width, height)
    // Lanza un error si la imagen viene de otro dominio sin permiso (CORS).
    const { data } = context.getImageData(0, 0, width, height)
    const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3]

    const isCutout = [alpha(0, 0), alpha(width - 1, 0), alpha(0, height - 1), alpha(width - 1, height - 1)]
      .every(value => value <= CORNER_ALPHA)

    let left = width
    let top = height
    let right = -1
    let bottom = -1
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (alpha(x, y) < CONTENT_ALPHA) continue
        if (x < left) left = x
        if (x > right) right = x
        if (y < top) top = y
        if (y > bottom) bottom = y
      }
    }
    // Imagen totalmente transparente: no hay pez que mostrar.
    if (right < 0) return null

    // Un píxel de margen para no cortar el borde del pez.
    left = Math.max(0, left - 1)
    top = Math.max(0, top - 1)
    right = Math.min(width - 1, right + 1)
    bottom = Math.min(height - 1, bottom + 1)

    const bounds = {
      x: left / width,
      y: top / height,
      width: (right - left + 1) / width,
      height: (bottom - top + 1) / height,
    }
    return {
      isCutout,
      bounds,
      aspect: (bounds.width * naturalWidth) / (bounds.height * naturalHeight),
    }
  } catch {
    return null
  }
}

/** Lo ya medido de una URL; undefined si todavía no se revisó. */
export function cachedImageShape(url: string): ImageShape | null | undefined {
  return shapes.get(url)
}

/** Mide una imagen que ya está cargada (por ejemplo, la de una textura) y guarda el resultado. */
export function imageShapeFrom(url: string, image: unknown): ImageShape | null {
  const cached = shapes.get(url)
  if (cached !== undefined) return cached
  if (typeof HTMLImageElement === 'undefined' || !(image instanceof HTMLImageElement)) return null
  const shape = measure(image)
  shapes.set(url, shape)
  return shape
}

/** Carga y mide una imagen una sola vez por URL. Si no carga, da null. */
export function loadImageShape(url: string): Promise<ImageShape | null> {
  const cached = shapes.get(url)
  if (cached !== undefined) return Promise.resolve(cached)
  const inFlight = pending.get(url)
  if (inFlight) return inFlight
  if (typeof window === 'undefined') return Promise.resolve(null)

  const promise = new Promise<ImageShape | null>(resolve => {
    const image = new Image()
    // Igual que el cargador de texturas de three.js, para que el navegador reuse la misma descarga.
    image.crossOrigin = 'anonymous'
    image.decoding = 'async'
    image.onload = () => resolve(measure(image))
    image.onerror = () => resolve(null)
    image.src = url
  }).then(shape => {
    shapes.set(url, shape)
    pending.delete(url)
    return shape
  })
  pending.set(url, promise)
  return promise
}

// Un JPG nunca tiene transparencia: no vale la pena descargarlo para revisarlo.
function cutoutCandidates(urls: string[]) {
  return urls.filter(url => !/\.jpe?g(?:[?#]|$)/i.test(url))
}

/** Primera foto sin fondo de la lista, sin cargar nada. undefined si falta revisar alguna. */
export function cachedCutout(urls: string[]): string | null | undefined {
  for (const url of cutoutCandidates(urls)) {
    const shape = shapes.get(url)
    if (shape === undefined) return undefined
    if (shape?.isCutout) return url
  }
  return null
}

/** Primera foto sin fondo de la lista, o null si ninguna lo es. Las que no cargan se saltan. */
export async function findCutout(urls: string[]): Promise<string | null> {
  const candidates = cutoutCandidates(urls)
  const results = await Promise.all(candidates.map(loadImageShape))
  const index = results.findIndex(shape => shape?.isCutout)
  return index === -1 ? null : candidates[index]
}
