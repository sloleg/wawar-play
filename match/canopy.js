import * as T from '../three.js'
import {mergeGeometries} from '../utils.js'
import {netSize} from './rules.js'

const {w, d, h} = netSize
// On a slope the sides and posts go on below the level of the fort.
export const netSkirt = 1.9
const skirt = netSkirt
let weave
const panels = {}, awnings = {}
// The mast of a radar truck comes up through an opening in the net and in the awning.
export const hatch = {x: 1.95, half: 0.56}

// A flat grid, facing up, whose nearest lines are moved to the edges of the opening, without the cells inside it.
function roofGrid(width, depth, across, along, open) {
  const g = new T.PlaneGeometry(width, depth, across, along).rotateX(-Math.PI/2)
  if (!open) return g
  const line = (long, parts, edges) => {
    const at = Array.from({length: parts+1}, (_,i) => (i/parts-0.5)*long)
    for (const e of edges) at[at.reduce((best,v,i) => Math.abs(v-e) < Math.abs(at[best]-e) ? i : best, 0)] = e
    return at
  }
  const xs = line(width, across, [hatch.x-hatch.half, hatch.x+hatch.half]), zs = line(depth, along, [-hatch.half, hatch.half])
  const {position, uv} = g.attributes, index = []
  for (let j=0; j<=along; j++) for (let i=0; i<=across; i++) {
    const k = j*(across+1)+i
    position.setXYZ(k, xs[i], 0, zs[j])
    uv.setXY(k, xs[i]/width+0.5, 0.5-zs[j]/depth)
    if (i === across || j === along) continue
    if (Math.abs((xs[i]+xs[i+1])/2-hatch.x) < hatch.half && Math.abs((zs[j]+zs[j+1])/2) < hatch.half) continue
    const below = k+across+1
    index.push(k,below,k+1,below,below+1,k+1)
  }
  g.setIndex(index)
  return g
}

// Tile the same knotted diamond mesh on all four sides and over the roof. The strands
// are thinner than a pixel from 40 m on, so every smaller copy of the picture is drawn
// anew with thicker ones: from afar the net is a veil and does not disappear.
function meshTexture() {
  const levels = []
  for (let size=256; size>=1; size/=2) {
    const tile = document.createElement('canvas'), k = size/256
    tile.width = tile.height = size
    const c = tile.getContext('2d'), thick = size === 256 ? 1 : 2
    c.scale(k,k)
    c.beginPath()
    for (let i=-256; i<=512; i+=64) {
      c.moveTo(i,0)
      c.lineTo(i+256,256)
      c.moveTo(i,0)
      c.lineTo(i-256,256)
    }
    for (const [width, color] of [[5,'#2d3025'], [2.7,'#b3ae8a']]) {
      c.lineWidth = width * thick
      c.strokeStyle = color
      c.stroke()
    }
    c.fillStyle = '#595939'
    for (let x=0; x<=256; x+=32) {
      for (let y=x%64; y<=256; y+=64) c.fillRect(x-4,y-4,8,8)
    }
    levels.push(tile)
  }
  const map = new T.CanvasTexture(levels[0])
  map.mipmaps = levels
  map.generateMipmaps = false
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  return map
}

function netPanels(open) {
  const sheets = []
  function sheet(width, height) {
    const g = new T.PlaneGeometry(width, height, 12, 8)
    const {position, uv} = g.attributes
    for (let i=0; i<uv.count; i++) {
      const u = uv.getX(i), v = uv.getY(i)
      position.setZ(i, -0.095 * Math.sin(u*Math.PI) * Math.sin(v*Math.PI))
      uv.setXY(i, u*width/1.35, v*height/1.35)
    }
    sheets.push(g)
    return g
  }
  for (const sign of [-1,1]) {
    sheet(w,h+skirt).rotateY(sign>0 ? 0 : Math.PI).translate(0,(h-skirt)/2,sign*d/2)
    sheet(d,h+skirt).rotateY(sign*Math.PI/2).translate(sign*w/2,(h-skirt)/2,0)
  }
  const top = roofGrid(w,d,12,8,open), {position, uv} = top.attributes
  for (let i=0; i<uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i)
    position.setY(i, h - 0.095 * Math.sin(u*Math.PI) * Math.sin(v*Math.PI))
    uv.setXY(i, u*w/1.35, v*d/1.35)
  }
  sheets.push(top)
  return mergeGeometries(sheets)
}

