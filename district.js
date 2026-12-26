// One shared atlas for the panel houses, the garage row.
import * as T from './three.js';
import {mergeGeometries} from './utils.js';

function facadeAtlas(images){
 // Drawn twice as fine as the coordinates below say, so a window is sharp from a few steps away.
 const fine=globalThis.matchMedia?.('(pointer:coarse)').matches?1:2;
 const c=document.createElement('canvas');c.width=c.height=1024*fine;
 const g=c.getContext('2d');g.scale(fine,fine);
 // Green is roughness, blue is metalness: glass mirrors the sky, everything else is dull.
 const shine=document.createElement('canvas');shine.width=shine.height=1024;
 const sg=shine.getContext('2d');sg.fillStyle='#00e400';sg.fillRect(0,0,1024,1024);
 let seed=87;
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 function rect(x,y,w,h,color){g.fillStyle=color;g.fillRect(x,y,w,h)}
 g.drawImage(images.panel,0,0,768,640);
 g.drawImage(images.panel,768,0,256,640);
 function stains(x,y,w,h){
  const wash=g.createLinearGradient(0,y,0,y+h);
  wash.addColorStop(0,'#241e17a0');wash.addColorStop(1,'#241e1700');
  for(let n=0;n<w/3;n++)rect(x+rnd()*(w-5),y,1+rnd()*4,h*rnd(),wash)
 }
 // One window: a deep opening, glass with the sky in it, curtains, a double frame with a small upper sash.
 let glassSeed=4111;
 const luck=()=>((glassSeed=Math.imul(glassSeed,1664525)+1013904223>>>0)/4294967296);
 function pane(l,t,w,h,n){
  const cut=l+w*(n%2?.36:.64),state=luck();
  rect(l-6,t-6,w+12,h+11,'#bdb8a8');rect(l-6,t-6,w+12,1.5,'#e6e2d3');rect(l-6,t+h+3,w+12,2,'#77715f');
  rect(l-2.5,t-2.5,w+5,h+5,'#23241f');
  const glass=g.createLinearGradient(0,t,0,t+h);
  glass.addColorStop(0,'#74868f');glass.addColorStop(.45,'#4a575e');glass.addColorStop(1,'#272e32');
  g.fillStyle=glass;g.fillRect(l,t,w,h);
  sg.fillStyle='#001cb8';sg.fillRect(l,t,w,h);
  if(state<.62){
   // curtains hang behind the glass, in folds
   const tone=['#a99b84','#8d8f86','#9c8069','#b3ad9b'][n%4],wide=w*(.16+luck()*.2);
   for(const [from,width] of state<.2?[[l,w]]:[[l,wide],[l+w-wide,wide]]){
    g.globalAlpha=.8;rect(from,t+2,width,h-2,tone);g.globalAlpha=1;
    for(let k=0;k<width;k+=3)rect(from+k,t+2,1.2,h-2,k%2?'#1d1a1645':'#1d1a1630');
    sg.fillStyle='#003a70';sg.fillRect(from,t,width,h)
   }
  }else if(state>.93){
   // boarded up
   for(let k=0;k<6;k++){g.drawImage(images.wood,0,k*90,900,120,l-1,t+k*h/6,w+2,h/6-.8);rect(l-1,t+(k+1)*h/6-1.4,w+2,1.4,'#17130f')}
   sg.fillStyle='#00d800';sg.fillRect(l,t,w,h);return
  }else if(state>.86){
   // a broken pane: a dark room and splinters along the frame
   rect(l,t,w,h,'#14161680');g.fillStyle='#0d0f0f';g.beginPath();
   for(const [u,v] of [[.1,.3],[.24,.12],[.33,.4],[.5,.2],[.58,.5],[.46,.62],[.5,.9],[.28,.74],[.12,.86]])g.lineTo(l+u*w,t+v*h);
   g.fill();sg.fillStyle='#00f000';sg.fillRect(l+w*.12,t+h*.2,w*.4,h*.6)
  }
  // a slanting strip of bright sky
  g.fillStyle='#dfe9ee2e';g.beginPath();g.moveTo(l+w*.1,t+h);g.lineTo(l+w*.42,t);g.lineTo(l+w*.62,t);g.lineTo(l+w*.3,t+h);g.fill();
  const shade=g.createLinearGradient(0,t,0,t+13);shade.addColorStop(0,'#0b0c0cd8');shade.addColorStop(1,'#0b0c0c00');
  g.fillStyle=shade;g.fillRect(l,t,w,13);rect(l,t,2.5,h,'#0b0c0c70');
  const bar=(x,y,W,H)=>{rect(x+1,y+1,W,H,'#11131190');rect(x,y,W,H,'#d3cfbf');rect(x,y,Math.min(W,1),H,'#f1eee0');sg.fillStyle='#00b400';sg.fillRect(x,y,W,H)};
  bar(l,t,w,2.4);bar(l,t+h-2.4,w,2.4);bar(l,t,2.4,h);bar(l+w-2.4,t,2.4,h);bar(cut-1.8,t,3.6,h);
  if(n%2)bar(l,t+h*.3,cut-l,2.6);else bar(cut,t+h*.3,l+w-cut,2.6)
 }
 for(let i=0;i<8;i++)for(let j=0;j<5;j++){
  const x=i*128,y=j*128;
  rect(x,y,128,2,'#26262399');rect(x,y,2,128,'#26262399');
  if(!j)stains(x,y,128,48);

  if(j===4)rect(x,y+104,128,24,'#312a2199');
  if(i>=6)continue;
  const w=i===2?46:68,l=x+(128-w)/2;
  pane(l,y+27,w,61,i*5+j);
  stains(l-7,y+95,w+15,32);
 }
 for(let i=0;i<4;i++){
  const x=i*256;
  for(let j=0;j<3;j++)for(let k=0;k<3;k++)g.drawImage(images.brick,x+k*90,648+j*99,90,99);
  rect(x+13,662,230,218,'#251f1b');
  g.drawImage(images.gate,x+17,668,222,212);
  sg.fillStyle='#009038';sg.fillRect(x+17,668,222,212);
  rect(x+17,668,222,212,['#53696a55','#78473566','#62695844','#40556977'][i]);
  stains(x+17,668,222,58);
  rect(x+127,666,3,214,'#181917');
  for(let j=0;j<165;j++)rect(x+17+rnd()*218,878,rnd()*5,-(rnd()**2)*43,'#692d1770');
  for(let d of [29,99,168])for(let u of [16,222])rect(x+u,668+d,17,5,'#342f28');
  rect(x+122,785,15,12,'#c5985e');
  g.font='bold 25px sans-serif';g.fillStyle='#ded9be';g.fillText(String(i+17),x+172,708);
 }
 rect(0,900,570,110,'#215069');rect(4,904,562,102,'#ebdfbd');rect(8,908,554,94,'#235470');
 g.fillStyle='#f6ead1';g.font='bold 73px sans-serif';g.textAlign='center';g.fillText('СОСНОВКА',285,980);
 for(let i=0;i<36000;i++){
  const x=rnd()*1024,y=rnd()*1024;
  rect(x,y,1+rnd()*3,1+rnd()**5*23,rnd()>.5?'#251d1320':'#fffdea19');
 }
 rect(970,970,50,50,'white');
 const out=document.createElement('canvas');
 out.width=out.height=globalThis.matchMedia?.('(pointer:coarse)').matches?512:2048;
 out.getContext('2d').drawImage(c,0,0,out.width,out.height);
 const map=new T.CanvasTexture(out);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
 const mat=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.84});
 if(images['panel-nor']){
  mat.roughnessMap=mat.metalnessMap=new T.CanvasTexture(shine);mat.roughness=mat.metalness=1;mat.roughnessMap.anisotropy=8;
  const atlas=document.createElement('canvas');atlas.width=atlas.height=1024;
  const ctx=atlas.getContext('2d');
  ctx.fillStyle='#8080ff';ctx.fillRect(0,0,1024,1024);
  ctx.drawImage(images['panel-nor'],0,0,768,640);
  ctx.drawImage(images['panel-nor'],768,0,256,640);
  for(let x=0;x<1024;x+=256){
   for(let j=0;j<3;j++)for(let k=0;k<3;k++)ctx.drawImage(images['brick-nor'],x+k*90,648+j*99,90,99);
   ctx.drawImage(images['gate-nor'],x+17,668,222,212)
  }
  // glass is flat
  for(let i=0;i<6;i++)for(let j=0;j<5;j++){const w=i===2?46:68;ctx.fillRect(i*128+(128-w)/2-3,j*128+24,w+6,67)}
  mat.normalMap=new T.CanvasTexture(atlas);mat.normalMap.anisotropy=8;
  mat.normalScale.setScalar(.55)
 }
 return mat;
}

