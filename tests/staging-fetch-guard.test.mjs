import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('../scripts/qa-phase5-staging.mjs',import.meta.url));
const strict=fileURLToPath(new URL('../scripts/qa-phase4-strict-staging.mjs',import.meta.url));
const qa='https://vwtcncvmwjfywrzjmskw.supabase.co/functions/v1/android-companion';
const fixture=fileURLToPath(new URL('./staging-fetch-fixture.mjs',import.meta.url));
function run(mode,endpoint=qa,child=script){
 const r=spawnSync(process.execPath,[child],{env:{...process.env,
  NODE_OPTIONS:'--import='+fixture,QA_STAGING_EDGE_URL:endpoint,
  QA_STAGING_PUBLISHABLE_KEY:'qa-fixture-public',
  QA_STAGING_TOKEN_0:'qa-fixture-zero',QA_STAGING_TOKEN_1:'qa-fixture-one',
  QA_FETCH_FIXTURE_MODE:mode},timeout:8000,encoding:'utf8'});
 assert.ifError(r.error);return r;
}
test('alternate QA port is blocked before any fetch',()=>{
 const r=run('no-network',qa.replace('.co/','.co:444/'));
 assert.equal(r.status,2,r.stderr); assert.doesNotMatch(r.stderr,/FIXTURE_FETCH_CALLED/);
});
test('all requests to QA endpoint explicitly reject redirects; full offline path succeeds',()=>{
 const r=run('success',qa,strict);
 assert.equal(r.status,0,r.stderr); assert.match(r.stdout,/^F4_QA_REMOTE_GATE=VERIFIED$/m);
 assert.match(r.stdout,/FIXTURE_CLEANED_BOTH/);
});
test('transport redirect error blocks strict gate, no follow-up',()=>{
 const r=run('redirect',qa,strict);
 assert.notEqual(r.status,0);assert.doesNotMatch(r.stdout,/^F4_QA_REMOTE_GATE=VERIFIED$/m);
 assert.match(r.stderr,/FIXTURE_REDIRECT_REJECTED/);
});
