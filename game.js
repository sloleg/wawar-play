import {drawTransmission,updateSignal} from './transmission.js';
import {attitude,descentSpeed,drain,flightStep,remaining,restingHeight,signalStrength} from './fpv.js';
import {angleDelta,facing,startJump,turn,updateJump} from './motion.js';
import {accuracy,bodyPoint,crosshair,frameOverhead,scatter,sight,shot} from './aim.js';
import {makeEffects,SPEED} from './effects.js';
import * as T from './three.js';
import {makeView} from './engine.js';
import {landscape,wreck,hurt,rally} from './world.js';
import {soldier,drone} from './people3.js';
import {loadTroops,trooper} from './troops.js';
const $=id=>document.getElementById(id),icon=s=>'<svg><use href="#i-'+s+'"/></svg>',touch=matchMedia('(pointer:coarse)').matches;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b)),pi=Math.PI,tau=2*pi,sin=Math.sin,cos=Math.cos,dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),dir=(a,b)=>Math.atan2(a.x-b.x,a.z-b.z);
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),lerp=(x,y,n)=>x+(y-x)*n,damp=(x,y,rate,dt)=>lerp(x,y,1-Math.exp(-rate*dt));
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const white='#fbfaf3',gold='#ffc160',blue='#89efff',red='#ff8567',mint='#a8f4be';
const sc=new T.Scene(),cam=new T.PerspectiveCamera(54,1,.12,210),ray=new T.Raycaster(),flat=new T.Plane(v(0,1,0),0);
const screen=$('view'),fx=$('fx'),ctx=fx.getContext('2d'),mi=$('small').getContext('2d');
let W,H,dpr,view,world,nav,hero,ally,inj,quadcopter,threat,paused='',keys=new Set,stick={x:0,z:0},heldY=0,pointer=null;
let stage,air,thermal,follow,shoulder,binoc,yaw,dip,distance,camPitch,fpYaw,fpPitch,fpv,vel,time,dtOld=0,batt,deadline,ammo,spare,reload,hp,kits,scan,bandage,lock,cold,way,attack,toastUntil,comms,repair,threatLife,pressFire=false,trigger=0,nextPath,frameCost=0,quiet=0,displayScale=0,gameEnd=false;
let routeYaw=null,aiming=false,queued=null,lookUntil=0,landed=false;
let audio=null,sound=false,buzz=null,buzzGain=null,noise=null,nextFoot=0;
const meet={x:-1.85,z:29.25},block={x:3.7,z:1.3};
const destinations=[meet,block,block,wreck,hurt,hurt,rally];
const aims=['Поговорите с Лисой','Запустите FPV-дрон','Уничтожьте броневик','Осмотрите подбитый БТР','Найдите раненого','Помогите механику','Выведите механика'];
const hints=['Связистка ждёт у бронемашины','Вражеский пост на дороге','Подлетите ближе и нажмите «Атака»','Проверьте дым у башни','Используйте тепловизор','Перевяжите раненого у БТР','Вернитесь к грузовику на юге'];
const walkTargets=[{x:-1.05,z:30.3},block,block,wreck,hurt,{x:-3.7,z:-24},rally];
const effects=makeEffects(),opponents=[];
const light=new T.PointLight(0xff9a47,0,19,1.8);
sc.add(light);
let armor, dive=null, stats, aimAssist=false, redAt=-9, inCombat=0, foxShot=0, shotAt=-2, lockTarget=null,flight=0;
let crouch=false,sprintOn=false,sprinting=false,sprintEnd=-9,cinemaTime=-2,ignition=null;
const gearNames=['Автомат','Аптечка','Отряд','FPV-дрон','Бинокль'];
$('gear').innerHTML=['rifle','kit','radio','fpv','bino'].map((k,i)=>'<button aria-label="'+gearNames[i]+'" title="'+gearNames[i]+' ['+(i+1)+']"><b>'+(i+1)+'</b>'+window.gear[k]+(i===1?'<small id="med"></small>':'')+'</button>').join('');
const slots=Array.from($('gear').children);
const source=()=>air?fpv:hero.pos;
function actor(kind,x,z){
 const m=kind==='drone'?drone():view.gpu?trooper(kind):soldier(kind);
 m.pos=m.root.position;m.pos.set(x,0,z);m.r=[];m.moving=0;m.root.traverse(o=>{if(o.isMesh){o.userData.dynamic=true;o.userData.heat=true}});
 sc.add(m.root);return m
}
function ping(a=480,b=790,t=.13,l=.035,type='sine'){
 if(!sound)return;let n=audio.currentTime,o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.value=a;o.frequency.exponentialRampToValueAtTime(b,n+t);g.gain.setValueAtTime(l,n);g.gain.exponentialRampToValueAtTime(.0001,n+t);o.connect(g);g.connect(audio.destination);o.start();o.stop(n+t)
}
function rustle(freq=.9,duration=.08,volume=.05){
 if(!sound)return;let n=audio.currentTime,o=audio.createBufferSource(),g=audio.createGain();o.buffer=noise;o.playbackRate.value=freq;g.gain.value=volume;g.gain.exponentialRampToValueAtTime(.0001,n+duration);o.connect(g);g.connect(audio.destination);o.start();o.stop(n+duration)
}
function audioSetup(){
 if(!audio){
  const A=window.AudioContext||window.webkitAudioContext;if(!A)return note('Браузер не поддерживает звук');
  audio=new A();buzz=audio.createOscillator();buzz.type='triangle';buzzGain=audio.createGain();buzzGain.gain.value=0;buzz.connect(buzzGain);buzzGain.connect(audio.destination);buzz.start();
  noise=audio.createBuffer(1,audio.sampleRate,audio.sampleRate);let b=noise.getChannelData(0),last=0;
  for(let i=0;i<b.length;i++){last=.66*last+.34*(2*Math.random()-1);b[i]=last}
 }
 audio.resume();sound=!sound;ping();refresh();note(sound?'Звук включён':'Звук выключен')
}
function note(msg,t=2.3){$('notice').hidden=false;$('notice').textContent=msg;toastUntil=time+t}

function say(from,line){
 const feed=$('radioFeed');feed.classList.toggle('fox',from==='Лиса');
 feed.innerHTML='<b>'+from+'</b>'+line;feed.hidden=false;comms=time+6;ping(720,500,.18,.044)
}
function talk(){
 if(stage||gameEnd||paused)return;
 clear();hero.r=[];way=null;paused='talk';$('intro').hidden=false;
 $('stage').classList.add('talking');$('accept').focus({preventScroll:true});quiet=0;
}
function accept(){
 if(paused!=='talk')return;
 close();step(1)
}
function resetBattle(){
 Object.assign(armor,{live:true,confirmed:false});world.target.visible=true;world.burnt.visible=false;
 for(const [i,o] of opponents.entries()){
  o.pos.copy(o.home);o.root.rotation.set(0,pi+.36*sin(i),0);o.r=[];o.live=i<4;o.life=3;o.fall=-10;
  o.moving=0;o.root.visible=o.live;o.fireAt=0;o.seen=-20;o.choose=1+i*.28;o.chase=false;o.volleys=0;o.side=i%2?1:-1;o.revive?.();o.update(0,0,false)
 }
 dive=null;flight=0;light.intensity=0;effects.reset();aimAssist=false;lockTarget=null;
 foxShot=0;ignition=null;inCombat=redAt=shotAt=cinemaTime=-9;sprinting=false;sprintEnd=-9;setCrouch(false);setSprint(false);
 stats={strikes:0,foes:0,fox:0,fpv:0};
 $('stage').classList.remove('diving');$('attackLabel').hidden=true
}
function clear(){keys.clear();pointer=null;if(typeof held!=='undefined'){held=null;aim(false)}queued=null;heldY=0;stick={x:0,z:0};$('knob').style.transform='none';pressFire=false}
function reset(){
 close();routeYaw=null;time=0;stage=0;air=false;thermal=false;shoulder=false;binoc=false;follow=true;gameEnd=false;
 distance=13.7;dip=.65;yaw=.29;camPitch=.15;fpYaw=0;fpPitch=.31;
 batt=100;deadline=0;ammo=30;spare=90;reload=0;hp=100;kits=3;
 scan=bandage=0;lock=false;cold=0;way=null;attack=0;nextPath=0;repair=0;trigger=0;nextFoot=0;
 threatLife=3;threat.root.visible=false;
 hero.pos.set(0,0,31);hero.leap=null;hero.airborne=false;bloom=0;hero.root.rotation.y=0;ally.pos.set(meet.x,0,meet.z);ally.root.rotation.y=dir(ally.pos,hero.pos);
 inj.pos.set(hurt.x,0,hurt.z);inj.root.rotation.y=2.9;
 for(let o of [hero,ally,inj]){o.r=[];o.moving=0;o.update(0,0,o===inj)}
 landed=false;fpv=quadcopter.pos;fpv.set(.8,0.12,16.9);vel=v();quadcopter.root.visible=true;threat.pos.set(7,4,-10);
 $('notice').hidden=true;$('radioFeed').hidden=true;resetBattle();refresh();talk();camera();quiet=0
}
function refresh(){
 $('stage').classList.toggle('flying',air);$('gr').hidden=air;$('air').hidden=!air;
 $('count').textContent='0'+(stage+1)+' / 07';
 $('objective').textContent=(!air&&stage>=2&&stage<=4)?'Запустите FPV-дрон':aims[stage];
 $('hint').textContent=(!air&&stage===3)?'Смените дрон и летите к башне':(!air&&stage===4)?'Вернитесь к тепловому следу':hints[stage];
 $('sortie').textContent='FPV–'+String(flight).padStart(2,'0');
 $('steps').innerHTML=destinations.map((_,i)=>'<i class="'+(i<=stage?'done':'')+'"></i>').join('');
 $('camera').hidden=air;$('thermal').classList.toggle('active',thermal);
 $('fire').hidden=air;$('med').textContent='×'+kits;
 $('hp').textContent=hp;$('hpbar').style.width=hp+'%';$('hpbar').style.background=hp<40?red:mint;
 $('ammo').textContent=String(ammo).padStart(2,'0');$('ammo').style.color=ammo<6?red:white;
 $('stock').textContent='/ '+spare;$('gun').textContent=reload?'СМЕНА':'АК-12';
 $('keys').textContent=touch?'Коснитесь земли для движения':binoc?'Обзор мышью    ·    5   Закрыть бинокль':'WASD   Ходьба　 Shift   Бег　 C   Присесть　 ЛКМ   Огонь　 ПКМ   Прицел';
 $('sound').innerHTML=icon(sound?'sound':'mute');$('sound').title=sound?'Выключить звук':'Включить звук';
 $('camera').classList.toggle('active',shoulder);
 slots.forEach((s,i)=>{s.classList.toggle('active',binoc?i===4:i===0);s.classList.toggle('ready',i===3&&stage>0&&stage<5||i===1&&stage===5)});
 screen.classList.toggle('thermal',thermal);
 $('timer').hidden=stage<5||air||gameEnd;
}

