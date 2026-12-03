import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
const source=await read('dist/shop/shop.js');
const state=runInNewContext(await read('dist/shop/catalogue-state.js')+'\nLemrixCatalogueState');
const now=Date.parse('2026-12-03T12:00:00Z');
const listing=(id,age,extra={})=>({id,name:id,category:'Slabs',quantity:1,cents:1000,createdAt:new Date(now-age).toISOString(),...extra});
const products=[
  listing('old-manual-tag',state.RECENT_MS+1,{collection:'recently-added',updatedAt:new Date(now).toISOString()}),
  listing('new-without-tag',3_600_000),
  listing('newest',0),
  listing('boundary',state.RECENT_MS),
  listing('future',-1),
  {id:'undated',name:'undated',category:'Slabs',collection:'recently-added',quantity:1,cents:1000},
  listing('new-single',2_000,{category:'Singles',card:{grader:'PSA',grade:'10'}})
];
class Element {
  constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attributes={};}
  append(...children){this.children.push(...children);}
  setAttribute(name,value){this.attributes[name]=String(value);}
}
const context={
  products,category:'recently-added',Date,
  document:{createElement:tag=>new Element(tag)},
  window:{LemrixCatalogueState:state,LemrixCollection:{
    apply:(items,{recent})=>recent?items.sort(state.newestFirst):items,
    badge:item=>[item.card?.grader,item.card?.grade].filter(Boolean).join(' ')
  }},
  createImage:()=>new Element('img'),detailHash:item=>'#item/'+item.id,
  stockLabel:()=> '1 in stock',itemFormat:()=> 'Graded card',listingPrice:()=> 'AUD 10.00'
};
const filtering=source.slice(source.indexOf('const filteredProducts ='),source.indexOf('const currentHash ='));
const rendering=source.slice(source.indexOf('function tileFor('),source.indexOf('function addProductTile('));
const api=runInNewContext(filtering+rendering+'\n({filteredProducts,tileFor})',context);
const recent=api.filteredProducts(now);
assert.deepEqual(Array.from(recent,item=>item.id),['newest','new-single','new-without-tag']);
assert.ok(!recent.some(item=>item.id==='old-manual-tag'),'Editing or manually tagging an old card cannot put it in Recently added');

context.category='All items';
for(const [index,item] of api.filteredProducts(now).entries()){
  const tile=api.tileFor(item,index,now),art=tile.children[0];
  const badges=art.children.filter(child=>child.className==='new-badge');
  assert.equal(badges.length,recent.includes(item)?1:0,'NEW and Recently added must use the same exact predicate for '+item.id);
  assert.equal(tile.href,'#item/'+item.id);
  if(badges.length){assert.equal(badges[0].textContent,'NEW');assert.match(badges[0].attributes['aria-label'],/7 days/);}
  if(item.card?.grade)assert.equal(art.children.filter(child=>child.className==='grade-badge').length,1,'The NEW badge preserves the separate grade badge');
}
context.category='Singles';
assert.deepEqual(Array.from(api.filteredProducts(now),item=>item.id),['new-single']);
context.category='Slabs';
assert.equal(api.filteredProducts(now).length,6,'Normal categories retain older and undated listings');
console.log('Verified Recently added uses creation dates, newest-first order and exactly matching NEW badges without changing regular categories.');
