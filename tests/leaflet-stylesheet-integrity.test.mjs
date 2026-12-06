import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';

test('the web map loads its vendored Leaflet stylesheet with matching integrity', () => {
 const html=readFileSync(new URL('../app/public/index.html', import.meta.url),'utf8');
 const css=readFileSync(new URL('../app/public/vendor/leaflet.css', import.meta.url));
 const link=html.match(/<link\b[^>]*href="\/vendor\/leaflet\.css"[^>]*>/)?.[0];
 assert.ok(link,'Leaflet stylesheet link missing');
 assert.equal(link.match(/\bintegrity="([^"]+)"/)?.[1],'sha256-'+createHash('sha256').update(css).digest('base64'));
 const attributes=readFileSync(new URL('../.gitattributes', import.meta.url),'utf8');
 assert.match(attributes,/^app\/public\/vendor\/leaflet\.css text eol=lf$/m);
});
