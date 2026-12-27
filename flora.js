// Trees, bushes and grass for the WebGL view: packed CC-BY models (source/flora.py)
// drawn as instances. Each plant picks its level of detail by distance; the main
// pass draws only plants in view while the shadow pass still gets all of them.
import * as T from './three.js';
import {rich} from './nature.js';
import {casting,shadowOnly} from './casting.js';
const wind={value:0};
export async function loadFlora(mobile){
 const [meta,bin]=await Promise.all([fetch(rich?'ue-flora.json':'flora.json').then(r=>r.json()),fetch(rich?'ue-flora.bin':'flora.bin').then(r=>r.arrayBuffer())]);
 const loader=new T.TextureLoader(),s=mobile?'-s':'';
 async function tex(name,color=true){
  const t=await loader.loadAsync(`${rich&&!name.includes('bark')&&name!=='reed'?'ue':'flora'}-${name}${s}.webp`);t.flipY=false;t.wrapS=t.wrapT=T.RepeatWrapping;
  if(color)t.colorSpace=T.SRGBColorSpace;t.anisotropy=mobile?2:8;return t
 }
 const mats={},jobs=[];
 for(const kind of Object.keys(meta)){
  const leaf=new T.MeshStandardMaterial({side:T.DoubleSide,alphaTest:.42,roughness:.78,metalness:0});leaf.name='flora-'+kind;
  leaf.userData.sway=kind==='reed'?.16:kind==='turf'?.05:kind==='bush'?.05:.09;leaf.userData.grass=kind==='reed'||kind==='turf';
  foliage(leaf);jobs.push(tex(kind).then(t=>leaf.map=t));mats[kind]={leaf};
  if(kind==='reed'||kind==='turf')continue;
  const bark=new T.MeshStandardMaterial({roughness:.95});bark.name='flora-bark-'+kind;mats[kind].bark=bark;
  jobs.push(tex(kind+'-bark').then(t=>bark.map=t),tex(kind+'-bark-n',false).then(t=>bark.normalMap=t))
 }
 await Promise.all(jobs);
 for(const [kind,list] of Object.entries(meta))for(const plant of list)plant.lods=plant.lods.map(parts=>parts.map(q=>({mat:mats[kind][q.k],leaf:q.k==='leaf',geo:shape(bin,q)})));
 return meta
}
export function shape(bin,q){
 const g=new T.BufferGeometry(),P=new Int16Array(bin,q.p,q.v*4),U=new Uint16Array(bin,q.t,q.v*2);
 const pos=new Float32Array(q.v*3),uv=new Float32Array(q.v*2),k=q.s/32767;
 for(let i=0;i<q.v;i++){
  pos[i*3]=P[i*4]*k;pos[i*3+1]=P[i*4+1]*k;pos[i*3+2]=P[i*4+2]*k;
  uv[i*2]=q.uv[0]+U[i*2]/65535*q.uv[2];uv[i*2+1]=1-(q.uv[1]+U[i*2+1]/65535*q.uv[3])
 }
 g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('uv',new T.BufferAttribute(uv,2));
 g.setAttribute('normal',new T.InterleavedBufferAttribute(new T.InterleavedBuffer(new Int8Array(bin,q.n,q.v*4),4),3,0,true));
 g.setIndex(new T.BufferAttribute(q.b?new Uint32Array(bin,q.x,q.i):new Uint16Array(bin,q.x,q.i),1));return g
}
// Wind, light shining through leaves, and crown normals that ignore card facing.
function foliage(m){
 m.onBeforeCompile=sh=>{
  sh.uniforms.wind=wind;const a=m.userData.sway.toFixed(3),grass=m.userData.grass;
  sh.vertexShader='uniform float wind;\n'+sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   #ifdef USE_INSTANCING
   vec3 root=instanceMatrix[3].xyz;float lift=${grass?'position.y*position.y':'smoothstep(0.,9.,position.y)'};
   float gust=.6+.4*sin(wind*.47+root.x*.07+root.z*.05);
   transformed.x+=(sin(wind*1.35+root.x*.6+position.y*.5)+.45*sin(wind*4.1+position.x*2.3+position.z*1.7))*${a}*lift*gust;
   transformed.z+=(cos(wind*1.1+root.z*.6+position.y*.4)+.45*sin(wind*3.7+position.z*2.1))*${a}*lift*gust;
   #endif`)
   // The shadow maps hold the plants at rest. A blade looks its shadow up from there too:
   // swaying in and out of its own shadow it would flicker in the sun.
   .replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
   #if defined(USE_SHADOWMAP) && defined(USE_INSTANCING)
   worldPosition=modelMatrix*(instanceMatrix*vec4(position,1.));
   #endif`);
  // Leaves and blades right in front of the lens dissolve instead of covering the screen.
  sh.fragmentShader=sh.fragmentShader.replace('#include <alphatest_fragment>',`#ifdef ALPHA_TO_COVERAGE
   // The edge is spread over the samples of the pixel. A harder one makes thin sunlit blades jump
   // between one and two pixels as they sway, and a pattern of dots near the lens would flicker too.
   diffuseColor.a=clamp((diffuseColor.a-alphaTest)/max(fwidth(diffuseColor.a),.5)+.5,0.,1.)*smoothstep(.7,1.7,length(vViewPosition));
   if(diffuseColor.a<.02)discard;
   #else
   #include <alphatest_fragment>
   if(smoothstep(.7,1.7,length(vViewPosition))<fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))discard;
   #endif`)
   .replace('#include <normal_fragment_begin>',T.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0','1.0'))
   .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
   #if NUM_DIR_LIGHTS > 0
    float through=pow(max(dot(normalize(vViewPosition),-directionalLights[0].direction),0.),2.5);
    // Leaves in the shade let much less sun through.
    float lit=sunLit;
    reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*mix(.25,1.,lit)*(.05+through*${grass?'.22':'.34'});
   #endif`)
 };
 m.customProgramCacheKey=()=>'flora-near'+m.userData.sway+m.userData.grass
}
export function plant(scene,flora,{trees,tufts,mobile,free,height}){
 let seed=90127;const r=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const up=new T.Vector3(0,1,0),q=new T.Quaternion,tilt=new T.Quaternion,e=new T.Euler,groups=[],color=new T.Color;
 const lists=new Map;
 trees.forEach((t,i)=>{
  const low=t.h<4.7,pick=r();
  const kind=low?'bush':t.type===0?'birch':pick<.16?'pine':t.type===1?'maple':pick<.6?'birch':'maple';
  const all=flora[kind],id=kind+Math.floor(r()*all.length),model=all[Number(id.slice(kind.length))];
  if(!lists.has(id))lists.set(id,{model,kind,items:[]});
  const want=low?Math.max(.9,t.h*.95):t.h*(kind==='pine'?1.32:1.12)*(.9+r()*.25),s=(rich?Math.min(want,model.h*1.45):want)/model.h,base=height(t.x,t.z);
  e.set((r()-.5)*.07,r()*Math.PI*2,(r()-.5)*.07);q.setFromEuler(e);
  const near=!low&&Math.max(Math.abs(t.x),Math.abs(t.z))<=54;let proxy=null;
  if(near){proxy=new T.Object3D;proxy.position.set(t.x,0,t.z);proxy.userData.crown={x:t.x,z:t.z,h:want};scene.add(proxy)}
  const b=.82+r()*.3,item={m:new T.Matrix4().compose(new T.Vector3(t.x,base-.03,t.z),q,new T.Vector3(s,s*(.95+r()*.1),s)),
   c:new T.Vector3(t.x,base+want*.5,t.z),rad:Math.max(want*.62,model.r*s),proxy,shade:new T.Color(b*(.95+r()*.1),b*(.93+r()*.1),b*.95)};
  lists.get(id).items.push(item)
 });
 for(const {model,kind,items} of lists.values()){
  const levels=model.lods.map((parts,far)=>{
   const meshes=parts.map(({geo,mat,leaf})=>{
    const o=new T.InstancedMesh(geo,mat,items.length);o.frustumCulled=false;o.castShadow=o.receiveShadow=true;o.name='flora-'+kind;
    o.setColorAt(0,color.set(0xffffff));o.instanceMatrix.setUsage(T.DynamicDrawUsage);o.userData.gpuOnly=true;o.userData.leafPart=leaf;
    o.onBeforeShadow=()=>{o.count=o.userData.all};o.onAfterShadow=()=>{o.count=o.userData.seen};
    // With none of them in view the mesh is left out of the picture and only casts shadows.
    // The farthest plants cannot reach the fine map around the camera.
    o.layers={mask:1,test:()=>casting.on?o.userData.all>0&&!(casting.near&&far===2):o.userData.seen!==0};scene.add(o);return o
   });
   return {meshes,bins:[[],[],[]],order:[]}
  });
  groups.push({levels,items,tree:kind!=='bush'})
 }
 // Grass: static cells, hidden beyond their range. Each is a draw of its own, so they are not too small.
 const cells=new Map,put=(kind,x,z,s)=>{
  const side=kind==='reed'?22:15,i=Math.floor(x/side),j=Math.floor(z/side),n=Math.floor(r()*flora[kind].length),key=kind+n+':'+i+':'+j;
  if(!cells.has(key))cells.set(key,{kind,n,x:(i+.5)*side,z:(j+.5)*side,items:[]});cells.get(key).items.push([x,z,s])
 };
 for(const t of tufts){
  const count=mobile?1:2;
  for(let i=0;i<count;i++){const x=t.x+(r()-.5)*.7*i,z=t.z+(r()-.5)*.7*i;if(free(x,z))put('reed',x,z,.55+t.h*1.5*(.7+r()*.6))}
  for(let i=0;i<(mobile?3:7);i++){const a=r()*6.28,d=.15+r()*1.1,x=t.x+Math.cos(a)*d,z=t.z+Math.sin(a)*d;if(free(x,z))put('turf',x,z,.8+r()*.9)}
 }
 for(let i=0;i<(mobile?3500:15000);i++){
  const x=(r()-.5)*104,z=(r()-.5)*104,patch=Math.sin(x*.31+Math.cos(z*.23)*2)+Math.cos(z*.37+x*.11);
  if(patch<-.25||!free(x,z))continue;put('turf',x,z,.6+r()*(patch>.7?1.3:.7));
  if(patch>1.1&&r()<.12)put('reed',x,z,.5+r()*.6)
 }
 const m=new T.Matrix4,p=new T.Vector3,sc=new T.Vector3;
 const reeds=new Map;
 for(const c of cells.values()){
  const {geo,mat}=flora[c.kind][c.n].lods[0][0],o=new T.InstancedMesh(geo,mat,c.items.length);
  c.items.forEach(([x,z,s],i)=>{q.setFromAxisAngle(up,r()*6.283);e.set((r()-.5)*.25,0,(r()-.5)*.25);q.multiply(tilt.setFromEuler(e));
   o.setMatrixAt(i,m.compose(p.set(x-c.x,height(x,z)-.015,z-c.z),q,sc.set(s,s*(.75+r()*.5),s)));const b=.72+r()*.42;o.setColorAt(i,color.setRGB(b*(1+r()*.08),b,b*(.86+r()*.12)))});
  if(c.kind==='reed'&&!mobile){if(!reeds.has(c.n))reeds.set(c.n,{geo,mat,items:[]});c.items.forEach((_,i)=>{o.getMatrixAt(i,m);m.elements[12]+=c.x;m.elements[14]+=c.z;reeds.get(c.n).items.push({m:m.clone(),x:m.elements[12],z:m.elements[14]})})}
  o.position.set(c.x,0,c.z);o.receiveShadow=true;o.name='flora-'+c.kind;
  o.userData.range=c.kind==='reed'?67:mobile?28:42;o.userData.gpuOnly=true;o.computeBoundingSphere();scene.add(o)
 }
 // The reeds around the camera cast their shadows as one mesh per model, not cell by cell. First those that can reach the fine map.
 for(const q of reeds.values()){
  const o=q.mesh=new T.InstancedMesh(q.geo,q.mat,q.items.length);o.name='flora-reed-shadow';o.castShadow=true;o.frustumCulled=false;o.userData.gpuOnly=true;
  o.layers=shadowOnly();o.instanceMatrix.setUsage(T.DynamicDrawUsage);o.onBeforeShadow=()=>{o.count=casting.near?q.near:q.all};scene.add(o)
 }
 const spot=new T.Vector3(1e9,0,0);
 function gather(at){
  spot.copy(at);
  for(const q of reeds.values()){
   const close=[],far=[];
   for(const it of q.items){const d=Math.hypot(it.x-at.x,it.z-at.z);if(d<46)close.push(it);else if(d<67)far.push(it)}
   q.near=close.length;q.all=close.length+far.length;close.concat(far).forEach((it,i)=>q.mesh.setMatrixAt(i,it.m));
   q.mesh.visible=q.all>0;q.mesh.count=q.all;q.mesh.instanceMatrix.needsUpdate=true
  }
 }
 const near=mobile?[9,24]:[24,52],bnear=mobile?[5,14]:[14,32],frustum=new T.Frustum,pm=new T.Matrix4,ball=new T.Sphere;
 return function update(cam){
  wind.value=performance.now()*.001%3600;
  if(Math.hypot(cam.position.x-spot.x,cam.position.z-spot.z)>4)gather(cam.position);
  frustum.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  const zoom=Math.tan(cam.fov*Math.PI/360)/.55;
  for(const g of groups){
   const lim=g.tree?near:bnear;
   let changed=false;
   for(const it of g.items){
    const d=it.c.distanceTo(cam.position)*zoom,k=d<lim[0]?0:d<lim[1]?1:2;ball.set(it.c,it.rad);
    const bin=!frustum.intersectsSphere(ball)?2:it.proxy&&!it.proxy.visible?1:0;
    if(it.level!==k||it.bin!==bin){it.level=k;it.bin=bin;changed=true}
   }
   if(!changed&&g.overhead===cam.userData.overhead)continue;
   g.overhead=cam.userData.overhead;
   // Keep visible plants first, then hidden crowns and off-screen shadow casters.
   // Wind is a shader uniform, so only a new instance order needs a GPU upload.
   for(const level of g.levels)for(const bin of level.bins)bin.length=0;
   for(const it of g.items)g.levels[it.level].bins[it.bin].push(it);
   for(const {meshes,bins,order} of g.levels){
    const [full,hidden]=bins;
    let count=0,dirty=false;
    for(const bin of bins)for(const it of bin){
     if(order[count]!==it){
      for(const o of meshes){o.setMatrixAt(count,it.m);o.setColorAt(count,it.shade)}
      order[count]=it;dirty=true
     }
     count++
    }
    for(const o of meshes){
     if(dirty){o.instanceMatrix.needsUpdate=true;o.instanceColor.needsUpdate=true}
     o.userData.all=count;o.count=o.userData.seen=full.length+(o.userData.leafPart||g.overhead?0:hidden.length);o.visible=count>0
    }
   }
  }
 }
}
