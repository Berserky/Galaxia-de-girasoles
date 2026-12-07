import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.GALAXIA_PLAYWRIGHT_MODULE || 'playwright');
const assets=new URL('../android/app/src/main/assets/mobile/',import.meta.url);
const origin='https://appassets.androidplatform.net', prefix='/assets/mobile/';
const routes=[
 ['home','#welcomeTitle'],
 ['map','#journeyMapWrap'],
 ['moments','[data-p5-garden-host]'],
 ['ai','.ai-hub-hero'],
 ['memories','.memories-v5-discover'],
 ['more','.v5-more-hub'],
];
const browser=await chromium.launch(process.env.GALAXIA_CHROMIUM_EXECUTABLE
 ? {executablePath:process.env.GALAXIA_CHROMIUM_EXECUTABLE}
 : {channel:'chrome'});
const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true,serviceWorkers:'block'});
page.setDefaultTimeout(5000);
const errors=[];
let releaseProvider;
const blockedProvider=new Promise(resolve=>{releaseProvider=resolve;});
page.on('pageerror',err=>errors.push(err.message));
await page.route('**/*',async route=>{
 const url=new URL(route.request().url());
 // Keep the external player pending through initial render. No request leaves QA.
 if(url.href==='https://www.youtube.com/iframe_api'){await blockedProvider;return route.abort();}
 if(url.origin!==origin||!url.pathname.startsWith(prefix))return route.abort();
 const name=url.pathname.slice(prefix.length);
 if(!/^[a-zA-Z0-9_.-]+$/.test(name)||!name.includes('.'))return route.abort();
 const types={html:'text/html',js:'application/javascript',css:'text/css',svg:'image/svg+xml'};
 try{
  const body=await readFile(new URL(name,assets));
  return route.fulfill({body,contentType:types[name.split('.').at(-1)]||'application/octet-stream'});
 }catch(e){if(e.code!=='ENOENT')throw e;return route.fulfill({status:404,body:'Not present in packaged assets'});}
});
await page.addInitScript(()=>{
 const fixture={
  person:'0',today:'2026-12-06',settings:{version:1,data:{names:['Perfil A','Perfil B']}},
  capabilities:{chat:true},daily:[],locations:[],bond:{entries:[],garden:{days:1,stage:1}},
  items:[{id:'qa-memory',kind:'memory',created:'2026-12-06T08:00:00Z',data:{title:'Recuerdo ficticio'}}]
 };
 const conversation={messages:[{
  id:'qa-fab-message',client_id:'qa-fab-client',sender_person:'1',
  message_type:'text',body:'Mensaje ficticio para comprobar el chat',server_seq:1,status:'DELIVERED',
  created_at:'2026-12-06T08:00:00Z',read_at:'2026-12-06T08:01:00Z',
  attachments:[],reactions:[]
 }],unread:0,nextBeforeSeq:null,nextAfterSeq:null,pinnedIds:[]};
 const payloads={
  'mobile-state':fixture,'map-state':{places:[],locations:[],context:{}},
  'media-list':{items:[]},'chat-state':conversation,
  'chat-preferences':{preferences:{theme:'galaxy',notification_privacy:'full',
    show_read:true,show_last_seen:true,show_typing:true}}
 };
 window.GalaxyAndroid={postMessage(message){
  const {id,method,args}=JSON.parse(message);
  const action=method==='api'?JSON.parse(args[0]).action:'';
  const payload=Object.hasOwn(payloads,action)?payloads[action]:{};
  queueMicrotask(()=>window.GalaxyNative.receive(id,JSON.stringify(payload),null));
 }};
 const start=setInterval(()=>{
  if(!window.GalaxyNative?.event)return;
  clearInterval(start);
  window.GalaxyNative.event('native',JSON.stringify({paired:true,person:'0',version:'QA browser'}));
 },10);
});
try{
 // "commit" means don't wait for the provider; the assertion checks actual app readiness.
 await page.goto(origin+prefix+'index.html',{waitUntil:'commit',timeout:5000});
 await page.locator('#welcomeTitle').waitFor();
 for(const [id,selector] of [...routes.slice(1),routes[0]]){
  const nav=page.locator('.nav-btn[data-view="'+id+'"]');
  await nav.tap();
  assert.equal(await nav.getAttribute('aria-current'),'page',id+' not active');
  await page.locator(selector).waitFor();
  if(id==='memories')await page.getByRole('button',{name:/Recuerdo ficticio/}).waitFor();
 }
 // Touch the real controls and verify the actual conversation, not an empty shell.
 for(const originView of ['home','memories']){
  if(originView==='memories'){
   await page.locator('.nav-btn[data-view="memories"]').tap();
   await page.locator('.memories-v5-discover').waitFor();
  }
  const fab=page.locator('#chatFab');
  assert.equal(await fab.getAttribute('aria-label'),'Abrir nuestro chat');
  await fab.tap();
  const shell=page.locator('.chat-shell');
  await shell.waitFor();
  await page.waitForFunction(text=>{
   const pane=document.querySelector('.chat-shell #chatMessages');
   if(!pane)return false;
   const el=[...pane.querySelectorAll('.chat-bubble')].find(e=>e.textContent.includes(text));
   if(!el)return false;
   const msg=el.getBoundingClientRect(), viewport=pane.getBoundingClientRect();
   const left=Math.max(msg.left,viewport.left,0), right=Math.min(msg.right,viewport.right,innerWidth);
   const top=Math.max(msg.top,viewport.top,0), bottom=Math.min(msg.bottom,viewport.bottom,innerHeight);
   const hit=right>left&&bottom>top?document.elementFromPoint((left+right)/2,(top+bottom)/2):null;
   return !!hit&&el.contains(hit);
  },'Mensaje ficticio para comprobar el chat');
  assert.equal(await fab.isVisible(),false,originView+': floating control covers the conversation');
  await shell.getByRole('button',{name:'Volver',exact:true}).tap();
  await page.locator('#welcomeTitle').waitFor();
 }
 assert.deepEqual(errors,[],'Uncaught JavaScript errors in packaged mobile UI');
 console.log('PASS: six mobile destinations and the floating Chat from Home and Memories, with fixture-only bridge and unavailable external provider.');
}catch(error){
 console.error('Page errors:', errors);
 throw error;
}finally{
 releaseProvider();
 await browser.close();
}
