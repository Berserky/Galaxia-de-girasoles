// No actual network; assert exact outbound request options using synthetic identifiers.
import assert from 'node:assert/strict';
const mode=process.env.QA_FETCH_FIXTURE_MODE;
const qa='https://vwtcncvmwjfywrzjmskw.supabase.co/functions/v1/android-companion';
const messages=[];let deleted=0;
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
 case 'chat-send':{const message={id:'fixture-chat-'+p,body:body.body};messages.push(message);result={message};break}
 case 'chat-state':result={messages};break;
 case 'map-state':result={locations:[]};break;
 case 'backup-export':result={schemaVersion:1};break;
 case 'chat-delete':{assert.ok(messages.some(m=>m.id===body.id));deleted++;if(deleted===2)console.log('FIXTURE_CLEANED_BOTH');result={ok:true};break;}
 default:throw new Error('Unexpected action');
 }
 return new Response(JSON.stringify(result),{status:200,headers:{'content-type':'application/json'}});
};
