import assert from 'node:assert/strict';
import {pbkdf2Sync} from 'node:crypto';
import worker from '../dist/server/index.js';

const records = new Map();
let revision = 0;
const fixturePassword = 'fixture-password';
const salt = Buffer.from('native-editor-fixture-salt');
const env = {
  ADMIN_PASSWORD_HASH:'pbkdf2-sha256$600000$' + salt.toString('hex') + '$' + pbkdf2Sync(fixturePassword,salt,600000,32,'sha256').toString('hex'),
  SESSION_SECRET:'fixture-native-session-secret', CLIENT_IP:'198.51.100.20',
  BUCKET: {
    head:async key=>records.get(key),
    get:async key=>records.get(key),
    delete:async key=>records.delete(key),
    async put(key, data, options={}) {
      const previous=records.get(key);
      const match=options.onlyIf?.get('If-Match');
      if (match && (!previous || match !== '"'+previous.etag+'"')) return null;
      if (options.onlyIf?.get('If-None-Match')==='*' && previous) return null;
      const bytes=typeof data==='string'?Buffer.from(data):Buffer.from(data);
      const entry={...options,size:bytes.length,etag:String(++revision),json:async()=>JSON.parse(bytes.toString()),arrayBuffer:async()=>Uint8Array.from(bytes).buffer,
        get body(){return new Response(bytes).body;}};
      records.set(key,entry);
      return entry;
    }
  }
};
const origin='https://shop.example';
let cookie='';
function call(path,body,headers={}) {
  return worker.fetch(new Request(origin+path,{
    method:body?'POST':'GET', headers:{origin,cookie,...(body?{'Content-Type':'application/json'}:{}),...headers},
    body:body && JSON.stringify(body)
  }),env);
}
const credentials={username:'Lemrix',password:fixturePassword};
assert.equal((await call('/api/taxonomy',{field:'category',value:'Binders'})).status,401);
assert.equal((await call('/api/items/push',{changes:[]})).status,401);
assert.equal((await call('/api/login',{...credentials,password:'incorrect'},{'oai-authenticated-user-email':'owner@example.com'})).status,401);
const login=await call('/api/login',credentials);
assert.equal(login.status,200);
cookie=login.headers.get('set-cookie').split(';')[0];
// A large source crosses multiple request bodies, but its published file must
// be byte-for-byte identical. Use synthetic bytes, never live product images.
const originalPhoto=Buffer.alloc(5_400_137,173);
Buffer.from('89504e470d0a1a0a0000000d49484452','hex').copy(originalPhoto);
const photoHash=Buffer.from(await crypto.subtle.digest('SHA-256',originalPhoto)).toString('hex');
const photoMeta={uploadId:'7'.repeat(32),size:originalPhoto.length,sha256:photoHash};
const partForm=(part)=>({...photoMeta,action:'part',part,data:originalPhoto.subarray(part*2_500_000,(part+1)*2_500_000).toString('base64')});
assert.equal((await call('/api/images',partForm(0),{cookie:''})).status,401);
assert.equal((await call('/api/images',partForm(0),{origin:'https://other.example'})).status,403);
assert.equal((await call('/api/images',{...photoMeta,action:'complete'})).status,409);
assert.equal((await call('/api/images',{...partForm(0),part:9})).status,400);
for(let part=0;part<3;part++)assert.equal((await call('/api/images',partForm(part))).status,200);
const fullPhoto=await call('/api/images',{...photoMeta,action:'complete'});
assert.equal(fullPhoto.status,200);
const fullPhotoPath=(await fullPhoto.json()).image;
assert.match(fullPhotoPath,/^\/media\/[a-f0-9]{32}$/);
const publishedPhoto=await call(fullPhotoPath);
assert.equal(publishedPhoto.headers.get('content-type'),'image/png');
assert.deepEqual(Buffer.from(await publishedPhoto.arrayBuffer()),originalPhoto);
assert.equal([...records.keys()].filter(key=>key.startsWith('store/v2/photo-parts/')).length,0);
assert.equal((await (await call('/api/images',{...photoMeta,action:'complete'})).json()).image,fullPhotoPath);
const items=async()=>await (await call('/api/items')).json();
const old=await items();
const change=item=>({...item, quantity:item.quantity??null, name:item.name+' edited', prices:item.copies?.map(c=>c.cents) || [item.cents]});
const a=change(old[0]), b=change(old[1]);
const push=changes=>call('/api/items/push',{changes});
assert.equal((await push([a,{...b,revision:-1}])).status,409);
assert.deepEqual(await items(),old);
assert.equal((await push([a,b])).status,200);
assert.equal((await items())[1].name,b.name);
assert.equal((await push([a])).status,409);
assert.equal((await call('/api/items/push',{changes:[a]},{origin:'https://other.example'})).status,403);
const newId='f'.repeat(32),front='/media/'+'c'.repeat(32),back='/media/'+'d'.repeat(32);
for(const face of [front,back])records.set('store/v1/images/'+face.slice(7),{});
const card={productType:'slab',set:'Example set',series:'XY',language:'Japanese',cardNumber:'#287',grader:'PSA',grade:'9',certificate:'123456789'};
const listing={create:true,id:newId,name:'Photo desk fixture',description:'Isolated test',quantity:1,prices:[7500],category:'Singles',image:front,card};
assert.equal((await push([listing])).status,400);
assert.equal((await push([{...listing,backImage:'/media/'+'1'.repeat(32)}])).status,400);
assert.equal((await push([{...listing,backImage:back}])).status,200);
const created=(await items()).find(i=>i.id===newId);
assert.deepEqual(created.card,card);
assert.equal(created.backImage,back);assert.equal(created.image,front);
const catalogue=await (await call('/shop/catalogue.js')).text();assert.ok(catalogue.includes(back));
// Editing storefront copy must preserve the front and back and any stock data.
const availability='Available for collection.\nBring your order number.';
const edited={...change(created),category:'Slabs',availability,notes:'Silver label.',quantity:3};
assert.equal((await push([edited])).status,200);
const updated=(await items()).find(item=>item.id===newId);
assert.equal(updated.availability,availability);
assert.equal(updated.category,'Slabs','Staff can reclassify an existing listing');
assert.deepEqual(updated.card,card,'Category changes preserve card details');
assert.equal(updated.notes,edited.notes);
assert.equal(updated.quantity,3);
assert.deepEqual([updated.image,updated.backImage],[front,back]);
const publicCatalogue=await (await call('/shop/catalogue.js')).text();
assert.ok(publicCatalogue.includes(JSON.stringify(availability)));
assert.equal((await (await call('/shop/catalogue.js',undefined,{Accept:'application/json'})).json()).find(item=>item.id===newId).category,'Slabs','Published category matches staff edit');
// Clients with an older form omit the optional copy. An intentional clear
// from the inline editor restores the automatic availability message.
const {availability:ignored,...legacy}=change(updated);
assert.equal((await push([legacy])).status,200);
const preserved=(await items()).find(item=>item.id===newId);
assert.equal(preserved.availability,availability);
assert.equal((await push([{...change(preserved),availability:''}])).status,200);
assert.equal((await items()).find(item=>item.id===newId).availability,'');
const pack={...listing,id:'a'.repeat(32),category:'Packs',card:{productType:'box'}};
assert.equal((await push([{...pack,prices:[0]}])).status,400);
assert.equal((await push([pack])).status,200);
const pricedPack=(await items()).find(item=>item.id===pack.id);
assert.equal((await push([{...change(pricedPack),prices:[0]}])).status,400);
const custom={...pack,id:'3'.repeat(32),category:'Binders'};
assert.equal((await push([custom])).status,400);
const fieldValues={category:'Binders',set:'New set',series:'New series',language:'French',grader:'Local grader',itemCondition:'Opened'};
for (const [field,value] of Object.entries(fieldValues)) assert.equal((await call('/api/taxonomy',{field,value})).status,200);
assert.equal((await call('/api/taxonomy',{field:'category',value:'binders'})).status,200);
assert.equal((await call('/api/taxonomy',{field:'category',value:'All items'})).status,400);
assert.equal((await call('/api/taxonomy',{field:'bad',value:'unused'})).status,400);
assert.deepEqual(await (await call('/api/taxonomy')).json(),Object.fromEntries(Object.entries(fieldValues).map(([field,v])=>[field,[v]])));
assert.equal((await push([custom])).status,200);
assert.equal((await items()).find(item=>item.id===custom.id).category,'Binders');
const packRecord = () => items().then(rows => rows.find(item=>item.id===pack.id));
const incoming = {...change(await packRecord()),collection:'pre-orders',preorderDispatch:'2099-07-01',quantity:4};
assert.equal((await push([{...incoming,preorderDispatch:'2099-06-31'}])).status,400);
assert.equal((await push([incoming])).status,200);
assert.equal((await packRecord()).preorderDispatch,'2099-07-01');
assert.equal((await push([{...change(await packRecord()),collection:'recently-added'}])).status,200);
assert.equal((await packRecord()).preorderDispatch,undefined);
assert.equal((await packRecord()).quantity,4);
const published=(await items()).find(item=>item.id===newId);
const remove={id:newId,revision:published.revision,remove:true};
assert.equal((await push([{...remove,revision:remove.revision-1}])).status,409);
assert.equal((await push([remove,{id:pack.id,revision:-1,remove:true}])).status,409);
assert.ok((await items()).some(item=>item.id===newId),'A conflict in the batch rolls removal back');
const catalogueKey='store/v1/catalogue.json';
const stored=await (await env.BUCKET.get(catalogueKey)).json();
const zeroPrice=stored.find(item=>item.id===custom.id);
zeroPrice.cents=0;
await env.BUCKET.put(catalogueKey,JSON.stringify(stored));
assert.equal((await push([{...change(zeroPrice),quantity:5}])).status,200,'Unrelated edits preserve an existing zero price');
const sandbox={...env,SQUARE_ENVIRONMENT:'sandbox',SQUARE_ACCESS_TOKEN:'test',SQUARE_LOCATION_ID:'loc',SQUARE_WEBHOOK_SIGNATURE_KEY:'test',SQUARE_SHIPPING_CENTS:'0'};
const projection=await worker.fetch(new Request(origin+'/shop/catalogue.js',{headers:{Accept:'application/json'}}),sandbox);
assert.equal((await projection.json()).find(item=>item.id===custom.id).canBuy,false);
const held=stored.find(item=>item.id===newId);
held.checkoutHolds=[{provider:'square',expires:Math.floor(Date.now()/1000)+600}];
await env.BUCKET.put(catalogueKey,JSON.stringify(stored));
assert.equal((await push([{...change(held),collection:'pre-orders',preorderDispatch:'2099-07-01'}])).status,409,'Cannot change dispatch terms for held units');
assert.equal((await push([remove])).status,200,'Held products can be removed from the shop without canceling their checkouts');
assert.ok(!(await items()).some(item=>item.id===newId),'Archived listing is absent from the editor');
const afterRemoval=await (await call('/shop/catalogue.js',undefined,{Accept:'application/json'})).json();
assert.ok(!afterRemoval.some(item=>item.id===newId),'Archived listing is absent from the shop');
const archived=(await (await env.BUCKET.get(catalogueKey)).json()).find(item=>item.id===newId);
assert.equal(archived.archived,true);
assert.equal(archived.revision,published.revision+1);
assert.deepEqual([archived.image,archived.backImage,archived.quantity],[front,back,published.quantity]);
assert.deepEqual(archived.checkoutHolds,held.checkoutHolds,'Removal preserves every checkout reservation');
assert.equal((await push([{...change(published),revision:archived.revision}])).status,409,'Removal cannot be undone by an old editor');
// Stored inventory remains authoritative, including an intentionally empty
// shop. Seed/demo products must never reappear after an owner removes them.
await env.BUCKET.put(catalogueKey,JSON.stringify([]));
assert.deepEqual(await items(),[]);
assert.deepEqual(await (await call('/shop/catalogue.js',undefined,{Accept:'application/json'})).json(),[]);
const finalItem=old.find(item=>item.id==='nigi');
await env.BUCKET.put(catalogueKey,JSON.stringify([finalItem]));
assert.equal((await push([{id:finalItem.id,revision:finalItem.revision,remove:true}])).status,200);
assert.deepEqual(await items(),[],'Removing the final item leaves a usable empty editor');
assert.deepEqual(await (await call('/shop/catalogue.js',undefined,{Accept:'application/json'})).json(),[],'Removing the final item leaves an empty public shop');
assert.equal((await call('/api/logout',{})).status,200);
assert.equal((await call('/api/items')).status,401);
console.log('Verified native password login, session revocation on logout, batch publication, conflict rollback and cross-origin rejection.');
