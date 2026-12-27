// Test range for the rigged fighter. Every action is also sent out as a DOM event:
//   addEventListener('fighter', e => e.detail)   // {type:'shot'|'reload'|'jump'|..., ...}
import * as T from './three.js'
import {GLTFLoader} from './gltf-loader.js'
import * as Plan from './island-plan.js'
import {finish} from './gfx.js'
import {accuracy,frameOverhead} from './aim.js'
import {guns} from './match/rules.js'
const $=id=>document.getElementById(id),TEST=location.hash==='#test',V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),clamp=T.MathUtils.clamp,damp=T.MathUtils.damp,wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),UP=V(0,1,0)
const renderer=new T.WebGLRenderer({canvas:$('view'),antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;
const scene=new T.Scene,camera=new T.PerspectiveCamera(60,1,.05,400)
const resize=()=>{renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()};addEventListener('resize',resize);resize()

// ---- events
const NAMES={start:'Старт',step:'',shot:'Выстрел',empty:'Магазин пуст',reload:'Перезарядка',reloaded:'Магазин полон',jump:'Прыжок',land:'Приземление',crouch:'Присел',stand:'Встал',sprint:'Рывок',aim:'Вид из-за плеча',above:'Вид сверху',weapon:'В руках:',arm:'Граната готова',disarm:'Граната убрана',supply:'Гранаты пополнены',throw:'Замах гранатой',grenade:'Граната брошена',explosion:'Взрыв',hit:'Мишень поражена',drill:'Мишени подняты',clear:'Все мишени поражены',death:'Погиб',respawn:'Снова в строю',night:'Ночь',day:'День',slow:'Замедление',normal:'Обычная скорость'}
const log=$('feed');let shots=null
function emit(type,detail={}){
 dispatchEvent(new CustomEvent('fighter',{detail:{type,...detail}}));const n=NAMES[type];if(!n)return
 if(type==='shot'&&shots?.isConnected){shots.n++;shots.lastChild.textContent=' ×'+shots.n;return}
 const d=document.createElement('div'),b=document.createElement('b');b.textContent=n;d.append(b,detail.text?' '+detail.text:'');log.append(d);if(type==='shot'){shots=d;d.n=1}else shots=null
 while(log.children.length>7)log.firstChild.remove();setTimeout(()=>d.style.opacity=0,5000);setTimeout(()=>d.remove(),5700)
}
// ---- sound, made on the spot
let ac=null
function noise(dur,freq,vol,type='lowpass',drop=.3){if(!ac)return;const n=ac.sampleRate*dur|0,b=ac.createBuffer(1,n,ac.sampleRate),d=b.getChannelData(0);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*(1-i/n)**3;const s=ac.createBufferSource(),f=ac.createBiquadFilter(),g=ac.createGain();s.buffer=b;f.type=type;f.frequency.setValueAtTime(freq,ac.currentTime);f.frequency.exponentialRampToValueAtTime(freq*drop,ac.currentTime+dur);g.gain.value=vol;s.connect(f).connect(g).connect(ac.destination);s.start()}
const snd={shot(){noise(.22,3800,.5);noise(.05,2500,.3,'highpass')},step(v){noise(.09,420,.22*v)},click(){noise(.04,2600,.25,'bandpass')},boom(){noise(1.5,900,1,'lowpass',.08)},ding(){if(!ac)return;const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=1650;g.gain.setValueAtTime(.12,ac.currentTime);g.gain.exponentialRampToValueAtTime(.0005,ac.currentTime+.5);o.connect(g).connect(ac.destination);o.start();o.stop(ac.currentTime+.5)}}

// ---- the range
const sun=new T.DirectionalLight(0xfff0d8,3.2),hemi=new T.HemisphereLight(0xcfe0ee,0x6b6250,1.5);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-20,right:20,top:20,bottom:-20,near:1,far:70});sun.shadow.bias=-.0004;sun.shadow.normalBias=.03;scene.add(sun,sun.target,hemi)
let night=false
// The island is lit and finished exactly like the battle map (engine.js, gfx.js)
const SUN=V(-1.18,.82,-.74).normalize(),cool=new T.Color,warm=new T.Color;let post=null
function draw(){if(!level.kit){renderer.render(scene,camera);return}
 post??=finish(renderer,{mobile:matchMedia('(pointer:coarse)').matches,sun:SUN,cool,warm})
 const k=Math.min(devicePixelRatio,1.7,Math.sqrt(2e6/(innerWidth*innerHeight)));post.resize(Math.round(innerWidth*k),Math.round(innerHeight*k));post.render(scene,camera)}
