// Realistic soldiers for the WebGL view: CC-BY models with
// a shared skeleton. Armed soldiers move by moves.js, the unarmed medic by the clips of source/troops.py.
// Same interface as soldier() in people3.js.
import * as T from './three.js';
import {armed,loadMoves} from './moves.js';
let data=null;
const SIDES={player:['ally','ak12',0x1f9c92],medic:['ally',null,0x1f9c92],fox:['fox','ak12',0x1f9c92],enemy:['foe','ak74',0xd0691c]};
export async function loadTroops(mobile){
 const [meta,bin]=await Promise.all([fetch('troops.json').then(r=>r.json()),fetch('troops.bin').then(r=>r.arrayBuffer())]);
 const loader=new T.TextureLoader(),s=mobile?'-s':'',mats={},jobs=[];
 const tex=async(name,color)=>{const t=await loader.loadAsync(`troops-${name}${s}.webp`);t.flipY=false;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=mobile?2:8;if(color)t.colorSpace=T.SRGBColorSpace;return t};
 const normal={},rough={};
 for(const i of [0,1]){jobs.push(tex(`body${i}-n`,false).then(t=>normal[i]=t),tex(`body${i}-r`,false).then(t=>rough[i]=t))}
 for(const n of ['ally0','ally1','foe0','foe1','fox0','fox1','ak74']){
  const gun=n==='ak74',m=mats[n]=new T.MeshStandardMaterial({roughness:gun?.5:1,metalness:gun?.35:0});m.name='troops-'+n;
  jobs.push(tex(n,true).then(t=>m.map=t));if(gun)jobs.push(tex(n+'-n',false).then(t=>m.normalMap=t))
 }
 {const c=document.createElement('canvas');c.width=64;c.height=1;const g=c.getContext('2d');for(let i=0;i<64;i++){const v=Math.round(24+i*1.7);g.fillStyle=`rgb(${v},${v},${v+1})`;g.fillRect(i,0,1,1)}
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.flipY=false;mats.ak12=new T.MeshStandardMaterial({map:t,roughness:.52,metalness:.3})}
 mats.hair=new T.MeshStandardMaterial({color:0x5a3b25,roughness:.7});
 await Promise.all(jobs);for(const w of ['ally','foe','fox'])for(const i of [0,1]){mats[w+i].normalMap=normal[i];mats[w+i].roughnessMap=rough[i]}
 const attr=(o,n,A,size,norm)=>new T.BufferAttribute(new A(bin,o,n*size),size,norm);
 const geometry=q=>{
  const g=new T.BufferGeometry();g.setAttribute('position',attr(q.p,q.v,Float32Array,3));g.setAttribute('uv',attr(q.t,q.v,Float32Array,2));
  g.setAttribute('normal',new T.InterleavedBufferAttribute(new T.InterleavedBuffer(new Int8Array(bin,q.n,q.v*4),4),3,0,true));
  if(q.j!==undefined){g.setAttribute('skinIndex',attr(q.j,q.v,Uint8Array,4));g.setAttribute('skinWeight',attr(q.w,q.v,Uint8Array,4,true))}
  g.setIndex(attr(q.x,q.i,Uint16Array,1));g.boundingSphere=new T.Sphere(new T.Vector3(0,.95,0),1.7);return g
 };
 const guns={},clips={},m=meta.man,hip=m.joints[0].p[1];
 // glTF textures start at the top, Blender's coordinates at the bottom
 const parts=m.parts.map(q=>{const g=geometry(q),uv=g.attributes.uv;if(q.m!=='band'&&q.m!=='hair')for(let i=0;i<uv.count;i++)uv.setY(i,1-uv.getY(i));return {geo:g,mat:q.m,who:q.who}});
 const man={parts,joints:m.joints,hip},own=meta.clipJoints,M=own.length;
 for(const [k,c] of Object.entries(meta.clips)){
  const loop=c.loop,F=c.n+(loop?1:0),times=Float32Array.from({length:F},(_,i)=>i/30),Q=new Int16Array(bin,c.q,c.n*M*4),H=new Float32Array(bin,c.h,c.n*3),tracks=[];
  for(let j=0;j<M;j++){
   if(k==='reload'&&!/Spine1|Neck|Head|Shoulder|Arm|Hand/.test(own[j]))continue; // the legs keep walking
   const v=new Float32Array(F*4);for(let i=0;i<F;i++)for(let e=0;e<4;e++)v[i*4+e]=Q[((i%c.n)*M+j)*4+e]/32767;tracks.push(new T.QuaternionKeyframeTrack(own[j]+'.quaternion',times,v))
  }
  if(k!=='reload')tracks.push(new T.VectorKeyframeTrack('Hips.position',times,Float32Array.from({length:F*3},(_,i)=>H[i%(c.n*3)])));
  clips[k]=new T.AnimationClip(k,(F-1)/30,tracks);clips[k].stride=c.stride
 }
 for(const [n,g] of Object.entries(meta.guns)){const q=g.parts[0],geo=geometry(q);geo.boundingSphere=null;geo.computeBoundingSphere();if(n==='ak74'){const uv=geo.attributes.uv;for(let i=0;i<uv.count;i++)uv.setY(i,1-uv.getY(i))}const all=geo.index.array,cut=all.length-(g.mag??0),mag=geo.clone();geo.setIndex(new T.BufferAttribute(all.slice(0,cut),1));mag.setIndex(new T.BufferAttribute(all.slice(cut),1));guns[n]={geo,mag,mat:mats[n],muzzle:new T.Vector3(...g.muzzle)}}
 await loadMoves(m.joints);
 return data={man,guns,clips,mats}
}
const band={};
function sidearm(){
 const root=new T.Group();
 for(const [w,h,d,x,y,z,color] of [
  [.042,.047,.208,0,.056,-.056,0x414446],
  [.04,.038,.157,0,.023,-.044,0x181b1c],
  [.041,.108,.056,0,-.035,.006,0x252624],
  [.014,.014,.025,0,.084,-.139,0x111415],
  [.012,.028,.012,0,-.002,-.075,0x151719],
  [.012,.01,.055,0,-.018,-.05,0x151719]
 ]){
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color,roughness:.52,metalness:.3}));
  mesh.position.set(x,y,z);mesh.castShadow=true;root.add(mesh)
 }
 return root
}
export function trooper(role='player',hostile=false){
 const [who,gunName,bandColor]=SIDES[role]??SIDES.player,{man,guns,clips,mats}=data,root=new T.Group,size=who==='fox'?.945:1;root.name='infantry-'+role;
 const bones=man.joints.map(j=>{const b=new T.Bone;b.name=j.n;b.position.fromArray(j.p);b.quaternion.fromArray(j.q);return b});
 man.joints.forEach((j,i)=>{if(j.u>=0)bones[j.u].add(bones[i])});
 const by=Object.fromEntries(bones.map(b=>[b.name,b]));root.add(bones[0]);root.updateMatrixWorld(true);
 const skeleton=new T.Skeleton(bones);bones[0].scale.setScalar(size);
 const look=hostile&&who==='fox'?'foe':who;
 const tape=hostile?SIDES.enemy[2]:bandColor;
 band[tape]??=new T.MeshStandardMaterial({color:tape,roughness:.62,side:T.DoubleSide});
 for(const {geo,mat,who:only} of man.parts){if(only&&!only.includes(who))continue;const o=new T.SkinnedMesh(geo,mat==='band'?band[tape]:mats[mat==='hair'?mat:look+mat]);o.castShadow=o.receiveShadow=true;o.bind(skeleton,new T.Matrix4);o.boundingSphere=geo.boundingSphere.clone();root.add(o)}
 if(gunName){
  const g=guns[gunName],gun=new T.Mesh(g.geo,g.mat),pistol=Object.assign(sidearm(),{name:'sidearm'}),mag=new T.Mesh(g.mag,g.mat),clip=new T.Mesh(new T.BoxGeometry(.024,.1,.034),new T.MeshStandardMaterial({color:0x2b2d2e,roughness:.5,metalness:.4}));gun.castShadow=mag.castShadow=true;clip.geometry.translate(0,-.045,.006);gun.add(mag);pistol.add(clip);pistol.visible=false;root.add(gun,pistol);
  return armed({root,joints:bones,by,gun,pistol,mags:{rifle:mag,pistol:clip},muzzle:g.muzzle,size,handguard:gunName==='ak74'?.02:0,seed:man.count=(man.count??0)+1.7})
 }
 const mixer=new T.AnimationMixer(root),acts={};
 for(const k of Object.keys(clips)){const a=acts[k]=mixer.clipAction(clips[k]);a.setEffectiveWeight(0);a.play();if(k==='death'||k==='fall'||k==='reload'){a.setLoop(T.LoopOnce,1);a.clampWhenFinished=true}}
 const own=clips,seed=man.count=(man.count??0)+1.7;
 acts.kneel.setLoop(T.LoopPingPong,Infinity);
 for(const k of ['idle','crouch'])acts[k].time=seed*1.31%own[k].duration;
 const GAITS=['walk','tac','sneak','run','sprint'],steps=Object.keys(acts).filter(k=>GAITS.some(g=>k===g||k===g+'L'||k===g+'R'||k===g+'B'));for(const k of steps)acts[k].timeScale=0;
 let phase=seed%1;
 const w=Object.fromEntries(Object.keys(acts).map(k=>[k,0]));
 let prev=-1,dead=false,crouched=false,low=false;
 const self={root,update,die,revive,skinned:true,alert:false,speed:0,steady:false,heading:0};
 function update(time,speed=0,crouch=false){
  const first=prev===-1||time<prev,dt=first?0:Math.min(time-prev,.16);prev=time;const v=speed>0?self.speed||speed*3.6:0,want={};
  if(dead)want[low?'fall':'death']=1;
  else if(role==='medic'&&crouch)want.kneel=1;
  else if(v>.12){
   // Weapon ready: the body stays on the target and the legs step along the way they go.
   const ready=self.steady,a=ready?self.heading:0,f=Math.cos(a),l=Math.sin(a);
   const add=(g,m)=>{if(m<.001)return;if(f>0)want[g]=(want[g]??0)+m*f*f;else want[g+'B']=m*f*f;want[g+(l>0?'L':'R')]=m*l*l};
   if(crouch)add('sneak',1);
   else{
    const fast=Math.min(1,Math.max(0,(v-2.1)/.9)),hard=Math.min(1,Math.max(0,(v-4.5)/.7));
    if(ready){add('walk',1-fast);add('tac',fast)}
    else{want.walk=1-fast;want.run=fast*(1-hard);want.sprint=fast*hard}
   }
  }else want[crouch?'crouch':'idle']=1;
  const k=first?1:1-Math.exp(-dt*(dead?14:8));let sum=0;crouched=crouch;for(const n in w){if(n==='reload')continue;w[n]+=((want[n]??0)-w[n])*k;if(w[n]<.002)w[n]=0;sum+=w[n]}
  for(const n in w)if(n!=='reload')acts[n].setEffectiveWeight(w[n]/sum);
  // All step cycles share one phase, so any two of them can be mixed.
  let stride=0,part=0;for(const n of steps){stride+=w[n]*own[n].stride;part+=w[n]}
  if(part>.01)phase=(phase+Math.min(3.4,v/(stride/part))*dt)%1;
  for(const n of steps)acts[n].time=phase*own[n].duration;
  acts.idle.timeScale=1;acts.crouch.timeScale=1;acts.kneel.timeScale=.3;mixer.update(dt)
 }
 function die(){dead=true;low=crouched;const a=acts[low?'fall':'death'];a.reset();a.time=low?.32:.76;a.timeScale=1.85;a.play()}
 function revive(){dead=false;low=false;for(const n in w)w[n]=0;prev=-1}
 update(0,0,role==='medic');prev=-1;
 return self
}
