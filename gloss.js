// Walls, wood and painted metal shine unevenly: the picture of a material also
// says how smooth each spot is. No extra textures, one program for all of them.
import * as T from './three.js';
// Roughness of the dark and of the bright spots, and the usual brightness of the picture.
const kinds={
 tin:[.62,.95,.037],sheet:[.46,.9,.33],gate:[.52,.86,.058],
 brick:[.96,.8,.176],face:[.96,.82,.141],panel:[.94,.8,.377],plaster:[.95,.84,.166],
 wood:[.93,.7,.113],slate:[.92,.74,.12],tile:[.9,.68,.12],prop:[.95,.72,.14],
 // Painted containers. Rust on the red one is darker than the paint, on the green one it is redder.
 red:[.93,.48,.1],green:[.92,.5,0]
};
// A list, not a mark on the material: a clone would copy the mark but not the shader.
const done=new WeakSet;
export function gloss(m,kind){
 const range=kinds[kind];
 if(!range||done.has(m)||!m.isMeshStandardMaterial)return m;
 done.add(m);
 const before=m.onBeforeCompile,key=m.customProgramCacheKey(),value=new T.Vector3(...range);
 m.customProgramCacheKey=()=>key+'|gloss';
 m.onBeforeCompile=function(s,r){
  before.call(this,s,r);
  s.uniforms.glossRange={value};
  s.fragmentShader='uniform vec3 glossRange;\n'+s.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
  #ifdef USE_MAP
   {vec3 paint=sampledDiffuseColor.rgb;
    #ifndef USE_ROUGHNESSMAP
    float spot=glossRange.z>0.?smoothstep(.55,1.6,dot(paint,vec3(.3,.59,.11))/glossRange.z):smoothstep(.5,.78,paint.g/(paint.r+.001));
    roughnessFactor=mix(glossRange.x,glossRange.y,spot);
    #endif
    // Small highlights far away would only glitter.
    roughnessFactor=mix(roughnessFactor,max(roughnessFactor,.87),smoothstep(14.,48.,length(vViewPosition)));}
  #endif`)
 };
 return m
}
// Everything on a finished map that is made of a known material.
export function glossAll(root){
 root.traverse(o=>{for(const m of [].concat(o.material||[])){
  if(m.name?.startsWith('rural-')){if(m.roughness>.8||m.roughnessMap)gloss(m,m.name.slice(6))}
  else if(m.name?.startsWith('prop-'))gloss(m,m.name.startsWith('prop-container0')?'green':m.name.startsWith('prop-container1')?'red':'prop');
  else if(m.userData?.stuff)gloss(m,m.userData.stuff)
 }})
}