function canvasRoof(open) {
  const g = roofGrid(w-0.18,d-0.18,36,16,open)
  const {position} = g.attributes
  const colors = []
  for (let i=0; i<position.count; i++) {
    const x = position.getX(i), z = position.getZ(i)
    const fold = Math.cos(7*x + z*0.4)
    const sag = 0.14 * Math.cos(x*Math.PI/w)
    position.setY(i, h - 0.53 - 0.24*Math.abs(z) - sag + 0.038*fold)
    const seam = i%37%6 === 0 || Math.abs(z)<0.01
    const tint = new T.Color(seam ? 0x565540 : 0x81805c)
    tint.multiplyScalar(0.94 + fold*0.19)
    colors.push(tint.r,tint.g,tint.b)
  }
  g.setAttribute('color', new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  return g
}

export function addCanopy(root, teamColor, open = false) {
  weave ??= meshTexture()
  panels[open] ??= netPanels(open)
  awnings[open] ??= canvasRoof(open)
  const frame = []
  function beam(x,y,z,width,height,depth,color,roll=0) {
    const g = new T.BoxGeometry(width,height,depth).rotateZ(roll).translate(x,y,z)
    const tint = new T.Color(color)
    const values = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3),3)
    for (let i=0; i<values.count; i++) values.setXYZ(i,tint.r,tint.g,tint.b)
    frame.push(g.setAttribute('color',values))
  }
  const iron = 0x45473c
  for (const sign of [-1,1]) {
    for (const end of [-1,1]) {
      const x = sign*w/2, z = end*d/2
      beam(x,(h-skirt)/2,z,0.12,h+skirt+0.12,0.12,iron)
      beam(x,0.23,z,0.22,0.46,0.22,0x616052)
      beam(x,1.66,z,0.135,0.32,0.135,teamColor)
      beam(x,h-1.11,z,0.17,0.16,0.17,0x92907b)
      beam(x-sign*0.4,h-1.55,z,0.085,1.1,0.085,iron,sign*Math.PI/4)
    }
    for (const y of [h-1.18,h]) {
      beam(0,y,sign*d/2,w,0.09,0.09,iron)
      beam(sign*w/2,y,0,0.09,0.09,d,iron)
    }
  }
  if (open) {
    // The ridge stops at the opening, two cross beams carry its frame.
    const from = hatch.x-hatch.half, to = hatch.x+hatch.half, wide = hatch.half*2
    beam((from-w/2)/2,h-0.65,0,from+w/2,0.09,0.09,iron)
    beam((to+w/2)/2,h-0.65,0,w/2-to,0.09,0.09,iron)
    for (const x of [from,to]) {
      beam(x,h,0,0.07,0.07,d,iron)
      beam(x,h-0.69,0,0.07,0.16,wide,iron)
    }
    for (const z of [-hatch.half,hatch.half]) {
      beam(hatch.x,h,z,wide,0.07,0.07,iron)
      beam(hatch.x,h-0.78,z,wide+0.07,0.16,0.07,iron)
    }
  } else beam(0,h-0.65,0,w,0.09,0.09,iron)
  for (const sign of [-1,1]) beam(0,h/2,sign*d/2,0.1,h,0.1,iron)
  const supports = new T.Mesh(mergeGeometries(frame),new T.MeshStandardMaterial({vertexColors:true}))
  const tarp = new T.Mesh(awnings[open],new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:1}))
  const net = new T.Mesh(panels[open],new T.MeshStandardMaterial({map:weave,side:T.DoubleSide,transparent:true,depthWrite:false,alphaTest:0.02,roughness:1}))
  net.customDepthMaterial = new T.MeshDepthMaterial({map:weave,side:T.DoubleSide,alphaTest:0.36,depthPacking:T.RGBADepthPacking})
  for (const mesh of [supports,tarp,net]) {
    mesh.castShadow = mesh.receiveShadow = true
    mesh.userData.dynamic = true
    root.add(mesh)
  }
  return net
}
