import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {
 SYNTHESIZED_POWER_RATE,SYNTHESIZED_FONT_FAMILY,MIN_DUNGEON_POWER,
 CIRCLE_PATTERNS,SPELL_VARIATIONS,SIGIL_DESIGNS,
 synthesizedPower,createSynthesisRecipe,paintSynthesizedCircle,initCircleSynthesizer
} from '../assets/js/dungeon-circle-synthesize.mjs';
import {openStore,getProfile,allCircles,saveProfile} from '../assets/js/dungeon-store.mjs';
import {fakeDungeonBrowser} from './helpers/fake-dungeon-browser.mjs';

// 1. Power scaling matches the former hand-drawn 60% reduction.
assert.equal(SYNTHESIZED_POWER_RATE,0.6);
assert.match(SYNTHESIZED_FONT_FAMILY,/Yuji Mai/);
assert.equal(MIN_DUNGEON_POWER,250);
for(const [raw,expected] of [[1,151],[100,180],[200,210],[250,225],[400,270],[416,275],[417,275],[418,275],[500,300],[833,500],[834,500],[835,501],[1000,600]]){
 assert.equal(synthesizedPower(raw),expected,'60% auto-synthesized reduction after scaling '+raw);
}
assert.equal(synthesizedPower(500,0.8),400);
assert.throws(()=>synthesizedPower(0));
assert.throws(()=>synthesizedPower(NaN));
assert.throws(()=>synthesizedPower(500,0));
assert.throws(()=>synthesizedPower(500,1.2));

// 2. Pattern geometry, ink luminance, and clean outer rim (no ornaments outside the outer ring).
const synthSource=await readFile(new URL('../assets/js/dungeon-circle-synthesize.mjs',import.meta.url),'utf8');
const htmlSource=await readFile(new URL('../dungeon.html',import.meta.url),'utf8');
assert.doesNotMatch(htmlSource,/id="circleSynthesizeTitle"/,'synthesize preview has no visible title overlay');
assert.match(htmlSource,/id="circleSynthesizeDialog"[^>]*aria-label="魔法陣を自動構築する"/,'synthesize dialog keeps an accessible label');
assert.match(htmlSource,/id="circleSynthesizeShuffle"[^>]*>再構築<\/button>/,'shuffle button uses 再構築 label');
assert.match(htmlSource,/id="circleSynthesizePreview"[\s\S]*?<p class="circle-synthesize-note">※自動構築の魔法陣は、手描き・撮影より威力が抑えられます。<\/p>/,'note sits below preview with ※ prefix');
assert.doesNotMatch(htmlSource,/自動合成|再合成|魔法陣作成|魔法陣を作成する/,'old synthesize and creation labels are removed');
// Verify first-choice illustration cards and grimoire section split.
for(const asset of ['circle-choice-synthesize.webp','circle-choice-draw.webp','circle-choice-photo.webp']){
 const bytes=await readFile(new URL('../assets/images/'+asset,import.meta.url));
 assert.equal(bytes.subarray(0,4).toString('ascii'),'RIFF','valid WebP RIFF header: '+asset);
 assert.equal(bytes.subarray(8,12).toString('ascii'),'WEBP','valid WebP signature: '+asset);
}
const choiceDialog=htmlSource.slice(htmlSource.indexOf('id="circleFirstChoiceDialog"'),htmlSource.indexOf('id="magicInkDialog"'));
assert.match(choiceDialog,/id="circleFirstChoiceTitle"[^>]*>魔法陣構築<\/h2>/,'first choice title is 魔法陣構築');
for(const [id,label,img] of [
 ['circleFirstChoiceSynthesize','自動構築（かんたん）','circle-choice-synthesize.webp'],
 ['circleFirstChoiceDraw','描く（定番）','circle-choice-draw.webp'],
 ['circleFirstChoicePhoto','撮る（やりこみ）','circle-choice-photo.webp']
]){
 assert.ok(choiceDialog.includes('id="'+id+'"')&&choiceDialog.includes('<span>'+label+'</span>')&&choiceDialog.includes(img),'first choice card: '+id);
}
assert.ok(choiceDialog.indexOf('circleFirstChoiceSynthesize')<choiceDialog.indexOf('circleFirstChoiceDraw')&&
 choiceDialog.indexOf('circleFirstChoiceDraw')<choiceDialog.indexOf('circleFirstChoicePhoto'),'synthesize first (top), draw & photo below');
