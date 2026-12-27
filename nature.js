// What the browser island takes from its Unreal version: hills, scanned props and
// decals. Packed by source/{terrain,props,flora}_ue.py. Add ?ue=0 for the old look.
import * as T from './three.js'
import {mergeGeometries} from './utils.js'
import {shape} from './flora.js'
import * as P from './island-plan.js'
export const rich=!(globalThis.location?.search??'').includes('ue=0')
const {toWorld,toPlan}=P,PI=Math.PI,WATER=-.55

// ---- heights: a 0.6 m grid of millimetres, 505 × 505, centred on the origin
const N=505,STEP=.6,HALF=151.2
export async function loadLand(){
 if(!rich)return null
 const raw=new Int16Array(await(await fetch('ue-land.bin')).arrayBuffer()),seen=Float32Array.from(raw,v=>v/1000),feet=seen.slice();let top=0
 // Walkers stand on the piers, and shots and drones stop at the water.
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){const k=i+j*N;feet[k]=Math.max(seen[k],WATER);if(seen[k]<.4&&P.onPier(toPlan(i*STEP-HALF,j*STEP-HALF),0))feet[k]=Math.max(seen[k],.03);top=Math.max(top,feet[k])}
 const read=d=>(x,z)=>{const u=Math.max(0,Math.min(N-1.001,(x+HALF)/STEP)),v=Math.max(0,Math.min(N-1.001,(z+HALF)/STEP)),i=u|0,j=v|0,a=u-i,b=v-j,k=i+j*N;return (d[k]*(1-a)+d[k+1]*a)*(1-b)+(d[k+N]*(1-a)+d[k+N+1]*a)*b}
 const ground=read(feet),surface=read(seen)
 // Sets a box on the ground: y for the model, low for the bottom of its foundation.
 function seat(s){
  const c=Math.cos(s.a),q=Math.sin(s.a);let min=1e9
  for(const u of [-.5,0,.5])for(const v of [-.5,0,.5])min=Math.min(min,ground(s.x+u*s.w*c+v*s.d*q,s.z-u*s.w*q+v*s.d*c))
  const mid=ground(s.x,s.z),big=s.w*s.d>40;s.y=big||s.kind==='fort'?mid:s.kind==='wall'?min:min+(mid-min)*.5;s.low=min-.3;s.drop=s.y-min;return s
 }
 return {ground,surface,seat,seen,clock:{value:0},top:top+.01}
}
// Fences follow the slope panel by panel.
export const steps=boxes=>boxes.flatMap(s=>{if(s.kind!=='wall')return [s];const n=Math.max(1,Math.round(s.w/2.5));return Array.from({length:n},(_,i)=>{const u=((i+.5)/n-.5)*s.w;return {...s,x:s.x+u*Math.cos(s.a),z:s.z-u*Math.sin(s.a),w:s.w/n}})})

