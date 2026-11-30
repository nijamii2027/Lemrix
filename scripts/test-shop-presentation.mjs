import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Script,runInNewContext} from 'node:vm';
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
const names=['shop','editor','inline-editor','collection','taxonomy','capture-desk','scan-reader','photo-studio','photo-display'];
const src=Object.fromEntries(await Promise.all(names.map(async name=>[name,await read('dist/shop/'+name+'.js')])));
for(const [name,code] of Object.entries(src))new Script(code,{filename:name+'.js'});
const html=await read('dist/shop/index.html'),css=await read('dist/shop/shop.css');
assert.match(html,/data-category="Slabs"/);
assert.match(html,/<option>Slabs<\/option>/);
assert.match(src['inline-editor'],/add\('category','Category',row.category/);
assert.match(src['capture-desk'],/slab:'Slabs'/);
assert.match(src['scan-reader'],/fields.category='Slabs';fields.format='Graded card'/);
assert.equal((html.match(/id="detail-art"/g)||[]).length,1);
assert.equal((html.match(/id="closeup"/g)||[]).length,1);
assert.ok(!src.collection.includes('closeup-art'));
assert.ok(html.indexOf('id="detail-description"')<html.indexOf('id="card-facts"'));
assert.ok(!src.shop.includes('startViewTransition'));
assert.match(src.shop,/renderRoute\(event\);\s+const reduced/);
assert.match(src.shop,/zoomImage.src=source/);
assert.match(src.shop,/image.dataset.originalSrc\|\|image.getAttribute\('src'\)/);
assert.match(src.shop,/zoomViewport.addEventListener\('wheel'/);
assert.match(src.shop,/zoomViewport.addEventListener\('pointermove'/);
assert.match(html,/id="zoom-actual"/);
assert.match(css,/-webkit-line-clamp:2/);
assert.match(html,/id="desk-crop"/);
assert.match(css,/#showroom \.gallery\{height:[^;]+;overflow:hidden/);
const ctx={self:{}};
runInNewContext(src['photo-studio'],ctx);
const canKeep=ctx.LemrixPhoto.canKeepOriginal;
for(const type of ['image/jpeg','image/png','image/webp']){
  assert.equal(canKeep({type,size:4_000_000},0,false,false),true,'Untouched original kept');
  assert.equal(canKeep({type,size:5_400_137},0,false,false),true,'Keep large originals without re-encoding');
  assert.equal(canKeep({type,size:20*1024*1024+1},0,false,false),false,'Bound upload size');
  for(const [rotation,balance,crop] of [[1,false,false],[0,true,false],[0,false,true]])assert.equal(canKeep({type,size:1000},rotation,balance,crop),false);
}
assert.equal(canKeep({type:'image/gif',size:1000},0,false,false),false);
assert.ok(!src['photo-studio'].includes('canvas(1152,1152)'));
assert.match(src['capture-desk'],/rotation:0,balance:false,crop:false/);
console.log('Verified category wiring, script syntax, immediate detail rendering, native-pixel zoom, original-photo preservation and opt-in cropping.');

const view={};runInNewContext(src['photo-display'],view);
const g=view.LemrixPhotoDisplay;
const size=288,pixels=new Uint8ClampedArray(size*size*4);
for(let y=0;y<size;y++)for(let x=0;x<size;x++){
 const i=(y*size+x)*4,inside=x>=69&&x<219&&y>=18&&y<270;
 pixels.set(inside?[35,61,125,255]:[239,241,243,255],i);
}
const crop=g.legacyBounds({data:pixels,width:size,height:size});
assert.ok(crop&&crop.width<800&&crop.height>=1008&&crop.height<1152);
assert.equal(g.legacyBounds({data:pixels,width:500,height:500}),null);
pixels.fill(255);assert.equal(g.legacyBounds({data:pixels,width:size,height:size}),null,'Unknown white backgrounds remain untouched');
const fit=g.fitScale(1222,2048,800,700,2);
assert.ok(fit<.5&&2048*fit<=676);
const anchor=g.zoomAt(0,0,.25,.5,80,-40);assert.equal(anchor.x,-80);assert.equal(anchor.y,40);
const pan=g.clampPan(500,-500,1222,2048,.5,800,700);
assert.equal(pan.x,0);assert.equal(pan.y,-162);
console.log('Verified conservative legacy matte removal, native-source fit, anchored zoom, bounded panning and large original retention.');