const libraryHtml=htmlSource.split('<section id="library"')[1].split('</section>')[0];
assert.match(libraryHtml,/<h2>魔導書<\/h2>/,'library heading remains 魔導書');
assert.doesNotMatch(libraryHtml,/魔法陣一覧/,'library has no separate 魔法陣一覧 heading');
assert.match(libraryHtml,/id="openCircleCreate"[^>]*>魔法陣を構築する<\/button>/,'library has a single construct button');
assert.doesNotMatch(libraryHtml,/id="openCircleDrawing"|id="openCircleCamera"|id="openCircleSynthesize"/,'old 3 direct buttons removed from library');
assert.doesNotMatch(synthSource,/paintOrnaments|ornament\s*:/,'no decorations may be drawn outside the outer circle');
assert.equal(CIRCLE_PATTERNS.length,1);
assert.equal(new Set(CIRCLE_PATTERNS.map(p=>p.id)).size,1);
for(const p of CIRCLE_PATTERNS){
 assert.equal(Object.hasOwn(p,'ornament'),false,'pattern must not define outer ornaments: '+p.id);
 assert.ok(p.outerRadius>=0.42&&p.outerRadius<=0.435,'outer radius near camera guide: '+p.id);
 const ratio=p.innerRadius/p.outerRadius;
 assert.ok(ratio>=0.70&&ratio<=0.76,'optimal inner/outer ratio for detection: '+p.id);
 assert.match(p.inkColor,/^#[0-9a-f]{6}$/i);
 const r=parseInt(p.inkColor.slice(1,3),16),g=parseInt(p.inkColor.slice(3,5),16),b=parseInt(p.inkColor.slice(5,7),16);
 const lum=0.299*r+0.587*g+0.114*b;
 assert.ok(lum<60,'ink must be dark enough for OCR/structure detection: '+p.id+' lum='+lum);
}

// 3. Spell variations: 7 attributes x 4, uppercase English, zero forbidden lexicon words.
const lexicon=JSON.parse(await readFile(new URL('../assets/data/kotodama-lexicon.json',import.meta.url),'utf8'));
const forbidden=new Set(lexicon.forbidden);
const attrs=['flame','bolt','aqua','gravity','storm','law','chaos'];
assert.equal(SPELL_VARIATIONS.length,28);
assert.equal(new Set(SPELL_VARIATIONS.map(s=>s.id)).size,28);
for(const attr of attrs){
 const group=SPELL_VARIATIONS.filter(s=>s.attribute===attr);
 assert.equal(group.length,4,'4 spells per attribute: '+attr);
 for(const spell of group){
  assert.match(spell.text,/^[A-Z]+ [A-Z]+ [A-Z]+ [A-Z]+$/,'exactly 4 uppercase English words: '+spell.id);
  const words=spell.text.toLowerCase().split(' ');
  assert.equal(new Set(words).size,4,'all 4 words unique in '+spell.id);
  const bad=words.filter(w=>forbidden.has(w));
  assert.deepEqual(bad,[],'no forbidden word in '+spell.id);
 }
}

// 4. Sigil designs: 4 roles x 4, normalized bounds.
const roles=['attack','defense','support','debuff'];
assert.equal(SIGIL_DESIGNS.length,16);
assert.equal(new Set(SIGIL_DESIGNS.map(s=>s.id)).size,16);
for(const role of roles){
 const group=SIGIL_DESIGNS.filter(s=>s.role===role);
 assert.equal(group.length,4,'4 sigils per role: '+role);
 for(const sig of group){
  assert.ok(sig.strokes.length>=1,'has strokes: '+sig.id);
  for(const stroke of sig.strokes){
   assert.ok(stroke.length>=2,'valid stroke points: '+sig.id);
   for(const [x,y] of stroke){
    assert.ok(Math.hypot(x,y)<=1.0,'normalized within unit disk: '+sig.id);
   }
  }
 }
}

// 5. Pure-JS rasterizer check against ImageAnalysisCore.detectClosedPathsJs and analyzeSigilMetricsJs.
const coreSource=await readFile(new URL('../assets/js/image-analysis-core.js',import.meta.url),'utf8');
const coreCtx=vm.createContext({});
vm.runInContext(coreSource,coreCtx,{filename:'image-analysis-core.js'});
const {detectClosedPathsJs,analyzeSigilMetricsJs}=coreCtx.ImageAnalysisCore;

function makeBuf(w,h){
 const buf=new Uint8ClampedArray(w*h*4);
 buf.fill(240);
 for(let i=3;i<buf.length;i+=4)buf[i]=255;
 return buf;
}
function drawDisc(buf,w,h,cx,cy,r,col){
 const x0=Math.max(0,Math.floor(cx-r)),x1=Math.min(w-1,Math.ceil(cx+r));
 const y0=Math.max(0,Math.floor(cy-r)),y1=Math.min(h-1,Math.ceil(cy+r));
 const r2=r*r;
 for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
  if((x-cx)**2+(y-cy)**2<=r2){
   const o=(y*w+x)*4;
   buf[o]=col[0];buf[o+1]=col[1];buf[o+2]=col[2];
  }
 }
}
function drawSeg(buf,w,h,ax,ay,bx,by,width,col){
 const r=width/2,dist=Math.hypot(bx-ax,by-ay),steps=Math.max(1,Math.ceil(dist));
 for(let i=0;i<=steps;i++){
  const t=i/steps;
  drawDisc(buf,w,h,ax+(bx-ax)*t,ay+(by-ay)*t,r,col);
 }
}
function drawRing(buf,w,h,radiusFrac,widthFrac,pat){
 const c=w/2,rad=w*radiusFrac,lw=w*widthFrac,steps=360;
 let px,py;
 for(let i=0;i<=steps;i++){
  const t=i*Math.PI*2/steps;
  const wav=(Math.sin(t*pat.wobbleFreqA+2)+Math.sin(t*pat.wobbleFreqB-1)*0.5)*w*pat.wobbleAmp;
  const x=c+(rad+wav)*Math.cos(t),y=c+(rad+wav)*Math.sin(t);
  if(i>0)drawSeg(buf,w,h,px,py,x,y,lw,[35,25,20]);
  px=x;py=y;
 }
}
const S=1024;
for(const pat of CIRCLE_PATTERNS){
 const buf=makeBuf(S,S);
 drawRing(buf,S,S,pat.outerRadius,pat.outerWidth,pat);
 drawRing(buf,S,S,pat.innerRadius,pat.innerWidth,pat);
 const paths=detectClosedPathsJs(buf,S,S);
 assert.ok(paths.outer&&paths.inner,'both rings detected for '+pat.id);
 assert.ok(Math.abs(paths.outer.r/S-pat.outerRadius)<0.03,'outer radius match for '+pat.id);
 assert.ok(Math.abs(paths.inner.r/S-pat.innerRadius)<0.03,'inner radius match for '+pat.id);
 assert.ok(paths.circleAccuracy>0.9,'high circle accuracy for '+pat.id);
}
// Run REAL detectClosedPathsJs -> analyzeSigilMetricsJs on full circles (rings + ring ink + sigil together).
const classicPat=CIRCLE_PATTERNS[0];
const sigilScale=classicPat.innerRadius*0.86*S;
const spellBandR=((classicPat.outerRadius+classicPat.innerRadius)/2)*S;
for(const sig of SIGIL_DESIGNS){
 const buf=makeBuf(S,S);
 drawRing(buf,S,S,classicPat.outerRadius,classicPat.outerWidth,classicPat);
 drawRing(buf,S,S,classicPat.innerRadius,classicPat.innerWidth,classicPat);
 // Add representative spell-glyph ink marks in the annular band, matching real synthesized images.
 for(let i=0;i<24;i++){
  const a=(i/24)*Math.PI*2;
  drawDisc(buf,S,S,S/2+Math.cos(a)*spellBandR,S/2+Math.sin(a)*spellBandR,S*0.008,[35,25,20]);
 }
 for(const stroke of sig.strokes){
  for(let i=1;i<stroke.length;i++){
   drawSeg(buf,S,S,
    S/2+stroke[i-1][0]*sigilScale,S/2+stroke[i-1][1]*sigilScale,
    S/2+stroke[i][0]*sigilScale,S/2+stroke[i][1]*sigilScale,
    S*classicPat.sigilWidth,[25,20,18]);
  }
 }
 const paths=detectClosedPathsJs(buf,S,S);
 assert.ok(paths.inner&&Math.abs(paths.inner.r/S-classicPat.innerRadius)<0.03,'real inner ring detected with sigil '+sig.id);
 const {scores}=analyzeSigilMetricsJs(buf,S,S,paths);
 const ranked=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
 assert.equal(ranked[0][0],sig.role,'sigil '+sig.id+' classified as '+sig.role+' (got '+ranked[0][0]+')');
 assert.ok(ranked[0][1]-ranked[1][1]>0.10,'clear classification margin for '+sig.id);
}

