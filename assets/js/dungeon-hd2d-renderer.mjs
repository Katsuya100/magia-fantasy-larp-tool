// Real-time WebGL2 HD-2D compositor matching 後編_composite_finishing_SKILL.md / 後編_composite.py:
//   Pass 1 (sceneFBO): pre-processed layer background -> shadows (under all sprites) ->
//                      nearest-neighbor sprites with alpha-masked top-to-bottom character fog
//                      and combat/ceremony transforms (rush, hit shake, landing, boss rise/implosion).
//   Pass 2 (tempFBO):  horizontal variable-radius Gaussian blur for bottom-of-screen gradient.
//   Pass 3 (screen):   vertical variable-radius Gaussian blur for bottom-of-screen gradient.
//
// No depth map is used for character fog or bottom-of-screen blur.
// Provides a Canvas2D fallback when WebGL2 is unavailable, and safe no-op in headless Node tests.

import {getHd2dConfig,normalizePlayerAvatarId,getPlayerMirrorVariant,getStoryNpcSprite} from './dungeon-hd2d-config.mjs';

const VERT_QUAD=`#version 300 es
in vec2 aPos;
in vec2 aUv;
out vec2 vUv;
void main(){
 vUv=aUv;
 gl_Position=vec4(aPos,0.0,1.0);
}`;

const FRAG_BG=`#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
out vec4 fragColor;
void main(){
 fragColor=vec4(texture(uTex,vUv).rgb,1.0);
}`;

const FRAG_SPRITE=`#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uFrameIndex;
uniform float uFrameCount;
uniform float uFlipX;
uniform float uBboxY0;
uniform float uBboxY1;
uniform vec3 uTint;
uniform float uDesaturate;
uniform vec3 uFogColor;
uniform float uFogStrength;
uniform float uFogReach;
uniform float uBrightness;
uniform float uGrayscale;
uniform float uOpacity;
out vec4 fragColor;
void main(){
 float fx=mix(vUv.x,1.0-vUv.x,uFlipX);
 float u=(uFrameIndex+fx)/max(1.0,uFrameCount);
 vec4 tex=texture(uTex,vec2(u,vUv.y));
 if(tex.a<0.02)discard;
 vec3 baseRgb=tex.rgb;
 if(uDesaturate>0.001){
  float baseLum=dot(baseRgb,vec3(0.299,0.587,0.114));
  baseRgb=mix(baseRgb,vec3(baseLum),uDesaturate);
 }
 baseRgb*=uTint;
 float localH=max(0.001,uBboxY1-uBboxY0);
 float vv=clamp((vUv.y-uBboxY0)/localH,0.0,1.0);
 float ff=uFogStrength*clamp(1.0-vv/max(0.01,uFogReach),0.0,1.0);
 vec3 rgb=mix(baseRgb,uFogColor,ff);
 float lum=dot(rgb,vec3(0.299,0.587,0.114));
 rgb=mix(rgb,vec3(lum),uGrayscale);
 rgb*=uBrightness;
 fragColor=vec4(clamp(rgb,0.0,1.0),tex.a*uOpacity);
}`;

const FRAG_SHADOW=`#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uFrameIndex;
uniform float uFrameCount;
uniform float uFlipX;
uniform float uFeetV;
uniform float uAlpha;
uniform float uBlurPx;
uniform vec2 uTexSize;
uniform int uIsRound;
out vec4 fragColor;
void main(){
 if(uIsRound==1){
  vec2 d=vUv*2.0-1.0;
  float dist=length(d);
  float edge=smoothstep(1.0,0.45,dist);
  if(edge<=0.001)discard;
  fragColor=vec4(0.0,0.0,0.0,edge*uAlpha);
  return;
 }
 if(vUv.y>uFeetV||vUv.y<0.0||vUv.x<0.0||vUv.x>1.0)discard;
 float baseU=uFrameIndex/max(1.0,uFrameCount);
 float maxU=(uFrameIndex+1.0)/max(1.0,uFrameCount);
 float fx=mix(vUv.x,1.0-vUv.x,uFlipX);
 float u=baseU+fx/max(1.0,uFrameCount);
 float a=0.0;
 if(uBlurPx<=0.05){
  a=texture(uTex,vec2(u,vUv.y)).a;
 }else{
  vec2 stepUv=vec2(uBlurPx/max(1.0,uTexSize.x),uBlurPx/max(1.0,uTexSize.y));
  float sumW=0.0;
  for(int oy=-2;oy<=2;oy++){
   for(int ox=-2;ox<=2;ox++){
    float w=exp(-float(ox*ox+oy*oy)*0.32);
    float su=clamp(u+float(ox)*stepUv.x,baseU,maxU);
    float sv=clamp(vUv.y+float(oy)*stepUv.y,0.0,1.0);
    a+=texture(uTex,vec2(su,sv)).a*w;
    sumW+=w;
   }
  }
  a/=max(0.0001,sumW);
 }
 if(a<0.01)discard;
 fragColor=vec4(0.0,0.0,0.0,a*uAlpha);
}`;

const FRAG_DUST=`#version 300 es
precision highp float;
in vec2 vUv;
uniform float uAlpha;
out vec4 fragColor;
void main(){
 float p1=smoothstep(0.42,0.0,length((vUv-vec2(0.18,0.72))*vec2(1.45,2.25)));
 float p2=smoothstep(0.46,0.0,length((vUv-vec2(0.36,0.62))*vec2(1.22,1.95)));
 float p3=smoothstep(0.48,0.0,length((vUv-vec2(0.52,0.72))*vec2(1.12,2.05)));
 float p4=smoothstep(0.46,0.0,length((vUv-vec2(0.68,0.64))*vec2(1.25,2.0)));
 float p5=smoothstep(0.40,0.0,length((vUv-vec2(0.84,0.73))*vec2(1.48,2.25)));
 float core=max(p3,max(p2,p4));
 float outer=max(p1,p5);
 float a=clamp(max(core,outer)*uAlpha,0.0,1.0);
 if(a<0.005)discard;
 vec3 warm=vec3(0.76,0.62,0.46);
 vec3 crest=vec3(0.92,0.82,0.64);
 vec3 shadow=vec3(0.60,0.47,0.36);
 vec3 col=mix(shadow,warm,smoothstep(0.15,0.65,core));
 col=mix(col,crest,smoothstep(0.45,0.95,p3*0.85+p2*0.4+p4*0.4));
 fragColor=vec4(col,a);
}`;

const FRAG_BLUR=`#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
uniform vec2 uResolution;
uniform float uBlurStart;
uniform float uBlurFull;
uniform float uMaxRadius;
out vec4 fragColor;
void main(){
 float yNorm=1.0-vUv.y;
 float t=clamp((yNorm-uBlurStart)/max(0.0001,uBlurFull-uBlurStart),0.0,1.0);
 t=t*t*(3.0-2.0*t);
 float sigma=t*uMaxRadius*(uResolution.y/941.0);
 if(sigma<0.06){
  fragColor=texture(uTex,vUv);
  return;
 }
 vec2 texel=uDir/uResolution;
 vec3 col=texture(uTex,vUv).rgb;
 float sumW=1.0;
 float inv2Sig2=0.5/max(0.01,sigma*sigma);
 for(int i=1;i<=12;i++){
  float fi=float(i);
  if(fi>sigma*2.4+0.5)break;
  float w=exp(-fi*fi*inv2Sig2);
  vec2 off=texel*fi;
  col+=texture(uTex,clamp(vUv+off,vec2(0.0),vec2(1.0))).rgb*w;
  col+=texture(uTex,clamp(vUv-off,vec2(0.0),vec2(1.0))).rgb*w;
  sumW+=2.0*w;
 }
 fragColor=vec4(col/sumW,1.0);
}`;