function shelter(images,sign){
 const c=document.createElement('canvas');c.width=c.height=1024;
 const g=c.getContext('2d');
 let seed=25;
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 function rect(x,y,w,h,color){g.fillStyle=color;g.fillRect(x,y,w,h)}
 g.drawImage(images.panel,0,0,1024,512);
 g.drawImage(images.plaster,0,512,512,512);
 rect(0,512,512,512,'#245968ab');
 g.drawImage(images.tin,512,512,512,160);
 g.drawImage(images.wood,512,672,512,96);
 for(let i=0;i<850;i++){
  const x=rnd()*1024,y=x<512?512:0;
  rect(x,y,1+rnd()*6,120*rnd()**4,'#35221530');
  rect(x,512+y,2+rnd()*7,-138*rnd()**5,'#35221544');
  const a=512+rnd()*512,b=670-rnd()**4*100;
  rect(a,b,1+rnd()*8,-rnd()*18,'#8038168a');
  const u=rnd()*510,v=1020-rnd()**2*503;
  rect(u,v,rnd()*12,rnd()*6,'#ded1ad83');
  rect(u,v+4,rnd()*5,2,'#24272188')
 }
 // Grouted river and sun mural.
 rect(72,113,880,206,'#7b7160');
 for(let i=0;i<88;i++)for(let j=0;j<20;j++){
  const x=73+i*10,y=115+j*10;
  if(rnd()<.023)continue;
  const sun=(i-59)**2+(j-7)**2<32;
  const band=j-3*Math.sin(i*.14);
  const color=sun?'#db8439':band>15?'#215262':band>11?'#38858a':band>9?'#e4d39c':'#91b6b1';
  rect(x,y,9,9,color);rect(x,y,9,1,'#fff9');
  rect(x,y,9,9,rnd()<.51?'#ffedbc35':'#21171229')
 }
 g.drawImage(sign,0,sign.height*900/1024,sign.width*570/1024,sign.height*110/1024,512,768,512,100);
 for(let i=0;i<3;i++){
  const x=540+i*115;
  rect(x,882,102,131,i===1?'#cec39e':'#dfdccd');
  rect(x+9,891,84,11,'#484743');
  for(let j=0;j<12;j++)rect(x+9,911+j*6,39+rnd()*44,2,'#666057');
  for(let j=0;j<9;j++)rect(x+j*11,993,2,20,'#675d50')
 }
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
 const mat=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.85});
 if(images['panel-nor']){
  const n=document.createElement('canvas');n.width=n.height=1024;
  const ctx=n.getContext('2d'),src=g.getImageData(0,0,1024,1024).data;
  const pixels=ctx.createImageData(1024,1024),data=pixels.data;
  for(let i=0;i<data.length;i+=4){
   data[i]=128+((src[i-3]??128)-(src[i+5]??128))*.55;
   data[i+1]=128+((src[i+4097]??128)-(src[i-4095]??128))*.55;
   data[i+2]=245;data[i+3]=255
  }
  ctx.putImageData(pixels,0,0);
  mat.normalMap=new T.CanvasTexture(n);mat.normalScale.setScalar(.78)
 }
 return mat
}

