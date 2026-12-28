import assert from 'node:assert/strict';

const PROD_REF='zqiknzivfahvvadmxrvt';
const endpoint=process.env.QA_STAGING_EDGE_URL||'';
const apiKey=process.env.QA_STAGING_PUBLISHABLE_KEY||'';
const token0=process.env.QA_STAGING_TOKEN_0||'';
const token1=process.env.QA_STAGING_TOKEN_1||'';

function required(){
  const missing=[];
  if(!endpoint)missing.push('QA_STAGING_EDGE_URL');
  if(!apiKey)missing.push('QA_STAGING_PUBLISHABLE_KEY');
  if(!token0)missing.push('QA_STAGING_TOKEN_0');
  if(!token1)missing.push('QA_STAGING_TOKEN_1');
  return missing;
}

const missing=required();
if(missing.length){
  console.log('NOT_EXECUTED: remote staging missing '+missing.join(', '));
  process.exit(78);
}
if(endpoint.includes(PROD_REF)){
  console.error('BLOCKED: QA staging endpoint resolves to the production Supabase project.');
  process.exit(2);
}
// QA device tokens must never be posted to an arbitrary host, even by mistake.
const QA_REF='vwtcncvmwjfywrzjmskw';
let stagingUrl;
try { stagingUrl=new URL(endpoint); }
catch { console.error('BLOCKED: QA staging URL is invalid.'); process.exit(2); }
if(stagingUrl.protocol!=='https:' ||
    stagingUrl.origin!=='https://'+QA_REF+'.supabase.co' ||
    stagingUrl.pathname!=='/functions/v1/android-companion' ||
    stagingUrl.username || stagingUrl.password || stagingUrl.search || stagingUrl.hash) {
  console.error('BLOCKED: staging must be the exact QA Supabase Edge endpoint.');
  process.exit(2);
}
if(token0===token1) {
  console.error('BLOCKED: QA member tokens 0 and 1 must be distinct.');
  process.exit(2);
}

