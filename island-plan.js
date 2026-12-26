// Layout of the island map. Pure data and geometry, no rendering, so the menu
// thumbnail, the minimap and the tests can use it without loading any models.
// Points are in plan units: x to the right, y down, north at the top.
export const SCALE=.42,CENTER=[330,255]          // metres in one plan unit
export const toWorld=(x,y)=>[(CENTER[0]-x)*SCALE,(CENTER[1]-y)*SCALE]
export const toPlan=(x,z)=>[CENTER[0]-x/SCALE,CENTER[1]-z/SCALE]
const RAD=Math.PI/180

export const coast=[[58,440],[66,433],[80,430],[90,412],[100,400],[125,392],[145,373],[142,364],[156,347],[151,338],[158,322],[180,306],[185,290],[187,265],[178,250],[187,235],[205,200],[225,165],[245,130],[262,118],[298,112],[335,118],[345,112],[340,95],[348,82],[370,73],[400,70],[425,45],[450,38],[480,28],[505,8],[530,1],[560,0],[585,10],[606,26],[614,50],[610,75],[597,90],[594,110],[602,130],[592,160],[574,178],[582,190],[572,205],[570,240],[558,262],[542,278],[524,294],[508,312],[504,326],[492,346],[472,368],[455,374],[457,386],[442,402],[422,422],[405,445],[400,462],[390,480],[362,496],[325,500],[290,508],[255,504],[226,490],[206,468],[196,459],[165,458],[150,475],[132,494],[106,484],[90,480],[75,465],[60,455]]

