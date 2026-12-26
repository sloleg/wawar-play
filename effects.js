import {veil,veilGLSL} from './gfx.js';
import * as T from './three.js';
import {Matrix4} from './three.js';

// Analytic, world-space particles. Their motion uses mission time, independently
// of the render rate. All the textures below are baked once and shared.
const tau=2*Math.PI;
const saturate=n=>n<=0?0:n>=1?1:n;
const smooth=n=>{n=saturate(n);return n*n*(3-2*n)};
const ease=(t,k)=>1-Math.exp(-t*k);
// Height of the ground, zero on a flat map.
let ground=()=>0;
export function standOn(f){ground=f??(()=>0)}
const copy=p=>({x:p.x,y:Math.max(ground(p.x,p.z)+.035,p.y||0),z:p.z});
function generator(seed){
 return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
}
function canvas(n){
 const c=document.createElement('canvas');
 c.width=c.height=n;return c.getContext('2d')
}
function bloom(...stops){
 const g=canvas(96),r=g.createRadialGradient(48,48,0,48,48,48);
 for(let [t,col] of stops)r.addColorStop(t,col);
 g.fillStyle=r;g.fillRect(0,0,96,96);
 return g.canvas
}
function bake(){
 const rand=generator(739008);
 const noise=Float32Array.from({length:65536},()=>rand()*2-1);
 function value(x,y){
  const u=Math.floor(x),v=Math.floor(y),a=smooth(x-u),b=smooth(y-v);
  const i=u&255,j=(u+1)&255,k=(v&255)<<8,l=((v+1)&255)<<8;
  return (noise[k+i]*(1-a)+noise[k+j]*a)*(1-b)+(noise[l+i]*(1-a)+noise[l+j]*a)*b
 }
 // Domain warping breaks up the silhouette. Density differences across
 // scales provide both coarse self-shadowing and fine wisps at the edges.
 const n=144,smoke=[],dust=[],flame=[],ir=[];
 for(let variant=0;variant<3;variant++){
  const ox=rand()*128,oy=rand()*128;
  const density=new Float32Array(n*n),heat=new Float32Array(n*n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const i=y*n+x,u=2*x/n-1,v=2*y/n-1;
   let r=Math.sqrt(u*u+v*v);
   if(r>1)continue;
   const a=ox+u*2,b=oy+v*2;
   let X=a+.55*value(a+91,b),Y=b+.57*value(a,b-67),f=0,h=0,amp=.32;
   for(let j=0;j<6;j++){
    const s=value(X,Y);
    f+=amp*s;
    h+=amp*(1-Math.abs(s)*2);
    amp*=.65;
    const g=X*1.76+Y;Y=Y*1.76-X;X=g
   }
   const edge=smooth((1-r)*5);
   density[i]=Math.max(0,(.69-r+f*.79+h*.26)*edge);
   heat[i]=saturate((.93-r*.94+f*1.05+h*.84)*edge)
  }
  const sources=[smoke,dust,flame,ir];
  for(let k=0;k<4;k++){
   const g=canvas(n),data=g.createImageData(n,n),d=data.data;
   for(let i=0;i<density.length;i++){
    const p=i*4,t=heat[i],v=density[i];
    if(k<2){
     const shade=1.5*(v-(density[i-n-1]||0))+.93*(v-(density[i-5*n-4]||0));
     const light=saturate(.38+shade+.18*v);
     const l=k===0?16+94*light:84+124*light;
     d[p]=l+(k?27:4);d[p+1]=l;d[p+2]=l-(k?26:2);
     d[p+3]=255*smooth(v*2.7)
    }else{
     // Emission cools from a white core through gold to a thin red fringe.
     d[p]=k===3?244:255*smooth(.25+t*2.35);
     d[p+1]=k===3?249:251*smooth((t-.18)*1.23);
     d[p+2]=k===3?255:225*smooth((t-.58)*2.22);
     d[p+3]=255*smooth((t-.08)*2.4)
    }
   }
   g.putImageData(data,0,0);
   sources[k].push(g.canvas)
  }
 }
 return {
  smoke,dust,flame,ir,
  warm:bloom([0,'#fff9c6'],[.13,'#ffb328e8'],[.38,'#ff741375'],[.7,'#ff5e0225'],[1,'#ff560000']),
  hot:bloom([0,'#ffffff'],[.18,'#fffbd9f8'],[.42,'#ffdb68b7'],[.64,'#ff91324e'],[1,'#ff700000']),
  white:bloom([0,'#fff'],[.25,'#f3fdffc6'],[1,'#f0fcff00']),
  soot:bloom([0,'#261e19e6'],[.57,'#251a12bb'],[1,'#24171100'])
 }
}

