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
 window.GalaxyAndroid={postMessage(message){
  const {id,method,args}=JSON.parse(message);
  const action=method==='api'?JSON.parse(args[0]).action:'';
  const payload=action==='mobile-state'?fixture:action==='map-state'?{places:[],locations:[],context:{}}:action==='media-list'?{items:[]}:{};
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
 assert.deepEqual(errors,[],'Uncaught JavaScript errors in packaged mobile UI');
 console.log('PASS: six real mobile UI destinations, fixture-only bridge, unavailable external provider.');
}catch(error){
 console.error('Page errors:', errors);
 throw error;
}finally{
 releaseProvider();
 await browser.close();
}
