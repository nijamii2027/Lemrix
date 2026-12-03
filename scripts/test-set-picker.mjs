import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Exercise the real staff picker through its visible controls. The fixture
// deliberately has reference sets that no shop listing has ever stocked.
let document;
const camel = value => value.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
class Element {
  constructor(tag) {
    this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null;
    this.dataset = {}; this.attributes = {}; this.listeners = {}; this.observers = [];
    this._value = ''; this._text = ''; this._disabled = false; this.open = false;
  }
  get textContent() { return this._text + this.children.map(child => typeof child === 'string' ? child : child.textContent).join(''); }
  set textContent(value) { this._text = String(value); this.replaceChildren(); }
  get value() { return this._value; }
  set value(value) { this._value = this.tagName === 'SELECT' && !this.children.some(option => option.value === String(value)) ? '' : String(value); }
  get disabled() { return this._disabled; }
  set disabled(value) { this._disabled = Boolean(value); this.observers.forEach(callback => callback()); }
  get isConnected() { return this === document.body || Boolean(this.parentNode?.isConnected); }
  get form() { return this.parentNode?.tagName === 'FORM' ? this.parentNode : this.parentNode?.form || null; }
  append(...children) {
    for (const child of children) {
      if (child instanceof Element) { child.remove(); child.parentNode = this; }
      this.children.push(child);
    }
  }
  replaceChildren(...children) { for (const child of this.children) if (child instanceof Element) child.parentNode = null; this.children = []; this.append(...children); }
  remove() { if (this.parentNode) { this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); this.parentNode = null; } }
  before(node) { const parent = this.parentNode, index = parent.children.indexOf(this); node.remove(); node.parentNode = parent; parent.children.splice(index, 0, node); }
  setAttribute(name, value) { this.attributes[name] = String(value); if (name.startsWith('data-')) this.dataset[camel(name.slice(5))] = String(value); }
  setCustomValidity(message) { this.validityMessage = message; }
  reportValidity() {}
  focus() { document.activeElement = this; }
  matches(selector) {
    const tag = selector.split('[')[0];
    if (tag.startsWith('.') && !String(this.className || '').split(' ').includes(tag.slice(1))) return false;
    if (tag.startsWith('#') && this.id !== tag.slice(1)) return false;
    if (tag && !['.', '#'].includes(tag[0]) && this.tagName !== tag.toUpperCase()) return false;
    for (const [, name, value] of selector.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)) {
      const actual = name.startsWith('data-') ? this.dataset[camel(name.slice(5))] : this.attributes[name] ?? this[name];
      if (value === undefined ? actual === undefined : actual !== value) return false;
    }
    return true;
  }
  querySelectorAll(selector) { return this.children.filter(child => child instanceof Element).flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  addEventListener(name, callback) { (this.listeners[name] ||= []).push(callback); }
  dispatchEvent(event) { event.target ||= this; for (const callback of this.listeners[event.type] || []) { callback(event); if (event.stopped) break; } }
  showModal() { this.open = true; }
  close() { this.open = false; this.dispatchEvent(new TestEvent('close')); }
}
class TestEvent {
  constructor(type, options = {}) { this.type = type; Object.assign(this, options); }
  preventDefault() { this.prevented = true; }
  stopImmediatePropagation() { this.stopped = true; }
}
document = {body:new Element('body'), activeElement:null, createElement:tag => new Element(tag),
  querySelectorAll:selector => document.body.querySelectorAll(selector), querySelector:selector => document.body.querySelector(selector),
  getElementById:id => document.body.querySelector('#' + id)};
const node = (tag, parent, attrs = {}) => { const result = new Element(tag); Object.assign(result, attrs); parent?.append(result); return result; };
const customDialog = node('dialog', document.body, {id:'add-choice'}), customForm = node('form', customDialog);
node('h2', customDialog); const customInput = node('input', customForm);
customForm.elements = {choice:customInput}; node('p', customForm).setAttribute('role', 'status');
node('button', customDialog).setAttribute('data-cancel', ''); node('button', customForm).setAttribute('type', 'submit');
const directory = [
  {name:'Old Set', series:'Original Era', language:'English', id:'old', code:'OLD', year:2020},
  {name:'Lunar Festival', series:'New Era', language:'English', id:'lun1', code:'LUN', aliases:['Moon Collection'], year:2025},
  {name:'月の祭り', series:'Japanese Era', language:'Japanese', id:'ja-lun', code:'M1', aliases:['Moon Festival'], year:2025},
  {name:'Pokémon Celebration', series:'Special', language:'English', id:'celebrate', code:'C25', year:2021}
];
let posts = [];
const window = {LemrixSets:directory};
const context = {window, document, products:[{card:{set:'Old Set'}}], CSS:{escape:value => value}, Event:TestEvent, queueMicrotask,
  MutationObserver:class { constructor(callback) { this.callback = callback; } observe(element) { element.observers.push(this.callback); } },
  Option:class extends Element { constructor(text, value) { super('option'); this.textContent = text; this.value = value; } },
  fetch:async (url, options) => { if (!options.method) return {ok:false}; const body = JSON.parse(options.body); posts.push(body); return {ok:true, json:async () => ({[body.field]:[body.value]})}; }};
