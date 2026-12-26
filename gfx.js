// Screen-space finish for the WebGL view: ambient occlusion, aerial haze lit by
// the sun, bloom, filmic tone curve and grading. The scene is drawn once into a
// multisampled half-float target; everything here works from colour and depth.
import * as T from './three.js';
// Haze shared by the picture and by the particles, which are drawn over it later.
// key and fill are the light on smoke: about white by day, warm or dim otherwise.
const V=value=>({value});
export const veil={on:V(0),deep:V(0),veilDepth:V(null),veilRes:V(new T.Vector2(1,1)),veilZ:V(new T.Vector2(.1,200)),sun:V(new T.Vector3(0,1,0)),cool:V(new T.Color),warm:V(new T.Color),keyLight:V(new T.Color(1,1,1)),fillLight:V(new T.Color(1,1,1))};
export function lightSmoke(key,fill){
 const soft=(l,day,out)=>{const c=out.copy(l.color).multiplyScalar(l.intensity/day),y=c.r*.2126+c.g*.7152+c.b*.0722;c.lerp(new T.Color(y,y,y),.45).multiplyScalar(Math.min(1,y)**.6)};
 soft(key,3.02,veil.keyLight.value);soft(fill,.56,veil.fillLight.value)
}
const airGLSL=`uniform vec3 sun,cool,warm;
vec4 airAt(vec3 eye,vec3 p){vec3 v=p-eye;float d=length(v),low=exp(-max(p.y,0.)*.055);
 return vec4(mix(cool,warm,pow(max(dot(v/max(d,.001),sun),0.),5.)*.85),min(.94,1.-exp(-max(d-14.,0.)*(.0024+.0046*low))));}
`;
// For particle shaders: soft edges where they meet the scene, and the same haze.
export const veilGLSL=`uniform float on,deep;uniform highp sampler2D veilDepth;uniform vec2 veilRes,veilZ;
float veilLine(float z){return veilZ.x*veilZ.y/(veilZ.y-z*(veilZ.y-veilZ.x));}
// The particle target has no depth buffer of its own, so this is also what hides them behind walls.
float veilSoft(float size){if(deep<.5)return 1.;return clamp((veilLine(texture2D(veilDepth,gl_FragCoord.xy/veilRes).r)-veilLine(gl_FragCoord.z))/size,0.,1.);}
`+airGLSL;
const quad=`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const common=`precision highp float;varying vec2 vUv;uniform highp sampler2D tDepth;uniform mat4 invProj;
vec3 viewAt(vec2 uv){float d=texture2D(tDepth,uv).r;vec4 p=invProj*vec4(vec3(uv,d)*2.-1.,1.);return p.xyz/p.w;}`;
function target(w,h,type,extra={}){return new T.WebGLRenderTarget(w,h,{type,depthBuffer:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter,...extra})}
export function finish(r,{mobile,sun,cool,warm}){
 const cam=new T.OrthographicCamera(-1,1,1,-1,0,1),mesh=new T.Mesh(new T.PlaneGeometry(2,2)),stage=new T.Scene();
 mesh.frustumCulled=false;stage.add(mesh);
 const pass=(frag,uniforms)=>new T.ShaderMaterial({vertexShader:quad,fragmentShader:frag,uniforms,depthTest:false,depthWrite:false});
 const u=v=>({value:v});
 const samples=mobile?6:12;
 const ao=pass(common+`uniform vec2 res;uniform mat4 proj;
 float hash(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
 void main(){
  float raw=texture2D(tDepth,vUv).r;if(raw>=.99999){gl_FragColor=vec4(1.);return;}
  vec3 p=viewAt(vUv);vec2 e=1./res;
  vec3 r1=viewAt(vUv+vec2(e.x,0.))-p,l1=p-viewAt(vUv-vec2(e.x,0.)),t1=viewAt(vUv+vec2(0.,e.y))-p,b1=p-viewAt(vUv-vec2(0.,e.y));
  vec3 n=normalize(cross(abs(r1.z)<abs(l1.z)?r1:l1,abs(t1.z)<abs(b1.z)?t1:b1));
  float dist=-p.z,radius=.85,scale=proj[1][1]*.5*radius/dist;scale=min(scale,.18);
  float a=hash(gl_FragCoord.xy)*6.2831,sum=0.;
  for(int i=0;i<${samples};i++){
   float k=(float(i)+.5)/float(${samples}),t=a+float(i)*2.39996;
   vec2 q=vUv+vec2(cos(t)*res.y/res.x,sin(t))*scale*k;
   vec3 v=viewAt(q)-p;float d=dot(v,v);
   sum+=max(0.,dot(v,n)-.012*dist*.12-.012)/(d+.03)*max(0.,1.-d/(radius*radius*1.6));
  }
  gl_FragColor=vec4(clamp(1.-sum*1.55/float(${samples}),0.,1.));
 }`,{tDepth:u(null),invProj:u(new T.Matrix4),proj:u(null),res:u(new T.Vector2)});
 const blur=pass(common+`uniform sampler2D tMap;uniform vec2 res;
 void main(){float z=viewAt(vUv).z,s=0.,w=0.;
  for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){vec2 q=vUv+(vec2(x,y)+.5)/res;
   float k=1./(.02+abs(viewAt(q).z-z)/max(.4,-z*.05));s+=texture2D(tMap,q).r*k;w+=k;}
  gl_FragColor=vec4(s/w);}`,{tDepth:u(null),invProj:u(null),tMap:u(null),res:u(null)});
 const down=pass(`varying vec2 vUv;uniform sampler2D tMap;uniform vec2 px;uniform float cut;
 vec3 g(vec2 o){vec3 c=min(texture2D(tMap,vUv+o*px).rgb,vec3(6.));return c*smoothstep(cut,cut+.7,max(c.r,max(c.g,c.b)));}
 void main(){gl_FragColor=vec4((g(vec2(-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.))+g(vec2(0.))*2.)/6.,1.);}`,{tMap:u(null),px:u(new T.Vector2),cut:u(1)});
 const up=pass(`varying vec2 vUv;uniform sampler2D tMap,tLow;uniform vec2 px;
 void main(){vec3 c=vec3(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)c+=texture2D(tLow,vUv+vec2(x,y)*px).rgb*(x==0?2.:1.)*(y==0?2.:1.);
  gl_FragColor=vec4(texture2D(tMap,vUv).rgb+c/16.,1.);}`,{tMap:u(null),tLow:u(null),px:u(new T.Vector2)});
 const mist=pass(common+airGLSL+`uniform sampler2D tMap,tAO;uniform mat4 camWorld;uniform vec3 eye;uniform float ir,useAO;
 void main(){
  float raw=texture2D(tDepth,vUv).r;vec3 c=texture2D(tMap,vUv).rgb,vp=viewAt(vUv);float d=length(vp);
  if(ir>.5){if(raw<.99999){c*=mix(1.,texture2D(tAO,vUv).r,useAO*.6);c=mix(c,vec3(.022,.026,.03),1.-exp(-d*.011));}gl_FragColor=vec4(c,1.);return;}
  vec3 dir=(camWorld*vec4(normalize(vp),0.)).xyz;vec4 a=airAt(eye,eye+dir*d);
  if(raw<.99999){float occ=mix(1.,texture2D(tAO,vUv).r,useAO),l=dot(c,vec3(.3,.59,.11));
   c*=mix(vec3(occ),vec3(1.),clamp(l*.45,0.,.45));c=mix(c,a.rgb,a.a);
  }else c=mix(c,a.rgb,.9*exp(-max(dir.y,0.)*13.));
  gl_FragColor=vec4(c,1.);
 }`,{tMap:u(null),tDepth:u(null),tAO:u(null),invProj:u(null),camWorld:u(null),eye:u(new T.Vector3),sun:u(sun),cool:u(cool),warm:u(warm),ir:u(0),useAO:u(1)});
 const last=pass(common+`uniform sampler2D tMap,tBloom;uniform mat4 camWorld;uniform vec3 sun,warm;uniform float ir,time,exposure,vivid;uniform vec3 shade,light;uniform vec2 res;
 vec3 film(vec3 v){
  v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v;
  v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081);
  return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.);}
 void main(){
  vec3 c=texture2D(tMap,vUv).rgb;
  // light unsharp mask over the already antialiased image
  vec2 e=1./res;vec3 nb=texture2D(tMap,vUv+vec2(e.x,0.)).rgb+texture2D(tMap,vUv-vec2(e.x,0.)).rgb+texture2D(tMap,vUv+vec2(0.,e.y)).rgb+texture2D(tMap,vUv-vec2(0.,e.y)).rgb;
  c=max(vec3(0.),c+clamp(c-nb*.25,-.12,.12)*.45);
  vec3 dir=(camWorld*vec4(normalize(viewAt(vUv)),0.)).xyz;
  if(ir>.5){
   gl_FragColor=vec4(pow(clamp(c*1.1,0.,1.),vec3(1./2.2)),1.);return;}
  float glow=max(dot(dir,sun),0.);
  c+=texture2D(tBloom,vUv).rgb*.085;
  c+=warm*pow(glow,9.)*.055;
  c=film(c*exposure);
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,vivid);
  c*=mix(shade,light,smoothstep(.08,.75,l));
  vec2 q=vUv-.5;c*=1.-dot(q,q)*.27;
  c=mix(12.92*c,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
  c+=(fract(sin(dot(gl_FragCoord.xy+time,vec2(12.9898,78.233)))*43758.5453)-.5)/180.;
  gl_FragColor=vec4(c,1.);
 }`,{tMap:u(null),tDepth:u(null),tBloom:u(null),invProj:u(null),camWorld:u(null),sun:u(sun),warm:u(warm),ir:u(0),time:u(0),exposure:u(1.28),vivid:u(1.07),shade:u(new T.Vector3(.965,1,1.035)),light:u(new T.Vector3(1.028,1.004,.965)),res:u(new T.Vector2)});
 veil.sun.value=sun;veil.cool.value=cool;veil.warm.value=warm;
 let main,clear,aoA,aoB,chain=[],ups=[],W=0,H=0;
 function draw(mat,out){mesh.material=mat;r.setRenderTarget(out);r.render(stage,cam)}
 return {
  grade:last.uniforms,
  resize(w,h){
   if(w===W&&h===H)return;W=w;H=h;
   for(const t of [main,clear,aoA,aoB,...chain,...ups])t?.dispose();
   main=new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,samples:4,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
   main.depthTexture=new T.DepthTexture(w,h,T.UnsignedIntType);
   clear=target(w,h,T.HalfFloatType);veil.veilRes.value.set(w,h);
   const a=[Math.ceil(w/2),Math.ceil(h/2)];
   aoA=target(...a,T.UnsignedByteType);aoB=target(...a,T.UnsignedByteType);
   chain=[];ups=[];const levels=mobile?4:5;
   for(let i=1;i<=levels;i++){const s=[Math.max(2,w>>(i+1)),Math.max(2,h>>(i+1))];chain.push(target(...s,T.HalfFloatType));if(i<levels)ups.push(target(...s,T.HalfFloatType))}
   ao.uniforms.res.value.set(...a);blur.uniforms.res.value=ao.uniforms.res.value;last.uniforms.res.value.set(w,h)
  },
  // The shaders depend on where the picture goes, so they are built for the same targets.
  async compile(scene,view){
   r.setRenderTarget(main);await r.compileAsync(scene,view);
   if(scene.userData.air){r.setRenderTarget(clear);await r.compileAsync(scene.userData.air,view)}
   r.setRenderTarget(null)
  },
  render(scene,view,ir){
   r.setRenderTarget(main);r.clear();r.render(scene,view);
   const inv=view.projectionMatrixInverse,D=main.depthTexture;
   for(const m of [ao,blur,mist,last]){m.uniforms.tDepth.value=D;m.uniforms.invProj.value=inv}
   ao.uniforms.proj.value=view.projectionMatrix;
   draw(ao,aoA);blur.uniforms.tMap.value=aoA.texture;draw(blur,aoB);
   const M=mist.uniforms;M.tMap.value=main.texture;M.tAO.value=aoB.texture;M.camWorld.value=view.matrixWorld;M.eye.value.setFromMatrixPosition(view.matrixWorld);M.ir.value=ir?1:0;
   draw(mist,clear);
   // Smoke, fire and sparks go over the finished haze and bring their own.
   const air=scene.userData.air;
   if(air){veil.on.value=ir?0:1;veil.deep.value=1;veil.veilDepth.value=D;veil.veilZ.value.set(view.near,view.far);r.autoClear=false;r.setRenderTarget(clear);r.render(air,view);r.autoClear=true}
   let src=clear.texture,pw=W,ph=H;
   chain.forEach((t,i)=>{down.uniforms.tMap.value=src;down.uniforms.px.value.set(1/pw,1/ph);down.uniforms.cut.value=i?-1:.85;draw(down,t);src=t.texture;pw=t.width;ph=t.height});
   let low=chain.at(-1);
   for(let i=ups.length-1;i>=0;i--){up.uniforms.tMap.value=chain[i].texture;up.uniforms.tLow.value=low.texture;up.uniforms.px.value.set(1/low.width,1/low.height);draw(up,ups[i]);low=ups[i]}
   const L=last.uniforms;L.tMap.value=clear.texture;L.tBloom.value=low.texture;
   L.camWorld.value=view.matrixWorld;L.ir.value=ir?1:0;L.time.value=performance.now()%977;
   draw(last,null)
  }
 }
}
