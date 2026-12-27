// The island map for the test range, assembled from the game's own models and
// textures. The layout lives in island-plan.js; this file only gives it a body.
import * as T from './three.js'
import {soils,soilFile,packFile,soilGLSL,DEPTH} from './soil.js'
import {mergeGeometries} from './utils.js'
import {farmhouse,barn,tower} from './houses3.js'
import {district} from './district.js'
import {apc,truck} from './motor3.js'
import {bags,crate,radio} from './props3.js'
import {loadFlora,plant as grow} from './flora.js'
import * as P from './island-plan.js'
import {glossAll} from './gloss.js'
import {rich,loadLand,loadProps,steps,swap,dress,seaside} from './nature.js'
const {SCALE,toWorld,toPlan}=P,PI=Math.PI,RAD=PI/180,clamp=T.MathUtils.clamp
const WATER=-.55,VIEW0=[20,-55],SPAN=620          // the ground canvases cover this square of the plan
let seed=5150;const R=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296,range=(a,b)=>a+(b-a)*R()

// The range passes its renderer. The battle has its own sky, forts and hit test.
export async function buildIsland(renderer){
 const mobile=matchMedia('(pointer:coarse)').matches,root=new T.Group,images={}
 const names='brick face plaster wood tin tile slate dirt panel gate mud path road leaves litter'.split(' ')
 const [flora,hills,props,sky,layers]=await Promise.all([loadFlora(mobile),loadLand(),loadProps(mobile),renderer&&new T.TextureLoader().loadAsync(mobile?'sky-small.webp':'sky.webp'),rich?new T.TextureLoader().loadAsync('ue-land.webp'):null,...names.flatMap(n=>soils.includes(n)?[[n,soilFile(n,mobile)],...(n==='litter'?[]:[[n+'-g',packFile(n,mobile)]])]:[n,n+'-nor',n+'-orm'].map(k=>[k,'rural-'+k+'.webp'])).map(async([n,src])=>{const i=new Image;i.src=src;await i.decode();images[n]=i})])
 // rusty tin is too dark to paint over, so painted steel gets a lighter copy
 {const i=images.tin,c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d',{willReadFrequently:true});g.filter='saturate(.22) brightness(2.7)';g.drawImage(i,0,0);images.sheet=c;images['sheet-nor']=images['tin-nor'];images['sheet-orm']=images['tin-orm']}
 const textures=new Map
 function tex(key){
  const image=images[key] // tin and painted sheet share the same normal map
  if(!textures.has(image)){
   const t=new T.Texture(image);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8
   if(!/-(nor|orm|g)$/.test(key))t.colorSpace=T.SRGBColorSpace
   t.needsUpdate=true;textures.set(image,t)
  }
  return textures.get(image)
 }
 const mats=new Map;function mat(key,color=0xffffff,o={}){const id=key+color;if(!mats.has(id))mats.set(id,new T.MeshStandardMaterial({map:tex(key),normalMap:tex(key+'-nor'),normalScale:new T.Vector2(.8,.8),aoMap:tex(key+'-orm'),roughnessMap:tex(key+'-orm'),color,...o,roughness:1})),mats.get(id).userData.stuff=key;return mats.get(id)}
 function boxGeo(w,h,d,x=0,y=0,z=0,size=2.4){           // texture scaled in metres
  const g=new T.BoxGeometry(w,h,d),u=g.attributes.uv,n=g.attributes.normal,p=g.attributes.position
  for(let i=0;i<u.count;i++){const a=Math.abs(n.getX(i))>.5?2:0,b=Math.abs(n.getY(i))>.5?2:1,v=[p.getX(i),p.getY(i),p.getZ(i)];u.setXY(i,v[a]/size+.5,v[b]/size+.5)}
  return g.translate(x,y,z)
 }
 function solidMesh(parts,m){const o=new T.Mesh(parts.length>1?mergeGeometries(parts):parts[0],m);o.castShadow=o.receiveShadow=true;return o}

 // ---- models that the game had no ready copy of, made from its textures
 const paints=[0x8a4a35,0x4f6470,0x5d6b48,0x9a7b45]
 function container(i){
  const g=new T.Group,parts=[boxGeo(6,2.5,2.35,0,1.3,0)];for(let k=0;k<20;k++)for(const s of [-1,1])parts.push(boxGeo(.13,2.3,.06,-2.85+k*.3,1.3,s*1.19))
  g.add(solidMesh(parts,mat('sheet',paints[i%4],{metalness:.25,roughness:.7})))
  const f=[];for(const x of [-3,3])for(const z of [-1.16,1.16])f.push(boxGeo(.14,2.6,.14,x,1.3,z));for(const y of [.08,2.55])for(const z of [-1.16,1.16])f.push(boxGeo(6.1,.14,.14,0,y,z));for(const z of [-.7,-.25,.25,.7])f.push(boxGeo(.05,2.3,.05,3.05,1.3,z));g.add(solidMesh(f,mat('sheet',0x55504a,{metalness:.3})));return g
 }
 const jerseyGeo=mergeGeometries([boxGeo(2.53,.3,.63,0,.15,0),boxGeo(2.5,.59,.3,0,.59,0)])
 function fort(team){
  const g=new T.Group,c=team?0xe37356:0xa0cecc,wall=mat('panel',0xa9a596),steel=mat('sheet',0x5d6258,{metalness:.3}),flat=new T.MeshStandardMaterial({color:c,roughness:.7})
  g.add(solidMesh([boxGeo(4.9,1.2,3.2,0,.6,0),boxGeo(4.9,.46,3.2,0,2.27,0),boxGeo(.5,1,3.2,-2.2,1.65,0),boxGeo(.5,1,3.2,2.2,1.65,0)],wall),solidMesh([boxGeo(5.2,.5,3.6,0,2.75,0),boxGeo(4.4,.86,2.5,0,1.6,.1),boxGeo(.08,3.7,.08,-1.62,4.6,0),...Array.from({length:15},(_,i)=>boxGeo(.08,.05,3.55,(i-7)*.34,3.02,0))],steel))
  g.add(solidMesh([boxGeo(.47,1.5,.04,-2.2,1.65,-1.62),boxGeo(.47,1.5,.04,2.2,1.65,-1.62),boxGeo(.22,.03,3.6,-2.24,3.04,0),boxGeo(.22,.03,3.6,2.24,3.04,0),boxGeo(1.7,1,.04,-.78,5.9,0),boxGeo(3.7,.18,.04,0,2.75,-1.81),boxGeo(3.7,.18,.04,0,2.75,1.81)],flat))
  for(const s of [-1,1]){const b=bags(4.9);b.position.z=s*1.54;g.add(b)}const r=radio();r.position.set(1,3,0);g.add(r);return g
 }
 function crane(){
  const p=[];for(const u of [-2.6,2.6]){for(const v of [-2.2,2.2])p.push(boxGeo(.34,9,.34,u,4.5,v));for(const y of [3,8.8])p.push(boxGeo(.26,.3,4.6,u,y,0))}
  for(const v of [-2.2,2.2])for(const y of [5.2,8.8])p.push(boxGeo(5.4,.3,.26,0,y,v))
  const boom=[boxGeo(2.6,2.2,2.2,0,10.2,0)];for(const z of [-.45,.45])for(const y of [0,.9])boom.push(boxGeo(15,.13,.13,6,11+y,z));for(let i=0;i<14;i++)for(const z of [-.45,.45])boom.push(boxGeo(.09,1.2,.09,0,0,0).rotateZ(i%2?.75:-.75).translate(-.9+i*1.06,11.45,z))
  boom.push(boxGeo(2.4,1.5,1.7,-2.6,10.4,0),boxGeo(.05,6,.05,12.6,8,0),boxGeo(.5,.6,.4,12.6,4.8,0))
  const g=new T.Group;g.add(solidMesh(p,mat('sheet',0xa98842,{metalness:.25})),solidMesh(boom,mat('sheet',0xb5914a,{metalness:.25})));return g
 }
 function barge(k){
  const s=new T.Shape;s.moveTo(-18,-3.6);s.lineTo(11,-3.6);s.quadraticCurveTo(17,-3,20,0);s.quadraticCurveTo(17,3,11,3.6);s.lineTo(-18,3.6);s.closePath()
  const ex=(o,d,y)=>{const h=new T.ExtrudeGeometry(o,{depth:d,bevelEnabled:false,curveSegments:8}).rotateX(-PI/2).translate(0,y,0),u=h.attributes.uv,q=h.attributes.position,n=h.attributes.normal;for(let i=0;i<u.count;i++)u.setXY(i,(q.getX(i)+q.getZ(i)*.3)/3,(Math.abs(n.getY(i))>.5?q.getZ(i):q.getY(i))/3);return h}
  const g=new T.Group;g.add(solidMesh([ex(s,2.7,-1.6)],mat('sheet',0x6f4334,{metalness:.2})),solidMesh([ex(s,.08,1.1)],mat('wood',0x8d7a62)))
  const w=[];for(const z of [-3.5,3.5])w.push(boxGeo(29,.6,.14,-3.5,1.45,z));w.push(boxGeo(.14,.6,7,-18,1.45,0),boxGeo(9.5,.9,4.6,1.5,1.6,0));g.add(solidMesh(w,mat('sheet',0x4d4a45)))
  g.add(solidMesh([boxGeo(4.6,2.5,5,-14,2.4,0),boxGeo(3.2,2.1,3.8,-14.3,4.7,0),boxGeo(.7,1.8,.7,-16.6,4.6,0)],mat('sheet',0xc9c5b4)),solidMesh([boxGeo(3.24,.7,3.3,-14.3,4.95,0),boxGeo(2.8,.7,3.84,-14.3,4.95,0)],new T.MeshStandardMaterial({color:0x182025,roughness:.2,metalness:.4})))
  for(const [x,z,i] of [[-7,-1.5,0],[-7,1.3,1]]){const c=container(i);c.position.set(x,1.15,z);g.add(c)}g.scale.setScalar(k);return g
 }

 // ---- everything that stands on the ground
 const {block,garages,stop}=district(images)
 const make={block:()=>block.clone(),garages:()=>garages.clone(),stop:()=>stop.clone(),house:()=>farmhouse(false),ruin:()=>farmhouse(true),barn,tower,truck,apc:()=>apc('blue'),wreck:()=>apc('wreck'),bags:()=>bags(4.4),crate,radio,container:()=>container(R()*4|0),jersey:()=>new T.Mesh(jerseyGeo,mat('panel',0xb4b0a4)),fort:x=>fort(x<0?1:0)}
 const lift=hills?.ground??(()=>0),boxes=hills?steps(P.solids()).map(hills.seat):P.solids(),objects=[],plinths=[],shoot=[],barriers=[],hidden=new T.MeshBasicMaterial({visible:false}),unit=new T.BoxGeometry(1,1,1),solids=[]
 const stuff={pallets:'wood',container:'metal',truck:'metal',apc:'metal',barrel:'metal',scrap:'metal',wreck:'metal',radio:'metal',stop:'metal',fort:'metal',crane:'metal',crate:'wood',bags:'dust',tree:'wood'}
 function solid(s,thin=false){
  barriers.push({x:s.x,z:s.z,y:s.y??0,low:s.low??s.y??0,w:s.w,d:s.d,a:s.a,h:s.h,kind:s.kind,n:s.n,material:stuff[s.kind]??'concrete'})
  const m=new T.Mesh(unit,hidden);m.scale.set(s.w,s.h,s.d);m.position.set(s.x,(s.y??0)+s.h/2,s.z);m.rotation.y=s.a;m.userData.thin=thin;if(renderer)root.add(m);shoot.push(m)
  if(!s.air)solids.push({x0:-s.w/2,x1:s.w/2,z0:-s.d/2,z1:s.d/2,y0:s.low??0,y1:(s.y??0)+s.h,cx:s.x,cz:s.z,c:Math.cos(s.a),s:Math.sin(s.a)})
 }
 for(const [n,s] of boxes.entries()){if(props)s.n=n;solid(s,s.kind==='crane');if(hills&&s.drop>.12&&s.w*s.d>40)plinths.push(boxGeo(s.w-.3,s.drop+.4,s.d-.3).rotateY(s.a).translate(s.x,s.y-s.drop/2-.16,s.z));if(props&&swap(s,n,props))continue;if(!make[s.kind]||s.kind==='fort'&&!renderer)continue;const o=make[s.kind](s.x);o.position.set(s.x,s.y??0,s.z);o.rotation.y=s.a;objects.push([s,o]);o.traverse(q=>{if(q.isMesh)q.castShadow=q.receiveShadow=true});root.add(o)}
 if(plinths.length)root.add(solidMesh(plinths,mat('panel',0x9b978a)))
 for(const [x,y,a] of P.cranes){const o=crane(),[X,Z]=toWorld(x,y);o.position.set(X,lift(X,Z)-.05,Z);o.rotation.y=a*RAD;root.add(o)}
 for(const [x,y,a,k] of P.barges){const o=barge(k),[X,Z]=toWorld(x,y);o.position.set(X,WATER+.5,Z);o.rotation.y=a*RAD;root.add(o);solid({x:X,z:Z,w:38*k,d:7.2*k,h:1.6,a:a*RAD,air:true,kind:'container'})}
 // concrete fence: panels and posts as instances
 {const panels=[],posts=[];for(const s of boxes)if(s.kind==='wall'){const n=Math.max(1,Math.round(s.w/2.5));for(let i=0;i<=n;i++){const u=(i/n-.5)*s.w,x=s.x+u*Math.cos(s.a),z=s.z-u*Math.sin(s.a);posts.push([x,z,s.a,1,hills?Math.max(s.y,lift(x,z)-.4):0]);if(i<n){const v=u+s.w/n/2;panels.push([s.x+v*Math.cos(s.a),s.z-v*Math.sin(s.a),s.a,s.w/n/2.5,s.y??0])}}}
  const o=new T.Object3D;for(const [list,g,m] of [[panels,mergeGeometries([boxGeo(2.5,2.05,.1,0,1.05,0),boxGeo(2.3,.12,.16,0,.35,0),boxGeo(2.3,.12,.16,0,1.05,0),boxGeo(2.3,.12,.16,0,1.75,0)]),mat('panel',0xb9b5a8)],[posts,boxGeo(.2,2.3,.22,0,1.15,0),mat('panel',0x8f8b80)]]){const b=new T.InstancedMesh(g,m,list.length);list.forEach(([x,z,a,k,y],i)=>{o.position.set(x,y,z);o.rotation.y=a;o.scale.x=k;o.updateMatrix();b.setMatrixAt(i,o.matrix)});b.castShadow=b.receiveShadow=true;root.add(b)}}
 for(const [x,y,w,h,a] of P.piers){
  const W=w*SCALE,H=h*SCALE,p=[],legs=[],n=Math.round(W/.32);for(let i=0;i<n;i++)p.push(boxGeo(W/n-.03,.09,H+(i%3)*.08,(i+.5)*W/n-W/2,-.03,0,1.7));for(let i=0;i<=3;i++)for(const s of [-1,1])legs.push(boxGeo(.24,2.8,.24,(i/3-.5)*(W-.4),-1.35+(s*i%2)*.2,s*(H/2-.2)));for(const s of [-1,1])legs.push(boxGeo(W,.2,.2,0,-.18,s*(H/2-.35)))
  const g=new T.Group,[X,Z]=toWorld(x,y);g.add(solidMesh(p,mat('wood',0xa38d6e)),solidMesh(legs,mat('wood',0x5b4c3b)));g.position.set(X,.01+.004*(w%5),Z);g.rotation.y=a*RAD;root.add(g)
 }
 // the shared house materials wait for their pictures, as in world.js
 root.traverse(o=>{for(const m of [].concat(o.material||[])){if(m.userData.relief)m.normalMap=tex(m.userData.relief+'-nor');if(m.name?.startsWith('rural-')){const k=m.name.slice(6);m.map=tex(k);m.normalMap=tex(k+'-nor');m.aoMap=m.roughnessMap=tex(k+'-orm');m.roughness=1;m.normalScale.setScalar(.85);m.needsUpdate=true}}})

 // ---- ground: which surface is where (mask) and dirt, shade, road paint (marks)
 const canvas=n=>{const c=document.createElement('canvas');c.width=c.height=n;const g=c.getContext('2d',{willReadFrequently:true});g.scale(n/SPAN,n/SPAN);g.translate(-VIEW0[0],-VIEW0[1]);g.lineCap=g.lineJoin='round';return g}
 const roads=P.roads.map(r=>{const c=new T.CatmullRomCurve3(r.p.map(([x,y])=>new T.Vector3(x,y,0)),false,'centripetal');return {w:r.w,p:c.getSpacedPoints(Math.ceil(c.getLength()/2)).map(v=>[v.x,v.y])}})
 const line=(g,p,w,c)=>{g.beginPath();p.forEach(q=>g.lineTo(...q));g.lineWidth=w/SCALE;g.strokeStyle=c;g.stroke()}
 // Shapes are drawn sharp on a spare canvas and blurred once: a filter on every
 // shape needs a full-size layer each time and can eat all video memory.
 const soft=(g,px,draw)=>{const t=canvas(g.canvas.width);t.globalCompositeOperation=g.globalCompositeOperation;draw(t);g.save();g.setTransform(1,0,0,1,0,0);g.filter=`blur(${px}px)`;g.drawImage(t.canvas,0,0);g.restore();t.canvas.width=0}
 const mask=canvas(2048);mask.fillStyle='#000';mask.fillRect(...VIEW0,SPAN,SPAN);mask.globalCompositeOperation='lighter'
 const yard=(g,p,c)=>{g.beginPath();p.forEach(q=>g.lineTo(...q));g.fillStyle=c;g.fill()}
 soft(mask,9,g=>{
 for(const r of roads)line(g,r.p,r.w+2.2,'#0d0')
 for(const s of boxes){if(s.w*s.d<9)continue;const [x,y]=toPlan(s.x,s.z);g.save();g.translate(x,y);g.rotate(-s.a);g.fillStyle='#0a0';g.fillRect(-(s.w+3)/SCALE/2,-(s.d+3)/SCALE/2,(s.w+3)/SCALE,(s.d+3)/SCALE);g.restore()}
 for(const p of [[[92,424],[126,400],[160,414],[156,452],[104,470]],[[532,30],[560,22],[580,50],[540,66]],[[384,196],[446,152],[462,205],[400,215]]])yard(g,p,'#070')
 for(const [x,y,rx,ry] of P.groves){g.beginPath();g.ellipse(x,y,rx*1.15,ry*1.15,0,0,7);g.fillStyle='#00d';g.fill()}
 for(let i=0;i<420;i++){g.beginPath();g.ellipse(range(60,610),range(0,510),range(2,9),range(2,7),range(0,3),0,7);g.fillStyle=i%3?'#090':'#008';g.fill()}
 })
 // concrete aprons: panel yard, pier, south runway
 soft(mask,5,g=>{for(const p of [[[346,268],[404,214],[428,240],[368,298]],[[352,78],[400,72],[408,100],[362,118]],[[420,404],[446,372],[462,382],[432,414]]])yard(g,p,'#a00')
 for(const r of roads)line(g,r.p,r.w+.5,'#f00')})
 const marks=canvas(mobile?2048:4096);marks.fillStyle='#7f7f7f';marks.fillRect(...VIEW0,SPAN,SPAN)
 function spot(x,y,r,c,a){const g=marks.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,c+a);g.addColorStop(1,c+'00');marks.fillStyle=g;marks.fillRect(x-r,y-r,r*2,r*2)}
 for(let i=0;i<900;i++){const dark=R()<.8;spot(range(50,620),range(-5,515),range(3,25),dark?'#3f4d42':'#a39c86',dark?'78':'38')}
 for(const r of roads){                                   // tyre wear, cracks, patches, worn paint, dirty shoulders
  const pts=[];for(let i=1;i<r.p.length;i++){const [a,b]=[r.p[i-1],r.p[i]],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/2);for(let k=0;k<n;k++)pts.push([a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n,Math.atan2(b[1]-a[1],b[0]-a[0])])}
  const off=(o,j=0)=>pts.map(([x,y,t])=>[x-Math.sin(t)*o/SCALE+(R()-.5)*j,y+Math.cos(t)*o/SCALE+(R()-.5)*j]);for(const o of [-1.8,-1.1,1.2,1.9])line(marks,off(o,.2),.42,'#2a252138')
  if(r.w>5){marks.setLineDash([2.8/SCALE,4.6/SCALE]);line(marks,off(0,.05),.12,'#fff8dcd8');marks.setLineDash([]);for(const s of [-1,1])line(marks,off(s*(r.w/2-.4),.05),.1,'#f5e9c8a8')}
  for(const [x,y,t] of pts){if(R()<.75){const s=(R()<.5?-1:1)*(r.w/2+range(-.35,.35))/SCALE;spot(x-Math.sin(t)*s,y+Math.cos(t)*s,range(1,3.2),'#2e2015','c0')}
   if(R()<.08){marks.save();marks.translate(x-Math.sin(t)*range(-4,4),y+Math.cos(t)*range(-4,4));marks.rotate(t);marks.fillStyle='#34343480';marks.fillRect(-1.6,-1.1,3.2,2.2);marks.restore()}
   if(R()<.6){let a=x-Math.sin(t)*range(-6,6),b=y+Math.cos(t)*range(-6,6);const c=[[a,b]];for(let k=0;k<6;k++)c.push([a+=range(-1,1.3),b+=range(-1,1.3)]);line(marks,c,.05,'#1c1a18b8')}}
 }
 soft(marks,6,g=>{for(const s of boxes){const [x,y]=toPlan(s.x,s.z),k=s.h>3?1.1:.4;g.save();g.translate(x,y);g.rotate(-s.a);g.fillStyle='#1b1916c8';g.fillRect(-(s.w+k)/SCALE/2,-(s.d+k)/SCALE/2,(s.w+k)/SCALE,(s.d+k)/SCALE);g.restore()}})
 for(const [x,y] of [[165,399],[293,415],[372,300],[403,196],[425,322],[512,150],[333,232],[205,436],[245,240],[455,101]]){spot(x,y,9,'#0d0b09','f0');spot(x,y,4,'#000000','ff')}
 const ctex=c=>{const t=new T.CanvasTexture(c.canvas);t.flipY=false;t.anisotropy=8;return t}
 // shore distance once per metre: heights and grass read it from here
 const NX=261,NZ=241,sd=new Float32Array(NX*NZ);for(let j=0;j<NZ;j++)for(let i=0;i<NX;i++)sd[i+j*NX]=P.shore(toPlan(i-130,j-120)).d
 const beach=(x,z)=>{const u=clamp(x+130,0,NX-1.01),v=clamp(z+120,0,NZ-1.01),i=u|0,j=v|0,a=u-i,b=v-j,n=i+j*NX;return (sd[n]*(1-a)+sd[n+1]*a)*(1-b)+(sd[n+NX]*(1-a)+sd[n+NX+1]*a)*b}
 const height=d=>{const t=clamp((.9-d)/9,0,1);return -3.4*t*t*(3-2*t)-(d<.9?.25*Math.min(1,.9-d):0)}
 const land=(hills?new T.PlaneGeometry(259.2,240,mobile?216:432,mobile?200:400):new T.PlaneGeometry(260,240,mobile?130:260,mobile?120:240)).rotateX(-PI/2),lp=land.attributes.position
 for(let i=0;i<lp.count;i++){const x=lp.getX(i),z=lp.getZ(i),d=beach(x,z);lp.setY(i,hills?hills.surface(x,z):height(d+(d<.6?.7*Math.sin(x*.9+z*.4)*Math.cos(z*.8):0)))}land.computeVertexNormals()
 const gm=new T.MeshStandardMaterial({roughness:.95});gm.onBeforeCompile=s=>{
  Object.assign(s.uniforms,{maskT:{value:ctex(mask)},marksT:{value:ctex(marks)},grassT:{value:tex('path')},roadT:{value:tex('road')},mudT:{value:tex('mud')},leafT:{value:tex('leaves')},grassN:{value:tex('path-g')},litterT:{value:tex('litter')},roadN:{value:tex('road-g')},mudN:{value:tex('mud-g')},leafN:{value:tex('leaves-g')}});if(layers){layers.flipY=false;s.uniforms.layers={value:layers}}
  s.vertexShader='varying vec3 gw;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n gw=position;')
  s.fragmentShader=`varying vec3 gw;uniform sampler2D maskT,marksT,grassT,roadT,mudT,leafT,litterT,grassN,roadN,mudN,leafN;${layers?'uniform sampler2D layers;':''}vec3 kk;float pud;vec3 soilN;float soilR,kx0;${soilGLSL}
   float h2(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
   float soft2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x),mix(h2(i+vec2(0.,1.)),h2(i+1.),f.x),f.y);}
   vec3 two(sampler2D t,vec2 p){return mix(texture2D(t,p).rgb,texture2D(t,mat2(.8,.6,-.6,.8)*p*.37).rgb,.42);}
   `+s.fragmentShader.replace('#include <map_fragment>',`
    vec2 pl=vec2(${CENTERX()}-gw.x/${SCALE},${CENTERY()}-gw.z/${SCALE}),uvg=(pl-vec2(${VIEW0.map(v=>v.toFixed(1))}))/${SPAN.toFixed(1)};
    vec3 mk=texture2D(maskT,uvg).rgb,dm=texture2D(marksT,uvg).rgb;vec2 q=gw.xz,qx=dFdx(q),qy=dFdy(q);
    float n=texture2D(mudT,q*.11).g*1.7+texture2D(leafT,q*.031).g-.55;
    float fine=(texture2D(mudT,q*.4).g-.118)*1.5+(texture2D(mudT,q*1.3).g-.118)*.8;
    kk=vec3(smoothstep(.4,.62,mk.r+n*.25+fine),smoothstep(.2,.62,mk.g+n*.55),smoothstep(.25,.8,mk.b+n*.4));
    ${layers?'vec3 ue=texture2D(layers,(gw.xz+151.2)/302.4).rgb;kk.y=max(kk.y,smoothstep(.45,.95,ue.r*.7+ue.g*.8+n*.4+fine*.5)*(1.-kk.x));':''}
    float wet=smoothstep(-.05,-.5,gw.y);kk.y=max(kk.y,smoothstep(-.01,-.2,gw.y));kk.x*=1.-wet;
    // Close to the camera the grains get real depth: the eye looks past the high ones.
    float near=length(vViewPosition);${mobile?'':`if(near<16.){vec3 e=normalize(cameraPosition-gw);vec2 slip=e.xz/max(e.y,.28)*${DEPTH.toFixed(3)}*(1.-smoothstep(8.,16.,near));vec2 at=q;
     for(int i=0;i<4;i++){float hh=kk.x>.5?textureGrad(roadN,at/5.2,qx/5.2,qy/5.2).b*.35+.55:kk.y>.5?textureGrad(mudN,at/4.2,qx/4.2,qy/4.2).b:textureGrad(grassN,at/4.6,qx/4.6,qy/4.6).b;at=mix(at,q-slip*(1.-hh),.7);}q=at;}`}
    // Only the layers that show here are read: soilOver is 0 below .08 and 1 above .92.
    Soil none=Soil(vec3(0.),vec3(.5)),grass=none,dry=none,dirt=none,tar=none;bool open=kk.x<.93,bare=open&&kk.y<.93;
    if(kk.x>.07)tar=soilOf(roadT,roadN,q,qx,qy,5.2,4.3);if(open&&kk.y>.07)dirt=soilOf(mudT,mudN,q,qx,qy,4.2,5.1);
    if(bare&&kk.z>.07)dry=soilOf(leafT,leafN,q,qx,qy,8.4,6.7);
    // fallen leaves gather in patches between the stones
    if(bare&&kk.z<.93){grass=soilOf(grassT,grassN,q,qx,qy,4.6,3.7);
    vec3 fallen=textureGrad(litterT,mat2(.78,.63,-.63,.78)*q/5.3,qx/5.3,qy/5.3).rgb;float drift=smoothstep(.5,.62,soilNoise(q*.8)*.6+soilNoise(q*2.7)*.4+(dot(fallen,vec3(.33))-.12)*.9);
    grass.c=mix(grass.c,fallen,drift*.75);}
    float kz=soilOver(kk.z,dry.n.z,grass.n.z),ky=soilOver(kk.y,dirt.n.z,mix(grass.n.z,dry.n.z,kz)),kx=soilOver(kk.x,tar.n.z*.6+.3,dirt.n.z);
    vec3 col=mix(grass.c,dry.c,kz);${layers?'col*=mix(vec3(1.),vec3(1.14,1.05,.76),ue.b);':''}col=mix(mix(col,dirt.c,ky),tar.c,kx);
    soilN=mix(mix(mix(grass.n,dry.n,kz),dirt.n,ky),tar.n,kx);kx0=kx;
    // gaps between grains are darker and duller, their tops are worn and catch the light
    float shade=1.-smoothstep(9.,30.,near);col*=mix(1.,.62+.76*soilN.z,shade*mix(.8,.45,kx));
    soilR=mix(mix(mix(.97,.86,ky),mix(.93,.7,smoothstep(.45,.8,soilN.z)),kx),.95,.25*(1.-shade));
    // water stands where the road is low
    pud=smoothstep(.7,.78,soft2(q*.55)*.8+soft2(q*1.7)*.25-smoothstep(.9,1.,mk.r)*.12-(soilN.z-.5)*.14)*kk.x;
    float damp=smoothstep(.56,.72,soft2(q*.55)*.8+soft2(q*1.7)*.25-(soilN.z-.5)*.1)*kk.x;soilR=mix(soilR,.42,damp*.7);col*=1.-.22*damp;
    float paint=smoothstep(.62,.95,dm.g)*kk.x*smoothstep(.05,.13,texture2D(mudT,q*.6).g)*(1.-pud);col*=min(dm*2.,vec3(1.25));col=mix(col,vec3(.55,.52,.43),paint*.8);col*=(1.-.55*wet)*(1.-.45*pud);diffuseColor.rgb*=col;`)
   .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    roughnessFactor=mix(soilR,.08,pud);${hills?'roughnessFactor=mix(roughnessFactor,.32,smoothstep(-.1,-.42,gw.y)*(1.-smoothstep(-.42,-.6,gw.y)*.8));':''}`).replace('#include <normal_fragment_maps>',`
    vec2 tn=soilN.xy*2.-1.;
    normal=normalize(normal+mat3(viewMatrix)*vec3(tn.x,0.,tn.y)*mix(.95,.5,kx0)*(1.-.96*pud));`)}
 const ground=new T.Mesh(land,gm);ground.receiveShadow=true;root.add(ground)
 const bed=new T.Mesh(new T.RingGeometry(1,565,4,1,PI/4).rotateX(-PI/2).translate(0,hills?-4.7:-3.75,0),gm);root.add(bed)
 const flat=new T.Mesh(new T.PlaneGeometry(700,700).rotateX(-PI/2),hidden);flat.userData.ground=true;if(renderer)root.add(flat);shoot.unshift(flat)
 // water with two layers of drifting ripples
 const ripple=(()=>{
  // One sample per point plus a one-pixel border for the central differences.
  const n=256,stride=n+2,height=new Float64Array(stride*stride),d=new Uint8Array(n*n*4)
  const waves=[[3,1,1,0],[-2,4,.8,1],[5,-3,.6,2],[7,6,.4,.5],[-9,5,.35,3],[12,-7,.22,1.4],[4,14,.2,2.2]]
  for(let y=-1;y<=n;y++)for(let x=-1;x<=n;x++){
   let h=0
   for(const [a,b,k,p] of waves)h+=k*Math.sin((a*x+b*y)/n*2*PI+p)
   height[(y+1)*stride+x+1]=h
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const i=(y+1)*stride+x+1,j=(x+y*n)*4
   d[j]=128+(height[i-1]-height[i+1])*120
   d[j+1]=128+(height[i-stride]-height[i+stride])*120
   d[j+2]=235;d[j+3]=255
  }
  const t=new T.DataTexture(d,n,n);t.wrapS=t.wrapT=T.RepeatWrapping;t.generateMipmaps=true
  t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.anisotropy=8;t.repeat.set(110,110);t.needsUpdate=true
  return t
 })()
 const water=new T.Mesh(new T.PlaneGeometry(800,800).rotateX(-PI/2),new T.MeshStandardMaterial({color:0x22363a,roughness:.16,normalMap:ripple,normalScale:new T.Vector2(.32,.32),transparent:true,opacity:.88,...(hills?{color:0xffffff,opacity:1,roughness:.1,depthWrite:true}:{})}));if(hills)seaside(water.material,hills,ripple);water.position.y=WATER;water.receiveShadow=true;root.add(water)

 // ---- trees, bushes, grass
 const trees=[],tufts=[],busy=(x,z,r)=>solids.some(s=>{const X=x-s.cx,Z=z-s.cz;return Math.abs(s.c*X-s.s*Z)<s.x1+r&&Math.abs(s.s*X+s.c*Z)<s.z1+r}),keep=[...P.spawns,...P.targets,...P.barrels].map(p=>toWorld(...p))
 const open=(x,z,r)=>beach(x,z)>1.6&&P.road(toPlan(x,z))>r+.3&&!busy(x,z,r)&&!keep.some(k=>Math.hypot(k[0]-x,k[1]-z)<1.6)
 function tree(x,z,h,type){if(P.onPier(toPlan(x,z),-1/SCALE))return;trees.push({x,z,h,type});const y=lift(x,z);if(h>4)solid({x,z,y,low:y-.3,w:.46,d:.46,h:h*.8,a:0,kind:'tree'},true)}
 for(const [x,y,rx,ry,n] of P.groves)for(let i=0,k=0;i<n&&k<n*9;k++){const a=R()*7,d=Math.sqrt(R()),[X,Z]=toWorld(x+Math.cos(a)*rx*d,y+Math.sin(a)*ry*d);if(!open(X,Z,1.5)||trees.some(t=>Math.hypot(t.x-X,t.z-Z)<2.1))continue;tree(X,Z,range(7,13),R()*3|0);i++}
 for(let i=0;i<420;i++){const [x,z]=toWorld(range(60,610),range(0,508));if(beach(x,z)>3.5&&P.road(toPlan(x,z))>2.2&&open(x,z,2)&&!trees.some(t=>Math.hypot(t.x-x,t.z-z)<5))tree(x,z,range(6.7,13.2),R()*3|0)}
 {const wood=[],wire=[],poles=[],rod=(a,b,r,q,list,n=6)=>{const d=b.clone().sub(a),g=new T.CylinderGeometry(q,r,d.length(),n,1,true).applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()));list.push(g.translate(...a.clone().add(b).multiplyScalar(.5).toArray()))}
  for(const r of roads.slice(0,4)){let last=null,run=99;for(let i=2;i<r.p.length-2;i++){const [ax,ay]=r.p[i-1],[bx,by]=r.p[i+1],l=Math.hypot(bx-ax,by-ay),o=(r.w/2+1.3)/SCALE;run+=Math.hypot(r.p[i][0]-ax,r.p[i][1]-ay)*SCALE;if(run<17)continue
    const [x,z]=toWorld(r.p[i][0]-(by-ay)/l*o,r.p[i][1]+(bx-ax)/l*o);if(!open(x,z,.45)||poles.some(q=>Math.hypot(q[0]-x,q[1]-z)<9)||trees.some(t=>Math.hypot(t.x-x,t.z-z)<1.6))continue
    poles.push([x,z]);const [ux,uz]=[(by-ay)/l,-(bx-ax)/l],foot=lift(x,z),at=(k,y)=>new T.Vector3(x+ux*k,foot+y,z+uz*k);rod(at(0,-.2),at(0,7.5),.14,.095,wood,8);rod(at(-1.25,6.95),at(1.25,6.95),.07,.07,wood,4)
    const tops=[-1,0,1].map(k=>at(k,7.2));for(const t of tops)rod(t.clone().setY(foot+6.95),t,.06,.05,wire);solid({x,z,y:foot,low:foot-.3,w:.35,d:.35,h:7.5,a:0,kind:'tree'},true)
    if(last&&run<40)tops.forEach((t,k)=>{const from=last[k];let p=from;for(let s=1;s<=8;s++){const e=from.clone().lerp(t,s/8);e.y-=.89*Math.sin(s*PI/8);rod(p,e,.012,.012,wire,3);p=e}})
    last=tops;run=0}}
  root.add(solidMesh(wood,mat('wood',0x8d7f6a)),solidMesh(wire,new T.MeshStandardMaterial({color:0x222321,roughness:.8})))}
 for(let i=0;i<1300&&trees.length<620;i++){const [x,z]=toWorld(range(60,610),range(0,508));if(open(x,z,.9))tree(x,z,range(.7,2.2),0)}
 for(let i=0;i<2600;i++){const [x,z]=toWorld(range(60,610),range(0,508)),e=beach(x,z);if(e<1.2||!open(x,z,.2))continue;const w=P.road(toPlan(x,z));if(w<2.6||e<4||i%3===0)tufts.push({x,z,h:range(.13,.46)})}
 if(props)dress({root,props,land:hills,boxes,objects,trees,roads,open,solid})
 // fallen leaves and shade under every tree, as on the battle map
 mask.globalCompositeOperation='lighter';soft(mask,7,g=>{for(const t of trees){const [x,y]=toPlan(t.x,t.z),a=t.h/4/SCALE*1.25;g.beginPath();g.ellipse(x,y,a,a*1.1,0,0,7);g.fillStyle='#00b';g.fill()}})
 for(const t of trees){const [x,y]=toPlan(t.x,t.z);spot(x,y,t.h/4/SCALE,'#15110d','c8')}
 // Whatever grows between the camera and the soldier gets a soft round window.
 // Trunks stay up to 2.2 m, so nothing solid ever becomes invisible.
 const gap={value:new T.Vector3(0,0,-1)};for(const list of Object.values(flora))for(const plant of list)for(const parts of plant.lods)for(const {mat:m} of parts){
  if(m.userData.gap||m.userData.grass)continue;m.userData.gap=true;const before=m.onBeforeCompile,key=m.name+'-gap';m.customProgramCacheKey=()=>key
  m.onBeforeCompile=(s,q)=>{before.call(m,s,q);s.uniforms.gap=gap
   s.vertexShader='varying float above;\n'+s.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n above=position.y;\n #ifdef USE_INSTANCING\n above=(instanceMatrix*vec4(position,1.)).y-instanceMatrix[3].y;\n #endif')
   s.fragmentShader='varying float above;uniform vec3 gap;\n'+s.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
    {vec3 v=-vViewPosition;float t=clamp(dot(v,gap)/dot(gap,gap),0.,.96),far=length(v-gap*t);
     float keep=max(smoothstep(1.5,3.2,far),1.-smoothstep(1.9,2.4,above));
     if(keep<fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))discard;}`)}}
 const tiles=[],grass=[];for(const cx of [-78,0,78])for(const cz of [-54,54]){
  const mine=(x,z)=>Math.abs(x-cx)<=39&&(cz<0?z<0:z>=0),g=new T.Group;g.position.set(cx,0,cz);root.add(g)
  const sink={add(...list){for(const o of list){if(!o.userData.crown){g.add(o);if(o.userData.range){grass.push({o,x:o.position.x+cx,z:o.position.z+cz,rangeSq:o.userData.range**2});delete o.userData.range}}}}}
  const move=t=>({...t,x:t.x-cx,z:t.z-cz}),here=l=>l.filter(t=>mine(t.x,t.z)).map(move)
  tiles.push({cx,cz,update:grow(sink,flora,{trees:here(trees),tufts:here(tufts),mobile,height:(x,z)=>lift(x+cx,z+cz),free:(x,z)=>{x+=cx;z+=cz;return mine(x,z)&&!P.onPier(toPlan(x,z),-.3/SCALE)&&beach(x,z)>1.1&&P.road(toPlan(x,z))>.25&&!busy(x,z,.12)}})})
  await new Promise(r=>setTimeout(r))
 }

 // ---- sky and its light
 let environment=null,dome=null;if(renderer){
 sky.colorSpace=T.SRGBColorSpace;sky.wrapS=T.RepeatWrapping;sky.generateMipmaps=false;sky.minFilter=T.LinearFilter
 dome=new T.Mesh(new T.SphereGeometry(330,48,24),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,depthTest:false,fog:false,uniforms:{map:{value:sky},dim:{value:1},turn:{value:.675-(Math.atan2(-.74,-1.18)/(2*PI)+.5)}},vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec3 d;uniform sampler2D map;uniform float dim,turn;void main(){vec3 n=normalize(d);float u=atan(n.z,n.x)/6.2831853+.5+turn,v=asin(clamp(n.y,0.,1.))/1.5707963;vec3 c=textureLod(map,vec2(u,max(v,.004)),0.).rgb;c*=1.+1.1*smoothstep(.75,1.,dot(c,vec3(.333)));gl_FragColor=vec4(mix(vec3(.105,.08,.051),c,smoothstep(-.06,0.,n.y))*dim,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'}))
 dome.renderOrder=-100;dome.frustumCulled=false
 {const lab=new T.Scene;lab.add(dome);const gen=new T.PMREMGenerator(renderer);environment=gen.fromScene(lab,0,.1,700).texture;gen.dispose()}root.add(dome)}

 glossAll(root)
 root.traverse(o=>{for(const m of [].concat(o.material||[]))if(m.alphaTest>0&&!m.transparent)m.alphaToCoverage=true})
 const eye=new T.PerspectiveCamera
 return {root,land:hills,solids,barriers,shoot,environment,dome,trees,stats:{trees:trees.length,tufts:tufts.length,solids:solids.length},
  update(camera,focus,time){
   dome?.position.copy(camera.position);ripple.offset.set(time*.02,time*.013);if(hills)hills.clock.value=time%3600
   camera.updateMatrixWorld();gap.value.copy(focus);gap.value.y+=1;gap.value.applyMatrix4(camera.matrixWorldInverse)
   for(const g of grass){
    const dx=g.x-camera.position.x,dz=g.z-camera.position.z
    g.o.visible=dx*dx+dz*dz<g.rangeSq
   }
   // every tile keeps its plants in local coordinates, so it gets a camera shifted the other way
   for(const t of tiles){eye.position.copy(camera.position);eye.position.x-=t.cx;eye.position.z-=t.cz;eye.fov=camera.fov;eye.projectionMatrix.copy(camera.projectionMatrix);eye.matrixWorld.copy(camera.matrixWorld).setPosition(eye.position);eye.matrixWorldInverse.copy(eye.matrixWorld).invert();t.update(eye)}
  }}
}
function CENTERX(){return P.CENTER[0].toFixed(1)}
function CENTERY(){return P.CENTER[1].toFixed(1)}
