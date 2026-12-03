import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const [html, stateSource, collectionSource] = await Promise.all([
  read('dist/shop/index.html'), read('dist/shop/catalogue-state.js'), read('dist/shop/collection.js')
]);

// A minimal DOM with real select value semantics and bubbling change events.
// The form controls/options come from the actual shop markup, while the actual
// collection script supplies all filtering, routing and synchronization logic.
class Node {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase(); this.children = []; this.listeners = new Map();
    this.dataset = {}; this.hidden = false; this.disabled = false; this.textContent = '';
  }
  get firstElementChild() { return this.children[0] || null; }
  append(...nodes) { for (const node of nodes) { node.parentNode = this; this.children.push(node); } }
  replaceChildren(...nodes) { this.children.forEach(node => { node.parentNode = null; }); this.children = []; this.append(...nodes); }
  remove() {
    if (!this.parentNode) return;
    const parent = this.parentNode;
    parent.children = parent.children.filter(node => node !== this); this.parentNode = null;
  }
  addEventListener(type, listener) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push(listener); }
  dispatchEvent(event) {
    event.target ||= this;
    for (const listener of this.listeners.get(event.type) || []) listener(event);
    if (event.bubbles && this.parentNode) this.parentNode.dispatchEvent(event);
    return !event.defaultPrevented;
  }
  querySelectorAll(selector) {
    return this.children.filter(node => selector === '[data-custom-language]' ? Object.hasOwn(node.dataset, 'customLanguage') : node.tagName === selector.toUpperCase());
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}
class Option extends Node {
  constructor(text, value = text) { super('option'); this.textContent = String(text); this.value = String(value); }
}
class Select extends Node {
  constructor() { super('select'); this.selected = null; }
  get options() { return this.children; }
  get value() { return this.children.includes(this.selected) ? this.selected.value : ''; }
  set value(value) { this.selected = this.children.find(option => option.value === String(value)) || null; }
  append(...nodes) { super.append(...nodes); if (!this.selected) this.selected = this.children[0] || null; }
  replaceChildren(...nodes) { this.selected = null; super.replaceChildren(...nodes); }
  add(option) { this.append(option); }
}
class DOMEvent {
  constructor(type, options = {}) { this.type = type; this.bubbles = Boolean(options.bubbles); this.defaultPrevented = false; }
  preventDefault() { this.defaultPrevented = true; }
}
const form = new Node('form'); form.elements = {};
const formMarkup = html.match(/<form id="catalogue-tools"[\s\S]*?<\/form>/)?.[0];
assert.ok(formMarkup, 'The catalogue form exists');
for (const [, name, inner] of formMarkup.matchAll(/<select\b[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
  const select = new Select(); select.name = name;
  for (const [, attributes, text] of inner.matchAll(/<option\b([^>]*)>([^<]*)<\/option>/g)) {
    const explicitValue = attributes.match(/\bvalue="([^"]*)"/);
    select.add(new Option(text, explicitValue ? explicitValue[1] : text));
  }
  form.elements[name] = select; form.append(select);
}
assert.deepEqual(Object.keys(form.elements), ['type','language','set','sort'], 'Browse sets is beside Sort in the actual form');
const stock = new Node('input'); stock.checked = false; stock.name = 'stock';
form.elements.stock = stock; form.append(stock);
const applied = new Node(); applied.append(new Node('span'), new Node('button'));
const faces = new Node();
const ids = new Map([['catalogue-tools', form], ['applied-set', applied], ['photo-faces', faces]]);
const head = new Node('head');
const document = {
  currentScript:{src:'https://shop.example/shop/collection.js'}, head,
  getElementById:id => ids.get(id) || null,
  createElement:tag => new Node(tag), querySelectorAll:() => []
};
const listing = (id, overrides = {}) => ({
  id, name:id, category:'Slabs', quantity:1, canBuy:true, cents:500,
  createdAt:'2026-12-01T12:00:00.000Z',
  card:{set:'Fusion Strike', series:'Sword & Shield', language:'English', productType:'slab'}, ...overrides
});
const old = listing('old');
const newest = listing('newest', {cents:900, createdAt:'2026-12-03T12:00:00.000Z'});
const silver = listing('silver', {cents:100, createdAt:'2026-12-02T12:00:00.000Z', card:{...old.card, set:'Silver Tempest', language:'Japanese'}});
const variant = listing('variant', {card:{...old.card, set:'  Ｆｕｓｉｏｎ   Strike '}});
const products = [old, newest, silver, variant,
  listing('empty', {quantity:0, card:{...old.card, set:'Unstocked Set'}}),
  listing('held', {reserved:true, card:{...old.card, set:'Held Set'}})
];
const location = {hash:'#catalogue'};
const context = {document, location, products, Option, URL, URLSearchParams, Event:DOMEvent,
  LemrixSets:[{name:'Reference-only Set', language:'English'}]};
context.window = context;
runInNewContext(stateSource + '\n' + collectionSource, context);
const collection = context.LemrixCollection, fields = form.elements;
const values = select => select.options.map(option => option.value);
const change = control => control.dispatchEvent(new DOMEvent('change', {bubbles:true}));
const query = () => new URLSearchParams(location.hash.includes('?') ? location.hash.split('?')[1] : location.hash.slice(1));
const idsOf = rows => Array.from(rows, item => item.id);

collection.sync();
assert.deepEqual(values(fields.set), ['', 'Fusion Strike', 'Silver Tempest']);
assert.equal(fields.set.disabled, false);
assert.equal(applied.hidden, true);
assert.equal(head.children.length, 0, 'Shopper filters do not load the full staff set directory');
fields.type.value = 'slab'; fields.language.value = 'English'; fields.sort.value = 'high';
fields.stock.checked = true; fields.set.value = 'Fusion Strike';
change(fields.set);
assert.equal(query().get('type'), 'slab'); assert.equal(query().get('language'), 'English');
assert.equal(query().get('sort'), 'high'); assert.equal(query().get('set'), 'Fusion Strike');
assert.equal(query().get('stock'), '1'); assert.equal(query().has('catalogue'), false);
assert.deepEqual(idsOf(collection.apply(products)), ['newest', 'old', 'variant'], 'Selecting a stocked set combines filters and accepts normalized names');
collection.sync();
assert.equal(applied.firstElementChild.textContent, 'Fusion Strike');
fields.sort.value = 'low'; change(fields.sort);
assert.equal(query().get('set'), 'Fusion Strike');
assert.deepEqual(idsOf(collection.apply(products)), ['old', 'variant', 'newest']);

location.hash = '#collection/recently-added?set=Astral+Radiance&era=Sword+%26+Shield&type=slab';
collection.sync({recent:true});
assert.equal(fields.set.value, '');
assert.equal(values(fields.set).includes('Astral Radiance'), false, 'An unknown linked set does not enter the stocked options');
assert.equal(applied.hidden, false); assert.match(applied.firstElementChild.textContent, /Astral Radiance.*Not currently in stock/);
fields.language.value = 'Japanese'; change(fields.language);
assert.ok(location.hash.startsWith('#collection/recently-added?'));
assert.equal(query().get('set'), 'Astral Radiance'); assert.equal(query().get('era'), 'Sword & Shield');
assert.equal(query().get('language'), 'Japanese'); assert.equal(query().get('sort'), 'new');
assert.deepEqual(idsOf(collection.apply(products, {recent:true})), [], 'Changing another filter does not silently clear an unavailable set');
applied.querySelector('button').onclick();
assert.equal(query().has('set'), false); assert.equal(query().has('era'), false);
assert.equal(query().get('language'), 'Japanese'); assert.equal(query().get('type'), 'slab');
collection.sync({recent:true}); assert.equal(applied.hidden, true); assert.equal(collection.selectedSet(), null);

location.hash = '#set=Silver+Tempest'; collection.sync();
assert.equal(fields.set.value, 'Silver Tempest');
silver.quantity = 0; collection.sync();
assert.deepEqual(values(fields.set), ['', 'Fusion Strike'], 'Stock refresh removes sold-out sets from the menu');
assert.equal(fields.set.value, ''); assert.match(applied.firstElementChild.textContent, /Silver Tempest.*Not currently in stock/);
fields.sort.value = 'new'; change(fields.sort);
assert.equal(query().get('set'), 'Silver Tempest', 'A previously selected sold-out set remains an explicit filter');
applied.querySelector('button').onclick(); assert.equal(query().has('set'), false);
silver.quantity = 1; collection.sync();
assert.deepEqual(values(fields.set), ['', 'Fusion Strike', 'Silver Tempest']);

const quantities = products.map(item => item.quantity);
products.forEach(item => { item.quantity = 0; }); collection.sync();
assert.equal(fields.set.disabled, true); assert.deepEqual(values(fields.set), ['']);
products.forEach((item, index) => { item.quantity = quantities[index]; }); collection.sync();
assert.equal(fields.set.disabled, false);

location.hash = '#collection/recently-added'; collection.sync({recent:true});
assert.equal(fields.sort.value, 'new', 'Recently added displays Newest first by default');
assert.deepEqual(idsOf(collection.apply([old, silver, newest], {recent:true})), ['newest','silver','old']);
fields.sort.value = 'low'; change(fields.sort); collection.sync({recent:true});
assert.equal(fields.sort.value, 'low');
assert.deepEqual(idsOf(collection.apply([old, silver, newest], {recent:true})), ['silver','old','newest'], 'An explicit shopper sort overrides the recent default');

for (const route of ['#catalogue','#showroom','#catalogue?language=English','#view=showroom&category=Slabs']) {
  location.hash = route; collection.sync(); fields.sort.value = 'new'; change(fields.sort);
  assert.equal(query().get('sort'), 'new');
  for (const obsolete of ['catalogue','showroom','view']) assert.equal(query().has(obsolete), false, 'Legacy route names are never serialized as filters');
  if (route.includes('language')) assert.equal(query().get('language'), 'English');
  if (route.includes('category')) assert.equal(query().get('category'), 'Slabs');
}
const submit = new DOMEvent('submit'); form.dispatchEvent(submit);
assert.equal(submit.defaultPrevented, true, 'Submitting a filter form cannot reload the shop');
assert.equal(head.children.length, 0);

console.log('Verified real collection filter events, stocked-set refresh, stale selections, recent sorting, clear controls and clean legacy routes.');
