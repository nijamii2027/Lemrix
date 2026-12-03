import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=p=>readFile(new URL('../dist/'+p,import.meta.url));
const sizes=[16,32,48,96,192];
const pngs=[];
for(const n of sizes){
  const name='favicon-'+n+'.png',data=await read(name);
  assert.equal(data.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(data.readUInt32BE(16),n);
  assert.equal(data.readUInt32BE(20),n);
  assert.ok(data.includes(Buffer.from('tRNS')),'Rounded background has alpha transparency');
  assert.deepEqual(await read('links/'+name),data,'Same icon on links host');
  pngs.push(data);
}
const ico=await read('favicon.ico');
assert.equal(ico.readUInt16LE(2),1);assert.equal(ico.readUInt16LE(4),sizes.length);
for(let i=0;i<sizes.length;i++){
  const pos=6+i*16,n=sizes[i],size=ico.readUInt32LE(pos+8),offset=ico.readUInt32LE(pos+12);
  assert.equal(ico[pos],n);assert.equal(ico[pos+1],n);
  assert.deepEqual(ico.subarray(offset,offset+size),pngs[i]);
}
assert.deepEqual(await read('links/favicon.ico'),ico);
const touch=await read('apple-touch-icon.png');
assert.equal(touch.readUInt32BE(16),180);assert.equal(touch.readUInt32BE(20),180);
assert.deepEqual(await read('links/apple-touch-icon.png'),touch);
for(const path of ['index.html','shop/index.html','after-hours/index.html','links/index.html']){
  const html=(await read(path)).toString('utf8');
  const icons=[...html.matchAll(/<link rel="icon" href="([^"]+)"[^>]*>/g)].map(m=>m[1]);
  assert.equal(icons.length,6);
  assert.ok(icons.every(url=>!url.includes('?')));
  assert.ok(icons.includes((path.startsWith('links/')?'':'/')+'favicon-192.png'));
}
const css=(await read('shop/shop.css')).toString('utf8');
assert.match(css,/--stage-title:clamp/);
assert.match(css,/min-height:0;\s*max-height:none;\s*display:-webkit-box/);
assert.match(css,/max-width:640px\) and \(max-height:600px\)/);
console.log('Verified rounded favicon variants, identical links icons, stable homepage declarations and responsive showroom composition.');