export function makeEffects(){
 let sprites=null;
 // Prepare the atlas during an idle period, before the first shot.
 if(typeof requestIdleCallback==='function')requestIdleCallback(()=>{sprites??=bake()},{timeout:2000});
 const events=[],beams=[],steps=[],mvp=new Matrix4();
 const rng=generator(93842);
 const random=(a,b)=>a+(b-a)*rng();
 let gpu;
 // fires: burning strongholds, {x,y,z,fire,smoke} with both strengths from 0 to 1.
 function prepare(scene,cam,time,thermal,wreck,old,fires){
  gpu??=particles(scene,sprites??=bake(),events,beams,age,steps);
  gpu.update(cam,time,thermal,wreck,old,fires)
 }
 function reset(){gpu?.clear();events.length=beams.length=steps.length=0}
 function add(list,e,n){
  // Smoke of a blast stays: under heavy fire the oldest bullet marks go first.
  if(list.length===n)list.splice(Math.max(0,list.findIndex(e=>!e.large)),1);
  list.push(e)
 }
 // A net comes down in shreds. size is {w,d,h,turn}, p lies in the middle of its floor.
 function tear(p,size,time){
  const e={p:copy(p),floor:ground(p.x,p.z),kind:'net',scale:1,at:time,end:2.6,jets:[],puffs:[],chips:[],seed:random(0,tau)};
  const c=Math.cos(size.turn),s=Math.sin(size.turn);
  for(let j=0;j<96;j++){
   let u=random(-.5,.5)*size.w,v=random(-.5,.5)*size.d,h=size.h;
   if(j%3){h=random(.35,1)*size.h;if(j%2)u=Math.sign(u)*size.w/2;else v=Math.sign(v)*size.d/2}
   e.chips.push({ox:u*c+v*s,oy:h,oz:v*c-u*s,x:random(-1.6,1.6),y:random(-.4,1.7),z:random(-1.6,1.6),k:random(2.2,4.2),
    size:random(.03,.06),long:random(9,22),life:random(1.7,2.5),delay:random(0,.3),angle:random(0,tau)})
  }
  // Dust rises where the edges hit the ground.
  for(let j=0;j<16;j++){const a=tau*j/16,u=Math.cos(a)*size.w*.55,v=Math.sin(a)*size.d*.55;e.puffs.push({x:u*c+v*s,z:v*c-u*s,delay:random(.18,.4),angle:a})}
  add(events,e,24)
 }
 // How big each explosion is and how long its smoke stays.
 const blasts={strike:[1.14,5],drone:[.65,3.9],fpv:[1.14,5],grenade:[.6,3.4],mine:[.82,4.2],fort:[1.75,6]};
 function burst(p,kind,time){
  const large=kind in blasts,strike=kind==='strike'||kind==='fpv'||kind==='fort',hit=kind==='hit',mine=kind==='mine';
  const [scale,end]=blasts[kind]??(hit?[.14,.58]:[.18,.95]);
  const e={p:copy(p),floor:ground(p.x,p.z),kind,large,strike,hit,scale,at:time,end,
           jets:[],puffs:[],chips:[],seed:random(0,tau)};
  // Plumes share the same initial centre but rise and entrain air at different rates.
  if(large){
   for(let j=0;j<11;j++){
    let a=e.seed+tau*j/11+random(-.3,.3),d=random(.65,1.76);
    e.puffs.push({x:Math.cos(a)*d,z:Math.sin(a)*d,y:random(.08,1.45),rise:random(.42,1.5),
        r:random(.94,1.69),spin:random(-1.3,1.3),angle:random(0,tau),delay:random(0,.14),
        burn:random(.71,1.34),life:random(2.45,e.end),idx:j%3});
   }
   for(let j=0;j<10;j++){
    const a=2.4*j+e.seed+random(-.5,.5),reach=random(2.2,5.25);
    e.jets.push({x:Math.cos(a)*reach,z:Math.sin(a)*reach,
     y:j%3===0?random(1.7,3.8):random(.07,.88),angle:a,life:random(.94,2.1),idx:j%3})
   }
  }
  // Each splinter is integrated in metres, including drag and gravity.
  const count=strike?90:large?52:hit?10:14;
  for(let j=0;j<count;j++){
   const a=random(0,tau),ember=(mine?j%5===0:j%3!==0&&(large||hit||kind==='metal'));
   const speed=random(large?mine?1:3:1,large?mine?7:kind==='grenade'?30:19:5)*(large?scale:1);
   const v=random(large?mine?5:-1.4:.24,large?mine?17:11:3.8)*(large?scale:1);
   const k=ember?random(1.7,3.5):random(.56,1.5);
   e.chips.push({x:Math.cos(a)*speed,y:v,z:Math.sin(a)*speed,k,ember,
    size:ember?random(.009,.027):random(.015,large?.074:.039),
    life:large&&!ember?random(2.4,3.8):random(.25,large?1.88:hit?.44:.65),delay:random(0,large?.15:.04),angle:a})
  }
  add(events,e,24)
 }
 // A little dust from under a boot. It has its own list, so steps never push out a blast.
 function step(p,time,k=1){add(steps,{p:copy(p),floor:ground(p.x,p.z),kind:'step',k,at:time,end:.5+.45*k,seed:random(0,tau)},40)}
 let serial=0;
 function trace(a,b,side,time){
  add(beams,{serial:++serial,a:copy(a),b:copy(b),at:time,end:.46,side,angle:random(-.47,.47)},26)
 }
 // Avoid losing a flash when a shot was fired between two slow frames.
 function age(e,t){
  if(e.start===undefined)e.start=e.at+Math.max(0,Math.min(.31,t-e.at-.045));
  return Math.max(0,t-e.start)
 }

 function draw(ctx,cam,W,H,time,thermal,wreck){
  if(gpu)return;
  if(!events.length&&!beams.length&&!wreck)return;
  if(!sprites)sprites=bake();
  const tex=sprites,warm=thermal?tex.white:tex.warm,hot=thermal?tex.white:tex.hot,fire=thermal?tex.ir:tex.flame;
  const m=mvp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).elements;
  const f=H*cam.projectionMatrix.elements[5]/2,limit=Math.max(W,H);
  function project(x,y,z){
   const w=m[3]*x+m[7]*y+m[11]*z+m[15];
   if(w<.15||w>cam.far)return null;
   return {x:(1+(m[0]*x+m[4]*y+m[8]*z+m[12])/w)*W*.5,
           y:(1-(m[1]*x+m[5]*y+m[9]*z+m[13])/w)*H*.5,k:f/w,d:w}
  }
  ctx.save();ctx.lineCap='round';ctx.globalCompositeOperation='source-over';
  function stamp(im,q,r,opacity,angle=0,ratio=1){
   if(!q||opacity<.008||r<=0)return;
   const size=Math.min(limit*.86,q.k*r);
   if(q.x+size<0||q.y+size<0||q.x-size>W||q.y-size>H)return;
   ctx.globalAlpha=Math.min(1,opacity);
   if(angle===0)ctx.drawImage(im,q.x-size,q.y-size*ratio,size*2,size*2*ratio);
   else{
    ctx.save();ctx.translate(q.x,q.y);ctx.rotate(angle);
    ctx.drawImage(im,-size,-size*ratio,size*2,size*2*ratio);ctx.restore()
   }
  }
  function line(a,b,width,color,alpha){
   if(!a||!b||alpha<.006)return;
   ctx.globalAlpha=Math.min(1,alpha);ctx.lineWidth=width;ctx.strokeStyle=color;
   ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()
  }
  function fragments(e,t){
   const p=e.p;
   for(const c of e.chips){
    const u=t-c.delay;
    if(u<0||u>=c.life)continue;
    const g=9.81/c.k;
    const at=v=>{
     const h=ease(v,c.k)/c.k,Y=p.y+(c.y+g)*h-g*v;
     return Y<.01?null:project(p.x+c.x*h,Y,p.z+c.z*h)
    };
    const q=at(u);
    if(!q||q.x<0||q.x>W||q.y<0||q.y>H)continue;
    const fade=smooth((1-u/c.life)*2.6);
    const r=Math.min(e.large?7:4,Math.max(.7,q.k*c.size));
    if(c.ember){
     const prev=at(Math.max(0,u-(e.large?.044:.028)));
     line(prev,q,r*2.7,thermal?'#dcecff':'#ff620e',fade*.48);
     line(prev,q,r,thermal?'#ffffff':u<.48?'#ffeca0':'#ffad44',fade);
     if(u<.27||c.size>.018)stamp(warm,q,c.size*5.2,fade*.9)
    }else{
     ctx.save();ctx.translate(q.x,q.y);ctx.rotate(c.angle+u*18);
     ctx.globalAlpha=fade*.92;ctx.fillStyle=thermal?'#747983':Math.sin(u*19+c.angle)>.75?'#897458':'#251d15';
     ctx.beginPath();ctx.moveTo(-r,.22*r);ctx.lineTo(-.52*r,-.6*r);
     ctx.lineTo(.92*r,-.23*r);ctx.lineTo(.19*r,.25*r+.42*r*Math.cos(c.angle));ctx.fill();ctx.restore()
    }
   }
  }
  function explosion(e,t){
   const p=e.p,k=e.scale,C=project(p.x,p.y,p.z);
   const flash=Math.exp(-t*7.7),burn=1-smooth((t-.14)/1.07);
   const spread=ease(t,8.4);
   // Light reflected from the road uses its projected XZ basis.
   if(p.y<2){
    const a=project(p.x,.02,p.z),b=project(p.x+1,.02,p.z),c=project(p.x,.02,p.z+1);
    if(a&&b&&c&&a.d>1.3){
     ctx.save();ctx.transform(b.x-a.x,b.y-a.y,c.x-a.x,c.y-a.y,a.x,a.y);
     const r=k*(2.4+spread);
     ctx.globalAlpha=(1-p.y/4)*.69*(1-smooth(t/e.end));
     ctx.drawImage(tex.soot,-r,-r,r*2,r*2);
     if(burn>.01){
      ctx.globalAlpha=burn*.9;
      ctx.drawImage(warm,-r*2,-r*2,r*4,r*4)
     }
     ctx.restore()
    }
   }
   if(C&&flash>.005&&C.x>=0&&C.x<W&&C.y>=0&&C.y<H){
    ctx.globalAlpha=flash*Math.min(.44,k*3.4/C.d);
    ctx.fillStyle=thermal?'#f8ffff':'#ffd890';ctx.fillRect(0,0,W,H)
   }
   // Sequential dust streamers expand along ten distinct trajectories.
   for(const j of e.jets){
    if(t>=j.life)continue;
    const fade=(1-smooth(t/j.life))*spread;
    for(let i=1;i<=6;i++){
     const v=i/6,h=k*ease(t,4.95)*v;
     const q=project(p.x+j.x*h+.47*t,p.y+j.y*h+.22*t,p.z+j.z*h-.3*t);
     const r=k*(1.17-.61*v+t*.71);
     const angle=C&&q?Math.atan2(q.y-C.y,q.x-C.x):j.angle;
     stamp(j.y<1&&!thermal?tex.dust[(i+j.idx)%3]:tex.smoke[(i+j.idx)%3],q,r,fade*.87,angle,.49+.22*t)
    }
   }
   const cloud=[];
   for(const l of e.puffs){
    const u=t-l.delay;
    if(u<0||u>=l.life)continue;
    const h=k*ease(u,6),w=t*.71;
    const q=project(p.x+l.x*h+w,p.y+l.y*h+u*l.rise,p.z+l.z*h-w*.61);
    if(!q)continue;
    cloud.push({q,l,u,r:k*l.r*(.28+ease(u,7)+.33*u),a:l.angle+l.spin*u*.62})
   }
   cloud.sort((a,b)=>b.q.d-a.q.d);
   for(const {q,l,u,r,a} of cloud){
    const fade=(1-smooth((u/l.life-.12)/.88))*(1-.38*smooth((u-.71)/1.53));
    const smoke=fade*smooth(u*4.8)*.89;
    const heat=1-smooth((u/l.burn-.21)/.79);
    stamp(tex.smoke[l.idx],q,r*1.35,smoke,a);
    if(heat>.01){
     stamp(fire[l.idx],q,r*(.42+.59*heat),heat,a-.36*u);
     stamp(warm,q,r*1.48,heat*.31)
    }
   }
   if(burn>0){
    const q=project(p.x+.24*t,p.y+.51*t*k,p.z-.14*t);
    const r=k*(1+spread*1.43);
    stamp(fire[0],q,r*burn,burn,e.seed+t);
    stamp(warm,q,r*1.9,burn*.52);
    stamp(hot,C,r*(flash+.5),Math.min(1,flash*2.2));
    stamp(hot,C,r*1.69,flash*.47,0,.065)
   }
   fragments(e,t)
  }
  function impact(e,t){
   const p=e.p,k=e.scale,h=ease(t,7.8),fade=1-smooth(t/e.end);
   const q=project(p.x,p.y,p.z);
   if(t<.2)stamp(hot,q,k*1.75,1-smooth(t/.2));
   for(let i=0;i<3;i++){
    const a=e.seed+2.35*i;
    const m=project(p.x+Math.cos(a)*h*k+t*.24,p.y+h*k*(i+1),p.z+Math.sin(a)*h*k);
    stamp(e.hit||thermal?tex.smoke[i]:tex.dust[i],m,k*(.61+1.6*h),.7*fade,a+t,.78)
   }
   fragments(e,t)
  }
  function tracer(e,t){
   const a=e.a,b=e.b,x=b.x-a.x,y=b.y-a.y,z=b.z-a.z;
   const len=Math.max(.001,Math.hypot(x,y,z));
   const along=h=>project(a.x+x*h,a.y+y*h,a.z+z*h);
   const C=along(0),T=along(1),glare=1-smooth(t/.166),color=thermal?'#ecf6ff':e.side==='enemy'?'#ff572a':'#ffa433';
   if(t<.31){
    const opacity=1-smooth(t/.31),head=along(Math.min(1,.48+t*5.7)),tail=along(saturate(t*5-.21));
    const s=Math.min(2.4,Math.max(.85,(head?.k||0)*.021));
    line(C,T,s*.9,color,.47*opacity);
    line(tail,head,s*4.7,color,.32*opacity);
    line(tail,head,s*1.5,thermal?'#ffffff':'#fff3be',opacity);
    stamp(hot,head,.094,opacity)
   }
   // Brief lit gas, then a smaller cloud drifting off the muzzle axis.
   if(glare>0){
    const end=along(Math.min(.64/len,.79));
    stamp(warm,C,.71,.67*glare);
    if(C&&end){
     const angle=Math.atan2(end.y-C.y,end.x-C.x);
     stamp(fire[1],along(Math.min(.24/len,.5)),.47,glare,angle+e.angle*.48,.49);
     line(C,end,Math.max(1,Math.min(C.k*.049,9)),thermal?'white':'#ffeda1',glare)
    }
    stamp(hot,C,.21,glare)
   }
   const v=Math.min((.31+t*.62)/len,.59);
   stamp(tex.smoke[2],project(a.x+x*v+t*.22,a.y+y*v+t*.54,a.z+z*v),.16+t*.57,.28*(1-smooth(t/.46)),e.angle+t,.78)
  }
  if(wreck){
   const {x,y,z}=wreck;
   const q=project(x,y,z);
   if(q&&q.d>1.3){
     const flicker=.84+Math.sin(17*time)*.09+Math.sin(23*time)*.06;
     stamp(warm,q,1.97,flicker*.56);
     for(let i=0;i<11;i++){
      const t=(time*(1.12+.071*i)+i*.45)%1;
      const a=i*2.39+t*.19;
      const f=project(x+.61*Math.cos(a)+t*t*.6,y-.17+1.23*t,z+.46*Math.sin(a)-t*.23);
      stamp(fire[i%3],f,(1.02-.62*t)*(.69+.19*Math.sin(1.7*i)),(1-t*t)*.89,-.29+.17*Math.sin(a*7+t*4),1.25);
     }
     stamp(hot,q,.48,flicker*.83);
     for(let i=0;i<13;i++){
      const t=(time*(.49+.08*(i%3))+i*.392)%1;
      stamp(hot,project(x+.67*Math.cos(23*i)+t*t*1.35,y+.29+t*3.2,z+.49*Math.sin(23*i)),.037*(1-t*.37),1-t);
     }
   }
  }
  for(const list of [events,beams]){
   let w=0;
   for(let i=0;i<list.length;i++){
    const e=list[i],t=age(e,time);
    if(t>=e.end)continue;
    list[w++]=e;
    if(list===beams)tracer(e,t);else if(e.large)explosion(e,t);else impact(e,t)
   }
   list.length=w
  }
  ctx.restore()
 }
 return {burst,tear,trace,step,draw,reset,prepare}
}