function clamp(v,lo,hi){return Math.max(lo,Math.min(hi,v));}
function lerp(a,b,t){return a+(b-a)*t;}
function sineWave(elapsedMs,periodMs,phase=0){
 return Math.sin(((elapsedMs/Math.max(16,periodMs))+phase)*Math.PI*2);
}

function compileShader(gl,type,source){
 const shader=gl.createShader(type);
 gl.shaderSource(shader,source);
 gl.compileShader(shader);
 if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
  const log=gl.getShaderInfoLog(shader)||'Shader compile error';
  gl.deleteShader(shader);
  throw Error(log);
 }
 return shader;
}

function createProgram(gl,vertSrc,fragSrc){
 const vs=compileShader(gl,gl.VERTEX_SHADER,vertSrc);
 const fs=compileShader(gl,gl.FRAGMENT_SHADER,fragSrc);
 const program=gl.createProgram();
 gl.attachShader(program,vs);
 gl.attachShader(program,fs);
 gl.linkProgram(program);
 gl.deleteShader(vs);
 gl.deleteShader(fs);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
  const log=gl.getProgramInfoLog(program)||'Program link error';
  gl.deleteProgram(program);
  throw Error(log);
 }
 return program;
}

function screenToNdcQuad(x0,y0,x1,y1,x2,y2,x3,y3,stageW,stageH){
 // corners: TL(0,0), TR(1,0), BL(0,1), BR(1,1) -> 2 triangles (6 vertices)
 const nx=x=>(x/stageW)*2-1;
 const ny=y=>1-(y/stageH)*2;
 return new Float32Array([
  nx(x0),ny(y0), 0,0,
  nx(x1),ny(y1), 1,0,
  nx(x2),ny(y2), 0,1,
  nx(x2),ny(y2), 0,1,
  nx(x1),ny(y1), 1,0,
  nx(x3),ny(y3), 1,1
 ]);
}

const FULLSCREEN_QUAD=new Float32Array([
 -1,-1, 0,0,
  1,-1, 1,0,
 -1, 1, 0,1,
 -1, 1, 0,1,
  1,-1, 1,0,
  1, 1, 1,1
]);

function transformPoint(px,py,pivotX,pivotY,scaleX,scaleY,rotRad,tx,ty){
 const lx=(px-pivotX)*scaleX;
 const ly=(py-pivotY)*scaleY;
 const c=Math.cos(rotRad),s=Math.sin(rotRad);
 return [pivotX+tx+lx*c-ly*s, pivotY+ty+lx*s+ly*c];
}

function computeSpriteScale(meta,cfg){
 const base=Number(cfg.spriteScale)||3.7;
 if(!meta?.bbox)return base;
 const bw=Math.max(1,meta.bbox[2]-meta.bbox[0]+1);
 const bh=Math.max(1,meta.bbox[3]-meta.bbox[1]+1);
 const maxH=cfg.stageHeight*(Number(cfg.maxSpriteHeightRatio)||0.62);
 const maxW=cfg.stageWidth*0.42;
 return Math.min(base,maxH/bh,maxW/bw);
}

