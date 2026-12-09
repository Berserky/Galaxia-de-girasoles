import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.GALAXIA_PLAYWRIGHT_MODULE||'playwright');
const assets=new URL('../android/app/src/main/assets/mobile/',import.meta.url);
const origin='https://appassets.androidplatform.net';
const prefix='/assets/mobile/';
const memory={id:'10000000-0000-4000-8000-000000000001',kind:'memory',created:'2026-12-06T08:00:00Z',
 data:{title:'Recuerdo original QA',body:'Un paseo de prueba con su nota original.',date:'2026-12-06'}};
const failures=[];
const calls=[];
const delivered=new Map();
let omitMemoryForReceiver=false;
const browser=await chromium.launch(process.env.GALAXIA_CHROMIUM_EXECUTABLE?
 {executablePath:process.env.GALAXIA_CHROMIUM_EXECUTABLE}:{channel:'chrome'});

async function profile(person){
 const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const page=await context.newPage();
 page.setDefaultTimeout(5000);
 page.on('pageerror',error=>failures.push(error.message));
 await page.exposeFunction('qaGalaxyBridge',async(message)=>{
  const action=message.action;
  calls.push({person,action,id:message.entityRef?.entityId||message.messageId||null});
  if(action==='mobile-state')return {
   person,today:'2026-12-06',settings:{version:1,data:{names:['Perfil A','Perfil B'],adriWelcomeSeen:true}},
   capabilities:{chat:true},daily:[],locations:[],bond:{entries:[],garden:{days:1,stage:1}},
   items:person==='1'&&omitMemoryForReceiver?[]:[memory]
  };
  if(action==='chat-send'){
   assert.equal(person,'0');
   assert.equal(message.messageType,'card');
   assert.deepEqual(message.entityRef,{cardType:'MEMORY',entityKind:'memory',entityId:memory.id});
   assert.equal(message.body,'');
   const id='50000000-0000-4000-8000-000000000001';
   const row={id,client_id:message.clientId,sender_person:person,message_type:'card',body:'',
    status:'SENT',server_seq:1,schedule_state:'sent',created_at:'2026-12-06T08:05:00Z',attachments:[],reactions:[],
    card:{available:true,type:'MEMORY',entityKind:'memory',entityId:memory.id,...memory.data}};
   delivered.set(id,row);
   return {message:row};
  }
  if(action==='chat-state')return {
   messages:[...delivered.values()].filter(row=>!message.messageId||row.id===message.messageId),
   unread:0,nextBeforeSeq:null,nextAfterSeq:null,pinnedIds:[]
  };
  if(action==='chat-preferences')return {preferences:{theme:'galaxy',show_read:true}};
  if(action==='map-state')return {places:[],locations:[],context:{}};
  if(action==='goals-engine')return {goals:[]};
  if(action==='media-list')return {items:[]};
  return {ok:true};
 });
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin||!url.pathname.startsWith(prefix))return route.abort();
  const name=url.pathname.slice(prefix.length);
  if(!/^[a-zA-Z0-9_.-]+$/.test(name)||!name.includes('.'))return route.abort();
  const types={html:'text/html',js:'application/javascript',css:'text/css',svg:'image/svg+xml'};
  try{return route.fulfill({body:await readFile(new URL(name,assets)),contentType:types[name.split('.').at(-1)]||'application/octet-stream'});}
  catch(error){if(error.code!=='ENOENT')throw error;return route.fulfill({status:404,body:'Not present in packaged assets'});}
 });
 await page.addInitScript(({person})=>{
  window.GalaxyAndroid={postMessage(raw){
   const {id,method,args}=JSON.parse(raw);
   const promise=method==='api'?window.qaGalaxyBridge(JSON.parse(args[0])):Promise.resolve({});
   promise.then(data=>window.GalaxyNative.receive(id,JSON.stringify(data),null),
    error=>window.GalaxyNative.receive(id,null,error.message));
  }};
  const start=setInterval(()=>{
   if(!window.GalaxyNative?.event)return;
   clearInterval(start);
   localStorage.setItem('nuestra-galaxia.adri-welcome.v1','done');
   window.GalaxyNative.event('native',JSON.stringify({paired:true,person,version:'QA browser'}));
  },10);
 },{person});
 await page.goto(origin+prefix+'index.html',{waitUntil:'commit'});
 return page;
}

try{
 const [a,b]=await Promise.all([profile('0'),profile('1')]);
 for(const page of [a,b]){
  await page.locator('#chatFab').tap();
  await page.locator('.chat-shell').waitFor();
 }
 await a.getByRole('button',{name:'Adjuntar',exact:true}).tap();
 await a.locator('[data-action="chat-galaxy-open"]').tap();
 await a.locator('[data-action="chat-galaxy-pick"][data-kind="memory"]').getByText(memory.data.title,{exact:true}).tap();
 await a.waitForFunction(()=>document.querySelector('.chat-galaxy-card.memory'));
 assert.equal(delivered.size,1,'sender must submit exactly one reference');
 const message=[...delivered.values()][0];
 assert.equal(await b.locator('.chat-galaxy-card.memory').count(),0);
 await b.evaluate(id=>window.GalaxyNative.event('chat-sync',JSON.stringify({entityId:id})),message.id);
 const received=b.locator('.chat-galaxy-card.memory').filter({hasText:memory.data.title});
 await received.waitFor();
 await received.getByRole('button',{name:'Ver recuerdo',exact:true}).tap();
 const original=b.locator('[data-item-id="'+memory.id+'"]');
 await original.getByText(memory.data.body,{exact:true}).waitFor();
 await b.waitForFunction(id=>{
  const card=[...document.querySelectorAll('[data-item-id]')].find(el=>el.dataset.itemId===id);
  if(!card)return false;
  const r=card.getBoundingClientRect(),nav=document.querySelector('#bottomNav').getBoundingClientRect();
  return r.height>0&&r.top<Math.min(innerHeight,nav.top)&&r.bottom>0&&card.classList.contains('search-hit');
 },memory.id);
 assert.equal(await original.count(),1);
 assert.equal(await b.locator('.nav-btn[data-view="memories"]').getAttribute('aria-current'),'page');
 assert.equal(calls.filter(c=>c.action==='chat-send').length,1);
 assert.ok(calls.some(c=>c.person==='1'&&c.action==='chat-state'&&c.id===message.id));
 omitMemoryForReceiver=true;
 const stale=await profile('1');
 await stale.locator('#chatFab').tap();
 await stale.locator('.chat-galaxy-card.memory').getByRole('button',{name:'Ver recuerdo',exact:true}).tap();
 await stale.getByText('Este recuerdo ya no está disponible.',{exact:true}).waitFor();
 assert.equal(await stale.locator('.chat-shell').isVisible(),true);
 assert.ok(!calls.some(c=>['item-save','item-delete'].includes(c.action)));
 assert.deepEqual(failures,[]);
 console.log('PASS: A shares one existing memory reference; B receives through chat-sync and opens the original.');
}finally{await browser.close();}