// Bounded pools for the scene pass. Reuse maps, geometry and the strongest light.
const SEA=-.55; // the water level of the island

export const SPEED=350; // m/s, slow enough for the eye
function particles(scene,tex,events,beams,age,steps=[]){
 const root=new T.Group(),light=new T.PointLight(0xffad59,0,16);
 (scene.userData.air??scene).add(root);scene.add(light);
 const plane=new T.PlaneGeometry(),box=new T.BoxGeometry(),shell=new T.CylinderGeometry(.006,.006,.035,6);
 const leaf=new T.OctahedronGeometry(),dir=new T.Vector3(),inverse=new T.Quaternion();
 const atlas=new T.TextureLoader().load('fx-fire.webp');
 atlas.colorSpace=T.SRGBColorSpace;
 const frames=Array.from({length:16},(_,i)=>{
  const g=plane.clone(),uv=g.attributes.uv;
  for(let j=0;j<4;j++)uv.setXY(j,(i%4+uv.getX(j))/4,(3-(i>>2)+uv.getY(j))/4);
  return g
 });
 function texture(canvas){
  const m=new T.CanvasTexture(canvas);m.colorSpace=T.SRGBColorSpace;return m
 }
 const smoke=tex.smoke.map(texture),dust=tex.dust.map(texture),fire=tex.flame.map(texture);
 const hot=texture(tex.hot),soot=texture(tex.soot),white=texture(tex.white);
 // Water thrown up by a hit: a sheaf of drops, and the foam that spreads around it.
 const drops=(w,h,n,at,mist=0)=>{const c=Object.assign(document.createElement('canvas'),{width:w,height:h}),g=c.getContext('2d');
  for(let i=0;i<mist;i++){const v=Math.random()**1.4,s=Math.random()+Math.random()-1,x=w/2+s*(8+34*v),y=h*(.98-.86*v),q=g.createRadialGradient(0,0,0,0,0,1);q.addColorStop(0,'#f3f8fa38');q.addColorStop(1,'#f3f8fa00');g.save();g.translate(x,y);g.scale(9+9*v,26);g.fillStyle=q;g.fillRect(-1,-1,2,2);g.restore()}
  for(let i=0;i<n;i++){const [x,y,r,a]=at(Math.random(),Math.random()+Math.random()-1);g.globalAlpha=a;g.fillStyle='#f3f8fa';g.beginPath();g.ellipse(x,y,r,r*(h>w?1.9:1),0,0,7);g.fill()}
  return texture(c)};
 const spray=drops(128,256,900,(v,s)=>[64+s*(12+46*v),250-240*v,1+2.6*(1-v)*Math.random()+Math.random(),(.22+.5*Math.random())*(1-v*.55)],130);
 const foam=drops(128,128,700,(v,s)=>{const r=46+s*15;return [64+r*Math.cos(v*7),64+r*Math.sin(v*7),.8+1.8*Math.random(),.15+.4*Math.random()]});
 let camera,ir;
 // Three updates transforms even for hidden objects. Wake each pooled mesh on reuse.
 function active(m,on){m.visible=m.matrixAutoUpdate=m.matrixWorldAutoUpdate=on}
 function pool(count,glow,mapped,soft=glow?'.12':mapped?'.45':'.01'){
  const items=Array.from({length:count},()=>{
   const mat=new T.MeshBasicMaterial({transparent:true,depthWrite:false,
    blending:glow?T.AdditiveBlending:T.NormalBlending,map:mapped?hot:null});
   // Fade where the sprite meets the scene, then add the haze in front of it.
   mat.onBeforeCompile=s=>{Object.assign(s.uniforms,veil);
    s.vertexShader='varying vec3 airW;\n'+s.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n airW=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader='varying vec3 airW;uniform vec3 keyLight,fillLight;\n'+veilGLSL+s.fragmentShader.replace('#include <opaque_fragment>',`#include <opaque_fragment>
     ${!glow?'if(on>.5)gl_FragColor.rgb*=fillLight*.35+keyLight*.65;':''}
     gl_FragColor.a*=veilSoft(${soft});
     if(on>.5){vec4 h=airAt(cameraPosition,airW);gl_FragColor.rgb=${glow?'gl_FragColor.rgb*(1.-h.a)':'mix(gl_FragColor.rgb,h.rgb,h.a)'};}`)};
   mat.customProgramCacheKey=()=>'veil'+glow+mapped+soft;
   const m=new T.Mesh(plane,mat);active(m,false);root.add(m);return m
  });
  let used=0;
  function take(g,map,x,y,z,w,h,d,color,alpha,power=1){
   if(alpha<.006||used===count)return;
   const m=items[used++],mat=m.material;
   m.geometry=g;m.renderOrder=0;active(m,true);m.position.set(x,y,z);m.scale.set(w,h,d);
   m.quaternion.copy(camera.quaternion);
   mat.map=map;mat.opacity=alpha;mat.color.setHex(ir&&glow?0xffffff:color).multiplyScalar(power);
   return m
  }
  take.clear=()=>{while(used)active(items[--used],false)};
  return take
 }
 const cloud=pool(112,false,true),glow=pool(120,true,true),solid=pool(110,false,false),flat=pool(16,false,true,'.02');
 function clear(){
  for(const mesh of batches){mesh.count=0;active(mesh,false)}
  cloud.clear();glow.clear();solid.clear();flat.clear();light.intensity=0;brightest=0
 }
 // One light for all flashes: it goes to the one that lights up most of what the camera sees.
 let brightest=0;
 function flash(x,y,z,intensity){
  const seen=intensity/(1+camera.position.distanceToSquared(local.set(x,y,z))/160);
  if(seen>brightest){brightest=seen;light.position.set(x,y,z);light.intensity=intensity}
 }
 // One draw per atlas. Interpolate premultiplied samples to avoid dark edges.
 const batches=[],pose=new T.Object3D();
 function upload(attribute,count){
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0,count*attribute.itemSize);
  attribute.needsUpdate=true
 }
 function sheet(name,count){
  const smoke=name==='smoke',dust=name==='dust',ball=name==='blast'||name==='burst',grid=name==='muzzle'?4:dust||name==='burst'?5:8;
  const small=grid!==4&&globalThis.matchMedia?.('(pointer:coarse)').matches;
  const map=new T.TextureLoader().load('fx-'+name+(small?'-s':'')+'.webp');
  map.colorSpace=T.SRGBColorSpace;map.generateMipmaps=false;map.minFilter=T.LinearFilter;
  const geo=plane.clone(),state=new T.InstancedBufferAttribute(new Float32Array(count*4),4);
  geo.setAttribute('phase',state);
  const material=new T.ShaderMaterial({
   transparent:true,depthWrite:false,premultipliedAlpha:true,
   uniforms:{sheetMap:{value:map},...veil},
   vertexShader:`
    attribute vec4 phase;
    varying vec2 coord;
    varying vec3 info,airW;
    varying float height;
    void main(){
     vec4 world=modelMatrix*instanceMatrix*vec4(position,1.);
     airW=world.xyz;height=world.y-phase.w;coord=uv;info=phase.xyz;
     gl_Position=projectionMatrix*viewMatrix*world;
    }`,
   fragmentShader:veilGLSL+`uniform vec3 keyLight,fillLight;
    varying vec2 coord;
    varying vec3 info,airW;
    varying float height;
    uniform sampler2D sheetMap;
    vec4 sampleFrame(float i){
     float n=${grid}.0;
     vec2 cell=vec2(mod(i,n),n-1.-floor(i/n));
     vec4 c=texture2D(sheetMap,(cell+clamp(coord,.006,.994))/n);
     return vec4(c.rgb*c.a,c.a);
    }
    void main(){
     float i=floor(info.x);
     vec4 c=mix(sampleFrame(i),sampleFrame(${grid===5?'min(i+1.,24.)':'mod(i+1.,64.)'}),fract(info.x));
     vec3 rgb=c.rgb/max(.001,c.a);
     float a=c.a;
     ${smoke?`a=1.-pow(1.-a,4.);rgb*=fillLight*(.2+.08*coord.y)+keyLight*(.42*coord.y+.14*(1.-coord.x));
      rgb+=vec3(.75,.2,.035)*pow(info.z,4.)*pow(1.-coord.y,2.);`:dust?`rgb=dot(rgb,vec3(.4,.4,.2))*mix(vec3(1.,.86,.68),vec3(1.12,.8,.5),info.z)*(fillLight*(.3+.12*coord.y)+keyLight*(.1+.5*coord.y))*mix(.5,1.,smoothstep(.15,.7,keyLight.g));`:ball?`
      // Fire inside the ball glows, its smoke only covers.
      float lum=dot(rgb,vec3(.4,.5,.1));float fire=smoothstep(.12,.8,lum);float lit=smoothstep(.15,.95,coord.y+.35*(.5-coord.x));
      rgb=mix(rgb*(fillLight*.8+keyLight*(.5+2.6*lit))+(fillLight*.012+keyLight*.05*lit),rgb,smoothstep(.1,.3,lum))*(.75+1.5*fire);`:'rgb*=2.6;'}
     a*=info.y*smoothstep(-.02,.32,height)*veilSoft(${name==='muzzle'?'.1':'.6'});
     if(on>.5){vec4 h=airAt(cameraPosition,airW);rgb=${smoke||dust||ball?'mix(rgb,h.rgb,h.a)':'rgb*(1.-h.a)'};}
     gl_FragColor=vec4(rgb,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
     gl_FragColor=vec4(gl_FragColor.rgb*a,${smoke||dust||ball?'a':'0.'});
    }`
  });
  const mesh=new T.InstancedMesh(geo,material,count);
  state.setUsage(T.DynamicDrawUsage);mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.count=0;mesh.frustumCulled=false;mesh.renderOrder=smoke||dust?1:2;
  batches.push(mesh);root.add(mesh);
  return (x,y,z,w,h,frame,angle,alpha,heat=0)=>{
   if(ir||!map.image?.width)return false;
   if(mesh.count>=count||alpha<.005)return true;
   const j=mesh.count++;
   pose.position.set(x,y,z);pose.scale.set(w,h,1);
   pose.quaternion.copy(camera.quaternion);pose.rotateZ(angle);pose.updateMatrix();
   mesh.setMatrixAt(j,pose.matrix);state.setXYZW(j,frame,alpha,heat,ground(x,z));
   return true
  }
 }
 const plume=sheet('smoke',320),flare=sheet('blast',48),burst2=sheet('burst',24),grit=sheet('dust',200),tongue=sheet('flame',12),muzzle=sheet('muzzle',26);
 function flame(x,y,z,w,h,phase,angle,alpha){
  const ready=atlas.image?.width&&!ir;
  glow(ready?frames[Math.min(15,phase*16|0)]:plane,ready?atlas:ir?white:fire[0],
   x,y,z,w,h,1,0xffffff,alpha,3.4)?.rotateZ(angle)
 }
 function blast(e,t){
  const {p,scale:k}=e,x=p.x,y=p.y,z=p.z;
  const {floor}=e;const sea=floor<-.4;if(y-floor<3.5&&!sea)cloud(plane,soot,x,floor+.06,z,6*k,5*k,1,0x645953,.95*smooth(e.end-t))?.quaternion.setFromUnitVectors(bz.set(0,0,1),bx.set(ground(x-1.5,z)-ground(x+1.5,z),3,ground(x,z-1.5)-ground(x,z+1.5)).normalize());
  if(t<.42){
   const a=Math.exp(-12*t);
   flash(x,y+.9,z,390*k*a);
   glow(plane,hot,x,y,z,7*k,7*k,1,0xffc878,a,4);
   glow(plane,hot,x,y,z,14*k,.38*k,1,0xffaf65,a,5)
  }
  for(let i=0;i<20&&t<1.6&&y-floor<3.5;i++){
   const a=e.seed+tau*i/20,r=k*(.4+6*ease(t,4)),w=k*(1+3*t);
   const alpha=smooth(1-t/1.6);
   if(sea){const u=t/1.6,H=k*(2.2+1.5*Math.sin(i*5+e.seed))*Math.sin(Math.PI*Math.min(1,.12+u)),q=k*(1+(i%3)*.75)*(1+.5*u),o=cloud(plane,spray,x+q*Math.cos(a),SEA+H*.46,z+q*Math.sin(a),k*(2+.9*Math.sin(i*7+e.seed)+1.4*u),H,1,0xffffff,.62*alpha);if(o)o.renderOrder=3;continue}
   if(!grit(x+r*Math.cos(a),floor+.35+t*.5,z+r*Math.sin(a),w*1.5,w*1.15,10+(i*5+t*7)%14,(i%5-2)*.2,.62*alpha*smooth(t*9)))
    cloud(plane,dust[i%3],x+r*Math.cos(a),floor+.12+t*.32,z+r*Math.sin(a),w,w*.54,1,0xada599,.68*alpha)?.rotateZ(.15*Math.sin(a))
  }
  if(sea&&t<1.6)for(let i=0;i<2;i++){const w=k*(2.4+(7-2.5*i)*ease(t,2.5));flat(plane,foam,x,SEA+.06+.02*i,z,w,w,1,0xffffff,.9*smooth(1-t/1.6))?.rotation.set(-Math.PI/2,0,e.seed+i)}
  // A mine throws the soil straight up: the higher a clod goes, the longer it hangs.
  if(e.kind==='mine'&&t<2.2)for(let i=0;i<18;i++){
   const q=(i+.6)/18,top=k*9*q,a=e.seed+i*2.4,v=Math.sqrt(19.6*top),r=k*(.2+.5*q)*(.4+1.3*t),w=k*(1.5+1.5*t+.9*(1-q));
   const X=x+r*Math.cos(a),Y=floor+.3+Math.max(0,v*t-4.9*t*t),Z=z+r*Math.sin(a),A=.9*smooth((2.2-t)*1.1)*smooth(t*14);
   if(!grit(X,Y,Z,w,w*1.5,6+(i*5+t*6)%16,(i%5-2)*.16,A,.75))cloud(plane,dust[i%3],X,Y,Z,w,w*1.4,1,0x8a7a62,A)
  }
  // A drone brings a fireball, a grenade only a short burst of flame.
  const brief=e.kind==='grenade'?.62:e.kind==='mine'?.75:2.3,ball=e.kind==='grenade'?6.4:e.kind==='mine'?6:11.5;
  for(let i=0;i<(e.strike?2:1);i++){
   const u=(t-i*.09)/brief;
   if(u<0||u>=1)continue;
   const X=x+i*k,Y=y+k*(brief<1?.7:1.55+u),w=k*(ball-2.5*i)*(1+.25*u);
   // Two different clouds take turns, so neighbouring blasts do not look alike.
   const other=(i+(e.seed*50|0))%2,done=other?burst2(X,Y+u*1.4*k,z,w*1.12,w*1.12,2+22*Math.pow(u,.8),i*2.4+e.seed*.1,smooth((1-u)*2.6)):flare(X,Y+u*1.4*k,z,w,w,9+54*Math.pow(u,.8),i*2.4,smooth((1-u)*2.6));
   if(!done)flame(X,Y,z,w*.6,w*.6,Math.min(1,u*1.6),i*.28,1-u)
  }
  for(let i=0;i<e.puffs.length;i++){
   const l=e.puffs[i],u=t-l.delay;
   if(u<0||u>=l.life)continue;
   const h=k*ease(u,6),X=x+l.x*h+.71*u,Y=y+l.y*h+u*l.rise,Z=z+l.z*h-.43*u;
   const w=2*k*l.r*(.28+ease(u,7)+.33*u),a=l.angle+l.spin*u*.62;
   if(!plume(X,Y,Z,w*2.5,w*2.5,63*u/l.life,.12*l.spin,smooth(u*4)*smooth(1-u/l.life),Math.exp(-2*u)))
    cloud(plane,smoke[l.idx],X,Y,Z,w*1.45,w*1.45,1,0x827e79,.93*smooth(u*4)*smooth(1-u/l.life))?.rotateZ(a);

  }
 }
 function fragments(e,t){
  const {p,kind,floor}=e,wood=kind==='wood',stone=kind==='concrete';
  for(let i=0;i<e.chips.length;i++){
   const c=e.chips[i],u=t-c.delay;
   if(u<0||u>=c.life)continue;
   const top=p.y+(c.oy??0),h=ease(u,c.k)/c.k,g=9.81/c.k,x=p.x+(c.ox??0)+c.x*h,z=p.z+(c.oz??0)+c.z*h;
   let y=top+(c.y+g)*h-g*u;
   const w=c.size,fade=smooth((c.life-u)*5);
   if(c.ember){
    if(y<floor)continue;
    dir.set(c.x,(c.y+g)-g*Math.exp(c.k*u),c.z).applyQuaternion(inverse);
    glow(plane,hot,x,y,z,w*2,w*14,1,0xff8129,fade,6)?.rotateZ(-Math.atan2(dir.x,dir.y))
   }else{
    // Solve first ground contact once and damp the rebound.
    if(y<floor+w){
     if(c.contact===undefined){
      let lo=0,hi=u;
      for(let j=0;j<12;j++){
       const v=(lo+hi)/2;
       if(top+(c.y+g)*ease(v,c.k)/c.k-g*v>floor+w)lo=v;else hi=v
      }
      c.contact=hi;c.rebound=c.long?0:.36*(g-(c.y+g)*Math.exp(-hi*c.k))
     }
     const v=u-c.contact;y=floor+w+Math.max(0,v*(c.rebound-4.905*v))
    }
    if(c.long){solid(box,null,x,y,z,w*c.long,w,w,0x8b8562,fade)?.rotation.set(0,c.angle+(c.contact?0:u),c.contact?0:Math.sin(c.angle+5*u));continue}
    solid(box,null,x,y,z,w,w*(wood?5:kind==='water'?1:1.6),w*.73,wood?0xa47647:stone?0x98958e:kind==='water'?0xd4dfe3:0x40382e,fade)?.rotation.set(c.angle,12*u,18*u)
   }
  }
 }
 function settle(e,t){
  for(const [i,q] of e.puffs.entries()){
   const u=(t-q.delay)/1.9;if(u<=0||u>=1)continue;
   const w=1.1+2.4*ease(u,3),X=e.p.x+q.x*(1+.25*u),Y=e.floor+.35+.7*u,Z=e.p.z+q.z*(1+.25*u),A=.6*smooth(u*9)*smooth(1-u);
   if(!grit(X,Y,Z,w*1.5,w,8+(i*5+u*9)%14,(i%5-2)*.2,A,.2))cloud(plane,dust[i%3],X,Y,Z,w*1.4,w*.8,1,0xada599,A)
  }
 }
 function scuff(e,t){
  if(ir)return;
  const u=t/e.end;
  for(let i=0;i<2;i++){
   const a=e.seed+i*2.6,r=.08+.22*ease(u,3),w=(.22+.55*ease(u,3))*(.7+.3*e.k);
   grit(e.p.x+r*Math.cos(a),e.floor+.07+.2*u,e.p.z+r*Math.sin(a),w*1.5,w,8+(i*5+u*9)%14,(i-.5)*.3,.42*e.k*smooth(u*8)*smooth(1-u),.1)
  }
 }
 function impact(e,t){
  if(e.kind==='water'){
   // A narrow column of spray and a ring that spreads over the water.
   const {p}=e,u=t/e.end;
   const rise=Math.sin(Math.PI*Math.min(1,.1+u*1.1));
   for(let i=0;i<4;i++){const h=(1.55-.3*i)*rise,w=.34+.09*i+.45*u;cloud(plane,spray,p.x+.09*Math.sin(i*4+e.seed),p.y+h*.47,p.z+.09*Math.cos(i*5+e.seed),i%2?-w:w,h,1,0xffffff,.9*smooth(1-u))}
   for(let i=0;i<2;i++){const w=.35+(1.9-.7*i)*ease(t,3);flat(plane,foam,p.x,p.y+.04+.01*i,p.z,w,w,1,0xffffff,.85*smooth(1-u))?.rotation.set(-Math.PI/2,0,e.seed+i)}
   return
  }
  const {p,kind}=e,metal=kind==='metal',stone=kind==='concrete',wood=kind==='wood';
  const h=ease(t,8),w=.26+1.05*h;
  if(t<.09)glow(plane,hot,p.x,p.y,p.z,.34,.34,1,0xffd9a0,smooth(1-t/.09),5);
  if(metal)glow(plane,hot,p.x,p.y,p.z,.48,.48,1,0xffcc88,smooth(1-t*8),6);
  for(let i=0;i<3;i++){
   const a=e.seed+i*2.35;
   if(!metal&&!e.hit&&grit(p.x+.18*h*Math.cos(a)+.24*t,p.y+.2*h*(1+i),p.z+.18*h*Math.sin(a),w*1.5,w*1.5,8+i*3+t*9,a,.7*smooth(1-t/e.end),wood?1:0))continue;
   cloud(plane,metal||stone||e.hit?smoke[i]:dust[i],p.x+.18*h*Math.cos(a)+.24*t,p.y+.14*h*(1+i),p.z+.18*h*Math.sin(a),
    w,w,1,wood?0xbe915e:0xffffff,(metal?.22:.68)*smooth(1-t/e.end),stone?3:1)?.rotateZ(a+t)
  }
 }
 function shot(e,t){
  const {a,b}=e;
  dir.subVectors(b,a);
  const len=dir.length();dir.normalize();
  // The bullet is a glowing streak that really travels from the muzzle to the hit, with a thin
  // trail of hot air behind it. Every third round of the player's is a tracer, every fourth of the others'.
  const own=e.side==='player',head=t*SPEED,reach=Math.min(head,len);
  const lit=e.serial%(own?3:4)===0;
  if(own||lit){
   const tail=Math.max(0,head-(own?8:6)),near=camera.position.distanceTo(local.copy(a).addScaledVector(dir,reach));
   if(lit&&tail<len)beam(a,dir,tail,reach,Math.max(.034,near*.0034),e.side==='enemy'?0xff6027:0xffc06a,1,9);
   beam(a,dir,0,reach,Math.max(.03,near*.0022),0xfff0d8,(own?.6:.32)*smooth(1-(t-.05)/.34),1)
  }
  if(t<.13){
   if(t<.065){
    local.copy(dir).applyQuaternion(inverse);
    const front=Math.abs(local.z)>.78,f=smooth((.065-t)*70);
    const angle=front?e.angle:Math.atan2(local.y,local.x);
    // Lit by the shot: the ground, the walls around and the shooter. Softer at night, when the eye is open.
    flash(a.x+dir.x*.35,a.y+dir.y*.35+.1,a.z+dir.z*.35,(12+30*Math.min(1,veil.keyLight.value.g))*f);
    const x=a.x+dir.x*.21,y=a.y+dir.y*.21,z=a.z+dir.z*.21;
    if(!muzzle(x,y,z,front?.39:.55,.39,e.serial%8+(front?8:0),angle,f))
     glow(plane,ir?white:fire[e.serial%3],x,y,z,.42,.19,1,0xffcf87,f,4)?.rotateZ(angle)
   }
  }
  const d=.27+t*.53,w=.18+t*.82;
  cloud(plane,smoke[2],a.x+dir.x*d+.26*t,a.y+dir.y*d+.55*t,a.z+dir.z*d,w,w,1,0xffffff,.29*smooth(1-t/e.end),3);
  solid(shell,null,a.x-dir.x*.43-dir.z*t*1.9,a.y+1.6*t-4.905*t*t,a.z-dir.z*.43+dir.x*t*1.9,
   1,1,1,0xd1a054,smooth((e.end-t)*10),Math.max(.3,Math.min(1,veil.keyLight.value.r/.9)))?.rotation.set(t*31,e.angle,t*19)
 }
 const local=new T.Vector3(),bx=new T.Vector3(),bz=new T.Vector3(),basis=new T.Matrix4();
 // A ribbon along a line in space, turned to the camera about its own axis.
 function beam(a,d,from,to,width,color,alpha,power){
  const size=to-from;if(size<.02)return;const m=(from+to)/2,x=a.x+d.x*m,y=a.y+d.y*m,z=a.z+d.z*m;
  const o=glow(plane,hot,x,y,z,width,size,1,color,alpha,power);if(!o)return;
  bz.set(camera.position.x-x,camera.position.y-y,camera.position.z-z);bx.crossVectors(d,bz).normalize();bz.crossVectors(bx,d);o.quaternion.setFromRotationMatrix(basis.makeBasis(bx,d,bz))
 }
 // A burning vehicle: k scales the fire, column scales the smoke above it.
 // amount: how many clouds the smoke is made of.
 function burning(p,time,k=1,column=1,amount=22){
  const base=p.y??1.75,flames=k<=0?0:k<.7?3:5;
  for(let i=0;i<flames;i++){
   const u=(time*(.79+.038*i)+i*.381)%1,a=i*2.4;
   const x=p.x+.62*k*Math.cos(a),z=p.z+.51*k*Math.sin(a),h=(2.4+.68*Math.sin(a))*k;
   if(!tongue(x,base+h*.62,z,h*.9,h*1.5,(time*21+i*13)%64,-.1+.05*i,.9))
    flame(x,base+.1+h*.5,z,h*.78,h,u,-.14,.91);
   glow(plane,hot,x+u*u,base+.25+u*3,z-u*.4,.031,.18,1,0xff9328,1-u,5)?.rotateZ(-.32)
  }
  if(k>=.7||p.lit)flash(p.x,base+1.25,p.z,27+6*Math.sin(time*19));
  for(let i=0;i<amount;i++){
   const u=(time*.137+i/amount)%1,w=(2.4+u*6)*column,X=p.x+(5*u*u+.5*Math.sin(i*7))*column,Y=base+1.25*k+10*u*column,Z=p.z+(.4*Math.cos(i*13)-3*u*u)*column;
   if(!plume(X,Y,Z,w*1.7,w*1.7,(63*u+i*11)%64,.14*Math.sin(i),.9*smooth(u*10)*smooth(1-u),k>0?1-u:0))
    cloud(plane,smoke[i%3],X,Y,Z,w,w,1,0x888684,.8*smooth(u*10)*smooth(1-u))?.rotateZ(i+u)
  }
 }
 function update(cam,time,thermal,wreck,old,fires=[]){
  clear();camera=cam;ir=thermal;inverse.copy(cam.quaternion).invert();
  for(let pass=0;pass<3;pass++){
   const list=[beams,events,steps][pass];
   let n=0;
   for(let i=list.length-1;i>=0;i--){
    const e=list[i];if(time<e.at-1e-4)continue;
    const t=age(e,time);
    if(t>=e.end)continue;
    if(!pass)shot(e,t);
    else if(pass===2)scuff(e,t);
    else{if(e.large)blast(e,t);else if(e.kind==='net')settle(e,t);else impact(e,t);fragments(e,t)}
   }
   for(let i=0;i<list.length;i++)if(list[i].start===undefined||time-list[i].start<list[i].end)list[n++]=list[i];
   list.length=n
  }
  if(wreck)burning({x:wreck.x,z:wreck.z},time);
  if(old&&!ir)burning(old,time,.5,.85);
  // A hit stronghold smokes, then burns: the column grows and darkens with the damage.
  for(const f of fires)burning(f,time+f.x,f.fire?.55+.45*f.fire:0,.62+.4*f.smoke,Math.round(12+6*f.smoke));
  const p=cam.position;
  for(let i=0;i<46&&!ir;i++){
   const falling=i<6,u=(time*(falling?.15:.033)+i*.618)%1;
   const x=p.x+Math.sin(37*i)*5+u*2,y=p.y+3-6*u,z=p.z+Math.cos(17*i)*5-u;
   if(y<0)continue;
   const alpha=.72*Math.sin(Math.PI*u);
   if(falling)solid(leaf,null,x,y,z,.044,.009,.078,0x886538,alpha)?.rotation.set(i+time,2*time,i+time*3);
   else cloud(plane,white,x,y,z,.019,.019,1,0xe1ceb2,alpha*.45)
  }
  // Only the occupied prefix changes, regardless of each atlas's capacity.
  for(const mesh of batches)if(mesh.count){
   active(mesh,true);
   upload(mesh.instanceMatrix,mesh.count);
   upload(mesh.geometry.attributes.phase,mesh.count)
  }
 }
 return {update,clear}
}
