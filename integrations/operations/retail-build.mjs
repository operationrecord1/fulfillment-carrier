import fs from 'node:fs';
let doc=fs.readFileSync(process.argv[2]||'research/usps-price','utf8');
let tables=[...doc.matchAll(/<table[^>]*>[\s\S]*?<\/table>/gi)];
const readRows=i=>[...tables[i][0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map(r=>[...r[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(c=>c[1].replace(/<[^>]+>/g,'').replace(/&nbsp;|\s+/g,' ').trim()));
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
// Read only the public zone/weight data in integer cents. No HTML is shipped to customers.
// This extractor intentionally fails closed when the publication changes.
assert.match(doc,/Effective October 04, 2026/);
const cents=s=>Math.round(100*Number(s.replace(/[$,]/g,'')));
function prices(raw,key) {
 const headings=raw.slice(0,2);
 assert.deepEqual(headings[1].slice(0,8),['1','2','3','4','5','6','7','8']);
 return raw.slice(2).map(([unit,...values],row)=>{
  const amount=values.slice(0,8).map(cents);
  assert.equal(amount.length,8);
  assert.ok(amount.every(x=>Number.isSafeInteger(x)&&x>0));
  const weight=unit.endsWith(' oz')?parseFloat(unit)/16:unit==='Oversized'?'large':Number(unit);
  assert.ok(weight==='large'||weight>0);
  return [weight,...amount];
 })
}
const ground=prices(readRows(23)),express=[...prices(readRows(12)),...prices(readRows(13))];
assert.equal(ground.length,75);assert.equal(express.length,71);
for(let i=1;i<=70;i++){assert.equal(ground[i+3][0],i);assert.equal(express[i][0],i)}
assert.deepEqual([ground[0][1],ground[0][8],express[0][1],express[70][8]],[840,1020,3705,66515]);
const path=process.argv[3]||'site/assets';
mkdirSync(path,{recursive:true});
writeFileSync(path+'/postal-retail-20261004.json',JSON.stringify({
 effective:'2026-10-04',until:'2027-01-17T06:00:00Z',source:'https://pe.usps.com/text/dmm300/Notice123.htm',
 ground,express
})+'\n');
console.log('Validated',ground.length+express.length,'brackets across eight zones.');
