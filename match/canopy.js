import * as T from '../three.js'
import {mergeGeometries} from '../utils.js'
import {netSize} from './rules.js'

const {w, d, h} = netSize
let weave, panels, awning

// Tile the same knotted diamond mesh on all four sides and over the roof.
// Cutouts write depth on both renderers, without a draw call per strand.
function meshTexture() {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 256
  const c = tile.getContext('2d')
  c.beginPath()
  for (let i=-256; i<=512; i+=64) {
    c.moveTo(i,0)
    c.lineTo(i+256,256)
    c.moveTo(i,0)
    c.lineTo(i-256,256)
  }
  for (const [width, color] of [[5,'#2d3025'], [2.7,'#b3ae8a']]) {
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  }
  c.fillStyle = '#595939'
  for (let x=0; x<=256; x+=32) {
    for (let y=x%64; y<=256; y+=64) c.fillRect(x-4,y-4,8,8)
  }
  const map = new T.CanvasTexture(tile)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  return map
}

function netPanels() {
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
    sheet(w,h).rotateY(sign>0 ? 0 : Math.PI).translate(0,h/2,sign*d/2)
    sheet(d,h).rotateY(sign*Math.PI/2).translate(sign*w/2,h/2,0)
  }
  sheet(w,d).rotateX(-Math.PI/2).translate(0,h,0)
  return mergeGeometries(sheets)
}

function canvasRoof() {
  const g = new T.PlaneGeometry(w-0.18,d-0.18,36,16).rotateX(-Math.PI/2)
  const {position} = g.attributes
  const colors = []
  for (let i=0; i<position.count; i++) {
    const x = position.getX(i), z = position.getZ(i)
    const fold = Math.cos(7*x + z*0.4)
    const sag = 0.14 * Math.cos(x*Math.PI/w)
    position.setY(i, 4.12 - 0.24*Math.abs(z) - sag + 0.038*fold)
    const seam = i%37%6 === 0 || Math.abs(z)<0.01
    const tint = new T.Color(seam ? 0x565540 : 0x81805c)
    tint.multiplyScalar(0.94 + fold*0.19)
    colors.push(tint.r,tint.g,tint.b)
  }
  g.setAttribute('color', new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  return g
}

export function addCanopy(root, teamColor) {
  weave ??= meshTexture()
  panels ??= netPanels()
  awning ??= canvasRoof()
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
      beam(x,h/2,z,0.12,h+0.12,0.12,iron)
      beam(x,0.23,z,0.22,0.46,0.22,0x616052)
      beam(x,1.66,z,0.135,0.32,0.135,teamColor)
      beam(x,3.54,z,0.17,0.16,0.17,0x92907b)
      beam(x-sign*0.4,3.1,z,0.085,1.1,0.085,iron,sign*Math.PI/4)
    }
    for (const y of [3.47,h]) {
      beam(0,y,sign*d/2,w,0.09,0.09,iron)
      beam(sign*w/2,y,0,0.09,0.09,d,iron)
    }
  }
  beam(0,4,0,w,0.09,0.09,iron)
  const supports = new T.Mesh(mergeGeometries(frame),new T.MeshStandardMaterial({vertexColors:true}))
  const tarp = new T.Mesh(awning,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:1}))
  const net = new T.Mesh(panels,new T.MeshStandardMaterial({map:weave,side:T.DoubleSide,alphaTest:0.36,roughness:1}))
  for (const mesh of [supports,tarp,net]) {
    mesh.castShadow = mesh.receiveShadow = true
    mesh.userData.dynamic = true
    root.add(mesh)
  }
  return net
}
