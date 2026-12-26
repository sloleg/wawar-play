import * as T from './three.js';

// Local axes in metres: +Y up, -Z forward. See credits.txt for attribution.
async function vehicle(name){
 const variant=name+(mobile?'-mobile':'');
 async function texture(suffix){
  const image=new Image();
  image.src=new URL('./rub-'+variant+suffix+'.webp',import.meta.url).href;
  await image.decode();
  const t=new T.Texture(image);
  t.flipY=false;
  if(!suffix)t.colorSpace=T.SRGBColorSpace;
  t.needsUpdate=true;
  return t;
 }
 const file=name==='wreck'?variant:name;
 const [{default:[count,data]},map,normalMap,mr]=await Promise.all([
  import('./rub-'+file+'.js'),texture(''),texture('-n'),texture('-mr')
 ]);
 // Little-endian XYZ (0.2 mm units), UV (unorm16), triangle indices.
 const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
 const view=new DataView(bytes.buffer);
 const pos=Float32Array.from({length:3*count},(_,i)=>view.getInt16(i*2,true)/5000);
 const uv=Float32Array.from({length:2*count},(_,i)=>view.getUint16(count*6+i*2,true)/65535);
 const index=Uint16Array.from({length:(bytes.length-count*10)/2},(_,i)=>view.getUint16(count*10+i*2,true));
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.BufferAttribute(pos,3));
 geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
 geometry.setIndex(new T.BufferAttribute(index,1));
 geometry.computeVertexNormals();
 const colors=[];
 for(let i=0;i<count;i++){
  const [x,y,z]=pos.subarray(i*3,i*3+3);
  const grain=.5+.25*Math.sin(x*43+y*17)+.25*Math.cos(z*31-x*8);
  const mud=Math.max(0,1-y/(.85+.52*grain));
  const dust=Math.max(0,geometry.attributes.normal.getY(i))*.12;
  colors.push(1-.24*mud+dust,1-.38*mud+dust*.83,1-.54*mud+dust*.55);
 }
 geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 return new T.Mesh(geometry,new T.MeshStandardMaterial({
  map,normalMap,roughnessMap:mr,metalnessMap:mr,metalness:1,roughness:1,
  vertexColors:true,side:T.DoubleSide
 }));
}

const mobile=matchMedia('(pointer: coarse)').matches;
const [carrier,lorry,wreck]=await Promise.all([
 vehicle('apc'),vehicle('ural'),vehicle('wreck')
]).catch(error=>{
 document.getElementById('loadText').textContent='Не удалось загрузить технику. Обновите страницу.';
 throw error;
});

// Clip paint to the actual roof and side armour.
function clip(points,axis,bound,sign){
 const out=[];
 for(let i=0;i<points.length;i++){
  const a=points[i],b=points[(i+1)%points.length];
  const inside=p=>sign*(p[axis]-bound)>=0;
  if(inside(a))out.push(a);
  if(inside(a)!==inside(b))out.push(a.clone().lerp(b,(bound-a[axis])/(b[axis]-a[axis])));
 }
 return out;
}
// Tileable flecks of exposed primer and dried dirt.
const paint=new Uint8Array(128*128*4);
let seed=18;
for(let i=0;i<paint.length;i+=4){
 seed=(Math.imul(seed,1664525)+1013904223)>>>0;
 const v=seed>>>24;
 paint.set(v<15?[100,78,56,255]:[255-v*.25,248-v*.24,231-v*.22,255],i);
}
const wear=new T.DataTexture(paint,128,128);
wear.wrapS=wear.wrapT=T.RepeatWrapping;
wear.generateMipmaps=true;
wear.minFilter=T.LinearMipmapLinearFilter;
wear.needsUpdate=true;
function markings(enemy){
 const {index,attributes}=carrier.geometry,points=[];
 for(let i=0;i<index.count;i+=3){
  const tri=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(attributes.position,index.getX(i+j)));
  const upper=clip(tri,'y',1.23,1);
  for(const z of enemy?[1.05,1.52]:[1.28]){
   const width=enemy?.12:.19;
   const poly=clip(clip(upper,'z',z-width,1),'z',z+width,-1);
   for(let j=2;j<poly.length;j++)points.push(poly[0],poly[j-1],poly[j]);
  }
 }
 // CPU rasterization ignores polygonOffset. Expand around the hull centre.
 for(const p of new Set(points)){p.x*=1.005;p.y+=(p.y-1)*.008}
 const geo=new T.BufferGeometry().setFromPoints(points);
 geo.setAttribute('uv',new T.Float32BufferAttribute(points.flatMap(p=>[p.x+p.y,p.z+.3*p.y]),2));
 geo.computeVertexNormals();
 return new T.Mesh(geo,new T.MeshStandardMaterial({
  map:wear,roughness:.94,color:enemy?0xdc4030:0x329bed,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2
 }));
}
export function apc(team='blue'){
 const group=new T.Group();
 group.add((team==='wreck'?wreck:carrier).clone());
 if(team!=='wreck')group.add(markings(team==='enemy'));
 return group;
}
export function truck(){
 return lorry.clone();
}
