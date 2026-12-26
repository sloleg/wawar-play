/* Articulated, metre-scale field personnel. All geometry is in the local model frame, Y up. */
import * as T from './three.js';
const PI=Math.PI, V=(...v)=>new T.Vector3(...v), up=V(0,1,0),down=V(0,-1,0);
const tan=0xa99770, stitch=0xc6b68b, olive=0x646344, cord=0x494b34,coal=0x202323, belt=0x37362a,bronze=0x565543,metal=0x52575a,black=0x161b1f;
const stone=0x99926f,skin=0xa87856,shade=0x3b3c2b;
const sat=(x,a,b)=>Math.max(a,Math.min(x,b));
let fabric,hostileFabric;
const cache=new Map();
// One small atlas serves all body panels and equipment. Procedural ripstop + irregular camouflage.
function fieldMaterial(){
 if(fabric)return fabric;
 const n=512, data=new Uint8Array(n*n*4);
 let seed=501;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const arr=Float32Array.from({length:65536},rand),at=(x,y)=>arr[(x&255)+((y&255)<<8)];
 function noise(x,y){const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;return (at(i,j)*(1-u)+at(i+1,j)*u)*(1-v)+(at(i,j+1)*(1-u)+at(i+1,j+1)*u)*v}
 const cmap=[[65,64,51],[102,102,72],[138,128,95],[117,115,80],[153,136,97],[184,165,128],[93,83,60],[64,61,44]];
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  let off=(y*n+x)*4, row=x>>8, weave=(x%4===0||y%4===0?-8:1)+(rand()-.5)*35;
  const X=x+.7*noise(x/3,y/4)+7*noise(x/12,y/11),Y=y+13*noise(y/17,x/20);
  let u=(noise(X/22,Y/16)*.66+noise(Y/8,X/10)*.24+noise(x/2,y/2)*.10);
  let index=Math.floor(sat((u-.17)*11,0,7));
  const fleck=noise(x/2.5,y/2.7);
  if(fleck>.883)index=5;else if(fleck<.106)index=0;
  let grain=214+weave+41*(u-.5);
  for(let i=0;i<3;i++)data[off+i]=sat(row?(x>=490?255:grain):cmap[index][i]+weave,0,255);
  data[off+3]=255;
 }
 const tex=new T.DataTexture(data,n,n);tex.colorSpace=T.SRGBColorSpace;tex.magFilter=T.LinearFilter;
 tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;
 fabric=new T.MeshStandardMaterial({map:tex,vertexColors:true,metalness:.065,roughness:.805});
 return fabric
}
// Separate monochrome textile atlas for hostile uniforms. The right-hand
// swatches still carry the unmodified armband and equipment colours.
function hostileMaterial(){
 if(hostileFabric)return hostileFabric;
 const normal=fieldMaterial(),{width,height,data}=normal.map.image;
 const pixels=data.slice();
 for(let y=0;y<height;y++)for(let x=0;x<width/2;x++){
  const i=(y*width+x)*4;
  const l=.47*pixels[i]+.37*pixels[i+1]+.16*pixels[i+2];
  pixels[i]=l*.84;pixels[i+1]=l*.89;pixels[i+2]=l*.96
 }
 const map=new T.DataTexture(pixels,width,height);
 map.colorSpace=T.SRGBColorSpace;map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true;
 hostileFabric=normal.clone();hostileFabric.map=map;return hostileFabric
}
// Build one indexed mesh per rigid section. Surface 0 is fabric, 1 plain gear, 2 solid paint.
const P=(x,y,z)=>V(x,y,z),pack=(q)=>Array.isArray(q)?new T.Quaternion().setFromEuler(new T.Euler(...q)):q;
function part(name,parent,draw){
 const mat=name.endsWith('enemy')?hostileMaterial():fieldMaterial();
 let g=cache.get(name);
 if(!g){
  let pos=[],norm=[],col=[],uv=[],ix=[];
  const vec=V(),nor=V(),cc=new T.Color(),origin=new T.Matrix4(),unit=V(1,1,1);
  function put(geo,paint,p=[0,0,0],r=[0,0,0],surf=1){
   const m=origin.clone().multiply(new T.Matrix4().compose(V(...p),pack(r),unit));
   const a=geo.attributes.position,n=geo.attributes.normal,k=pos.length/3, base=new T.Color(paint);
   const mm=new T.Matrix3().getNormalMatrix(m);
   for(let i=0;i<a.count;i++){
    vec.fromBufferAttribute(a,i).applyMatrix4(m);nor.fromBufferAttribute(n,i).applyMatrix3(mm).normalize();
    pos.push(vec.x,vec.y,vec.z);norm.push(nor.x,nor.y,nor.z);
    const soft=.94+nor.y*.085+.029*Math.sin((vec.z-vec.x+vec.y)*118.8);
    cc.copy(base).multiplyScalar(soft);col.push(cc.r,cc.g,cc.b);
    if(surf===2)uv.push(.986,.5);else{
     const x=.94*vec.x+.63*vec.z+vec.y*.27,y=vec.y-vec.z*.41+.14*vec.x;
     uv.push((surf?.728:.25)+sat(.35*x,-.203,.203),sat(.5+.588*y,.02,.98))
    }
   }
   if(geo.index)for(let i=0;i<geo.index.count;i++)ix.push(k+geo.index.getX(i));else for(let i=0;i<a.count;i++)ix.push(k+i);
  }
  function at(p,r,fn){
   const prev=origin.clone();origin.multiply(new T.Matrix4().compose(V(...p),pack(r),unit));fn();origin.copy(prev)
  }
  function box(c,x,y,z,w,h,d,r=[0,0,0],surf=1){put(new T.BoxGeometry(w,h,d),c,[x,y,z],r,surf)}
  function oval(c,x,y,z,w,h,d,r=[0,0,0],surf=1,k=10){let geo=new T.SphereGeometry(1,k,6);geo.scale(w/2,h/2,d/2);put(geo,c,[x,y,z],r,surf)}
  function axis(v){return new T.Quaternion().setFromUnitVectors(up,v.clone().normalize())}
  function tube(c,a,b,r,rb=r,seg=8,surf=1){
   const d=V(...b).sub(V(...a)),p=V(...a).addScaledVector(d,.5);
   put(new T.CylinderGeometry(rb,r,d.length(),seg,1,false),c,p.toArray(),axis(d),surf)
  }
  // Loft through elliptical or softly rectangular cross-sections [height, rx, rz, cx, cz].
  function shape(c,rings,seg=12,e=.88,surf=1,distort=0){
   const p=[],i=[],curve=v=>Math.sign(v)*Math.pow(Math.abs(v),e);
   for(let k=0;k<rings.length;k++){
    const [y,a,b,x=0,z=0]=rings[k];
    for(let j=0;j<seg;j++){
     let t=j*2*PI/seg,f=1+distort*Math.sin(j*47+k*21)*Math.sin(j*28-k*87);
     p.push(x+curve(Math.sin(t))*a*f,y,z+curve(Math.cos(t))*b*f);
     if(k){let s=(k-1)*seg+j,m=(k-1)*seg+(j+1)%seg;i.push(s,m,s+seg,m,m+seg,s+seg)}
    }
   }
   const end=(rings.length-1)*seg;
   for(let j=1;j<seg-1;j++)i.push(0,j+1,j,end,end+j,end+j+1);
   const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setIndex(i);geo.computeVertexNormals();
   put(geo,c,[0,0,0],[0,0,0],surf)
  }
  function soft(c,x,y,z,w,h,d,r=[0,0,0],surf=1,seg=8){
   let a=w/2,b=h/2,f=d/2,l=Math.min(a,b,f)*.32;
   at([x,y,z],r,()=>shape(c,[[-b,a-l,f-l],[-b+l,a,f],[b-l,a,f],[b,a-l,f-l]],seg,.29,surf,.014))
  }
  function limb(a,b,make){const v=V(...b).sub(V(...a));at(a,axis(v),()=>make(v.length()))}
  draw({at,box,oval,shape,soft,tube,limb,put});
  g=new T.BufferGeometry();
  for(let [n,a,s] of [['position',pos,3],['normal',norm,3],['color',col,3],['uv',uv,2]])g.setAttribute(n,new T.Float32BufferAttribute(a,s));
  g.setIndex(ix);g.computeBoundingSphere();cache.set(name,g)
 }
 const mesh=new T.Mesh(g,mat);mesh.name=name;mesh.receiveShadow=mesh.castShadow=true;parent.add(mesh);return mesh
}
// Vera "Fox". The front of her closed field shirt is one continuous seam-free
// loft, from the hips through the waist and chest to the neck.
function foxBody(root){
 return part('fox-jacket',root,({shape,box,soft,tube,oval,at,put})=>{
  const cloth=0x8c915e,web=0x4d4834,leather=0x4c3a2b,buckle=0x948468;
  const teal=0x20b2b4,blue=0x1da9ff;
  const cuts=[ // y, half-width, back radius, centre Z, extra fabric at front
   [-.103,.139,.097,.022,0],[-.067,.181,.121,.016,0],[.016,.189,.128,.004,0],
   [.062,.17,.109,-.001,0],[.116,.151,.101,-.008,0],[.148,.143,.098,-.017,0],
   [.186,.137,.092,-.023,0],[.224,.139,.095,-.027,0],[.241,.145,.096,-.029,.006],
   [.256,.148,.098,-.031,.003],[.286,.154,.102,-.033,.014],[.305,.164,.108,-.036,.042],
   [.339,.189,.113,-.043,.104],[.374,.202,.117,-.048,.135],[.402,.201,.117,-.053,.131],
   [.434,.193,.112,-.056,.101],[.468,.185,.102,-.058,.064],[.495,.19,.096,-.06,.029],
   [.516,.185,.09,-.063,.01],[.541,.132,.081,-.065,0],[.566,.076,.068,-.068,0]
  ];
  const contour=([y,w,r,z,d],x)=>z-Math.sqrt(Math.max(0,1-(x/w)**2))*(r+d*(1+.23*Math.sin(Math.PI*x/w)**2));
  let pts=[],idx=[];const n=32;
  for(let k=0;k<cuts.length;k++){
   let c=cuts[k];
   for(let j=0;j<n;j++){
    const a=2*PI*j/n, x=c[1]*Math.sin(a), rear=Math.cos(a);
    pts.push(x,c[0],rear<0?contour(c,x):c[3]+rear*c[2]);
    if(k){
     const u=(k-1)*n+j,v=(k-1)*n+(j+1)%n;
     idx.push(u,v,u+n,v,v+n,u+n)
    }
   }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));geo.setIndex(idx);geo.computeVertexNormals();
  put(geo,cloth);
  // Side webbing follows the curved garment. A zip and pull meet the scarf.
  function tape(xa,xb,start,end,w,col,off){
   for(let j=start;j<end;j++){
    let ca=cuts[j],cb=cuts[j+1],x=xa+(j-start)*(xb-xa)/(end-start),X=x+(xb-xa)/(end-start);
    const a=V(x,ca[0],contour(ca,x)-off),b=V(X,cb[0],contour(cb,X)-off),m=a.clone().lerp(b,.5);
    const tangent=b.clone().sub(a);
    const axis=new T.Quaternion().setFromUnitVectors(up,tangent.clone().normalize());
    box(col,m.x,m.y,m.z,w,tangent.length()+.005,.009,axis)
   }
  }
  tape(0,0,4,19,.009,web,.003);
  box(0xbbaa84,0,.473,-.221,.015,.033,.01,[-.84,0,0]);
  for(let d of [-1,1]){
   tape(.105*d,.153*d,4,17,.039,web,.01);
   soft(leather,d*.147,.48,-.154,.047,.127,.034,[-.62,.21*d,.06*d]);
   soft(web,d*.143,.52,-.043,.056,.046,.202,[.01,0,-.064*d]);
   soft(web,d*.148,.424,.04,.05,.22,.038,[.13,0,0]);
   soft(buckle,d*.15,.487,-.157,.054,.039,.037,[-.54,0,0]);
   box(black,d*.15,.488,-.176,.04,.012,.014,[-.48,0,0]);
   soft(cord,d*.147,.224,-.032,.04,.125,.107);
   for(let i=0;i<3;i++)box(olive,d*.166,.183+i*.036,-.034,.01,.014,.098);
   soft(0x736344,d*.18,.067,.042,.085,.134,.119,[.04,0,0]);
   box(0x8e815c,d*.219,.089,.043,.018,.052,.113);
   box(black,d*.229,.069,.043,.008,.042,.026)
  }
  shape(web,[[.048,.177,.125],[.054,.182,.128],[.094,.174,.123],[.103,.172,.12]],18,.78);
  soft(buckle,0,.075,-.132,.077,.055,.022);
  box(black,0,.075,-.146,.053,.024,.004);
  for(let d of [-1,1]){
   soft(olive,d*.103,.083,-.12,.074,.135,.056,[.05,-.36*d,0]);
   box(web,d*.104,.114,-.143,.061,.039,.018,[0,-.36*d,0])
  }
  // Slim radio daypack with two identification stripes and an emergency handle.
  at([0,.308,.112],[-.127,0,0],()=>{
   soft(web,0,0,-.02,.291,.38,.133);
   soft(0x857756,0,.012,.029,.274,.363,.133);
   soft(olive,0,-.046,.102,.231,.202,.063);
   soft(0x84724e,0,.096,.088,.235,.073,.052);
   for(let d of [-1,1]){
    box(cord,d*.083,-.037,.14,.018,.204,.016);
    box(web,d*.083,.099,.12,.021,.062,.015);
    box(black,d*.083,.065,.129,.03,.021,.018);
    box(blue,d*.051,.103,.119,.039,.037,.006,undefined,2)
   }
   for(let j=0;j<3;j++)box(web,0,-.105+.04*j,.136,.19,.017,.007);
   box(belt,0,.205,.03,.109,.016,.027);
   soft(black,.155,.035,.038,.057,.168,.085);
   tube(black,[.163,.098,.058],[.205,.412,.092],.007,.003,6)
  });
  // High collar with folded turquoise scarf and a short windblown end.
  tube(0xf0af87,[0,.543,-.071],[0,.66,-.086],.059,.052,12,2);
  shape(0x156367,[[.477,.084,.085,-.009,-.082],[.51,.128,.108,0,-.077],[.538,.132,.111,0,-.077],[.562,.115,.098,0,-.075],[.588,.098,.09,0,-.073]],16,.97,2,.026);
  at([0,.527,-.072],[.14,0,.167],()=>shape(teal,[[-.024,.12,.111],[-.012,.133,.117],[.014,.134,.117],[.04,.101,.1]],16,.96,2,.034));
  at([0,.539,-.068],[.102,0,-.183],()=>shape(0x3acacc,[[-.012,.131,.118],[.009,.135,.12],[.024,.121,.111]],16,.98,2,.039));
  soft(teal,-.123,.54,.008,.077,.069,.087,[-.1,.4,.06],2);
  shape(0x239898,[[.275,.017,.009,-.199,.181],[.343,.037,.017,-.173,.163],[.384,.04,.02,-.181,.119],[.477,.036,.034,-.144,.089],[.541,.025,.02,-.125,.017]],8,.68,2,.06)
 })
}
// Face, headset and hair are geometry rather than a camera-facing texture.
function foxHead(root){
 const copper=0x8a6a4c,mid=0x74583f,dark=0x8e331d,rim=0xc6a681,gold=0xab8863;
 const helm=part('fox-head',root,({shape,box,soft,tube,oval,at})=>{
  const peach=0xffc59f,lash=0x3c201e;
  shape(peach,[[-.128,.014,.021,0,-.055],[-.12,.032,.038,0,-.045],[-.109,.049,.057,0,-.032],
   [-.092,.064,.071,0,-.025],[-.068,.077,.087,0,-.012],[-.046,.086,.096,0,-.007],
   [-.024,.091,.101,0,-.002],[.002,.092,.102],[.026,.092,.106],[.063,.089,.098],
   [.092,.079,.084],[.114,.053,.063],[.127,.022,.03]],24,1,2);
  shape(0xffbf98,[[-.063,.008,.004,0,-.103],[-.057,.011,.011,0,-.103],[-.05,.006,.013,0,-.104],[-.029,.005,.009,0,-.10],[-.007,.005,.003,0,-.10]],8,.9,2);
  // Upper and lower lip
  shape(0xc46051,[[-.089,.007,.002,0,-.097],[-.086,.014,.004,0,-.097],[-.082,.021,.004,0,-.097],[-.078,.009,.003,0,-.098]],10,.91,2);
  tube(0x783635,[-.019,-.082,-.097],[0,-.083,-.102],.0006,.0014,5,2);
  tube(0x783635,[0,-.083,-.102],[.021,-.08,-.097],.0014,.0005,5,2);
  for(const d of [-1,1]){
   oval(0xffae86,.088*d,-.039,.002,.034,.052,.034,undefined,2,7);
   // Almond eyes. Their plane hugs the curvature of the cheeks.
   at([.038*d,-.017,-.094],[.04,-.383*d,.09*d],()=>{
    shape(0xfff0de,[[-.014,.005,.002,0,-.002],[-.011,.016,.004,0,-.002],[-.005,.023,.005,0,-.002],
     [.004,.025,.005,0,-.002],[.011,.019,.004,0,-.002],[.014,.01,.002,0,-.002]],10,.94,2);
    oval(0x142932,0,.001,-.007,.025,.029,.006,undefined,2,10);
    oval(0x139692,0,0,-.01,.021,.025,.004,undefined,2,10);
    oval(0x64ded1,0,-.005,-.012,.018,.012,.003,undefined,2,8);
    oval(0x0d3340,0,.003,-.013,.013,.019,.003,undefined,2,8);
    oval(0xffffff,.005,.007,-.015,.007,.007,.003,undefined,2,6);
    tube(lash,[-d*.025,.001,-.005],[-d*.013,.012,-.012],.0007,.0025,5,2);
    tube(lash,[-d*.013,.012,-.012],[d*.011,.014,-.011],.0025,.003,5,2);
    tube(lash,[d*.011,.014,-.011],[d*.023,.009,-.006],.003,.003,5,2);
    tube(lash,[d*.023,.009,-.006],[d*.033,.013,-.005],.003,.0003,5,2);
    tube(lash,[d*.024,.011,-.006],[d*.021,-.006,-.007],.0028,.0006,5,2);
    tube(dark,[-d*.025,.026,-.006],[d*.006,.033,-.006],.0027,.0037,6,2);
    tube(dark,[d*.006,.033,-.006],[d*.028,.028,-.004],.0037,.0007,6,2)
   })
  }
  // Swept crown, layered framing locks and loose filaments.
  const lock=(c,rings,k=8)=>shape(c,rings,k,.92,2);
  lock(0x543f30,[[-.124,.047,.036,0,.048],[-.084,.085,.068,0,.046],[-.033,.103,.08,0,.043],[.029,.108,.103,0,.026],[.077,.101,.101,0,.015],[.114,.078,.073,0,.011],[.14,.043,.039,0,.006]],18);
  lock(copper,[[.031,.098,.103,0,-.006],[.046,.107,.116,0,-.002],[.077,.104,.116,0,.003],[.112,.086,.092,0,.009],[.136,.055,.06,0,.009],[.147,.022,.022,0,.012]],20);
  for(let d of [-1,1]){
   lock(mid,[[-.093,.01,.009,d*.071,.058],[-.034,.029,.036,d*.08,.05],[.046,.033,.059,d*.082,.026],[.099,.028,.067,d*.064,.019],[.134,.028,.041,d*.033,.016]]);
   lock(copper,[[-.191,.002,.002,d*.076,-.049],[-.147,.014,.013,d*.092,-.069],[-.113,.016,.025,d*.092,-.054],[-.061,.014,.026,d*.085,-.05],[-.012,.021,.03,d*.089,-.045],[.045,.025,.037,d*.082,-.053],[.095,.019,.039,d*.076,-.035],[.139,.012,.015,d*.029,.005]]);
   lock(gold,[[-.147,.001,.001,d*.087,-.084],[-.114,.006,.008,d*.087,-.077],[-.058,.01,.011,d*.083,-.069],[.004,.011,.014,d*.079,-.067],[.07,.009,.017,d*.086,-.066],[.107,.007,.02,d*.069,-.036]]);
   lock(rim,[[-.054,.001,.001,d*.087,-.084],[.025,.003,.004,d*.083,-.09],[.074,.003,.005,d*.078,-.087],[.114,.001,.002,d*.057,-.054]],5);
   lock(mid,[[-.125,.001,.001,d*.098,.099],[-.082,.009,.014,d*.083,.079],[-.043,.017,.03,d*.085,.054],[.068,.012,.033,d*.085,.045],[.095,.008,.022,d*.079,.026]]);
   lock(gold,[[.087,.003,.002,d*.088,-.005],[.116,.016,.043,d*.066,.017],[.138,.016,.043,d*.037,.015],[.148,.003,.01,d*.008,.005]])
  }
  // Forward bangs part to one side, with warm highlights.
  lock(copper,[[-.047,.001,.001,-.076,-.078],[-.004,.012,.013,-.08,-.084],[.031,.024,.025,-.065,-.093],[.057,.033,.026,-.048,-.096],[.085,.041,.028,-.012,-.089],[.118,.032,.019,.024,-.062],[.141,.012,.012,.019,-.014]]);
  lock(gold,[[.002,.001,.002,-.071,-.105],[.034,.009,.007,-.058,-.116],[.068,.022,.008,-.029,-.117],[.096,.027,.009,.006,-.098],[.127,.008,.01,.025,-.052]]);
  lock(rim,[[.042,.002,.001,-.06,-.12],[.073,.006,.005,-.028,-.122],[.097,.002,.001,0,-.107]],6);
  lock(mid,[[-.017,.001,.001,.072,-.084],[.029,.018,.016,.066,-.09],[.06,.025,.028,.048,-.092],[.108,.014,.012,.024,-.075]]);
  lock(gold,[[.016,.002,.002,.086,-.077],[.045,.014,.018,.077,-.081],[.072,.023,.023,.056,-.091],[.109,.022,.018,.043,-.063],[.133,.008,.01,.03,-.034]]);
  lock(copper,[[-.004,.001,.001,-.018,-.111],[.03,.01,.009,-.01,-.11],[.067,.019,.015,.006,-.108],[.086,.019,.012,.03,-.104],[.105,.007,.01,.03,-.077]]);
  // Over-ear radio.
  for(let i=0;i<12;i++){
   const a=(i+.5)*PI/12;
   box(coal,.119*Math.cos(a),.154*Math.sin(a),.011,.042,.013,.031,[0,0,a+PI*.5],2);
  }
  for(const d of [-1,1]){
   soft(black,.116*d,-.03,.007,.054,.106,.091);
   soft(0x424541,.136*d,-.028,.008,.032,.087,.074);
   soft(0x212b2e,.149*d,-.026,.012,.014,.064,.056);
   box(0x37bfe3,d*.157,-.025,.013,.003,.012,.032,undefined,2);
   tube(metal,[d*.14,.009,.034],[d*.111,.079,.016],.005,.005,6)
  }
  tube(black,[-.135,-.051,-.017],[-.109,-.096,-.095],.005,.004,7);
  tube(black,[-.109,-.096,-.095],[-.047,-.092,-.132],.004,.004,7);
  soft(black,-.044,-.092,-.131,.031,.018,.02);
  oval(0x1fa4c5,0,.095,.105,.112,.103,.083,undefined,2)
 });
 const tail=part('fox-ponytail',helm,({shape})=>{
  // Overlapping tapered twists all move about the same hair tie.
  const strand=(c,rows,n=9)=>shape(c,rows,n,.94,2);
  strand(mid,[[-.432,.003,.002,-.05,.208],[-.395,.026,.018,-.018,.189],[-.343,.045,.038,.007,.171],[-.27,.065,.044,.014,.168],[-.184,.062,.054,.003,.143],[-.108,.067,.058,-.015,.147],[-.042,.076,.061,-.023,.135],[.024,.073,.079,-.016,.098],[.058,.059,.069,-.013,.088],[.079,.023,.029,-.008,.076]],12);
  strand(copper,[[-.45,.002,.002,-.021,.18],[-.375,.021,.02,.018,.2],[-.303,.047,.027,.031,.193],[-.232,.057,.036,.019,.179],[-.154,.041,.035,-.003,.185],[-.055,.052,.056,.005,.154],[.021,.049,.065,.016,.109],[.062,.042,.038,.013,.081],[.084,.011,.025,.005,.068]]);
  strand(gold,[[-.338,.001,.001,.08,.23],[-.255,.02,.016,.058,.196],[-.157,.016,.019,.033,.186],[-.065,.024,.019,.035,.18],[.019,.029,.03,.046,.128],[.055,.022,.032,.032,.072],[.082,.005,.005,.013,.069]]);
  strand(copper,[[-.385,.002,.002,.091,.131],[-.324,.015,.021,.058,.124],[-.276,.026,.026,.051,.121],[-.191,.018,.027,.042,.123],[-.1,.024,.029,.029,.134],[-.023,.034,.035,.029,.09],[.032,.024,.022,.018,.068]]);
  strand(gold,[[-.395,.001,.001,-.087,.215],[-.342,.015,.02,-.043,.176],[-.278,.024,.03,-.036,.15],[-.214,.032,.024,-.045,.16],[-.127,.031,.037,-.053,.154],[-.029,.028,.039,-.062,.142],[.045,.025,.037,-.054,.087],[.078,.013,.007,-.021,.066]]);
  strand(rim,[[-.239,.001,.001,-.071,.193],[-.165,.009,.01,-.056,.182],[-.083,.012,.018,-.065,.17],[-.035,.007,.012,-.059,.177],[.025,.001,.001,-.057,.131]],6);
  strand(copper,[[-.111,.036,.022,-.021,.079],[-.034,.05,.046,-.017,.056],[.004,.052,.065,-.011,.052],[.051,.045,.055,-.008,.063],[.081,.018,.028,-.005,.079]])
 });
 tail.position.set(0,.098,.112);
 return {helm,tail}
}
function attire(role){
 if(role==='fox')return {cam:0xbfc4ae,strip:0x1da9ff,gear:0x6a6655};
 return {cam:role==='ally'?0xf0f0d7:0xffffff,
         strip:role==='enemy'?0xff292f:0x1da9ff,
         gear:role==='enemy'?0x61636a:role==='ally'?0x797764:role==='medic'?0x898963:0x82805c}
}
function body(root,role){
 const {cam,gear,strip}=attire(role);
 return part('carrier-'+role,root,({shape,box,soft,tube,oval,at})=>{
  shape(cam,[[-.097,.145,.096,0,.033],[-.045,.186,.121,0,.017],[.055,.165,.112],[.138,.154,.118,0,-.013],[.245,.177,.125,0,-.048],[.37,.206,.138,0,-.076],[.481,.222,.112,0,-.101],[.526,.175,.094,0,-.105],[.553,.092,.079,0,-.116]],16,.76,0,.045);
  shape(belt,[[.048,.183,.127],[.095,.182,.128]],14,.69);
  soft(bronze,0,.074,-.134,.08,.049,.018);
  // Raised collar, armour shell, plated front and tightly stacked magazine pouches.
  tube(cord,[0,.505,-.103],[0,.618,-.128],.105,.083,12);
  for(let d of [-1,1]){
   soft(gear,0,.307,-.074+d*.114,.341,.352,.095,[-.17,0,0]);
   for(let j=0;j<3;j++)box(shade,0,.344+j*.038,-.086+d*.155,.278,.021,.015,[-.19,0,0]);
   if(d===-1)for(let j=0;j<3;j++){
    const x=(j-1)*.091;
    soft(olive,x,.233,-.244,.086,.164,.087,[-.175,.04*j,0]);
    box(gear,x,.271,-.293,.074,.047,.012,[-.185,0,0]);
    box(cord,x,.236,-.295,.025,.085,.015,[-.18,0,0])
   }
   const x=d*.153;
   soft(gear,x,.511,-.092,.07,.07,.219,[-.15,0,-.035*d]);
   box(olive,x,.451,-.211,.056,.126,.041,[-.12,.22*d,0]);
   soft(belt,d*.182,.094,.052,.086,.13,.115,[0,-d*.13,0]);
   box(gear,d*.209,.09,.048,.045,.099,.075);
   soft(olive,d*.169,.256,-.064,.078,.206,.145,[-.22,0,-.06*d])
  }
  // Pack: rolled rain cover, hydration pouch, webbing, top handle and antenna.
  at([0,.315,.184],[-.178,0,0],()=>{
   soft(cord,0,0,-.062,.335,.433,.14);
   soft(gear,0,-.006,.002,.318,.414,.181,[0,0,0],1,12);
   soft(olive,0,-.039,.109,.266,.258,.081);
   soft(gear,0,.132,.093,.278,.092,.057);
   box(olive,0,.19,.078,.27,.019,.016);
   for(let d of [-1,1]){
    box(cord,d*.091,-.04,.151,.02,.245,.011);
    box(shade,d*.087,.124,.122,.023,.09,.01);
    box(coal,d*.09,.098,.13,.035,.041,.018);
    box(olive,d*.085,.113,0,.022,.111,.197);
    box(shade,d*.05,.217,0,.017,.024,.021);
    soft(olive,d*.16,-.079,.001,.076,.175,.13);
   }
   box(belt,0,.227,0,.116,.016,.028);
   for(let j=0;j<4;j++)box(bronze,0,-.12+j*.043,.158,.24,.017,.01);
   if(role==='medic'){
    box(0xe5e1c8,0,.007,.164,.138,.141,.009,undefined,2);
    box(0xc03c2c,0,.007,.171,.098,.032,.006,undefined,2);
    box(0xc03c2c,0,.007,.171,.032,.098,.006,undefined,2)
   }else{
    box(strip,0,.066,.148,.192,.032,.013,undefined,2);
    tube(olive,[-.18,-.171,.07],[.18,-.171,.07],.058,.056,10);
    for(let d of [-1,1])tube(shade,[d*.12,-.171,.07],[d*.091,-.171,.07],.059)
   }
  });
  soft(shade,-.194,.392,.12,.064,.186,.108);
  box(black,-.194,.486,.126,.055,.033,.075);
  tube(coal,[-.192,.469,.155],[-.238,.834,.203],.007,.003,6);
  tube(coal,[-.193,.479,.155],[-.208,.563,.169],.012,.01);
  tube(cord,[-.19,.44,.056],[-.11,.57,-.035],.015,.014,7)
 })
}
function head(root,role){
 const {cam,gear,strip}=attire(role);
 return part('helmet-'+role,root,({shape,box,soft,tube,oval,at})=>{
  shape(shade,[[-.151,.053,.064,0,-.018],[-.122,.075,.09,0,-.008],[-.083,.095,.105,0,-.004],[.021,.096,.105],[.101,.086,.094],[.129,.065,.067]],16,.86);
  soft(skin,0,-.033,-.091,.15,.082,.046);
  soft(coal,0,-.033,-.118,.184,.078,.048,[.055,0,0]);
  for(let d of [-1,1]){
   soft(0x314046,d*.045,-.032,-.137,.085,.053,.025,[.1,-.15*d,0],2);
   box(0x939789,d*.046,-.016,-.15,.06,.008,.003,[.1,-.15*d,0]);
   soft(olive,d*.109,-.036,.016,.045,.102,.087);
   box(belt,d*.132,-.039,.017,.008,.063,.056);
   tube(bronze,[d*.133,-.034,.015],[d*.122,.039,.037],.009,.008,7);
   tube(cord,[d*.112,-.048,-.043],[d*.051,-.144,-.062],.015,.011)
  }
  shape(black,[[-.011,.126,.145],[.018,.132,.148],[.044,.131,.148]],16,.94);
  shape(cam,[[.008,.133,.151],[.026,.137,.152],[.066,.13,.146],[.103,.116,.132],[.136,.084,.093],[.153,.048,.058],[.159,.022,.027]],20,.93,0,.024);
  // Tape follows the curvature of the helmet so it remains visible from the overhead camera.
  let edge=[[.02,-.152],[.069,-.145],[.107,-.13],[.138,-.091],[.156,-.051],[.162,0],[.156,.051],[.138,.091],[.107,.13],[.069,.145],[.02,.152]];
  for(let i=1;i<edge.length;i++){
   let [y,z]=edge[i-1],[Y,Z]=edge[i];
   box(strip,0,(y+Y)/2+.002,(z+Z)/2,.048,.006,Math.hypot(y-Y,z-Z)+.005,[-Math.atan2(Y-y,Z-z),0,0],2);
  }
  for(let d of [-1,1]){
   soft(cord,d*.131,.037,.005,.021,.038,.153);
   box(gear,d*.136,.039,.003,.018,.016,.123);
   for(let i=-1;i<2;i++)box(black,d*.146,.039,.005+.036*i,.006,.017,.009)
  }
  soft(coal,0,.029,-.158,.063,.057,.024);
  box(bronze,0,.046,-.173,.042,.024,.013);
  tube(black,[-.131,-.057,0],[-.113,-.103,-.101],.006,.005);
  tube(black,[-.113,-.103,-.101],[-.037,-.105,-.134],.005);
  soft(coal,-.041,-.105,-.133,.033,.019,.026)
 })
}
function arms(root,role,pistol=false){
 const fox=role==='fox';
 const {cam,gear,strip}=attire(role);
 return part((pistol?'pistol-':'armament-')+role,root,({shape,box,soft,tube,oval,at,limb})=>{
  for(let d of [-1,1]){
   const s=fox?[d*.186,.462,-.064]:[d*.204,.451,-.101],
    e=fox?(d>0?[.275,.221,-.221]:[-.199,.263,-.318]):(d>0?[.292,.218,-.244]:[-.157,.259,-.383]),
    h=fox?(d>0?[.148,.331,-.456]:[.081,.341,-.598]):(d>0?[.132,.405,-.452]:[.061,.435,-.665]);
   limb(s,e,l=>{
    if(fox)shape(0x858754,[[-.065,.033,.036],[-.037,.066,.059],[.001,.072,.076],[.109,.064,.067],[.177,.057,.061],[.195,.065,.066],[.211,.056,.055],[l-.022,.061,.061],[l+.034,.047,.049]],12,.92,1,.038);
    else shape(cam,[[-.081,.04,.05],[-.045,.078,.073],[.013,.09,.083],[.064,.079,.077],[.16,.071,.067],[.183,.074,.073],[.196,.064,.058],[.211,.07,.063],[l-.021,.068,.064],[l+.036,.055,.05]],12,.85,0,.057);
    if(fox)shape(strip,[[.073,.075,.075],[.111,.07,.07],[.119,.07,.069]],14,.95,2,.021);
    else shape(strip,[[.064,.083,.081],[.12,.08,.08],[.135,.079,.078]],14,.94,2,.034)
   });
   limb(e,h,l=>{
    if(fox)shape(0x848558,[[-.041,.033,.033],[.011,.052,.054],[.053,.055,.057],[.085,.06,.059],[.104,.052,.055],[.16,.048,.045],[l-.064,.041,.039],[l-.027,.037,.036]],12,.92,1,.046);
    else shape(cam,[[-.041,.039,.037],[.012,.063,.058],[.071,.058,.06],[.102,.067,.067],[.116,.061,.061],[.172,.056,.055],[l-.067,.046,.043],[l-.043,.051,.05],[l-.027,.039,.039]],12,.87,0,.072);
    shape(cord,[[l-.058,.048,.048],[l-.027,.049,.048]],10);
    if(d===-1)shape(coal,[[l-.091,.056,.054],[l-.068,.056,.053]],10)
   });
   soft(fox?coal:cord,...h,.088,.088,.098,[.32,0,-.12*d]);
   for(let j=0;j<4;j++)box(fox?black:bronze,h[0]+d*.035,h[1]+.027-j*.017,h[2]-.033,.033,.014,.028);
  }
  if(pistol){
   const y=fox?.393:.471;
   box(black,.132,y,-.52,.052,.054,.21);
   box(metal,.132,y+.029,-.52,.046,.023,.209);
   box(coal,.132,y-.066,-.45,.045,.112,.055);
   return
  }
  // Carrier sling and the dark silhouette of the raised rifle.
  if(fox)tube(belt,[.135,.49,-.162],[.157,.381,-.417],.012,.014,7);
  else tube(belt,[-.139,.505,-.18],[.148,.442,-.401],.016,.016,7);
  at(fox?[.182,.461,-.203]:[.167,.49,-.203],[fox?-.184:.005,.148,0],()=>{
   soft(black,0,-.022,0,.051,.14,.037);
   box(coal,0,.003,-.098,.041,.046,.185);
   tube(bronze,[0,-.065,-.01],[0,-.017,-.169],.019,.011,7);
   box(metal,0,.007,-.193,.047,.048,.065);
   soft(coal,0,0,-.31,.064,.085,.259);
   soft(0x41464a,0,.035,-.31,.057,.032,.241);
   box(black,0,-.072,-.244,.039,.105,.052,[-.23,0,0]);
   box(black,0,-.061,-.301,.014,.014,.079);
   box(black,0,-.042,-.34,.014,.048,.016);
   soft(0x303436,0,-.092,-.381,.046,.116,.073,[.14,0,0]);
   soft(coal,0,-.168,-.401,.048,.083,.071,[.39,0,0]);
   box(role==='enemy'?0xa81b20:0x2d819d,0,-.116,-.386,.052,.025,.077,[.19,0,0],2);
   box(metal,.036,.013,-.349,.026,.024,.026);
   soft(bronze,0,.002,-.53,.066,.079,.199);
   box(black,0,.05,-.431,.034,.013,.411);
   for(let j=0;j<18;j++)box(0x575958,0,.058,-.226-j*.023,.036,.008,.013);
   box(coal,0,.075,-.315,.058,.038,.091);
   tube(coal,[0,.111,-.263],[0,.111,-.374],.035);
   tube(0x315162,[0,.111,-.375],[0,.111,-.38],.027,.026,10,2);
   tube(metal,[0,.111,-.261],[0,.111,-.259],.029,.026,10,2);
   for(let i=0;i<6;i++)box(black,0,.016,-.459-i*.028,.069,.021,.015);
   tube(black,[0,.007,-.609],[0,.007,-.821],.015,.013);
   box(black,0,.027,-.691,.021,.079,.036);
   tube(0x333639,[0,.006,-.779],[0,.006,-.93],.026,.025,10);
   tube(black,[0,.006,-.931],[0,.006,-.933],.015,.015,8);
   tube(black,[.041,-.015,-.56],[.041,-.015,-.657],.018)
  })
 })
}
function makeLeg(parent,d,role){
 const {cam,gear}=attire(role);
 const thigh=part('thigh'+d+role,parent,({shape,soft,box})=>{
  shape(cam,[[-.45,.065,.063],[-.396,.078,.081],[-.35,.087,.089],[-.333,.08,.086],[-.311,.088,.095],[-.204,.092,.096],[-.121,.097,.109],[-.032,.094,.1],[.05,.081,.088]],12,.82,0,.05);
  soft(gear,d*.082,-.217,.007,.062,.157,.14,[.056,0,0]);
  box(olive,d*.112,-.174,.004,.015,.048,.14);
  shape(shade,[[-.363,.084,.093],[-.334,.084,.093]],12);
  if(d===1){
   soft(belt,d*.124,-.18,.042,.039,.166,.081,[-.12,0,0]);
   box(black,d*.118,-.092,.05,.037,.103,.057,[.14,0,0])
  }
 });
 const shin=part('shin'+d+role,parent,({shape,soft,box})=>{
  shape(cam,[[-.383,.053,.055],[-.334,.066,.067],[-.308,.061,.057],[-.28,.071,.066],[-.253,.069,.065],[-.232,.069,.07],[-.189,.079,.081],[-.09,.075,.081],[-.044,.078,.079],[.024,.071,.069],[.047,.048,.045]],12,.83,0,.075);
  shape(shade,[[-.103,.078,.084],[-.071,.079,.085]],12);
  soft(cord,0,-.031,-.072,.132,.157,.047,[-.08,0,0]);
  soft(0x6a6850,0,-.021,-.088,.106,.112,.049);
  for(let i=0;i<3;i++)box(shade,0,-.05+i*.027,-.113,.073,.01,.006)
 });
 const boot=part('boot'+d,parent,({shape,box,soft})=>{
  shape(belt,[[-.105,.06,.142,0,-.052],[-.081,.063,.146,0,-.052]],12,.53);
  shape(0x63533d,[[-.086,.059,.14,0,-.052],[-.048,.063,.142,0,-.05],[-.023,.061,.128,0,-.039],[.028,.06,.088,0,.002],[.078,.063,.076],[.113,.061,.074]],12,.65);
  for(let j=0;j<4;j++)box(shade,0,-.004+j*.018,-.111+j*.012,.076,.01,.013,[.23,0,0]);
  box(bronze,0,.081,0,.126,.024,.144)
 });
 return {d,thigh,shin,boot}
}
const upperL=.45,lowerL=.428;
function articulate({d,thigh,shin,boot},hip,cycle,speed,duck,side,forward){
 const p=(cycle+(d===-1?.5:0))%1,s=Math.max(0,2*p-1);
 const planted=p<.5,position=planted?4*p-1:Math.cos(s*PI);
 const roll=planted?0:Math.sin(PI*s);
 const toe=roll*(.53-.78*s)*speed;
 const foot=boot.position,origin=thigh.position;
 origin.set(.106*d,hip.y,hip.z+.016);
 // Shorten the lateral stride so the boots never cross while strafing.
 foot.set((.151+.032*duck)*d+position*.098*speed*side,.105+speed*roll*(.157-.035*duck),
   .119*d*(1-speed)+position*(.332-.094*duck)*speed*forward);
 boot.rotation.set(-toe*forward,-.124*d,0,'YXZ');
 // Place the knee on the intersection circle of the upper and lower leg spheres.
 const line=foot.clone().sub(origin),length=sat(line.length(),.04,upperL+lowerL-.0005);line.normalize();
 const pole=V(.147*d,0,-1);pole.addScaledVector(line,-pole.dot(line)).normalize();
 const along=(length*length+upperL*upperL-lowerL*lowerL)/(2*length);
 const knee=shin.position.copy(origin).addScaledVector(line,along).addScaledVector(pole,Math.sqrt(Math.max(0,upperL**2-along**2)));
 thigh.quaternion.setFromUnitVectors(down,knee.clone().sub(origin).normalize());
 shin.quaternion.setFromUnitVectors(down,foot.clone().sub(knee).normalize())
}
export function soldier(role='player'){
 const root=new T.Group(), trunk=new T.Group();root.name='infantry-'+role;root.add(trunk);
 const fox=role==='fox';
 if(fox)foxBody(trunk);else body(trunk,role);
 const {helm,tail}=fox?foxHead(trunk):{helm:head(trunk,role)},rifle=arms(trunk,role);
 const pistol=arms(trunk,role,true);pistol.visible=false;
 const legs=[makeLeg(root,-1,role),makeLeg(root,1,role)];
 if(fox){
  for(const leg of legs){
   leg.thigh.scale.set(.898,1,.935);leg.shin.scale.set(.89,1,.91);leg.boot.scale.set(.921,1,.937)
  }
  root.scale.setScalar(.977)
 }
 let prev=-1,cycle=0,walk=0,duck=0,side=0,forward=1;
 function update(time,speed=0,crouch=false){
  const first=prev===-1||time<prev,dt=first?0:sat(time-prev,0,.16);prev=time;
  const pace=sat(Math.abs(speed),0,1);
  walk=first?pace:walk+(pace-walk)*(1-Math.exp(-dt*15));
  duck=first?+!!crouch:duck+(+!!crouch-duck)*(1-Math.exp(-dt*12));
  cycle=(cycle+dt*(1.08+walk*.64-.53*duck))%1;
  const phase=2*PI*cycle, step=Math.sin(phase),shift=Math.cos(phase);
  const breath=.004*Math.sin(2.6*time);
  trunk.position.set(0,.923-.245*duck+walk*(-.058+.034*step*step)+breath,.115*duck);
  trunk.rotation.set(-.215*duck-.139*walk+.013*Math.sin(phase*2)*walk,-.091*shift*walk,.037*step*walk);
  if(fox){
   helm.position.set(.004,.704+breath,-.092-.016*duck);
   helm.rotation.set(.162*duck+.113*walk-.025+.019*Math.sin(phase*2)*walk,
     .036+.079*shift*walk+(.177*Math.sin(time*.86)+.084*Math.sin(time*1.72))*(1-walk),-.034+.024*Math.sin(time*1.23));
   tail.rotation.set(-.053-.237*walk+.095*Math.sin(phase*2-.5)*walk+.031*Math.sin(time*2.6-.41),
     -.34*helm.rotation.y+.056*Math.sin(phase-.9)*walk,.079*Math.sin(time*1.91)+.282*Math.sin(phase-.61)*walk)
  }else{
   helm.position.set(.047,.708+breath,-.165-.016*duck);
   helm.rotation.set(.16*duck+.10*walk-.036+.029*Math.sin(phase*2)*walk,.077+.082*shift*walk+.073*Math.sin(time*.95)*(1-walk),-.055)
  }
  pistol.rotation.x=rifle.rotation.x=-.024*walk+duck*.094+.0035*Math.sin(time*2.6);
  const a=self.steady?self.heading:0,k=first?1:1-Math.exp(-dt*12);
  side+=(Math.sin(a)-side)*k;forward+=(Math.cos(a)-forward)*k;
  for(let leg of legs)articulate(leg,trunk.position,cycle,walk,duck,side,forward)
 }
 const self={root,update,steady:false,heading:0,equip(name){pistol.visible=name==='pistol';rifle.visible=!pistol.visible}};
 update(0,0,false);prev=-1;
 return self
}
export function drone(){
 const root=new T.Group(),rotors=[];
 root.name='FPV quad';
 part('quad-frame',root,({box,soft,oval,tube})=>{
  for(let i of [-1,1])for(let j of [-1,1]){
   let x=i*.154,z=j*.141;
   // Laminated arm, woven surface, motor leads and exposed winding.
   const angle=Math.atan2(-z,x);
   box(black,x/2,-.009,z/2,.21,.012,.033,[0,angle,0]);
   for(let k=5;k<15;k++){
    const t=k/16;
    box(k%2?0x303638:0x24292d,x*t,-.0028,z*t,.006,.0006,.03,[0,angle+.32,0]);
   }
   for(const h of [-1,1])tube(coal,[0,.002,h*.006],[x,.002,z+h*.006],.0025);
   for(let k=0;k<12;k++){
    const u=x+.019*Math.cos(k*PI/6),v=z+.019*Math.sin(k*PI/6);
    tube(0xb86737,[u,.005,v],[u,.014,v],.0024,.002,5);
   }
   tube(0x883729,[0,.003,0],[x,.003,z],.004,.003,6);
   tube(black,[x,-.016,z],[x,.006,z],.025,.024,12);
   tube(bronze,[x,.003,z],[x,.015,z],.019,.019,12);
   tube(metal,[x,.015,z],[x,.031,z],.019,.017,12);
   tube(black,[x,.029,z],[x,.045,z],.009,.008,8);

  }
  tube(olive,[0,-.077,-.077],[0,-.077,.072],.038,.038,16);
  tube(0x756440,[0,-.077,-.106],[0,-.077,-.077],.009,.038,16);
  for(const z of [-.046,.044])tube(coal,[0,-.077,z],[0,-.077,z+.011],.04,.04,16);
  for(const i of [-1,1]){
   const c=i<0?coal:0xab3825;
   tube(c,[i*.015,.05,.074],[i*.035,.047,.118],.004);
   tube(c,[i*.035,.047,.118],[i*.052,0,.063],.004);
  }
  soft(black,0,-.004,0,.116,.064,.208);
  soft(0xfbb424,0,.043,0,.091,.065,.157,undefined,2);
  for(const z of [-.045,.044]){
   box(coal,0,.052,z,.094,.054,.022);
   box(metal,0,.079,z,.051,.005,.017)
  }
  box(0x353a41,0,.078,0,.068,.005,.043);
  for(let j=0;j<4;j++)box(0xe4ddbb,0,.081,-.014+j*.009,.046,.001,.004,undefined,2);
  tube(coal,[0,-.005,-.089],[0,-.005,-.143],.035,.032,10);
  tube(0x284152,[0,-.005,-.144],[0,-.005,-.145],.026,.027,12,2);
  tube(black,[0,.008,.094],[0,.104,.179],.006,.005);
  soft(black,0,.104,.179,.033,.032,.036);
  box(0xf43715,0,-.01,.108,.086,.013,.016,undefined,2)
 });
 let lens=cache.get('quad-lens');
 if(!lens){
  lens=new T.Mesh(new T.SphereGeometry(.021,20,12),
   new T.MeshStandardMaterial({color:0x30516b,roughness:.08,metalness:.45}));
  lens.scale.z=.31;
  lens.position.set(0,-.005,-.145);
  cache.set('quad-lens',lens);
 }
 root.add(lens.clone());
 // Rotor pivots belong to each instance, independent of the cached frame.
 for(let i of [-1,1])for(let j of [-1,1]){
   const x=i*.154,z=j*.141;
   const rotor=part('propeller',root,({tube,oval,box})=>{
    tube(coal,[0,-.003,0],[0,.007,0],.014,.011,10);
    for(let i=0;i<3;i++){
     let a=2*PI*i/3;oval(0x464c51,.052*Math.cos(a),0,.052*Math.sin(a),.105,.004,.022,[0,-a,.012]);
     box(0xc9bb91,.094*Math.cos(a),0,.094*Math.sin(a),.007,.004,.012,[0,-a,0])
    }
   });
   rotor.position.set(x,.04,z);rotors.push({rotor,s:i*j})
 }
 let mat=cache.get('prop-blur');
 if(!mat){
  mat=new T.MeshBasicMaterial({transparent:true,opacity:.135,color:0xbbc5c6,side:T.DoubleSide,depthWrite:false,forceSinglePass:true});
  cache.set('prop-blur',mat)
 }
 let disks=cache.get('disks');
 if(!disks){
  let positions=[];
  for(const {rotor} of rotors){
   const {x,y,z}=rotor.position;
   for(let k=0;k<32;k++){
    const a=PI*2*k/32,b=PI*2*(k+1)/32;
    positions.push(x,y,z,x+.105*Math.cos(a),y,z+.105*Math.sin(a),x+.105*Math.cos(b),y,z+.105*Math.sin(b))
   }
  }
  disks=new T.BufferGeometry();disks.setAttribute('position',new T.Float32BufferAttribute(positions,3));cache.set('disks',disks)
 }
 const blur=new T.Mesh(disks,mat);
 const led=new T.Mesh(new T.SphereGeometry(.021,8,6),new T.MeshBasicMaterial({color:0xff2318,toneMapped:false}));
 led.position.set(.042,.012,-.143);led.visible=false;
 root.add(blur,led);
 return {root,update(time,landed=false){
   led.visible=landed&&time%1.6<.27;
   blur.visible=!landed;
   if(!landed)for(const {rotor,s} of rotors)rotor.rotation.y=time*93*s
 },led}
}