// Main roads first: a ring along the shore and a road around the central block.
export const roads=[
 {w:6,p:[[213,280],[211,305],[208,340],[207,370],[213,392],[230,416],[252,437],[278,449],[308,452],[340,447]]},
 {w:6,p:[[213,280],[225,256],[255,232],[275,210],[285,187],[298,168],[320,159],[345,153],[365,140],[390,124],[420,110],[450,94],[480,76],[510,62]]},
 {w:6,p:[[510,62],[527,66],[536,80],[537,115],[530,143],[511,165],[504,186],[506,210],[512,232],[506,250],[492,272],[470,292]]},
 {w:6,p:[[418,134],[395,157],[376,172],[362,195],[345,212],[325,222],[312,240],[303,265],[299,300],[296,330],[302,352],[318,374],[336,383],[356,379],[376,364],[396,345],[409,325],[413,305],[426,281],[450,253],[470,226],[476,202],[490,189],[504,186]]},
 {w:5,p:[[213,283],[240,292],[263,307],[277,325],[284,345],[302,362]]},
 {w:5,p:[[230,413],[246,393],[263,388],[280,404],[298,418],[315,408],[334,396],[354,381]]},
 {w:5,p:[[211,309],[195,313],[175,325],[164,342],[170,360],[177,385],[186,402],[197,420],[203,442],[206,455]]},
 {w:6,p:[[206,455],[226,474],[258,488],[300,492],[340,486],[370,474],[386,455],[391,436]]},
 {w:5,p:[[136,435],[162,411],[182,398]]},
 {w:4,p:[[409,325],[425,336],[436,350],[430,376],[412,408],[391,436]]},
 {w:4,p:[[470,292],[450,304],[438,322],[436,350]]},
 {w:4,p:[[340,447],[340,464],[340,486]]}
]
// Footprints in metres. `long` marks models whose long side runs along local z.
export const KIND={
 block:{w:20.54,d:11.34,h:15.7},house:{w:11.24,d:8.24,h:6},ruin:{w:11.24,d:8.24,h:6},
 barn:{w:9.24,d:16.24,h:6.5,long:true},garages:{w:14.44,d:6.14,h:3.2},tower:{w:5.34,d:5.34,h:17},
 stop:{w:4.62,d:1.8,h:3,material:'metal'},fort:{w:8.1,d:4.6,h:3.3,front:true},
 truck:{w:2.85,d:7.9,h:3.4,long:true},apc:{w:3.2,d:7.7,h:2.5,long:true},wreck:{w:3.2,d:7.75,h:2.5,long:true},
 bags:{w:4.4,d:.6,h:1},crate:{w:1.67,d:1.2,h:1.15},jersey:{w:2.53,d:.63,h:.89},radio:{w:1.6,d:.82,h:1.3},
 container:{w:6.1,d:2.45,h:2.6}
}
// kind, x, y, angle of the long side in degrees, counter-clockwise from east
export const things=[
 // South stronghold
 ['fort',118,441,45],['garages',171.1,445,0],['house',128.5,470.1,40],['bags',137,421,-45],['bags',150,437,45],['bags',101,424,60],['container',82,446,20],['container',88,464,-35],['crate',106,463.5,10],['crate',113,463,40],['truck',116.8,415.5,35],
 ['wreck',184.6,428.9,8],['jersey',173.9,394.4,60],['jersey',190.4,396.1,60],['crate',156,384,20],['bags',154,365,40],
 // Settlement
 ['house',234.4,316.7,90],['ruin',230.7,346,90],['house',258,341,90],['garages',239.1,375.6,0],['house',259.5,413,50],['ruin',287,381.5,40],
 ['crate',249,322,15],['bags',249,358,0],['crate',220,325,80],['jersey',218.1,365.9,90],['crate',262,365,30],['bags',224,389.5,40],['crate',273,361,70],
 ['house',327.4,424.7,-60],['container',287,432.5,-5],['barn',364.8,442.4,62],['bags',306,434,80],['crate',316,440,20],['jersey',345,420,30],
 ['container',249,470,20],['container',329,473.5,0],['crate',290,475,25],['bags',272,470,10],['jersey',308,478,0],['truck',229.8,459,-42],['stop',288.5,500,0],
 // West shore
 ['container',190.5,330.8,90],['container',197,285,85],['crate',192,350,30],['bags',193,372,0],['bags',200,262,60],['container',226,232,55],['house',264,186,65],['crate',240,190,15],['bags',238,212,45],
 // Signals post
 ['house',243.9,269.9,60],['garages',279.4,248.9,-30],['radio',262.3,267,45],['apc',281,226,30],['bags',259.5,283.8,-30],['crate',284.5,267.2,15],['crate',256,254,45],['jersey',290,290,90],['house',274.7,278.5,-45],
 // Pier
 ['garages',364.6,99.3,20],['container',392,85,-65],['container',381.5,107.8,30],['container',330,133,0],['truck',328,144.6,8],['truck',303,132,-20],['container',277,142,60],['crate',353,127.3,20],['crate',359,130,60],['bags',310.9,148,20],['truck',400.1,101.1,65],['bags',346.3,121.1,70],['crate',262,150,0],['bags',252,162,60],
 // Grove
 ['container',343,194.6,115],['bags',322,205,20],['crate',304,190,0],['wreck',372,155,38],
 // Panel yard, the centre of the map
 ['block',344.6,252.4,33],['block',387.1,284.5,33],['block',418.3,219.4,48],['garages',343,295,-42],['bags',361,274,-42],['crate',366,262,48],['crate',378,259,20],['bags',386,248,-42],['apc',375,230,48],['crate',397,240,48],['jersey',327,281,48],
 ['container',394,190,30],['container',410,179,30],['truck',440.4,169.1,118],['crate',424,183,20],['bags',402,204,48],['crate',390,206,0],['bags',434,190,30],['tower',467,176,0],['jersey',455,190,30],['truck',459,210.5,95],
 ['container',441,228,48],['container',431,242,48],['bags',423,257,48],['crate',413,270,20],
 // Board office
 ['garages',320.4,323,-63],['house',345.9,350.9,53],['bags',360,335,48],['crate',368,322,10],['truck',378,327,48],['jersey',325,352,-40],['crate',384,309,30],
 // Farm
 ['barn',450.9,115.5,27],['barn',495,92.9,27],['jersey',471.7,123.3,27],['bags',424,125,60],['container',484.4,117.2,27],['crate',516,102,10],['crate',507,112,40],['bags',521,120,80],
 ['garages',436.1,59.4,30],['container',460,63,70],['container',447,75,30],['container',414.7,79.6,65],['crate',470,56,20],['bags',486,54,40],['truck',428.5,84.8,30],
 // Fuel store
 ['garages',561,100.5,90],['garages',549.2,159.4,52],['house',580.6,142.4,75],['container',583,118,90],['bags',549,120,90],['crate',551,137,20],['crate',576,160,20],['jersey',523,170,50],['apc',579,76,20],
 // North stronghold
 ['fort',553,37,225],['garages',522,30.5,42],['bags',534,52,-45],['bags',541,66,0],['bags',570,50,60],['house',585.6,45.2,95],['container',560,14,10],['crate',566,27,30],['crate',500,40,10],['truck',578.4,21.2,-30],
 // Fish works
 ['garages',525.6,254.8,62],['ruin',549,222,-25],['ruin',467.2,320.5,52],['house',492,300,50],['container',528,212,45],['bags',525,194,0],['crate',538,236,60],['bags',545,196,45],['truck',473,341,60],['crate',455,341,0],['bags',474,268,40],['crate',482,240,20],['container',484,216,80],['wreck',434,305,60],
 // Sawmill
 ['barn',406,367.5,48],['barn',379.4,402.7,63],['container',427,398,48],['container',443.2,389.4,48],['crate',444.4,366.8,48],['crate',448.4,376,20],['bags',417,347,-42],['jersey',405.9,392.4,-42],['bags',396.8,419.8,30],['truck',355.6,409.3,80],['crate',386,425,0],['container',413,421,48],['stop',387.7,468.7,65]
]
// Concrete fences, 2.2 m
export const walls=[
 [[384,204],[379,191],[411,169]],[[429,158],[447,148],[456,164]],
 [[93,423],[108,406],[128,400]],[[150,459],[190,455]],[[148,398],[158,400]],
 [[502,24],[522,12],[546,8]],[[597,34],[600,58],[590,70]],[[560,64],[574,66]],
 [[352,396],[347,412]],[[402,78],[412,96]],[[543,180],[560,186]]
].filter(w=>w.length)
// centre, width, depth, angle
export const piers=[[103,491,48,11,-48],[121,512,26,26,-48],[276,514,9,26,0],[199,197,34,9,-22],[433,431,34,9,-42]]
export const barges=[[180,187,68,.9],[446,444,48,1.05]]
export const cranes=[[456,362,48],[369,83,20]]
// x, y, rx, ry, trees
export const groves=[[330,186,36,20,26],[298,198,14,10,7],[272,172,12,9,5],[320,252,7,14,6],[438,284,9,10,6],[458,246,7,10,4],[490,208,7,12,6],[490,230,9,12,6],[540,205,9,9,5],[525,178,8,7,3],[480,140,16,9,8],[388,142,14,8,7],[372,186,7,8,4],[523,132,7,10,3],[593,85,8,16,6],[500,48,10,9,5],[566,72,9,6,4],[330,408,10,5,3],[352,362,8,7,5],[300,398,12,8,5],[287,366,8,7,3],[190,340,9,12,4],[250,296,8,5,3],[300,472,34,8,9],[235,464,8,7,3],[355,470,12,6,4],[70,447,8,8,4],[96,472,9,5,3],[580,172,8,7,3],[222,215,8,10,4],[245,150,8,9,4],[312,132,14,6,3],[172,350,5,10,3],[162,372,7,8,3],[448,312,5,7,3],[512,200,8,8,2],[318,300,6,12,4],[405,160,10,6,3]]
export const zones=[['Опорник «Юг»',118,441],['Посёлок',243,335],['Огороды',300,440],['Узел связи',258,262],['Причал',350,105],['Роща',325,188],['Панельный двор',378,250],['Правление',335,338],['Ферма',472,106],['Склад ГСМ',560,125],['Опорник «Север»',553,37],['Рыбзавод',498,275],['Лесопилка',398,388],['Западный берег',188,325]]
export const spawns=[[143,431,45],[531,56,225]]
export const targets=[[172,372],[219,334],[244,352],[270,400],[263,238],[325,140],[352,186],[372,263],[388,232],[418,196],[330,340],[458,130],[520,84],[545,82],[556,58],[498,262],[448,340],[395,404],[312,462]]
export const barrels=[[146,443],[247,328],[270,262],[371,266],[434,168],[475,120],[551,112],[552,107],[442,372],[400,406],[510,262]]

