import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import {Script,runInNewContext} from 'node:vm';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const html=await read('dist/shop/index.html'),shop=await read('dist/shop/shop.js'),editor=await read('dist/shop/editor.js'),collection=await read('dist/shop/collection.js'),css=await read('dist/shop/shop.css');
for(const code of [shop,editor,collection])new Script(code);
assert.match(html,/<div id="catalogue">/);
assert.ok(!/id="(?:showroom|gallery|show-grid|show-stage|sets-open|sets-dialog)"/.test(html));
assert.ok(!/showroom-layout\.js|data-collection="pre-orders"/.test(html));
assert.ok(!/galleryLayout|rebuildGallery|renderShowroom|selectProduct\(|wheelLatched/.test(shop+editor));
assert.ok(!/openSets|drawSets|id\('sets-dialog'\)/.test(collection));
assert.ok(!/#showroom|\.gallery\b|\.view-switch\b/.test(css));
assert.match(shop,/byId\('tiles'\)\.replaceChildren\(\.\.\.tiles\)/);
assert.match(shop,/window\.shopEditor\?\.active\) tiles\.push\(addProductTile\(\)\)/);
assert.match(editor,/decorateTile\(item,link\)/);
assert.match(shop,/item\.collection === 'pre-orders'/,'Preserve existing preorder handling');
const a=shop.indexOf('function browseSettings('),b=shop.indexOf('function createImage(',a);
const context={products:[{category:'Slabs'},{category:'Packs'}],URLSearchParams,currentHash:()=>''};
runInNewContext(shop.slice(a,b),context);
for(const [hash,category] of [['','All items'],['#catalogue','All items'],['#showroom','All items'],['#view=showroom&category=Slabs','Slabs'],['#category=Packs','Packs'],['#collection/recently-added?view=showroom','recently-added'],['#collection/pre-orders','pre-orders']]){
 assert.equal(context.browseSettings(hash).category,category);
}
await access(new URL('../archive/lemrix-carousel/demo.html',import.meta.url));
await access(new URL('../archive/lemrix-carousel/original/dist/shop/showroom-layout.js',import.meta.url));
console.log('Verified grid-only markup, routes, removed showroom/set controls, staff editing, legacy preorder links and preserved carousel archive.');
