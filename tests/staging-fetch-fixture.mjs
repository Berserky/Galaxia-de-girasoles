// No actual network; assert exact outbound request options using synthetic identifiers.
import assert from 'node:assert/strict';
const mode=process.env.QA_FETCH_FIXTURE_MODE;
const qa='https://vwtcncvmwjfywrzjmskw.supabase.co/functions/v1/android-companion';
const messages=[];let deleted=0;
const messageId=p=>'f0000000-0000-4000-8000-00000000000'+p;
const decoyId='f0000000-0000-4000-8000-000000000009';
const pause=()=>new Promise(r=>setTimeout(r,30));
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
globalThis.fetch=async (url,opts)=>{
 console.error('FIXTURE_FETCH_CALLED');
 assert.equal(String(url),qa);
 assert.equal(opts.redirect,'error','Every staging request must reject redirects');
 assert.equal(opts.method,'POST');
 const token=opts.headers['x-device-token'];assert.ok(['qa-fixture-zero','qa-fixture-one'].includes(token));
 if(mode==='redirect')throw new TypeError('FIXTURE_REDIRECT_REJECTED');
 if(mode==='no-network')throw new Error('unexpected call');
 const p=token.endsWith('zero')?'0':'1',body=JSON.parse(opts.body);
 let result;
 switch(body.action){
 case 'mobile-state':result={person:p};break;
 case 'push-client-config':result={available:true,deviceId:'device-'+p,config:{projectId:'fixture',senderId:'fixture',applicationId:'fixture',apiKey:'fixture'}};break;
 case 'chat-send':{
  if(mode==='partial'&&p==='1')return reply({error:'FIXTURE_SEND_FAILED'},503);
  if(mode==='partial'&&p==='0')await pause();
  assert.ok(!messages.some(m=>m.client_id===body.clientId),'No retry or duplicate send allowed');
  const message={id:messageId(p),client_id:body.clientId,sender_person:p,body:body.body,deleted_at:null};
  messages.push(message);console.log('FIXTURE_SENT_'+p);
  if(p==='1'&&['response-lost','wrong-identity'].includes(mode)){
   messages.push({id:decoyId,client_id:'other-client',sender_person:p,body:body.body,deleted_at:null});
   if(mode==='response-lost')throw new TypeError('FIXTURE_RESPONSE_LOST');
   return reply({message:{...message,id:decoyId,client_id:'other-client'}});
  }
  result={message};break;
 }
 case 'chat-state':{
  const rows=messages.filter(m=>!m.deleted_at&&(!body.messageId||m.id===body.messageId));
  if(body.messageId){
   console.log('FIXTURE_READBACK_'+p+'_'+body.messageId.at(-1));
   result={messages:rows,cursorMode:'single'};
  }else result={messages:rows};
  break;
 }
 case 'map-state':result={locations:[]};break;
 case 'backup-export':result={schemaVersion:1};break;
 case 'chat-delete':{
  assert.equal(body.scope,'both');
  assert.equal(body.id,messageId(p),'Must never delete an unrelated or other-profile message');
  const row=messages.find(m=>m.id===body.id);
  assert.ok(row&&!row.deleted_at);
  console.log('FIXTURE_DELETE_ATTEMPT_'+p);
  if(mode==='delete-http-failure'&&p==='0')return reply({error:'FIXTURE_DELETE_FAILED'},503);
  if(mode==='delete-false'&&p==='0')return reply({ok:false});
  if(mode==='delete-no-effect'&&p==='0')return reply({ok:true,scope:'both'});
  if(mode==='delete-http-failure'&&p==='1')await pause();
  row.deleted_at='2026-12-28T00:00:00.000Z';deleted++;
  console.log('FIXTURE_CLEANED_'+p);
  if(deleted===2)console.log('FIXTURE_CLEANED_BOTH');
  result={ok:true,scope:'both'};break;
 }
 default:throw new Error('Unexpected action');
 }
 return reply(result);
};