// 6. Recipe reshuffle avoids repeating the same recipeId.
let calls=0;
const seq=[0,0,0,0,0,0,0,0.5,0.5,0.5,0.9];
const rigged=()=>seq[Math.min(calls++,seq.length-1)];
const firstRecipe=createSynthesisRecipe(rigged);
const secondRecipe=createSynthesisRecipe(rigged,firstRecipe);
assert.notEqual(secondRecipe.recipeId,firstRecipe.recipeId,'shuffle produces a different combination');

// 7. Canvas painting uses Yuji Mai font, draws parchment/rings/text/sigil, and centers text symmetrically.
const ops=[];
const textPositions=[];
const fakeCtx={
 font:'',fillStyle:'',strokeStyle:'',lineWidth:0,lineCap:'',lineJoin:'',textAlign:'',textBaseline:'',globalAlpha:1,
 clearRect(){},drawImage(...args){ops.push(['image',args[0]]);},fillRect(){ops.push(['fillRect']);},
 beginPath(){},moveTo(){},lineTo(){},closePath(){},arc(){},stroke(){ops.push(['stroke',this.strokeStyle]);},fill(){},
 save(){},restore(){},translate(x,y){this._tx=x;this._ty=y;},rotate(){},
 fillText(ch){ops.push(['text',ch,this.font]);textPositions.push([ch,this._tx,this._ty]);},
 measureText(ch){return {width:String(ch).length*10};},
 createRadialGradient(){return {addColorStop(){}};}
};
const fakeCanvas={width:0,height:0,getContext:()=>fakeCtx};
const parchmentImg={naturalWidth:256};
paintSynthesizedCircle(fakeCanvas,firstRecipe,{size:256,parchmentImage:parchmentImg});
assert.ok(ops.some(o=>o[0]==='image'&&o[1]===parchmentImg));
const textOps=ops.filter(o=>o[0]==='text');
assert.ok(textOps.length>10,'draws spell characters around the ring');
assert.ok(textOps.every(o=>o[2].includes('Yuji Mai')),'uses Yuji Mai handwritten font');
const firstPos=textPositions[0],lastPos=textPositions.at(-1);
assert.ok(Math.abs((firstPos[1]-128)+(lastPos[1]-128))<1.5,'spell arc is horizontally symmetric around top center');

