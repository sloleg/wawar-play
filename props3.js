import * as T from './three.js';
const {cos,sin,PI,min,max,abs}=Math,turn=PI*2;
const colours=new Map(),types=new Map();
function seeded(i){return ()=>(i=(Math.imul(i,1664525)+1013904223)>>>0)/4294967296}
function material(name){
 if(types.has(name))return types.get(name);
 if(name==='lit'){
   let m=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});types.set(name,m);return m
 }
 const n=256,b=new Uint8Array(n*n*4),rand=seeded(45752),noise=Float32Array.from({length:65536},rand);
 function f(x,y,k){
  x*=k;y*=k;const a=Math.floor(x),b=Math.floor(y),b0=(b&(k-1))*256,b1=((b+1)&(k-1))*256;
  const a0=a&(k-1),a1=(a+1)&(k-1);x-=a;y-=b;
  return (1-y)*((1-x)*noise[b0+a0]+x*noise[b0+a1])+y*((1-x)*noise[b1+a0]+x*noise[b1+a1])
 }
 for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++){
   let x=i/n,y=j/n,r=rand(),mud=f(x,y,8)*.55+f(x,y,32)*.27+f(x,y,64)*.18,grain=(r-.5)*.24;
   let a=.826+grain+(mud-.42)*.49;
   if(name==='wood'){
     let wy=y+.055*f(x,y,4)+.007*f(x,y,32);
     a=.799+grain*.66+.139*sin(wy*turn*31)+.088*sin(wy*turn*73)+.08*(mud-.5);
     if((wy*65)%1<.044)a-=.244
   }else if(name==='sack'){
     a+=((i+j)%3===0?-.091:.045)+(sin(j*PI)*.035);
     if(j<53||j>212)a*=.93;
     if(abs(j-124)<2||abs(j-132)<2)a*=.73;
     if(abs(j-128)<2&&i%11<8)a=1;
     if((i===18||i===233)&&j%9<5)a*=.62;
   }else if(name==='steel'){a=.883+grain*.44+(mud-.5)*.16;if(r<.012)a*=.48}
   if(r>.985)a+=.18;
   let val=Math.min(255,255*a);
   b[k++]=val;b[k++]=val*.982;b[k++]=val*.952;b[k++]=255
 }
 const t=new T.DataTexture(b,n,n,T.RGBAFormat);
 t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;
 t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;t.needsUpdate=true;
 const m=new T.MeshStandardMaterial({map:t,vertexColors:true,metalness:name==='steel'?.47:0,roughness:name==='steel'?.52:.94,side:T.DoubleSide});
 m.userData.relief=name==='steel'?'tin':name==='wood'?'wood':'plaster';
 m.normalScale.setScalar(.32);
 types.set(name,m);return m
}
const green='#606850',dark='#262a27',hardware='#62685d',edge='#a4a493',seal='#141918',cloth='#63694a';
const v=(...p)=>new T.Vector3(...p);
function kit(){
 const bins={},rand=seeded(4784);
 let M=new T.Matrix4();
 function at(x,y,z,rx,ry,rz,run){
  const old=M;M=new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz,'YXZ')).setPosition(x,y,z).premultiply(M);
  run();M=old
 }
 function vertex(type,col,p,u,t,f=1){
  if(!colours.has(col))colours.set(col,new T.Color(col));
  const c=colours.get(col),b=bins[type]||(bins[type]={p:[],uv:[],rgb:[],ix:[]});
  const pt=v(...p).applyMatrix4(M);
  b.p.push(pt.x,pt.y,pt.z);b.uv.push(u,t);
  const a=(type==='lit'?1:.945+rand()*.1)*f;
  b.rgb.push(c.r*a,c.g*a,c.b*a);return b.p.length/3-1
 }
 function poly(type,ids){
  for(let i=2;i<ids.length;i++)bins[type].ix.push(ids[0],ids[i-1],ids[i])
 }
 function face(type,col,a,b,c,d,shade=1){
  let x=rand(),y=rand(),u=v(...b).distanceTo(v(...a)),w=v(...d).distanceTo(v(...a));
  poly(type,[vertex(type,col,a,x,y,shade),vertex(type,col,b,x+u,y,shade),vertex(type,col,c,x+u,y+w,shade),vertex(type,col,d,x,y+w,shade)])
 }
 function box(t,col,x,y,z,w,h,d){
  const a=x-w/2,b=x+w/2,l=z-d/2,r=z+d/2,lo=y-h/2,hi=y+h/2;
  const A=[a,lo,l],B=[b,lo,l],C=[b,lo,r],D=[a,lo,r],E=[a,hi,l],F=[b,hi,l],G=[b,hi,r],H=[a,hi,r];
  face(t,col,H,G,F,E,1.1);face(t,col,A,B,C,D,.62);
  face(t,col,B,A,E,F,.9);face(t,col,C,B,F,G,.86);face(t,col,D,C,G,H);face(t,col,A,D,H,E,.83)
 }
 function metal(...a){box('steel',...a)}
 function pipe(col,a,b,r=.012,n=6,sealed=false){
  const axis=v(...b).sub(v(...a)).normalize(),d=abs(axis.y)<.8?v(0,1,0):v(1,0,0),x=axis.clone().cross(d).normalize(),y=axis.clone().cross(x);
  const rings=[];
  for(const p of [a,b]){
   const ring=[];
   for(let j=0;j<n;j++){
    const q=v(...p).addScaledVector(x,r*cos(turn*j/n)).addScaledVector(y,r*sin(turn*j/n));
    ring.push(vertex('steel',col,q.toArray(),j/n,p===a?0:1))
   }
   rings.push(ring)
  }
  for(let j=0;j<n;j++){let i=(j+1)%n;poly('steel',[rings[0][j],rings[0][i],rings[1][i],rings[1][j]])}
  if(sealed){poly('steel',rings[0].reverse());poly('steel',rings[1])}
 }
 function wire(col,pts,r=.008,n=5){
  for(let i=1;i<pts.length;i++)pipe(col,pts[i-1],pts[i],r,n)
 }
 function build(name){
  const root=new T.Group();root.name=name;
  for(const [type,b] of Object.entries(bins)){
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));g.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));
   g.setAttribute('color',new T.Float32BufferAttribute(b.rgb,3));g.setIndex(b.ix);g.computeVertexNormals();g.computeBoundingSphere();
   const part=new T.Mesh(g,material(type));part.castShadow=type!=='lit';part.receiveShadow=true;part.name=name+'_'+type;root.add(part)
  }
  return root
 }
 return {at,poly,vertex,metal,pipe,wire,box,build,rand}
}
export function bags(n=6){
 const {poly,vertex,build,rand}=kit(),burlap=['#c2af8d','#b0a182','#b1a481','#c2b08d','#b8a787','#a99878','#a49a7d'];
 const count=min(8,max(1,Math.round(n/.79))),len=n/count;
 for(let layer=0;layer<4;layer++){
  const num=count+layer%2;
  let left=-n*.5;
  for(let k=0;k<num;k++){
    const right=k===num-1?n*.5:-n*.5+len*(k+1-layer%2*.5)+(rand()-.5)*.07;
    const c=burlap[Math.floor(rand()*burlap.length)],offset=(rand()-.5)*.026,skew=(rand()-.5)*.054,roll=(rand()-.5)*.023;
    const rings=[];
    for(const [u,w,h] of [[0,.78,.42],[.119,.956,.953],[.84,1,1],[1,.74,.54]]){
      const ids=[];
      let i=0;
      for(const [z,y] of [[-.91,-.73],[-.96,.41],[-.802,.839],[-.19,1],[.738,.9],[.982,.38],[.907,-.68],[.27,-1.02],[-.508,-.96]]){
        let X=left+(right-left)*u+(k&&u===0?-.012:u===1&&k!==num-1?.013:0);
        let Y=.117+layer*.231+y*.135*h+roll*z*.58+(rand()-.5)*.013;
        let Z=offset+.26*w*z+skew*(u-.5)+(rand()-.5)*.012;
        const ao=(.45+.55*h)*(y<0?.66:.83+y*.22)*(layer===0?.81:1);
        ids.push(vertex('sack',c,[X,max(0,Y),Z],u,.5+.453*z,ao));i++
      }
      rings.push(ids)
    }
    for(let i=0;i<rings.length-1;i++)for(let j=0;j<9;j++){
      const a=rings[i],b=rings[i+1],m=(j+1)%9;
      poly('sack',[a[j],a[m],b[m],b[j]])
    }
    poly('sack',rings[0].slice().reverse());poly('sack',rings[3]);
    left=right;
  }
 }
 return build('Sandbag parapet')
}
export function crate(){
 const {at,poly,vertex,metal,box,build,rand}=kit(),old=['#98794d','#91734e','#a58553','#9f8966','#92754c'];
 function wood(...a){box('wood',old[Math.floor(rand()*5)],...a)}
 function chest(w,d,h){
  box('wood','#574631',0,h*.5,0,w-.067,h-.082,d-.041);
  const planks=Math.ceil(d/.164);
  for(let i=0;i<planks;i++)wood(0,h-.047,-d*.5+(i+.5)*d/planks,w-.06,.049,d/planks-.004);
  for(const s of [-1,1]){
    for(let j=0;j<3;j++)wood(0,h*(.18+j*.32),s*(d*.5-.028),w-.042,h*.312,.029);
    wood(s*(w*.5-.024),h*.5,0,.038,h*.9,d-.044);
    for(const side of [-1,1]){
     const x=side*(w*.5-.109);
     box('wood','#aa8c61',x,h*.5,s*(d*.5-.01),.132,h-.018,.033);
     for(const i of [-1,1])metal(dark,x,h*.5+i*h*.322,s*d/2,.016,.02,.025);
     metal(hardware,side*w*.24,h*.5,s*(d*.5+.004),.044,h*.97,.013);
     metal(edge,side*w*.24,h*.56,s*(d*.5+.016),.056,.065,.016);
     metal(seal,side*w*.24,h*.56,s*(d*.5+.027),.028,.027,.008);
    }
    box('wood','#b09567',s*(w*.5-.109),h-.022,0,.131,.044,d+.004);
    box('wood','#655137',s*(w*.5-.109),.027,0,.131,.054,d+.004);
    metal(hardware,s*w*.24,h-.014,0,.045,.02,d+.008);
    metal(dark,s*(w*.5-.005),h*.54,0,.027,.075,.22);
    metal(edge,s*(w*.5+.012),h*.53,0,.017,.032,.18);
    // Faded stencilling on front boards.
    for(let k=0;k<6;k++)metal('#453f2d',-.057+k*.023,h*.55,s*(d*.5-.01),.015,.043,.013)
  }
 }
 for(const s of [-1,1])at(0,0,s*.298,0,0,0,()=>chest(1.552,.546,.54));
 at(-.333,.541,-.01,0,-.015,0,()=>chest(.849,1.093,.509));
 at(.445,.541,-.017,0,.012,0,()=>chest(.619,1.089,.509));
 // Folded tarp hanging over the rear and right edges.
 let last=[];
 for(let i=0;i<=18;i++){
  const ids=[],u=i/18;
  for(let j=0;j<=16;j++){
    const t=j/16,fall=max(0,(i-13)/5),back=max(0,(j-13)/3),wr=sin(u*32+t*1.5)+.57*sin(t*24-u*4);
    let x=-.219+.17*t+min(i/13,1)*(1-.17*t)+fall*.014*wr;
    let y=1.079+.014*wr-.45*fall*(1-.45*t)-.24*back+.029*fall*sin(t*23);
    let z=.36-.129*u-min(1,t*16/13)*(.913-.129*u)-.015*back*wr;
    ids.push(vertex('cloth',cloth,[x,y,z],u,t,.9+.09*wr-.21*back-.22*fall))
  }
  if(i)for(let k=0;k<16;k++)poly('cloth',[last[k],ids[k],ids[k+1],last[k+1]]);
  last=ids
 }
 return build('Field supplies')
}
export function radio(){
 const {at,metal,pipe,wire,box,build,rand}=kit();
 box('wood','#6d664b',0,.814,0,1.58,.067,.78);
 for(const s of [-1,1]){
  metal(hardware,s*.789,.812,0,.022,.077,.801);
  metal(hardware,0,.812,s*.391,1.578,.073,.018);
  metal(dark,0,.721,s*.287,1.487,.073,.051);
  for(const z of [-1,1]){
    pipe(hardware,[s*.681,.036,.347*z],[s*.654,.803,-.301*z],.025,8);
    pipe(seal,[s*.681,.027,.347*z],[s*.68,.105,.281*z],.036,8,true);
    pipe(hardware,[s*.654,.746,z*.321],[s*.278,.338,z*.002],.016);
  }
  pipe(edge,[s*.638,.414,0],[s*.703,.414,0],.048,8,true);
  metal(hardware,0,.102,s*.28,1.368,.037,.023);
 }
 // Reinforced transceiver case with rack ears and two tuning wheels.
 at(-.372,.856,.03,0,.079,0,()=>{
  metal(green,0,.154,0,.576,.286,.368);
  metal(dark,0,.155,.191,.557,.252,.024);
  for(let i of [-1,1]){
   metal(hardware,i*.293,.151,0,.028,.303,.384);
   wire(edge,[[i*.271,.046,.202],[i*.271,.046,.258],[i*.271,.247,.258],[i*.271,.247,.202]],.014);
   for(let j of [-1,1])metal(seal,i*.24,.013,j*.156,.057,.044,.052)
  }
  metal(seal,-.056,.199,.208,.281,.111,.011);
  box('lit','#8aba8b',-.056,.199,.217,.254,.093,.011);
  for(let i=0;i<10;i++){
   metal('#2d5145',-.158+i*.022,.216,.224,.015,.022,.004);
   metal('#335840',-.169+i*.022,.171+rand()*.014,.224,.018,.009,.004)
  }
  for(const x of [.171,-.161]){
   const h=x>0?.166:.078, r=x>0?.064:.036;
   pipe(hardware,[x,h,.206],[x,h,.237],r,16,true);
   pipe('#292d2e',[x,h,.238],[x,h,.257],r*.847,12,true);
   metal(edge,x,h+r*.44,.261,.008,r*.74,.006)
  }
  for(let i=0;i<3;i++)for(let j=0;j<2;j++)metal('#9a997e',-.055+i*.054,.063+j*.035,.214,.034,.022,.029);
  for(let j=0;j<14;j++)metal(seal,-.21+j*.032,.299,-.046,.016,.009,.175);
  box('lit','#fdaf3f',.199,.255,.213,.042,.016,.013)
 });
 // Weatherproof laptop, hinge, phosphor map and trackpad.
 at(.267,.848,.018,0,-.187,0,()=>{
  metal(hardware,0,.025,0,.528,.046,.397);
  metal(seal,0,.052,-.026,.482,.017,.19);
  for(let j=0;j<5;j++)for(let i=0;i<12;i++)
    metal('#434644',-.205+.0375*i,.065,-.098+.034*j,.032,.011,.029);
  metal('#353833',0,.052,.132,.156,.01,.097);
  pipe(green,[-.238,.066,-.166],[.238,.066,-.166],.022,10,true);
  at(0,.067,-.152,-.211,0,0,()=>{
    metal(hardware,0,.172,0,.525,.354,.034);
    metal(seal,0,.172,.022,.497,.315,.019);
    box('lit','#234043',0,.172,.035,.462,.282,.008);
    for(let i=0;i<9;i++)box('lit','#42605b',-.208+i*.052,.173,.04,.003,.278,.003);
    for(let i=0;i<5;i++)box('lit','#42605b',0,.077+i*.046,.04,.455,.004,.003);
    for(let i=0;i<8;i++)box('lit','#a6c6b7',-.17+i*.036,.101+.055*sin(i*.415),.043,.025,.007,.003);
    for(let i=0;i<4;i++)box('lit','#a6beb1',-.169,.257-.02*i,.043,.095,.006,.003);
    box('lit','#fbb059',.109,.165,.045,.02,.02,.005);
    box('lit','#a5d7d4',.147,.284,.045,.11,.015,.005)
  })
 });
 // Telescoping whip, case lead and strain relief.
 const ax=-.71,az=-.313;
 pipe(hardware,[ax,.7,az],[ax,1.242,az],.037,10,true);
 pipe(dark,[ax,1.18,az],[ax,2.16,az],.022,10);
 pipe('#8a8e8d',[ax,2.16,az],[ax,3.187,az],.012,8,true);
 for(let y of [1.207,1.284,2.093,2.151])pipe(seal,[ax,y,az],[ax,y+.03,az],y>2?.028:.041);
 wire(seal,[[ax,1.079,az],[-.65,.876,-.264],[-.506,.872,-.25],[-.431,.993,-.133]],.01);
 wire(seal,[[-.079,1.02,-.061],[-.021,.975,-.239],[.024,.87,-.279],[.223,.873,-.138]],.01);
 // Over-ear headset hanging from the right edge, spiral lead.
 const arc=[];
 for(let i=0;i<=13;i++){let a=PI*i/13;arc.push([.806-.058*sin(a),.728+.169*sin(a),.091+.13*cos(a)])}
 wire(dark,arc,.022,6);
 for(let s of [-1,1]){
  const z=.091+s*.103;
  pipe(green,[.829,.697,z],[.829,.697,z+s*.05],.084,12,true);
  pipe(seal,[.829,.697,z],[.829,.697,z-s*.043],.077,12,true)
 }
 wire(dark,[[.877,.683,.224],[.906,.685,.137],[.911,.662,.046],[.898,.662,-.024]],.006);
 const cord=[[.832,.657,-.054]];
 for(let i=0;i<=63;i++)cord.push([.837+.016*sin(i*.97),.619-i*.0052,-.05+.016*cos(i*.97)]);
 cord.push([.847,.236,-.083],[.723,.153,-.121],[.461,.224,-.327],[.147,.697,-.412],[-.116,.842,-.415],[-.257,.998,-.129]);
 wire(seal,cord,.005,4);
 return build('Portable radio and mast');
}