const D=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
function near(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));return [a[0]+dx*t,a[1]+dy*t]}
function inside(p,poly){let r=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [x,y]=poly[i],[X,Y]=poly[j];if(y>p[1]!==Y>p[1]&&p[0]<(X-x)*(p[1]-y)/(Y-y)+x)r=!r}return r}
// Metres to the shore line, positive on land; q is the closest point of the line.
export function shore(p){let d=1e9,q;for(let i=0;i<coast.length;i++){const c=near(p,coast[i],coast[(i+1)%coast.length]),e=D(p,c);if(e<d){d=e;q=c}}return {d:(inside(p,coast)?d:-d)*SCALE,q}}
export function road(p){let best=1e9;for(const r of roads)for(let i=1;i<r.p.length;i++)best=Math.min(best,D(p,near(p,r.p[i-1],r.p[i]))*SCALE-r.w/2);return best}
export const onPier=(p,m)=>piers.some(([x,y,w,h,a])=>{const c=Math.cos(a*RAD),s=Math.sin(a*RAD),X=(p[0]-x)*c-(p[1]-y)*s,Y=(p[0]-x)*s+(p[1]-y)*c;return Math.abs(X)<w/2-m&&Math.abs(Y)<h/2-m})
const EDGE=.8
export const dry=(x,z)=>{const p=toPlan(x,z);return onPier(p,1)||shore(p).d>=EDGE}
// Keeps a walker on land or on a pier. `from` is the last good place.
export function hold(pos,from){
 if(dry(pos.x,pos.z))return
 if(dry(pos.x,from.z))pos.z=from.z;else if(dry(from.x,pos.z))pos.x=from.x
 else{pos.x=from.x;pos.z=from.z}
}
// rotation.y of a model whose long side (or front) looks along the plan angle
export function turn(kind,a){const k=KIND[kind];return (k.front?a+90:k.long?a-90:a)*RAD}
// Every solid as a turned box: centre, size, rotation, height
export function solids(){
 const out=[]
 for(const [kind,x,y,a] of things){const k=KIND[kind],[X,Z]=toWorld(x,y);out.push({kind,x:X,z:Z,w:k.w,d:k.d,h:k.h,a:turn(kind,a),material:k.material})}
 for(const line of walls)for(let i=1;i<line.length;i++){const a=toWorld(...line[i-1]),b=toWorld(...line[i]);out.push({kind:'wall',x:(a[0]+b[0])/2,z:(a[1]+b[1])/2,w:D(a,b),d:.18,h:2.2,a:Math.atan2(a[1]-b[1],b[0]-a[0])})}
 for(const [x,y,a] of cranes){const [X,Z]=toWorld(x,y),t=a*RAD;for(const u of [-2.6,2.6])for(const v of [-2.2,2.2])out.push({kind:'crane',x:X+u*Math.cos(t)+v*Math.sin(t),z:Z-u*Math.sin(t)+v*Math.cos(t),w:.5,d:.5,h:9,a:t})}
 return out
}
// ---- the map picture: used by the menu card, the minimap and the big map
export function drawPlan(g,{labels=false}={}){
 const line=(p,close)=>{g.beginPath();p.forEach(q=>g.lineTo(...q));if(close)g.closePath()}
 g.lineJoin=g.lineCap='round'
 line(coast,true);g.strokeStyle='#4d6a70';g.lineWidth=9;g.stroke();g.fillStyle='#5f6049';g.fill()
 for(const [x,y,w,h,a] of piers){g.save();g.translate(x,y);g.rotate(-a*RAD);g.fillStyle='#8a7757';g.fillRect(-w/2,-h/2,w,h);g.restore()}
 for(const [x,y,rx,ry] of groves){g.beginPath();g.ellipse(x,y,rx,ry,0,0,7);g.fillStyle='#46553a';g.fill()}
 for(const [c,k] of [['#3d3b35',2],['#a09b8c',0]])for(const r of roads){line(r.p);g.strokeStyle=c;g.lineWidth=(r.w-1)/SCALE*.62+k;g.stroke()}
 for(const [x,y,a,s] of barges){g.save();g.translate(x,y);g.rotate(-a*RAD);g.beginPath();g.ellipse(0,0,50*s,10*s,0,0,7);g.fillStyle='#6d5f56';g.fill();g.restore()}
 for(const s of solids()){
  if(s.w*s.d<2&&s.kind!=='wall')continue;const [x,y]=toPlan(s.x,s.z);g.save();g.translate(x,y);g.rotate(-s.a);const w=s.w/SCALE,d=Math.max(1.4,s.d/SCALE)
  g.fillStyle=s.kind==='fort'?(y>255?'#a0cecc':'#e37356'):s.h>10?'#e9e4d4':s.h>5?'#c9c0aa':s.h>3?'#a99b83':'#83796a';g.fillRect(-w/2,-d/2,w,d)
  if(s.h>3&&s.w>4){g.strokeStyle='#2a2a26';g.lineWidth=1;g.strokeRect(-w/2,-d/2,w,d)}g.restore()
 }
 if(labels){g.font='700 11px Inter,sans-serif';g.textAlign='center';g.textBaseline='middle';for(const [t,x,y] of zones){const w=g.measureText(t).width+10;g.fillStyle='#0b1319c9';g.fillRect(x-w/2,y-8,w,16);g.fillStyle='#fff';g.fillText(t,x,y+.5)}}
}
export function zoneAt(x,z){const p=toPlan(x,z);return zones.map(q=>[D(p,[q[1],q[2]]),q[0]]).sort((a,b)=>a[0]-b[0])[0][1]}
// ---- the 4 × 4 battle: lanes from the south stronghold to the north one
export const lanes=[
 [[143,431],[176,385],[170,358],[195,313],[213,283],[225,256],[275,210],[298,168],[345,153],[390,124],[450,94],[510,62],[531,56]],
 [[143,431],[182,398],[230,413],[263,388],[302,362],[296,330],[303,265],[325,222],[362,195],[395,157],[418,134],[450,94],[510,62],[531,56]],
 [[143,431],[182,398],[213,392],[252,437],[308,452],[340,447],[391,436],[412,408],[436,350],[470,292],[506,250],[504,186],[530,143],[537,115],[536,80],[531,56]],
 // through the panel yard, between the houses
 [[143,431],[182,398],[230,413],[263,388],[302,362],[299,300],[325,284],[372,263],[388,232],[418,196],[458,130],[480,76],[510,62],[531,56]]
].map(l=>l.map(p=>{const [x,z]=toWorld(...p);return {x,z}}))
// Where each side lands, a good minute's walk closer to the front than its fort
export const rally=[[200,395],[478,80]].map(p=>{const [x,z]=toWorld(...p);return {x,z}})
// The edge of dry ground as thin boxes that stop feet, found by walking a grid.
export function shoreline(step=1.2){
 const out=[],NX=Math.ceil(244/step),NZ=Math.ceil(230/step),at=(i,j)=>[i*step-122,j*step-115],wet=new Uint8Array((NX+1)*(NZ+1))
 for(let j=0;j<=NZ;j++)for(let i=0;i<=NX;i++)wet[i+j*(NX+1)]=dry(...at(i,j))?0:1
 const cut=(a,b,wa)=>{let l=0,h=1;for(let k=0;k<7;k++){const m=(l+h)/2;if((dry(a[0]+(b[0]-a[0])*m,a[1]+(b[1]-a[1])*m)?0:1)===wa)l=m;else h=m}return [a[0]+(b[0]-a[0])*l,a[1]+(b[1]-a[1])*l]}
 for(let j=0;j<NZ;j++)for(let i=0;i<NX;i++)for(const tri of [[[0,0],[1,0],[1,1]],[[0,0],[1,1],[0,1]]]){
  const p=tri.map(([a,b])=>at(i+a,j+b)),w=tri.map(([a,b])=>wet[i+a+(j+b)*(NX+1)]),q=[]
  for(let k=0;k<3;k++){const n=(k+1)%3;if(w[k]!==w[n])q.push(cut(p[k],p[n],w[k]))}
  if(q.length<2)continue
  const [a,b]=q,l=D(a,b);if(l>.01)out.push({x:(a[0]+b[0])/2,z:(a[1]+b[1])/2,w:l+.04,d:.04,h:0,a:Math.atan2(a[1]-b[1],b[0]-a[0]),shore:true})
 }
 return out
}