// 8. Dialog controller open / shuffle / close / confirm / resume.
const nodes=new Map();
function makeEl(id){
 const handlers=new Map();
 const el={
  id,open:false,disabled:false,textContent:'',width:0,height:0,naturalWidth:256,
  addEventListener(name,fn){handlers.set(name,fn);},
  dispatch(name,arg={}){return handlers.get(name)?.(arg);},
  focus(){doc.activeElement=this;},
  getContext:()=>fakeCtx,
  decode:async()=>{},
  showModal(){this.open=true;},
  close(){this.open=false;this.dispatch('close');}
 };
 nodes.set(id,el);return el;
}
for(const id of ['circleSynthesizeDialog','circleSynthesizePreview','circleSynthesizeStatus','circleSynthesizeClose','circleSynthesizeShuffle','circleSynthesizeConfirm','circleDrawingParchment'])makeEl(id);
const priorFocus=makeEl('priorFocus');
const doc={
 activeElement:priorFocus,
 getElementById:id=>nodes.get(id),
 createElement:()=>({width:0,height:0,getContext:()=>fakeCtx,toBlob:(cb,type)=>cb(new Blob(['synth'],{type}))})
};
const savedImages=[];
let synthClosed=0;
const synth=initCircleSynthesizer(doc,{onSave:async blob=>savedImages.push(blob),onClose:()=>synthClosed++});
synth.open();
assert.equal(nodes.get('circleSynthesizeDialog').open,true);
const beforeTexts=textOps.length;
ops.length=0;
nodes.get('circleSynthesizeShuffle').dispatch('click');
assert.ok(ops.some(o=>o[0]==='text'),'shuffle repaints preview');
assert.ok(beforeTexts>0);
nodes.get('circleSynthesizeConfirm').dispatch('click');
await new Promise(resolve=>setImmediate(resolve));
assert.equal(nodes.get('circleSynthesizeDialog').open,false);
assert.equal(synthClosed,0,'confirming does not fire onClose');
assert.equal(savedImages.length,1);
assert.equal(savedImages[0].type,'image/jpeg');
synth.resume();
assert.equal(nodes.get('circleSynthesizeDialog').open,true,'resume reopens preview');
nodes.get('circleSynthesizeClose').dispatch('click');
assert.equal(nodes.get('circleSynthesizeDialog').open,false);
assert.equal(synthClosed,1,'closing fires onClose');
assert.equal(doc.activeElement,priorFocus);