let level=null;const kits={}                                // the map in use; see "maps" below
function daylight(){const isle=level?.kit,c=night?0x141d2b:isle?0xb4b3ad:0xb7c6cd;scene.background=new T.Color(c);scene.fog=isle?null:new T.Fog(c,45,170);sun.intensity=night?isle?1.7:.5:isle?4.1:3.2;sun.color.set(night?0x9fb8e8:isle?0xffd3a0:0xfff0d8);hemi.intensity=night?isle?1.3:.45:isle?.6:1.5;hemi.color.set(isle?0xc4d8ee:0xcfe0ee);hemi.groundColor.set(isle?0x6d5a44:0x6b6250);cool.set(night?0x1a2430:0xa9bccb);warm.set(night?0x1a2430:0xffd9a6)
 scene.environment=isle?.environment??null;scene.environmentIntensity=night?isle?.3:.1:isle?1.4:.85;if(isle)isle.dome.visible=!night
 const w=isle?36:20;Object.assign(sun.shadow.camera,{left:-w,right:w,top:w,bottom:-w,far:isle?150:70});sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=isle?.05:.03}daylight()
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647
function paint(w,h,base,spread,dots,extra){const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.fillStyle=`rgb(${base})`;g.fillRect(0,0,w,h);for(let i=0;i<dots;i++){const k=(rnd()-.5)*spread,r=rnd()**3*w*.05+1;g.fillStyle=`rgba(${base.map(v=>clamp(v+k,0,255)|0)},.35)`;g.beginPath();g.arc(rnd()*w,rnd()*h,r,0,7);g.fill()}extra?.(g,w,h);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;return t}
const M=(map,o={})=>new T.MeshStandardMaterial({map,roughness:.95,...o})
const soil=paint(512,512,[128,117,92],70,5000);soil.repeat.set(40,40)
const mConcrete=M(paint(256,256,[150,150,144],40,1500)),mWood=M(paint(256,256,[132,104,66],30,500,(g,w,h)=>{g.strokeStyle='#4a3820';g.lineWidth=6;for(let i=0;i<=4;i++){g.beginPath();g.moveTo(0,i*h/4);g.lineTo(w,i*h/4);g.stroke()}g.lineWidth=14;g.strokeRect(0,0,w,h)})),mGreen=M(paint(256,256,[84,94,62],26,700,(g,w,h)=>{g.strokeStyle='#343b26';g.lineWidth=10;g.strokeRect(5,5,w-10,h-10)})),mBerm=M(paint(256,256,[112,108,74],60,2500))
const ground=new T.Mesh(new T.PlaneGeometry(240,240),M(soil));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;ground.userData.ground=true;scene.add(ground)
const solids=[],shootable=[ground]
function box(x,z,w,h,d,mat,y=0){const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);m.position.set(x,y+h/2,z);m.castShadow=m.receiveShadow=true;scene.add(m);solids.push({x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2,y0:y,y1:y+h});shootable.push(m);return m}
for(const [x,z] of [[-5,7],[1.5,9],[6,6],[-9,14],[5,17],[-2,20]])box(x,z,2.4,1.05,.5,mConcrete)
for(const [x,z,s,y] of [[-3.4,2.5,.8,0],[-4.3,2.6,.8,0],[-3.85,2.55,.8,.8],[4.2,1.6,.6,0],[9,11,1,0],[9,12.1,1,0],[-7,18,1,0]])box(x,z,s,s,s,mWood,y)
for(const [x,z] of [[3.4,3.6],[4.6,3.7],[-10,8]])box(x,z,1.2,.5,.6,mGreen)
box(-15,14,.4,2.6,34,mConcrete);box(15,14,.4,2.6,34,mConcrete);box(0,-5,30,2.6,.4,mConcrete)
{const g=new T.CylinderGeometry(1,7,5,4,1);const b=new T.Mesh(g,mBerm);b.scale.set(6,1,1);b.rotation.y=0;b.position.set(0,2.3,66);b.geometry.rotateY(Math.PI/4);b.receiveShadow=true;scene.add(b);shootable.push(b)}
function sign(text,x,z){const c=document.createElement('canvas');c.width=256;c.height=128;const g=c.getContext('2d');g.fillStyle='#e9b949';g.fillRect(0,0,256,128);g.fillStyle='#1a1a12';g.font='700 84px Oswald,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(text,128,70);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;const m=new T.Mesh(new T.PlaneGeometry(1.1,.55),M(t));m.position.set(x,1.3,z);m.rotation.y=Math.PI;const p=new T.Mesh(new T.BoxGeometry(.07,1.3,.05),mWood);p.position.set(x,.65,z+.04);p.castShadow=true;rangeRoot.add(m,p)}
document.fonts.load('700 84px Oswald').finally(()=>{sign('10 м',-13.6,10);sign('25 м',-13.6,25);sign('50 м',-13.6,50)})
let addTarget;const targets=[],mSteel=new T.MeshStandardMaterial({color:0xd8dbd6,roughness:.5,metalness:.3}),mRed=new T.MeshStandardMaterial({color:0xc2452d,roughness:.6})
{const s=new T.Shape;s.moveTo(-.24,0);s.lineTo(-.24,.95);s.quadraticCurveTo(-.24,1.12,-.1,1.14);s.lineTo(-.1,1.2);s.absarc(0,1.32,.14,Math.PI*1.2,-Math.PI*.2,true);s.lineTo(.1,1.14);s.quadraticCurveTo(.24,1.12,.24,.95);s.lineTo(.24,0);const g=new T.ExtrudeGeometry(s,{depth:.03,bevelEnabled:false}),ring=new T.CircleGeometry(.1,24)
 addTarget=(x,z,yaw=0,home=scene)=>{const p=new T.Group,m=new T.Mesh(g,mSteel),r=new T.Mesh(ring,mRed),f=new T.Mesh(new T.BoxGeometry(.8,.12,.3),mConcrete);m.castShadow=true;r.position.set(0,.78,-.005);r.rotation.y=Math.PI;p.add(m,r);p.position.set(x,.12,z);p.rotation.order='YXZ';p.rotation.y=f.rotation.y=yaw;f.position.set(x,.06,z);f.castShadow=true;home.add(p,f);const t={p,down:false,a:0};m.userData.target=t;targets.push(t);shootable.push(m,f)}
 for(const [x,z] of [[-3,12],[4,13.5],[-8,20],[0,25],[8,24],[-5,34],[5,36],[0,50]])addTarget(x,z)}
const barrels=[];function addBarrel(x,z,home=scene){const m=new T.Mesh(new T.CylinderGeometry(.3,.3,.9,20),mRed);m.position.set(x,.45,z);m.castShadow=m.receiveShadow=true;home.add(m);const s={x0:x-.3,x1:x+.3,z0:z-.3,z1:z+.3,y0:0,y1:.9};solids.push(s);const b={m,s,hp:3,on:true};m.userData.barrel=b;barrels.push(b);shootable.push(m)}
for(const [x,z] of [[-6.2,12.5],[2.6,22]])addBarrel(x,z)

// ---- maps: the range itself and the island. The lists above always hold the map in use
const rangeRoot=new T.Group;rangeRoot.add(...scene.children.filter(o=>o!==sun&&o!==sun.target&&o!==hemi));scene.add(rangeRoot)
const LISTS={solids,shootable,targets,barrels},stash=()=>Object.fromEntries(Object.entries(LISTS).map(([k,l])=>[k,[...l]]))
kits.range={title:'Полигон',note:'Стрельбище 30 × 60 м',root:rangeRoot,lists:stash(),spawn:{x:0,z:0,yaw:0},hold(p){p.z=Math.min(p.z,60)}}
{const [x,y,a]=Plan.spawns[0],[X,Z]=Plan.toWorld(x,y);kits.island={title:'Остров Сосновка',note:'Две базы, 245 м по диагонали',spawn:{x:X,z:Z,yaw:(a-90)/57.29578},hold:Plan.hold,floor:p=>Plan.dry(p.x,p.z)?0:-.6}}
level=kits.range
async function buildLevel(k){const K=kits[k];if(K.lists)return
 const {buildIsland}=await import('./island.js'),kit=await buildIsland(renderer),old=stash();for(const l of Object.values(LISTS))l.length=0
 try{for(const s of kit.solids)solids.push(s);for(const m of kit.shoot)shootable.push(m)
  for(const [x,y] of Plan.targets){const [X,Z]=Plan.toWorld(x,y),c=K.spawn;addTarget(X,Z,Math.atan2(X-c.x,Z-c.z),kit.root)}for(const [x,y] of Plan.barrels)addBarrel(...Plan.toWorld(x,y),kit.root)
  Object.assign(K,{kit,root:kit.root,lists:stash()});kit.root.visible=false;scene.add(kit.root)
 }finally{for(const n in LISTS){LISTS[n].length=0;for(const o of old[n])LISTS[n].push(o)}}}
async function setLevel(k){await buildLevel(k);if(level===kits[k])return;level=kits[k]
 for(const K of Object.values(kits))if(K.root)K.root.visible=K===level
 for(const n in LISTS){LISTS[n].length=0;for(const o of level.lists[n])LISTS[n].push(o)}
 for(const n of nades.splice(0))scene.remove(n.m);for(const h of holes)h.visible=false;running=false;drill=0;daylight();revive()}
function revive(){const s=level.spawn;Object.assign(man,fresh());man.pos.set(s.x,0,s.z);man.yaw=rig.yaw=s.yaw;rig.at.copy(man.pos)}

// ---- effects
const flash=new T.PointLight(0xffb45a,0,9,2),bang=new T.PointLight(0xff8a3c,0,30,1.6);scene.add(flash,bang)
const dot=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),r=g.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,'#fff');r.addColorStop(.4,'#fff9');r.addColorStop(1,'#fff0');g.fillStyle=r;g.fillRect(0,0,64,64);return new T.CanvasTexture(c)})()
const puffs=[];for(let i=0;i<160;i++){const s=new T.Sprite(new T.SpriteMaterial({map:dot,transparent:true,depthWrite:false}));s.visible=false;scene.add(s);puffs.push({s,v:V(),t:1,life:1})}
let pi=0;function puff(p,v,color,size,life,grow=2,grav=0,glow=false){const q=puffs[pi++%puffs.length];q.s.position.copy(p);q.v.copy(v);q.s.material.color.set(color);q.s.material.blending=glow?T.AdditiveBlending:T.NormalBlending;Object.assign(q,{t:0,life,size,grow,grav});q.s.scale.setScalar(size);q.s.visible=true}
const tracers=[];for(let i=0;i<8;i++){const m=new T.Mesh(new T.BoxGeometry(.014,.014,1),new T.MeshBasicMaterial({color:0xffe2a0,transparent:true}));m.visible=false;scene.add(m);tracers.push({m,t:1})}
const holes=[];for(let i=0;i<60;i++){const m=new T.Mesh(new T.CircleGeometry(.025,10),new T.MeshBasicMaterial({color:0x15140f,polygonOffset:true,polygonOffsetFactor:-2}));m.visible=false;scene.add(m);holes.push(m)}
let hi=0,ti=0,shake=0
const nades=[];const nadeGeo=new T.SphereGeometry(.056,16,12).scale(1,1.2,1),nadeMat=new T.MeshStandardMaterial({color:0x3c4a2c,roughness:.6})
function explode(p){snd.boom();shake=Math.max(shake,clamp(1.6-p.distanceTo(man.pos)/18,0,1));bang.position.copy(p).y+=.8;bang.intensity=260
 for(let i=0;i<14;i++)puff(p,V(rnd()-.5,rnd(),rnd()-.5).multiplyScalar(7),i%2?0xffa640:0xffe08a,1.1,.35,3,0,true);for(let i=0;i<26;i++)puff(p,V((rnd()-.5)*5,rnd()*4,(rnd()-.5)*5),i%3?0x5b564c:0x35322d,.9,1.6+rnd(),1.6,-.4)
 emit('explosion',{text:Math.round(p.distanceTo(man.pos))+' м от бойца',position:p.toArray()})
 for(const t of targets)if(!t.down&&t.p.position.distanceTo(p)<6)knock(t)
 for(const b of barrels)if(b.on&&b.m.position.distanceTo(p)<4)setTimeout(()=>b.on&&blow(b),160)
 if(p.distanceTo(man.pos)<4)die('Падение')}
function blow(b){b.on=b.m.visible=false;explode(b.m.position.clone())}
let drill=0,running=false
function knock(t){t.down=true;snd.ding();const left=targets.filter(t=>!t.down).length;$('cross').classList.add('hit');setTimeout(()=>$('cross').classList.remove('hit'),120);emit('hit',{text:left?'осталось '+left:'',left});if(!left){emit('clear',{text:running?drill.toFixed(1)+' с':'',time:drill});running=false}}
function raise(){for(const t of targets)t.down=false;man.grenades=3;for(const b of barrels)Object.assign(b,{on:true,hp:3}),b.m.visible=true;drill=0;running=true;snd.click();emit('drill')}

