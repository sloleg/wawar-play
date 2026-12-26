import {angleDelta} from '../motion.js'
import {bearing, clamp, distance} from './rules.js'

const white = '#f1e7d2', amber = '#eda330', ink = '#141312d9'
const directions = ['С','СВ','В','ЮВ','Ю','ЮЗ','З','СЗ']
const degrees = 180 / Math.PI
const mono = 'ui-monospace, Menlo, Consolas, monospace'

function label(c, text, x, y, size, color = white) {
  c.font = 'bold ' + size + 'px ' + mono
  c.lineWidth = 3
  c.strokeStyle = ink
  c.strokeText(text, x, y)
  c.fillStyle = color
  c.fillText(text, x, y)
}

function stroke(c, color = white) {
  c.strokeStyle = ink
  c.lineWidth = 3.2
  c.stroke()
  c.strokeStyle = color
  c.lineWidth = 1.4
  c.stroke()
}

function compass(c, angle, width, offset, range, protectedBase) {
  const bearing = (angle % 360 + 360) % 360
  const gap = clamp(width / 100, 1.9, 4.5)
  const ticks = width < 230 ? 6 : 10
  const base = Math.round(bearing / 5)
  for (let i=base-ticks; i<=base+ticks; i++) {
    const x = (i * 5 - bearing) * gap
    const major = i % 3 === 0
    c.beginPath()
    c.moveTo(x, 18)
    c.lineTo(x, major ? 8 : 13)
    stroke(c)
    if (major) {
      const d = (i * 5 + 360) % 360
      label(c, directions[d / 45] ?? d, x, 0, 12, d === 0 ? amber : white)
    }
  }
  c.fillStyle = amber
  c.beginPath()
  c.moveTo(0, 19)
  c.lineTo(-5, 26)
  c.lineTo(5, 26)
  c.fill()
  c.fillStyle = ink
  c.fillRect(-28, 26, 56, 23)
  label(c, String(Math.round(bearing) % 360).padStart(3, '0') + '°', 0, 38, 16, amber)

  // Put the fort on the heading tape to leave the centre of the video clear.
  const limit = Math.max(0, width/2 - 56)
  const x = clamp(offset * gap, -limit, limit)
  const target = (protectedBase ? 'СЕТКА' : 'СЕВЕР') + ' · ' + Math.round(range) + ' м'
  const arrow = offset < -5 ? '◀ ' + target : offset > 5 ? target + ' ▶' : target
  label(c, arrow, x, 64, 13, '#e37356')
}

function gauge(c, side, value, unit, step, ticks) {
  c.save()
  c.scale(-side,1)
  c.beginPath()
  for (let i = Math.floor(value/step)-ticks; i <= value/step+ticks; i++) {
    const y = (value/step-i) * 13
    if (Math.abs(y) < 15 || Math.abs(y) > ticks*13) continue
    c.moveTo(0,y)
    c.lineTo(i%2 ? -7 : -15,y)
  }
  stroke(c)
  c.fillStyle = ink
  c.beginPath()
  c.moveTo(-63,-13)
  c.lineTo(-9,-13)
  c.lineTo(0,0)
  c.lineTo(-9,13)
  c.lineTo(-63,13)
  c.closePath()
  c.fill()
  c.beginPath()
  c.moveTo(-9,-13)
  c.lineTo(0,0)
  c.lineTo(-9,13)
  stroke(c, amber)
  c.scale(-side,1)
  label(c, value.toFixed(step === 1 ? 1 : 0), side * 35, 1, 17)
  label(c, unit, side * 42, 25, 12)
  c.restore()
}

export function instruments(c, w, h, flight, north, goal) {
  const compact = h < 580 || w < 720
  const scale = compact ? 0.82 : clamp(h/840, 1, 1.25)
  c.save()
  c.translate(w/2, h/2)
  c.scale(scale,scale)
  c.shadowBlur = 0
  c.lineJoin = 'round'
  c.textBaseline = 'middle'
  c.textAlign = 'center'
  c.save()
  c.translate(0, (compact ? 20 : 32) / scale - h/(2*scale))
  // The battery sits beside the map on wide screens and below it on smaller ones.
  const besideMap = w > 1050 && h > 620
  const margin = besideMap ? 450 : compact ? 104 : 195
  const width = Math.min(445, (w - 2*margin)/scale)
  const offset = angleDelta(bearing(flight.pos, goal.pos), flight.yaw)
  compass(c, (north - flight.yaw) * degrees, width, offset * degrees, distance(flight.pos, goal.pos), goal.net)
  c.restore()

  // Short wings stay at the centre of the video, independent of the mouse.
  c.beginPath()
  for (const sign of [-1,1]) {
    c.moveTo(10*sign,0)
    c.lineTo(28*sign,0)
    c.lineTo(33*sign,5)
    c.lineTo(46*sign,5)
  }
  c.moveTo(0,9)
  c.lineTo(0,16)
  stroke(c)
  c.beginPath()
  c.arc(0,0,2.4,0,Math.PI*2)
  c.fillStyle = amber
  c.fill()
  c.strokeStyle = ink
  c.lineWidth = 1
  c.stroke()
  const edge = Math.min(w * 0.35 / scale, (w/2 - 8)/scale - 63, 510)
  for (const side of [-1,1]) {
    c.save()
    c.translate(edge * side, compact ? -h * 0.135 / scale : 0)
    if (side < 0) gauge(c,side,flight.velocity.length()*3.6,'км/ч',5,compact ? 3 : 6)
    else gauge(c,side,flight.pos.y - (flight.origin?.y ?? 0.24) + 0.24,'м',1,compact ? 3 : 6)
    c.restore()
  }
  c.restore()
}