function step(n){
 stage=n;scan=bandage=0;lock=false;aimAssist=false;quiet=0;ping(630,1050,.24);
 if(n===1){say('Лиса','Я рядом. Запускай FPV, броневик стоит на дороге.')}
 if(n===2){say('Лиса','Вижу красные полосы на броне. Нажми на метку, чтобы подлететь.')}
 if(n===3){say('Лиса','Пост разбит. Вижу дым у башни. Запускай следующий дрон.')}
 if(n===4){say('Лиса','Машина пуста. Проверь обочину слева через тепловизор.')}
 if(n===5){land();deadline=time+150;follow=true;say('Север','Я у стены, слева от машины. Ранен. Нужна помощь.')}
 if(n===6){
   deadline=0;nextPath=0;attack=time+8;
   say('Лиса','К грузовику! С фланга идут ещё двое, над дорогой дрон.');
   for(const o of opponents.slice(4)){o.live=true;o.root.visible=true;o.choose=time+.2;o.fireAt=time+5}
 }
 refresh()
}
function fly(){
 if(dive||paused)return;
 if(air){land();return}
 if(!stage)return dist(hero.pos,meet)<3?talk():note('Сначала поговорите с Лисой');
 if(repair)return note('Завершите перевязку');
 if(batt<12)return note('Аккумулятор заряжается');
 clear();air=true;landed=false;binoc=false;hero.r=[];way=null;vel.set(0,0,0);
 flight++;aimAssist=false;fpv.set(hero.pos.x,8.5,hero.pos.z);quadcopter.root.visible=false;
 if(stage===1)step(2);
 lookAtTask();quiet=0;
 refresh();ping(160,600,.42)
}
function land(){
 if(dive)return;
 air=false;landed=false;lock=false;scan=0;thermal=false;aimAssist=false;clear();quadcopter.root.visible=false;quiet=0;refresh();ping(520,175,.27)
}
function flightPoint(){
 if(stage===2)return targetPoint(armor);
 if(stage>4){
  const o=nearestHostile(fpv);
  if(o)return targetPoint(o)
 }
 const q=stage>=4?hurt:wreck;
 return v(q.x,stage>=4?.97:2.55,q.z)
}
function lookAtTask(){
 quiet=0;
 const q=flightPoint();
 fpYaw=dir(fpv,q);fpPitch=clamp(Math.atan2(fpv.y-q.y,dist(fpv,q)),-.5,1.49);
}
function guide(){
 if(dive||!air)return;
 const q=flightPoint();
 aimAssist=dist(fpv,q)>(stage===2?17:11.5);
 lock=false;scan=0;lookAtTask();ping();
 if(aimAssist&&!touch)note('Лечу к метке. Ручное управление отменит курс.',2.1)
}
function castAim(){
 const p=stage===4?hurt:wreck,center=v(p.x,stage===4?.96:2.8,p.z),delta=center.clone().sub(fpv),len=delta.length();
 const facing=cam.getWorldDirection(v()).dot(delta.normalize());
 return {p,len,facing,ok:len<18.5&&facing>.94&&!nav.blocked(fpv,center,.01)}
}
function actionText(){
 if(gameEnd||dive)return '';
 if(air){
  if(stage===2){
   if(strikeReady(armor))return 'Атаковать броневик';
   return aimAssist?'Отменить подлёт':'Подлететь к цели'
  }
  if(stage>=5)return '';
  if(scan>0)return 'Анализ  '+Math.round(scan*100)+'%';
  if(stage===4&&!thermal)return 'Тепловизор';
  if(!castAim().ok)return aimAssist?'Отменить подлёт':dist(fpv,destinations[stage])>16?'Подлететь к цели':'Навести камеру';
  return stage===4?'Передать метку':'Осмотреть БТР'
 }
 if(!stage&&dist(hero.pos,meet)<3)return 'Поговорить с Лисой';
 if(stage>0&&stage<5)return stage===3&&flight===1?'Запустить второй FPV':'Запустить FPV';
 if(stage===5&&dist(hero.pos,hurt)<2.65)return bandage?'Перевязка  '+Math.floor(bandage*100)+'%':'Помочь механику';
 if(stage===6&&threatLife>0&&dist(hero.pos,threat.pos)<16)return 'Огонь по дрону';
 return ''
}
function action(){
 if(paused||dive)return;
 if(air){
   if(stage===2&&strikeReady(armor))return strike(armor);
   if(stage>=5)return lockTarget?strike(lockTarget):land();
   if(stage===4&&!thermal)return heatMode();
   if(aimAssist){aimAssist=false;return}
   if(stage===2||!castAim().ok){
     const q=flightPoint();
     if(fpv.distanceTo(q)>18.4&&dist(fpv,q)<15)return note('Снизьтесь. Удерживайте '+(touch?'«−»':'F'));
     guide();return
   }
   lock=true;ping();return
 }
 if(!stage&&dist(hero.pos,meet)<3){talk()}
 else if(stage>0&&stage<5)fly();
 else if(stage===5&&dist(hero.pos,hurt)<2.65){hero.r=[];way=null;repair=1}
 else if(stage===6&&threatLife>0&&dist(hero.pos,threat.pos)<16){shoot(null,true)}
 else routeTask()
}
function heatMode(){
 if(dive||!air)return;
 quiet=0;thermal=!thermal;lock=false;scan=0;refresh();ping(490,580);if(stage===4&&thermal)lookAtTask()
}
function go(p,who=hero){
 who.r=nav.path(who.pos.x,who.pos.z,p.x,p.z);
 if(who===hero){
   way=who.r.at(-1)||null;routeYaw=null;
   if(way&&dist(way,hero.pos)>7&&cos(dir(hero.pos,way)-yaw)<-.36)routeYaw=dir(hero.pos,way);
   ping(400,675,.1)
 }
}

function routeTask(){
 if(dive)return;
 if(air){guide();return}
 if(stage>0&&stage<5)return fly();
 if((stage===0||stage===5)&&actionText())return action();
 go(walkTargets[stage])
}
function heal(){
 if(stage===5&&dist(hero.pos,hurt)<2.65)return action();
 if(!kits||hp>=100)return note(hp===100?'Здоровье в норме':'Аптечки закончились');
 hp=Math.min(100,hp+45);kits--;refresh();note('Перевязка завершена');ping()
}
function refill(){if(air||reload)return;if(ammo===30||!spare)return note(!spare?'Боезапас исчерпан':'Магазин полон');reload=2.1;hero.reload?.(2.1);rustle(.45,.17,.12);refresh()}
function slot(i){
 if(paused)return;
 if(air){if(i===3)land();return}
 if(i===1)return heal();if(i===2)return panel('orders');if(i===3)return fly();
 quiet=0;if(i===4){binoc=!binoc;if(binoc){yaw=hero.root.rotation.y;camPitch=.095}}else{binoc=false;shoulder=false}
 refresh();ping()
}