// ---- the man
const GUN={rifle:{...guns.rifle,...accuracy.rifle,range:200},pistol:{...guns.pistol,...accuracy.pistol,range:200}}
// wide from the hip, wider on the move, in the air and in a long burst; narrow through the sights
function spread(){const g=GUN[man.weapon],v=Math.min(1,Math.hypot(man.vel.x,man.vel.z)/SPEED.jog),a=man.sighted;return ((g.hip+g.run*v+(man.ground?0:3)+man.bloom)*(1-a)+(g.sight+.35*v+(man.ground?0:1.5)+man.bloom*.14)*a)*(man.crouch?.62:1)}
const fresh=()=>({vel:V(),vy:0,ground:true,crouch:false,dead:null,weapon:'rifle',ammo:{rifle:30,pistol:12},grenades:3,arming:false,raise:0,kick:0,fired:-9,reload:-1,throwing:-1,thrown:false,want:null,sprint:false,bloom:0,sighted:0,jump:-1,land:-1,airborne:false,swap:-1,next:null,rest:0})
const man={pos:V(),yaw:0,phase:0,moving:0,...fresh()}
const LOOPS={idle:'Стойка',aim:'Прицеливание',aimC:'Прицеливание_сидя',pLow:'Пистолет_внизу',pAim:'Пистолет_прицел',pRun:'Пистолет_бег',pSprint:'Пистолет_рывок',crouch:'Присед',walkF:'Шаг',walkL:'Шаг_влево',walkR:'Шаг_вправо',walkB:'Шаг_назад',jogF:'Бег',jogL:'Бег_влево',jogR:'Бег_вправо',jogB:'Бег_назад',sprintF:'Рывок',sneakF:'Крадётся',sneakL:'Крадётся_влево',sneakR:'Крадётся_вправо',sneakB:'Крадётся_назад'}
const ONCE={reload:'Перезарядка',throw:'Бросок',jumpS:'Прыжок_с_места',jumpR:'Прыжок_с_бега',jumpX:'Прыжок_с_рывка',jumpSp:'Прыжок_с_места_пистолет',jumpRp:'Прыжок_с_бега_пистолет',jumpXp:'Прыжок_с_рывка_пистолет',death:'Смерть',fall:'Падение'}
const STRIDE={walkF:1.767,walkL:1.767,walkR:1.767,walkB:1.767,jogF:2.209,jogL:2.209,jogR:2.209,jogB:2.209,sprintF:3.313,sneakF:1.875,sneakL:1.875,sneakR:1.875,sneakB:1.875}   // metres in one cycle, measured from the planted foot
const SPEED={walk:2.2,jog:4.1,sprint:6,sneak:1.9}           // the assault role of the game
const THROW={from:32/30,release:54/30,to:68/30,rate:1.35},JUMP={jumpS:{pre:.2,off:10/30,touch:27/30,fade:.42},jumpR:{pre:.07,off:1/30,touch:19/30,fade:.24},jumpX:{pre:.05,off:1/30,touch:18/30,fade:.22}},LEAP=4.4,PULL=12.5   // seconds inside the clips: hand leaves the grenade, feet leave / meet the ground
const root=new T.Group;scene.add(root);let mixer,B={},bones=[],plain=[],act={},gun,muzzle,pistol,nade,ready=false,headRest=new T.Quaternion,chestRest=new T.Quaternion
const inHand=new T.Matrix4,inHandInv=new T.Matrix4,grip=new T.Matrix4,gripPistol=new T.Matrix4,inHandP=new T.Matrix4,inHandPInv=new T.Matrix4,gripInv=new T.Matrix4,bladed={},w={}
const leg=n=>/(Hips|UpLeg|Leg|Foot|ToeBase)\./.test(n)
function sidearm(){const g=new T.Group;for(const [a,b,c,x,y,z,k] of [[.042,.047,.208,0,.056,.056,0x414446],[.04,.038,.157,0,.023,.044,0x181b1c],[.041,.108,.056,0,-.035,-.006,0x252624],[.014,.014,.025,0,.084,.139,0x111415],[.012,.028,.012,0,-.002,.075,0x151719],[.012,.01,.055,0,-.018,.05,0x151719]]){const m=new T.Mesh(new T.BoxGeometry(a,b,c),new T.MeshStandardMaterial({color:k,roughness:.52,metalness:.3}));m.position.set(x,y,z);m.castShadow=true;g.add(m)}return g}
new GLTFLoader().load('fighter.glb',g=>{
 root.add(g.scene);g.scene.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.frustumCulled=false}if(o.isBone){B[o.name.replace(/^mixamorig:?/,'')]=o;bones.push(o)}if(o.name==='Автомат')gun=o;if(o.name==='Дуло')muzzle=o})
 root.updateMatrixWorld(true);B.Head.getWorldQuaternion(headRest);B.Spine1.getWorldQuaternion(chestRest).invert()
 mixer=new T.AnimationMixer(g.scene);const by=Object.fromEntries(g.animations.map(a=>[a.name,a]))
 for(const [k,n] of Object.entries({...LOOPS,...ONCE})){const c=by[n];if(!c)throw Error('Нет клипа '+n)
  const tr=c.tracks.filter(t=>t.name.endsWith('.quaternion')||/(Hips|Оружие)\.position/.test(t.name)),mk=(s,f)=>{const a=mixer.clipAction(new T.AnimationClip(k+s,c.duration,tr.filter(f)));a.setEffectiveWeight(0);a.setEffectiveTimeScale(0);if(k in ONCE){a.setLoop(T.LoopOnce);a.clampWhenFinished=true}a.play();return a}
  act[k]={lo:mk('-lo',t=>leg(t.name)),up:mk('-up',t=>!leg(t.name)),d:c.duration};if(k in LOOPS&&!/^(aim|p[A-Z])/.test(k))w[k]=k==='idle'?1:0}
 plain=bones.map(b=>b.quaternion.clone());const rel=(a,b)=>new T.Matrix4().copy(a.matrixWorld).invert().multiply(b.matrixWorld),only=k=>{for(const n in act)put(n,n===k?1:0,n===k?1:0,0);mixer.update(0);root.updateMatrixWorld(true)}
 for(const k of ['aim','aimC','pAim']){only(k);bladed[k]=Math.atan2(...['x','z'].map(c=>V(0,0,1).applyQuaternion(B.Spine1.getWorldQuaternion(new T.Quaternion).multiply(chestRest))[c]))}only('idle');inHand.copy(rel(B.RightHand,gun));inHandInv.copy(inHand).invert();grip.copy(rel(gun,B.LeftHand));gripInv.copy(grip).invert()
 only('pAim');inHandP.copy(B.RightHand.matrixWorld).invert().multiply(M4().makeTranslation(...V().setFromMatrixPosition(inHand).applyMatrix4(B.RightHand.matrixWorld).toArray()));inHandPInv.copy(inHandP).invert();gripPistol.copy(inHandPInv).multiply(rel(B.RightHand,B.LeftHand));only('idle')
 // weapons and the grenade live in the scene; the hands are brought to them, not the other way round
 scene.attach(gun);gun.matrixAutoUpdate=false;pistol=sidearm();pistol.matrixAutoUpdate=false;pistol.visible=false;scene.add(pistol);nade=new T.Mesh(nadeGeo,nadeMat);nade.castShadow=true;nade.visible=false;scene.add(nade)
 scene.updateMatrixWorld(true);ready=true;if(!loading){$('go').disabled=false;$('go').textContent='Начать'}if(TEST)$('start').hidden=true
},undefined,e=>{$('go').textContent='Ошибка загрузки';$('msg').textContent=String(e?.message||e)})
function put(k,lo,up,time){const a=act[k];for(const [x,v] of [[a.lo,lo],[a.up,up]]){x.enabled=true;x.paused=false;x.setEffectiveWeight(v);x.time=clamp(time,0,a.d-1e-4)}}

const q1=new T.Quaternion,q2=new T.Quaternion,q3=new T.Quaternion,v1=V(),v2=V()
function setWorld(b,q){b.parent.getWorldQuaternion(q3);b.quaternion.copy(q3.invert().multiply(q));b.updateMatrixWorld(true)}
function bend(b,axis,a){b.getWorldQuaternion(q1);setWorld(b,q1.premultiply(q2.setFromAxisAngle(axis,a)))}
function point(b,from,to){b.getWorldQuaternion(q1);setWorld(b,q1.premultiply(q2.setFromUnitVectors(from.normalize(),to.normalize())))}
function reach(side,m,k,pole){                             // two-bone arm: the hand takes the place m, the elbow looks along the pole
 if(k<.005)return 0;const S=B[side+'Arm'],E=B[side+'ForeArm'],H=B[side+'Hand'],old=[S,E,H].map(b=>b.quaternion.clone()),goal=V().setFromMatrixPosition(m),rot=new T.Quaternion().setFromRotationMatrix(m),s=S.getWorldPosition(V()),e=E.getWorldPosition(V()),h=H.getWorldPosition(V()),a=e.distanceTo(s),b=h.distanceTo(e),d=goal.clone().sub(s),far=d.length(),L=clamp(far,.08,a+b-.003);d.normalize()
 const n=e.clone().sub(s).normalize();if(pole)n.lerp(pole,.75);n.addScaledVector(d,-n.dot(d)).normalize();const c=clamp((a*a+L*L-b*b)/(2*a*L),-1,1),el=s.clone().addScaledVector(d,a*c).addScaledVector(n,a*Math.sqrt(1-c*c));point(S,e.sub(s),el.sub(s));E.getWorldPosition(e);H.getWorldPosition(h);point(E,h.sub(e),s.addScaledVector(d,L).sub(e));setWorld(H,rot)
 if(k<1){[S,E,H].forEach((b,i)=>b.quaternion.slerpQuaternions(old[i],b.quaternion.clone(),k));S.updateMatrixWorld(true)}return Math.max(0,far-L)
}
const M4=()=>new T.Matrix4,mixM=(a,b,k)=>{const p=V(),q=new T.Quaternion,s=V(),p2=V(),r=new T.Quaternion;a.decompose(p,q,s);b.decompose(p2,r,s);return M4().compose(p.lerp(p2,k),q.slerp(r,k),V(1,1,1))}
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t)}
const aimAt=V(0,1.4,30),aimDir=V(0,0,1)