export function computeCharacterMotion(side,cue,elapsedMs,reducedMotion,lungePx=96,enemyDeathFade={startRatio:0.56,endRatio:0.96,fadeDurationMs:420}){
 let tx=0,ty=0,scaleX=1,scaleY=1,rotDeg=0,brightness=1,grayscale=0,opacity=1,shadowScale=1,shadowAlpha=1;
 if(reducedMotion||!cue)return {tx,ty,scaleX,scaleY,rotDeg,brightness,grayscale,opacity,shadowScale,shadowAlpha};
 const t=Math.max(0,elapsedMs-cue.startMs);
 const sign=side==='hero'?1:-1;

 if(cue.kind==='rush'){
  const dur=440;
  if(t<dur){
   const p=t/dur;
   const back=-0.25*lungePx*sign;
   const fwd=lungePx*sign;
   const recoil=-0.15*lungePx*sign;
   if(p<0.2){
    const k=p/0.2;
    tx=lerp(0,back,k);scaleX=scaleY=lerp(1,0.97,k);rotDeg=lerp(0,-2*sign,k);
   }else if(p<0.46){
    const k=(p-0.2)/0.26;
    tx=lerp(back,fwd,k);scaleX=scaleY=lerp(0.97,1.1,k);rotDeg=lerp(-2*sign,4*sign,k);brightness=lerp(1,1.6,k);
   }else if(p<0.55){
    tx=fwd;scaleX=scaleY=1.1;rotDeg=4*sign;brightness=1.6;
   }else if(p<0.73){
    const k=(p-0.55)/0.18;
    tx=lerp(fwd,recoil,k);scaleX=scaleY=lerp(1.1,0.99,k);rotDeg=lerp(4*sign,-1*sign,k);brightness=lerp(1.6,1.0,k);
   }else{
    const k=(p-0.73)/0.27;
    tx=lerp(recoil,0,k);scaleX=scaleY=lerp(0.99,1,k);rotDeg=lerp(-1*sign,0,k);
   }
  }
 }else if(cue.kind==='impact'){
  const dur=440;
  if(t<dur){
   const p=t/dur;
   const recoilSign=side==='hero'?-1:1;
   if(p<0.38){
    // wind-up pause
   }else if(p<0.46){
    const k=(p-0.38)/0.08;
    scaleX=scaleY=lerp(1,0.94,k);rotDeg=lerp(0,2*recoilSign,k);brightness=lerp(1,2.35,k);
   }else if(p<0.55){
    scaleX=scaleY=0.94;rotDeg=2*recoilSign;brightness=2.35;
   }else if(p<0.68){
    const k=(p-0.55)/0.13;
    scaleX=scaleY=lerp(0.94,1.035,k);rotDeg=lerp(2*recoilSign,-1*recoilSign,k);brightness=lerp(2.35,1.25,k);
   }else{
    const k=(p-0.68)/0.32;
    scaleX=scaleY=lerp(1.035,1,k);rotDeg=lerp(-1*recoilSign,0,k);brightness=lerp(1.25,1,k);
   }
  }
 }else if(cue.kind==='guard'){
  const dur=440;
  if(t<dur){
   const p=t/dur;
   brightness=p<0.45?lerp(1,1.38,p/0.45):lerp(1.38,1,(p-0.45)/0.55);
  }
 }else if(cue.kind==='debuff'){
  const dur=440;
  if(t<dur){
   const p=t/dur;
   brightness=p<0.45?lerp(1,0.72,p/0.45):lerp(0.72,1,(p-0.45)/0.55);
  }
 }else if(cue.kind==='enter-normal'){
  if(cue.pendingTexture)return {tx:520,ty:-240,scaleX:0.84,scaleY:1.10,rotDeg:8,brightness:1,grayscale:0,opacity:0,shadowScale:0.40,shadowAlpha:0};
  const dur=cue.duration||380;
  if(t<dur){
   const p=t/dur;
   if(p<0.42){
    const k=p/0.42;
    const easeOut=1-Math.pow(1-k,2);
    opacity=clamp(p/0.14,0,1);
    tx=lerp(520,0,easeOut);
    ty=lerp(-240,0,k*k);
    scaleX=lerp(0.84,0.94,k);
    scaleY=lerp(1.10,1.06,k);
    rotDeg=lerp(8,0,k);
   }else if(p<0.56){
    const k=(p-0.42)/0.14;
    scaleX=lerp(0.94,1.11,k);
    scaleY=lerp(1.06,0.87,k);
   }else if(p<0.76){
    const k=(p-0.56)/0.20;
    ty=Math.sin(k*Math.PI)*-18;
    scaleX=lerp(1.11,0.97,k);
    scaleY=lerp(0.87,1.04,k);
   }else{
    const k=(p-0.76)/0.24;
    scaleX=lerp(0.97,1,k);
    scaleY=lerp(1.04,1,k);
   }
   shadowScale=clamp(1+ty/320,0.40,1.06);
   shadowAlpha=clamp(opacity*shadowScale,0,1);
  }
 }else if(cue.kind==='enter-boss'){
  if(cue.pendingTexture)return {tx:0,ty:140,scaleX:cue.bossTier!=='final'?0.76:1,scaleY:cue.bossTier!=='final'?0.76:1,rotDeg:0,brightness:0.3,grayscale:0,opacity:0,shadowScale:1,shadowAlpha:0};
  const dur=cue.duration||1650;
  const p=clamp(t/dur,0,1);
  const grow=cue.bossTier!=='final';
  if(p<0.18){
   const k=p/0.18;
   opacity=lerp(0,0.4,k);ty=lerp(140,92,k);scaleX=scaleY=grow?lerp(0.76,0.83,k):1;brightness=lerp(0.3,1.1,k);
  }else if(p<0.38){
   const k=(p-0.18)/0.2;
   opacity=lerp(0.4,0.75,k);ty=lerp(92,42,k);scaleX=scaleY=grow?lerp(0.83,0.92,k):1;brightness=lerp(1.1,1.7,k);
  }else if(p<0.65){
   const k=(p-0.38)/0.27;
   opacity=lerp(0.75,1,k);ty=lerp(42,10,k);scaleX=scaleY=grow?lerp(0.92,0.98,k):1;brightness=lerp(1.7,1.2,k);
  }else{
   const k=(p-0.65)/0.35;
   opacity=1;ty=lerp(10,0,k);scaleX=scaleY=grow?lerp(0.98,1,k):1;brightness=lerp(1.2,1,k);
  }
  if(t<900){
   const gain=t<135?1:1-(t-135)/765;
   const jolt=cue.bossTier==='final'?12:cue.bossTier==='milestone'?8:5;
   tx+=sineWave(t,200,cue.phase)*jolt*1.4*gain;
  }
  shadowAlpha=opacity;
 }else if(cue.kind==='death-boss'){
  const dur=cue.duration||2150;
  const p=clamp(t/dur,0,1);
  const jolt=cue.bossTier==='milestone'?8:5;
  if(p<0.44){
   const gain=p<0.36?1:1-(p-0.36)/0.08;
   tx+=sineWave(t,130,cue.phase)*jolt*0.85*gain;
   ty+=sineWave(t,130,cue.phase+0.25)*jolt*0.3*gain;
  }
  if(cue.fadeStartMs!=null){
   const fadeEndMs=Math.max(cue.fadeStartMs+120,cue.startMs+dur*0.92);
   const k=clamp((elapsedMs-cue.fadeStartMs)/Math.max(1,fadeEndMs-cue.fadeStartMs),0,1);
   opacity=1-(k*k*(3-2*k));
   brightness=lerp(1.8,0.6,k);
  }else if(cue.awaitAnimation){
   if(p<0.14)brightness=lerp(1,2.0,p/0.14);
   else if(p<0.23)brightness=lerp(2.0,2.45,(p-0.14)/0.09);
   else if(p<0.38){brightness=lerp(2.45,2.7,(p-0.23)/0.15);scaleX=scaleY=lerp(1,1.05,(p-0.23)/0.15);}
   else brightness=lerp(2.7,1.8,clamp((p-0.38)/0.32,0,1));
   if(p>0.80){
    const k=clamp((p-0.80)/0.12,0,1);
    opacity=1-(k*k*(3-2*k));
   }
  }else{
   if(p<0.14)brightness=lerp(1,2.0,p/0.14);
   else if(p<0.23)brightness=lerp(2.0,2.45,(p-0.14)/0.09);
   else if(p<0.38){brightness=lerp(2.45,2.7,(p-0.23)/0.15);scaleX=scaleY=lerp(1,1.05,(p-0.23)/0.15);}
   else if(p<0.65){
    const k=(p-0.38)/0.27;
    opacity=lerp(1,0.55,k);brightness=lerp(2.7,1.8,k);
   }else if(p<0.92){
    const k=(p-0.65)/0.27;
    opacity=lerp(0.55,0,k);brightness=lerp(1.8,0.6,k);
   }else{
    opacity=0;
   }
  }
  shadowAlpha=opacity;
 }else if(cue.kind==='death-final'){
  const dur=cue.duration||5700;
  const p=clamp(t/dur,0,1);
  if(p<0.24561){
   const gain=p<0.20?1:1-(p-0.20)/0.04561;
   tx+=sineWave(t,120,cue.phase)*10.5*gain;
   ty+=sineWave(t,120,cue.phase+0.25)*3.5*gain;
   brightness=lerp(1,1.35,p/0.24561);
  }else if(p<0.33333){
   const k=(p-0.24561)/(0.33333-0.24561);
   scaleX=scaleY=lerp(1,0.88,k);
   brightness=lerp(1.35,2.6,k);
  }else if(p<0.49123){
   const k=(p-0.33333)/(0.49123-0.33333);
   scaleX=scaleY=lerp(0.88,1.35,k);
   brightness=lerp(2.6,4.0,k);
   opacity=lerp(1,0,k);
  }else{
   opacity=0;
  }
  shadowAlpha=opacity;
 }else if(cue.kind==='death-normal'){
  if(side==='enemy'){
   const dur=cue.duration||1120;
   const p=clamp(t/dur,0,1);
   const start=clamp(Number(enemyDeathFade?.startRatio??0.56),0,0.95);
   const end=clamp(Number(enemyDeathFade?.endRatio??0.96),start+0.01,1);
   grayscale=lerp(0,0.22,clamp(p/Math.max(0.01,start),0,1));
   if(cue.fadeStartMs!=null){
    const fadeDur=Math.max(120,Number(enemyDeathFade?.fadeDurationMs??420));
    const fadeEndMs=Math.min(cue.startMs+dur*end,cue.fadeStartMs+fadeDur);
    const span=Math.max(60,fadeEndMs-cue.fadeStartMs);
    const k=clamp((elapsedMs-cue.fadeStartMs)/span,0,1);
    opacity=1-(k*k*(3-2*k));
   }else if(cue.awaitAnimation){
    if(p>0.82){
     const k=clamp((p-0.82)/Math.max(0.02,end-0.82),0,1);
     opacity=1-(k*k*(3-2*k));
    }
   }else if(p>=end){
    opacity=0;
   }else if(p>start){
    const k=(p-start)/(end-start);
    opacity=1-(k*k*(3-2*k));
   }
   shadowAlpha=opacity;
  }else{
   grayscale=0.18;
  }
 }

 // Overlay hit-shake envelope when also rushing (simultaneous attack+hit).
 if(cue.shakeAmp>0&&t<308){
  const gain=t<277?1:1-(t-277)/31;
  tx+=sineWave(t,115,cue.phase)*cue.shakeAmp*gain;
  ty+=sineWave(t,115,cue.phase+0.25)*cue.shakeAmp*0.33*gain;
 }

 return {tx,ty,scaleX,scaleY,rotDeg,brightness,grayscale,opacity,shadowScale,shadowAlpha};
}

