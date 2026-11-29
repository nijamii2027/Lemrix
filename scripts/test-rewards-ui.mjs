import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {Script,runInNewContext} from 'node:vm';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
for(const path of ['dist/script.js','dist/paper-texture.js','dist/paper-fold.js','dist/shop/cart.js','dist/shop/shop.js','dist/shop/rewards.js'])
  new Script(read(path),{filename:path});
const html=read('dist/shop/index.html');
const markup=html.match(/<dialog id="rewards-dialog"[\s\S]*?<\/dialog>/)?.[0];
assert.ok(markup,'Rewards modal exists in the HTML before any account request');
for(const phrase of ['$1 spent = 1 Lem Point','50 Lem Points = $1 off','No expiry','double-point weekends',"Can't stack with negotiated offers",'Account holders only.'])
  assert.ok(markup.includes(phrase),phrase);
assert.equal((markup.match(/<li>/g)||[]).length,6);
const css=read('dist/shop/collectors.css');
assert.match(css,/\.reward-mascot\{[^}]*overflow:hidden/);
assert.match(markup,/<svg class="reward-peek"/);
for(const part of ['reward-paw-wave','reward-head-tilt','reward-eye-open','reward-eye-closed','reward-pupil'])assert.ok(markup.includes(part),part);
assert.doesNotMatch(css,/lem-reward-hop/);
assert.match(css,/#rewards-dialog\[open\] \.reward-peek\{animation:lem-peek-enter[^}]*both\}/);
assert.doesNotMatch(css,/#rewards-dialog\[open\] \.reward-peek\{[^}]*infinite/);
for(const name of ['wave','blink','gaze','look'])assert.ok(css.includes('@keyframes lem-peek-'+name),name);
assert.match(css,/prefers-reduced-motion:reduce/);
class MockNode {
  constructor(){this.hidden=false;this.open=false;this.textContent='';this.listeners=new Map();}
  addEventListener(event,fn){if(!this.listeners.has(event))this.listeners.set(event,[]);this.listeners.get(event).push(fn);}
  async emit(event,payload={}){await Promise.all((this.listeners.get(event)||[]).map(fn=>fn(payload)));}
  showModal(){this.open=true;}
  close(){this.open=false;void this.emit('close');}
}
const ids=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new MockNode()]));
const id=name=>ids.get(name)||null;
const window=new MockNode(),location={hash:''};
let staff=false, signIns=0, server={member:false,points:0,multiplier:1,redemptionEnabled:true};
window.shopEditor={get authenticated(){return staff;}};
window.LemrixOffers={openCustomerSignIn(){signIns++;id('deal-dialog').showModal();}};
runInNewContext(read('dist/shop/rewards.js'),{document:{getElementById:id},window,location,queueMicrotask,Intl,
  fetch:async()=>({ok:server.member,status:server.member?200:401,json:async()=>server})});
const dialog=id('rewards-dialog');
for(const trigger of ['nav-rewards','rewards-open','cart-rewards','profile-rewards']){
  await id(trigger).emit('click');
  assert.equal(dialog.open,true,trigger);
  assert.equal(id('reward-signin').hidden,false);
  assert.equal(id('reward-use').hidden,true);
  assert.match(id('reward-rule').textContent,/discounts/);
  assert.equal(id('reward-notice').textContent,'');
  dialog.close();
}
await id('nav-rewards').emit('click');
await id('reward-signin').emit('click');
assert.equal(signIns,1);assert.equal(dialog.open,false);
server={member:true,points:125,reserved:50,multiplier:2,redemptionEnabled:true};
await window.emit('lemrix-customer-session',{detail:{user:{key:'test'}}});
await new Promise(resolve=>setImmediate(resolve));
assert.equal(dialog.open,true);
assert.match(id('reward-balance').textContent,/125 Lem Points/);
assert.match(id('reward-rule').textContent,/\$2 off/);
assert.match(id('reward-rule').textContent,/50 Lem Points reserved/);
assert.equal(id('reward-promo').hidden,false);
assert.equal(id('reward-signin').hidden,true);assert.equal(id('reward-use').hidden,false);
await id('reward-use').emit('click');assert.equal(dialog.open,false);assert.equal(location.hash,'cart');
staff=true;server={member:false,points:0,multiplier:1,redemptionEnabled:true};
await id('nav-rewards').emit('click');
assert.equal(id('reward-balance').textContent,'Shop staff account');
assert.equal(id('reward-signin').hidden,true);assert.equal(id('reward-use').hidden,true);
console.log('Verified Lem Points modal triggers, six visible reward rules, independent blink/wave/tilt with no looping body bounce, guest sign-in, member redemption and staff view. All changed client scripts parse.');