// ---- the game's camera: from above with a free cursor; RMB held puts it behind the shoulder at once
const VIEW={tilt:['Наклон','°',18,85,1,44],range:['Высота / дальность',' м',5,32,.5,13],fov:['Угол обзора','°',25,80,1,54],ahead:['Сдвиг вперёд',' м',-2,6,.05,0],lead:['Сдвиг к курсору','%',0,60,5,0],smooth:['Плавность','%',0,100,5,0],turn:['Скорость поворота','%',30,250,10,100]}   // title, unit, from, to, step, as in the game
const view=Object.fromEntries(Object.entries(VIEW).map(([k,v])=>[k,v[5]]));try{const o=JSON.parse(localStorage.getItem('fighter-view')||'{}');for(const k in VIEW)if(Number.isFinite(o[k]))view[k]=clamp(o[k],VIEW[k][2],VIEW[k][3])}catch{}
const rig={yaw:0,pitch:-.08,at:V(),lead:V()},mouse={x:innerWidth/2,y:innerHeight/2,fire:false,aim:false,drag:false}
const fwd=(y,p=0)=>V(Math.sin(y)*Math.cos(p),Math.sin(p),Math.cos(y)*Math.cos(p)),visible=()=>shootable.filter(o=>o.visible),ray=new T.Raycaster,eyeOf=()=>man.pos.clone().add(V(0,man.crouch?1.24:1.73,0))
function clear(a,b,r=0){const d=b.clone().sub(a),l=d.length();ray.set(a,d.normalize());ray.far=l+r;return ray.intersectObjects(visible().filter(o=>!o.userData.thin),false)[0]}
let front=false,hide=false
function place(){
 front=keys.has('KeyV');hide=false
 if(front){const y=man.yaw+.35,p=man.pos.clone().add(V(0,1.25,0));camera.position.copy(p).addScaledVector(fwd(y),2.6);camera.lookAt(p);camera.fov=45}
 else if(mouse.aim){const eye=eyeOf(),f=fwd(rig.yaw),side=V(-f.z,0,f.x);camera.position.copy(eye).addScaledVector(f,-1.64).addScaledVector(side,.52);const h=clear(eye,camera.position,.15);if(h)camera.position.lerpVectors(eye,camera.position.clone(),Math.max(0,(h.distance-.15)/1.72));hide=camera.position.distanceTo(eye)<.67;camera.lookAt(v1.copy(camera.position).add(fwd(rig.yaw,rig.pitch)));camera.fov=45}
 else{const f=rig.at.clone().add(rig.lead).addScaledVector(fwd(rig.yaw),view.ahead);f.y=rig.at.y+.9;const eye=man.pos.clone().add(V(0,1.5,0));for(let t=view.tilt/57.2958;t<1.63;t+=.1){camera.position.copy(f).addScaledVector(fwd(rig.yaw,-t),-view.range);if(!clear(eye,camera.position))break}frameOverhead(camera,f);camera.fov=view.fov}
 camera.position.add(V(rnd()-.5,rnd()-.5,rnd()-.5).multiplyScalar(shake*(mouse.aim?.2:.5)));camera.updateProjectionMatrix();camera.updateMatrixWorld(true);root.visible=!hide
 sun.position.copy(man.pos).addScaledVector(level.kit?SUN:V(-14,24,-10),level.kit?75:1);sun.target.position.copy(man.pos)
}
function pick(px=mouse.aim?innerWidth/2:mouse.x,py=mouse.aim?innerHeight/2:mouse.y){
 ray.setFromCamera(new T.Vector2(px/innerWidth*2-1,1-py/innerHeight*2),camera);ray.far=200;const near=mouse.aim?1.64+.5:0,h=ray.intersectObjects(visible(),false).find(h=>h.distance>near),p=h?h.point.clone():ray.ray.at(90,V());return {p,hit:!!h,ground:!!h?.object.userData.ground,floor:p.clone()}}
function follow(dt){                                        // the point the top view hangs on
 if(!view.smooth||rig.at.distanceTo(man.pos)>8)rig.at.copy(man.pos);else rig.at.lerp(man.pos,1-Math.exp(-dt*(14-view.smooth*.115)))
 const k=mouse.aim||mouse.drag?null:view.lead/100*view.range,x=clamp((mouse.x-innerWidth/2)/innerHeight,-.8,.8),y=clamp(.5-mouse.y/innerHeight,-.5,.5);if(k!==null)rig.lead.lerp(k?fwd(rig.yaw).multiplyScalar(y*k*1.6).addScaledVector(fwd(rig.yaw-Math.PI/2),x*k*1.6):V(),1-Math.exp(-6*dt))}
let cursor=V(0,0,8)
function track(){                                          // where the rifle has to look
 if(front){aimDir.copy(fwd(man.yaw,rig.pitch));aimAt.copy(man.pos).add(V(0,1.45,0)).addScaledVector(aimDir,60);return}
 const t=pick();cursor=t.floor;if(!t.hit){cursor=man.pos.clone().addScaledVector(fwd(rig.yaw),22);cursor.y=0}if(!mouse.aim&&t.ground)t.p.y+=1.15;const c=man.pos.clone().add(V(0,man.crouch?1:1.45,0)),d=t.p.clone().sub(c);if(mouse.aim&&Math.hypot(d.x,d.z)<2.2)t.p.copy(c).addScaledVector(fwd(rig.yaw,clamp(rig.pitch,-1,1)),3);else if(Math.hypot(d.x,d.z)<1.6){const f=Math.hypot(d.x,d.z)>.2?d.setY(0).normalize():fwd(man.yaw);t.p.copy(c).addScaledVector(f,1.6)}aimAt.copy(t.p);aimDir.copy(aimAt).sub(c).normalize()}
function shoulder(x,y){                                    // keep the point under the cursor on the crosshair, as the game does
 place();const t=pick(x,y).p,e=eyeOf(),d=Math.hypot(t.x-e.x,t.z-e.z);if(d>1){rig.yaw=Math.atan2(t.x-e.x,t.z-e.z)+Math.asin(Math.min(1,.52/d));rig.pitch=clamp(Math.atan2(t.y-e.y,Math.sqrt(Math.max(.01,d*d-.27))+1.64),-1.32,1.2)}
 mouse.aim=true;emit('aim')}
function release(){if(mouse.aim){mouse.aim=false;emit('above')}if(document.pointerLockElement)document.exitPointerLock()}

// ---- input
const keys=new Set,HELP=[['WASD','движение',['KeyW','KeyA','KeyS','KeyD']],['Shift','рывок',['ShiftLeft','ShiftRight']],['C','присесть / встать',['KeyC']],['Пробел','прыжок',['Space']],['ПКМ','держать: вид из-за плеча',['aim']],['ЛКМ','огонь / бросок',['fire']],['1 2 3','автомат, пистолет, граната',['Digit1','Digit2','Digit3']],['G','сразу бросить гранату',['KeyG']],['R','перезарядка',['KeyR']],['Колесо','ближе / дальше',[]],['СКМ, ←→','повернуть камеру',['drag','ArrowLeft','ArrowRight']],['E','поднять мишени',['KeyE']],['K, L','погибнуть',['KeyK','KeyL']],['Enter','вернуться в строй',['Enter']],['V','рассмотреть бойца',['KeyV']],['T, N','замедление, ночь',['KeyT','KeyN']],['O','настройки камеры',['KeyO']],['M','карта острова',['KeyM']],['H','скрыть подсказки',['KeyH']]]
for(const [k,t,c] of HELP){const a=document.createElement('kbd'),b=document.createElement('span');a.textContent=k;b.textContent=t;a.codes=c;$('keys').append(a,b)}
const art=p=>'<svg viewBox="0 0 80 46">'+p+'</svg>',ICON={rifle:window.gear?.rifle??'',pistol:art('<path fill="#555e60" d="M12 9H71V22H45L37 29H29L26 42H10L17 20H12Z"/><path fill="#a5abad" d="M12 8H71V14H12Z"/><path fill="#262b2c" d="M19 21H31L25 40H13Z"/><path fill="#121619" d="M33 21H42L37 26H32Z"/>'),grenade:art('<ellipse fill="#72805a" cx="39" cy="28" rx="14" ry="16"/><path stroke="#354231" stroke-width="2" d="M27 21H51M26 28H52M27 35H51M34 14V42M44 14V42"/><path fill="#9a9d97" d="M32 6H49L59 24 55 26 46 12H32Z"/><circle fill="none" stroke="#d3aa5e" stroke-width="2" cx="30" cy="8" r="6"/>')},LABEL={rifle:'АК-12',pistol:'Пистолет',grenade:'Граната'}
$('inventory').innerHTML=Object.keys(LABEL).map((k,i)=>`<button data-item="${k}"><small>${i+1}</small>${ICON[k]}<span></span></button>`).join('')
$('inventory').onclick=e=>{const b=e.target.closest('button');if(b&&!paused){choose(b.dataset.item);b.blur()}};$('ammo').onclick=()=>{if(!paused)PRESS.KeyR();$('ammo').blur()}
let slow=1,want=1,paused=!TEST
const busy=()=>man.dead||man.throwing>=0
function choose(k){if(busy()||man.swap>=0)return
 if(k==='grenade'){if(man.grenades){man.arming=!man.arming;man.reload=-1;man.want=null;emit(man.arming?'arm':'disarm')}return}
 man.arming=false;if(k===man.weapon)return;man.reload=-1;man.swap=0;man.next=k;snd.click();emit('weapon',{text:LABEL[k],weapon:k})}