function targetPoint(o){
 return o===armor?v(block.x,3.15,block.z):o===threat?o.pos.clone():o.pos.clone().add(v(0,1.21,0))
}
function targets(){
 const available=opponents.filter(o=>o.live);
 if(threatLife>0&&threat.root.visible)available.unshift(threat);
 return available
}
function nearestHostile(pos,max=100){
 const here=pos.clone();if(here.y===0)here.y=1.41;
 let best=null,score=max;
 for(const o of targets()){
   const p=targetPoint(o),n=p.distanceTo(here);
   if(n<score&&!nav.blocked(here,p,.01)){best=o;score=n}
 }
 return best
}
function strikeReady(o){
 if(!air||dive||!o||!o.root.visible||o===armor&&!armor.live||o===threat&&threatLife<=0||o!==armor&&o!==threat&&!o.live)return false;
 const target=targetPoint(o),delta=target.clone().sub(fpv),len=delta.length();
 if(len>26||nav.blocked(fpv,target,.04))return false;
 const gaze=v(-sin(fpYaw)*cos(fpPitch),-sin(fpPitch),-cos(fpYaw)*cos(fpPitch));
 return gaze.dot(delta.normalize())>.74&&Math.abs(delta.x*cos(fpYaw)-delta.z*sin(fpYaw))<Math.min(.62,.67*W/H)
}
function selectStrike(client=null){
 if(!air||dive)return null;
 if(!client&&stage===2&&strikeReady(armor))return armor;
 let score=Infinity,best=null;
 for(const o of (armor.live?[armor,...targets()]:targets())){
   if(!strikeReady(o))continue;
   const p=project(targetPoint(o));
   if(p.behind||p.x<0||p.x>W||p.y<0||p.y>H)continue;
   let d=Math.hypot((client?.x??W/2)-p.x,(client?.y??H/2)-p.y);
   if(client&&d>(o===armor?95:58))continue;
   if(d<score){score=d;best=o}
 }
 return best
}
function strike(o){
 if(!air||paused||dive)return;
 o=o||selectStrike();
 if(!strikeReady(o)){
   const possible=armor.live?armor:nearestHostile(fpv);
   if(!possible)return note('Нет доступных противников в поле зрения');
   const p=targetPoint(possible);
   fpYaw=dir(fpv,p);fpPitch=clamp(Math.atan2(fpv.y-p.y,dist(fpv,p)),-1.35,1.49);
   quiet=0;note(fpv.distanceTo(p)>26?'Цель далеко. Подлетите ближе.':'Удерживайте врага в кадре');return
 }
 landed=false;
 const origin=fpv.clone(),end=targetPoint(o);
 const d=end.distanceTo(origin);
 dive={o,start:time,origin,end,duration:clamp(.65+d*.045,.94,1.83),hit:false,from:v(),at:0};
 stats.strikes++;lock=false;scan=0;lockTarget=null;thermal=false;aimAssist=false;clear();vel.set(0,0,0);
 $('stage').classList.add('diving');$('attackLabel').hidden=false;$('attackLabel').textContent='FPV   /   АТАКА';
 ping(270,1150,dive.duration,.055,'triangle');refresh()
}
function burst(p,big=true){
 effects.burst(p,big?'strike':'drone',time);
 light.position.copy(p);light.position.y+=1.35;light.intensity=big?240:95;cinemaTime=time;
 ping(133,24,.94,.25,'sine');rustle(.25,.95,.8);rustle(.96,.27,.68);
 quiet=0
}
function defeat(o,by){
 if(o===threat){
  if(!threatLife)return;threatLife=0;threat.root.visible=false;
  if(by!=='fpv')burst(o.pos,false);
  say('Лиса','Дрон упал. Двигаемся к грузовику.');return
 }
 if(!o.live)return;
 o.live=false;o.r=[];o.life=0;o.fall=time;o.die?.();stats.foes++;if(by==='ally')stats.fox++;if(by==='fpv')stats.fpv++;
 if(by==='player')note('Противник обезврежен',1.25);
}
function hurtEnemy(o,by){
 if(o===threat){
   if(threatLife<=1)defeat(o,by);else threatLife--;
 }else if(--o.life<=0)defeat(o,by)
}
function updateDive(dt){
 const a=dive;
 let t=clamp((time-a.start)/a.duration,0,1);
 if(t<1||!a.hit){
   if(a.o.root.visible)a.end.copy(targetPoint(a.o));
   const u=t*(.55+t*.45);
   fpv.copy(a.origin).lerp(a.end,u);
   const ray=a.origin.clone().sub(a.end);ray.y=0;
   if(ray.lengthSq()<.001)ray.z=1;ray.normalize();
   const span=W/H<.82?15.6:10.4;
   const side=v(ray.z,0,-ray.x).multiplyScalar(span*.35);
   a.from.copy(a.end).addScaledVector(ray,span).add(side);a.from.y+=span*.56;
   for(let i=0;i<5&&nav.blocked(a.from,a.end,.01);i++)a.from.y+=2.1;
   quadcopter.root.visible=t>.48&&t<1;quadcopter.root.rotation.y=dir(a.origin,a.end);
 }
 if(t>=1&&!a.hit){
   a.at=time;a.hit=true;quadcopter.root.visible=false;
   const p=a.end.clone();p.y=Math.max(.65,p.y-.35);
   burst(p);
   if(a.o===armor){world.target.visible=false;world.burnt.visible=true;armor.live=false;ignition=time}
   const victims=targets().filter(o=>o===a.o||targetPoint(o).distanceTo(a.end)<5.4&&(!nav.blocked(a.end,targetPoint(o))||a.o===armor));
   for(const o of victims)defeat(o,'fpv');
   $('attackLabel').textContent=(a.o===armor?'БРОНЕВИК УНИЧТОЖЕН':a.o===threat?'ДРОН УНИЧТОЖЕН':'ЦЕЛЬ ПОРАЖЕНА')+(victims.length>1?'   ·   ×'+victims.length:'')
 }
 if(a.hit&&time-a.at>2.65){
   dive=null;$('stage').classList.remove('diving');$('attackLabel').hidden=true;batt=100;
   land();if(stage===2&&!armor.live)step(3);
   else if(stage===2)say('Лиса','Пост всё ещё держится. Следующий дрон готов.');
   else say('Лиса','Вижу попадание. Я на связи.')
 }
}
function damage(n){
 if(gameEnd||stage<2||dive)return;
 redAt=time;hp=Math.max(0,hp-n);rustle(.53,.19,.3);refresh();
 if(hp<=0)finish(false)
}
// Spread as in the 4v4 mode. The touch button aims by itself, its rounds stay closer to the target.
let bloom=0;const gunState=()=>({speed:hero.moving?hero.speed:0,aimed:aiming||shoulder,crouch,airborne:hero.airborne,bloom});
function shoot(p,auto=false){
 if(sprinting||time-sprintEnd<.16)return;
 if(trigger>0||paused||reload>0||air||binoc||repair||gameEnd)return;
 if(ammo<=0)return refill();
 if(!stage)return note('Сначала поговорите с Лисой');
 const a=hero.pos.clone();a.y=crouch?.98:1.37;
 let o=auto?nearestHostile(a,32):null;
 if(auto&&threat.root.visible&&dist(hero.pos,threat.pos)<16&&!nav.blocked(a,threat.pos))o=threat;
 const pixel=aiming||shoulder?{x:W/2,y:H/2}:p?.client;
 const b=o?targetPoint(o):pixel?sight(nav,cam,pixel,W,H,targets()).point:a.clone().addScaledVector(cam.getWorldDirection(v()),22);
 // First the body turns to the target, then the shot goes.
 hero.look=dir(a,b);lookUntil=time+1.25;if(!facing(hero.root.rotation.y,hero.look)){queued=[p,auto];return}
 queued=null;ammo--;trigger=.163;shotAt=time;quiet=0;hero.shoot?.(b);const tip=hero.muzzle?.();if(tip)a.copy(tip);else a.addScaledVector(b.clone().sub(a).normalize(),.75);
 const wide=scatter('rifle',gunState())*(auto?.4:1);bloom=Math.min(accuracy.rifle.most,bloom+accuracy.rifle.climb);
 const impact=shot(nav,a,b,targets(),wide);o=impact.victim;if(aiming||shoulder){camPitch-=.005;yaw+=(Math.random()-.5)*.005}
 const flight=view.gpu?a.distanceTo(impact.point)/SPEED:0;
 effects.trace(a,impact.point,'player',time);
 effects.burst(impact.point,o?'hit':world.surface?.(impact.point)??'dust',time+flight);
 if(o){hitAt=time+flight;hitKill=o===threat?threatLife<=1:o.life<=1}
 ping(220,36,.19,.1,'triangle');rustle(.78,.32,.46);
 if(o)hurtEnemy(o,'player');
 if(!ammo)refill();refresh()
}
function patrol(dt){
 const center=hero.pos.clone();center.y=air||repair||crouch?.86:1.28;
 for(const [i,o] of opponents.entries()){
   if(!o.live){
    if(o.fall>0&&o.root.visible){
      if(o.skinned){o.update(time,0,false);if(time-o.fall>14)o.root.visible=false}
      else{let t=clamp((time-o.fall)*1.95,0,1);o.root.rotation.x=1.53*t*t;o.pos.y=.19*t;
      if(time-o.fall>4.5)o.root.visible=false}
    }
    continue
   }
   const d=dist(o.pos,hero.pos);
   if(d>45&&!air)continue;
   const eye=targetPoint(o),sees=stage>=2&&d<(o.chase?23:crouch&&!air?11:18)&&!nav.blocked(eye,center);
   if(sees){
    if(!o.chase){o.chase=true;o.fireAt=time+2.6+i*.16;o.choose=time+.27;if(inCombat<time)say('Лиса','Контакт! Я прикрою. Держи огонь по красным меткам.')}
    o.seen=time;inCombat=time+4;
   }else if(o.chase&&time-o.seen>6)o.chase=false;
   if(time>=o.choose){
     o.choose=time+(o.chase?1.95:3.1)+.23*(i%3);
     o.side*=-1;
     if(o.chase&&d>8){
      const target=o.pos.clone().lerp(hero.pos,.32);target.x+=o.side*1.3;go(target,o)
     }else if(!o.chase)go({x:o.home.x+o.side*(i<2?.6:1.35),z:o.home.z+o.side*(i<2?.8:2)},o);
     else o.r=[]
   }
   if(d<6)o.r=[];
   o.look=o.chase&&time-o.seen<2.5?dir(o.pos,hero.pos):null;walk(o,0,0,o.chase?1.88:1.15,dt);
   if(sees){
    if(time>=o.fireAt&&!dive){
      o.fireAt=time+2.1+i*.083;
      const miss=((o.volleys++ +i)%(crouch&&!air?2:3)===0);
      const b=miss?center.clone().add(v(1.3*o.side,-.91,.73)):center;
      o.shoot?.(b);effects.trace(o.muzzle?.()??eye,b,'enemy',time);effects.burst(b,miss?world.surface?.(b)??'dust':'hit',time);rustle(.59,.19,.17);ping(145,48,.15,.058,'triangle');
      if(!miss)damage(air?4:7);if(gameEnd)return
    }
   }
   o.alert=time-o.seen<5;o.crouch=o.chase&&!o.moving&&i%2===1;o.update(time,o.moving,o.crouch)
 }
 if(!stage||dive)return;
 if(time>=foxShot){
   const o=nearestHostile(ally.pos,17.8);
   if(o&&o!==threat&&o.chase){
    const from=ally.pos.clone();from.y=1.36;const to=targetPoint(o);
    ally.look=dir(ally.pos,to);ally.lookUntil=time+1.3;if(Math.abs(Math.sin((ally.look-ally.root.rotation.y)/2))>.2)return;
    foxShot=time+1.68;
    ally.shoot?.(to);effects.trace(ally.muzzle?.()??from,to,'ally',time);effects.burst(to,'hit',time);
    hurtEnemy(o,'ally');rustle(.86,.21,.23)
   }else foxShot=time+.3
 }
}
function walk(man,dx,dz,max,dt){
 man.steady=man.look!=null;if(man.steady)man.root.rotation.y=turn(man.root.rotation.y,man.look,dt,true);
 let n=Math.hypot(dx,dz),ai=!n;
 if(ai&&man.r.length){
   const q=man.r[0];dx=q.x-man.pos.x;dz=q.z-man.pos.z;n=Math.hypot(dx,dz);
   if(n<.08){man.r.shift();man.moving=0;return}
 }
 man.moving=0;if(!n)return;
 let step=ai?Math.min(n,dt*max):Math.min(1,n)*dt*max;
 let p=nav.slide(man.pos.x,man.pos.z,dx/n*step,dz/n*step);
 if(dist(p,man.pos)<.00001){if(ai)man.r=[];return}
 const way=Math.atan2(-dx,-dz);if(man.look==null)man.root.rotation.y=turn(man.root.rotation.y,way,dt);
 man.heading=angleDelta(man.root.rotation.y,way);
 man.pos.set(p.x,man.leap?man.pos.y:0,p.z);man.moving=Math.min(1,max/3.6);man.speed=ai?max:max*Math.min(1,n)
}
function moveDrone(mx,mz,up,v0,dt){
 if(landed&&up<=0)return;
 landed=false;
 const down=up<0&&!mx&&!mz;
 const target=v(mx*v0,up*(down?descentSpeed(fpv.y,6):6),mz*v0).clampLength(0,aimAssist?v0*1.3:v0);
 const movement=flightStep(vel,target,dt);
 for(const axis of ['y','x','z']){
  const b=fpv.clone(),to=b[axis]+movement[axis];
  b[axis]=clamp(to,axis==='y'?restingHeight:-46,axis==='y'?24:46);
  if(b[axis]!==to)vel[axis]=0;
  if(!nav.blocked(fpv,b,.19))fpv.copy(b);else{vel[axis]=0;aimAssist=false;if(cold<=0){note('Препятствие. Поднимитесь выше',1.45);cold=2}}
 }
 batt=drain(batt,vel,dt);
 if(fpv.y===restingHeight&&up<=0){
  landed=true;vel.set(0,0,0);aimAssist=false
 }
}
function tick(dt){
 time+=dt;if(time>toastUntil)$('notice').hidden=true;if(time>comms)$('radioFeed').hidden=true;
 const on=key=>keys.has(key)?1:0;
 let dx=on('KeyD')-on('KeyA')+stick.x,dz=on('KeyS')-on('KeyW')+stick.z;
 const angle=air?fpYaw:yaw;let mx=dx*cos(angle)+dz*sin(angle),mz=dz*cos(angle)-dx*sin(angle);
 let shift=on('ShiftLeft')||on('ShiftRight');
 trigger-=dt;cold-=dt;light.intensity*=Math.exp(-dt*5);
 if(dive){updateDive(dt);quadcopter.update(time);return}
 if(reload>0){reload=Math.max(0,reload-dt);if(!reload){let k=Math.min(spare,30-ammo);spare-=k;ammo+=k;rustle(.5,.2,.14);refresh()}}
 if(air){
   if(dx||dz||heldY||on('KeyR')||on('KeyF')||on('ArrowLeft')||on('ArrowRight')||on('ArrowUp')||on('ArrowDown'))aimAssist=false;
   if(aimAssist){
     const q=flightPoint(),d=dist(fpv,q),stop=stage===2?15.5:10.4;
     lookAtTask();
     const speed=clamp((d-stop)*.38,0,1.3);
     mx=-sin(fpYaw)*speed;mz=-cos(fpYaw)*speed;
     if(d<stop+.45){aimAssist=false;mx=mz=0}
   }
   fpYaw+=(on('ArrowLeft')-on('ArrowRight'))*dt*1.65;
   fpPitch=clamp(fpPitch+dt*(on('ArrowDown')-on('ArrowUp')),-.62,1.49);
   const v0=shift?14:8.6;
   const up=on('KeyR')-on('KeyF')+heldY+(aimAssist?clamp((8.5-fpv.y)*.45,-1,1):0);
   moveDrone(mx,mz,up,v0,dt);
   if(!batt){land();note('Дрон вернулся на зарядку');return}
   if(lock){
    const f=castAim();
    if(!f.ok){lock=false;scan=0;note('Цель вышла из поля зрения')}
    else if((scan+=dt*.69)>=1)step(stage+1)
   }
 }else{
   if(dx||dz||!way||on('ArrowRight')||on('ArrowLeft')||pointer)routeYaw=null;
   if(routeYaw!==null){
     const delta=Math.atan2(sin(routeYaw-yaw),cos(routeYaw-yaw));
     yaw+=clamp(delta*(1-Math.exp(-dt*5.2)),-dt*3.1,dt*3.1);
     if(Math.abs(delta)<.008)routeYaw=null
   }
   yaw+=(on('ArrowLeft')-on('ArrowRight'))*dt*1.92;
   if(shoulder||binoc||aiming)camPitch=clamp(camPitch+dt*(on('ArrowDown')-on('ArrowUp')),-.61,.91);
   else dip=clamp(dip+dt*(on('ArrowDown')-on('ArrowUp')),.24,1.44);
   batt=Math.min(100,batt+dt*5);
   if(dx||dz){hero.r=[];way=null;repair=0;bandage=0}
   if(aiming||shoulder||binoc)hero.look=yaw;else if(time>lookUntil)hero.look=null;
   const wish=(shift||sprintOn)&&!aiming&&!binoc&&!repair&&(dx||dz||hero.r.length);
   if(wish&&crouch)setCrouch(false);
   if(time>shotAt+.17)bloom*=Math.exp(-dt*5);
   if(!repair)walk(hero,mx,mz,binoc||aiming?1.9:crouch?1.5:wish?5.7:3.85,dt);
   updateJump(hero,dt);hero.pitch=aiming||shoulder?-camPitch:0;
   const fast=!!wish&&hero.moving>0;if(sprinting&&!fast)sprintEnd=time;
   if(sprinting!==fast){sprinting=fast;$('fire').classList.toggle('off',fast)}
   if(sprintOn&&!(dx||dz||hero.r.length)&&time-sprintEnd>.7&&!sprinting)setSprint(false);
   hero.sprint=sprinting;if(sprinting)hero.look=null;hero.alert=aiming||shoulder||pressFire||inCombat>time;ally.alert=inCombat>time;
   if(!hero.r.length)way=null;
   if(hero.moving&&time>=nextFoot){rustle(.39,.2,.095);nextFoot=time+(sprinting?.26:crouch?.55:.37)}
   if((aiming||shoulder)&&(held||pressFire))shoot(null);else if(pressFire)shoot(null,true);else if(held)shoot(groundPoint(held.x,held.y));
   else if(queued){const q=queued;queued=null;shoot(...q)}
   if(repair&&stage===5){bandage+=dt*.42;if(bandage>=1){repair=0;step(6);note('Механик может идти. Прикройте его.');inj.root.rotation.y=pi;hp=Math.min(100,hp+15);refresh()}}
 }
 if(time>nextPath){
  nextPath=time+.62;
  if(stage>0&&follow&&dist(ally.pos,hero.pos)>2.85){
   const x=hero.pos.x+1.15,z=hero.pos.z+.77;
   go(nav.solid(x,z)?hero.pos:{x,z},ally);
  }
  if(stage===6&&dist(inj.pos,hero.pos)>2.1)go(hero.pos,inj)
 }
 if(!follow||dist(ally.pos,hero.pos)<1.9)ally.r=[];
 if(time>(ally.lookUntil??0))ally.look=null;walk(ally,0,0,5.25,dt);
 if(!stage)ally.root.rotation.y=turn(ally.root.rotation.y,dir(ally.pos,hero.pos),dt);
 patrol(dt);if(gameEnd)return;
 if(stage===6){
   if(dist(inj.pos,hero.pos)<1.6)inj.r=[];
   walk(inj,0,0,3.55,dt);
   if(dist(hero.pos,rally)<4.4&&dist(inj.pos,rally)<6){finish(true);return}
   if(threatLife>0){
    threat.root.visible=true;
    const a=threat.pos;a.x=damp(a.x,hero.pos.x+sin(time*.8)*2.8,1,dt);a.y=3.45+.53*sin(time*2.15);
    a.z=damp(a.z,hero.pos.z-4.8+.7*sin(time*.8),1.3,dt);
    if(time>=attack){
     let b=hero.pos.clone();b.y=1.1;attack=time+5.6;
     if(!nav.blocked(a,b)){
      effects.trace(a,b,'enemy',time);effects.burst(b,'hit',time);damage(16);if(gameEnd)return;
     }
    }
   }
 }
 if(stage===5&&time>deadline){finish(false);return}
 hero.update(time,air?0:hero.moving,air||repair>0||crouch);ally.update(time,ally.moving,false);
 inj.update(time,inj.moving,stage<6);quadcopter.update(time,landed);threat.update(time);
}
// The view gives way to walls smoothly: quickly when something blocks it, slowly on the way back.
let lift=0,reach=1,roll=0,cameraAt=0,liftHold=0;const focus=new T.Vector3(1e6,0,0);
const shown={mode:'',at:-9,fov:53,fov0:53,p:new T.Vector3,q:new T.Quaternion,p0:new T.Vector3,q0:new T.Quaternion};
function camera(){
 const now=performance.now()/1000,dc=Math.min(.1,Math.max(.001,now-cameraAt));cameraAt=now;
 let pitch=dip,p=hero.pos;
 if(focus.distanceTo(p)>4)focus.copy(p);else focus.lerp(p,1-Math.exp(-dc*16));p=focus;
 if(paused==='talk'){
  cam.position.set(1.97,3.55,34.8);
  cam.lookAt(v(-.3,1.65,19.5));cam.fov=52
 }else if(dive){
  const t=(time-dive.start)/dive.duration;
  if(t<.48&&dive.origin.distanceTo(dive.end)>12){
    cam.position.copy(fpv);cam.lookAt(dive.end);cam.fov=75+12*t
  }else{
    const back=clamp((t-.48)*.3,0,.25);
    cam.position.copy(dive.from).lerp(dive.end,-back);
    cam.lookAt(dive.end.clone().add(v(0,.66,0)));cam.fov=60
  }
 }else if(air){
  roll=damp(roll,attitude(vel,fpYaw).cameraRoll,5,dc);
  cam.position.copy(fpv);cam.rotation.set(-fpPitch,fpYaw,roll,'YXZ');cam.fov=75;
 }else if(binoc||shoulder||aiming){
  cam.fov=binoc?25:aiming?44:62;
  const anchor=p.clone().add(v(0,crouch?1.16:1.62,0));cam.position.copy(anchor);
  cam.rotation.set(-camPitch,yaw,0,'YXZ');
  if(!binoc){
   let behind=(aiming?v(.56,.12,1.75):v(.52,.72,2.38)).applyAxisAngle(v(0,1,0),yaw),f=1;
   if(nav.blocked(anchor,anchor.clone().addScaledVector(behind,1),.15)){let lo=0,hi=1;for(let i=0;i<7;i++){const m=(lo+hi)/2;if(nav.blocked(anchor,anchor.clone().addScaledVector(behind,m),.15))hi=m;else lo=m}f=Math.max(.06,lo)}
   reach+=(f-reach)*(1-Math.exp(-dc*(f<reach?16:3)));f=reach;
   cam.position.addScaledVector(behind,f);
   hero.root.visible=f>.29;
  }
 }else{
   let center=p.clone().add(v(0,.77,0));
   let length=distance*(W/H<.86?1.16:1);
   const place=()=>cam.position.set(center.x+length*sin(yaw)*cos(pitch),center.y+length*sin(pitch),center.z+length*cos(yaw)*cos(pitch));
   const eye=p.clone().add(v(0,1.5,0)),hits=()=>nav.blocked(eye,cam.position,.03);
   place();let need=0;
   if(hits()){let top=0;while(top<8&&pitch<1.38){top++;pitch=Math.min(1.44,dip+top*.105);place();if(!hits())break}
    let lo=dip+(top-1)*.105,hi=pitch;for(let i=0;i<5;i++){pitch=(lo+hi)/2;place();if(hits())lo=pitch;else hi=pitch}need=hi-dip}
   if(need>lift-.02)liftHold=now;
   if(need>lift||now-liftHold>.7)lift+=clamp((need-lift)*(1-Math.exp(-dc*(need>lift?6:1.6))),-dc*.5,Math.min(dc,.034)*1.7);
   pitch=Math.min(1.46,dip+lift);place();
   frameOverhead(cam,center);cam.fov=53
 }
 if(!shoulder&&!aiming||air)hero.root.visible=!binoc||air;else if(binoc)hero.root.visible=false;
 // Raising and lowering the sight glides instead of cutting.
 const mode=air||dive||paused?'':aiming||shoulder?'near':binoc?'':'far';
 if(mode&&shown.mode&&mode!==shown.mode)Object.assign(shown,{at:now,fov0:shown.fov}),shown.p0.copy(shown.p),shown.q0.copy(shown.q);
 shown.mode=mode;
 const glide=(now-shown.at)/.24;
 if(mode&&glide<1){const k=glide*glide*(3-2*glide);cam.position.lerpVectors(shown.p0,cam.position.clone(),k);cam.quaternion.copy(shown.q0.clone().slerp(cam.quaternion,k));cam.fov=shown.fov0+(cam.fov-shown.fov0)*k;hero.root.visible=true}
 shown.p.copy(cam.position);shown.q.copy(cam.quaternion);shown.fov=cam.fov;
 for(const item of world.crowns){
   const tree=item.userData.crown;
   const o=v(tree.x,tree.h*.73,tree.z);
   item.visible=air||new T.Line3(p.clone().add(v(0,1.35,0)),cam.position).closestPointToPoint(o,true,v()).distanceTo(o)>tree.h*.31
 }
 const kick=time-cinemaTime,gap=time-shotAt;
 if(kick>=0&&kick<.69){const n=.034*Math.exp(-kick*4.8);cam.rotateZ(sin(kick*67+1)*n);cam.rotateX(cos(kick*78)*n*.85)}
 if(gap>=0&&gap<.16&&!air)cam.rotateX(.009*(.16-gap)/.16);
 cam.updateProjectionMatrix();cam.updateMatrixWorld()
}
function project(point){
 let q=point.clone().project(cam);
 return {x:(.5+.5*q.x)*W,y:(.5-.5*q.y)*H,behind:q.z>1||q.z< -1}
}
// Four bars that show the actual spread: wider on the move and with every shot of a burst.
let spreadGap=14,swayAt=0,hitAt=-9,hitKill=false,mouse=null;
function reticle(x,y){
 const now=performance.now()/1000,dt=Math.min(.1,now-swayAt);swayAt=now;
 const seen=sight(nav,cam,{x,y},W,H,targets()),red=!!seen.victim;
 const k=Math.max(1,Math.min(W,H)/760),gap=spreadGap+=(crosshair(scatter('rifle',gunState()),cam,bodyPoint(hero),seen.point,H)-spreadGap)*(1-Math.exp(-dt*18)),len=9*k,col=red?'#ff5a45':'#f6fbff',off=sprinting?.35:1;
 ctx.save();ctx.globalAlpha=off;ctx.lineCap='butt';
 for(const [w,c] of [[4.2*k,'#05090cb8'],[1.9*k,col]]){
  const e=w>3*k?1.1*k:0;ctx.lineWidth=w;ctx.strokeStyle=c;ctx.beginPath();
  for(const [i,j] of [[1,0],[-1,0],[0,1],[0,-1]]){ctx.moveTo(x+i*(gap-e),y+j*(gap-e));ctx.lineTo(x+i*(gap+len+e),y+j*(gap+len+e))}ctx.stroke()
 }
 ctx.fillStyle='#05090cb8';ctx.beginPath();ctx.arc(x,y,2.5*k,0,tau);ctx.fill();ctx.fillStyle=col;ctx.beginPath();ctx.arc(x,y,1.45*k,0,tau);ctx.fill();
 const h=time-hitAt;
 if(h>=0&&h<.28){const a=(7+5*h/.28)*k,b=a+8*k;ctx.globalAlpha=1-h/.28;for(const [w,c] of [[4.4*k,'#05090c99'],[2.3*k,hitKill?'#ff4634':'#fff']]){ctx.lineWidth=w;ctx.strokeStyle=c;ctx.beginPath();for(const i of [-1,1])for(const j of [-1,1]){ctx.moveTo(x+i*a,y+j*a);ctx.lineTo(x+i*b,y+j*b)}ctx.stroke()}}
 ctx.restore()
}
function groundPoint(x,y){
 ray.setFromCamera({x:x/W*2-1,y:1-y/H*2},cam);
 let p=ray.ray.intersectPlane(flat,v())||ray.ray.at(44,v());
 p.x=clamp(p.x,-46,46);p.z=clamp(p.z,-46,46);p.client={x,y};return p
}
function resize(){
 W=innerWidth;H=innerHeight;dpr=Math.min(1.7,devicePixelRatio||1);fx.width=W*dpr;fx.height=H*dpr;
 ctx.setTransform(dpr,0,0,dpr,0,0);cam.aspect=W/H;displayScale=0;quiet=0;
}
// Terrain, grid and obstacles never change, so each map scale is painted once.
const mapLayers=new Map;
function mapLayer(s){
 if(mapLayers.has(s))return mapLayers.get(s);
 const el=document.createElement('canvas');el.width=el.height=Math.ceil(120*s);
 const c=el.getContext('2d');c.scale(s,s);c.translate(60,60);
 c.drawImage(world.mini,-58,-58,116,116);c.fillStyle='#0a1f2ba3';c.fillRect(-60,-60,120,120);
 c.strokeStyle='#e3f2f234';c.lineWidth=.14;
 for(let i=-50;i<=50;i+=10){c.beginPath();c.moveTo(i,-60);c.lineTo(i,60);c.moveTo(-60,i);c.lineTo(60,i);c.stroke()}
 for(const b of world.barriers){
  if(b.w<.6||b.d<.4)continue;c.save();c.translate(b.x,b.z);c.rotate(-b.a);c.fillStyle=b.h>4?'#4a5b61':'#35434a';c.fillRect(-b.w*.5,-b.d*.5,b.w,b.d);if(b.h>4){c.strokeStyle='#7d9097';c.lineWidth=.22;c.strokeRect(-b.w*.5,-b.d*.5,b.w,b.d)}c.restore()
 }
 mapLayers.set(s,el);return el
}
function drawMap(c,big=false){
 const n=c.canvas.width,s=n/(big?100:64);
 const x=v(0,0,0);
 if(!big){x.x=clamp(source().x,-25,25);x.z=clamp(source().z,-25,25)}
 c.setTransform(1,0,0,1,0,0);c.fillStyle='#242921';c.fillRect(0,0,n,n);c.save();c.translate(n/2-x.x*s,n/2-x.z*s);c.scale(s,s);
 const layer=mapLayer(s);c.drawImage(layer,-60,-60,layer.width/s,layer.height/s);
 function circ(o,r,col,ring=false){c.beginPath();c.arc(o.x,o.z,r,0,tau);c.lineWidth=.44;c.strokeStyle=ring?col:'#1f2529';c.fillStyle=col;if(!ring)c.fill();c.stroke()}
 const dest=destinations[stage];circ(dest,2.45,gold,true);circ(dest,.8,gold);
 if(way){
   c.beginPath();c.moveTo(hero.pos.x,hero.pos.z);for(const q of hero.r)c.lineTo(q.x,q.z);
   c.setLineDash([1.2,1]);c.strokeStyle=blue;c.lineWidth=.42;c.stroke();c.setLineDash([]);circ(way,1,blue,true)
 }
 circ(ally.pos,1.05,blue);if(stage>4)circ(inj.pos,1,mint);
 if(armor.live&&stage>0)circ(armor.pos,1.3,red);
 for(const o of opponents)if(o.live&&stage>0&&(time-o.seen<6||air&&dist(fpv,o.pos)<32))circ(o.pos,.99,red);
 if(threat.root.visible)circ(threat.pos,1,red);
 if(air)circ(hero.pos,1.1,blue);
 c.save();c.translate(source().x,source().z);c.rotate(-(air?fpYaw:yaw));
 c.fillStyle=white;c.strokeStyle='#0c191e';c.lineWidth=.32;c.beginPath();c.moveTo(0,-2.5);c.lineTo(1.7,1.9);c.lineTo(0,1.2);c.lineTo(-1.7,1.9);c.closePath();c.fill();c.stroke();c.restore();
 c.restore();c.fillStyle=white;c.textAlign='center';c.font='700 '+(big?19:22)+'px Inter';c.fillText('С',n-19,29);
 if(big){
   c.font='700 20px Inter';c.shadowColor='#080a09';c.shadowBlur=6;
   for(const [x,z,txt] of [[16,-36,'Башня'],[17,23,'Ферма'],[-9,12,'Радиопост'],[7,42,'Эвакуация'],[-16,-32,'Пустошь']])c.fillText(txt,n/2+x*s,n/2+z*s);
   c.shadowBlur=0
 }
}