// ---- props. The wall of bags was scanned from one side only, so its faces are drawn from both.
export async function loadProps(mobile){
 if(!rich)return null
 const [meta,bin]=await Promise.all([fetch('ue-props.json').then(r=>r.json()),fetch('ue-props.bin').then(r=>r.arrayBuffer())]),loader=new T.TextureLoader,mats=new Map,jobs=[]
 const load=(file,flip,color,set)=>jobs.push(loader.loadAsync(file).then(t=>{t.flipY=flip;t.wrapS=t.wrapT=flip?T.ClampToEdgeWrapping:T.RepeatWrapping;t.anisotropy=mobile?2:8;if(color)t.colorSpace=T.SRGBColorSpace;set(t)}))
 const pics=meta._pics;delete meta._pics
 for(const prop of Object.values(meta))for(const q of prop.parts){
  if(!mats.has(q.k)){const m=new T.MeshStandardMaterial({roughness:.86,metalness:0});m.name='prop-'+q.k;m.normalScale.set(.8,-.8);if(q.k==='bags')m.side=T.DoubleSide;mats.set(q.k,m);load(`ue-p-${q.k}.webp`,false,true,t=>m.map=t);if(!mobile)load(`ue-p-${q.k}-n.webp`,false,false,t=>m.normalMap=t);if(!mobile)load(`ue-p-${q.k}-orm.webp`,false,false,t=>{m.aoMap=m.roughnessMap=m.metalnessMap=t;m.roughness=m.metalness=1})}
  q.mat=mats.get(q.k);q.geo=shape(bin,q)
 }
 const decals={};for(const [k,ratio] of Object.entries(pics)){const sign=k.startsWith('sign')&&k!=='sign_mines',m=new T.MeshStandardMaterial({roughness:k==='gnd_puddle'?.08:.92,transparent:!sign,depthWrite:sign,side:sign?T.DoubleSide:T.FrontSide,polygonOffset:!sign,polygonOffsetFactor:-3,polygonOffsetUnits:-3});m.name=k;decals[k]={mat:m,ratio,geo:[]};load(`ue-d-${k}.webp`,true,true,t=>m.map=t)}
 await Promise.all(jobs)
 const lists=new Map,o=new T.Object3D
 // size: a number, or metres along x, y, z of the model
 function put(name,x,y,z,yaw=0,size=1,rx=0,rz=0){const s=meta[name].size;o.position.set(x,y,z);o.rotation.set(rx,yaw,rz,'YXZ');if(Array.isArray(size))o.scale.set(size[0]/s[0],size[1]/s[1],size[2]/s[2]);else o.scale.setScalar(size);o.updateMatrix();if(!lists.has(name))lists.set(name,[]);lists.get(name).push(o.matrix.clone())}
 function build(root){
  for(const [name,list] of lists)for(const {geo,mat} of meta[name].parts){const b=new T.InstancedMesh(geo,mat,list.length);list.forEach((m,i)=>b.setMatrixAt(i,m));b.name='prop-'+name;b.castShadow=b.receiveShadow=true;b.computeBoundingSphere();root.add(b)}
  for(const [name,{mat,geo}] of Object.entries(decals))if(geo.length){const b=new T.Mesh(mergeGeometries(geo),mat);b.name=name;b.receiveShadow=true;b.renderOrder=name==='gnd_puddle'?1:0;root.add(b)}
 }
 return {meta,decals,put,build}
}

// What stands in place of a hand-made box. Returns false for all other kinds.
export function swap(s,i,{put}){
 const c=Math.cos(s.a),q=Math.sin(s.a),at=(name,u,v,h,yaw,size)=>put(name,s.x+u*c+v*q,s.y+h,s.z-u*q+v*c,s.a+yaw,size)
 if(s.kind==='container')at('container'+i%2,0,0,0,i%4>1?PI:0,[s.w,s.h,s.d])
 else if(s.kind==='bags')at('bags',0,0,-.03,i%2?PI:0,[s.w,s.h+.06,s.d+.1])
 else if(s.kind==='jersey')at('barrier',0,0,-.03,0,[s.w,s.h+.04,s.d])
 else if(s.kind==='crate')switch(i%5){
  case 0:at('cargo',0,0,0,0,[1.62,1.15,1.15]);break
  case 1:for(const h of [0,1])for(const v of [-.29,.29])at('box',(h?.08:0)*v*8,v,h*.55,h?.05:0,[1.3,.55,.56]);break
  case 2:at('pallet',0,0,0,.03,[1.35,.14,1.2]);at('parcel',0,0,.14,0,[1.26,.6,.86]);at('box',.05,.02,.74,.12,[1,.41,.5]);break
  case 3:at('bin',0,0,0,0,[1.6,1.1,1.15]);break
  default:at('pallet',0,0,0,0,[1.4,.14,1.2]);at('tarp',0,0,.13,.04,[1.3,1.02,1.05])
 }
 else return false
 return true
}