const PRESS={
 KeyC(){if(busy()||!man.ground)return;man.crouch=!man.crouch;emit(man.crouch?'crouch':'stand')},
 Space(){if(busy()||!man.ground||man.jump>=0)return;if(man.crouch){man.crouch=false;emit('stand');return}man.leap=man.sprint?'jumpX':man.moving>.5?'jumpR':'jumpS';man.jump=0;man.air=0;man.land=-1;emit('jump')},
 KeyR(){const g=GUN[man.weapon];if(busy()||man.reload>=0||man.swap>=0||man.ammo[man.weapon]===g.size)return;man.reload=0;man.want=null;snd.click();emit('reload',{ammo:man.ammo[man.weapon]})},
 Digit1(){choose('rifle')},Digit2(){choose('pistol')},Digit3(){choose('grenade')},
 KeyG(){if(busy()||man.swap>=0||!man.grenades)return;if(!man.arming){place();track();man.arming=true;man.reload=-1}trigger();mouse.fire=false},
 KeyE:raise,KeyK(){die('Смерть')},KeyL(){die('Падение')},
 Enter(){if(!man.dead)return;revive();emit('respawn')},
 KeyT(){want=want===1?.25:1;emit(want===1?'normal':'slow')},KeyN(){night=!night;daylight();emit(night?'night':'day')},KeyO(){panel()},KeyM(){if(level.kit)$('big').hidden=!$('big').hidden},KeyH(){$('keys').hidden=!$('keys').hidden}}
function press(c){if(paused||!ready)return;if(!keys.has(c)){keys.add(c);PRESS[c]?.()}}
function trigger(){if(man.dead||paused)return;mouse.fire=true;place();track();if(man.arming){man.arming=false;man.throwing=0;man.thrown=false;man.goal=cursor.clone();man.reload=-1;mouse.fire=false;emit('throw')}else man.want=aimAt.clone()}
addEventListener('keydown',e=>{if(e.code==='Escape'){if(!paused)pause(true);return}if(paused||e.ctrlKey||e.metaKey||e.altKey)return;if(/^(Key|Space|Shift|Enter|Arrow|Digit)/.test(e.code))e.preventDefault();if(!e.repeat)press(e.code)});addEventListener('keyup',e=>keys.delete(e.code))
const drop=()=>{keys.clear();mouse.fire=mouse.drag=false;release()};addEventListener('blur',drop)
const canvas=renderer.domElement;canvas.oncontextmenu=e=>e.preventDefault()
canvas.onmousedown=e=>{if(paused)return;e.preventDefault();if(!mouse.aim){mouse.x=e.clientX;mouse.y=e.clientY}if(e.button===0)trigger();else if(e.button===2&&!man.dead){shoulder(e.clientX,e.clientY);canvas.requestPointerLock?.()?.catch?.(()=>{})}else if(e.button===1)mouse.drag=true}
addEventListener('mouseup',e=>{if(e.button===0)mouse.fire=false;if(e.button===2)release();if(e.button===1)mouse.drag=false})
function look(x,y){const s=mouse.aim?.0025:.0048*view.turn/100;rig.yaw-=x*s;if(mouse.aim)rig.pitch=clamp(rig.pitch-y*s,-1.32,1.2);else if(y)setView('tilt',view.tilt+y*s*57.3)}
addEventListener('mousemove',e=>{if(paused)return;if(mouse.aim||mouse.drag)look(e.movementX,e.movementY);else{mouse.x=e.clientX;mouse.y=e.clientY}})
document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement&&mouse.aim)release()})
canvas.addEventListener('wheel',e=>{e.preventDefault();if(!paused&&!mouse.aim)setView('range',view.range+Math.sign(e.deltaY))},{passive:false})
// ---- settings of the top view: kept in the browser, changed on the fly
let keep;function setView(k,v){view[k]=clamp(v,VIEW[k][2],VIEW[k][3]);const r=$('v-'+k);r.value=view[k];r.nextElementSibling.textContent=+(+view[k]).toFixed(k==='ahead'?2:k==='range'?1:0)+VIEW[k][1];clearTimeout(keep);keep=setTimeout(()=>{try{localStorage.setItem('fighter-view',JSON.stringify(view))}catch{}},200)}
for(const [k,[t,,a,b,st]] of Object.entries(VIEW)){const l=document.createElement('label'),r=document.createElement('input'),o=document.createElement('output');r.type='range';r.id='v-'+k;r.min=a;r.max=b;r.step=k==='tilt'||k==='range'?'any':st;l.append(t,r,o);$('sliders').append(l);r.oninput=()=>setView(k,Math.round(r.value/st)*st);r.onchange=()=>r.blur();setView(k,view[k])}
$('v-reset').onclick=()=>{for(const k in VIEW)setView(k,VIEW[k][5]);$('v-reset').blur()};const panel=()=>{$('view-set').hidden=!$('view-set').hidden};$('v-close').onclick=()=>{panel();$('v-close').blur()};$('v-open').onclick=()=>{$('view-set').hidden=false;$('v-open').blur()}
function pause(on){paused=on;$('start').hidden=!on;$('go').textContent='Продолжить';if(on)drop()}
// ---- choice of the map and the picture of it
const sheet=(w,h,k,draw)=>{const c=document.createElement('canvas');c.width=w*k;c.height=h*k;const g=c.getContext('2d');g.scale(k,k);draw(g);return c}
const chart=big=>sheet(720,532,2,g=>{g.fillStyle='#16282e';g.fillRect(0,0,720,532);Plan.drawPlan(g,{labels:big})}),charts={}
const drawChart=()=>{charts.small=chart(false);charts.big=chart(true);$('map-island').querySelector('canvas').getContext('2d').drawImage(charts.small,0,0,288,213)}
const rangeCard=g=>{g.fillStyle='#807559';g.fillRect(0,0,288,213);g.translate(144,196);g.scale(3.2,-3.2);g.fillStyle='#c4c2b8';for(const s of kits.range.lists.solids)g.fillRect(-s.x1,s.z0,s.x1-s.x0,s.z1-s.z0);g.fillStyle='#c2452d';for(const t of kits.range.lists.targets){g.beginPath();g.arc(-t.p.position.x,t.p.position.z,.9,0,7);g.fill()}}
for(const k in kits){const b=document.createElement('button'),c=document.createElement('canvas'),t=document.createElement('b'),n=document.createElement('small');b.id='map-'+k;c.width=288;c.height=213;t.textContent=kits[k].title;n.textContent=kits[k].note;b.append(c,t,n);b.onclick=()=>choice(k);$('maps').append(b)}
rangeCard($('map-range').querySelector('canvas').getContext('2d'));drawChart();document.fonts.load('700 11px Inter').then(drawChart)
let loading=false,chosen='range';const mark=()=>{for(const k in kits)$('map-'+k).setAttribute('aria-pressed',k===chosen)};mark()
async function choice(k){if(loading)return;const old=chosen;chosen=k;mark();loading=true;const go=$('go'),text=begun?'Продолжить':'Начать';go.disabled=true;go.textContent='Загрузка карты…';$('msg').textContent=HELLO
 try{await setLevel(k);try{localStorage.setItem('fighter-map',k)}catch{}}catch(e){console.error(e);chosen=old;mark();$('msg').textContent='Карта не загрузилась: '+(e?.message||e)}
 loading=false;$('mini').hidden=!level.kit;$('big').hidden=true;if(ready){go.disabled=false;go.textContent=text}else go.textContent='Загрузка…'}
const HELLO=$('msg').textContent
function drawMini(){if(!level.kit)return;const big=!$('big').hidden,c=$(big?'big-map':'mini-map'),g=c.getContext('2d'),w=c.width,h=c.height,[x,y]=Plan.toPlan(man.pos.x,man.pos.z),k=big?w/720:w/250,X=big?0:w/2-x*k,Y=big?0:h/2-y*k
 g.setTransform(1,0,0,1,0,0);g.fillStyle='#16282e';g.fillRect(0,0,w,h);g.setTransform(k,0,0,k,X,Y);g.drawImage(big?charts.big:charts.small,0,0,720,532)
 for(const t of targets)if(!t.down){const [a,b]=Plan.toPlan(t.p.position.x,t.p.position.z);g.beginPath();g.arc(a,b,big?3:4,0,7);g.fillStyle='#ff5b3c';g.fill();g.strokeStyle='#1a0d08';g.lineWidth=1;g.stroke()}
 g.translate(x,y);g.rotate(-man.yaw);const z=big?1:1.3;g.beginPath();g.moveTo(0,-9*z);g.lineTo(6*z,7*z);g.lineTo(0,3.5*z);g.lineTo(-6*z,7*z);g.closePath();g.fillStyle='#fff';g.fill();g.lineWidth=1.4;g.strokeStyle='#0b1319';g.stroke();const n=Plan.zoneAt(man.pos.x,man.pos.z);if($('zone').textContent!==n)$('zone').textContent=n}
let begun=false;$('go').onclick=e=>{if(!ready)return;ac??=new AudioContext;ac.resume();mouse.x=e.clientX||innerWidth/2;mouse.y=e.clientY||innerHeight/2;pause(false);if(!begun){begun=true;emit('start')}}
function die(how){if(man.dead)return;man.dead={how:how==='Смерть'?'death':'fall',t:0};man.reload=man.throwing=man.swap=man.jump=man.land=-1;man.want=null;man.arming=false;mouse.fire=false;release();emit('death')}

