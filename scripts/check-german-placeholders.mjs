import fs from 'node:fs';
import path from 'node:path';
const locales=['en','de'];
const entries=[];
const walk=(value,parts=[],locale)=>{if(!value||typeof value!=='object')return;for(const [key,next] of Object.entries(value)){const current=[...parts,key];if(typeof next==='string'&&/(placeholder|example|sample|demo)/i.test(key))entries.push({locale,key:current.join('.'),value:next});else walk(next,current,locale)}};
for(const locale of locales) walk(JSON.parse(fs.readFileSync(`src/messages/${locale}.json`,'utf8')),[],locale);
const banned=/(example\.com|mm\/dd\/yyyy|North Rhine-Westphalia|Muster(?:straße|stadt)|\b45000\b)/i;
const failures=entries.filter(({value})=>banned.test(value));
const sourceFiles=[];const scan=(dir)=>{for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const full=path.join(dir,entry.name);if(entry.isDirectory())scan(full);else if(/\.(ts|tsx)$/.test(entry.name))sourceFiles.push(full)}};scan('src');
for(const file of sourceFiles){const text=fs.readFileSync(file,'utf8');if(/placeholder\s*=\s*["'`](?:John Doe|123 Main|example\.com|MM\/DD\/YYYY)/i.test(text))failures.push({locale:'source',key:file,value:'non-German example'});}
if(failures.length){console.error('Non-German placeholder/example values found:');for(const f of failures)console.error(`- ${f.locale}:${f.key} = ${f.value}`);process.exit(1)}
console.log(`German placeholder audit passed (${entries.length} localized values, ${sourceFiles.length} source files).`);