function line(points,col,width=1,fill=false){
 ctx.beginPath();ctx.moveTo(points[0],points[1]);for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
 ctx.strokeStyle=col;ctx.lineWidth=width;ctx.stroke();if(fill){ctx.fillStyle=col;ctx.fill()}
}
function dot(x,y,r,col){
 ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fillStyle=col;ctx.fill()
}
function glow(x,y,r,col){
 if(r<.1)return;
 let gr=ctx.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,col);gr.addColorStop(1,col.slice(0,7)+'00');dot(x,y,r,gr)
}
function corners(x,y,s,color){
 let d=s*.26;
 for(let a of [-1,1])for(let b of [-1,1]){
 const X=x+a*s,Y=y+b*s*.68;
 line([X-d*a,Y,X,Y,X,Y-d*b],color,1.5)
 }
}
function marker(o,color=blue,txt=''){
 const pt=o.pos.clone();pt.y+=2.06;const {x,y,behind}=project(pt);if(behind)return;
 ctx.save();ctx.shadowColor='#030606';ctx.shadowBlur=3;
 if(txt){ctx.fillStyle=color;ctx.font='700 13px Inter';ctx.textAlign='center';ctx.fillText(txt,x,y-9)}
 line([x-6,y-2,x,y+2,x+6,y-2],color,2);ctx.restore()
}
function smoke(a=v(2.1,2.1,-21.65),strength=1){
 let p=project(a);
 if(p.behind||dist(cam.position,a)>91)return;
 let k=clamp(H/cam.position.distanceTo(a)*.67*strength,1,145);
 if(!thermal){
  glow(p.x,p.y,k*(.61+sin(time*10)*.09),'#ff6707cc');glow(p.x,p.y,k*.17,'#ffe773e2')
 }
 for(let i=0;i<34;i++){
  const t=(time*.106+i/34)%1;
  let m=project(v(a.x+2.6*t+.39*t*sin(t*9+i),a.y+9*t*strength,a.z-1.6*t));
  if(m.behind)continue;
  ctx.globalAlpha=(1-t)*.61;glow(m.x,m.y,k*(.65+t*3.2),thermal?'#d7dce185':i%3?'#1f1f22e5':'#3e4148c5')
 }
 ctx.globalAlpha=1
}

