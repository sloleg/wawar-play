import * as T from './three.js';
import {finish} from './gfx.js';
import {casting,oneShadow} from './casting.js';
// Made of many meshes, none of which moves on its own.
const solids=new Set(['Усадьба','Пробитая крыша','Гумно','Гаражный ряд','Field supplies','Sandbag parapet','camp']);
// Every picture asked for, so that all of them can reach the video card before the first battle frame.
const pictures=new Set,fetchPicture=T.TextureLoader.prototype.load;
T.TextureLoader.prototype.load=function(url,done,progress,fail){const t=fetchPicture.call(this,url,done,progress,e=>{pictures.delete(t);fail?.(e)});pictures.add(t);return t};
// Around the camera shadows come from a second, finer map; further off from the one over the whole field.
{const from='directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]',c=T.ShaderChunk.lights_fragment_begin,at=c.indexOf(from),end=c.indexOf(': 1.0;',at)+6;
 const far=c.slice(at,end),near=far.replaceAll('[ i ]','[ 1 ]').replaceAll('directionalLightShadow.','directionalLightShadows[ 1 ].');
 // sunLit: how much of the sun reaches this point; leaves use it again. The light of the finer map is black, so nothing is reckoned for it.
 if(at>0)T.ShaderChunk.lights_fragment_begin='float sunLit=1.;\n'+(c.slice(0,at)+`#if NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 0
   {vec3 full=directLight.color;vec2 edge=abs(vDirectionalShadowCoord[1].xy/vDirectionalShadowCoord[1].w-.5);float blend=smoothstep(.4,.48,max(edge.x,edge.y));
    if(blend<1.){${near}}
    vec3 fine=directLight.color;directLight.color=full;
    if(blend>0.){${far}}
    directLight.color=mix(fine,directLight.color,blend);sunLit=directLight.color.g/max(full.g,1e-5);}
  #elif UNROLLED_LOOP_INDEX == 0
   {vec3 full=directLight.color;${far}
   sunLit=directLight.color.g/max(full.g,1e-5);}
  #endif`+c.slice(end).replace(/RE_Direct\( directLight,[^;]*;/,'\n#if UNROLLED_LOOP_INDEX != 1\n$&\n#endif\n'))}
const pause=()=>new Promise(done=>setTimeout(done));
const sun=new T.Vector3(-1.18,.82,-.74).normalize();
// The brightest part of the sky photograph lies at 67.5% of its width.
export function skyTurn(direction){
 return .675-(Math.atan2(direction.z,direction.x)/(2*Math.PI)+.5)
}
export async function makeView(canvas,scene){
 let gl;
 try{gl=canvas.getContext('webgl2',{alpha:false,antialias:true,powerPreference:'high-performance'})}catch{}
 const mobile=matchMedia('(pointer:coarse)').matches;
 if(!gl)return cpu(canvas,scene,mobile);
 const r=new T.WebGLRenderer({canvas,context:gl,antialias:false,alpha:false});
 r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;r.toneMapping=T.NoToneMapping;
 r.outputColorSpace=T.SRGBColorSpace;
 {const maps=r.shadowMap,draw=maps.render;maps.render=(lights,...a)=>{casting.on=true;for(const l of lights){casting.near=l===close;draw.call(maps,[l],...a)}casting.on=casting.near=false}}
 const KEY=4.1,key=new T.DirectionalLight(0xffd3a0,KEY),direction=sun.clone();
 key.position.copy(direction).multiplyScalar(110);
 Object.assign(key.shadow.camera,{left:-65,right:65,top:65,bottom:-65,near:1,far:220});
 const res=Math.min(mobile?2048:4096,r.capabilities.maxTextureSize);
 key.castShadow=true;key.shadow.bias=-.00012;key.shadow.normalBias=.035;
 key.shadow.mapSize.set(res,res);key.shadow.autoUpdate=false;key.shadow.needsUpdate=true;
 const NEAR=17,close=mobile?null:new T.DirectionalLight(0,0);
 if(close){
  Object.assign(close.shadow.camera,{left:-NEAR,right:NEAR,top:NEAR,bottom:-NEAR,near:1,far:220});
  close.castShadow=true;close.shadow.bias=-.00008;close.shadow.normalBias=.018;close.shadow.mapSize.set(2048,2048);
  close.shadow.autoUpdate=false;close.shadow.needsUpdate=true
 }
 let shadowTime=-1e4;
 const fill=new T.HemisphereLight(0xc4d8ee,0x6d5a44,.6);scene.add(key,key.target,fill);if(close)scene.add(close,close.target);
 // Photographed sky (Poly Haven, CC0), turned so its glow sits behind the sun light.
 const map=await new T.TextureLoader().loadAsync(mobile?'sky-small.webp':'sky.webp');
 map.colorSpace=T.SRGBColorSpace;map.wrapS=T.RepeatWrapping;map.generateMipmaps=false;map.minFilter=T.LinearFilter;
 const turn=skyTurn(sun);
 const sky=new T.Mesh(new T.SphereGeometry(160,48,24),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,
  uniforms:{map:{value:map},turn:{value:turn},ground:{value:new T.Color(0x5b5040)},
    horizon:{value:new T.Color()},zenith:{value:new T.Color()},disk:{value:new T.Color(0)},lightDir:{value:direction}},
  vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}',
  fragmentShader:`varying vec3 d;uniform sampler2D map;uniform float turn;uniform vec3 ground,horizon,zenith,disk,lightDir;
   void main(){vec3 n=normalize(d);float u=atan(n.z,n.x)/6.2831853+.5+turn,v=asin(clamp(n.y,0.,1.))/1.5707963;
    vec3 c=textureLod(map,vec2(u,max(v,.004)),0.).rgb;c*=1.+1.1*smoothstep(.75,1.,dot(c,vec3(.333)));
    c*=mix(horizon,zenith,smoothstep(.04,.76,n.y));
    float alignment=dot(n,lightDir),halo=max(0.,1.-(1.-alignment)*55.);
    c+=disk*(.18*halo*halo+2.6*smoothstep(.99978,.99986,alignment));
    gl_FragColor=vec4(mix(ground,c,smoothstep(-.06,.0,n.y)),1.);}`}));
 // Last of all solid things, only where nothing stands before it.
 sky.renderOrder=90;sky.frustumCulled=false;
 {const lab=new T.Scene();lab.add(sky);const gen=new T.PMREMGenerator(r);scene.environment=gen.fromScene(lab,0,.1,400).texture;gen.dispose()}
 scene.environmentIntensity=1.4;scene.add(sky);
 scene.userData.air=new T.Scene();
 let mirror=null;
 const lighting={sun:direction,key,fill,sky:sky.material.uniforms,turn,cool:new T.Color(0xa9bccb),warm:new T.Color(0xffd9a6)};
 const post=finish(r,{mobile,...lighting});lighting.grade=post.grade;
 const ranged=[],hot=new T.MeshBasicMaterial({color:0xffffff}),orig=new Map;
 const night=new T.Color(0x0b0e10);
 let oldThermal=false,tuned=false;
 function thermal(enable){
  if(oldThermal===enable)return;oldThermal=enable;
  if(enable)scene.traverse(o=>{if(o.isMesh&&o.userData.heat&&!o.material.transparent){orig.set(o,o.material);o.material=hot}});
  else{for(const [o,m] of orig)o.material=m;orig.clear()}
  scene.background=enable?night:null;key.intensity=enable?.5:KEY;fill.intensity=enable?.12:.6;scene.environmentIntensity=enable?.16:1.4
 }
 function prepare(){
  tuned=true;ranged.length=0;const an=Math.min(mobile?4:8,r.capabilities.getMaxAnisotropy()),seen=new Set;
  function tune(m){
   if(!m||seen.has(m))return;seen.add(m);
   if(m.alphaTest>0&&!m.transparent)m.alphaToCoverage=true;
   for(const k of ['map','normalMap','roughnessMap'])if(m[k]&&m[k].anisotropy<an){m[k].anisotropy=an;m[k].needsUpdate=true}
  }
  const whole=[];
  function collect(o){
   if(solids.has(o.name))whole.push(o);
   // Solid things first, then leaves, then the ground: its shader is the dearest and most of it is covered.
   if(o.isMesh&&!o.renderOrder&&!o.material.transparent)o.renderOrder=o.material.alphaTest>0?1:!o.castShadow&&o.geometry.parameters?.widthSegments>99?2:0;
   if(o.userData.range)ranged.push({o,at:o.getWorldPosition(new T.Vector3),limit:(o.userData.range*(mobile?.76:1))**2});
   if(Array.isArray(o.material))o.material.forEach(tune);else tune(o.material);
  }
  // Map switches call retune. Keep temporarily hidden units and effects on the active map.
  for(const root of scene.children)if(root.visible||!root.userData.mapRoot)root.traverse(collect);
  whole.forEach(oneShadow);
 }
 // On a map larger than the shadow box the box follows the action in 4 m steps.
 const centre=new T.Vector3,ahead=new T.Vector3,axisX=new T.Vector3,axisY=new T.Vector3,up=new T.Vector3(0,1,0);
 // Whole texels only, so shadow edges do not crawl when the box moves.
 function snap(v,texel){
  axisX.crossVectors(up,direction).normalize();axisY.crossVectors(direction,axisX);
  for(const a of [axisX,axisY]){const d=v.dot(a);v.addScaledVector(a,Math.round(d/texel)*texel-d)}
 }
 // Reflections and ambient light of the chosen time of day, taken from the sky as it is now.
 const gen=new T.PMREMGenerator(r);
 function relight(){
  const parent=sky.parent,lab=new T.Scene,seen=sky.visible;sky.position.set(0,0,0);sky.visible=true;lab.add(sky);
  // Light that has bounced around is paler than the sky itself.
  const tint=[sky.material.uniforms.horizon.value,sky.material.uniforms.zenith.value],full=tint.map(c=>c.clone());for(const c of tint){const m=Math.max(c.r,c.g,c.b);c.lerp(new T.Color(m,m,m),.45)}
  const next=gen.fromScene(lab,0,.1,400);tint.forEach((c,i)=>c.copy(full[i]));(parent??scene).add(sky);sky.visible=seen;
  scene.environment=next.texture;scene.environmentRotation.y=0;mirror?.dispose();mirror=next
 }
 // Does during loading what the first frame would otherwise do at once: pictures one by one, then shaders.
 async function warm(cam){
  if(!tuned)prepare();
  const until=performance.now()+15000;
  for(const t of pictures){
   while(pictures.has(t)&&!t.image?.width&&performance.now()<until)await new Promise(done=>setTimeout(done,30));
   if(t.image?.width){await t.image.decode?.().catch(()=>{});r.initTexture(t);await pause()}
   pictures.delete(t)
  }
  await post.compile(scene,cam)
 }
 return {gpu:true,lighting,relight,warm,retune(){tuned=false;shadowTime=-1e4},resize(w,h){r.setSize(w,h,false);post.resize(w,h)},draw(cam,ir,active=true){
   if(!tuned)prepare();
   thermal(ir);sky.visible=!ir;sky.position.copy(cam.position);
   for(const {o,at,limit} of ranged)o.visible=cam.position.distanceToSquared(at)<limit;
   scene.userData.flora?.(cam);
   const now=performance.now();
   // The fine map is redrawn in every frame: a shadow that lags behind a runner or the swaying grass
   // and then catches up flickers in the sun. The one over the whole field is far off and costs the most, so it waits.
   if(now-shadowTime>(mobile?active?95:600:active?64:600)){shadowTime=now;
    const c=scene.userData.focus;centre.set(c?Math.round(c.x/4)*4:0,0,c?Math.round(c.z/4)*4:0);snap(centre,130/res);key.target.position.copy(centre);key.position.copy(direction).multiplyScalar(110).add(centre);key.shadow.needsUpdate=true}
   if(close){
    cam.getWorldDirection(ahead).setY(0).normalize();centre.copy(cam.position).addScaledVector(ahead,NEAR*.62);snap(centre,2*NEAR/2048);
    close.target.position.copy(centre);close.position.copy(direction).multiplyScalar(110).add(centre);close.shadow.needsUpdate=true
   }
   post.render(scene,cam,ir)
 }}
}
async function cpu(canvas,scene,mobile){
 const {instance:{exports:wasm}}=await WebAssembly.instantiate(await (await fetch('./cpu.wasm')).arrayBuffer(),{});
 const ctx=canvas.getContext('2d',{alpha:false}),mem=wasm.memory;
 let cursor=65536;
 function allocate(bytes){
  let base=cursor;cursor=(base+bytes+15)&~15;
  if(cursor>mem.buffer.byteLength)mem.grow(Math.max(64,Math.ceil((cursor-mem.buffer.byteLength)/65536)));
  return base
 }
 const undo=allocate(1048576),matrix=allocate(256),shadow=allocate(2048*2048*4),cap=1200*900,clr=allocate(cap*4),depth=allocate(cap*4);
 const maps=new WeakMap,geos=new WeakMap,unmapped={ptr:0,w:1,h:1};
 let bufsize=180000,tmp=allocate(bufsize*48+512);
 function texture(map){
  if(!map||!map.image)return unmapped;
  const cached=maps.get(map);if(cached)return cached;
  const a=map.image,w=a.width,h=a.height,ptr=allocate(w*h*4);
  let b;
  if(a.data)b=a.data;else if(a.getContext)b=a.getContext('2d').getImageData(0,0,w,h).data;
  else{let cc=document.createElement('canvas');cc.width=w;cc.height=h;
   const sc=cc.getContext('2d');sc.drawImage(a,0,0);b=sc.getImageData(0,0,w,h).data}
  let pixels=new Uint8Array(mem.buffer,ptr,w*h*4);
  if(map.flipY){for(let j=0;j<h;j++)pixels.set(b.subarray(j*w*4,(j+1)*w*4),(h-j-1)*w*4)}
  else pixels.set(b);
  let out={ptr,w,h};maps.set(map,out);return out
 }
 function shape(g,mat){
  const cached=geos.get(g);if(cached)return cached;
  if(!g.attributes.normal)g.computeVertexNormals();
  let {position:p,normal:n,uv,color:col}=g.attributes,N=p.count,ni=g.index?g.index.count:N;
  if(N>bufsize){bufsize=N;tmp=allocate(N*48+512)}
  const start=allocate(N*44),idx=allocate(ni*4),out=new Float32Array(mem.buffer,start,N*11);
  const index=new Uint32Array(mem.buffer,idx,ni);
  if(g.index)index.set(g.index.array);else for(let i=0;i<ni;i++)index[i]=i;
  for(let i=0,j=0;i<N;i++){
   out[j++]=p.getX(i);out[j++]=p.getY(i);out[j++]=p.getZ(i);
   out[j++]=n.getX(i);out[j++]=n.getY(i);out[j++]=n.getZ(i);
   out[j++]=uv?uv.getX(i)*(mat.map?.repeat.x??1):0;out[j++]=uv?uv.getY(i)*(mat.map?.repeat.y??1):0;
   out[j++]=col?Math.sqrt(col.getX(i)):1;out[j++]=col?Math.sqrt(col.getY(i)):1;out[j++]=col?Math.sqrt(col.getZ(i)):1
  }
  let info={start,N,idx,ni};geos.set(g,info);return info;
 }
 const clip=new T.Matrix4(),vpm=new T.Matrix4(),inv=new T.Matrix4(),light=new T.Vector3(),frustum=new T.Frustum(),p=new T.Vector3;
 let renderedShadow=false,m;
 function submit(o,shadowPass=false){
   const mat=o.material;if(!mat||!mat.visible||mat.opacity<.2)return;
   const {start,N,idx,ni}=shape(o.geometry,mat),alpha=Math.round(mat.alphaTest*255);
   const tex=shadowPass&&!alpha?unmapped:texture(mat.map);
   // Geometry and texture uploads can grow WASM memory, detaching the previous view.
   if(m?.buffer!==mem.buffer)m=new Float32Array(mem.buffer,matrix,38);
   m.set(o.matrixWorld.elements,16);
   let flags=0;
   if(!shadowPass){
    clip.multiplyMatrices(vpm,o.matrixWorld);
    light.copy(sun).transformDirection(inv.copy(o.matrixWorld).invert());
    m.set(clip.elements);light.toArray(m,32);
    m[35]=Math.sqrt(mat.color.r);m[36]=Math.sqrt(mat.color.g);m[37]=Math.sqrt(mat.color.b);
    flags=(o.userData.heat?1:0)|(mat.side!==T.FrontSide?2:0)|(mat.isMeshBasicMaterial?4:0)|(o.userData.leaves?8:0);
   }
   wasm.batch(matrix,start,N,idx,ni,tmp,tex.ptr,tex.w,tex.h,alpha,flags);
 }
 const list=[];
 let image=null;
 return {gpu:false,retune(){renderedShadow=false},resize(w,h){const s=Math.min(1,Math.sqrt(cap/(w*h)));canvas.width=Math.floor(w*s);canvas.height=Math.floor(h*s);image=null},
  draw(cam,ir){
   cam.updateMatrixWorld();scene.updateMatrixWorld();
   vpm.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
   frustum.setFromProjectionMatrix(vpm);
   let w=canvas.width,h=canvas.height;
   if(!renderedShadow){
    wasm.start(w,h,clr,depth,shadow,true,false);
    scene.traverseVisible(o=>{if(o.isMesh&&o.castShadow&&!o.userData.dynamic&&!o.isInstancedMesh)submit(o,true)});
    renderedShadow=true
   }
   wasm.dynamicShadows(undo);
   list.length=0;
   scene.traverseVisible(o=>{
    if(!o.isMesh||o.isInstancedMesh)return;
    if(o.castShadow&&o.userData.dynamic)submit(o,true);
    if(!frustum.intersectsObject(o))return;
    if(o.userData.range&&p.setFromMatrixPosition(o.matrixWorld).distanceToSquared(cam.position)>(o.userData.range*(mobile?.76:1))**2)return;
    list.push(o)
   });
   wasm.start(w,h,clr,depth,shadow,false,ir);
   for(const o of list)submit(o);
   wasm.restore();
   if(!image||image.data.buffer!==mem.buffer)image=new ImageData(new Uint8ClampedArray(mem.buffer,clr,w*h*4),w,h);
   ctx.putImageData(image,0,0)
  }}
}