// ---- loose things, ground marks and wall marks. Seeded, so every game is the same.
const craters=[[-106.4,63.7,1.2],[-68.2,12.9,1.2],[54.3,4.1,2.2],[45.3,22,1.2],[42.3,32.6,1.4],[81.6,-58.9,1.5],[-98.3,36.7,1.3]]
export function dress({root,props,land,boxes,objects,trees,roads,open,solid}){
 let seed=7741;const R=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296,range=(a,b)=>a+(b-a)*R(),pick=l=>l[R()*l.length|0]
 const {put,meta,decals}=props,used=[],late=[],
  // nothing new in front of the forts, at the landing points and on the way out of them
  calm=[...boxes.filter(s=>s.kind==='fort').map(s=>[s.x,s.z,9.5]),...P.rally.map(p=>[p.x,p.z,5]),...P.lanes.flat().map(p=>[p.x,p.z,1.6])],far=(x,z,r)=>calm.every(([a,b,q])=>Math.hypot(a-x,b-z)>r+q)&&used.every(([a,b,q])=>Math.hypot(a-x,b-z)>r+q)&&trees.every(t=>Math.hypot(t.x-x,t.z-z)>r+.35)
 const free=(x,z,r)=>open(x,z,r)&&far(x,z,r),g=land.ground
 // lean the thing with the slope under it
 function lay(name,x,z,yaw,size=1,sink=.02,hard=null){
  const [w,h,d]=meta[name].size,k=Array.isArray(size)?1:size,e=.5,c=Math.cos(yaw),s=Math.sin(yaw),fx=(g(x+e*c,z-e*s)-g(x-e*c,z+e*s))/(2*e),fz=(g(x+e*s,z+e*c)-g(x-e*s,z-e*c))/(2*e)
  put(name,x,g(x,z)-sink*k,z,yaw,size,-Math.atan(fz),Math.atan(fx));used.push([x,z,Math.max(w,d)*k/2])
  if(hard)solid({x,z,w:w*k*.86,d:d*k*.86,h:h*k*.94,a:yaw,y:g(x,z),low:g(x,z)-.4,kind:hard})
  // Knee-high things and gas bottles stop feet and rounds too. They are added last: their boxes must not move what is laid out after them.
  else if(k*h>.5&&/^(gas0|parcel|rock)/.test(name))late.push({x,z,w:w*k*.86,d:d*k*.86,h:h*k*.94,a:yaw,y:g(x,z),low:g(x,z)-.4,kind:name.startsWith('rock')?'rock':'scrap'})
 }
 // ---- barrels in groups, as in the plan
 for(const p of P.barrels){const [x,z]=toWorld(...p);let n=0;for(let i=0;i<14&&n<4;i++){const a=R()*7,d=n?range(.62,1.15):0,X=x+Math.cos(a)*d,Z=z+Math.sin(a)*d;if(P.road(toPlan(X,Z))<.5||!far(X,Z,.3))continue;if(n===3)lay('can',X,Z,R()*7);else lay('barrel'+(R()*5|0),X,Z,R()*7,1,.01,'barrel');n++}}
 // ---- yards: scrap along the walls of houses, garages, barns and containers
 const flat=['tyre','can','gas0','gas1','tray','pallet','parcel','sticks','tyre','box'],heavy=['locker','cabinet','bench','tank','boiler','cradle','horse','bin','cargo','barrel0','barrel1','barrel2','barrel3','barrel4']
 for(const s of boxes){
  const n={garages:6,barn:6,house:4,ruin:4,container:1,truck:1,stop:1,block:4}[s.kind];if(!n)continue
  const c=Math.cos(s.a),q=Math.sin(s.a)
  for(let i=0,k=0;i<n&&k<n*7;k++){
   const side=R()<.5,sign=R()<.5?-1:1,big=s.kind!=='container'&&i%3===0,name=pick(big?heavy:flat),[w,,d]=meta[name].size,gap=d/2+range(.12,.5)
   const u=side?sign*(s.w/2+gap):range(-.42,.42)*s.w,v=side?range(-.42,.42)*s.d:sign*(s.d/2+gap),x=s.x+u*c+v*q,z=s.z-u*q+v*c
   // open() keeps its own distance to walls, so only its centre is asked
   if(!open(x,z,Math.min(.1,d/2))||P.road(toPlan(x,z))<w/2+.5||!far(x,z,Math.max(w,d)/2))continue
   lay(name,x,z,s.a+(side?PI/2:0)+(sign<0?PI:0)+range(-.13,.13),1,.02,big&&meta[name].size[1]>.6?'scrap':null);i++
   if(name==='tyre'&&R()<.6)put('tyre',x+range(-.06,.06),g(x,z)+.19,z+range(-.06,.06),R()*7)
   if(name==='pallet'){let j=1;for(;j<1+R()*4;j++)put('pallet',x+range(-.05,.05),g(x,z)+j*.137,z+range(-.05,.05),s.a+range(-.1,.1));if(j>3)late.push({x,z,w:1.23,d:1.18,h:j*.137,a:s.a,y:g(x,z),low:g(x,z)-.4,kind:'pallets'})}
  }
  // sheets and beams lie or lean by the bigger sheds
  if(['garages','barn','ruin'].includes(s.kind))for(let i=0;i<7;i++){const sign=R()<.5?-1:1,u=range(-.35,.35)*s.w,v=sign*(s.d/2+range(.9,1.5)),x=s.x+u*c+v*q,z=s.z-u*q+v*c,name=pick(['sheet0','sheet1','beam0','beam1']);if(!open(x,z,.4)||P.road(toPlan(x,z))<1.6||!far(x,z,.8))continue;lay(name,x,z,s.a+range(-.35,.35));break}
 }
 // ---- woods: stumps, branches, stones
 const spot=(r,shore=3)=>{for(let k=0;k<60;k++){const [x,z]=toWorld(range(60,610),range(0,508));if(P.shore(toPlan(x,z)).d>shore&&free(x,z,r))return [x,z]}return null}
 const near=(r,a,b)=>{for(let k=0;k<40;k++){const t=pick(trees);if(t.h<4)continue;const w=R()*7,d=range(a,b),x=t.x+Math.cos(w)*d,z=t.z+Math.sin(w)*d;if(free(x,z,r))return [x,z]}return null}
 const scatter=(n,f,where)=>{for(let i=0;i<n;i++){const p=where();if(p)f(p[0],p[1],i)}}
 scatter(17,(x,z,i)=>lay('boulder',x,z,R()*7,range(.8,1.5),.1,'rock'),()=>spot(1.4,4))
 scatter(34,(x,z,i)=>{const k=range(.35,.95);lay(pick(['rock1','rock3','rock4','rock6']),x,z,R()*7,k,.16,k>.5?'rock':null)},()=>spot(1.3,2))
 scatter(26,(x,z)=>lay('stump',x,z,R()*7,range(.5,.85),.03),()=>near(.6,1.6,4))
 scatter(54,(x,z)=>lay('branches',x,z,R()*7,range(.9,1.7)),()=>near(.5,.9,3))
 scatter(60,(x,z)=>lay('sticks',x,z,R()*7,range(.7,1.2)),()=>near(.4,.6,2.6))

 // ---- marks on the ground: patches that follow the hills
 function mark(name,x,z,w,yaw=R()*7,lift=.03){
  const {ratio,geo}=decals[name],d=w/ratio,n=Math.max(2,Math.min(14,Math.ceil(Math.max(w,d)/.45))),p=new T.PlaneGeometry(w,d,n,n).rotateX(-PI/2).rotateY(yaw).translate(x,0,z),a=p.attributes.position
  for(let i=0;i<a.count;i++)a.setY(i,land.surface(a.getX(i),a.getZ(i))+lift);p.computeVertexNormals();geo.push(p)
 }
 const clear=(x,z,r)=>!boxes.some(s=>{const X=x-s.x,Z=z-s.z,c=Math.cos(s.a),q=Math.sin(s.a);return Math.abs(c*X-q*Z)<s.w/2+r&&Math.abs(q*X+c*Z)<s.d/2+r})
 for(const r of roads){let run=range(4,9);for(let i=1;i<r.p.length;i++){const [a,b]=[r.p[i-1],r.p[i]];run-=Math.hypot(b[0]-a[0],b[1]-a[1])*P.SCALE;if(run>0)continue
  const t=Math.atan2(b[1]-a[1],b[0]-a[0]),roll=R(),off=(roll<.42?range(.7,1.7):r.w/2+range(-.2,.6))*(R()<.5?-1:1)/P.SCALE,[x,z]=toWorld(b[0]-Math.sin(t)*off,b[1]+Math.cos(t)*off);run=range(5,11)
  if(!clear(x,z,1)||P.shore(toPlan(x,z)).d<2)continue
  if(roll<.42)mark('gnd_puddle',x,z,range(1.5,3),-t+range(-.3,.3));else if(roll<.72)mark('gnd_gravel',x,z,range(2,3.4));else mark(pick(['gnd_leaves_a','decal_leaves']),x,z,range(1.3,2))}}
 trees.forEach((t,i)=>{if(t.h<6||i%2)return;for(let k=0;k<3;k++)mark(k%2?'gnd_leaves_a':'decal_leaves',t.x+range(-1.7,1.7),t.z+range(-1.7,1.7),range(1.3,2));if(i%6===0)mark('gnd_moss',t.x+range(-1.4,1.4),t.z+range(-1.4,1.4),range(1.4,2.4))})
 for(const s of boxes)if(['ruin','block','wreck'].includes(s.kind))for(let i=0;i<(s.kind==='block'?4:2);i++){const sign=R()<.5?-1:1,u=range(-.45,.45)*s.w,v=sign*(s.d/2+range(.5,1.5)),x=s.x+u*Math.cos(s.a)+v*Math.sin(s.a),z=s.z-u*Math.sin(s.a)+v*Math.cos(s.a);mark(s.kind==='wreck'?'decal_scorch':'gnd_debris',x,z,range(2,3.2))}
 for(const [x,z,r] of craters)mark('decal_scorch',x,z,r*2.6)

 // ---- marks on walls: a ray finds the real wall, four more check that it is flat
 const ray=new T.Raycaster,from=new T.Vector3,dir=new T.Vector3,n=new T.Vector3,side=new T.Vector3
 const cast=(o,x,y,z)=>{ray.set(from.set(x,y,z),dir);return ray.intersectObject(o,true).find(h=>h.object.material.visible!==false&&!h.object.material.transparent)}
 function wall(s,o,name,w,y,tries=7){
  const {ratio,geo}=decals[name],h=w/ratio,c=Math.cos(s.a),q=Math.sin(s.a)
  for(let k=0;k<tries;k++){
   const long=R()<.72,sign=R()<.5?-1:1,U=long?range(-.44,.44)*s.w:sign*(s.w/2+1.5),V=long?sign*(s.d/2+1.5):range(-.44,.44)*s.d,Y=s.y+(typeof y==='number'?y:range(...y))
   const nx=long?0:sign,nz=long?sign:0;n.set(nx*c+nz*q,0,-nx*q+nz*c);dir.copy(n).negate();side.set(n.z,0,-n.x)
   const x=s.x+U*c+V*q,z=s.z-U*q+V*c,hit=cast(o,x,Y,z);if(!hit||hit.distance>2.6)continue
   let ok=true;for(const [a,b] of [[-.48,-.48],[.48,-.48],[-.48,.48],[.48,.48]]){const e=cast(o,x+side.x*a*w,Y+b*h,z+side.z*a*w);if(!e||Math.abs(e.distance-hit.distance)>.035){ok=false;break}}
   if(!ok||Y-h/2<g(hit.point.x,hit.point.z)-.1)continue
   geo.push(new T.PlaneGeometry(w,h).rotateY(Math.atan2(n.x,n.z)).translate(hit.point.x+n.x*.02,Y,hit.point.z+n.z*.02));return true
  }
  return false
 }
 for(const [s,o] of objects){
  if(!['block','house','ruin','garages','barn'].includes(s.kind))continue;o.updateMatrixWorld(true)
  if(s.kind==='block'){for(let i=0;i<4;i++)wall(s,o,'decal_leak',range(.9,1.6),[3,12]);for(let i=0;i<3;i++)wall(s,o,'decal_crack',range(1,1.8),[2,10]);for(let i=0;i<3;i++)wall(s,o,'dec_plaster_'+pick('ac'),range(1,1.7),[1,6]);wall(s,o,'dec_bullets',1.4,[1.3,3]);wall(s,o,'decal_graffiti',2.1,1.5)}
  else if(s.kind==='garages'){wall(s,o,'decal_graffiti',1.9,1.45);wall(s,o,pick(['poster_work','poster_cinema']),.62,1.55);wall(s,o,'decal_leak',.9,1.7);wall(s,o,'dec_bullets',1.1,1.5)}
  else{wall(s,o,pick(['dec_plaster_a','dec_plaster_c','dec_bullets','decal_crack']),range(.9,1.4),[1.2,2.3]);wall(s,o,'dec_ivy',range(1.2,1.7),1.1);wall(s,o,'dec_damp',range(1.1,1.6),.8);if(R()<.5)wall(s,o,'poster_work',.55,1.5)}
 }
 // ---- road signs
 const post=[];for(const [name,px,py,yaw,w] of [['sign_sosnovka',222,398,40,1.9],['sign_pier',352,140,20,1.3],['sign_fuel',545,130,75,1.3],['sign_mines',470,300,30,.6],['sign_mines',205,300,10,.6],['sign_stop',384,460,65,.7],['sign_shop',262,398,50,1.3]]){
  let at=null;for(let k=0;k<80&&!at;k++){const [x,z]=toWorld(px+range(-1,1)*k*.25,py+range(-1,1)*k*.25);if(free(x,z,.3))at=[x,z]}if(!at)continue
  const [x,z]=at,h=w/decals[name].ratio,y=g(x,z),a=yaw*PI/180,mid=name==='sign_mines'?1.15:1.95;used.push([x,z,.6])
  decals[name].geo.push(new T.PlaneGeometry(w,h).translate(0,mid,.045).rotateY(a).translate(x,y,z));for(const u of w>1?[-w*.36,w*.36]:[0])post.push(new T.CylinderGeometry(.035,.035,mid+h/2+.3,6).translate(u,(mid+h/2)/2-.15,0).rotateY(a).translate(x,y,z))}
 const poles=new T.Mesh(mergeGeometries(post),new T.MeshStandardMaterial({color:0x5c5a52,roughness:.8,metalness:.3}));poles.castShadow=true;root.add(poles);props.build(root)
 for(const s of late)solid(s)
}