function drawTargets(){
 const lastLock=lockTarget;
 lockTarget=selectStrike();
 if(stage===2&&lastLock!==armor&&lockTarget===armor&&!armor.confirmed){
   armor.confirmed=true;
   say('Лиса',touch?'Броневик в рамке. Жми «Атака»!':'Броневик в рамке. Жми E!')
 }
 const btn=$('strike');
 btn.classList.toggle('ready',!!lockTarget);
 if(air&&stage===2){
   const text=lockTarget===armor?'Цель в рамке. Нажмите «Атака»':hints[2];
   if($('hint').textContent!==text)$('hint').textContent=text
 }
 if(!stage)return;
 const list=targets();
 if(air&&armor.live)list.push(armor);
 const origin=air?fpv:hero.pos.clone().add(v(0,1.44,0));
 for(const o of list){
   const b=targetPoint(o),d=b.distanceTo(origin);
   if(d>(air?35:binoc?45:24)||nav.blocked(origin,b))continue;
   const f=project(b);if(f.behind||f.x<3||f.x>W-3||f.y<0||f.y>H)continue;
   const hot=lockTarget===o;
   if(o===armor)f.y+=clamp(H*1.12/d,12,H*.15);
   if(o===armor&&!hot)continue;
   const drone=o===threat,r=clamp(H/cam.position.distanceTo(b)*(o===armor?2.45:drone?.61:.69),13,Math.min(W,H)*(o===armor?.22:.1));
   const x=f.x,y=f.y;
   ctx.save();ctx.shadowColor='#210904';ctx.shadowBlur=3;
   ctx.fillStyle=hot?'#ff7754':'#ff9679';
   if(hot||drone){
     corners(x,y,r,hot?'#ff683b':'#ff7754');
     const label=(o===armor?'БРОНЕВИК':drone?'БПЛА':'СТРЕЛОК')+'  ·  '+Math.round(d)+' м';
     ctx.font='700 13px Inter';ctx.textAlign='center';ctx.fillText(label,x,y-r*.68<30?y+r*.68+20:y-r*.68-9)
   }else{
    const j=project(b.clone().add(v(0,.82,0)));
    if(!j.behind){
     line([j.x-5,j.y-7,j.x,j.y,j.x+5,j.y-7,j.x-5,j.y-7],'#fc7250',1,true);
     if(!air&&o.life<3){
       ctx.fillStyle='#160c0a';ctx.fillRect(j.x-13,j.y-15,26,4);ctx.fillStyle=red;ctx.fillRect(j.x-13,j.y-15,26*o.life/3,4)
     }
    }
   }
   ctx.restore()
 }
}
function overlay(){
 ctx.clearRect(0,0,W,H);if(!view.gpu||thermal)smoke();
 const burning=ignition!==null&&time-ignition>.8&&!nav.blocked(cam.position,v(block.x,3.2,block.z));
 if(burning&&!view.gpu)smoke(v(block.x,3,block.z),.66);
 effects.draw(ctx,cam,W,H,time,thermal,burning?{x:block.x,y:2.99,z:block.z}:null);
 if(paused==='talk'||dive)return;
 if(air){
   const signal=signalStrength(nav,hero.pos,fpv);
   drawTransmission(ctx,W,H,time,signal);
   updateSignal($('link'),signal);
   $('fpvbar').classList.toggle('landed',landed)
 }
 drawTargets();
 if(!air&&!binoc){
  if(stage||dist(hero.pos,meet)<3)marker(ally,'#8ef5dd','Лиса');
  if(stage===6)marker(inj,mint,'Север');
  if(!shoulder&&!aiming){
    let pt=project(hero.pos.clone().add(v(0,1.98,0)));
    line([pt.x-6,pt.y-4,pt.x,pt.y,pt.x+6,pt.y-4],white,2);
  }
  if(way){
   const points=[hero.pos,...hero.r];
   ctx.globalAlpha=.78;
   for(let j=1;j<points.length;j++){
    const a=points[j-1],b=points[j];
    for(let i=.35;i<dist(a,b);i+=.65){
     const n=i/dist(a,b),p=project(v(lerp(a.x,b.x,n),.09,lerp(a.z,b.z,n)));
     if(!p.behind)dot(p.x,p.y,1.9,blue)
    }
   }
   ctx.globalAlpha=1
  }
 }
 const free=!touch&&mouse&&stage&&!paused&&!air&&!binoc&&!shoulder&&!aiming;screen.style.cursor=free||aiming||shoulder?'none':'';if(free)reticle(mouse.x,mouse.y);
 if(air||binoc||shoulder||aiming){
  ctx.save();ctx.shadowColor='#0009';ctx.shadowBlur=4;
  const x=W/2,y=H/2;
  if(!air&&!binoc)reticle(x,y);else{
  for(let k of [-1,1]){
   line([x+k*6,y,x+k*14,y],white,1.2);line([x,y+k*6,x,y+k*14],white,1.2);
  }
  dot(x,y,1.45,white)}
  if(binoc){
   ctx.fillStyle='#061016ae';ctx.beginPath();ctx.rect(0,0,W,H);ctx.arc(x,y,Math.min(W,H)*.46,0,tau,true);ctx.fill('evenodd')
  }
  if(air){
   if(stage===3||stage===4&&thermal){
    let a=castAim(),p=project(v(a.p.x,stage===4?1:1.9,a.p.z)),r=clamp(H*1.52/a.len,30,Math.min(H,W)*.26);
    if(!p.behind&&a.ok){
     corners(p.x,p.y,r,stage===3?gold:mint);
     if(scan){let y=p.y-r*.68+r*1.36*scan;line([p.x-r,y,p.x+r,y],blue,2)}
     ctx.fillStyle=stage===3?gold:mint;ctx.font='700 14px Inter';ctx.textAlign='center';ctx.fillText(stage===3?'ИИ  /  БТР':'ИИ  /  ТЕПЛОВОЙ СЛЕД',p.x,p.y-r*.68-10)
    }
   }
   if(W>710){
    ctx.fillStyle=white;ctx.textAlign='center';ctx.font='700 14px Inter';
    for(let k of [-1,1]){
     let x=W/2+W*.395*k;
     for(let j=-4;j<=4;j++)if(j)line([x,y+j*17,x-k*(j%2?7:15),y+j*17],white,1);
     ctx.fillText(k===1?Math.round(fpv.y)+' м':vel.length().toFixed(1)+' м/с',x,y+5)
    }
   }
  }
  ctx.restore()
 }
 if(time-redAt<.46){
   const fade=ctx.createRadialGradient(W/2,H/2,0,W/2,H/2,.56*Math.hypot(W,H));
   fade.addColorStop(.26,'#d6341100');fade.addColorStop(1,'#e43811ab');
   ctx.globalAlpha=clamp(1-(time-redAt)/.46,0,1);ctx.fillStyle=fade;ctx.fillRect(0,0,W,H);ctx.globalAlpha=1
 }
 let p=destinations[stage],d=dist(source(),p);
 if(stage===6&&d<4.4&&dist(inj.pos,rally)>6){p=inj.pos;d=dist(hero.pos,p)}
 let pos=project(v(p.x,stage===2?4.7:stage===3?3.2:2.1,p.z)),x=pos.x,y=pos.y;
 if(pos.behind){
   const relative=dir(source(),p)-(air?fpYaw:yaw);
   x=W*(.5-sin(relative)*.22);y=H*.73
 }
 let markerHidden=stage===1||!air&&stage>=2&&stage<=4||air&&stage>=5||air&&stage===4&&!thermal||air&&stage!==2&&castAim().ok||air&&stage===2&&strikeReady(armor)||!air&&d<(stage===5?2.65:3);
 $('dest').hidden=markerHidden;
 if(!markerHidden){
  let edge=clamp(x,65,W-65);
  const ceiling=H<510?123:W<600?$('radioFeed').hidden?188:262:edge<365?194:edge>W-300?170:98;
  // Keep clear of the radio message, wherever the layout puts it.
  const feedBox=$('radioFeed').hidden?null:$('radioFeed').getBoundingClientRect(),low=feedBox&&edge-80<feedBox.right&&edge+80>feedBox.left?feedBox.bottom+44:0;
  let bottom=H<510?H-68:W<600?H-190:H-147;
  const actionNow=actionText();
  if(actionNow&&Math.abs(edge-W*.5)<165)bottom-=H<510?56:64;
  let yy=clamp(y,Math.max(ceiling,low),Math.max(ceiling,low,bottom));
  if(W>=600&&yy>H-(touch?260:230)){edge=clamp(edge,Math.min(W*.44,touch?185:292),W-(touch?180:260))}
  if(W<600&&yy>H-294)edge=clamp(edge,W*.45,W*.55);
  $('dest').style.left=edge+'px';$('dest').style.top=yy+'px';
  $('dist').textContent=(p===inj.pos?'Север':stage===0?'Лиса':stage===2?'Броневик':stage===3?'Дым':stage===6?'Сбор':'Север')+' · '+Math.ceil(d)+' м'
 }
 let caption=actionText();$('action').hidden=!caption||air&&caption.startsWith('Атаковать');
 if(caption&&$('action').dataset.caption!==caption){
   $('action').dataset.caption=caption;
   $('action').innerHTML=caption+' <kbd>'+(stage>=1&&stage<=4&&!air?'4':'E')+'</kbd>'
 }
 if(air){$('power').textContent=Math.ceil(batt)+'%  '+clock(remaining(batt));$('power').style.color=batt<20?red:'';$('alt').textContent=fpv.y.toFixed(1)+' м'}
 if(stage>4&&!air){
  $('timer').classList.toggle('bad',stage===5&&deadline-time<35);
  $('timer').textContent=stage===5?'До потери связи  '+clock(Math.max(0,deadline-time)):'Север  ·  '+Math.round(dist(hero.pos,inj.pos))+' м'
 }
 const a=(Math.round(-(air?fpYaw:yaw)*180/pi)%360+360)%360;
 if($('compass').dataset.angle!==String(a)){
   $('compass').dataset.angle=String(a);
   $('compass').innerHTML='<span>'+['С','СВ','В','ЮВ','Ю','ЮЗ','З','СЗ'][Math.round(a/45)%8]+'</span><i></i><b>'+String(a).padStart(3,'0')+'°</b><i></i><span>D4</span>';
 }
 drawMap(mi)
}
// Lower the render size while frames stay slow. If that does not
// help (a 30 Hz power-saving limit, for example), restore it and stop trying.
let quality=1,slowAverage=.016,samples=0,slowBefore=0,tuning=true;
function tune(delta){
 if(!tuning||delta>.2)return;
 slowAverage+=(delta-slowAverage)*.05;
 if(++samples<70)return;
 if(slowBefore&&slowAverage>slowBefore*.93){quality=Math.min(1,quality/.84);tuning=false;return}
 slowBefore=0;
 if(slowAverage>(touch?.025:.0205)&&quality>.6){slowBefore=slowAverage;quality*=.84;samples=0}
}
function frame(now){
 // 120 Hz phones draw every second refresh; 60 and 90 Hz are unaffected.
 if(touch&&now-dtOld<10.5){requestAnimationFrame(frame);return}
 const delta=Math.min(.35,Math.max(0,(now-dtOld)*.001));dtOld=now;
 if((paused&&paused!=='talk')||document.hidden){requestAnimationFrame(frame);return}
 if(view.gpu&&!paused)tune(delta);
 let t=delta;while(t>1e-7&&!paused){let slice=Math.min(.04,t);tick(slice);t-=slice}
 camera();
 const moving=!!dive||(air?vel.length()>.1:hero.moving>.01||ally.moving>.01||inj.moving>.01||threat.root.visible||inCombat>time);
 quiet=moving||pointer||keys.size?0:quiet+delta;
 const size=view.gpu?Math.min(dpr,1700/W,1350/H,Math.sqrt((touch?1024000:2000000)/(W*H)))*quality:Math.min(1,Math.sqrt((quiet>.34?860000:touch?180000:270000)/(W*H)));
 const changed=displayScale!==size;
 if(changed){displayScale=size;view.resize(Math.round(W*size),Math.round(H*size))}
 // A standing player needs no more than 30 frames per second on a phone.
 const resting=touch&&view.gpu&&!paused&&quiet>1&&!changed&&!lock&&time-shotAt>.28&&now-frameCost<30;
 if(!resting){
  if(view.gpu&&(!paused||paused==='talk'))effects.prepare?.(sc,cam,time,thermal,ignition!==null&&time-ignition>.8?block:null,{x:2.1,y:2.05,z:-21.65});
  if(changed||!paused&&(view.gpu||quiet<.45||now-frameCost>250||lock||time-shotAt<.28)||paused==='talk'&&frameCost===0){
   view.draw(cam,thermal,quiet<.45);frameCost=now
  }
  overlay()
 }
 if(audio){buzzGain.gain.setTargetAtTime(sound&&!paused&&(air&&!landed||threat.root.visible)?.018:0,audio.currentTime,.065);buzz.frequency.value=air&&!landed?125+vel.length()*7:172+sin(time*16)*12}
 requestAnimationFrame(frame)
}


