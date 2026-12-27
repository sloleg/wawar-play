// The ground of both maps. Every layer has a picture and a pack made from the same place:
// red and green are the slope, blue is the height. The slope always belongs to the picture above it.
import * as T from './three.js';
export const soils=['path','mud','road','leaves','litter'];
// Phones get pictures of half the size.
export const soilFile=(name,mobile)=>'rural-'+name+(mobile?'-s':'')+'.webp';
export const packFile=(name,mobile)=>'rural-'+name+'-g'+(mobile?'-s':'')+'.webp';
export const DEPTH=.045; // metres between the lowest and the highest grain
export const soilGLSL=`
 struct Soil{vec3 c;vec3 n;};
 float soilHash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
 float soilNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(soilHash(i),soilHash(i+vec2(1.,0.)),f.x),mix(soilHash(i+vec2(0.,1.)),soilHash(i+1.),f.x),f.y);}
 // Two turned copies hide the repeat. One of them wins at every spot, so grains stay sharp:
 // an average of the two would only blur them.
 Soil soilOf(sampler2D t,sampler2D g,vec2 q,vec2 dx,vec2 dy,float size,float other){
  const mat2 turn=mat2(.8,.6,-.6,.8);
  vec2 a=q/size,b=turn*q/other+.37;vec3 ga=textureGrad(g,a,dx/size,dy/size).xyz,gb=textureGrad(g,b,turn*dx/other,turn*dy/other).xyz;
  float w=smoothstep(.42,.58,soilNoise(q*.37)*.7+soilNoise(q*1.1)*.3+(gb.z-ga.z)*.35);
  gb.xy=(gb.xy*2.-1.)*turn*.5+.5;
  return Soil(mix(textureGrad(t,a,dx/size,dy/size).rgb,textureGrad(t,b,turn*dx/other,turn*dy/other).rgb,w),mix(ga,gb,w));
 }
 // Where two layers meet, the higher grain covers the lower one.
 float soilOver(float k,float up,float under){float e=smoothstep(.08,.92,k);return smoothstep(0.,1.,clamp((e-.5)*2.+.5+(up-under)*2.*e*(1.-e)*2.,0.,1.));}
`;