function fire(now,target){
 const g=GUN[man.weapon];if(man.ammo[man.weapon]<=0){man.want=null;snd.click();emit('empty');PRESS.KeyR();return}
 man.ammo[man.weapon]--;man.fired=now;man.kick=1;man.want=null;if(mouse.aim){rig.pitch=clamp(rig.pitch+.005,-1.32,1.2);rig.yaw+=(Math.random()-.5)*.005}snd.shot()
 const from=nozzle(),dir=target.clone().sub(from).normalize(),far=Math.tan(spread()/57.3)*Math.random()**.7,turn=Math.random()*Math.PI*2,sx=V().crossVectors(dir,UP).normalize(),sy=V().crossVectors(sx,dir);dir.addScaledVector(sx,Math.cos(turn)*far).addScaledVector(sy,Math.sin(turn)*far*(mouse.aim?1:.6)).normalize();man.bloom=Math.min(g.most,man.bloom+g.climb)
 ray.set(from,dir);ray.far=g.range;const h=ray.intersectObjects(visible(),false)[0],to=h?h.point:from.clone().addScaledVector(dir,Math.min(120,g.range))
 flash.position.copy(from);flash.intensity=14;puff(from,V(),0xffd27a,.26,.045,1,0,true);puff(from,V(0,.4,0),night?0x2a3038:0xb8b4aa,.1,.5,5)
 const t=tracers[ti++%8];t.m.position.lerpVectors(from,to,.5);t.m.scale.z=to.distanceTo(from);t.m.lookAt(to);t.m.visible=true;t.t=0
 let what='';if(h){const n=h.face.normal.clone().transformDirection(h.object.matrixWorld),u=h.object.userData;for(let i=0;i<4;i++)puff(h.point,n.clone().multiplyScalar(1+rnd()).add(V(rnd()-.5,rnd()*.8,rnd()-.5)),u.target?0xffe0a0:0xa89a7c,.08,.4,4,2)
  if(u.target){if(!u.target.down)knock(u.target);what='target'}else if(u.barrel){if(--u.barrel.hp<=0)blow(u.barrel);what='barrel'}else{const d=holes[hi++%60];d.position.copy(h.point).addScaledVector(n,.004);d.lookAt(v1.copy(h.point).add(n));d.visible=true}}
 emit('shot',{ammo:man.ammo[man.weapon],weapon:man.weapon,hit:what,point:to.toArray()});if(!man.ammo[man.weapon])PRESS.KeyR()
}
const nozzle=()=>(man.weapon==='rifle'?muzzle.position.clone():V(0,.056,.17)).applyMatrix4(held().matrix),held=()=>man.weapon==='rifle'?gun:pistol
function arc(p,goal){const g=goal.clone().sub(p),d=Math.hypot(g.x,g.z),k=Math.min(1,24/(d||1)),t=clamp(d*k/17,.55,1.45);return {v:V(g.x*k/t,(g.y+.05+4.9*t*t)/t,g.z*k/t),t}}
function toss(){                                            // from the open hand, on an arc that ends at the chosen spot
 man.thrown=true;man.grenades--;man.refill=now+4;const p=nade.position.clone(),{v,t}=arc(p,man.goal),m=new T.Mesh(nadeGeo,nadeMat);m.position.copy(p);m.castShadow=true;scene.add(m);nades.push({m,v,t:t+.55});nade.visible=false;emit('grenade',{from:p.toArray(),left:man.grenades})}
// a turned box keeps its size around zero plus a centre and the sine and cosine of its angle
const into=(s,p)=>{if(!s.c)return p;const x=p.x-s.cx,z=p.z-s.cz;return {x:s.c*x-s.s*z,y:p.y,z:s.s*x+s.c*z}}
function floorAt(at,r=.2){let y=level.floor?.(at)??0;for(const s of solids){if(!live(s))continue;const p=into(s,at);if(p.x>s.x0-r&&p.x<s.x1+r&&p.z>s.z0-r&&p.z<s.z1+r&&s.y1<=p.y+.32)y=Math.max(y,s.y1)}return y}
const live=s=>!barrels.some(b=>b.s===s&&!b.on)
function collide(at){const r=.34;for(const s of solids){if(!live(s)||at.y+.3>=s.y1||at.y+1.7<=s.y0)continue;const p=into(s,at),back=()=>{if(p!==at){at.x=s.cx+s.c*p.x+s.s*p.z;at.z=s.cz-s.s*p.x+s.c*p.z}};const x=clamp(p.x,s.x0,s.x1),z=clamp(p.z,s.z0,s.z1);let dx=p.x-x,dz=p.z-z;const d=Math.hypot(dx,dz);if(d>=r)continue;if(d>1e-5){p.x=x+dx/d*r;p.z=z+dz/d*r;back()}else{const e=[[p.x-s.x0,-1,0],[s.x1-p.x,1,0],[p.z-s.z0,0,-1],[s.z1-p.z,0,1]].sort((a,b)=>a[0]-b[0])[0];p.x+=e[1]*(e[0]+r);p.z+=e[2]*(e[0]+r);back()}}}