function close(){
 paused='';$('intro').hidden=true;$('stage').classList.remove('talking');$('overlay').hidden=true;$('overlay').className='';$('panel').innerHTML='';clear();dtOld=performance.now();quiet=0
}
function panel(type){
 if(dive)return;
 paused=type;clear();
 if(buzzGain)buzzGain.gain.setTargetAtTime(0,audio.currentTime,.04);
 $('overlay').hidden=false;$('overlay').className=type==='map'?'map':'';
 $('close').hidden=gameEnd;
 const row=(s,k)=>`<div class="row"><span>${s}</span><b>${k}</b></div>`;
 const btn=(s,id,main=false)=>`<button id="${id}" class="${main?'primary':''}">${s}</button>`;
 let title,body;
 const resume=btn('Продолжить','resume',true),retry=btn('Начать заново','retry',gameEnd);
 if(type==='map'){
   title='Ферма  /  D4';
   body=`<canvas id="big" width="720" height="720"></canvas><p>${air?'Дрон отмечен белой стрелкой. Жёлтое кольцо указывает цель.':'Нажмите на карту, чтобы проложить маршрут. Жёлтое кольцо указывает цель.'}</p><div class="actions">${btn(air?'Курс на цель':'К задаче','route',true)}${btn('Закрыть','resume')}</div>`
 }else if(type==='orders'){
   title='Связь с отрядом';
   body='<div class="partner"><div class="face"></div><strong>Вера «Лиса»</strong>Связистка отряда</div>'+row('Состояние',!stage?'Ждёт вас':follow?'Следует за вами':'Держит позицию')+row('Расстояние',Math.round(dist(ally.pos,hero.pos))+' м')+
   (stage>4?row('Север  /  механик',stage===5?'Ранен':'Идёт за вами'):'')+(stage?`<div class="actions">${btn('За мной','follow',!follow)}${btn('Остаться здесь','hold',follow)}</div>`:btn('К Лисе','meetFox',true))
 }else if(type==='brief'){
   title='Тихий эфир';
   body='<p>Лиса просит убрать броневик с дороги, найти раненого у башни и вывести его из сектора. Удары FPV доступны и после разведки.</p>'+
    aims.map((s,i)=>row(s,i<stage?'Готово':i===stage?'Сейчас':'0'+(i+1))).join('')+`<div class="actions">${resume}${retry}</div>`
 }else if(type==='help'){
   title='Управление';
   body='<p>Нажмите золотую метку, чтобы боец пошёл к цели. В полёте метка ведёт дрон к цели. Удар доступен по врагу в красной рамке. После удара можно запустить новый FPV.</p>'+
   (touch?row('Удар FPV','Кнопка «Атака»')+row('Огонь по врагу','Коснитесь врага')+row('Движение и полёт','Левый стик')+row('Осмотреться','Проведите по экрану')+row('Высота дрона','+ / −')+row('Сменить вид','Значок камеры')+row('Идти к точке','Касание земли'):
   row('Удар FPV','E / ЛКМ')+row('Движение / ускорение','WASD / Shift')+row('Прицелиться','Держать ПКМ')+row('Обзор','Стрелки или средняя кнопка')+row('Присесть / прыжок','C / Пробел')+row('Камера / приближение','V / колесо')+row('Огонь','ЛКМ')+row('Действие / карта','E / M')+row('Дрон / высота','4 / R и F')+row('Курс на цель / тепловизор','Q / T')+row('Отряд / бинокль','3 / 5')+row('Аптечка / перезарядка','2 / R'))+resume;
 }else{
   const won=type==='won';title=won?'Экипаж спасён':hp<=0?'Группа разбита':'Связь потеряна';
   body=(won?'<div class="partner"><div class="face"></div><strong>Вера «Лиса»</strong>«Север у медиков. Все на месте. Поехали домой!»</div>':'')+'<p>'+(won?'Группа покинула сектор D4.':hp<=0?'Группа не смогла вернуться. Используйте FPV для прикрытия и следите за здоровьем.':'Сигнал механика пропал. После разведки нажмите на метку «Север», чтобы добраться до него.')+'</p>'+
   row('Время миссии',clock(time))+row('Этапы',`${won?7:stage} / 7`)+row('Удары FPV',stats.strikes)+row('Противники выведены из боя',stats.foes+' / '+opponents.length)+row('Из них Лисой',stats.fox)+row('Вражеский дрон',!threatLife?'Сбит':stage===6?'В воздухе':'Не обнаружен')+retry
 }
 $('heading').textContent=title;$('panel').innerHTML=body;
 if($('big')){
  const big=$('big');drawMap(big.getContext('2d'),true);
  big.onclick=e=>{
    if(air)return;const rect=big.getBoundingClientRect();
    const p={x:((e.clientX-rect.left)/rect.width-.5)*100,z:((e.clientY-rect.top)/rect.height-.5)*100};
    close();if(dist(p,destinations[stage])<3)routeTask();else go(p)
  };
  $('route').onclick=()=>{close();routeTask()}
 }
 if($('resume'))$('resume').onclick=close;
 if($('meetFox'))$('meetFox').onclick=()=>{close();routeTask()};
 // The result window opens mid-fight: ignore taps that were meant for the fire button.
 const shown=performance.now();
 if($('retry'))$('retry').onclick=()=>{if(!gameEnd||performance.now()-shown>700)reset()};
 if($('follow'))for(const id of ['hold','follow'])$(id).onclick=()=>{follow=id==='follow';ally.r=[];nextPath=0;close();say('Лиса',follow?'Иду за тобой.':'Приняла. Остаюсь здесь.')};
 document.querySelector('.dialog').scrollTop=0
}
function finish(success){
 gameEnd=true;refresh();panel(success?'won':'lost');ping(success?420:500,success?830:120,.54)
}
function setCrouch(on){crouch=on;if(on)setSprint(false);$('crouch')?.classList.toggle('on',on);quiet=0}
function setSprint(on){sprintOn=on;if(on&&crouch){crouch=false;$('crouch')?.classList.remove('on')}$('sprint')?.classList.toggle('on',on)}
function toggleCamera(){
 if(air)return;
 shoulder=!shoulder;binoc=false;camPitch=.15;quiet=0;refresh();ping()
}
$('accept').onclick=accept;$('later').onclick=close;$('strike').onclick=()=>strike();
 $('close').onclick=close;$('overlay').onclick=e=>{if(e.target===$('overlay')&&!gameEnd)close()};