async function api(token,body){
  const response=await fetch(endpoint,{
    method:'POST',
    redirect:'error', // Never forward the short-lived device credentials to a redirect destination.
    headers:{'content-type':'application/json','apikey':apiKey,'x-device-token':token},
    body:JSON.stringify(body),
    signal:AbortSignal.timeout(20_000)
  });
  const text=await response.text();
  let data={};try{data=text?JSON.parse(text):{};}catch{}
  if(!response.ok)throw new Error((data.error||text||('HTTP '+response.status)).slice(0,300));
  return data;
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const owns=(message,probe)=>Boolean(message && typeof message.id==='string' &&
  uuid.test(message.id) && message.client_id===probe.clientId &&
  String(message.sender_person)===probe.person && message.body===probe.body && !message.deleted_at);
const contains=(state,probe)=>Array.isArray(state.messages)&&state.messages.some(m=>m.id===probe.id&&owns(m,probe));
async function waitVisible(token,a,b){
  const stop=Date.now()+20_000;
  while(Date.now()<stop){
    const state=await api(token,{action:'chat-state',limit:60});
    if(contains(state,a)&&contains(state,b))return state;
    await new Promise(r=>setTimeout(r,500));
  }
  throw new Error('Realtime propagation did not expose both concurrent messages within 20s.');
}

// A unique client id is retained before sending. A failed response may mean the
// server already committed; never replay a send merely to recover its id.
const probes=[token0,token1].map((token,person)=>{
  const clientId=crypto.randomUUID();
  return {token,person:String(person),clientId,body:'[QA5 '+clientId+'] dual-user-'+person,id:'',attempted:false};
});
async function sendProbe(probe){
  probe.attempted=true;
  const response=await api(probe.token,{action:'chat-send',clientId:probe.clientId,
    clientCreatedAt:new Date().toISOString(),body:probe.body,messageType:'text',attachments:[]});
  assert.ok(owns(response.message,probe),'QA send receipt identity mismatch for profile '+probe.person);
  probe.id=response.message.id;
}
async function singleMessage(token,id){
  const state=await api(token,{action:'chat-state',messageId:id});
  assert.equal(state.cursorMode,'single','QA cleanup requires an exact-ID read');
  assert.ok(Array.isArray(state.messages)&&state.messages.length<=1,'QA cleanup readback malformed');
  assert.ok(state.messages.every(m=>m.id===id),'QA cleanup readback returned unrelated message');
  return state.messages;
}
async function cleanupProbe(probe){
  if(!probe.attempted)return;
  if(!probe.id){
    // Bounded discovery in the QA chat, only this run's exact synthetic identity.
    // Absence here is NOT proof that a timed-out send was never committed.
    const state=await api(probe.token,{action:'chat-state',limit:100});
    assert.ok(Array.isArray(state.messages),'QA cleanup recovery malformed');
    const own=state.messages.filter(m=>owns(m,probe));
    assert.equal(own.length,1,'QA send outcome unresolved for profile '+probe.person);
    probe.id=own[0].id;
  }
  const before=await singleMessage(probe.token,probe.id);
  assert.ok(before.length===1&&owns(before[0],probe),
    'QA cleanup cannot verify exact message ownership for profile '+probe.person);
  const receipt=await api(probe.token,{action:'chat-delete',id:probe.id,scope:'both'});
  assert.ok(receipt.ok===true&&receipt.scope==='both','QA cleanup delete not confirmed for profile '+probe.person);
  // chat-state filters deleted rows. Check both profiles by exact id; never assume
  // absence from a paginated latest view proves cleanup.
  const views=await Promise.all([singleMessage(token0,probe.id),singleMessage(token1,probe.id)]);
  assert.ok(views.every(rows=>rows.length===0),'QA cleanup message still visible after delete for profile '+probe.person);
}

let probeError;
try{
  const [s0,s1]=await Promise.all([
    api(token0,{action:'mobile-state'}),
    api(token1,{action:'mobile-state'})
  ]);
  assert.equal(String(s0.person),'0','token 0 must resolve to profile 0');
  assert.equal(String(s1.person),'1','token 1 must resolve to profile 1');

  // QA-only preflight: verified public Firebase configuration for both ephemeral
  // sessions. Never print Firebase fields/tokens. This does NOT prove FCM transport.
  const pushConfigs=await Promise.all([
    api(token0,{action:'push-client-config'}),
    api(token1,{action:'push-client-config'})
  ]);
  for(const response of pushConfigs){
    assert.equal(response.available,true,'QA Firebase public client config unavailable');
    for(const key of ['projectId','senderId','applicationId','apiKey'])
      assert.ok(typeof response.config?.[key]==='string'&&response.config[key].length>0,
        'QA Firebase client config missing '+key);
  }
  assert.notEqual(String(pushConfigs[0].deviceId),String(pushConfigs[1].deviceId),
    'FCM bootstrap must resolve two distinct temporary devices');
  console.log('VERIFIED: QA Firebase client bootstrap (not FCM delivery)');

  // Capture each successful id even when the other request rejects first.
  const sends=await Promise.allSettled(probes.map(sendProbe));
  const sendErrors=sends.filter(r=>r.status==='rejected').map(r=>r.reason);
  if(sendErrors.length)throw new AggregateError(sendErrors,'QA concurrent send failed');
  assert.notEqual(probes[0].id,probes[1].id,'concurrent messages must be distinct');

  await Promise.all([waitVisible(token0,...probes),waitVisible(token1,...probes)]);

  const [map0,map1,backup0]=await Promise.all([
    api(token0,{action:'map-state',detail:false}),
    api(token1,{action:'map-state',detail:false}),
    api(token0,{action:'backup-export'})
  ]);
  assert.ok(Array.isArray(map0.locations),'profile 0 map-state must be readable');
  assert.ok(Array.isArray(map1.locations),'profile 1 map-state must be readable');
  assert.ok(backup0.manifest||backup0.payload||backup0.schemaVersion,'backup-export must return a structured backup');

} catch(error) {
  probeError=error;
} finally {
  const cleanup=await Promise.allSettled(probes.map(cleanupProbe));
  const errors=cleanup.filter(r=>r.status==='rejected').map(r=>r.reason);
  if(errors.length)throw new AggregateError(probeError?[probeError,...errors]:errors,
    'QA cleanup not confirmed; staging gate failed');
}
if(probeError)throw probeError;
console.log('VERIFIED: remote staging dual-user concurrency/realtime/map/backup');
