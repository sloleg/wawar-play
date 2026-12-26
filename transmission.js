// FPV video layer, under the instruments. Reuse a single noise tile rather
// than reading back the 3D framebuffer or filling a screen of pixels each frame.
let grain, lines, vignette, width, height
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

function prepare(ctx, w, h) {
  if (!grain) {
    const tile = document.createElement('canvas')
    tile.width = 512
    tile.height = 192
    const pen = tile.getContext('2d')
    const pixels = pen.createImageData(tile.width, tile.height)
    let seed = 193
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const value = seed >>> 24
      pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = value
      pixels.data[i+3] = 255
    }
    pen.putImageData(pixels, 0, 0)
    grain = ctx.createPattern(tile, 'repeat')
    tile.width = 1
    tile.height = 4
    pen.fillStyle = '#091d2e35'
    pen.fillRect(0, 0, 1, 1)
    lines = ctx.createPattern(tile, 'repeat')
  }
  if (width === w && height === h) return
  width = w
  height = h
  vignette = ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,Math.hypot(w,h)/2)
  vignette.addColorStop(0.35, '#162d3905')
  vignette.addColorStop(0.78, '#07191f24')
  vignette.addColorStop(1, '#000b16aa')
}

export function updateSignal(icon, signal) {
  const value = 'Связь ' + signal + '%'
  if (icon.getAttribute('aria-label') === value) return
  icon.setAttribute('aria-label', value)
  icon.style.setProperty('--signal', Math.ceil(signal/20) * 20 + '%')
  icon.classList.toggle('fair', signal >= 40 && signal < 65)
  icon.classList.toggle('low', signal < 40)
}

export function drawTransmission(ctx, w, h, time, signal) {
  prepare(ctx,w,h)
  const loss = 1 - signal / 100
  const frame = reduced ? 0 : Math.floor(time * 20)
  const offset = (frame * 137) % 512
  const row = (frame * 71) % 192
  ctx.save()
  ctx.fillStyle = vignette
  ctx.fillRect(0,0,w,h)
  ctx.fillStyle = lines
  ctx.fillRect(0,0,w,h)
  ctx.translate(-offset,-row)
  ctx.fillStyle = grain
  ctx.globalAlpha = 0.035 + loss * loss * 0.36
  ctx.fillRect(offset,row,w,h)
  // Horizontal break-up rolls through the feed. A building between the
  // pilot and the drone makes the bands thicker, busier and more opaque.
  if (!reduced) {
    const sweep = (time * 0.27 % 1) * (h + 60) - 30 + row
    ctx.globalAlpha = 0.075 + loss * 0.34
    ctx.fillRect(offset,sweep,w,3 + loss * 29)
    const bands = 3 + Math.round(loss * 15 + loss * loss * 34)
    for (let i=0; i<bands; i++) {
      const phase = frame * 177 + i * 139
      const y = row + (i < 3 ? (sweep - row + phase % 24) : (phase * 53 % h))
      const x = offset + (phase * 71 % w)
      ctx.globalAlpha = (0.11 + loss * 0.42) * (0.5 + (phase % 31) / 62)
      ctx.fillStyle = grain
      ctx.fillRect(x,y,w * (0.12 + loss * 0.45),1 + (phase % 7) * loss)
      ctx.fillStyle = i % 2 ? '#8df9ff' : '#f5bcac'
      ctx.fillRect(x-9,y,18 + phase % 68,1)
    }
  }
  ctx.restore()
}