$('camera').onclick=toggleCamera;if($('crouch'))$('crouch').onclick=()=>setCrouch(!crouch);if($('sprint'))$('sprint').onclick=()=>setSprint(!sprintOn);$('sound').onclick=audioSetup;$('info').onclick=$('reload').onclick=refill;
$('mapOpen').onclick=()=>panel('map');$('brief').onclick=()=>panel('brief');$('help').onclick=()=>panel('help');
$('action').onclick=action;$('dest').onclick=routeTask;
slots.forEach((s,i)=>s.onclick=()=>slot(i));
$('center').onclick=guide;$('land').onclick=land;$('thermal').onclick=heatMode;
$('fire').onpointerdown=e=>{$('fire').setPointerCapture(e.pointerId);pressFire=true;shoot(null,true)};
$('fire').onpointerup=$('fire').onlostpointercapture=$('fire').onpointercancel=()=>pressFire=false;
$('fire').onclick=e=>{if(!e.detail&&!paused)shoot(null,true)};
if(!document.fullscreenEnabled)$('full').hidden=true;
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{note('Полный экран недоступен')}};
for(let id of ['up','down']){
 const el=$(id),way=id==='up'?1:-1;
 el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);heldY=way};
 el.onpointercancel=el.onlostpointercapture=el.onpointerup=()=>{if(heldY===way)heldY=0}
}
// Browsers send no click for a tap made while another finger is down, so buttons
// would be dead with a thumb on the stick. Such taps are turned into clicks here.
const touches=new Map;let tapped=-1e4;
window.addEventListener('pointerdown',e=>{
 if(e.pointerType!=='touch')return;
 const b=e.target.closest?.('button');
 touches.set(e.pointerId,{b:b&&!['up','down','fire'].includes(b.id)?b:null,multi:false});
 if(touches.size>1)for(const t of touches.values())t.multi=true
},true);
window.addEventListener('pointerup',e=>{
 const t=touches.get(e.pointerId);touches.delete(e.pointerId);
 if(!t?.multi||!t.b?.isConnected||!t.b.contains(document.elementFromPoint(e.clientX,e.clientY)))return;
 tapped=performance.now();t.b.click()
},true);
window.addEventListener('pointercancel',e=>touches.delete(e.pointerId),true);
window.addEventListener('click',e=>{if(e.isTrusted&&performance.now()-tapped<350){e.stopPropagation();e.preventDefault()}},true);
const pad=$('stick');
function joystick(e){
 if(!pad.hasPointerCapture(e.pointerId))return;let r=pad.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,z=e.clientY-r.top-r.height/2;
 let radius=r.width*.36,d=Math.max(radius,Math.hypot(x,z));stick={x:x/d,z:z/d};
 $('knob').style.transform=`translate(${stick.x*radius}px,${stick.z*radius}px)`
}
pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);joystick(e)};
pad.onpointermove=joystick;
pad.onpointerup=pad.onlostpointercapture=pad.onpointercancel=()=>{stick={x:0,z:0};$('knob').style.transform='none'};
screen.oncontextmenu=e=>e.preventDefault();
function look(dxPixels,dyPixels){
 const rate=binoc?.0021:.0054,dx=dxPixels*rate,dy=dyPixels*rate;
 if(air){aimAssist=false;fpYaw+=dx;fpPitch=clamp(fpPitch+dy,-.62,1.49)}
 else{yaw+=dx;if(binoc||shoulder||aiming)camPitch=clamp(camPitch+dy,-.61,.91);else dip=clamp(dip+dy,.24,1.44)}
 quiet=0
}
function pick(x,y,walkThere){
 const p=groundPoint(x,y);
 if(air){const enemy=selectStrike(p.client);if(enemy&&!walkThere)strike(enemy);return}
 const near=o=>{const f=project(targetPoint(o));return !f.behind&&Math.hypot(f.x-x,f.y-y)<40};
 if(!stage&&near(ally))return routeTask();
 if(walkThere)go(p);else shoot(aiming||shoulder?null:p)
}
// The right button aims: the view drops to the shoulder and the mouse moves the sight.
let held=null;
function aim(on,e){
 if(on===aiming||on&&(paused||dive||air||binoc||repair||!hero||gameEnd))return;
 if(on){
  queued=null;
  const p=sight(nav,cam,{x:e.clientX,y:e.clientY},W,H,targets()).point;
  const d=dist(p,hero.pos);
  if(d>1.5){
   yaw=dir(hero.pos,p)+Math.asin(.56/d);
   camPitch=clamp(Math.atan2((crouch?1.28:1.74)-p.y,Math.sqrt(d*d-.56*.56)+1.75),-.61,.91)
  }
  setSprint(false);screen.requestPointerLock?.()?.catch?.(()=>{})
 }
 else if(document.pointerLockElement===screen)document.exitPointerLock();
 aiming=on;routeYaw=null;$('stage').classList.toggle('aiming',on);quiet=0;refresh()
}
function grab(e){
 if(pointer||paused||dive||!hero)return;
 pointer={id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,drag:false}
}
screen.onpointerdown=e=>{
 try{screen.setPointerCapture(e.pointerId)}catch{} // refused while the pointer is locked
 if(e.pointerType!=='mouse')return grab(e);
 if(e.button===0&&!paused&&!dive&&hero){held={x:e.clientX,y:e.clientY};pick(e.clientX,e.clientY,false)}else if(e.button===2&&!air)aim(true,e);else if(e.button)grab(e)
};
screen.onpointerleave=()=>mouse=null;
screen.onpointermove=e=>{
 if(e.pointerType==='mouse'&&!aiming)mouse={x:e.clientX,y:e.clientY};
 // A second mouse button arrives as a move event.
 if(e.pointerType==='mouse'&&e.button>=0){
  if(e.button===0){if(e.buttons&1&&!held&&!paused&&!dive&&hero){held={x:e.clientX,y:e.clientY};pick(e.clientX,e.clientY,false)}else if(!(e.buttons&1))held=null}
  else if(e.button===2&&!air)aim(!!(e.buttons&2),e);
  else if(e.buttons&6&&!pointer)grab(e);else if(!(e.buttons&6))release(e)
 }
 if(aiming){look(-e.movementX*.42,e.movementY*.42);return}
 if(held){held.x=e.clientX;held.y=e.clientY}
 if(!pointer||e.pointerId!==pointer.id||paused)return;
 if(Math.hypot(pointer.x-e.clientX,pointer.y-e.clientY)>5)pointer.drag=true;
 if(!pointer.drag)return;
 look(pointer.lastX-e.clientX,e.clientY-pointer.lastY);pointer.lastX=e.clientX;pointer.lastY=e.clientY
};
function release(e){
 if(!pointer||e.pointerId!==pointer.id)return;
 const drag=pointer.drag;pointer=null;if(paused||drag||dive)return;
 if(e.pointerType==='mouse')return pick(e.clientX,e.clientY,true);
 const hostile=!air&&targets().some(o=>{const f=project(targetPoint(o));return !f.behind&&Math.hypot(f.x-e.clientX,f.y-e.clientY)<40});
 pick(e.clientX,e.clientY,!air&&!hostile)
}
screen.onpointerup=e=>{if(e.pointerType==='mouse'){held=null;aim(false)}release(e)};
screen.onpointercancel=()=>{pointer=held=null;aim(false)};screen.onlostpointercapture=()=>{pointer=null;if(!aiming)held=null};
window.addEventListener('blur',()=>aim(false));
screen.onwheel=e=>{e.preventDefault();if(!air&&!shoulder&&!binoc){distance=clamp(distance+Math.sign(e.deltaY)*1.5,6,25);quiet=0}};
window.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.altKey||e.metaKey||!hero)return;let k=e.code;
 if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(k))e.preventDefault();
 if(e.repeat||gameEnd||dive)return;
 if(paused==='talk'){if(k==='KeyE'||k==='Enter')accept();else if(k==='Escape')close();return}
 if(paused){if(k==='Escape'||k==='KeyM'||k==='KeyH')close();return}
 if(k==='Space'){if(!air&&!binoc&&!repair){if(crouch)setCrouch(false);else startJump(hero,hero.moving?hero.speed:0,sprinting)}return}
 keys.add(k);
 if(k==='KeyE')action();
 if(k==='KeyC'&&!air&&!binoc)setCrouch(!crouch);
 if(k==='KeyV')toggleCamera();
 if(k==='KeyM')panel('map');
 if(k==='KeyH')panel('help');
 if(k==='KeyT'&&air)heatMode();
 if(k==='KeyQ'&&air)guide();
 if(k==='KeyR'&&!air)refill();
 if(/^Digit[1-5]$/.test(k))slot(Number(k.at(-1))-1);
 if(k==='Escape'){if(air)land();else if(binoc)slot(4);else panel('brief')}
});
window.addEventListener('keyup',e=>{keys.delete(e.code)});
window.addEventListener('resize',resize);
window.addEventListener('blur',clear);
document.addEventListener('visibilitychange',()=>{clear();dtOld=performance.now();if(buzzGain)buzzGain.gain.setTargetAtTime(0,audio.currentTime,.03)});