export function createHd2dStageRenderer({canvas,manifest,animator,configOverride=null}={}){
 const cfg=()=>configOverride||getHd2dConfig();
 if(!canvas||typeof canvas.getContext!=='function'){
  return {
   ready:false,mode:'none',
   setLayer(){},setHero(){},setEnemy(){},setEnemyDefeated(){},
   triggerAttack(){},triggerHit(){},triggerGuard(){},triggerDebuff(){},
   triggerEnemyEntrance(){},triggerDefeat(){},prepareFatalDefeat(){},setHitStop(){},
   setActive(){},preloadBattle(){},getUnitScreenBounds(){return null;},
   dispose(){}
  };
 }

 let gl=null,ctx2d=null,mode='none';
 try{
  gl=canvas.getContext('webgl2',{alpha:false,antialias:false,premultipliedAlpha:false});
 }catch{gl=null;}
 if(!gl){
  try{ctx2d=canvas.getContext('2d');}catch{ctx2d=null;}
 }
 mode=gl?'webgl2':ctx2d?'canvas2d':'none';

 // State
 let activeLayer=1;
 let heroId='PC_WIZARD_M';
 let enemyId='foe_l001_1';
 let enemyDefeated=false;
 let active=false;
 let hitStop=false;
 let rafId=null;
 let lastNow=0;
 let clockMs=0;
 let dustEvents=[];
 const cues={hero:null,enemy:null};

 // Texture cache (URL -> { img, tex, w, h, loaded, failed, lastUsed })
 const cache=new Map();
 let useCounter=0;
 const MAX_CACHE=64;

 function bgUrl(layer){
  if(typeof layer==='string'&&/^BG_[A-Z0-9_]+$/.test(layer)){
   return 'assets/hd2d/backgrounds/'+layer+'.webp';
  }
  const n=clamp(Math.trunc(Number(layer)||1),1,100);
  return 'assets/hd2d/backgrounds/BG_L'+String(n).padStart(3,'0')+'.webp';
 }
 function spriteUrl(charId,motion){
  return 'assets/hd2d/sprites/'+encodeURIComponent(charId)+'/'+encodeURIComponent(motion)+'.webp';
 }
 function resolveSpriteAsset(side,charId){
  const mirrorEntry=side==='enemy'?manifest?.enemies?.[charId]:null;
  const variant=mirrorEntry?.mirrorVariant||(side==='enemy'?getPlayerMirrorVariant(charId):null);
  if(mirrorEntry?.mirrorPlayer||variant){
   const assetId=normalizePlayerAvatarId(heroId);
   return {assetId,meta:manifest?.players?.[assetId]||null,flipX:true,mirrorVariant:variant||'exact'};
  }
  if(side==='enemy'&&!manifest?.enemies?.[charId]){
   if(manifest?.npcs?.[charId]){
    return {assetId:charId,meta:manifest.npcs[charId],flipX:false,mirrorVariant:null};
   }
   const npc=getStoryNpcSprite(charId);
   if(npc){
    return {assetId:npc.fallbackPlayerId,meta:manifest?.players?.[npc.fallbackPlayerId]||null,flipX:true,mirrorVariant:null};
   }
  }
  const meta=side==='hero'?manifest?.players?.[charId]:manifest?.enemies?.[charId];
  return {assetId:charId,meta:meta||null,flipX:false,mirrorVariant:null};
 }
 function isReducedMotion(){
  return typeof window==='undefined'||typeof window.matchMedia!=='function'||window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 }

 function evictCacheIfNeeded(){
  if(cache.size<=MAX_CACHE)return;
  const enemyAssetId=resolveSpriteAsset('enemy',enemyId).assetId;
  const entries=[...cache.entries()].sort((a,b)=>a[1].lastUsed-b[1].lastUsed);
  for(const [url,entry] of entries){
   if(cache.size<=MAX_CACHE-8)break;
   if(url===bgUrl(activeLayer)||url.includes('/'+heroId+'/')||url.includes('/'+enemyAssetId+'/'))continue;
   if(gl&&entry.tex)gl.deleteTexture(entry.tex);
   cache.delete(url);
  }
 }

 function flushWaiters(entry){
  if(!entry.waiters?.length)return;
  const list=entry.waiters;
  entry.waiters=[];
  for(const fn of list)fn();
 }

 function getResource(url,nearest=false){
  let entry=cache.get(url);
  if(entry){entry.lastUsed=++useCounter;return entry;}
  entry={img:null,tex:null,w:0,h:0,loaded:false,failed:false,lastUsed:++useCounter,waiters:[]};
  cache.set(url,entry);
  if(typeof Image==='function'){
   const img=new Image();
   img.decoding='async';
   entry.img=img;
   img.onload=()=>{
    entry.w=img.naturalWidth||img.width;
    entry.h=img.naturalHeight||img.height;
    if(gl){
     const tex=gl.createTexture();
     gl.bindTexture(gl.TEXTURE_2D,tex);
     gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,nearest?gl.NEAREST:gl.LINEAR);
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,nearest?gl.NEAREST:gl.LINEAR);
     gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
     entry.tex=tex;
    }
    entry.loaded=true;
    evictCacheIfNeeded();
    flushWaiters(entry);
    if(active)renderOnce();
   };
   img.onerror=()=>{
    entry.failed=true;
    flushWaiters(entry);
   };
   img.src=url;
  }
  return entry;
 }

 function waitForResource(url,timeoutMs=700){
  if(mode==='none'||typeof Image!=='function')return Promise.resolve();
  const entry=getResource(url,true);
  if(entry.loaded||entry.failed)return Promise.resolve();
  return new Promise(resolve=>{
   let done=false;
   const finish=()=>{if(!done){done=true;clearTimeout(timer);resolve();}};
   const timer=setTimeout(finish,Math.max(0,timeoutMs));
   entry.waiters.push(finish);
  });
 }

 function resolvePendingEnemyEntrance(){
  if(!cues.enemy?.pendingTexture)return;
  const assetId=resolveSpriteAsset('enemy',enemyId).assetId;
  const res=getResource(spriteUrl(assetId,'idle'),true);
  if(!res.loaded||(mode==='webgl2'&&!res.tex))return;
  cues.enemy.pendingTexture=false;
  cues.enemy.startMs=clockMs;
  for(const d of dustEvents){
   if(d.pendingTexture){d.pendingTexture=false;d.startMs=clockMs;}
  }
 }

 function preloadCharacter(side,charId){
  if(!manifest||!charId||mode==='none'||typeof Image!=='function')return;
  const resolved=resolveSpriteAsset(side,charId);
  const meta=resolved.meta;
  if(!meta?.motions)return;
  for(const motion of Object.keys(meta.motions))getResource(spriteUrl(resolved.assetId,motion),true);
 }

 function preloadEnemy(charId,{idleOnly=false}={}){
  if(!manifest||!charId||mode==='none'||typeof Image!=='function')return;
  const resolved=resolveSpriteAsset('enemy',charId);
  if(idleOnly){
   getResource(spriteUrl(resolved.assetId,'idle'),true);
   return;
  }
  preloadCharacter('enemy',charId);
 }

 function preloadBattle(layer,hId,eId,nextEnemyIds=[]){
  getResource(bgUrl(layer),false);
  if(layer<100)getResource(bgUrl(layer+1),false);
  if(hId)preloadCharacter('hero',hId);
  if(eId)preloadCharacter('enemy',eId);
  if(Array.isArray(nextEnemyIds)){
   for(const item of nextEnemyIds){
    if(typeof item==='string')preloadEnemy(item);
    else if(item&&typeof item.id==='string')preloadEnemy(item.id,{idleOnly:Boolean(item.idleOnly)});
   }
  }
 }

 // WebGL2 pipeline setup
 let programs=null,quadBuf=null,fullBuf=null;
 let sceneFbo=null,sceneTex=null,tempFbo=null,tempTex=null,fboW=0,fboH=0;

 function ensureGlResources(){
  if(!gl||programs)return;
  programs={
   bg:createProgram(gl,VERT_QUAD,FRAG_BG),
   sprite:createProgram(gl,VERT_QUAD,FRAG_SPRITE),
   shadow:createProgram(gl,VERT_QUAD,FRAG_SHADOW),
   dust:createProgram(gl,VERT_QUAD,FRAG_DUST),
   blur:createProgram(gl,VERT_QUAD,FRAG_BLUR)
  };
  quadBuf=gl.createBuffer();
  fullBuf=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,fullBuf);
  gl.bufferData(gl.ARRAY_BUFFER,FULLSCREEN_QUAD,gl.STATIC_DRAW);
 }

 function createFbo(w,h){
  const tex=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  const fbo=gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  return {fbo,tex};
 }

 function ensureCanvasSize(){
  const c=cfg();
  const rect=typeof canvas.getBoundingClientRect==='function'?canvas.getBoundingClientRect():null;
  const dpr=Math.min(globalThis.devicePixelRatio||1,2);
  const targetW=rect&&rect.width>10?Math.min(c.stageWidth,Math.round(rect.width*dpr)):c.stageWidth;
  const targetH=Math.max(1,Math.round(targetW*c.stageHeight/c.stageWidth));
  if(canvas.width!==targetW||canvas.height!==targetH){
   canvas.width=targetW;
   canvas.height=targetH;
  }
  if(gl&&(fboW!==targetW||fboH!==targetH)){
   if(sceneFbo)gl.deleteFramebuffer(sceneFbo);
   if(sceneTex)gl.deleteTexture(sceneTex);
   if(tempFbo)gl.deleteFramebuffer(tempFbo);
   if(tempTex)gl.deleteTexture(tempTex);
   ({fbo:sceneFbo,tex:sceneTex}=createFbo(targetW,targetH));
   ({fbo:tempFbo,tex:tempTex}=createFbo(targetW,targetH));
   fboW=targetW;fboH=targetH;
  }
  return {w:targetW,h:targetH};
 }

 function bindQuad(program,buf,data){
  gl.bindBuffer(gl.ARRAY_BUFFER,buf);
  if(data)gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
  const posLoc=gl.getAttribLocation(program,'aPos');
  const uvLoc=gl.getAttribLocation(program,'aUv');
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc,2,gl.FLOAT,false,16,0);
  gl.enableVertexAttribArray(uvLoc);
  gl.vertexAttribPointer(uvLoc,2,gl.FLOAT,false,16,8);
 }

 function unitPlacement(side,charId,c){
  const resolved=resolveSpriteAsset(side,charId);
  const meta=resolved.meta;
  const anchor=side==='hero'?c.heroPos:c.enemyPos;
  const fw=meta?.fw||(side==='hero'?240:200);
  const fh=meta?.fh||(side==='hero'?210:200);
  const rawBbox=meta?.bbox||[0,0,fw-1,fh-1];
  const origCx=(rawBbox[0]+rawBbox[2])/2;
  const bbox=resolved.flipX
   ?[fw-1-rawBbox[2],rawBbox[1],fw-1-rawBbox[0],rawBbox[3]]
   :rawBbox;
  const scale=computeSpriteScale(meta,c);
  const cx=(bbox[0]+bbox[2])/2;
  const feetLocal=bbox[3];
  const left=anchor.x-cx*scale;
  const top=anchor.feetY-feetLocal*scale;
  return {
   meta,fw,fh,bbox,scale,cx,origCx,feetLocal,
   anchorX:anchor.x,anchorY:anchor.feetY,
   left,top,drawW:fw*scale,drawH:fh*scale,
   assetId:resolved.assetId,flipX:resolved.flipX,mirrorVariant:resolved.mirrorVariant
  };
 }

 function renderWebgl(){
  ensureGlResources();
  const c=cfg();
  const {w,h}=ensureCanvasSize();
  const sw=c.stageWidth,sh=c.stageHeight;
  const fogArr=(typeof activeLayer==='string'&&manifest?.extraFogColors?.[activeLayer])||manifest?.fogColors?.[String(activeLayer)]||[0.72,0.74,0.82];
  const reduced=isReducedMotion();

  // --- Pass 1: Background + Shadows + Sprites into sceneFBO ---
  gl.bindFramebuffer(gl.FRAMEBUFFER,sceneFbo);
  gl.viewport(0,0,w,h);
  gl.clearColor(0.05,0.06,0.10,1.0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.disable(gl.BLEND);

  const bg=getResource(bgUrl(activeLayer),false);
  if(bg.loaded&&bg.tex){
   gl.useProgram(programs.bg);
   const bgVerts=new Float32Array([
    -1,-1, 0,1,
     1,-1, 1,1,
    -1, 1, 0,0,
    -1, 1, 0,0,
     1,-1, 1,1,
     1, 1, 1,0
   ]);
   bindQuad(programs.bg,quadBuf,bgVerts);
   gl.activeTexture(gl.TEXTURE0);
   gl.bindTexture(gl.TEXTURE_2D,bg.tex);
   gl.uniform1i(gl.getUniformLocation(programs.bg,'uTex'),0);
   gl.drawArrays(gl.TRIANGLES,0,6);
  }

  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);

  const drawList=[];
  resolvePendingEnemyEntrance();
  for(const side of ['hero','enemy']){
   const snap=animator.snapshot(side);
   if(!snap?.characterId)continue;
   if(side==='enemy'&&(enemyDefeated||!snap.visible))continue;
   const place=unitPlacement(side,snap.characterId,c);
   const res=getResource(spriteUrl(place.assetId,snap.motion),true);
   if(!res.loaded||!res.tex)continue;
   const activeCue=cues[side];
   if(side==='enemy'&&activeCue&&(activeCue.kind==='death-normal'||activeCue.kind==='death-boss')&&activeCue.awaitAnimation&&activeCue.fadeStartMs==null&&snap.mode==='defeat'&&snap.finished){
    activeCue.fadeStartMs=clockMs;
   }
   const motion=computeCharacterMotion(side,activeCue,clockMs,reduced,Number(c.animation?.attackLungePx??96),c.animation?.enemyDeathFade);
   if(motion.opacity<=0.005)continue;
   drawList.push({side,snap,res,place,motion});
  }

  // Shadows first, under ALL characters.
  const shCfg=c.shadow;
  gl.useProgram(programs.shadow);
  gl.uniform1i(gl.getUniformLocation(programs.shadow,'uTex'),0);
  for(const item of drawList){
   const {place,snap,res,motion}=item;
   const sAlpha=(shCfg.style==='round'?shCfg.roundAlpha:shCfg.alpha)*motion.shadowAlpha;
   if(sAlpha<=0.005)continue;
   const feetX=place.anchorX+motion.tx;
   const feetY=place.anchorY;
   if(shCfg.style==='round'){
    const bw=(place.bbox[2]-place.bbox[0]+1)*place.scale*motion.shadowScale;
    const rw=bw*(shCfg.roundWidthRatio??0.95);
    const rh=rw*(shCfg.roundAspect??0.30);
    const verts=screenToNdcQuad(
     feetX-rw/2,feetY-rh/2, feetX+rw/2,feetY-rh/2,
     feetX-rw/2,feetY+rh/2, feetX+rw/2,feetY+rh/2,
     sw,sh
    );
    bindQuad(programs.shadow,quadBuf,verts);
    gl.uniform1i(gl.getUniformLocation(programs.shadow,'uIsRound'),1);
    gl.uniform1f(gl.getUniformLocation(programs.shadow,'uAlpha'),sAlpha);
    gl.drawArrays(gl.TRIANGLES,0,6);
   }else{
    const dirSign=shCfg.direction==='front'?1:-1;
    const flat=shCfg.flat??0.30;
    const dx=shCfg.dx??0.38;
    const sc=place.scale*motion.shadowScale;
    const proj=(lx,ly)=>{
     const hAbove=place.feetLocal-ly;
     return [
      feetX+(lx-place.cx)*sc+hAbove*dx*sc,
      feetY+dirSign*hAbove*flat*sc
     ];
    };
    const [x0,y0]=proj(0,0);
    const [x1,y1]=proj(place.fw,0);
    const [x2,y2]=proj(0,place.fh);
    const [x3,y3]=proj(place.fw,place.fh);
    const verts=screenToNdcQuad(x0,y0,x1,y1,x2,y2,x3,y3,sw,sh);
    bindQuad(programs.shadow,quadBuf,verts);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,res.tex);
    gl.uniform1i(gl.getUniformLocation(programs.shadow,'uIsRound'),0);
    gl.uniform1f(gl.getUniformLocation(programs.shadow,'uFrameIndex'),snap.frameIndex);
    gl.uniform1f(gl.getUniformLocation(programs.shadow,'uFrameCount'),snap.frameCount);
    gl.uniform1f(gl.getUniformLocation(programs.shadow,'uFlipX'),place.flipX?1.0:0.0);
    gl.uniform1f(gl.getUniformLocation(programs.shadow,'uFeetV'),place.feetLocal/place.fh);
    gl.uniform1f(gl.getUniformLocation(programs.shadow,'uAlpha'),sAlpha);
    gl.uniform1f(gl.getUniformLocation(programs.shadow,'uBlurPx'),shCfg.direction==='front'?0:((shCfg.blur??2)/Math.max(1,place.scale)*0.5));
    gl.uniform2f(gl.getUniformLocation(programs.shadow,'uTexSize'),res.w,res.h);
    gl.drawArrays(gl.TRIANGLES,0,6);
   }
  }

  // Sprites with alpha-masked character fog.
  gl.useProgram(programs.sprite);
  gl.uniform1i(gl.getUniformLocation(programs.sprite,'uTex'),0);
  gl.uniform3f(gl.getUniformLocation(programs.sprite,'uFogColor'),fogArr[0],fogArr[1],fogArr[2]);
  gl.uniform1f(gl.getUniformLocation(programs.sprite,'uFogStrength'),c.charFog.strength??0.24);
  gl.uniform1f(gl.getUniformLocation(programs.sprite,'uFogReach'),c.charFog.reach??0.92);

  for(const item of drawList){
   const {place,snap,res,motion}=item;
   const rotRad=motion.rotDeg*Math.PI/180;
   const pivotX=place.anchorX;
   const pivotY=place.anchorY;
   const p0=transformPoint(place.left,place.top,pivotX,pivotY,motion.scaleX,motion.scaleY,rotRad,motion.tx,motion.ty);
   const p1=transformPoint(place.left+place.drawW,place.top,pivotX,pivotY,motion.scaleX,motion.scaleY,rotRad,motion.tx,motion.ty);
   const p2=transformPoint(place.left,place.top+place.drawH,pivotX,pivotY,motion.scaleX,motion.scaleY,rotRad,motion.tx,motion.ty);
   const p3=transformPoint(place.left+place.drawW,place.top+place.drawH,pivotX,pivotY,motion.scaleX,motion.scaleY,rotRad,motion.tx,motion.ty);
   const verts=screenToNdcQuad(p0[0],p0[1],p1[0],p1[1],p2[0],p2[1],p3[0],p3[1],sw,sh);
   bindQuad(programs.sprite,quadBuf,verts);
   gl.activeTexture(gl.TEXTURE0);
   gl.bindTexture(gl.TEXTURE_2D,res.tex);
   gl.uniform1f(gl.getUniformLocation(programs.sprite,'uFrameIndex'),snap.frameIndex);
   gl.uniform1f(gl.getUniformLocation(programs.sprite,'uFrameCount'),snap.frameCount);
   gl.uniform1f(gl.getUniformLocation(programs.sprite,'uFlipX'),place.flipX?1.0:0.0);
   if(place.mirrorVariant==='dark'){
    const tint=c.mirrorDark?.tint||[0.38,0.34,0.44];
    gl.uniform3f(gl.getUniformLocation(programs.sprite,'uTint'),tint[0],tint[1],tint[2]);
    gl.uniform1f(gl.getUniformLocation(programs.sprite,'uDesaturate'),c.mirrorDark?.desaturate??0.45);
   }else{
    gl.uniform3f(gl.getUniformLocation(programs.sprite,'uTint'),1.0,1.0,1.0);
    gl.uniform1f(gl.getUniformLocation(programs.sprite,'uDesaturate'),0.0);
   }
   gl.uniform1f(gl.getUniformLocation(programs.sprite,'uBboxY0'),place.bbox[1]/place.fh);
   gl.uniform1f(gl.getUniformLocation(programs.sprite,'uBboxY1'),place.bbox[3]/place.fh);
   gl.uniform1f(gl.getUniformLocation(programs.sprite,'uBrightness'),motion.brightness);
   gl.uniform1f(gl.getUniformLocation(programs.sprite,'uGrayscale'),motion.grayscale);
   gl.uniform1f(gl.getUniformLocation(programs.sprite,'uOpacity'),motion.opacity);
   gl.drawArrays(gl.TRIANGLES,0,6);
  }

  // Landing dust billows drawn in front of sprite feet (normal & boss entrance).
  if(dustEvents.length>0&&!reduced){
   gl.useProgram(programs.dust);
   const aliveDust=[];
   for(const d of dustEvents){
    if(d.pendingTexture){aliveDust.push(d);continue;}
    const dt=clockMs-d.startMs;
    if(dt>=d.duration)continue;
    aliveDust.push(d);
    const p=dt/d.duration;
    let alpha=0,sy=1,sx=1,oy=0;
    if(d.kind==='boss'){
     const cyc=(dt%300)/300;
     alpha=cyc<0.2?lerp(0,0.92,cyc/0.2):cyc<0.58?lerp(0.92,0.72,(cyc-0.2)/0.38):lerp(0.72,0,(cyc-0.58)/0.42);
     sx=lerp(0.55,1.65,cyc);sy=lerp(0.48,1.32,cyc);oy=lerp(16,-48,cyc);
    }else{
     alpha=dt<140?0:dt<200?lerp(0,0.94,(dt-140)/60):dt<520?lerp(0.94,0.68,(dt-200)/320):lerp(0.68,0,(dt-520)/260);
     sx=lerp(0.42,1.85,p);sy=lerp(0.48,1.38,p);oy=lerp(14,-38,p);
    }
    if(alpha<=0.005)continue;
    const dw=d.width*sx,dh=d.height*sy;
    const cx=d.x,cy=d.y+oy;
    const verts=screenToNdcQuad(cx-dw/2,cy-dh, cx+dw/2,cy-dh, cx-dw/2,cy+dh*0.25, cx+dw/2,cy+dh*0.25, sw,sh);
    bindQuad(programs.dust,quadBuf,verts);
    gl.uniform1f(gl.getUniformLocation(programs.dust,'uAlpha'),alpha);
    gl.drawArrays(gl.TRIANGLES,0,6);
   }
   dustEvents=aliveDust;
  }

  gl.disable(gl.BLEND);

  // --- Pass 2: Horizontal bottom-of-screen blur into tempFBO ---
  gl.useProgram(programs.blur);
  gl.uniform1i(gl.getUniformLocation(programs.blur,'uTex'),0);
  gl.uniform2f(gl.getUniformLocation(programs.blur,'uResolution'),w,h);
  gl.uniform1f(gl.getUniformLocation(programs.blur,'uBlurStart'),c.bottomBlur.start??0.78);
  gl.uniform1f(gl.getUniformLocation(programs.blur,'uBlurFull'),c.bottomBlur.full??0.995);
  gl.uniform1f(gl.getUniformLocation(programs.blur,'uMaxRadius'),c.bottomBlur.maxRadius??6);

  gl.bindFramebuffer(gl.FRAMEBUFFER,tempFbo);
  gl.viewport(0,0,w,h);
  bindQuad(programs.blur,fullBuf,null);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D,sceneTex);
  gl.uniform2f(gl.getUniformLocation(programs.blur,'uDir'),1,0);
  gl.drawArrays(gl.TRIANGLES,0,6);

  // --- Pass 3: Vertical bottom-of-screen blur to screen ---
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  gl.viewport(0,0,w,h);
  bindQuad(programs.blur,fullBuf,null);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D,tempTex);
  gl.uniform2f(gl.getUniformLocation(programs.blur,'uDir'),0,1);
  gl.drawArrays(gl.TRIANGLES,0,6);
 }

 function renderCanvas2d(){
  const c=cfg();
  const {w,h}=ensureCanvasSize();
  const sx=w/c.stageWidth,sy=h/c.stageHeight;
  const reduced=isReducedMotion();
  ctx2d.clearRect(0,0,w,h);
  const bg=getResource(bgUrl(activeLayer),false);
  if(bg.loaded&&bg.img)ctx2d.drawImage(bg.img,0,0,w,h);
  resolvePendingEnemyEntrance();
  ctx2d.imageSmoothingEnabled=false;
  for(const side of ['hero','enemy']){
   const snap=animator.snapshot(side);
   if(!snap?.characterId||(side==='enemy'&&(enemyDefeated||!snap.visible)))continue;
   const place=unitPlacement(side,snap.characterId,c);
   const res=getResource(spriteUrl(place.assetId,snap.motion),true);
   if(!res.loaded||!res.img)continue;
   const activeCue=cues[side];
   if(side==='enemy'&&activeCue&&(activeCue.kind==='death-normal'||activeCue.kind==='death-boss')&&activeCue.awaitAnimation&&activeCue.fadeStartMs==null&&snap.mode==='defeat'&&snap.finished){
    activeCue.fadeStartMs=clockMs;
   }
   const motion=computeCharacterMotion(side,activeCue,clockMs,reduced,Number(c.animation?.attackLungePx??96),c.animation?.enemyDeathFade);
   if(motion.opacity<=0.005)continue;
   const srcW=place.fw,srcH=place.fh;
   ctx2d.save();
   ctx2d.globalAlpha=motion.opacity;
   if(place.mirrorVariant==='dark')ctx2d.filter='brightness(0.42) saturate(0.55)';
   ctx2d.translate((place.anchorX+motion.tx)*sx,(place.anchorY+motion.ty)*sy);
   if(motion.rotDeg)ctx2d.rotate(motion.rotDeg*Math.PI/180);
   if(place.flipX){
    ctx2d.scale(-motion.scaleX,motion.scaleY);
    ctx2d.drawImage(res.img,snap.frameIndex*srcW,0,srcW,srcH,-(place.origCx*place.scale)*sx,(place.top-place.anchorY)*sy,place.drawW*sx,place.drawH*sy);
   }else{
    ctx2d.scale(motion.scaleX,motion.scaleY);
    ctx2d.drawImage(res.img,snap.frameIndex*srcW,0,srcW,srcH,(place.left-place.anchorX)*sx,(place.top-place.anchorY)*sy,place.drawW*sx,place.drawH*sy);
   }
   ctx2d.restore();
  }
 }

 function renderOnce(){
  if(mode==='webgl2')renderWebgl();
  else if(mode==='canvas2d')renderCanvas2d();
 }

 function tick(now){
  rafId=null;
  if(!active)return;
  if(!lastNow)lastNow=now;
  const dt=Math.min(100,Math.max(0,now-lastNow));
  lastNow=now;
  const reduced=isReducedMotion();
  if(!hitStop&&!reduced)clockMs+=dt;
  animator.advance(dt,{hitStop,reducedMotion:reduced});
  renderOnce();
  rafId=requestAnimationFrame(tick);
 }

 function ensureLoop(){
  if(active&&rafId===null&&typeof requestAnimationFrame==='function'){
   lastNow=0;
   rafId=requestAnimationFrame(tick);
  }
 }

 function stopLoop(){
  if(rafId!==null&&typeof cancelAnimationFrame==='function'){
   cancelAnimationFrame(rafId);
   rafId=null;
  }
 }

 function setCue(side,kind,extra={}){
  cues[side]={kind,startMs:clockMs,phase:(Math.random()),...extra};
 }

 return {
  ready:mode!=='none',
  mode,
  setLayer(layer){
   const next=typeof layer==='string'&&/^BG_[A-Z0-9_]+$/.test(layer)?layer:clamp(Math.trunc(Number(layer)||1),1,100);
   if(next!==activeLayer){activeLayer=next;getResource(bgUrl(activeLayer),false);}
   if(active)renderOnce();
  },
  setHero(charId){
   heroId=normalizePlayerAvatarId(charId);
   animator.setCharacter('hero',heroId);
   preloadCharacter('hero',heroId);
   if(active)renderOnce();
  },
  setEnemy(charId){
   enemyId=charId||'foe_l001_1';
   animator.setCharacter('enemy',enemyId);
   preloadCharacter('enemy',enemyId);
   if(active)renderOnce();
  },
  setEnemyDefeated(defeated){
   enemyDefeated=Boolean(defeated);
   if(!enemyDefeated){
    animator.resetToIdle('enemy');
    if(cues.enemy?.kind?.startsWith('death-'))cues.enemy=null;
   }
   if(active)renderOnce();
  },
  resetHero(){
   animator.resetToIdle('hero');
   cues.hero=null;
   if(active)renderOnce();
  },
  triggerAttack(side,rng=Math.random){
   const motion=animator.triggerAttack(side,rng);
   setCue(side,'rush');
   if(active)renderOnce();
   return motion;
  },
  triggerHit(side,affinity='none'){
   const shakeAmp=affinity==='weak'?32:affinity==='resist'?14:22;
   const prev=cues[side];
   if(prev&&prev.kind==='rush'&&clockMs-prev.startMs<120){
    prev.shakeAmp=shakeAmp;
   }else{
    setCue(side,'impact',{shakeAmp});
   }
   if(active)renderOnce();
  },
  triggerGuard(side){
   if(!cues[side]||cues[side].kind!=='rush')setCue(side,'guard');
  },
  triggerDebuff(side){
   if(!cues[side]||cues[side].kind!=='rush')setCue(side,'debuff');
  },
  triggerEnemyEntrance(bossTier='none',duration=820){
   enemyDefeated=false;
   animator.resetToIdle('enemy');
   const c=cfg();
   const assetId=resolveSpriteAsset('enemy',enemyId).assetId;
   const res=getResource(spriteUrl(assetId,'idle'),true);
   const pending=!res.loaded||(mode==='webgl2'&&!res.tex);
   const place=unitPlacement('enemy',enemyId,c);
   const spriteW=(place.bbox[2]-place.bbox[0]+1)*place.scale;
   if(bossTier&&bossTier!=='none'){
    const dustW=Math.max(380,spriteW*1.95);
    setCue('enemy','enter-boss',{bossTier,duration,pendingTexture:pending});
    dustEvents.push({kind:'boss',x:place.anchorX,y:place.anchorY,width:dustW,height:170,startMs:clockMs,duration:900,pendingTexture:pending});
   }else{
    const dustW=Math.max(320,spriteW*1.75);
    setCue('enemy','enter-normal',{duration:380,pendingTexture:pending});
    dustEvents.push({kind:'normal',x:place.anchorX,y:place.anchorY,width:dustW,height:145,startMs:clockMs,duration:780,pendingTexture:pending});
   }
   if(active)renderOnce();
  },
  waitForEnemyReady(timeoutMs=700){
   const assetId=resolveSpriteAsset('enemy',enemyId).assetId;
   return waitForResource(spriteUrl(assetId,'idle'),timeoutMs);
  },
  prepareFatalDefeat(side,{permadeath=false,bossTier='none',drainSpeed=null}={}){
   const motion=animator.queueDefeat?.(side,{permadeath,bossTier,drainSpeed})??null;
   if(active)renderOnce();
   return motion;
  },
  triggerDefeat(side,{permadeath=false,bossTier='none',duration=1120}={}){
   const motion=animator.triggerDefeat(side,{permadeath,bossTier,keepIfActive:true});
   if(side==='enemy'){
    const snap=animator.snapshot('enemy');
    const alreadyFinished=snap?.mode==='defeat'&&snap?.finished;
    if(enemyId==='boss_l100'||bossTier==='final')setCue('enemy','death-final',{bossTier:'final',duration});
    else if(bossTier&&bossTier!=='none')setCue('enemy','death-boss',{bossTier,duration,awaitAnimation:true,fadeStartMs:alreadyFinished?clockMs:null});
    else setCue('enemy','death-normal',{duration,awaitAnimation:true,fadeStartMs:alreadyFinished?clockMs:null});
   }else{
    setCue('hero','death-normal',{duration});
   }
   if(active)renderOnce();
   return motion;
  },
  setHitStop(on){
   hitStop=Boolean(on);
  },
  setActive(next){
   active=Boolean(next);
   if(active){
    ensureCanvasSize();
    renderOnce();
    ensureLoop();
   }else{
    stopLoop();
   }
  },
  preloadEnemy,
  preloadBattle,
  renderOnce,
  getUnitScreenBounds(side){
   const c=cfg();
   const charId=side==='hero'?heroId:enemyId;
   const place=unitPlacement(side,charId,c);
   const bx0=place.left+place.bbox[0]*place.scale;
   const by0=place.top+place.bbox[1]*place.scale;
   const bx1=place.left+place.bbox[2]*place.scale;
   const by1=place.top+place.bbox[3]*place.scale;
   return {
    leftPct:(bx0/c.stageWidth)*100,
    topPct:(by0/c.stageHeight)*100,
    rightPct:(bx1/c.stageWidth)*100,
    bottomPct:(by1/c.stageHeight)*100,
    centerXPct:(((bx0+bx1)/2)/c.stageWidth)*100,
    centerYPct:(((by0+by1)/2)/c.stageHeight)*100
   };
  },
  dispose(){
   stopLoop();
   if(gl){
    for(const entry of cache.values())if(entry.tex)gl.deleteTexture(entry.tex);
    cache.clear();
    if(sceneFbo)gl.deleteFramebuffer(sceneFbo);
    if(sceneTex)gl.deleteTexture(sceneTex);
    if(tempFbo)gl.deleteFramebuffer(tempFbo);
    if(tempTex)gl.deleteTexture(tempTex);
    if(quadBuf)gl.deleteBuffer(quadBuf);
    if(fullBuf)gl.deleteBuffer(fullBuf);
   }
  }
 };
}
