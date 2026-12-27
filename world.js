import * as T from './three.js';
import {mergeGeometries} from './utils.js';
import {farmhouse,barn,tower} from './houses3.js';
import {apc,truck} from './motor3.js';
import {bags,crate,radio} from './props3.js';
import {navigator3D} from './path3.js';
import {fit} from './solids.js';
import {district} from './district.js';
import {glossAll} from './gloss.js';
import {soils,soilFile,packFile,soilGLSL,DEPTH} from './soil.js';
import {populate} from './woods3.js';
import {loadFlora,plant as grow} from './flora.js';
export const road=z=>3.4+3.3*Math.sin(z*.054);
export const base={x:0,z:31}, post={x:.15,z:16.5}, wreck={x:.4,z:-24},hurt={x:-3.7,z:-25}, rally={x:1.75,z:33.7};
const clamp=(x,l,h)=>Math.max(l,Math.min(x,h)),pi=Math.PI,ang=pi*2;
let seed=732300;
function R(){return (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296}
const range=(min,max)=>min+R()*(max-min);
function board(n=512){
 const c=document.createElement('canvas');c.width=n;c.height=n;return c.getContext('2d')
}
function imageTex(canvas){
 const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;tex.wrapS=tex.wrapT=T.RepeatWrapping;return tex
}
export async function landscape(scene,gpu,forts=[],camp=[]){
 const names='brick face plaster wood tin tile slate dirt panel gate mud path road leaves litter'.split(' ');
 const images={},small=!gpu||(typeof matchMedia!=='undefined'&&matchMedia('(pointer:coarse)').matches);
 await Promise.all([...names,...(gpu?[]:['foliage']),...(gpu?names.flatMap(n=>n==='litter'?[]:soils.includes(n)?[n+'-g']:[n+'-nor',n+'-orm']):[]),...(gpu?['path-nor']:[])].map(async name=>{
  const im=new Image();
  im.src=name==='foliage'?'foliage.webp':soils.includes(name)?soilFile(name,small):name.endsWith('-g')?packFile(name.slice(0,-2),small):'rural-'+name+'.webp';
  await im.decode();images[name]=im
 }));
 const maps=new Map(),normals=new Map();
 function diffuse(key){
  if(!maps.has(key))maps.set(key,imageTex(images[key]));
  return maps.get(key)
 }
 function relief(key){
  if(!gpu)return null;
  if(!normals.has(key)){
   const t=imageTex(images[key+(images[key+'-g']&&key!=='path'?'-g':'-nor')]);t.colorSpace=T.NoColorSpace;
   normals.set(key,t)
  }
  return normals.get(key)
 }
 const smoothMaps=new Map();
 function smooth(key){if(!smoothMaps.has(key)){const t=imageTex(images[key+'-orm']);t.colorSpace=T.NoColorSpace;smoothMaps.set(key,t)}return smoothMaps.get(key)}
 const plant=images.foliage;
 let shapes=[];const barriers=[],objects=[],trees=[],hot=[],stop=[],shadeList=[],subsets=[];
 const v=(x,y,z)=>new T.Vector3(x,y,z);
 const mobile=(typeof matchMedia!=='undefined'&&matchMedia('(pointer:coarse)').matches);
 const mapSize=mobile?2048:gpu?4096:3072,L=116,px=mapSize/L;
 const g=board(mapSize);
 const tiles=[images.mud,images.path,images.road,images.leaves,images.litter];
 function pat(i,size){let p=g.createPattern(tiles[i],'repeat');p.setTransform(new DOMMatrix().scale(size/tiles[i].width));return p}
 const cover=gpu?board(1024):null;if(cover){cover.fillStyle='#000';cover.fillRect(0,0,1024,1024);cover.translate(512,512);cover.scale(1024/L,1024/L)}
 g.translate(mapSize/2,mapSize/2);g.scale(px,px);
 const mud=pat(0,4.2),grass=pat(1,5),asphalt=pat(2,5.2),leaves=pat(3,8.4);
 // red is asphalt, green is earth, blue is dry leaves, black is grass
 const trace=new Map([[mud,'#0f0'],[asphalt,'#f00'],[leaves,'#00f']]);
 g.fillStyle=grass;g.fillRect(-59,-59,118,118);
 g.save();g.globalAlpha=.37;g.rotate(.68);
 g.fillStyle=pat(4,5.3);g.fillRect(-84,-84,168,168);g.restore();
 function spot(x,z,a,b,c,rot=0){
  g.save();g.translate(x,z);g.rotate(rot);g.scale(a,b);
  const gr=g.createRadialGradient(0,0,0,0,0,1);gr.addColorStop(0,c);gr.addColorStop(1,'#130f0a00');
  g.fillStyle=gr;g.fillRect(-1,-1,2,2);g.restore()
 }
 function patch(x,z,r,d,material,angle=0,rough=.14){
  // Reuse the same 36 random samples so placement downstream stays deterministic.
  const edge=Array.from({length:36},()=>range(1-rough,1+rough));
  g.save();g.translate(x,z);g.rotate(-angle);g.fillStyle=material;
  for(let layer=0;layer<9;layer++){
   g.beginPath();g.globalAlpha=.055+.044*layer;
   for(let i=0;i<36;i++){
    const f=i/36*ang,t=(1.16-layer*.062)*edge[i];
    g.lineTo(Math.cos(f)*r*t,Math.sin(f)*d*t)
   }
   g.closePath();g.fill()
  }
  g.restore();
  if(cover&&trace.has(material)){cover.save();cover.translate(x,z);cover.rotate(-angle);cover.fillStyle=trace.get(material);for(let layer=0;layer<9;layer++){cover.beginPath();cover.globalAlpha=.055+.044*layer;for(let i=0;i<36;i++){const f=i/36*ang,t=(1.16-layer*.062)*edge[i];cover.lineTo(Math.cos(f)*r*t,Math.sin(f)*d*t)}cover.closePath();cover.fill()}cover.restore()}
 }
 function trail(points,color,width,dash=[]){
  g.strokeStyle=color;g.lineWidth=width;g.setLineDash(dash);g.beginPath();
  for(const [x,z] of points)g.lineTo(x,z);g.stroke();g.setLineDash([]);
  if(cover&&trace.has(color)){cover.globalAlpha=g.globalAlpha;cover.strokeStyle=trace.get(color);cover.lineWidth=width;cover.beginPath();for(const [x,z] of points)cover.lineTo(x,z);cover.stroke();cover.globalAlpha=1}
 }
 const line=(shift,width,color,dash=[],wiggle=0)=>{
  let pts=[];for(let i=-240;i<=240;i++)pts.push([road(i*.25)+shift+(R()-.5)*wiggle,i*.25]);trail(pts,color,width,dash)
 };
 for(let i=0;i<300;i++)spot(range(-58,58),range(-58,58),range(1,10),range(2,11),R()<.8?'#26332183':'#89765c68',R()*pi);
 for(let i=0;i<185;i++)patch(range(-58,58),range(-58,58),range(.5,2.4),range(.5,1.8),mud,range(0,pi),.46);
 patch(-.4,26,8.9,19,mud,0,.065);patch(-4,-24,8,7.5,mud,.5);
 for(let i=0;i<16;i++){let x=range(-46,46),z=range(-46,46);patch(x,z,2.3,1.6,leaves,range(0,pi),.4)}
 // Feather both shoulders without consuming additional placement randomness.
 for(const [width,mat,jitter] of [[8.45,mud,.51],[6.72,asphalt,.18]]){
  const pts=Array.from({length:481},(_,i)=>{
   const z=(i-240)*.25;return [road(z)+(R()-.5)*jitter,z]
  });
  g.save();
  for(let i=4;i>=0;i--){
   g.globalAlpha=i===0?1:.13*(5-i);
   trail(pts,mat,width+(i-1)*jitter*.72)
  }
  if(mat===asphalt){
   const wear=g.createPattern(images.road,'repeat');
   wear.setTransform(new DOMMatrix().rotate(57).scale(5.6/images.road.width));
   g.globalAlpha=.35;trail(pts,wear,width-.14)
  }
  g.restore()
 }
 line(0,.098,'#f3ecc6be',[2.8,4.6],.012);
 for(let k of [-1,1]){
  line(k*3.06,.08,'#f0e2b988',[],.015);
  for(let j=0;j<3;j++)line(k*range(1,2.2),range(.2,.48),'#261f1b18');
  let pts=[];for(let i=-2;i<100;i++){let z=36-i*.36,x=-3+.0028*Math.pow(z-14,2)+Math.sin(z*.27)*.35;pts.push([x+k,z])}
  trail(pts,'#1b100988',.49);trail(pts,'#c79c6f5f',.36,[.11,.15]);trail(pts,'#1c130e93',.22)
 }
 // Surface wear has its own seed so it cannot move trees or cover.
 let wearSeed=381;
 const random=()=>((wearSeed=Math.imul(wearSeed,1664525)+1013904223>>>0)/4294967296);
 const wet=gpu?board(1024):null;
 if(wet){
  wet.translate(512,512);wet.scale(1024/L,1024/L);
  wet.fillStyle='#dedede';wet.fillRect(-59,-59,118,118);
  for(const side of [-1,1]){
   wet.beginPath();
   for(let z=-59;z<=59;z++)wet.lineTo(road(z)+side*3.65,z);
   wet.lineWidth=1.1;wet.strokeStyle='#888';wet.stroke()
  }
 }
 for(let i=0;i<140;i++){
  const z=random()*114-57,side=i%2?1:-1,x=road(z)+side*random()*3;
  const crack=[[x,z]];
  for(let j=1;j<=9;j++)crack.push([x-side*j*.12+random()*.13,z+j*.08+random()*.21]);
  trail(crack,'#201e1bad',.025+random()*.04);
  g.fillStyle='#35343085';
  for(let j=0;j<7;j++)g.fillRect(road(z)+random()*.14-.07,z+random(),.08,.12);
  if(i%5===0){
   g.save();g.translate(x,z);g.rotate(-.16);
   g.fillStyle='#28282785';g.fillRect(-.46,-.65,.92,1.3);
   g.globalAlpha=.48;g.fillStyle=asphalt;g.fillRect(-.41,-.59,.82,1.18);g.restore()
  }
  spot(road(z)+side*3.31,z,.35+random()*.54,1.3,'#49321ee0');
  if(i%4<2){
   const cx=road(z)+side*(2.85+random()*.95),r=.13+random()*.27;
   const points=Array.from({length:24},(_,j)=>{
    const a=ang*j/24,t=.66+random()*.42;
    return [cx+r*t*Math.cos(a),z+2.7*r*t*Math.sin(a)]
   });
   for(const ctx of wet?[g,wet]:[g]){
    ctx.beginPath();for(const pt of points)ctx.lineTo(...pt);
    ctx.closePath();ctx.fillStyle=ctx===wet?'#1c1c1c':'#343731b0';ctx.fill()
   }
  }
 }
 function obstacle(x,z,w,d,a,h,material='concrete',kind){barriers.push({x,z,w,d,a,h,material,kind})}
 function surface(p){
  let nearest=.25**2,result='dust';
  for(const b of shapes){
   const dx=p.x-b.x,dz=p.z-b.z,c=Math.cos(b.a),s=Math.sin(b.a);
   const u=Math.max(0,Math.abs(dx*c-dz*s)-b.w/2);
   const v=Math.max(0,Math.abs(dx*s+dz*c)-b.d/2);
   const dy=Math.max(0,(b.y??0)-p.y,p.y-(b.y??0)-b.h);
   const distance=u*u+v*v+dy*dy;
   if(distance<nearest){nearest=distance;result=b.material}
  }
  return result
 }
 function place(o,x,z,a=0,w=0,d=0,h=0,shade=true,material,kind){
  o.position.set(x,0,z);o.rotation.y=a;scene.add(o);objects.push(o);
  if(w){
   obstacle(x,z,w,d,a,h,material,kind);
   if(shade)shadeList.push([x,z,w*.85,d*.86,-a])
  }
  return o
 }
 function building(kind,o,x,z,w,d,h,a=0){
  place(o,x,z,a,w+.24,d+.24,h,true,undefined,kind);
  patch(x,z,w*.83,d*.86,mud,a,.12);
  for(let i=0;i<2;i++)shadeList.push([x,z,w*.87,d*.89,-a]);
  stop.push({o,x,z,w,d,h,a});
 }
 building('ruin',farmhouse(true),15.8,16,11,8,6,-.15);
 building('house',farmhouse(false),-15.5,4,11,8,6,.22);
 building('barn',barn(),14,-5,9,16,6.5,.04);
 building('ruin',farmhouse(true),-13,-28,11,8,6,-.18);
 building('tower',tower(),11,-31,5.1,5.1,17,0);
 building('barn',barn(),-32,26,9,16,6.5,-.35);
 place(farmhouse(false),38,-41,.3,11,8,6,true,undefined,'house');
 place(farmhouse(true),-39,-38,.17,11,8,6,true,undefined,'ruin');
 const {block,garages,stop:busStop}=district(images);
 // Keep the central road and the approach to the radio unobstructed.
 const beforeDistrict=seed;
 building('block',block,-17,-41,20.3,11.1,15.7,.04);
 building('block',block.clone(),25,-38,20.3,11.1,15.7,-.08);
 building('garages',garages,-16.3,21,14.2,5.9,3.2,pi/2);
 building('garages',garages.clone(),24.6,6,14.2,5.9,3.2,-pi/2);
 place(busStop,9.26,5.92,-pi/2,4.62,1.8,3,true,'metal','stop');
 patch(8.7,5.9,1.54,3.12,mud);
 seed=beforeDistrict;
 const car=place(apc('blue'),-4.9,27.7,-.38,3.2,7.7,2.5,true,'metal','apc');
 const target=place(apc('enemy'),3.7,1.3,2.52,3.2,7.75,2.85,true,'metal','apc');
 const burnt=place(apc('wreck'),3.7,1.3,2.52);
 burnt.visible=false;
 burnt.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.color.multiplyScalar(.34)}});
 const lost=place(apc('wreck'),wreck.x,wreck.z,.41,3.2,7.75,2.5,true,'metal','wreck');
 const van=place(truck(),6.75,forts.length?32.6:35,-.11,2.85,7.9,3.4,true,'metal','truck');
 const supply=place(truck(),19,-20.3,1.45,2.85,7.9,3.4,true,'metal','truck');
 place(radio(),post.x,post.z,0,1.6,.82,1.3,true,'metal');
 for(let [x,z,a,n] of [[-.35,15.4,0,5],[-3.4,16.9,1.38,3],[-1.85,34.8,-.25,4.2],[1,24.7,-.29,3.6],[-6.3,-17,.25,4.5],[6.4,-12,1.64,4]]){
  place(bags(n),x,z,a,n,.59,1,true,'dust');spot(x,z,n,.9,'#301d10c2',-a)
 }
 for(let [x,z,a] of [[-1.6,16.9,.2],[-1.65,33.2,-.4],[-7.5,31,.77],[1.62,25.9,-.35],[10.6,21.5,.3],[-5.7,-28,.24],[8,-13.7,.3],[-8,-18,.2]]){
  const supplies=place(crate(),x,z,a,1.67,1.2,1.15,true,'wood');
  // Hinges, straps and handles are smaller than the shadow map texel.
  if(mobile)for(const part of supplies.children)if(part.name.endsWith('_steel'))part.castShadow=false;
 }
 let parts=[];
 function geo(geom,x,y,z,col,a=0,roll=0){
   if(geom.index)geom=geom.toNonIndexed();
   geom.rotateZ(roll);geom.rotateY(a);geom.translate(x,y,z);
   const p=geom.getAttribute('position'),cs=new Float32Array(p.count*3),color=new T.Color(col);
   for(let j=0;j<p.count;j++){
    const bright=clamp(.65+p.getY(j)*.39,.38,1.07)*range(.88,1.12);
    cs[j*3]=color.r*bright;cs[j*3+1]=color.g*bright;cs[j*3+2]=color.b*bright
   }
   geom.setAttribute('color',new T.BufferAttribute(cs,3));parts.push(geom)
 }
 function box(x,y,z,w,h,d,col,a=0,b=0){geo(new T.BoxGeometry(w,h,d),x,y,z,col,a,b)}
 function rod(a,b,r,rt,col,n=6){
   const diff=b.clone().sub(a),center=a.clone().add(b).multiplyScalar(.5);
   const q=new T.Quaternion().setFromUnitVectors(v(0,1,0),diff.clone().normalize());
   geo(new T.CylinderGeometry(rt,r,diff.length(),n,1,true).applyQuaternion(q),center.x,center.y,center.z,col)
 }
 function flush(cast=true,map=null){
  if(!parts.length)return;
  const obj=new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial({map:map||diffuse('wood'),normalMap:relief(map?"panel":"wood"),normalScale:new T.Vector2(.35,.35),roughness:.93,vertexColors:true,side:T.DoubleSide}));
  obj.castShadow=cast;obj.receiveShadow=true;scene.add(obj);parts=[]
 }
 // Weather the barriers independently of the placement random stream.
 const concrete=board(1024);concrete.scale(2,2);
 concrete.drawImage(images.panel,0,0,512,512);
 const grime=concrete.createLinearGradient(0,250,0,512);
 grime.addColorStop(0,'#40372900');grime.addColorStop(1,'#392b1ec7');
 concrete.fillStyle=grime;concrete.fillRect(0,0,512,512);
 for(let i=0;i<2200;i++){
   const x=(i*173.37)%512,y=(i*i*13.97)%512;
   concrete.fillStyle=i%4?'#302e2866':'#c6c1af88';
   concrete.fillRect(x,y,1+i%4,2+i%9);
   if(i%11===0)concrete.fillRect(x,i%2?0:494,3+i%9,4+i%22)
 }
 for(const [x,z,a] of [[5.9,14,-.27],[1.1,-9,.19],[-2.2,-8,.42],[8.9,14,-.27],[4,21,.51],[-2.6,-21,-1.13]]){
   box(x,.15,z,2.55,.3,.68,0x928b7f,a);box(x,.51,z,2.52,.68,.33,0xc0bfb7,a);
   for(let k of [-1,1])box(x+k*.94*Math.cos(a),.54,z-k*.94*Math.sin(a),.23,.54,.35,0x676460,a,.36);
   obstacle(x,z,2.53,.63,a,.89);shadeList.push([x,z,2.1,.64,-a])
 }
 flush(true,imageTex(concrete.canvas));
 for(let [x,z,n] of [[10.5,22,8],[-12,8,5],[8.8,-9,6],[-7.4,-20,7],[20.7,-15,6]]){
   for(let i=0;i<n;i++){
    let zx=z+2.55*i;box(x,.64,zx,.13,1.38,.13,0x605045,.02,range(-.08,.08));
    if(i===n-1||R()<.26)continue;
    for(let k=0;k<2;k++)box(x,.45+k*.49,zx+1.275,2.6,.145,.07,0x755a41,-pi/2,range(-.06,.06));
    obstacle(x,zx+1.275,.2,2.55,0,1.3,'wood','fence')
   }
 }
 const poles=[];
 for(let i=-3;i<=3;i++){
   let z=16*i+3,x=road(z)-4.5;
   if(z===19)x=-1.98;
   if(z===-29)x=-5.4;
   if(z===35)x=10.4;
   if(z===-45&&forts.length)x=-5.7;
   obstacle(x,z,.35,.35,0,7.5,'wood');poles.push(v(x,7,z));
   rod(v(x,0,z),v(x,7.5,z),.14,.095,0x5c5144,8);box(x,6.95,z,2.55,.13,.14,0x56493a);
   for(let k of [-1,0,1])rod(v(x+k,6.95,z),v(x+k,7.22,z),.066,.052,0x252926);
   if(poles.length>1){
    const from=poles[poles.length-2];
    for(let k of [-1,0,1]){
     let last=from.clone().add(v(k,.22,0));for(let s=1;s<=10;s++){
      let end=from.clone().lerp(poles[poles.length-1],s/10).add(v(k,.22-.89*Math.sin(s*pi/10),0));rod(last,end,.012,.012,0x222321,3);last=end
     }
    }
   }
 }
 if(gpu){
  function repeat(shape,color,placements,key){
   const mat=new T.MeshStandardMaterial({color,map:diffuse(key),roughness:.79,normalMap:relief(key),normalScale:new T.Vector2(.29,.29)});
   const batch=new T.InstancedMesh(shape,mat,placements.length);
   const pivot=new T.Object3D();
   placements.forEach(([x,y,z,angle=0],i)=>{
    pivot.position.set(x,y,z);pivot.rotation.y=angle;pivot.updateMatrix();batch.setMatrixAt(i,pivot.matrix)
   });
   batch.castShadow=batch.receiveShadow=batch.userData.gpuOnly=true;
   scene.add(batch)
  }
  const rings=[],bricks=[],boards=[],feet=[],tires=[],sticks=[],cans=[];
  for(const {x,z} of poles)for(const k of [-1,0,1])for(const y of [7.07,7.15])rings.push([x+k,y,z]);
  // Back yards, away from doors and the playable approaches.
  for(const [x,z] of [[-23,5],[-21,-27],[23,17],[21,-6],[-21,22]]){
   for(let j=-3;j<=3;j++)boards.push([x+j*.16,.145,z]);
   for(const j of [-1,0,1])feet.push([x,.07,z+j*.39]);
   tires.push([x+.97,.105,z+.48],[x+.97,.29,z+.48]);
   for(let i=0;i<13;i++){
    bricks.push([x-1.6+random()*.8,.05,z+random()*.7,random()*pi]);
    sticks.push([x+random()*2,.036,z-1-random(),random()*pi]);
    if(i<4)cans.push([x+random(),.066,z+1+random(),random()*pi])
   }
  }
  repeat(new T.CylinderGeometry(.098,.11,.045,12),0xa7b1a3,rings,'panel');
  repeat(new T.BoxGeometry(.24,.09,.115),0x95513a,bricks,'brick');
  repeat(new T.BoxGeometry(.133,.045,1),0x887052,boards,'wood');
  repeat(new T.BoxGeometry(1.1,.11,.095),0x67513a,feet,'wood');
  repeat(new T.TorusGeometry(.26,.093,10,24).rotateX(pi/2),0x252524,tires,'panel');
  repeat(new T.CylinderGeometry(.009,.025,.66,5).rotateZ(pi/2),0x50402e,sticks,'wood');
  repeat(new T.CylinderGeometry(.057,.057,.154,10).rotateZ(pi/2),0x877668,cans,'tin')
 }
 flush();
 for(let i=0;i<215;i++){
   const z=range(-41,40),x=road(z)+(R()>.5?1:-1)*range(3.2,5);
   const size=range(.04,.31);box(x,.01,z,size,size*.6,size*.7,0x797064,range(0,pi),R()*.7)
 }
 flush(!mobile,diffuse('panel'));
 const near=(x,z)=>barriers.some(b=>{
   const dx=x-b.x,dz=z-b.z,c=Math.cos(b.a),s=Math.sin(b.a);
   return Math.abs(dx*c-dz*s)<b.w*.6+.56&&Math.abs(dx*s+dz*c)<b.d*.6+.56
 });
 // Nothing grows through the nets over the forts.
 const netted=(x,z)=>forts.some(f=>Math.abs(x-f.x)<6.3&&Math.abs(z-f.z)<5.1);
 function tree(x,z,h,type){
  if(netted(x,z))return;
  trees.push({x,z,h,type});
  if(h>4)obstacle(x,z,.46,.46,0,h*.8,'wood','tree');
  const a=h/4;patch(x,z,a,a*1.1,leaves,.1,.39);shadeList.push([x,z,a*.8,a*.81,0])
 }
 for(const [x,z,h,type] of [[-8.5,24,11,0],[-10,29,8,1],[11.3,25.6,8.5,0],[12.9,28,10,1],[-5,12,8,1],[-7,6,9,0],[9.6,9,7,0],[6,-19,8,0],[-6,-31,10,1],[-10,34,11,2],[-8.75,16,12,2]])tree(x,z,h,type);
 for(let i=0;i<138;i++){
   const a=ang*i/138,r=range(42,59),x=Math.sin(a)*r,z=Math.cos(a)*r;
   if(Math.abs(x-road(z))>5&&!near(x,z))tree(x,z,range(7,16),Math.floor(R()*3))
 }
 for(let i=0;i<210;i++){
   let x=range(-41,41),z=range(-42,42);
   if(Math.abs(x-road(z))<5||Math.abs(x)<8||near(x,z))continue;
   tree(x,z,range(6.7,13.2),Math.floor(R()*3))
 }
 for(let i=0;i<260;i++){
   let x=range(-36,36),z=range(-44,44);
   if(near(x,z)||Math.abs(x-road(z))<4||Math.abs(x)<5.4&&z>13||Math.hypot(x-hurt.x,z-hurt.z)<4)continue;
   tree(x,z,range(.67,2.26),Math.floor(R()*3))
 }
 const tufts=[];
 for(let i=0;i<2600;i++){
   const z=range(-45,46),x=i<750?road(z)+(i%2?1:-1)*range(3.5,6.5):range(-32,31);
   if(Math.abs(x-road(z))<3.4||Math.abs(x+1.4)<6.5&&z>13&&z<35&&R()<.96)continue;
   const h=range(.13,.46);
   const edge=i<750||near(x,z);
   if(!edge&&i%4)continue;
   for(let j=0;j<(edge?2:1);j++){
     const a=i*2.4+j*2.1,X=x+j*.27*Math.cos(a),Z=z+j*.27*Math.sin(a);
     if(Math.abs(X-road(Z))<3.36)continue;
     tufts.push({x:X,z:Z,h:h*(1-.18*j)});
     spot(X,Z,.32,.27,'#29221169')
   }
 }
 for(const [x,z,a,b,r] of shadeList)spot(x,z,a,b,'#0e0a07e3',r);
 // Rutted surfaces, shell craters, pieces of clay brick, damp sooty patches and leaves
 for(let [x,z,rad] of [[-5,-8,2],[-7,22,1],[8,7.4,1.45],[3,-22,2],[4,-34,3],[7.8,29,1.22],[-7.7,8,1.55]]){
   spot(x,z,rad*2,rad*2,'#0c0907ee');patch(x,z,rad*.73,rad*.76,mud,0,.24);
   for(let i=0;i<26;i++){
    const a=R()*ang,d=range(.67,1.22)*rad,t=range(.1,.32)*rad;
    let xx=x+Math.sin(a)*d,zz=z+Math.cos(a)*d;
    geo(new T.DodecahedronGeometry(t*.5).scale(1,.62,1),xx,.018,zz,0x453832,a,a);
   }
   spot(x,z,rad,rad,'#0b0704ef')
 }
 flush(!mobile);
 for(let i=0;i<6800;i++){
   let x=range(-24,23),z=range(-42,44);
   g.fillStyle=['#725934a0','#967748bd','#582609cb','#887345a8','#3a2b17ce'][i%5];
   g.beginPath();g.ellipse(x,z,range(.024,.084),range(.018,.04),R()*pi,0,ang);g.fill()
 }
 const landMat=new T.MeshStandardMaterial({map:imageTex(g.canvas),roughness:gpu?1:.86});
 // A single tiled detail sample keeps gravel sharp in shoulder view without a
 // larger terrain canvas. The CPU renderer retains the baked diffuse map.
 if(gpu){
  landMat.roughnessMap=imageTex(wet.canvas);landMat.roughnessMap.colorSpace=T.NoColorSpace;
  const pack=k=>{const t=imageTex(images[k+'-g']);t.colorSpace=T.NoColorSpace;return t},coverT=imageTex(cover.canvas);coverT.colorSpace=T.NoColorSpace;coverT.wrapS=coverT.wrapT=T.ClampToEdgeWrapping;
  const fine=small?1024:2048,lod=size=>Math.log2(fine/size/px).toFixed(2);
  landMat.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,{coverT:{value:coverT},grassT:{value:diffuse('path')},mudT:{value:diffuse('mud')},roadT:{value:diffuse('road')},leafT:{value:diffuse('leaves')},grassN:{value:pack('path')},mudN:{value:pack('mud')},roadN:{value:pack('road')},leafN:{value:pack('leaves')}});
   shader.vertexShader='varying vec3 soilAt;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n soilAt=position;');
   shader.fragmentShader='varying vec3 soilAt;uniform sampler2D coverT,grassT,mudT,roadT,leafT,grassN,mudN,roadN,leafN;vec3 soilN;float soilNear;vec3 soilK;\n'+soilGLSL+`
    // what the picture has here beyond the baked one: sharp divided by blurred
    vec3 lost(sampler2D t,vec2 uv,vec2 dx,vec2 dy,float blur){return clamp((textureGrad(t,uv,dx,dy).rgb+.004)/(textureLod(t,uv,blur).rgb+.004),0.,3.);}
   `+shader.fragmentShader.replace('#include <map_fragment>',`
    soilNear=length(vViewPosition);vec2 q=vec2(soilAt.x,-soilAt.z),qx=dFdx(q),qy=dFdy(q),bake=vMapUv;
    soilK=texture2D(coverT,vMapUv).rgb;
    ${small?'':`if(soilNear<16.){vec3 e=normalize(cameraPosition-soilAt);vec2 slip=vec2(e.x,-e.z)/max(e.y,.28)*${DEPTH.toFixed(3)}*(1.-smoothstep(8.,16.,soilNear));vec2 at=q;
     for(int i=0;i<4;i++){float hh=soilK.r>.5?textureGrad(roadN,at/5.2,qx/5.2,qy/5.2).b*.35+.55:soilK.g>.5?textureGrad(mudN,at/4.2,qx/4.2,qy/4.2).b:textureGrad(grassN,at/5.,qx/5.,qy/5.).b;at=mix(at,q-slip*(1.-hh),.7);}bake+=(at-q)/${L}.;q=at;}`}
    #ifdef USE_MAP
    vec4 sampledDiffuseColor=texture2D(map,bake);diffuseColor*=sampledDiffuseColor;
    #endif
    vec3 grassG=textureGrad(grassN,q/5.,qx/5.,qy/5.).xyz,mudG=textureGrad(mudN,q/4.2,qx/4.2,qy/4.2).xyz,roadG=textureGrad(roadN,q/5.2,qx/5.2,qy/5.2).xyz,leafG=textureGrad(leafN,q/8.4,qx/8.4,qy/8.4).xyz;
    float kl=soilOver(soilK.b,leafG.z,grassG.z),km=soilOver(soilK.g,mudG.z,grassG.z),kr=soilK.r;
    soilN=mix(mix(mix(grassG,leafG,kl),mudG,km),roadG,kr);
    float amount=1.-smoothstep(12.,34.,soilNear);
    if(amount>0.){vec3 more=mix(mix(mix(lost(grassT,q/5.,qx/5.,qy/5.,${lod(5)}),lost(leafT,q/8.4,qx/8.4,qy/8.4,${lod(8.4)}),kl),lost(mudT,q/4.2,qx/4.2,qy/4.2,${lod(4.2)}),km),lost(roadT,q/5.2,qx/5.2,qy/5.2,${lod(5.2)}),kr);
     diffuseColor.rgb*=mix(vec3(1.),more*mix(1.,.66+.68*soilN.z,mix(.9,.5,kr)),amount);}
   `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    float soilWet=1.-smoothstep(.12,.6,roughnessFactor);
    roughnessFactor=mix(mix(mix(.97,.86,soilK.g),mix(.93,.7,smoothstep(.45,.8,soilN.z)),soilK.r),.1,clamp(soilWet*1.3-soilN.z*.3*(1.-soilWet),0.,1.));
   `).replace('#include <normal_fragment_maps>',`
    vec2 soilT=soilN.xy*2.-1.;
    normal=normalize(normal+mat3(viewMatrix)*vec3(soilT.x,0.,-soilT.y)*mix(.9,.5,soilK.r)*(1.-.95*soilWet));
   `)
  }
 }
 const divisions=gpu?(mobile?288:576):6;
 const ground=new T.PlaneGeometry(L,L,divisions,divisions).rotateX(-pi/2);
 if(gpu){
  const p=ground.attributes.position;
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),z=p.getZ(i),edge=Math.abs(x-road(z));
   const track=Math.abs(x+3-.0028*(z-14)**2-Math.sin(z*.27)*.35);
   const rut=.058*Math.exp(-18*(track-1)**2)*clamp(Math.min(z,36-z),0,1);
   const bumps=.018*Math.sin(x*3+z)*Math.cos(z*2)+.012*Math.sin(5*z-x);
   p.setY(i,clamp(edge-3.6,0,1)*(bumps-rut))
  }
  ground.computeVertexNormals()
 }
 const floor=new T.Mesh(ground,landMat);
 floor.receiveShadow=true;scene.add(floor);
 const detail=mapSize===2048?40:80;
 const far=new T.PlaneGeometry(410,410,detail,detail).rotateX(-pi/2);
 function hill(x,z){
   const t=clamp((Math.hypot(x,z)-82)/65,0,1);
   return -.12+t*t*(3-2*t)*(5+2*Math.sin(x*.042)+1.6*Math.cos(z*.035))
 }
 const pos=far.attributes.position;
 for(let i=0;i<pos.count;i++)pos.setY(i,hill(pos.getX(i),pos.getZ(i)));
 far.computeVertexNormals();let farTex=imageTex(tiles[1]);farTex.repeat.set(28,28);
 const farNormal=gpu?relief('path').clone():null;
 farNormal?.repeat.copy(farTex.repeat);
 scene.add(new T.Mesh(far,new T.MeshStandardMaterial({normalMap:farNormal,roughness:.97,map:farTex,color:0x697771,side:T.DoubleSide})));
 // The forest on the horizon: three rows of painted crowns, the further ones paler and higher.
 {const W=2048,H=256,c=document.createElement('canvas');c.width=W;c.height=H;const f=c.getContext('2d');
  let treeSeed=9071;const rnd=()=>((treeSeed=Math.imul(treeSeed,1664525)+1013904223>>>0)/4294967296);
  const wrap=(x,r,draw)=>{for(const k of [0,x<r?W:x>W-r?-W:0].slice(0,x<r||x>W-r?2:1)){f.save();f.translate(x+k,0);draw();f.restore()}};
  function spruce(x,h,w,tone){wrap(x,w,()=>{f.fillStyle='#3a332b';f.fillRect(-1.5,H-h*.2,3,h*.2);
   for(let k=0,n=Math.round(h/7);k<n;k++){const t=k/n,y=H-h+t*h*.93,r=w*(.05+.95*t)*(.78+rnd()*.44);f.fillStyle=tone[k%3];f.beginPath();f.moveTo(-r,y+h/n*1.9);f.lineTo(-r*.35,y+h/n*.7);f.lineTo(0,y-h/n*.5);f.lineTo(r*.4,y+h/n*.6);f.lineTo(r*(.85+rnd()*.3),y+h/n*1.8);f.fill()}})}
  function round(x,h,w,tone){wrap(x,w*1.4,()=>{f.fillStyle='#57534a';f.fillRect(-1.3,H-h*.6,2.6,h*.6);
   for(let k=0;k<70;k++){const a=rnd()*7,d=Math.sqrt(rnd()),y=H-h*.62+Math.sin(a)*d*h*.38,r=w*(.1+.13*rnd());f.fillStyle=tone[y<H-h*.7?0:k%2+1];f.beginPath();f.ellipse(Math.cos(a)*d*w*(1-.3*(y<H-h*.8)),y,r,r*.8,rnd(),0,7);f.fill()}})}
  const firs=[['#33443a','#2a3a32','#3b4c3f'],['#3a4a3b','#2f3f34','#435342']],leafy=[['#7a7140','#5a5836','#48492f'],['#6d6f43','#535a3a','#424a33'],['#8a6f38','#665532','#4d452d']];
  for(let i=0;i<300;i++){const x=rnd()*W,near=i/300,h=(120+rnd()*105)*(1-.32*near);if(rnd()<.62)spruce(x,h,17+rnd()*13,firs[i%2]);else round(x,h*.86,25+rnd()*17,leafy[i%3])}
  for(let i=0;i<500;i++){f.fillStyle=i%2?'#2c3429':'#3b3d2b';const x=rnd()*W;wrap(x,20,()=>{f.beginPath();f.ellipse(0,H-6-rnd()*22,9+rnd()*13,10+rnd()*9,0,0,7);f.fill()})}
  const map=imageTex(c);map.wrapT=T.ClampToEdgeWrapping;
  for(const [r,high,turns,tint] of [[127,17,5,0xb4bfbd],[110,14.5,5,0xd2d6cc],[95,12,4,0xffffff]]){
   const p=[],uv=[],n=[],index=[],N=160;
   for(let i=0;i<=N;i++){const a=i/N*ang+r,R=r+4*Math.sin(5*a),x=R*Math.cos(a),z=R*Math.sin(a),y=hill(x,z)-.9;
    p.push(x,y,z,x,y+high,z);uv.push(i/N*turns+r*.37,0,i/N*turns+r*.37,1);n.push(0,1,0,0,1,0);if(i<N){const k=i*2;index.push(k,k+1,k+2,k+1,k+3,k+2)}}
   const belt=new T.BufferGeometry();belt.setAttribute('position',new T.Float32BufferAttribute(p,3));belt.setAttribute('uv',new T.Float32BufferAttribute(uv,2));belt.setAttribute('normal',new T.Float32BufferAttribute(n,3));belt.setIndex(index);
   scene.add(new T.Mesh(belt,new T.MeshStandardMaterial({map,color:tint,roughness:1,alphaTest:.5,side:T.DoubleSide})))
  }}
 scene.traverse(o=>{
  const m=o.material;
  if(m?.userData?.relief)m.normalMap=relief(m.userData.relief);
  if(!m?.name?.startsWith('rural-'))return;
  const key=m.name.slice(6);
  m.map=diffuse(key);m.normalMap=relief(key);if(gpu&&images[key+'-orm']){m.aoMap=m.roughnessMap=smooth(key);m.roughness=1}m.normalScale.setScalar(.85)
 });
 if(gpu)glossAll(scene);
 barriers.push(...forts,...camp);
 shapes=barriers.flatMap(fit);
 const nav=navigator3D(shapes);
 // Grass keeps to the plain boxes, so it does not grow inside a shelter.
 const taken=(x,z)=>Math.max(Math.abs(x),Math.abs(z))>46.62||barriers.some(b=>{
  const X=x-b.x,Z=z-b.z,c=Math.cos(b.a),s=Math.sin(b.a);
  return Math.abs(c*X-s*Z)<=b.w/2+.38&&Math.abs(s*X+c*Z)<=b.d/2+.38
 });
 if(gpu){
  const wood=globalThis.floraData??await loadFlora(mobile);
  const height=(x,z)=>{const e=Math.abs(x-road(z)),t=Math.abs(x+3-.0028*(z-14)**2-Math.sin(z*.27)*.35);
   return clamp(e-3.6,0,1)*(.018*Math.sin(x*3+z)*Math.cos(z*2)+.012*Math.sin(5*z-x)-.058*Math.exp(-18*(t-1)**2)*clamp(Math.min(z,36-z),0,1))};
  const free=(x,z)=>Math.abs(x-road(z))>3.75&&!taken(x,z)&&!(z>0&&z<36&&Math.abs(Math.abs(x+3-.0028*(z-14)**2-Math.sin(z*.27)*.35)-1)<.34);
  scene.userData.flora=grow(scene,wood,{trees,tufts,mobile,free,height})
 }else populate(scene,plant,trees,tufts);
 const crowns=[];scene.traverse(o=>{if(o.userData.crown)crowns.push(o)});
 let minimap=board(640);minimap.drawImage(g.canvas,0,0,640,640);
 return {nav,surface,crowns,trees,stop,barriers,car,van,lost,target,burnt,mini:minimap.canvas}
}