vm.runInNewContext(readFileSync(new URL('../dist/shop/taxonomy.js', import.meta.url), 'utf8'), context);
const taxonomy = window.LemrixTaxonomy;
const form = node('form', document.body), fields = new Map(); form.elements = {namedItem:name => fields.get(name)};
for (const name of ['set', 'series', 'language']) {
  const select = node('select', form); fields.set(name, select); taxonomy.attach(select, name, name === 'language' ? 'English' : '');
}
const set = fields.get('set'), series = fields.get('series'), language = fields.get('language');
const searchButton = select => select.parentNode.querySelector('.set-search-button');
assert.ok(searchButton(set), 'Set controls have an immediately visible search button');
assert.ok(!set.children.some(option => option.value === 'Lunar Festival'), 'Unstocked reference sets are kept out of the compact select');
let writes = 0; set.addEventListener('change', () => writes++);
const open = select => { searchButton(select).onclick(); return document.getElementById('staff-set-search'); };
const query = (dialog, text) => { const input = dialog.querySelector('input'); input.value = text; input.dispatchEvent(new TestEvent('input')); };
const results = dialog => dialog.querySelector('.set-picker-results').querySelectorAll('button');
let picker = open(set); query(picker, 'moon');
assert.equal(results(picker).length, 1, 'Search matches aliases and respects the listing language');
assert.match(results(picker)[0].textContent, /Lunar Festival.*English.*LUN/);
results(picker)[0].onclick();
assert.equal(set.value, 'Lunar Festival'); assert.equal(series.value, 'New Era'); assert.equal(language.value, 'English'); assert.equal(writes, 1);
assert.equal(picker.open, false); assert.equal(document.activeElement, searchButton(set));

taxonomy.selectValue(set, 'Old Set'); taxonomy.selectValue(series, 'Original Era');
picker = open(set); query(picker, 'LUN'); results(picker)[0].onclick();
assert.equal(series.value, 'New Era', 'Changing the set updates metadata belonging to the previous set');
taxonomy.selectValue(set, 'Old Set'); taxonomy.selectValue(series, 'Owner-written era'); taxonomy.selectValue(language, 'French');
series.dispatchEvent(new TestEvent('change')); language.dispatchEvent(new TestEvent('change'));
picker = open(set); query(picker, 'lun1'); results(picker)[0].onclick();
assert.equal(series.value, 'Owner-written era'); assert.equal(language.value, 'French', 'Manual metadata is preserved');
taxonomy.selectValue(language, ''); language.dispatchEvent(new TestEvent('change'));
picker = open(set); query(picker, 'lun1'); results(picker)[0].onclick();
assert.equal(language.value, '', 'An intentional manual clear is preserved');
taxonomy.selectValue(language, 'French'); language.dispatchEvent(new TestEvent('change'));
picker = open(set); query(picker, 'pokemon'); assert.equal(results(picker).length, 1, 'Search ignores accents');
query(picker, 'unknown'); assert.equal(results(picker).length, 0); assert.match(picker.querySelector('[role="status"]').textContent, /No matching sets/);
picker.querySelector('.set-picker-custom').onclick();
assert.equal(customDialog.open, true); assert.equal(customInput.value, 'unknown'); assert.equal(set.value, 'Lunar Festival');
await customForm.onsubmit(new TestEvent('submit'));
assert.equal(set.value, 'unknown'); assert.equal(posts.length, 1); assert.equal(posts[0].field, 'set');
assert.equal(series.value, 'Owner-written era'); assert.equal(language.value, 'French');

// Photo/default metadata can follow an explicitly selected language variant;
// a real owner change above is preserved instead.
taxonomy.attach(set, 'set', ''); taxonomy.attach(series, 'series', ''); taxonomy.attach(language, 'language', '');
taxonomy.selectValue(language, 'English'); taxonomy.selectValue(series, 'Suggested era');
picker = open(set); picker.querySelector('select').value = ''; query(picker, 'M1'); results(picker)[0].onclick();
assert.equal(set.value, '月の祭り'); assert.equal(language.value, 'Japanese'); assert.equal(series.value, 'Japanese Era');

// Inline detail controls are attached before their DOM subtree is mounted.
const detail = node('section'); const inline = new Map();
for (const [name, value] of [['set','Old Set'], ['series','Original Era'], ['language','English']]) {
  const select = node('select', detail); select.dataset.productId = 'card-a'; select.dataset.shopField = 'card.' + name;
  inline.set(name, select); taxonomy.attach(select, name, value);
}
document.body.append(detail); await Promise.resolve();
assert.ok(searchButton(inline.get('set')), 'Detached inline controls gain their search button after mounting');
let inlineWrites = [];
for (const [name, select] of inline) select.addEventListener('change', () => inlineWrites.push([name, select.value]));
picker = open(inline.get('set')); query(picker, 'lun1'); results(picker)[0].onclick();
assert.equal(inline.get('set').value, 'Lunar Festival'); assert.equal(inline.get('series').value, 'New Era');
assert.deepEqual(inlineWrites, [['series','New Era'], ['set','Lunar Festival']], 'Matching metadata changes dispatch normal inline staging events');
assert.equal(set.value, '月の祭り', 'Editing one listing does not affect another form');
inline.get('set').disabled = true; assert.equal(searchButton(inline.get('set')).disabled, true); open(inline.get('set')); assert.equal(picker.open, false);
inline.get('set').disabled = false; picker = open(inline.get('set')); query(picker, 'C25'); const pending = results(picker)[0]; detail.remove(); pending.onclick();
assert.equal(inline.get('set').value, 'Lunar Festival', 'A stale picker cannot edit a detached listing');

console.log('Verified staff set search by name, code and alias; compact current choices; new and inline listing selection; metadata preservation; custom sets; disabled and stale editor guards.');
