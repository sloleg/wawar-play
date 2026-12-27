/* Y-up local metres. A coarse walk graph is baked once. Every edge and shortcut
   is checked continuously, including edges that cross very thin angled fences.
   `open` tells dry ground from water, `shore` boxes stop feet but not bullets,
   `reach` limits how many graph nodes one shortcut may skip on a large map. */
// `over` boxes hang above the ground: they stop rounds and drones, but not the walk.
// `y` is the ground under the box, `low` how deep its foundation reaches on a slope.
export function obstacleBox({x,z,a=0,w,d,h=Infinity,y=0,low=y,base,shore,over}){
  const c=Math.cos(a),s=Math.sin(a);
  return {x,z,c,s,base,shore,over,u:w*.5,v:d*.5,h,low,top:y+h,thin:w<.6&&d<.6,
   ex:(w*Math.abs(c)+d*Math.abs(s))*.5,ez:(d*Math.abs(c)+w*Math.abs(s))*.5}
}
export function navigator3D(obstacles,{limit:L=47,half:H=78,open=null,reach=Infinity,land=null}={}) {
 const R=.38,N=2*H+1,C=N*N,S=(L-.4)/H,EPS=1e-5;
 const clamp=(v,b)=>Math.max(-b,Math.min(v,b));
 const boxes=obstacles.map(obstacleBox);
 const tall=boxes.filter(b=>!b.shore),feet=boxes.filter(b=>!b.over);
 function solid(x,z,r=R){
  if(open&&!open(x,z))return true;
  if(Math.max(Math.abs(x),Math.abs(z))>L-r)return true;
  for(const b of feet){
   const X=x-b.x,Z=z-b.z;
   if(Math.abs(b.c*X-b.s*Z)<=b.u+r&&Math.abs(b.s*X+b.c*Z)<=b.v+r)return true
  }
  return false
 }
 // Slab intersection with the box expanded by the moving body's clearance.
 // For a pedestrian sweep also return the first outward normal in world space.
 function clip(b,x,z,dx,dz,r,hit=null,y=0,dy=0,air=false){
  const px=x-b.x,pz=z-b.z;
  if(Math.abs(px+dx*.5)>b.ex+1.415*r+Math.abs(dx)*.5 ||
     Math.abs(pz+dz*.5)>b.ez+1.415*r+Math.abs(dz)*.5)return false;
  let t=-Infinity,end=1,nx=0,nz=0;
  for(let k=0;k<(air?3:2);k++){
   const X=k===0?b.c:k===1?b.s:0,Z=k===0?-b.s:k===1?b.c:0;
   const a=k===2?y:X*px+Z*pz,v=k===2?dy:X*dx+Z*dz;
   const min=k===0?-b.u-r:k===1?-b.v-r:b.low-r,max=k===0?b.u+r:k===1?b.v+r:b.top+r;
   if(Math.abs(v)<1e-10){if(a<min||a>max)return false;continue}
   const side=v>0?-1:1,enter=((v>0?min:max)-a)/v,exit=((v>0?max:min)-a)/v;
   if(enter>t){t=enter;nx=side*X;nz=side*Z}
   if(exit<end)end=exit;
   if(t>end||end<0)return false
  }
  if(hit&&t>=-1e-10&&t<hit.t){hit.t=Math.max(0,t);hit.x=nx;hit.z=nz}
  return true
 }
 function intersects(box,a,b,r=0){
  const y=a.y??0;
  return clip(box,a.x,a.z,b.x-a.x,b.z-a.z,r,null,y,(b.y??0)-y,true)
 }
 // Where a segment goes under the hills, from 0 to 1. Only a crossing from above
 // counts, so feet that touch the ground do not block a line that starts there.
 // Nobody looks behind `end`, where the line has met a wall.
 const ground=land?land.ground:()=>0;
 function hill(a,b,slack=0,end=1){
  if(!land||Math.min(a.y,b.y)>land.top)return Infinity;
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
  const from=a.y>land.top?(land.top-a.y)/dy:0,to=Math.min(end,b.y>land.top?(land.top-a.y)/dy:1);
  if(to<=from)return Infinity;
  const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)*(to-from)/.5)),step=(to-from)/n;
  let last=0;
  for(let i=0;i<=n;i++){
   const t=from+step*i,gap=a.y+dy*t-ground(a.x+dx*t,a.z+dz*t)+slack;
   if(i&&gap<0&&last>=0)return t-step*gap/(gap-last);
   last=gap
  }
  return Infinity
 }
 // `walls` ignores the hills: a grenade bounces off them by its own rules.
 function blocked(a,b,r=0,walls=false){
  for(const box of tall)if(intersects(box,a,b,r))return true;
  return !walls&&hill(a,b,.05)<=1
 }
 // The same slabs as navigation. A sweep returns the nearest surface along
 // the segment, including thin fences crossed between two simulation ticks.
 // Optional temporary cover affects this sweep only, never the walk graph.
 function firstHit(a,b,r=0,cover=null,camera=false){
  let nearest=null;
  const hit={t:Infinity},dx=b.x-a.x,dz=b.z-a.z,dy=b.y-a.y;
  for(let i=cover?-1:0;i<tall.length;i++){
   const box=i<0?cover:tall[i];
   if(camera&&box.thin)continue;
   hit.t=Infinity;
   if(!clip(box,a.x,a.z,dx,dz,r,hit,a.y,dy,true))continue;
   // A soldier under the overhang can fire out. A drone launched inside
   // the net still makes immediate contact, as it has a nonzero radius.
   if(box===cover&&!r&&hit.t===Infinity)continue;
   const t=hit.t===Infinity?0:hit.t;
   if(!nearest||t<nearest.t)nearest={t,base:box.base}
  }
  const t=hill(a,b,0,nearest?.t);
  if(t<=1&&(!nearest||t<nearest.t))nearest={t:Math.max(0,t),base:undefined};
  return nearest
 }
 function clear(x,z,X,Z){
  for(const b of feet)if(clip(b,x,z,X-x,Z-z,R))return false;
  return true
 }
 const xs=new Float64Array(C),zs=new Float64Array(C),edges=new Uint8Array(C),island=new Int32Array(C);
 const off=[1,N,N+1,N-1,-1,-N,-N-1,1-N],inv=[4,5,6,7];
 for(let i=0;i<C;i++){
  const m=i%N,n=(i/N)|0;
  xs[i]=(m-H)*S;zs[i]=(n-H)*S;
  edges[i]=255;
  if(!m)edges[i]&=~(16|64|8);
  if(!n)edges[i]&=~(32|64|128);
  if(m===N-1)edges[i]&=~(1|4|128);
  if(n===N-1)edges[i]&=~(2|4|8)
 }
 for(let b of feet){
  const ex=b.ex+1.415*R+S,ez=b.ez+1.415*R+S;
  const left=Math.max(0,Math.floor(H+(b.x-ex)/S)),right=Math.min(N-1,Math.ceil(H+(b.x+ex)/S));
  const top=Math.max(0,Math.floor(H+(b.z-ez)/S)),bottom=Math.min(N-1,Math.ceil(H+(b.z+ez)/S));
  for(let n=top;n<=bottom;n++)for(let m=left;m<=right;m++){
   const i=m+n*N;
   for(let k=0;k<4;k++)if(edges[i]&(1<<k)){
    const j=i+off[k];
    if(clip(b,xs[i],zs[i],xs[j]-xs[i],zs[j]-zs[i],R+.002)){
     edges[i]&=~(1<<k);edges[j]&=~(1<<inv[k])
    }
   }
  }
 }
 if(open)for(let i=0;i<C;i++)if(!open(xs[i],zs[i])){
  for(let k=0;k<8;k++)if(edges[i]&(1<<k))edges[i+off[k]]&=~(1<<(k+4)%8);
  edges[i]=0
 }
 // Connected components prevent routing to isolated rooms or inside a closed compound.
 const pending=new Int32Array(C),prev=new Int32Array(C);
 let label=0;
 for(let i=0;i<C;i++)if(edges[i]&&!island[i]){
  let count=1;pending[0]=i;island[i]=++label;
  for(let p=0;p<count;p++){
   const u=pending[p];
   for(let k=0;k<8;k++)if(edges[u]&(1<<k)){
    const v=u+off[k];if(!island[v]){island[v]=label;pending[count++]=v}
   }
  }
 }
 function nearest(x,z,group=0,visible=false,px=x,pz=z){
  const c=Math.round(x/S)+H+(Math.round(z/S)+H)*N;
  if(island[c]&&(!group||island[c]===group)&&(!visible||clear(x,z,xs[c],zs[c])))return c;
  let best=-1,score=Infinity;
  for(let i=0;i<C;i++){
   if(!island[i]||(group&&island[i]!==group))continue;
   const d=(x-xs[i])**2+(z-zs[i])**2+1e-5*((px-xs[i])**2+(pz-zs[i])**2);
   if(d<score&&(!visible||(d<9&&clear(x,z,xs[i],zs[i])))){best=i;score=d}
  }
  return best
 }
 // The highest box top under a point that feet at `lift` can stand on, or the ground.
 function support(x,z,lift,r=.15){
  let y=ground(x,z);
  for(const b of tall)if(b.top<=lift&&b.top>y){
   const X=x-b.x,Z=z-b.z;
   if(Math.abs(b.c*X-b.s*Z)<=b.u+r&&Math.abs(b.s*X+b.c*Z)<=b.v+r)y=b.top
  }
  return y
 }
 // What stands before a soldier who wants to get over it: how far its face is, how high its top is above
 // his feet and how thick it is, straight at that face; `after` is the ground behind it, `up`: he can only climb on it.
 // Strongholds are not climbed.
 function obstacle(p,yaw,v){
  const far=v>5?2.6:v>2.2?2.1:v>1?1.5:1,near=boxes.filter(b=>Math.hypot(b.x-p.x,b.z-p.z)<Math.hypot(b.u,b.v)+6);
  const spot=(d,a)=>[p.x-Math.sin(a)*d,p.z-Math.cos(a)*d];
  const inside=(b,x,z,r=0)=>{const X=x-b.x,Z=z-b.z;return Math.abs(b.c*X-b.s*Z)<b.u+r&&Math.abs(b.s*X+b.c*Z)<b.v+r};
  const hit=(d,a)=>{const [x,z]=spot(d,a);let best=null;for(const b of near)if(!b.shore&&b.low<p.y+1.9&&b.top>p.y+.4&&inside(b,x,z)&&(!best||b.top>best.top))best=b;return best};
  let d=.1,b=null;
  for(;d<far&&!(b=hit(d,yaw));d+=.04);
  if(!b)return null;
  const [x,z]=spot(d-.05,yaw),X=x-b.x,Z=z-b.z,U=b.c*X-b.s*Z,W=b.s*X+b.c*Z,side=Math.abs(U)-b.u>Math.abs(W)-b.v;
  // the way straight into the face he meets
  const nx=side?-Math.sign(U)*b.c:-Math.sign(W)*b.s,nz=side?Math.sign(U)*b.s:-Math.sign(W)*b.c,face=Math.atan2(-nx,-nz);
  if(Math.cos(face-yaw)<.58)return null;
  d=.1;while(d<far+.6&&!(b=hit(d,face)))d+=.03;
  if(!b)return null;
  let e=d,top=b.top,t;
  for(;e<d+3&&(t=hit(e,face));e+=.05){if(t.base!=null)return null;if(e<d+.45)top=Math.max(top,t.top)}
  const h=top-p.y,deep=e-d;
  if(h<.42||h>2.2)return null;
  const room=(at,y,wet)=>{const [x,z]=spot(at,face);return Math.max(Math.abs(x),Math.abs(z))<L-R&&(wet||!open||open(x,z))&&!near.some(b=>(b.shore?!wet:b.low<y+1.2&&b.top>y+.1)&&inside(b,x,z,.28))};
  const after=support(...spot(e+.5,face),top)-p.y;
  if((deep<1.15||deep<.3)&&h<1.35&&after<h-.35&&after>-1.5&&room(e+.5,p.y+after)&&(deep<.3||room(d+deep/2,top,true)))return {d,h,deep,yaw:face,after};
  return deep>=.3&&room(d+.3,top,true)?{d,h,deep,yaw:face,after:h,up:true}:null
 }
 // `lift` is given for a soldier who can jump: boxes that end below it do not stop him.
 function slide(x,z,dx,dz,lift=null){
  x=clamp(x,L-R);z=clamp(z,L-R);
  const under=b=>lift!==null&&!b.shore&&b.top<=lift;
  // What hangs overhead is in the way only of a soldier who stands or jumps that high.
  const near=lift===null?feet:boxes.filter(b=>!b.over||b.low<lift+1.2);
  if(lift!==null&&(!open||open(x,z))){
   // Coming down beside a box he has just left: ease him away from its side.
   for(const b of near){
    if(under(b))continue;
    const X=x-b.x,Z=z-b.z,u=b.c*X-b.s*Z,v=b.s*X+b.c*Z,pu=b.u+R-Math.abs(u),pv=b.v+R-Math.abs(v);
    if(pu<1e-6||pv<1e-6)continue;
    const k=pu<pv?u<0?-1:1:v<0?-1:1,nx=k*(pu<pv?b.c:b.s),nz=k*(pu<pv?-b.s:b.c);
    const move=Math.min(Math.min(pu,pv)+1e-5,.06)-Math.min(0,dx*nx+dz*nz);
    dx+=nx*move;dz+=nz*move
   }
  }else if(solid(x,z)){
   const n=nearest(x,z);if(n<0)return {x,z};
   x=xs[n];z=zs[n]
  }
  for(let n=0;n<5&&(dx*dx+dz*dz>1e-14);n++){
   const contact={t:1+EPS,x:0,z:0};
   for(const b of near)if(!under(b))clip(b,x,z,dx,dz,R,contact);
   if(Math.abs(x+dx)>L-R){
    const t=((L-R)*Math.sign(dx)-x)/dx;
    if(t<contact.t){contact.t=t;contact.x=-Math.sign(dx);contact.z=0}
   }
   if(Math.abs(z+dz)>L-R){
    const t=((L-R)*Math.sign(dz)-z)/dz;
    if(t<contact.t){contact.t=t;contact.x=0;contact.z=-Math.sign(dz)}
   }
   if(contact.t>1){x+=dx;z+=dz;break}
   const f=Math.max(0,contact.t-EPS/Math.hypot(dx,dz));
   x+=dx*f;z+=dz*f;
   const dot=dx*contact.x+dz*contact.z;
   dx=(dx-dot*contact.x)*(1-f);dz=(dz-dot*contact.z)*(1-f);
  }
  return {x:clamp(x,L-R),z:clamp(z,L-R)}
 }
 function path(x,z,X,Z){
  X=clamp(X,L-R);Z=clamp(Z,L-R);
  if(!solid(x,z)&&clear(x,z,X,Z))return Math.hypot(x-X,z-Z)<EPS?[]:[{x:X,z:Z}];
  const startX=x,startZ=z,stuck=solid(x,z),a=nearest(x,z,0,!stuck);if(a<0)return [];
  let b=solid(X,Z)?-1:nearest(X,Z,island[a],true);
  if(b<0){
   b=nearest(X,Z,island[a],false,x,z);
   // Refine the closest reachable point all the way to the face of the obstacle.
   let lo=0,hi=1;
   for(let k=0;k<13;k++){
    const m=(lo+hi)*.5;
    if(clear(xs[b],zs[b],xs[b]+m*(X-xs[b]),zs[b]+m*(Z-zs[b])))lo=m;else hi=m
   }
   X=xs[b]+lo*(X-xs[b]);Z=zs[b]+lo*(Z-zs[b])
  }
  prev.fill(-1);prev[a]=a;let count=1;pending[0]=a;
  for(let p=0;p<count&&prev[b]===-1;p++){
   const u=pending[p];
   for(let k=0;k<8;k++)if(edges[u]&(1<<k)){
    const v=u+off[k];
    if(prev[v]===-1){pending[count++]=v;prev[v]=u}
   }
  }
  if(prev[b]===-1)return [];
  const result=[],route=[{x:X,z:Z}];
  for(let j=b;;j=prev[j]){route.push({x:xs[j],z:zs[j]});if(j===a)break}
  if(stuck){const p=route.pop();result.push(p);x=p.x;z=p.z}
  for(let i=route.length-1;i>=0;){
   let j=Math.max(0,i-reach);
   while(j<i&&!clear(x,z,route[j].x,route[j].z))j++;
   const p=route[j];
   if(Math.hypot(p.x-x,p.z-z)>EPS)result.push(p);
   x=p.x;z=p.z;i=j-1
  }
  if(!stuck)for(let k=result.length-2;k>=0;k--){
   const from=k?result[k-1]:{x:startX,z:startZ},to=result[k+1];
   if(clear(from.x,from.z,to.x,to.z))result.splice(k,1)
  }
  return result
 }
 return {path,solid,slide,support,obstacle,blocked,intersects,firstHit,ground,land,limit:L-.4}
}