let now=0,wasSprint=false;const miss={r:0,l:0}
function step(dt){
 now+=dt;man.sighted=damp(man.sighted,mouse.aim?1:0,mouse.aim?11:20,dt);if(now-man.fired>GUN[man.weapon].interval*1.25)man.bloom=damp(man.bloom,0,5,dt);const K=(...c)=>c.some(c=>keys.has(c))?1:0
 follow(dt);look((K('ArrowRight')-K('ArrowLeft'))*dt*390,(K('ArrowDown')-K('ArrowUp'))*dt*310)
 let f=K('KeyW')-K('KeyS'),r=K('KeyD')-K('KeyA');if(man.dead)f=r=0;const len=Math.hypot(f,r)||1;f/=len;r/=len;const go=!!(f||r),fight=!man.dead&&!man.arming&&man.throwing<0&&man.reload<0&&man.swap<0&&(mouse.aim||mouse.fire||man.want||now-man.fired<.7),face=fight||man.arming||man.throwing>=0
 man.sprint=!!(go&&K('ShiftLeft','ShiftRight')&&!man.crouch&&!face&&man.reload<0&&man.swap<0);if(man.sprint&&!wasSprint)emit('sprint');wasSprint=man.sprint
 const gait=man.crouch?'sneak':man.sprint?'sprint':mouse.aim||man.throwing>=0?'walk':'jog',sp=SPEED[gait]
 v1.set(Math.sin(rig.yaw)*f-Math.cos(rig.yaw)*r,0,Math.cos(rig.yaw)*f+Math.sin(rig.yaw)*r).multiplyScalar(go?sp:0)
 const k=man.ground?11:1.5;man.vel.x=damp(man.vel.x,v1.x,k,dt);man.vel.z=damp(man.vel.z,v1.z,k,dt);const px=man.pos.x,pz=man.pos.z;man.pos.x+=man.vel.x*dt;man.pos.z+=man.vel.z*dt
 collide(man.pos);level.hold(man.pos,{x:px,z:pz});if(dt>0){const ax=(man.pos.x-px)/dt,az=(man.pos.z-pz)/dt;if(Math.hypot(ax,az)<Math.hypot(man.vel.x,man.vel.z)){man.vel.x=ax;man.vel.z=az}}
 // the jump: push off, fold the legs, stretch them towards the ground, absorb
 const LP=JUMP[man.leap??='jumpS'];if(man.jump>=0&&!man.airborne){man.jump+=dt;man.jt=LP.off*Math.min(1,man.jump/LP.pre);if(man.jump>=LP.pre){man.vy=LEAP;man.ground=false;man.airborne=true;man.air=0}}else if(man.airborne)man.air+=dt
 const fl=floorAt(man.pos);man.vy-=PULL*dt;man.pos.y+=man.vy*dt
 if(man.pos.y<=fl){if(!man.ground&&man.vy<-1.5){snd.step(2);if(man.airborne)man.land=0;emit('land')}man.pos.y=fl;man.vy=0;if(!man.ground){man.jump=-1;man.airborne=false}man.ground=true}else if(man.pos.y>fl+.05||man.vy>0)man.ground=false
 const v=Math.hypot(man.vel.x,man.vel.z);man.moving=clamp(v/1.2,0,1)
 const toAim=Math.atan2(aimAt.x-man.pos.x,aimAt.z-man.pos.z);if(!man.dead){let y=man.yaw;if(mouse.aim)y=rig.yaw;else if(man.throwing>=0)y=Math.atan2(man.goal.x-man.pos.x,man.goal.z-man.pos.z);else if(face)y=toAim;else if(v>.4)y=Math.atan2(man.vel.x,man.vel.z);man.yaw+=wrap(y-man.yaw)*(1-Math.exp(-(face?16:11)*dt))}
 // weights of the movement clips from the actual velocity in the man's own axes
 const s=Math.sin(man.yaw),c=Math.cos(man.yaw),fw=(man.vel.x*s+man.vel.z*c)/(v||1),lf=(man.vel.x*c-man.vel.z*s)/(v||1),g={};for(const n in w)g[n]=0
 g[man.crouch?'crouch':'idle']=1-man.moving;const D={F:Math.max(0,fw),B:Math.max(0,-fw),L:Math.max(0,lf),R:Math.max(0,-lf)};if(gait==='sprint')D.F=1,D.B=D.L=D.R=0;const sum=D.F+D.B+D.L+D.R||1;for(const d in D)if(D[d]&&gait+d in g)g[gait+d]+=man.moving*D[d]/sum
 let tot=0,str=0,mv=0;for(const n in w){w[n]=damp(w[n],g[n],10,dt);tot+=w[n];if(STRIDE[n]){str+=w[n]*STRIDE[n];mv+=w[n]}}for(const n in w)w[n]/=tot
 const old=man.phase;if(mv>.02&&man.ground)man.phase+=v*dt/(str/mv);if(man.ground&&v>.6&&Math.floor(old*2)!==Math.floor(man.phase*2)){snd.step(gait==='sneak'?.4:gait==='sprint'?1.3:1);emit('step',{gait})}
 // one-off motions
 for(const n in ONCE)put(n,0,0,0);
 let rl=0,th=0,dd=0,hang=0
 if(man.reload>=0){const G=GUN[man.weapon],D=G.reload;man.reload+=dt;rl=ease(Math.min(man.reload/.18,(D-man.reload)/.25));if(man.reload>=D){man.reload=-1;rl=0;man.ammo[man.weapon]=G.size;snd.click();emit('reloaded')}else put('reload',0,rl,man.reload/D*act.reload.d)}
 if(man.throwing>=0){                                       // rifle to the chest, right hand takes a grenade, throws, comes back to the grip
  man.throwing+=dt;const len=(THROW.to-THROW.from)/THROW.rate,t=man.throwing,c=THROW.from+t*THROW.rate;th=ease(Math.min(t/.2,(len+.28-t)/.28));hang=ease(Math.min(t/.16,(len+.28-t)/.22));put('throw',0,th,Math.min(THROW.to,c));man.clip=c;if(t>=len+.28){man.throwing=-1;th=hang=0}}
 man.ready=man.dead?0:damp(man.ready??0,man.arming?1:0,man.arming?13:7,dt);if(man.ready>.01){const k=ease(man.ready);if(k>th&&man.throwing<0)put('throw',0,k,THROW.from);th=Math.max(th,k);hang=Math.max(hang,k);if(man.throwing>=0)act.throw.up.setEffectiveWeight(th)}
 for(const n of ['death','fall'])if(man.dead?.how===n){man.dead.t+=dt;dd=clamp(man.dead.t/.15,0,1);put(n,dd,dd,man.dead.t)}
 if(man.airborne){const h=Math.max(0,man.pos.y-fl),left=(man.vy+Math.sqrt(Math.max(0,man.vy**2+2*PULL*h)))/PULL;man.jt=LP.off+(LP.touch-LP.off)*man.air/(man.air+left+1e-4)}   // the clip meets the ground together with the feet
 else if(man.land>=0){man.land+=dt;man.jt=LP.touch+man.land;if(man.land>LP.fade)man.land=-1}
 const jl=man.airborne||man.jump>=0?1:man.land>=0?1-ease(man.land/LP.fade):0;man.rest=damp(man.rest,jl,jl>man.rest?26:20,dt);const J=man.dead||man.rest<.01?0:man.rest;man.arms=damp(man.arms??0,jl,9,dt);const JA=man.dead||man.arms<.01?0:man.arms   // arms join the jump softer than legs
 // rifle at the shoulder in a fight: the trunk takes the firing stance while the legs keep their own business
 man.raise=damp(man.raise,fight?1:0,fight?17:7,dt);if(fight&&man.raise>.985)man.raise=1;const up=(1-dd)*(1-th)*(1-rl),lo=(1-dd)*(1-J),sh=man.raise;man.low=damp(man.low??0,man.crouch?1:0,12,dt)
 // trunk and arms: rifle or pistol, at ease, on the run, aimed, in a jump
 man.small=damp(man.small??0,man.weapon==='pistol'?1:0,18,dt);const sm=man.small,ease_=(1-sh)*up*(1-JA),run=clamp(w.jogF+w.jogL+w.jogR+w.jogB+w.sprintF,0,1)
 for(const n in w)put(n,w[n]*lo,w[n]*ease_*(1-sm),STRIDE[n]?(man.phase%1)*act[n].d:now%act[n].d);put('aim',0,sh*up*(1-man.low)*(1-sm),now%act.aim.d);put('aimC',0,sh*up*man.low*(1-sm),now%act.aimC.d)
 put('pAim',0,sh*up*sm,now%act.pAim.d);put('pLow',0,ease_*sm*(1-run),now%act.pLow.d);put('pRun',0,ease_*sm*(run-w.sprintF),(man.phase%1)*act.pRun.d);put('pSprint',0,ease_*sm*w.sprintF,(man.phase%1)*act.pSprint.d);if(J||JA){put(man.leap,J*(1-dd),JA*(1-sh)*up*(1-sm),man.jt);put(man.leap+'p',0,JA*(1-sh)*up*sm,man.jt)}
 bones.forEach((b,i)=>b.quaternion.copy(plain[i]));mixer.update(dt);bones.forEach((b,i)=>plain[i].copy(b.quaternion))
 root.position.copy(man.pos);root.rotation.y=man.yaw;root.updateMatrixWorld(true)
 arms(dt,rl,th,dd,hang)
 if((mouse.fire||man.want)&&fight&&man.raise>.8&&man.onAim&&now-man.fired>=GUN[man.weapon].interval)fire(now,mouse.fire||mouse.aim?aimAt:man.want)
 world(dt)
}
function arms(dt,rl,th,dd,hang){
 man.kick=damp(man.kick,0,16,dt);const free=1-dd,a=ease(man.raise)*free*(1-th)*(1-rl),R=B.RightHand,short=man.weapon==='pistol',e=1-Math.exp(-32*dt),ty=Math.atan2(aimDir.x,aimDir.z),tp=Math.asin(clamp(aimDir.y,-1,1))
 // the arms never swing through the body: the aim follows the turn of the man
 man.ay=man.yaw+clamp(wrap((man.ay??ty)+wrap(ty-(man.ay??ty))*e-man.yaw),-1,1);man.ap=(man.ap??tp)+(tp-(man.ap??tp))*e;const dir=fwd(man.ay,man.ap);man.onAim=Math.abs(wrap(ty-man.ay))<.12&&Math.abs(tp-man.ap)<.12
 if(man.swap>=0){man.swap+=dt;if(man.next&&man.swap>.2){man.weapon=man.next;man.next=null}if(man.swap>.45)man.swap=-1}
 const dip=man.swap<0?0:Math.sin(clamp(man.swap/.45,0,1)*Math.PI)
 // the trunk leans into a turn, forward when speeding up and back when braking
 {const s=Math.sin(man.yaw),c=Math.cos(man.yaw),h=1/Math.max(dt,1e-3),o=man.was??=man.vel.clone(),ax=(man.vel.x-o.x)*h,az=(man.vel.z-o.z)*h;o.copy(man.vel);const on=man.ground&&!man.dead?1:0;man.leanF=damp(man.leanF??0,clamp((ax*s+az*c)*.011,-.2,.16)*on,8,dt);man.leanS=damp(man.leanS??0,clamp((ax*c-az*s)*.014,-.2,.2)*on,8,dt)
 const k=(1-dd)*(1-.6*man.raise),X=V(c,0,-s),Z=V(s,0,c);if(k>.01)for(const b of [B.Spine,B.Spine1]){bend(b,X,man.leanF*.5*k);bend(b,Z,-man.leanS*.5*k)}}
 // chest and head
 const rt=V().crossVectors(dir,UP).normalize()
 if(free>.01){
  if(a>.01)for(let i=0;i<2;i++){const b=V(0,0,1).applyQuaternion(B.Spine1.getWorldQuaternion(new T.Quaternion).multiply(chestRest)),y=clamp(wrap(Math.atan2(dir.x,dir.z)-(short?-bladed.pAim:-(bladed.aim*(1-man.low)+bladed.aimC*man.low))-Math.atan2(b.x,b.z))*a,-1.3,1.3);bend(B.Spine,UP,y*.45);bend(B.Spine1,UP,y*.55)}
  if(a>.01){bend(B.Spine1,rt,Math.asin(clamp(dir.y,-1,1))*.55*a);bend(B.Spine1,rt,.02*man.kick)}
  const look=Math.atan2(dir.x,dir.z),hy=man.yaw+clamp(wrap(look-man.yaw),-1.1,1.1)*(man.raise>.1||mouse.aim?1:.6),hk=free*(1-rl*.65)*.85,hw=new T.Quaternion().setFromAxisAngle(UP,hy).multiply(q2.setFromAxisAngle(V(1,0,0),-clamp(Math.asin(clamp(dir.y,-1,1)),-.7,.6)*.85+(short?.05:.06)*a)).multiply(q3.setFromAxisAngle(V(0,0,1),(short?.02:.1)*a)).multiply(headRest);const nq=B.Neck.getWorldQuaternion(new T.Quaternion),h0=B.Head.getWorldQuaternion(new T.Quaternion);setWorld(B.Neck,h0.clone().slerp(hw,hk*.5).multiply(h0.clone().invert()).multiply(nq));if(a>.01&&!short)bend(B.Neck,rt,-.12*a);B.Head.getWorldQuaternion(h0);setWorld(B.Head,h0.slerp(hw,hk))
 }
 // where the weapon is
 const carried=M4().multiplyMatrices(R.matrixWorld,short?inHandP:inHand),u=V().crossVectors(rt,dir),basis=(o,d,uu,rr)=>M4().makeBasis(rr.clone().negate(),uu,d).setPosition(o);let W=carried
 if(a>.001){                                           // the butt sits in the shoulder, the sights come up to the eye
  const sh=B.RightArm.getWorldPosition(V()),p=V().setFromMatrixPosition(carried).addScaledVector(UP,short?.02:.045),fore=V().setFromMatrixColumn(carried,2).normalize();let d=dir.clone(),o;for(let i=0;i<2;i++){o=p.clone().sub(sh).applyQuaternion(new T.Quaternion().setFromUnitVectors(fore,d)).add(sh);d=aimAt.clone().sub(o.clone().addScaledVector(UP,.062)).normalize()}o.addScaledVector(d,-.022*man.kick);const r=V().crossVectors(d,UP).normalize();d.addScaledVector(UP,(short?.09:.012)*man.kick).normalize();W=mixM(carried,basis(o,d,V().crossVectors(r,d).normalize(),r),a)}
 if(dip)W.premultiply(M4().makeTranslation(0,-.22*dip,0))
 if(hang>0&&!short)W=mixM(W,M4().multiplyMatrices(B.LeftHand.matrixWorld,gripInv),hang)
 const weapon=held();weapon.matrix.copy(W);weapon.updateMatrixWorld(true);gun.visible=!hide&&!short;pistol.visible=!hide&&short&&hang<.4
 // hands come to the weapon
 const kr=Math.max(a,dip)*free*(1-th);miss.r=reach('Right',M4().multiplyMatrices(W,short?inHandPInv:inHandInv),kr>.02?1-(1-kr)**3:0,null)
 miss.l=reach('Left',M4().multiplyMatrices(W,short?gripPistol:grip),free*(1-rl)*(1-hang)*(short?a:1),null)
 // the grenade lies in the right palm until the arm is at its fastest
 if(man.arming||man.throwing>=0&&!man.thrown){nade.visible=!hide&&(man.arming?man.ready>.35:man.throwing>.1||man.ready>.35);nade.position.set(0,.085,0).applyMatrix4(R.matrixWorld);nade.position.setFromMatrixPosition(inHand).multiplyScalar(1.22).applyMatrix4(R.matrixWorld);R.getWorldQuaternion(nade.quaternion);if(man.throwing>=0&&man.clip>=THROW.release)toss()}else nade.visible=false
}
function world(dt){
 flash.intensity=damp(flash.intensity,0,40,dt);bang.intensity=damp(bang.intensity,0,9,dt);shake=damp(shake,0,4,dt)
 for(const p of puffs)if(p.t<p.life){p.t+=dt;const u=Math.min(1,p.t/p.life);p.v.y-=p.grav*dt;p.v.multiplyScalar(Math.exp(-2.5*dt));p.s.position.addScaledVector(p.v,dt);p.s.scale.setScalar(p.size*(1+p.grow*u));p.s.material.opacity=(1-u)*.8;if(u>=1)p.s.visible=false}
 for(const t of tracers)if(t.m.visible){t.t+=dt;t.m.material.opacity=1-t.t/.06;if(t.t>.06)t.m.visible=false}
 for(const t of targets){t.a=damp(t.a,t.down?1.5:0,t.down?14:7,dt);t.p.rotation.x=t.a}
 for(let i=nades.length;i--;){const n=nades[i],p=n.m.position;n.t-=dt;n.v.y-=9.8*dt;const y=floorAt(p,0),ox=p.x,oz=p.z;p.addScaledVector(n.v,dt);if(p.y<y+.045){p.y=y+.045;n.v.y=Math.abs(n.v.y)*.35;n.v.x*=.12;n.v.z*=.12}for(const s of solids){if(!live(s))continue;const l=into(s,p);if(l.x>s.x0&&l.x<s.x1&&l.z>s.z0&&l.z<s.z1&&l.y<s.y1-.02&&l.y>s.y0){const o=into(s,{x:ox,y:p.y,z:oz}),side=o.x<=s.x0||o.x>=s.x1,c=s.c??1,q=s.s??0,vx=(c*n.v.x-q*n.v.z)*(side?-.4:1),vz=(q*n.v.x+c*n.v.z)*(side?1:-.4);n.v.x=c*vx+q*vz;n.v.z=c*vz-q*vx;p.x=ox;p.z=oz}}n.m.rotation.x+=9*dt;if(n.t<=0){scene.remove(n.m);nades.splice(i,1);explode(p.clone())}}
 if(running)drill+=dt
}
const ring=new T.Mesh(new T.RingGeometry(.42,.5,40),new T.MeshBasicMaterial({color:0xffc259,transparent:true,opacity:.85,depthWrite:false}));ring.rotation.x=-Math.PI/2;ring.visible=false;scene.add(ring)
const DOTS=16,path=new T.InstancedMesh(new T.SphereGeometry(.045,8,6),new T.MeshBasicMaterial({color:0xffc259,transparent:true,opacity:.9}),DOTS);path.frustumCulled=false;path.visible=false;scene.add(path)
const cr=[...$('cross').children];let gap=14;const set=(e,h)=>{if(e.h!==h){e.h=h;e.innerHTML=h}}
function hud(dt){{const c=man.pos.clone().add(V(0,1.4,0)),reach=aimAt.distanceTo(c),eye=aimAt.distanceTo(camera.position),px=Math.tan(spread()/57.3)*reach/Math.max(1,eye)*innerHeight/2/Math.tan(camera.fov/114.6);gap=damp(gap,clamp(4+px,5,innerHeight*.2)+(man.arming?0:man.kick*3),22,dt)};cr[0].style.top=-gap-9+'px';cr[1].style.top=gap+'px';cr[2].style.left=-gap-9+'px';cr[3].style.left=gap+'px';const x=mouse.aim?innerWidth/2:mouse.x,y=mouse.aim?innerHeight/2:mouse.y;$('cross').style.transform=`translate(${x}px,${y}px)`;$('cross').hidden=paused||!!man.dead||front;$('cross').classList.toggle('nade',man.arming)
 if(man.grenades<3&&now>man.refill&&man.throwing<0){man.grenades=3;emit('supply')}
 ring.visible=path.visible=(man.arming||man.throwing>=0&&!man.thrown)&&!front;if(ring.visible){const goal=man.throwing>=0?man.goal:cursor,p=man.pos.clone().add(V(0,man.crouch?1.45:1.95,0)),{v,t}=arc(p,goal),m=M4();for(let i=0;i<DOTS;i++){const u=t*(i+1)/DOTS;m.makeTranslation(p.x+v.x*u,p.y+v.y*u-4.9*u*u,p.z+v.z*u);path.setMatrixAt(i,m)}path.instanceMatrix.needsUpdate=true;ring.position.set(p.x+v.x*t,p.y+v.y*t-4.9*t*t-.02,p.z+v.z*t)}
 set($('bullets'),`<b>${man.ammo[man.weapon]}</b>${man.reload>=0?'Смена…':GUN[man.weapon].title}<kbd>R</kbd>`)
 for(const b of $('inventory').children){const k=b.dataset.item;b.classList.toggle('on',man.arming||man.throwing>=0?k==='grenade':(man.next??man.weapon)===k);b.disabled=k==='grenade'&&!man.grenades;set(b.lastElementChild,LABEL[k]+(k==='grenade'?' ×'+man.grenades:''))}
 set($('hint'),man.dead?'Enter  Вернуться в строй':man.arming?'ЛКМ · Бросить гранату':'ПКМ  Прицел　 ЛКМ  Огонь　 H  Подсказки')
 $('drill').textContent=running?`Мишени: ${targets.filter(t=>!t.down).length} · ${drill.toFixed(1)} с`:''
 for(const k of $('keys').querySelectorAll('kbd'))k.classList.toggle('on',k.codes.some(c=>keys.has(c)||mouse[c]===true))}
