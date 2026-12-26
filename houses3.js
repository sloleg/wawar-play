import * as T from './three.js';

// Rural buildings. All geometry is in metres. Only the local scene origin changes
// between copies; the mesh buffers and the generated materials are shared.
const PI=Math.PI, TAU=PI*2;
const mobile=globalThis.matchMedia?.('(pointer:coarse)').matches;
const materials=new Map(),templates=new Map();
function generator(seed){
  let x=seed;
  return ()=>((x=Math.imul(x,1664525)+1013904223>>>0)/4294967296);
}
function surface(which){
  if(materials.has(which))return materials.get(which);
  const p={vertexColors:true,side:T.DoubleSide,roughness:.88,metalness:0};
  if(which==='glass'){p.roughness=.29;p.metalness=.29}
  if(which==='iron'){p.roughness=.54;p.metalness=.36}
  if(which==='paint'){p.roughness=.68;p.metalness=.26}
  const m=new T.MeshStandardMaterial(p);// The landscape binds the decoded colour maps before the first frame.
  m.name=which==='glass'?'':'rural-'+({paint:'tin',iron:'tin'}[which]||which);
  materials.set(which,m);return m
}

function builder(seed){
  const r=generator(seed),root=new T.Group(),sections=new Map();
  let world=new T.Matrix4(),section,tint;
  const point=new T.Vector3(),rot=new T.Euler(),t=new T.Color();
  // Compose contiguous batches directly, with local UVs and vertex colour AO.
  function local(x,y,z,rx,ry,rz,fn){
    const old=world;
    const next=new T.Matrix4().makeRotationFromEuler(rot.set(rx,ry,rz,'YXZ'));
    next.setPosition(x,y,z);world=old.clone().multiply(next);
    fn();world=old;
  }
  function use(mat,col,k=1){
    if(!sections.has(mat))sections.set(mat,{p:[],uv:[],rgb:[],idx:[]});
    section=sections.get(mat);tint=t.set(col).multiplyScalar(k);
  }
  function vert(a,b,c,u,v,ao=1){
    point.set(a,b,c).applyMatrix4(world);
    section.p.push(point.x,point.y,point.z);section.uv.push(u,v);
    section.rgb.push(tint.r*ao,tint.g*ao,tint.b*ao);
  }
  function seq(n=4){
    const j=section.p.length/3-n;
    section.idx.push(j,j+1,j+2);
    if(n===4)section.idx.push(j,j+2,j+3);
  }
  function quad(a,b,c,d,s=1,h=1,v0=0,v1=h,shade=1,top=1,u=0){
    vert(...a,u,v0,shade);vert(...b,u+s,v0,shade);vert(...c,u+s,v1,top);vert(...d,u,v1,top);seq()
  }
  function box(mat,col,x,y,z,w,h,d,k=1,meters=2){
    meters=({brick:1.24,face:1.55,wood:.84})[mat]||meters;
    use(mat,col,k);
    const xa=x-w/2,xb=x+w/2,ya=y-h/2,yb=y+h/2,za=z-d/2,zb=z+d/2,
          X=w/meters,Y=h/meters,Z=d/meters,a=r(),b=r();
    const A=[xa,ya,za],B=[xb,ya,za],C=[xb,ya,zb],D=[xa,ya,zb];
    const E=[xa,yb,za],F=[xb,yb,za],G=[xb,yb,zb],H=[xa,yb,zb];
    const wall=['brick','face','plaster'].includes(mat),sh=wall?.63:.78;
    if(wall && h>.18 && Math.abs(zb)<.001){
      // Continuous courses across openings. Fade moisture away from sill and eaves.
      const band=Math.min(.14,h*.35),low=ya<.41?.35:.85;
      const strip=(y0,y1,f0,f1)=>quad([xa,y0,zb],[xb,y0,zb],[xb,y1,zb],[xa,y1,zb],
        X,Y,y0/meters,y1/meters,f0,f1,xa/meters);
      strip(ya,ya+band,low,1);
      strip(ya+band,yb-band,1,1);
      strip(yb-band,yb,1,.66);
      for(let i=0;i<w*3;i++){
        const x=xa+w*(i+.4)/(Math.ceil(w*3)+.2),l=Math.min(h*.78,.18+.39*Math.sin(x*71)**2);
        const dx=Math.min(.018+.044*Math.cos(x*31)**2,w*.09);
        vert(x-dx,yb,zb+.003,(x-dx)/meters,yb/meters,.41);
        vert(x,yb-l,zb+.003,x/meters,(yb-l)/meters,1);
        vert(x+dx,yb,zb+.003,(x+dx)/meters,yb/meters,.62);seq(3)
      }
    }else quad(D,C,G,H,X,Y,b,b+Y,sh,1,a);
    quad(B,A,E,F,X,Y,b,b+Y,sh,1,a);
    quad(A,D,H,E,Z,Y,b,b+Y,sh,1,a);
    quad(C,B,F,G,Z,Y,b,b+Y,sh,1,a);
    quad(E,H,G,F,Z,X,a,a+X,1,1,b);
    quad(D,A,B,C,Z,X,a,a+X,.52,.52,b);
  }
  function cyl(mat,col,x,y,z,r0,r1,h,segments=12,k=1,caps=true){
    use(mat,col,k);
    let len=PI*(r0+r1)/2/segments,hy=h/2;
    for(let i=0;i<segments;i++){
      const a=i/segments*TAU,b=(i+1)/segments*TAU;
      const c=Math.cos(a),s=Math.sin(a),C=Math.cos(b),S=Math.sin(b);
      const p=[x+r0*c,y-hy,z+r0*s],q=[x+r0*C,y-hy,z+r0*S],
            a1=[x+r1*c,y+hy,z+r1*s],b1=[x+r1*C,y+hy,z+r1*S];
      quad(q,p,a1,b1,len,h*.48,0,h*.48,.74,1,len*(segments-i));
      if(caps){
        vert(x,y+hy,z,.5,.5);vert(...b1,.5+C*.5,.5+S*.5);vert(...a1,.5+c*.5,.5+s*.5);seq(3);
        vert(x,y-hy,z,.5,.5,.56);vert(...p,.5+c*.5,.5+s*.5,.56);vert(...q,.5+C*.5,.5+S*.5,.56);seq(3);
      }
    }
  }
  function beam(mat,col,a,b,w,h,k=1){
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
    local(a[0]+x/2,a[1]+y/2,a[2]+z/2,0,-Math.atan2(z,x),Math.atan2(y,Math.hypot(x,z)),
      ()=>box(mat,col,0,0,0,Math.hypot(x,y,z),h,w,k));
  }
  // inside(x,y,z): what lies within the walls gets only the light that comes through the windows.
  function finish(inside){
    for(const [name,q] of sections){
      if(inside)for(let i=0;i<q.p.length;i+=3)if(inside(q.p[i],q.p[i+1],q.p[i+2]))for(let j=0;j<3;j++)q.rgb[i+j]*=.34;
      const geo=new T.BufferGeometry();
      for(const [attr,v,size] of [['position',q.p,3],['color',q.rgb,3],['uv',q.uv,2]])
        geo.setAttribute(attr,new T.Float32BufferAttribute(v,size));
      geo.setIndex(q.idx);geo.computeVertexNormals();geo.computeBoundingSphere();
      const mesh=new T.Mesh(geo,surface(name));
      mesh.receiveShadow=true;
      mesh.castShadow=!mobile||!(name==='iron'||name==='dirt');
      mesh.name=name;root.add(mesh)
    }
    return root;
  }
  return {r,box,cyl,beam,finish,local,vert,quad,use,seq}
}
function dwelling(isBarn,ruined){
  const b=builder(isBarn?655:ruined?3021:8712);
  const {r,box,cyl,beam,finish,local,vert,quad,use,seq}=b;
  const span=isBarn?16:11,depth=isBarn?9:8;
  const w=span-.56,d=depth-.65,eave=isBarn?4.04:3.34,ridge=isBarn?6.39:5.48;
  const pitch=Math.atan((ridge-eave)/(depth/2)),top=ridge-Math.tan(pitch)*(d/2)-.075;
  const masonry=isBarn?'brick':ruined?'face':'plaster',timber=0x594330,steel=0x49453f;
  const concrete=0x9d9585;
  const wood=(x,y,z,s,h,l,k=1)=>box('wood',0x907c66,x,y,z,s,h,l,k);
  function wall(len,front,side){
    const outside=.009,base=.40,wallDepth=.23;
    const barnDoor=isBarn&&side;
    let openings=barnDoor?[[0,3.8,'barn']]:
      isBarn?[-5.7,-2.05,2.1,5.75].map(x=>[x,1.52,'slit']):
      side?[[-1.71,1.18,'pane'],[1.52,1.18,'pane']]:
      front?[[-3.73,1.17,'pane'],[-1.57,1.17,'pane'],[.46,1.2,'door'],[3.08,ruined?2.54:1.26,ruined?'breach':'pane']]:
      [[-3.54,1.17,'pane'],[-.98,1.17,'pane'],[2.62,1.17,'pane']];
    const brick=(u,v,l,h,shade=1)=>{
      if(l<=.001||h<=.001)return;
      box(masonry,0xffffff,u+l*.5,v+h*.5,-wallDepth*.5,l,h,wallDepth,shade,2.34)
    };
    let edge=-len/2;
    for(const [x,width,kind] of openings){
      const a=x-width*.5,end=x+width*.5,gate=kind==='barn'||kind==='door';
      const lo=gate?base:kind==='slit'?2.04:kind==='breach'?.52:1.04;
      const hi=kind==='barn'?3.69:kind==='slit'?2.92:kind==='breach'?top:2.55;
      brick(edge,base,a-edge,top-base);
      brick(a,base,width,lo-base,.86);brick(a,hi,width,top-hi);
      edge=end;
      if(kind==='breach'){
        for(let i=0;i<20;i++){
          const side=i%2?1:-1;
          const extent=r()*.39+.06;
          local(x+side*(width/2-extent/2),.6+Math.floor(i*.5)*.298,-.117,r()*.12,r()*.11,r()*.07,()=>{
            box('brick',0xffffff,0,0,0,extent+.055,.294,.218,.76+r()*.33,1.98)
          })
        }
        for(let i=0;i<22;i++){
          local(a+r()*width,.54+r()*.18,-.072+r()*.13,r()*.64,r()*PI,r(),()=>{
            box(i%2?'brick':'dirt',i%2?0xfef1dc:0xb6aea2,0,0,0,.2+r()*.19,.095,.15)
          })
        }
        beam('wood',timber,[a+.19,.65,.13],[end-.15,2.19,-.45],.101,.125);
        continue;
      }
      const ht=hi-lo,y=(hi+lo)/2;
      if(gate){
        const big=kind==='barn',boards=big?20:8;
        box('wood',0x261d17,x,y,-.132,width,ht,.025);
        for(let i=0;i<boards;i++){
          const s=width/boards-.006;
          local(a+(i+.5)*width/boards,y,-.074,0,0,PI/2,()=>{
            box('wood',big?0x68776d:0x9d7958,0,0,0,ht-.025,s,.066,.77+r()*.32)
          })
        }
        for(const sig of [-1,1]){
          const u=x+sig*(width/2-.022);
          box('wood',0x897864,u,y,-.01,.102,ht+.078,.195);
          if(big){
            beam('wood',0x93806a,[u,lo+.19,.009],[x+sig*.075,hi-.26,.009],.089,.135);
            box('wood',0x8e8477,x+sig*.067,y,.014,.11,ht,.078);
          }
          for(const k of [.135,.84]){
            if(big||sig<0)box('iron',steel,u-sig*width*.1,lo+ht*k,.061,width*.233,.061,.03);
            box('wood',0x796c59,x+sig*width*.25,lo+ht*k,-.004,width*.5-.034,.115,.083)
          }
        }
        box('iron',0x333333,big?x+.16:end-.18,lo+1.01,.062,.047,.18,.045);
        if(!big){
          box('dirt',0x857b69,x,.087,.33,width+.39,.178,.69);
          box('dirt',0x988b78,x,.221,.21,width+.31,.11,.44)
        }
        box('dirt',0xb7aa95,x,.339,.136,width+.235,.129,.256);
      }else{
        for(const sign of [-1,1])box('dirt',0x807667,x+sign*(width/2-.022),y,-.12,.044,ht,.21);
        box('iron',0x817d72,x,lo-.012,.048,width+.19,.027,.29);
        box('iron',0x514f48,x,lo-.038,.19,width+.19,.051,.018);
        box('glass',0x181b1c,x,y,-.22,width+.003,ht,.023);
        for(let side of [-1,1]){
          box('wood',0xbdb6a4,x+side*width*.5,y,-.034,.087,ht+.06,.164);
          if(kind==='pane'&&!isBarn){
            const sx=x+side*(width/2+.319);
            local(sx,y,.054,0,r()*.09,r()*.034,()=>{
              for(let j=0;j<4;j++)local((j-1.5)*.126,0,0,0,0,PI/2,()=>{
                box('wood',0x7d9488,0,0,0,ht-.046,.122,.058,.79+r()*.24)
              });
              for(let sel of [-1,1])box('wood',0x64786b,0,sel*ht*.31,.044,.51,.099,.039);
              box('iron',0x443930,-side*.156,.31*ht,.075,.22,.036,.012)
            });
          }
        }
        box('wood',0xb9b295,x,y,-.058,.055,ht,.111);
        box('wood',0xb9b49c,x,lo,-.058,width,.071,.123);
        box('wood',0xcfc8b3,x,hi,-.058,width,.071,.123);
        const mid=lo+ht*.63;
        box('wood',0xa59981,x,mid,-.075,width,.054,.14);
        for(let col=0;col<2;col++)for(let st=0;st<2;st++){
          const X=a+col*width*.5,Y=st?mid:lo,X2=X+width*.5,Y2=st?hi:mid;
          let broken=ruined?r()>.43:r()>.88;
          use('glass',r()>.5?0x354149:0x374649);
          if(!broken){
            quad([X,Y,-.124],[X2,Y,-.124],[X2,Y2,-.124],[X,Y2,-.124],1,1,0,1,.41,1);
          }else{
            for(let j=0;j<3;j++){
              const x1=X+j/3*width/2,x2=x1+width/6;
              vert(x1,Y2,-.122,0,1);vert(x1+r()*(x2-x1),Y2-r()*(Y2-Y)*.83,-.122,0,0);vert(x2,Y2,-.122,1,1);seq(3);
            }
          }
        }
        if(isBarn&&r()>.34||ruined&&r()>.76)
          beam('wood',0x876b58,[a-.073,lo+.11,.12],[end+.07,mid+.08,.12],.052,.168);
        box('dirt',0xbcb2a1,x,lo-.064,.045,width+.23,.109,.236);
      }
      box('dirt',isBarn?0x9b978b:0xc2b79f,x,hi+.09,-.022,width+.32,.176,.182);
    }
    brick(edge,base,len/2-edge,top-base);
    box('wood',0x453526,0,top-.054,-.105,len,.106,.27);
    if(side){
      const scale=isBarn?1.24:ruined?1.55:2.34;
      use(masonry,0xffffff);
      vert(-len/2,top,-.068,0,0,.86);
      vert(len/2,top,-.068,len/scale,0,.86);
      vert(0,ridge-.096,-.068,len/(2*scale),(ridge-top)/scale,.62);seq(3);
      if(!isBarn){
        box('wood',0x554435,0,top+.635,.018,.89,.86,.095);
        box('glass',0x21211e,0,top+.635,.073,.74,.72,.035);
        for(let j=0;j<6;j++)box('wood',0x9d8a78,0,top+.322+.118*j,.1,.76,.044,.06)
      }else{
        for(let j=0;j<5;j++)box('glass',0x191917,(j-2)*.24,top+.769,.015,.11,.44,.038);
      }
    }
    for(let i=0;i<(isBarn?8:22);i++){
      let x=-len/2+.8+r()*(len-1.6),y=.68+r()*(top-.89);
      if(openings.some(([u,s])=>Math.abs(u-x)<s*.5+.03))continue;
      let sz=.008+r()**3*.068;
      box('dirt',0x6a5643,x,y,outside*.25,sz*1.7,sz*1.44,.007);
      box('iron',0x2d2723,x+.002,y,.007,sz*.84,sz,.006)
    }
  }
  function roof(side){
    const roofD=Math.hypot(depth/2,ridge-eave),steps=isBarn?18:15;
    const row=roofD/steps,ncols=isBarn?49:38,tile=span/ncols;
    const gap=(x,z)=>ruined?Math.hypot((x-2.61)/2.06,(z*side-1.99)/2.72):10;
    local(0,ridge,0,pitch,side===1?0:PI,0,()=>{
      const rafters=Math.round(w/.78);
      for(let j=0;j<=rafters;j++){
        const x=-w/2+j*w/rafters;
        const breach=gap(side*x,roofD*.51)<.71;
        const len=breach?.61+r()*1.08:roofD;
        wood(x,-.151,len*.5,.091,.187,len,.87);
        if(breach)wood(x,-.159,roofD-.325,.082,.124,.65);
      }
      for(let i=0;i<steps;i++){
        const z=(i+.5)*row;
        if(!ruined)wood(0,-.071,z,span-.1,.067,.088);
        else{
          for(let a=-span*.5;a<span*.5-.1;a+=span/9)
            if(gap(side*(a+span/18),z)>.94)wood(a+span/18,-.068,z,span/9,.066,.091);
        }
        // On touch devices the roof decking casts the shadow instead of the
        // individual tile lips. Use runs of present tiles to retain the breach.
        let run=-1;
        function deck(end){
          if(run<0)return;
          const l=run*tile-span/2,r=end*tile-span/2,a=i*row,b=a+row;
          use('wood',0x654337);
          quad([l,-.018,a],[l,-.018,b],[r,-.018,b],[r,-.018,a],r-l,row);
          run=-1
        }
        for(let j=0;j<ncols;j++){
          const x=-span/2+(j+.5)*tile;
          const radius=gap(side*x,z);
          if(radius<1+(r()-.53)*.39||ruined&&r()>.996){if(mobile)deck(j);continue}
          if(mobile&&run<0)run=j;
          const offset=(radius<1.23&&i!==steps-1?.077:.014)*r();
          const x0=x-tile/2+.002,x1=x+tile/2-.002;
          const z0=z-row/2-.006,z1=z+row/2+(i===steps-1?-.038:.009);
          const y0=.001+offset*.17,y1=.04+offset;
          const fade=(.71+r()*.55)*Math.min(1,.26+(radius-.7)*.8);
          use(isBarn?'tin':ruined?'slate':'tile',0xe1dfd8,fade);
          const A=[x0,y0,z0],B=[x0,y1,z1],C=[x1,y1,z1],D=[x1,y0,z0];
          const size=isBarn?2.8:ruined?26*row:13*row;
          vert(...A,x0/size,-z0/size,.8);vert(...B,x0/size,-z1/size);
          vert(...C,x1/size,-z1/size);vert(...D,x1/size,-z0/size,.8);seq();
          quad([x0,-.008,z1],[x1,-.008,z1],C,B,.4,.04,0,.04,.16,.59);
          quad([x0,-.01,z0],[x0,-.01,z1],B,A,.38,.04,0,.04,.31,.76);
          if(radius<1.38){
            quad([x1,-.01,z1],[x1,-.01,z0],D,C,.38,.04,0,.04,.31,.76);
            quad([x1,-.028,z0],[x0,-.028,z0],A,D,.35,.04,0,.04,.22,.65)
          }
        }
        if(mobile)deck(ncols);
      }
      for(let sig of [-1,1])box('wood',0x49392a,sig*(span/2-.043),-.071,roofD/2,.083,.176,roofD-.04);
      box('wood',0x645344,0,-.103,roofD-.093,span,.17,.14);
    });
    const sx=-side*(w*.5-.21);
    beam('iron',0x746e60,[-w*.5-.13,eave-.07,side*(depth/2-.085)],[w*.5+.13,eave-.07,side*(depth/2-.085)],.12,.126);
    cyl('iron',0x655f57,sx,eave*.466,side*(d/2+.117),.056,.056,eave*.875,9);
    beam('iron',0x807467,[sx,eave*.89,side*(d*.5+.12)],[sx,eave-.07,side*(depth/2-.08)],.107,.11);
    for(let j=0;j<4;j++)cyl('iron',0x443d33,sx,.46+j*.81,side*(d/2+.117),.065,.065,.044,9);
  }
  local(0,0,0,0,isBarn?-PI/2:0,0,()=>{
    box('dirt',0x8c867c,0,.105,0,w+.123,.56,d+.128);
    box('dirt',0xb3a38b,0,.363,0,w+.19,.086,d+.17);
    box('wood',0x523e2e,0,.42,0,w-.21,.047,d-.18);
    local(0,0,d*.5,0,0,0,()=>wall(w,true,false));
    local(0,0,-d*.5,0,PI,0,()=>wall(w,false,false));
    for(let sig of [-1,1])local(sig*w*.5,0,0,0,sig*PI/2,0,()=>wall(d-.46,sig===1,true));
    if(!isBarn){
      box('face',0xaea698,-.65,1.91,0,.158,2.99,d-.42,.78);
      box('face',0xbbaf96,2.19,1.91,-.76,5.48,2.99,.16,.72);
      box('wood',0x7f5a3f,1.86,1.17,.29,2.47,.15,.82);
      for(let x of [.81,2.86])for(let z of [.02,.56])wood(x,.76,z,.096,.68,.096);
      box('wood',0x806341,3.87,.59,1.97,.78,.28,.45);
      box('wood',0x624a3a,3.87,.77,1.97,.82,.078,.48);
      for(let i=0;i<5;i++){
        local(.32+r()*4,.49+.18*r(),.81+r()*2,r()*.12,PI*r(),r()*.33,
          ()=>wood(0,0,0,.67+1.15*r(),.063,.166,.72))
      }
    }
    roof(-1);roof(1);
    const count=Math.floor(span/.38);
    for(let i=0;i<count;i++)local(-span/2+span/count*(i+.5),ridge+.034,0,0,0,PI/2,
      ()=>cyl('dirt',0xbb6443,0,0,0,.113,.095,span/count,8,.69+.38*r()));
    if(!isBarn){
      box('brick',0xffffff,-2.52,5.36,-.67,.75,1.65,.599,.83);
      box('iron',0x554c42,-2.52,5.011,-.67,.862,.22,.696);
      box('dirt',0x9c988b,-2.52,6.195,-.67,.848,.159,.669);
      box('iron',0x242323,-2.52,6.278,-.67,.528,.014,.356);
    }
    if(ruined){
      for(let i=0;i<31;i++){
        const x=.86+3.89*r(),z=.48+3.32*r();
        local(x,.455+r()*.097,z,r()*.61,r()*PI,r()*.5,
          ()=>box('dirt',i%3?0xab5e40:concrete,0,0,0,.1+r()*.25,.055+r()*.08,.2,.6+r()*.47))
      }
      for(let i=0;i<8;i++){
        let x=1.19+r()*2.9;
        beam('wood',0x6d5343,[x,.61,1.1+r()*1.7],[x+r()*.76,2.13+r()*1.9,1.3+r()*1.9],.068,.134);
      }
    }
  });
  const result=finish((x,y,z)=>{
    const a=Math.abs(isBarn?z:x),b=Math.abs(isBarn?x:z);
    return a<w/2-.2&&b<d/2-.2&&y>.43&&y<ridge-Math.tan(pitch)*b-.03
  });result.name=isBarn?'Гумно':ruined?'Пробитая крыша':'Усадьба';return result;
}
function reservoir(){
  const {cyl,beam,box,local,finish}=builder(2910);
  const post=0x5d5547,rail=0x67533d,rust=0xa46947;
  const metal=(y,r0,r1,h,k=1,clad=0xf5ebd7)=>cyl('paint',clad,0,y,0,r0,r1,h,32,k);
  function band(y,rad,height,c=post){
    cyl('iron',c,0,y,0,rad,rad,height,32,1,false);
  }
  function hoop(y,z,rad,width,c,arc=TAU){
    const steps=rad>1?24:12;
    const pt=t=>[Math.sin(t)*rad,y,z+Math.cos(t)*rad];
    for(let i=0;i<steps;i++){
      let u=arc*(i/steps-.5);
      beam('iron',c,pt(u),pt(u+arc/steps),width,width)
    }
  }
  cyl('dirt',0xb7aa92,0,.165,0,1.78,1.68,.7,24);
  metal(.61,1.31,1.29,.21,.67);
  metal(5.36,1.24,1.20,9.34);
  band(.78,1.28,.074);
  for(let i=0;i<6;i++)band(1.748+i*1.49,1.24-.006*i,.049,i%2?post:0x684d38);
  for(let i=0;i<12;i++){
    local(0,0,0,0,(i+.5)*TAU/12,0,()=>{
      beam('iron',post,[0,.51,1.536],[0,1.11,1.237],.127,.074);
      cyl('iron',post,0,.575,1.54,.069,.069,.125,6);
      if(i%2===0)box('iron',0x584638,0,5.21,1.201,.025,9.36,.033);
    });
  }
  metal(10.848,1.2,2.218,1.72,.8);
  metal(13.71,2.215,2.215,4.05);
  band(11.755,2.247,.075);
  band(13.107,2.24,.043,rust);
  band(14.572,2.24,.047);
  band(15.71,2.276,.149);
  metal(16.19,2.301,.21,.856,1.03,0xb7aa94);
  cyl('iron',0x585041,0,16.785,0,.156,.155,.354,12);
  cyl('iron',0x3c3934,0,16.963,0,.231,.22,.074,12);
  // Overhanging steel maintenance gallery.
  cyl('iron',0x4c4941,0,11.601,0,2.666,2.663,.113,32);
  hoop(12.647,0,2.626,.05,rail);hoop(12.144,0,2.626,.029,post);
  for(let i=0;i<16;i++){
    local(0,0,0,0,i*TAU/16,0,()=>{
      box('iron',rail,0,12.12,2.623,.044,1.06,.044);
      beam('iron',post,[0,10.48,1.425],[0,11.57,2.6],.081,.061);
      box('iron',0x654734,0,13.69,2.211,.026,3.8,.026);
      beam('iron',0x594a40,[0,15.77,2.27],[0,16.61,.164],.034,.022);
    })
  }
  for(const s of [-1,1]){
    cyl('iron',0x62605a,s*.26,6.401,1.598,.028,.028,12.32,7);
    cyl('iron',0x684431,s*.26,14.211,2.48,.028,.028,4.51,7);
  }
  for(let j=0;j<39;j++)beam('iron',rail,[-.27,.593+j*.282,1.598],[.27,.593+j*.282,1.598],.035,.035);
  for(let j=0;j<15;j++)beam('iron',rail,[-.27,12.18+j*.282,2.48],[.27,12.18+j*.282,2.48],.035,.035);
  for(let j=0;j<10;j++){
    const y=2.416+j*.86;
    hoop(y,1.56,.379,.029,rail,PI*1.23);
    for(const s of [-1,1])box('iron',rail,s*.26,y,1.417,.032,.048,.388)
  }
  for(let s of [-1,0,1])box('iron',rail,s*.311,6.21,s===0?1.933:1.75,.026,7.86,.023);
  cyl('iron',0x655749,-1.471,5.13,.027,.123,.123,9.78,10);
  for(let i=0;i<6;i++)cyl('iron',0x49453f,-1.471,1.64+i*1.5,.027,.147,.147,.067,10);
  beam('iron',0x675849,[-1.475,10,.027],[-1.08,10.31,.027],.24,.24);
  box('paint',0x6a8079,0,1.543,-1.184,1.068,1.946,.135);
  box('iron',0x4d483e,.344,1.521,-1.266,.071,.168,.044);
  const result=finish();result.name='Водонапорная башня';return result;
}
function copy(key,create){
  if(!templates.has(key))templates.set(key,create());
  return templates.get(key).clone();
}
export function farmhouse(damaged=true){
  return copy(damaged?'damage':'house',()=>dwelling(false,damaged))
}
export function barn(){return copy('barn',()=>dwelling(true,false))}
export function tower(){return copy('tower',reservoir)}