// ---- the sea: depth from the height map gives colour, clear shallows and foam.
export function seaside(m,land,ripple){
 const d=new Uint8Array(N*N);for(let i=0;i<d.length;i++)d[i]=Math.max(0,Math.min(255,(WATER-land.seen[i])*62))
 const bed=new T.DataTexture(d,N,N,T.RedFormat);bed.minFilter=bed.magFilter=T.LinearFilter;bed.unpackAlignment=1;bed.needsUpdate=true
 m.onBeforeCompile=s=>{Object.assign(s.uniforms,{bed:{value:bed},waves:{value:ripple},clock:land.clock})
  s.vertexShader='varying vec3 sea;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n sea=(modelMatrix*vec4(position,1.)).xyz;')
  s.fragmentShader=`varying vec3 sea;uniform sampler2D bed,waves;uniform float clock;float deep;
   float dot2(vec2 p){p=fract(p*vec2(.1031,.1137));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.13);}
   float puff(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(dot2(i),dot2(i+vec2(1,0)),f.x),mix(dot2(i+vec2(0,1)),dot2(i+1.),f.x),f.y);}
   vec2 wave(vec2 p){return texture2D(waves,p).xy*2.-1.;}
  `+s.fragmentShader.replace('#include <map_fragment>',`
   vec2 at=(sea.xz+${HALF.toFixed(1)}+${(STEP/2).toFixed(1)})/${(N*STEP).toFixed(1)};
   deep=all(lessThan(abs(at-.5),vec2(.498)))?texture2D(bed,at).r*4.11:4.;
   float clear=1.-exp(-deep*1.15);diffuseColor.rgb=mix(vec3(.115,.115,.07),vec3(.012,.034,.036),clear);
   vec2 q=mat2(.8,.6,-.6,.8)*sea.xz;float swell=.5+.5*sin(clock*.9-deep*9.+puff(q*.35)*5.),grain=puff(q*2.3+clock*.11)*.5+puff(q.yx*5.7-clock*.16)*.32+puff(q*13.)*.18;
   float foam=smoothstep(.42,.85,grain+.22*swell-deep*1.3)*smoothstep(.4,.04,deep)*smoothstep(0.,.05,deep);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.5,.52,.5),foam*.7);
   diffuseColor.a=max(mix(.2,.97,1.-exp(-deep*2.1))*smoothstep(0.,.03,deep),foam*.6);`)
   .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
   roughnessFactor=mix(roughnessFactor+.16*smoothstep(25.,160.,length(vViewPosition)),.8,foam);`)
   .replace('#include <normal_fragment_maps>',`
   {float far=length(vViewPosition);vec2 w=wave(sea.xz/6.2+vec2(.021,.013)*clock)*.55*(1.-.8*smoothstep(15.,70.,far))
     +wave(mat2(.8,.6,-.6,.8)*sea.xz/19.+vec2(-.009,.012)*clock)*.6*(1.-.6*smoothstep(50.,180.,far))+wave(mat2(.28,.96,-.96,.28)*sea.xz/53.+vec2(.004,-.005)*clock)*.5;
    normal=normalize(mat3(viewMatrix)*normalize(vec3(w.x*.17,1.,w.y*.17)));}`)}
 m.customProgramCacheKey=()=>'seaside'
}