export function district(images){
 const small=globalThis.matchMedia?.('(pointer:coarse)').matches;
 const mat=facadeAtlas(images);
 function make(name,build,material=mat){
  const parts=[];
  // Box sides follow Three.js order. Rectangles use top-left atlas coordinates.
  function box(x,y,z,w,h,d,tint,faces={},tilt=0){
   const bevel=material!==mat&&Math.min(w,h,d)>.06;
   const n=bevel?3:1,r=Math.min(.022,w*.14,h*.14,d*.14);
   const b=new T.BoxGeometry(w,h,d,n,n,n),uv=b.attributes.uv,color=new T.Color(tint);
   const pos=b.attributes.position;
   const edge=(q,size)=>Math.sign(q)*(size/2-(Math.abs(q)<size*.33?r:0));
   const remap=(q,size)=>q<.1||q>.9?q:q<.5?r/size:1-r/size;
   const rgb=new Float32Array(uv.count*3);
   for(let i=0;i<uv.count;i++){
    const face=Math.floor(i/((n+1)**2)),tex=faces[face];
    if(bevel){
     const a=pos.getX(i),b=pos.getY(i),c=pos.getZ(i);
     const k=Number(Math.abs(a)>w*.33)+Number(Math.abs(b)>h*.33)+Number(Math.abs(c)>d*.33);
     const trim=(v,size)=>edge(v,size)-Math.sign(v)*(Math.abs(v)>size*.33?r*(1-1/Math.sqrt(k)):0);
     pos.setXYZ(i,trim(a,w),trim(b,h),trim(c,d));
     uv.setXY(i,remap(uv.getX(i),face<2?d:w),remap(uv.getY(i),face===2||face===3?d:h))
    }
    const [u,v,s,t]=tex||faces.all||[782,133,223,289];
    uv.setXY(i,(u+s*uv.getX(i))/1024,1-(v+t*(1-uv.getY(i)))/1024);
    const shade=tex?1:face===3?.62:1;
    rgb.set(tex?[1,1,1]:[color.r*shade,color.g*shade,color.b*shade],i*3);
   }
   if(bevel)b.computeVertexNormals();
   b.setAttribute('color',new T.BufferAttribute(rgb,3));if(tilt)b.rotateZ(tilt);b.translate(x,y,z);parts.push(b)
  }
  function dish(x,y,z,s){
   const b=new T.SphereGeometry(.39,16,8,0,Math.PI*2,0,1.42);
   b.scale(1,.31,1);b.rotateX(-s*1.24);b.translate(x,y,z);
   const uv=b.attributes.uv;
   for(let i=0;i<uv.count;i++)uv.setXY(i,.97,.03);
   b.setAttribute('color',new T.BufferAttribute(new Float32Array(uv.count*3).fill(.52),3));parts.push(b)
  }
  build(box,dish);
  const mesh=new T.Mesh(mergeGeometries(parts),material);
  mesh.name=name;mesh.receiveShadow=mesh.castShadow=true;
  return mesh
 }
 const block=make('Пятиэтажка',(b,dish)=>{
  const side=[770,2,250,634],front=[2,2,764,634];
  b(0,7.15,0,20,14.3,9,0x948e80,{0:side,1:side,4:front,5:front});
  b(0,14.32,0,20.36,.25,9.37,0x635f55);
  b(-2,14.97,-.7,3.8,1.22,2.4,0xada798);
  b(-2,15.64,-.7,4,.14,2.6,0x504f4a);
  for(const s of [-1,1]){
   for(let k=1;k<5;k++)b(0,k*2.86,s*4.51,20,.044,.032,0x645f55);
   for(let k=1;k<6;k++)b((k-3)*3.333,7.14,s*4.51,.036,14.28,.032,0x726c61);
   // Frames and sills stand out of the wall and throw a shadow on the glass.
   for(let i=0;i<6;i++)for(let j=0;j<5;j++){
    if(i===2&&j===4)continue;
    const X=s*(i-2.5)*3.333,Y=14.3-(j+57.5/128)*2.86,W=i===2?1.3:1.87,H=1.4;
    b(X,Y-H/2-.05,s*4.59,W+.24,.05,.2,0xb5b0a0);
    if(small)continue;
    b(X,Y+H/2+.05,s*4.545,W+.16,.08,.09,0x9c9686);
    for(const e of [-1,1])b(X+e*(W/2+.04),Y,s*4.545,.08,H,.09,0xa7a191)
   }
   for(const y of [5.1,10.8]){
    b(7.21,y,s*4.78,.057,.065,.58,0x43433e);
    dish(7.21,y,s*5.11,s);
    b(7.21,y-.18,s*5.26,.033,.036,.46,0x393834)
   }
   const x=-1.67*s;
   b(x,1.09,s*4.54,1.72,2.18,.16,0x38413c);
   b(x,2.32,s*5,2.8,.18,1.5,0xa49d88);
   b(x,.12,s*5,2.7,.24,1.55,0x938776);
   for(const u of [-5,5])for(let k=1;k<=4;k++){
    const y=2.86*k+.6;
    b(u,y,s*5,2.92,.17,1.15,0x9d9587);
    b(u,y+1.05,s*5.53,2.94,.062,.086,0x443f38);
    for(let i=-6;i<=6;i++)b(u+i*.23,y+.81,s*5.53,.031,.48,.036,0x524f45);
    b(u,y+.34,s*5.53,2.92,.55,.1,k===3?0x657879:0xb1a389);
    for(const a of [-1,1])b(u+1.4*a,y+.55,s*5,.09,1,1,0x686459)
   }
  }
 });
 const glass=[27,26,74,64];
 const garages=make('Гаражный ряд',b=>{
  for(const s of [-1,1]){b(s*7.12,1.95,.2,.07,.86,1.3,0x8c8674,{[s>0?0:1]:glass});b(s*7.18,1.49,.2,.2,.06,1.5,0xa39d8c)}
  for(let i=0;i<4;i++){
   const x=(i-1.5)*3.55,y=2.78+(i%2)*.13;
   b(x,y/2,0,3.54,y,5.6,0x976a54,{4:[i*256+2,650,252,228]});
   b(x,y+.05,0,3.55,.14,5.97,0x5c5952);
   b(x,y-.07,2.87,3.54,.12,.19,0x403f3a);
   b(x+1.24,y+.28,-1.7,.16,.51,.16,0x625546);
   // a barred window at the back of each garage
   b(x,1.95,-2.82,1.3,.86,.07,0x8c8674,{5:glass});b(x,1.49,-2.88,1.5,.06,.2,0xa39d8c);
   for(let k=-3;k<=3;k++)b(x+k*.17,1.95,-2.9,.025,.8,.025,0x2f2d29);
  }
 });
 const stop=make('Остановка Сосновка',b=>{
  const slab={all:[12,10,940,85]},paint={all:[6,520,498,495]};
  const tin={all:[518,518,498,148]},wood={all:[518,679,498,80]};
  b(0,.1,0,4.6,.2,1.8,0xb5afa3,slab);
  b(0,1.42,-.75,4.5,2.57,.14,0xb6aea0,{...slab,4:[4,4,1016,504]});
  for(const x of [-2.18,2.18]){
   b(x,1.43,-.18,.16,2.58,1.25,0xffffff,paint);
   b(x,1.43,.451,.122,2.54,.022,0xb6c4bd,paint);
   for(let i=0;i<24;i++){
    const h=.12+.26*Math.cos(i*13)**4;
    b(x+Math.sign(x)*(.11+.07*Math.sin(i)),h/2,.5-i*.057,.018,h,.014,
      i%3?0x92944c:0x66783a,slab,.5*Math.sin(i*17))
   }
  }
  b(0,2.79,0,4.75,.2,2.1,0xac9379,tin);
  b(0,2.905,0,4.69,.035,2.04,0xcbbb9a,tin);
  b(0,2.72,1.08,3.24,.63,.1,0x466775,{...paint,4:[515,770,506,96]});
  for(let i=0;i<3;i++){
   b(0,.62,-.48+i*.16,3.48,.08,.14,0xb48865,wood);
   for(const x of [-1.4,1.4])b(x,.665,-.48+i*.16,.033,.012,.033,0x494237,tin);
   b(2.093,1.64+(i%2)*.08,-.42+i*.27,.018,.37,.247,0xffffff,{1:[542+i*115,884,98,127]})
  }
  for(const x of [-1.4,1.4])b(x,.4,-.33,.16,.42,.4,0x554f43,tin);
 },shelter(images,mat.map.image));
 return {block,garages,stop}
}
