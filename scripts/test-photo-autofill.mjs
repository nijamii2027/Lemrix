import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const source=await readFile(new URL('../dist/shop/capture-desk.js',import.meta.url),'utf8');
class Control {
  constructor(){this.value='';this.textContent='';this.hidden=false;this.disabled=false;this.tagName='INPUT';this.maxLength=180;this.dataset={};this.options=[];this.listeners=new Map();this.attributes=new Map();}
  addEventListener(name,fn){if(!this.listeners.has(name))this.listeners.set(name,[]);this.listeners.get(name).push(fn);}
  dispatchEvent(event){for(const fn of this.listeners.get(event.type)||[])fn(event);return true;}
  setAttribute(name,value){this.attributes.set(name,value);}
  getAttribute(name){return this.attributes.get(name)||null;}
  removeAttribute(name){this.attributes.delete(name);}
  replaceChildren(...items){this.options=items;}
  querySelector(){return this.image;}
}
const controls=new Map(),fields=new Map();
const node=name=>{if(!controls.has(name))controls.set(name,new Control());return controls.get(name);};
const field=name=>{if(!fields.has(name))fields.set(name,new Control());return fields.get(name);};
for(const name of ['name','description','category','format','quantity','set','series','cardNumber','language','grader','grade','certificate','year','itemCondition','productType','price'])field(name);
field('name').maxLength=100;
field('productType').tagName='SELECT';field('productType').options=['card','slab','pack','box','accessory'].map(value=>({value}));
const thumbs=['front','back'].map(face=>{const element=new Control();element.dataset.capture=face;element.image=new Control();return element;});
const form=new Control();form.elements={namedItem:field};form.querySelectorAll=()=>thumbs;
const pending=[],timers=new Map();let now=0,timerID=0,dirty=0;
const flush=async()=>{for(let i=0;i<15;i++)await Promise.resolve();};
const advance=async ms=>{now+=ms;for(const [id,task] of [...timers])if(task.at<=now){timers.delete(id);task.fn();}await flush();};
const window={addEventListener(){},LemrixTaxonomy:{has:name=>['category','set','series','language','grader','itemCondition'].includes(name),attach(input,name,value){input.value=value|| (name==='category'?'Singles':'');},selectValue(input,value){input.value=value;}},
  LemrixPhoto:{async openPhoto(file){return {originalWidth:1222,originalHeight:2048,sourceWidth:1222,sourceHeight:2048,async proof(){return file;},forLabel(){return {width:1222,height:2048,source:file};},keepsOriginal(){return true;},release(){}};},mountCorrection(){return ()=>{};}},
  LemrixScan:{read(front,back,options){options?.onProgress('Reading the front photo…');return new Promise(resolve=>pending.push({front,back,resolve}));},cancel(){}}
};
runInNewContext(source,{window,document:{getElementById:node},navigator:{},URL:{createObjectURL:()=> 'blob:original',revokeObjectURL(){}},Option:class{constructor(text,value){this.text=text;this.value=value;}},
  CustomEvent:class{constructor(type,options){this.type=type;Object.assign(this,options);}},setTimeout:(fn,delay)=>{const id=++timerID;timers.set(id,{fn,at:now+delay});return id;},clearTimeout:id=>timers.delete(id)});
const desk=window.LemrixCapture(form);
const open=()=>{for(const input of fields.values())input.value='';field('productType').value='card';desk.open(null,()=>dirty++);};
const upload=async (name,face='front')=>{thumbs.find(button=>button.dataset.capture===face).onclick();node('desk-file').onchange({target:{files:[{name}],value:name}});await flush();};
const edit=(name,value)=>{field(name).value=value;field(name).dispatchEvent({type:'input'});};
const finish=async fields=>{pending.at(-1).resolve({fields,warning:''});await flush();};
const mew={name:'Mew ex',category:'Slabs',format:'Graded card',productType:'slab',cardNumber:'120/124',grader:'PSA',grade:'7',certificate:'133160762',language:'English',set:'Dragons Exalted',series:'Black & White',year:'2012'};