let last=performance.now()
function frame(t){const real=Math.min(.05,(t-last)/1000);last=t;if(ready){place();if(!paused){slow=damp(slow,want,8,real);track();step(real*slow)}hud(real);drawMini()}level.kit?.update(camera,man.pos,t/1000);draw()}
{let k=new URLSearchParams(location.search).get('map');if(!k)try{k=localStorage.getItem('fighter-map')}catch{}if(k==='island'&&(!TEST||location.search))choice(k)}
if(TEST)window.demo={T,scene,renderer,kits,setLevel,drawMini,get level(){return level},solids,shootable,view,setView,spread,man,keys,mouse,rig,press,trigger,shoulder,release,choose,step(n,dt=1/60){for(let i=0;i<n;i++){place();track();step(dt);hud(dt)}place();level.kit?.update(camera,man.pos,now);draw()},get ready(){return ready},w,B,V,targets,camera,nades,miss,nade,aimAt,cursor:()=>cursor,
 line(){const m=nozzle(),b=(man.weapon==='rifle'?V(muzzle.position.x,muzzle.position.y,0):V(0,.056,0)).applyMatrix4(held().matrix),d=m.clone().sub(b).normalize(),t=aimAt.clone().sub(b).normalize();return Math.acos(clamp(d.dot(t),-1,1))*57.3},pos:n=>B[n].getWorldPosition(V()).toArray(),render(){level.kit?.update(camera,man.pos,now);draw()}};else renderer.setAnimationLoop(frame)
