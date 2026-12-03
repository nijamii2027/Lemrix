import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
// Exercise the real inline controls against an isolated, minimal DOM fixture.
const root=new URL('../',import.meta.url);
const read=path=>readFileSync(new URL(path,root),'utf8');
const camel=s=>s.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());
class Element {
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.childNodes=this.children;this.dataset={};this.attributes={};this.listeners={};this.style={};this.value='';this.className='';this.hidden=false;this.disabled=false;this.textContent='';this.clientWidth=0;}
  append(...nodes){this.children.push(...nodes.filter(n=>n instanceof Element));}
  add(node){this.append(node);}
  setAttribute(k,v){this.attributes[k]=v;}
  removeAttribute(k){delete this.attributes[k];}
  setCustomValidity(v){this.validityMessage=v;}
  addEventListener(k,f){(this.listeners[k]??=[]).push(f);}
  dispatchEvent(e){for(const f of this.listeners[e.type]||[])f(e);}
  focus(){this.focused=true;}
  matches(selector){
    const base=selector.split('[')[0];
    if(base.startsWith('.') && !this.className.split(' ').includes(base.slice(1)))return false;
    if(base && !base.startsWith('.') && this.tagName!==base.toUpperCase())return false;
    for(const [,key,value] of selector.matchAll(/\[([^=\]]+)="([^\"]*)"\]/g)){
      const actual=key.startsWith('data-')?this.dataset[camel(key.slice(5))]:this.attributes[key];
      if(actual!==value)return false;
    }
    return true;
  }
  querySelectorAll(s){return this.children.flatMap(c=>[...(c.matches(s)?[c]:[]),...c.querySelectorAll(s)]);}
  querySelector(s){return this.querySelectorAll(s)[0]||null;}
}
const body=new Element('body');body.classList={contains:()=>true};
const document={body,createElement:t=>new Element(t),addEventListener(){},getElementById(){return null;},querySelectorAll:s=>body.querySelectorAll(s)};
const window={addEventListener(){},LemrixTaxonomy:{has:n=>['category','grader'].includes(n),attach:(n,k,v)=>{n.value=v;n.dataset.taxonomy=k;},selectValue:(n,v)=>{n.value=v;}}};
const ctx={window,document,CSS:{escape:s=>s},Option:class extends Element{constructor(text,value){super('option');this.value=value;this.textContent=text;}},Event:class{constructor(type){this.type=type;}},requestAnimationFrame:f=>f(),price:String,copyName:String};
vm.runInNewContext(read('dist/shop/listing-name.js'),ctx);
window.LemrixListingName=ctx.LemrixListingName;window.LemrixListingGradeConflict=ctx.LemrixListingGradeConflict;
vm.runInNewContext(read('dist/shop/inline-editor.js'),ctx);
const original={id:'mew',name:'Mew ex 120/124 psa 10',category:'Singles',format:'Graded card',quantity:1,cents:205000,image:'/media/front',backImage:'/media/back',revision:3,card:{productType:'slab',grader:'PSA',grade:'7'}};
const model={original:structuredClone(original),row:structuredClone(original),inputs:new Map(),errors:new Map()};
let busy=false,writes=[];
const editor=window.LemrixInlineEditor({read:()=>model,busy:()=>busy,toggleRemoval(){},write(item,path,raw,value,message){writes.push({path,raw,value,message});model.inputs.set(path,raw);model.row[path]=value;}});
const fields=editor.browseFields(model.row);body.append(fields);
const select=fields.querySelector('[data-shop-field="category"]');
assert.equal(select.attributes['aria-label'],'Shop section');assert.equal(select.value,'Singles');
const move=fields.querySelector('.section-move');assert.equal(move.hidden,false);move.onclick();
assert.equal(model.row.category,'Slabs');assert.equal(select.value,'Slabs');assert.equal(move.hidden,true);
assert.match(fields.querySelector('.shop-section-help').textContent,/Slabs after you save changes/);
for(const k of ['image','backImage','quantity','cents','revision'])assert.equal(model.row[k],original[k]);
assert.deepEqual(model.row.card,original.card);assert.equal(model.original.category,'Singles');
select.value='Accessories';select.dispatchEvent(new ctx.Event('change'));
assert.equal(model.row.category,'Accessories','An intentional section selection stays available');
assert.equal(move.hidden,false);move.onclick();assert.equal(model.row.category,'Slabs');
const review=fields.querySelector('.listing-grade-review');assert.equal(review.hidden,false);assert.match(review.querySelector('p').textContent,/PSA 10.*PSA 7/);
review.querySelector('button').onclick();assert.equal(model.row.name,'Mew ex 120/124 psa 7');assert.equal(review.hidden,true);
assert.equal(fields.querySelector('[data-shop-field="name"]').value,'Mew ex 120/124 psa 7');
busy=true;const prior=writes.length;move.onclick();review.querySelector('button').onclick();assert.equal(writes.length,prior);
console.log('Verified shop section move staging, revision/price/photo preservation, grade correction display, and busy guards.');
