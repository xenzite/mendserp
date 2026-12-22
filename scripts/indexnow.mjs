#!/usr/bin/env node
// IndexNow: tell Bing/Yandex-family engines a URL changed. Dry-run by default.
// Needs your own IndexNow key hosted at https://<host>/<key>.txt (see indexnow.org).
const args=process.argv.slice(2);
const flagVal=n=>{const i=args.indexOf(n);return i>-1?args[i+1]:null;};
const urls=args.filter((a,i)=>/^https?:\/\//.test(a)&&args[i-1]!=='--key-location');
const key=flagVal('--key')||process.env.INDEXNOW_KEY;
if(!urls.length||!key){console.error('Usage: node scripts/indexnow.mjs https://example.com/page [--key YOUR_KEY] [--write]\nDry-run unless --write. Key file must be live at https://<host>/<key>.txt');process.exit(2);}
const host=new URL(urls[0]).host;
const payload={host,key,keyLocation:flagVal('--key-location')||`https://${host}/${key}.txt`,urlList:urls};
if(!args.includes('--write')){console.log('Dry-run — would POST to https://api.indexnow.org/indexnow:\n'+JSON.stringify({...payload,key:'<hidden>'},null,2)+'\nRe-run with --write to submit.');process.exit(0);}
const res=await fetch('https://api.indexnow.org/indexnow',{method:'POST',headers:{'Content-Type':'application/json; charset=utf-8'},body:JSON.stringify(payload)});
console.log(`IndexNow responded ${res.status} for ${urls.length} URL(s). 200/202 = accepted.`);
if(!res.ok)process.exitCode=1;