// 9. App integration: first choice 3-way, power reallocation (drawn = camera = unscaled, synthesized = 60%), detail labels, and magic ink.
const wait=async(check,msg)=>{const end=Date.now()+9000;while(Date.now()<end){if(await check())return;await new Promise(r=>setTimeout(r,20));}throw Error('Timeout: '+msg);};
const env=fakeDungeonBrowser(),appDoc=env.document,$=id=>appDoc.getElementById(id);
const parchmentEl=$('circleDrawingParchment');parchmentEl.naturalWidth=256;parchmentEl.decode=async()=>{};
const origRandom=Math.random;Math.random=()=>0.5;
try{
 const appModule=await import('../assets/js/dungeon-app.mjs?integration=synth');
 await wait(()=>$('aiNoticeDialog').open||$('backupSetupDialog').open,'initial startup dialog');
 if($('aiNoticeDialog').open)await $('confirmAiNotice').fire('click');
 await wait(()=>$('backupSetupDialog').open,'backup setup');
 await $('setupWithoutBackup').fire('click');
 await wait(()=>$('nameDialog').open,'name dialog');
 $('playerNameInput').value='合成術師';
 await $('nameForm').fire('submit');
 const advanceStoryModal=async()=>{while(!$('storyModal').hidden)await $('storyModalNext').fire('click');};
 const advanceStoryOverlay=async()=>{while(!$('storyOverlay').hidden&&$('storyOverlay').dataset.mode==='dialogue')await $('storyOverlayNext').fire('click');};
 await wait(()=>!$('storyModal').hidden,'opening story modal');
 await advanceStoryModal();
 await wait(()=>$('library').hidden===false&&$('circleFirstChoiceDialog').open&&!$('storyOverlay').hidden,'forced choice dialog');
 assert.equal($('circleFirstChoiceSynthesize').disabled,false);
 await $('circleFirstChoiceSynthesize').fire('click');
 assert.equal($('circleFirstChoiceDialog').open,false);
 assert.equal($('circleSynthesizeDialog').open,true,'forced first choice opens synthesize preview');
 assert.equal($('circleSynthesizeShuffle').disabled,true,'forced first synthesize disables shuffle');
 // Analyzer returns raw 500 -> synthesized should become 300 (60%).
 env.analyzerState.attribute='flame';
 env.analyzerState.role='攻撃';
 env.analyzerState.power='500';
 await $('circleSynthesizeConfirm').fire('click');
 let db=await openStore(env.factory);
 await wait(async()=>(await allCircles(db)).length===1,'synthesized circle saved');
 let circles=await allCircles(db);
 const synthCircle=circles[0];
 assert.equal(synthCircle.origin,'synthesized');
 assert.equal(synthCircle.analysis.power,300,'synthesized gets 60% power scaling');
 assert.equal(synthCircle.powerScaleVersion,2);
 await wait(()=>!$('storyOverlay').hidden&&$('storyOverlay').dataset.mode==='dialogue','afterFirstCircle overlay');
 await advanceStoryOverlay();
 // Complete story circles #2 (testing shuffle!) and #3, then defeat Master.
 await $('openCircleCreate').fire('click');
 await wait(()=>$('circleFirstChoiceDialog').open,'choice dialog 2');
 await $('circleFirstChoiceSynthesize').fire('click');
 await wait(()=>$('circleSynthesizeDialog').open,'second synth dialog');
 assert.equal($('circleSynthesizeShuffle').disabled,false,'free synth allows shuffle');
 await $('circleSynthesizeShuffle').fire('click');
 assert.equal($('circleSynthesizeDialog').open,true);
 await $('circleSynthesizeConfirm').fire('click');
 await wait(async()=>(await allCircles(db)).length===2,'story circle 2 saved');
 await wait(()=>!$('storyOverlay').hidden&&$('storyOverlay').dataset.mode==='dialogue','afterSecondCircle overlay');
 await advanceStoryOverlay();
 await $('openCircleCreate').fire('click');
 await wait(()=>$('circleFirstChoiceDialog').open,'choice dialog 3');
 await $('circleFirstChoiceSynthesize').fire('click');
 await wait(()=>$('circleSynthesizeDialog').open,'third synth dialog');
 await $('circleSynthesizeConfirm').fire('click');
 await wait(async()=>(await allCircles(db)).length===3,'story circle 3 saved');
 await wait(()=>!$('storyModal').hidden,'pre-battle modal');
 await advanceStoryModal();
 await wait(()=>!$('storyOverlay').hidden&&$('storyOverlay').dataset.mode==='dialogue','battle hint');
 await advanceStoryOverlay();
 const examP=await getProfile(db);
 examP.run.enemy.hp=1;
 await saveProfile(db,examP);
 await appModule.refreshDungeonViewFromBackup();
 await appDoc.click({disabled:false,dataset:{cast:'0'},closest(){return this;}});
 await wait(()=>!$('storyModal').hidden,'victory modal');
 await advanceStoryModal();
 await wait(()=>$('prepare').hidden===false,'story completed');
 await appDoc.click({disabled:false,dataset:{view:'library'},closest(){return this;}});
 // Check detail label for synthesized
 await appDoc.click({disabled:false,dataset:{circleDetail:synthCircle.id},closest(){return this;}});
 assert.match($('magicDetailsStats').innerHTML,/簡易（自動構築）/);
 await $('closeMagicDetails').fire('click');
 // Check synthesized with magic ink: openCircleCreate -> magicInkDialog -> circleFirstChoiceDialog (closable) -> draw -> close (preserves ink!) -> synthesize preview
 const p=await getProfile(db);
 await saveProfile(db,{...p,magicInk:2});
 await appModule.refreshDungeonViewFromBackup();
 await appDoc.click({disabled:false,dataset:{view:'library'},closest(){return this;}});
 await $('openCircleCreate').fire('click');
 assert.equal($('magicInkDialog').open,true,'ink dialog appears first when player has magic ink');
 $('magicInkCount').value='2';
 await $('confirmMagicInk').fire('click');
 assert.equal($('circleFirstChoiceDialog').open,true,'method choice opens after confirming ink');
 assert.equal($('circleFirstChoiceDialog').dataset.dungeonFrame,'closable');
 assert.equal($('closeCircleFirstChoice').hidden,false);
 // Closing draw returns to choice dialog and preserves chosen magic ink.
 await $('circleFirstChoiceDraw').fire('click');
 assert.equal($('circleDrawingDialog').open,true);
 if($('circleDrawingLessonDialog').open)await $('circleDrawingLessonStart').fire('click');
 await $('circleDrawingClose').fire('click');
 assert.equal($('circleDrawingDialog').open,false);
 assert.equal($('circleFirstChoiceDialog').open,true,'closing draw returns to choice dialog');
 assert.equal($('circleFirstChoiceDialog').dataset.dungeonFrame,'closable');
 // Closing synthesize also returns to choice dialog and preserves chosen magic ink.
 await $('circleFirstChoiceSynthesize').fire('click');
 assert.equal($('circleSynthesizeDialog').open,true);
 await $('circleSynthesizeClose').fire('click');
 assert.equal($('circleSynthesizeDialog').open,false);
 assert.equal($('circleFirstChoiceDialog').open,true,'closing synthesize returns to choice dialog');
 assert.equal($('circleFirstChoiceDialog').dataset.dungeonFrame,'closable');
 await $('circleFirstChoiceSynthesize').fire('click');
 assert.equal($('circleSynthesizeDialog').open,true);
 await $('circleSynthesizeConfirm').fire('click');
 await wait(async()=>(await allCircles(await openStore(env.factory))).length===4,'inked synthesized saved');
 circles=await allCircles(await openStore(env.factory));
 const inkedSynth=circles.find(c=>c.analysis.power===360);
 assert.ok(inkedSynth,'ink applies after 60% synthesized adjustment');
 assert.equal(inkedSynth.analysis.power,360,'ink applies after 60% synthesized adjustment');
 assert.equal((await getProfile(await openStore(env.factory))).magicInk,0);
 // Without magic ink, openCircleCreate opens the closable choice dialog directly.
 await $('openCircleCreate').fire('click');
 assert.equal($('magicInkDialog').open,false,'ink dialog skipped when stock is 0');
 assert.equal($('circleFirstChoiceDialog').open,true);
 await $('closeCircleFirstChoice').fire('click');
 assert.equal($('circleFirstChoiceDialog').open,false,'close button dismisses choice dialog');
 // Closing non-empty draw via discard confirm returns to choice dialog.
 await $('openCircleCreate').fire('click');
 await $('circleFirstChoiceDraw').fire('click');
 const draftPad=$('circleDrawingPad');
 draftPad.fire('pointerdown',{pointerId:9,clientX:80,clientY:80,pointerType:'touch',preventDefault(){}});
 draftPad.fire('pointermove',{pointerId:9,clientX:140,clientY:140,pointerType:'touch',preventDefault(){}});
 draftPad.fire('pointerup',{pointerId:9,clientX:140,clientY:140,pointerType:'touch',preventDefault(){}});
 await $('circleDrawingClose').fire('click');
 assert.equal($('circleDrawingDiscard').hidden,false);
 await $('circleDrawingDiscardConfirm').fire('click');
 assert.equal($('circleDrawingDialog').open,false);
 assert.equal($('circleFirstChoiceDialog').open,true,'discarding non-empty draw returns to choice dialog');
 await $('closeCircleFirstChoice').fire('click');
 // Check camera close returns to choice dialog, then photo (camera) power on raw 500 -> 500 (no reduction).
 await $('openCircleCreate').fire('click');
 await $('circleFirstChoicePhoto').fire('click');
 // Skip tutorial if not yet done
 if($('tutorialOverlay').hidden===false){await $('tutorialSkip').fire('click');await wait(()=>$('circleCameraDialog').open,'camera reopened');}
 await wait(()=>!$('cameraCapture').disabled,'camera ready');
 await $('cameraStop').fire('click');
 assert.equal($('circleCameraDialog').open,false);
 assert.equal($('circleFirstChoiceDialog').open,true,'closing camera returns to choice dialog');
 assert.equal($('circleFirstChoiceDialog').dataset.dungeonFrame,'closable');
 await $('circleFirstChoicePhoto').fire('click');
 await wait(()=>!$('cameraCapture').disabled,'camera ready for capture');
 await $('cameraCapture').fire('click');
 await wait(async()=>(await allCircles(await openStore(env.factory))).length===5,'photo saved');
 circles=await allCircles(await openStore(env.factory));
 const photoCircle=circles.find(c=>!c.origin);
 assert.equal(photoCircle.analysis.power,500,'camera capture keeps full power');
 await appDoc.click({disabled:false,dataset:{circleDetail:photoCircle.id},closest(){return this;}});
 assert.match($('magicDetailsStats').innerHTML,/本格（撮影）/);
 await $('closeMagicDetails').fire('click');
 // Check hand-drawn circle power on raw 500 -> 500 (matches camera, no 60% reduction!).
 await $('openCircleCreate').fire('click');
 await $('circleFirstChoiceDraw').fire('click');
 assert.equal($('circleDrawingDialog').open,true);
 const pad=$('circleDrawingPad');
 const ptr=(id,x,y)=>({pointerId:id,clientX:x,clientY:y,pointerType:'touch',preventDefault(){}});
 pad.fire('pointerdown',ptr(1,80,80));pad.fire('pointermove',ptr(1,160,180));pad.fire('pointerup',ptr(1,160,180));
 await $('circleDrawingConfirm').fire('click');
 pad.fire('pointerdown',ptr(2,90,90));pad.fire('pointermove',ptr(2,170,190));pad.fire('pointerup',ptr(2,170,190));
 await $('circleDrawingConfirm').fire('click');
 await wait(async()=>(await allCircles(await openStore(env.factory))).length===6,'drawn circle saved');
 circles=await allCircles(await openStore(env.factory));
 const drawnCircle=circles.find(c=>c.origin==='drawn');
 assert.equal(drawnCircle.analysis.power,500,'hand-drawn circle now matches camera capture power (no 60% penalty)');
 assert.equal(drawnCircle.powerScaleVersion,undefined,'drawn no longer gets sub-250 marker');
 await appDoc.click({disabled:false,dataset:{circleDetail:drawnCircle.id},closest(){return this;}});
 assert.match($('magicDetailsStats').innerHTML,/本格（手書き）/);
 await $('closeMagicDetails').fire('click');
}finally{
 Math.random=origRandom;
 env.restore();
}

console.log('PASS auto-synthesized circle patterns (1), spells (28), sigils (16), Yuji Mai rendering, 60% power reallocation, and UI integration');
