// Transform the GeoNames United States postal extract into tiny on-demand ZIP prefix buckets.
// Only the city and state are needed. Never submit a visitor's ZIP to a separate city service.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const root=process.argv[3]||'site/assets';
const src=await readFile(process.argv[2]||'research/US.txt','utf8');
const states=new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
const rows=new Map(), ambiguous=new Set();
for(const line of src.trim().split(/\r?\n/)){
 const [cc,zip,city,,st]=line.split('\t');
 if(cc!=='US'||!states.has(st)||!/^\d{5}$/.test(zip)||!city||city.length>90)continue;
 if(rows.has(zip)&&rows.get(zip)!==st+'\t'+city)ambiguous.add(zip);
 rows.set(zip,st+'\t'+city);
}
for(const z of ambiguous)rows.delete(z);
if(rows.size<40000||rows.get('19082')!=='PA\tUpper Darby')throw Error('Review input before deploying');
for(let idx=0;idx<10;idx++){
 const group=[...rows].filter(([z])=>z.startsWith(String(idx))).sort().map(([z,v])=>z+'\t'+v).join('\n');
 await writeFile(join(root,'us-zip-'+idx+'.txt'),group+'\n')
}
console.log('Postal data',rows.size,'records',ambiguous.size,'ambiguous omitted',createHash('sha256').update(src).digest('hex'));
