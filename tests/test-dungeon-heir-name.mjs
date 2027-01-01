import assert from 'node:assert/strict';
import {fakeDungeonBrowser} from './helpers/fake-dungeon-browser.mjs';
import {fakeIndexedDB} from './helpers/fake-indexeddb.mjs';
import {openStore,getProfile,saveProfile} from '../assets/js/dungeon-store.mjs';
const factory=fakeIndexedDB();
const db=await openStore(factory);
const legacyPhoto=new Blob([Uint8Array.from([255,216,255,217])],{type:'image/jpeg'});
await saveProfile(db,{
 name:'',level:1,xp:0,base:{hp:100,mag:10,def:7,res:7},returns:0,attempts:0,
 tutorialDone:true,inventory:[],obtainedItemIds:[],collection:{},
 defeatedBosses:{},adventurerRank:0,deepestReturnedLayer:0,magicStones:4,
 legacies:[{name:'先代',level:8,enemyId:'test_enemy',
  circles:[{id:'lost-original',image:legacyPhoto,legacyOriginName:'先代',
   legacyHeirNames:[],analysis:{attribute:'flame',role:'attack',power:120}}],
  items:[],loot:[]}],
 run:null,permadeath:true,awaitingHeir:true
});
// Reproduce mobile IndexedDB rejecting a Blob-carrying settings.profile put.
factory.failProfileBlobWrites=true;
const env=fakeDungeonBrowser({factory}),$=id=>env.document.getElementById(id);
const wait=async predicate=>{for(let i=0;i<250;i++){if(await predicate())return;await new Promise(resolve=>setTimeout(resolve,20));}throw Error('Timed out opening the successor name form');};
try{
 await import('../assets/js/dungeon-app.mjs?integration=heir-name');
 await wait(()=>$('nameDialog').open);
 assert.equal($('aiNoticeDialog').open,false,'a successor must not repeat the AI notice');
 assert.equal($('backupSetupDialog').open,false,'a successor must not repeat initial backup setup');
 assert.equal($('permadeathChoice').hidden,true,'no mode selector in the successor dialog');
 assert.equal($('permadeathInput').value,'permadeath');
 assert.equal($('savePlayerName').disabled,false);
 // A pending camera permission request must not block the successor confirmation.
 let resumeCamera;
 navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{resumeCamera=resolve;});
 await $('openCircleCreate').fire('click');
 await $('circleFirstChoicePhoto').fire('click');
 await wait(()=>Boolean(resumeCamera));
 $('playerNameInput').value='二代目';
 await env.document.click({dataset:{avatarId:'PC_PALADIN_M'},closest(){return this;}});
 await $('nameForm').fire('submit');
 resumeCamera({getTracks:()=>[{stop(){}}]});
 await wait(()=>$('cameraCapture').disabled===false);
 await $('cameraStop').fire('click');
 assert.equal($('nameDialog').open,false,'successor confirmation closes the dialog');
 assert.equal($('savePlayerName').disabled,false,'button remains usable');
 const next=await getProfile(db);
 assert.equal(next.name,'二代目');
 assert.equal(next.avatarId,'PC_PALADIN_M');
 assert.equal(next.awaitingHeir,false);
 assert.equal(next.permadeath,true,'the heir is always permadeath');
 assert.equal(next.level,1);
 assert.equal(next.magicStones,4);
 assert.equal(next.legacies.length,1);
 assert.equal(next.legacies[0].circles[0].image.size,legacyPhoto.size,'naming never damages inherited original photo');
 assert.equal(factory.databases.get('magia-dungeon-v1').get('settings').get('profile').name,'','name confirmation must not rewrite the legacy photo-bearing record');
 assert.match($('playerStats').innerHTML,/二代目/);
 // Living permadeath characters cannot rename or change appearance.
 assert.doesNotMatch($('playerStats').innerHTML,/data-action="rename"|名前・姿を変更/,
  'permadeath profile hides rename button');
 await env.document.click({dataset:{action:'rename'},closest(){return this;}});
 assert.equal($('nameDialog').open,false,'permadeath rename click does not open nameDialog');
 $('playerNameInput').value='三代目';
 $('playerAvatarInput').value='PC_WIZARD_F';
 await $('nameForm').fire('submit');
 assert.equal((await getProfile(db)).name,'二代目','permadeath name remains locked on forced submit');
 assert.equal((await getProfile(db)).avatarId,'PC_PALADIN_M','permadeath avatar remains locked on forced submit');
 // A normal non-rename profile write still absorbs and removes the temporary heir name.
 factory.failProfileBlobWrites=false;
 await saveProfile(db,{...(await getProfile(db)),magicStones:5});
 assert.equal((await getProfile(db)).name,'二代目');
 assert.equal((await getProfile(db)).avatarId,'PC_PALADIN_M');
 assert.equal((await getProfile(db)).permadeath,true);
 assert.equal(factory.databases.get('magia-dungeon-v1').get('settings').has('heirNameOverride'),false,
  'normal profile write absorbs and removes the temporary heir name');
 console.log('PASS successor name confirmation without nested photo rewrites');
}finally{env.restore();}

// Initial permadeath account creation allows choosing name and avatar once, then locks both.
const initFactory=fakeIndexedDB();
const initDb=await openStore(initFactory);
const initEnv=fakeDungeonBrowser({factory:initFactory}),$i=id=>initEnv.document.getElementById(id);
const waitInit=async predicate=>{for(let i=0;i<250;i++){if(await predicate())return;await new Promise(resolve=>setTimeout(resolve,20));}throw Error('Timed out waiting for initial permadeath creation');};
try{
 await import('../assets/js/dungeon-app.mjs?integration=permadeath-init-lock');
 await waitInit(()=>$i('aiNoticeDialog').open);
 await $i('confirmAiNotice').fire('click');
 await waitInit(()=>$i('backupSetupDialog').open);
 await $i('setupWithoutBackup').fire('click');
 await waitInit(()=>$i('nameDialog').open);
 assert.equal($i('permadeathChoice').hidden,false,'initial creation shows mode selector');
 $i('permadeathInput').value='permadeath';
 await initEnv.document.click({dataset:{avatarId:'PC_CLERIC_F'},closest(){return this;}});
 $i('playerNameInput').value='初代';
 await $i('nameForm').fire('submit');
 assert.equal($i('nameDialog').open,false,'initial permadeath creation closes dialog');
 const created=await getProfile(initDb);
 assert.equal(created.permadeath,true);
 assert.equal(created.name,'初代');
 assert.equal(created.avatarId,'PC_CLERIC_F');
 assert.doesNotMatch($i('playerStats').innerHTML,/data-action="rename"|名前・姿を変更/,
  'newly created permadeath profile hides rename button');
 await initEnv.document.click({dataset:{action:'rename'},closest(){return this;}});
 assert.equal($i('nameDialog').open,false,'locked permadeath profile blocks rename dialog');
 console.log('PASS initial permadeath creation allows choice once then locks identity');
}finally{initEnv.restore();}
