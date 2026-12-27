import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const pairs=[
 ['android-release-candidate.yml','staging_smoke'],
 ['ng-phase4-qa-gate.yml','remote-qa-required'],
 ['qa-phase5-real-integration.yml','remote_staging_dual_user']
];
for(const [name,job] of pairs)test(name+' shares the remote staging queue',()=>{
 const yaml=readFileSync(new URL('../.github/workflows/'+name,import.meta.url),'utf8');
 const match=yaml.match(new RegExp('^  '+job+':\\n([\\s\\S]*?)(?=^  [a-zA-Z0-9_-]+:|$)','m'));
 // Exact job stanza, not top-level per-SHA concurrency.
 assert.ok(match,'job must exist');
 const lines=yaml.split('\n');const start=lines.indexOf('  '+job+':');
 let end=lines.findIndex((line,i)=>i>start&&/^  [a-zA-Z0-9_-]+:/.test(line));
 if(end<0)end=lines.length;
 const jobYaml=lines.slice(start,end).join('\n');
 assert.match(jobYaml,/^    concurrency:\n      group: galaxia-qa-remote-staging\n      cancel-in-progress: false\n      queue: max$/m);
});
