import * as T from './three.js';

// Every crown has woody branching and folded, cut-out leaf clusters. Fronds do
// not face the camera, so their parallax is preserved in both ground and FPV view.
export function populate(scene,plant,trees,grass){
  const mobile=globalThis.matchMedia?.('(pointer:coarse)').matches;
  let seed=1874729;
  const r=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const TAU=Math.PI*2,cos=Math.cos,sin=Math.sin;
  const v=(x,y,z)=>new T.Vector3(x,y,z);
  const step=(p,a,l,h)=>v(p.x+l*cos(a),p.y+h,p.z+l*sin(a));
  const map=new T.Texture(plant);
  map.needsUpdate=true;map.anisotropy=4;map.colorSpace=T.SRGBColorSpace;
  const frond=new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide,alphaTest:.4});
  const c=document.createElement('canvas');c.width=128;c.height=256;
  const g=c.getContext('2d');g.fillStyle='#cecac0';g.fillRect(0,0,128,256);
  for(let i=0;i<2200;i++){
    g.fillStyle=r()<.45?'#3f372521':'#fffad631';g.fillRect(r()*128,r()*256,r()*3,2+r()*22);
  }
  for(let i=0;i<230;i++){
    const x=r()*128,y=r()*256,w=2+r()**3*25;
    g.fillStyle=r()>.5?'#453e359f':'#2e2b27b0';
    for(let j=0;j<3;j++)g.fillRect(x+r()*4,y+1.6*r(),w*(.56+.44*r()),.6+r()*2);
  }
  const bark=new T.CanvasTexture(c);bark.wrapS=bark.wrapT=T.RepeatWrapping;
  bark.colorSpace=T.SRGBColorSpace;
  const wood=new T.MeshLambertMaterial({map:bark,vertexColors:true,side:T.DoubleSide});
  const buckets=new Map(),result=[];
  let id=0;
  function chunk(x,z,type,crown){
    const i=Math.floor(x/20),j=Math.floor(z/20),key=crown?'near'+(id++):i+':'+j+':'+type;
    if(!buckets.has(key))buckets.set(key,{
      x:crown?x:20*i+10,z:crown?z:20*j+10,p:[],n:[],uv:[],rgb:[],idx:[],type,crown
    });
    return buckets.get(key);
  }
  function vert(q,p,n,u,w,col,light){
    q.p.push(p.x-q.x,p.y,p.z-q.z);q.n.push(n.x,n.y,n.z);
    q.uv.push(u,w);q.rgb.push(col.r*light,col.g*light,col.b*light);
  }
  function limb(q,a,b,w,W,k,col,base=1,fade=.87){
    const axis=b.clone().sub(a),h=axis.length();axis.normalize();
    const u=v(axis.y,-axis.x,0);if(u.lengthSq()<.0001)u.set(0,1,0);u.normalize();
    const v1=new T.Vector3().crossVectors(axis,u);
    const start=q.p.length/3,off=r();
    for(let i=0;i<=k;i++){
      const n=u.clone().multiplyScalar(cos(i*TAU/k)).addScaledVector(v1,sin(i*TAU/k));
      vert(q,a.clone().addScaledVector(n,w),n,i/k,off,col,base);
      vert(q,b.clone().addScaledVector(n,W),n,i/k,off+h*.44,col,fade);
      if(i<k){const j=start+i*2;q.idx.push(j,j+2,j+3,j,j+3,j+1)}
    }
  }
  function tuft(q,o,a,width,up,reach,type,col,tone,flat=false){
    // Bottom centre coincides with the twig endpoint. A gentle longitudinal
    // fold breaks up the hard edge visible from overhead or at grazing angles.
    const left=type%2*.5+.005,bot=type<2?.505:.005,du=.49,dv=.49;
    const spin=r()<.5?1:-1,start=q.p.length/3;
    const spread=v(-sin(a),0,cos(a)),forward=v(cos(a),0,sin(a));
    const bend=(r()-.5)*.24*width,tilt=(r()-.5)*up*.23;
    const n0=flat?2:3;
    for(let i=0;i<n0;i++){
      const t=i/(n0-1),s=i===1&&n0===3?1:0;
      const half=(t-.5)*width;
      const p=o.clone().addScaledVector(spread,half);
      const n=forward.clone().multiplyScalar(-.31).addScaledVector(spread,(t-.5)*.9);
      n.y=.94;n.normalize();
      p.y+=Math.abs(t-.5)*up*.14;
      const end=p.clone().addScaledVector(forward,reach*(.92+.19*s)).addScaledVector(spread,bend);
      end.y=o.y+up*(.94+.06*s)+tilt*(t-.5);
      const U=left+du*(spin>0?t:1-t);
      vert(q,p,n,U,bot,col,tone*(type===3?.55:.88));
      vert(q,end,n,U,bot+dv,col,tone*(s?1.13:1.04));
      if(i>0){
        const j=start+i*2;
        q.idx.push(j-2,j,j+1,j-2,j+1,j-1);
      }
    }
  }
  function tint(){
    const light=.94+.13*r();
    return new T.Color().setRGB(light,light,light);
  }
  let ordinal=0;
  for(const tree of trees){
    let {x,z,h,type}=tree;type=type??0;const shade=tint(),phase=r()*TAU;
    if(h<4.7){
      const f=chunk(x,z,'shrub'),p=v(x,-.067,z);
      for(let j=0;j<6;j++){
        const a=phase+j*2.399;
        tuft(f,step(p,a,h*r()*.19,0),a,h*(.52+r()*.51),h*(.35+r()*.57),h*(.17+r()*.53),type,shade,.87+.23*r(),j%2===0);
      }
      tuft(f,p,phase,h*.63,h*.91,-h*.19,type,shade,.97);continue
    }
    const trunk=chunk(x,z,'bark');
    const near=Math.max(Math.abs(x),Math.abs(z))<=54;
    // Keep leaf loss identical across detail levels and collision heights unchanged.
    const loss=(ordinal++*37+19)%100,bare=loss<18,leaf=loss<48?2:type%2;
    const crown=bare?null:chunk(x,z,'tree',near?{x,z,h}:null);
    type=type%2;
    h*=.83+.34*r();
    const col=new T.Color(type===1?0x6a5948:type===0?0xe8e3d8:0xb6b0a3);
    const twig=new T.Color(type===1?0x665342:0x938472);
    const wide=(type===1?.021:.014)*h*(.90+r()*.2),bottom=h*(.265+r()*.075);
    const tall=h-bottom,rad=(type===1?.285:.146)*h*(.82+r()*.32),p=v(x,-.15,z);
    const base=step(p,phase,.23*wide,wide*3+.16);
    const mid=step(base,phase,h*(.01+.059*r()),bottom-base.y);
    const high=step(mid,phase+.87,h*(.013+.038*r()),tall*.48);
    const top=step(high,phase-.85,h*.018,tall*.27);
    // The perimeter is seen mostly as a silhouette. Keep solid trunks and
    // overlapping leaf planes, skip small roots and secondary twigs on touch.
    if(mobile&&!near){
      limb(trunk,p,mid,wide*1.25,wide*.74,5,col,.28,.96);
      limb(trunk,mid,top,wide*.74,.018,4,twig);
      for(let j=0;j<6;j++){
        const a=phase+j*2.39996,level=j/6;
        const src=mid.clone().lerp(top,level*.92);
        const span=rad*(.56+.51*r())*(1-.64*level);
        const tip=step(src,a,span,tall*(.05+.1*r()));
        limb(trunk,src,tip,wide*.31,.009,3,twig);
        if(bare){
          limb(trunk,tip,step(tip,a+.58,span*.36,tall*.09),.021,.003,3,twig);
          continue
        }
        const drop=!type&&j%3===0;
        tuft(crown,tip,a,rad*(.78+.68*r()-.39*level),drop?-tall*.17:Math.min(h-tip.y,tall*(.24+.24*r())),span*.45,leaf,shade,.93+.15*r());
      }
      continue
    }
    limb(trunk,p,base,wide*1.5,wide*1.08,8,col,.18,.48);
    limb(trunk,base,mid,wide*1.08,wide*.74,8,col,.58,.97);
    limb(trunk,mid,high,wide*.74,wide*.39,7,col,1,.82);
    limb(trunk,high,top,wide*.39,.018,6,twig,.93,.81);
    for(let i=0;i<4;i++){
      const a=phase+i*1.58;
      limb(trunk,step(p,a,wide*2.6,.131),base,.035,wide*.64,3,col,.18,.58)
    }
    for(let i=0;i<10;i++){
      const level=i/10,az=phase+2.39996*i+r()*.38;
      const len=rad*(.66+.48*r())*(1-.66*level);
      const src=i<7?mid.clone().lerp(high,i/7):high.clone().lerp(top,(i-7)/3);
      if(i<5)src.y-=.28*(1-i/5);
      const knee=step(src,az+.29,len*.42,.36+tall*(.05+.054*r()));
      const tip=step(knee,az-.12,len*.38,tall*(.04+r()*.075));
      const off=step(knee,az+.98,len*.27,tall*.093);
      limb(trunk,src,knee,wide*(.34-.18*level),wide*.142,4,twig);
      limb(trunk,knee,tip,wide*.15,.009,3,twig,.81,.62);
      limb(trunk,knee,off,wide*.126,.006,3,twig,.78,.62);
      if(bare)continue;
      for(let j=0;j<3;j++){
        const a=az+(j===0?.97:j===1?-.7:.17),at=j===0?off:j===1?knee:tip;
        const u=!type&&j===2?-tall*(.12+.13*r()):Math.min(Math.max(.17,h-at.y),tall*(.14+.24*r()));
        const reach=rad*(j===1?.38:.66)*(.76+.3*r())*(1-.65*level);
        const lum=.87+.14*level+.14*r();
        tuft(crown,at,a,rad*(.56+r()*.54)*(1-.35*level),u,reach,leaf,shade,lum);
      }
    }
    if(bare)continue;
    for(let j=0;j<4;j++){
      const a=phase+j*2.399;
      const pivot=step(mid,a,.09*rad,tall*(.01+j*.13));
      tuft(crown,pivot,a,rad*(.74+.34*r()),tall*(.26+.16*r()),rad*(.66+.26*r()),leaf,shade,.93+.14*r());
    }
    for(let j=0;j<4;j++){
      const az=phase+j*1.57;
      tuft(crown,top,az,rad*(.76+.22*r()),h-top.y,rad*(.18+.27*r()),leaf,shade,.92+r()*.24);
    }
  }
  for(const {x,z,h} of grass){
    const f=chunk(x,z,'grass'),p=v(x,-.04,z),az=TAU*r(),level=.67+.31*r();
    const col=new T.Color().setRGB(.97,.80+r()*.2,.75+r()*.19);
    for(let i=0;i<(mobile?1:3);i++){
      const a=az+(mobile?1.57:2.095)*i;
      tuft(f,step(p,a,h*r()*.61,0),a,h*(1.1+r()*.91),h*(.52+r()*.57),h*(.12+.28*r()),3,col,level,true);
    }
  }
  for(const q of buckets.values()){
    const b=new T.BufferGeometry();
    for(const [attr,arr,sz] of [['position',q.p,3],['color',q.rgb,3],['normal',q.n,3],['uv',q.uv,2]])
      b.setAttribute(attr,new T.Float32BufferAttribute(arr,sz));
    b.setIndex(q.idx);b.computeBoundingSphere();
    const o=new T.Mesh(b,q.type==='bark'?wood:frond);
    o.position.set(q.x,0,q.z);o.castShadow=o.receiveShadow=true;o.name=q.type;
    if(q.type!=='bark')o.userData.leaves=true;
    if(q.crown)o.userData.crown=q.crown;
    if(mobile&&q.type==='shrub')o.castShadow=false;
    if(q.type==='grass'){o.userData.range=51;o.castShadow=false}
    scene.add(o);result.push(o)
  }
  return result;
}