// Loading bar: files that have arrived, against the usual number for this kind of start.
const loading=$('loading'),expected=101;
const progress=setInterval(()=>{
 const p=Math.min(.97,performance.getEntriesByType('resource').length/expected),shown=Math.max(p,+loading.style.getPropertyValue('--p')||0);
 loading.style.setProperty('--p',shown.toFixed(3));if($('loadPct'))$('loadPct').textContent=Math.round(shown*100)+'%'
},90);
view=await makeView(screen,sc);
$('loadText').textContent='Готовим модели сектора и отряда…';
[world]=await Promise.all([landscape(sc,view.gpu),view.gpu&&loadTroops(matchMedia('(pointer:coarse)').matches)]);nav=world.nav;
hero=actor('player',0,31);ally=actor('fox',meet.x,meet.z);inj=actor('medic',hurt.x,hurt.z);
quadcopter=actor('drone',0,0);threat=actor('drone',0,0);threat.root.scale.setScalar(1.48);threat.drone=true;
armor={root:world.target,pos:world.target.position,live:true};
for(const [x,z] of [[.33,1.6],[7,2],[-3.63,-12.1],[5.3,-17.3],[6.8,-7.2],[-4.5,4.7]]){
 const o=actor('enemy',x,z);
 if(nav.solid(x,z)){const route=nav.path(0,31,x,z);const q=route.at(-1);o.pos.set(q.x,0,q.z)}
 o.home=o.pos.clone();opponents.push(o)
}
clearInterval(progress);loading.style.setProperty('--p','1');
resize();reset();loading.hidden=true;requestAnimationFrame(frame)