open();
assert.equal(node('read-label').hidden,false);
assert.equal(node('read-label').disabled,true);
assert.match(node('camera-start').textContent,/autofill/);
await upload('mew-front.png');await advance(450);
assert.equal(node('read-label').textContent,'Stop autofill');
assert.match(desk.validate(),/autofill/);
assert.match(node('capture-hint').textContent,/Reading the front/);
await finish({...mew,price:'1'});
assert.equal(field('category').value,'Slabs');
assert.equal(field('productType').value,'slab');
assert.equal(field('name').value,'Mew ex 120/124 PSA 7');
assert.equal(field('description').value,'Mew ex 120/124 · Dragons Exalted.');
assert.equal(field('price').value,'','Recognition must never invent a selling price');
assert.match(node('photo-quality').textContent,/Original photo preserved · 1222 × 2048/);
assert.match(node('capture-hint').textContent,/Autofilled/);

edit('name','Owner-written title');edit('description','Owner-written description');edit('grade','9');edit('language','');
node('read-label').onclick();await flush();
await finish(mew);
assert.equal(field('name').value,'Owner-written title');
assert.equal(field('description').value,'Owner-written description');
assert.equal(field('grade').value,'9');
assert.equal(field('language').value,'','An intentional clear must survive a scan');
assert.match(node('capture-hint').textContent,/typed details were kept/);
edit('description','');

node('read-label').onclick();await flush();
const stale=pending.at(-1);
await upload('different-front.png');
assert.equal(field('certificate').value,'','A replacement front must not retain an old automatically read certificate');
assert.equal(field('name').value,'Owner-written title');
assert.equal(field('description').value,'','A deliberately cleared description stays cleared on replacement');
assert.equal(field('grade').value,'9');
assert.equal(field('description').value,'','A deliberately cleared description stays cleared after autofill');
await advance(450);
stale.resolve({fields:{...mew,certificate:'999999999'},warning:''});await flush();
assert.equal(field('certificate').value,'','A stale result must not fill a replacement photo');
await finish({...mew,name:'Celebi V',cardNumber:'245/264',certificate:'104539273',grade:'10'});
assert.equal(field('certificate').value,'104539273');
assert.equal(field('grade').value,'9');

node('read-label').onclick();await flush();
const closed=pending.at(-1);
desk.reset();open();
closed.resolve({fields:mew,warning:''});await flush();
assert.equal(field('name').value,'','A scan from a closed editor must not fill the next product');
assert.equal(field('category').value,'Singles');

await upload('description-front.png');await advance(450);await finish(mew);
assert.equal(field('description').value,'Mew ex 120/124 · Dragons Exalted.');
await upload('replacement-description-front.png');
assert.equal(field('description').value,'','Replacing a front discards its old automatically written description');
desk.reset();open();

await upload('new-front.png');await advance(450);
const cancelled=pending.at(-1);
node('read-label').onclick();
assert.match(node('capture-hint').textContent,/Autofill stopped/);
cancelled.resolve({fields:mew,warning:''});await flush();
assert.equal(field('name').value,'');
assert.ok(!desk.validate().includes('autofill'));
assert.ok(dirty>0);

const scanSource=await readFile(new URL('../dist/shop/scan-reader.js',import.meta.url),'utf8');
const readerWindow={addEventListener(){},LemrixSets:[{name:'Dragons Exalted',series:'Black & White',language:'English'}]};
runInNewContext(scanSource,{window:readerWindow,document:{currentScript:{src:'https://shop.example/shop/scan-reader.js'}},URL});
const result=readerWindow.LemrixScan.parseText('2012 POKEMON B & W\nFA/MEW EX #120\nDRAGONS EXALTED\nPSA\nNM 7\n133160762','',{redLabel:true,grade:'7'});
assert.equal(result.fields.category,'Slabs');
assert.equal(result.fields.productType,'slab');
assert.equal(result.fields.grade,'7');
assert.equal(result.fields.certificate,'133160762');
assert.equal(readerWindow.LemrixScan.parseText('PSA\nNM 7\n133160762').fields.grade,'7','A PSA NM label must not depend on the separate digit crop');
const gradeDisagreement=readerWindow.LemrixScan.parseText('PSA 10\n123456789','',{grade:'7',redLabel:true});
assert.equal(gradeDisagreement.fields.grade,undefined);
assert.match(gradeDisagreement.warning,/grade readings disagree/);
const disagreement=readerWindow.LemrixScan.parseText('PSA 10\n123456789','987654321',{qrCertificate:'987654321'});
assert.equal(disagreement.fields.certificate,undefined);
assert.match(disagreement.warning,/disagree/);
console.log('Verified photo autofill, original-photo preservation, manual edits and clears, replacement and closed-editor races, cancellation, grade parsing and certificate disagreement.');
