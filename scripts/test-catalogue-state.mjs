import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const state = runInNewContext(await read('dist/shop/catalogue-state.js') + '\nLemrixCatalogueState');
const now = Date.parse('2026-12-03T12:00:00.000Z');
const at = age => ({createdAt:new Date(now - age).toISOString()});
assert.equal(state.RECENT_DAYS, 7);
assert.equal(state.RECENT_MS, 604800000);
assert.equal(state.isRecent(at(0), now), true, 'A just-created listing is recent');
assert.equal(state.isRecent(at(state.RECENT_MS - 1), now), true, 'The badge lasts until the seven-day boundary');
assert.equal(state.isRecent(at(state.RECENT_MS), now), false, 'Exactly seven days old expires');
assert.equal(state.isRecent(at(state.RECENT_MS + 1), now), false);
assert.equal(state.isRecent(at(-1), now), false, 'Future dates do not acquire a badge');
for (const createdAt of [undefined, null, '', 'unknown', '0', 0, now, '2026-02-30T00:00:00Z', '2026-13-01T00:00:00Z', '2026-12-03T99:00:00Z']) {
  assert.equal(state.isRecent({createdAt, updatedAt:new Date(now).toISOString(), collection:'recently-added'}, now), false);
}
assert.equal(state.isRecent({...at(state.RECENT_MS + 1), updatedAt:new Date(now).toISOString(), collection:'recently-added'}, now), false, 'Editing or assigning a collection never resets listing age');
assert.equal(state.isRecent({...at(1), collection:''}, now), true, 'New listings do not need a manual collection tag');
assert.equal(state.isRecent(at(1), NaN), false);

const dated = [
  {id:'missing'},
  {id:'older', createdAt:'2026-12-03T15:00:00+10:00'},
  {id:'newer', createdAt:'2026-12-03T06:00:00.000Z'},
  {id:'invalid', createdAt:'yesterday'},
  {id:'equal-b', createdAt:'2026-12-03T06:00:00+00:00'},
  {id:'equal-a', createdAt:'2026-12-03T06:00:00Z'}
];
assert.deepEqual(dated.toSorted(state.newestFirst).map(item => item.id), ['equal-a','equal-b','newer','older','invalid','missing'], 'Sort compares timestamps across offsets; invalid dates fall last, ties are stable');

const stock = {id:'stock', quantity:2, canBuy:true, card:{set:'Fusion Strike'}};
assert.equal(state.stockCount(stock), 2);
for (const change of [{archived:true}, {reserved:true}, {collection:'pre-orders'}, {quantity:0}, {quantity:-1}, {quantity:null}, {quantity:1.5}, {quantity:'2'}, {quantity:Number.MAX_SAFE_INTEGER + 1}]) {
  assert.equal(state.stockCount({...stock, ...change}), 0);
}
assert.equal(state.stockCount({...stock, copies:[{sold:true},{reserved:true}]}), 0);
assert.equal(state.stockCount({...stock, checkoutMode:'off', canBuy:false}), 2, 'Disabled checkout does not turn physical stock into sold-out stock');
assert.equal(state.stockCount({...stock, checkoutMode:'off', canBuy:false, copies:[{canBuy:false},{canBuy:false}]}), 2);
assert.equal(state.stockCount({...stock, copies:[{canBuy:false,reserved:true},{canBuy:true}]}), 1);
assert.equal(state.stockCount({...stock, quantity:1, copies:[{},{}]}), 1, 'Copies never inflate the stock count');
assert.equal(state.stockCount({...stock, copies:[]}), 0);
assert.equal(state.stockCount({...stock, copies:{}}), 0);
const variants = [
  stock,
  {...stock, card:{set:'  fusion   strike  '}},
  {...stock, card:{set:'Ｆｕｓｉｏｎ Strike'}},
  {...stock, card:{set:'Silver Tempest'}},
  {...stock, quantity:0, card:{set:'Unstocked Set'}},
  {...stock, reserved:true, card:{set:'Held Set'}},
  {...stock, archived:true, card:{set:'Removed Set'}},
  {...stock, collection:'pre-orders', card:{set:'Upcoming Set'}},
  {...stock, copies:[{sold:true}], card:{set:'Sold Set'}},
  {...stock, checkoutMode:'off', canBuy:false, card:{set:'Temporal Forces'}},
  {...stock, card:{set:''}},
  {...stock, card:{}}
];
const before = JSON.stringify(variants);
assert.deepEqual(Array.from(state.stockedSetNames(variants)), ['Fusion Strike','Silver Tempest','Temporal Forces']);
assert.equal(JSON.stringify(variants), before, 'Building filter options does not rewrite inventory');
assert.deepEqual(Array.from(state.stockedSetNames([])), []);

// The live editor uses this exact save function. Exercise it with in-memory
// inventory only, proving request fields cannot overwrite the creation date.
class FixedDate extends Date {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
}
const backend = runInNewContext(
  await read('dist/shop/listing-name.js') + '\n' + (await read('worker/inventory.mjs')).replace(/^export /gm, '') + '\n({applyListing})',
  {TextEncoder, TextDecoder, Headers, Date:FixedDate}
);
const environment = {BUCKET:{head:async () => ({size:1024}), get:async () => null}};
const fixture = {
  id:'a'.repeat(32), name:'Booster pack', description:'A sealed pack', category:'Packs',
  revision:0, quantity:2, cents:500, image:'/media/' + 'b'.repeat(32),
  createdAt:'2026-10-01T00:00:00.000Z'
};
const items = [structuredClone(fixture)];
await backend.applyListing(items, {...fixture, name:'Updated booster pack', prices:[500], createdAt:new Date(now).toISOString()}, environment);
assert.equal(items[0].createdAt, fixture.createdAt, 'A staff edit preserves the original timestamp even when a newer one is submitted');
assert.equal(items[0].revision, 1);
assert.equal(state.isRecent(items[0], now), false);
const legacy = {...fixture, id:'c'.repeat(32)};
delete legacy.createdAt;
items.push(legacy);
await backend.applyListing(items, {...legacy, prices:[500], createdAt:new Date(now).toISOString()}, environment);
assert.equal(items[1].createdAt, undefined, 'Editing a legacy listing must not fabricate a recent creation date');
await backend.applyListing(items, {...fixture, id:'d'.repeat(32), create:true, prices:[500], createdAt:'2000-01-01T00:00:00Z'}, environment);
assert.equal(items[2].createdAt, new Date(now).toISOString(), 'The server stamps a new listing itself');
assert.equal(state.isRecent(items[2], now), true);

console.log('Verified seven-day recency boundaries, numeric date sorting, stocked-set filters and immutable server listing creation dates.');
