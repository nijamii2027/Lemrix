import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import app from '../dist/server/index.js';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const source = await read('dist/shop/listing-name.js');
const browser = {};
runInNewContext(source, browser);
const card = {productType:'slab', grader:'PSA', grade:'7', certificate:'133160762'};
const corrected = 'Mew ex 120/124 psa 7';
assert.equal(browser.LemrixListingName({name:'Mew ex 120/124 psa 10', card}), corrected);
assert.equal(browser.LemrixListingName({name:'Mew (PSA grade 10)  ', card}), 'Mew (PSA grade 7)  ');
assert.equal(browser.LemrixListingName({name:'Mew PSA 9', card:{...card, grade:'9.5'}}), 'Mew PSA 9.5');
assert.equal(browser.LemrixListingName({name:'Mew psa 7.0', card}), 'Mew psa 7.0', 'Case and equivalent grade formatting are kept');
assert.match(browser.LemrixListingGradeConflict('Mew PSA 10', card), /PSA 10.*PSA 7/);
assert.equal(browser.LemrixListingGradeConflict('Mew psa 7', card), '');
for (const name of [
  'Mew EX · Dragons Exalted',
  'Mew PSA 10 candidate',
  'Mew PSA 10 / PSA 9',
  'Mew CGC 10 · PSA 10',
  'Mew BGS 10',
  'Mew PSA 100',
  'Mew PSA 10/124',
  'Mew PSA 10.5',
  'Mew PSA Authentic'
]) assert.equal(browser.LemrixListingName({name, card}), name, 'Ambiguous and unrelated title text is not rewritten');
for (const unsupported of [{}, {grader:'PSA', grade:'Authentic'}, {grader:'PSA', grade:'11'}, {grader:'Custom', grade:'7'}]) {
  assert.equal(browser.LemrixListingName({name:'Mew PSA 10', card:unsupported}), 'Mew PSA 10');
}

const fixture = {
  id:'1'.repeat(32), name:'Mew ex 120/124 psa 10', description:'Mew', category:'Slabs',
  format:'Graded card', collection:'recently-added', revision:0, quantity:1, cents:205000,
  image:'/media/' + '2'.repeat(32), backImage:'/media/' + '3'.repeat(32), card
};
const snapshot = JSON.stringify(fixture);
const environment = {SQUARE_ACCESS_TOKEN:'fixture', SQUARE_LOCATION_ID:'fixture', SQUARE_WEBHOOK_SIGNATURE_KEY:'fixture', SQUARE_SHIPPING_CENTS:'0',
  BUCKET:{get:async key => key === 'store/v1/catalogue.json' ? {json:async () => [fixture]} : null}};
const catalogue = await app.fetch(new Request('https://shop.example/shop/catalogue.js', {headers:{Accept:'application/json'}}), environment);
assert.equal(catalogue.status, 200);
const [published] = await catalogue.json();
assert.equal(published.name, corrected, 'Public catalogue fixes the existing mismatch immediately');
for (const key of ['id','revision','quantity','cents','image','backImage','card']) assert.deepEqual(published[key], fixture[key]);
assert.equal(JSON.stringify(fixture), snapshot, 'Reading the shop never rewrites stored inventory');

// Exercise the same functions used by checkout, offers and staff saves with
// in-memory fixtures only. No payment requests or real catalogue writes occur.
const workers = await Promise.all(['inventory','checkout','offers'].map(name => read('worker/' + name + '.mjs')));
const backend = runInNewContext(source + '\n' + workers.join('\n').replace(/^export /gm, '') + '\n({selectedListing,offerListing,applyListing})', {TextEncoder,TextDecoder,Headers});
const selection = backend.selectedListing([fixture], {itemId:fixture.id, copy:null, expectedCents:fixture.cents}, 'live');
assert.equal(selection.title, corrected, 'Square checkout names agree with the storefront');
const offer = backend.offerListing([fixture], fixture.id, null, environment);
assert.equal(offer.name, corrected, 'New offers agree with the storefront');
const items = [structuredClone(fixture)];
await backend.applyListing(items, {...fixture, prices:[fixture.cents]}, environment);
assert.equal(items[0].name, corrected, 'Future staff saves persist the synchronized title');
assert.equal(items[0].revision, fixture.revision + 1);
for (const key of ['id','quantity','cents','image','backImage']) assert.equal(items[0][key], fixture[key]);
assert.equal(JSON.stringify(fixture), snapshot, 'Original fixture remains unchanged');
console.log('Verified conservative grading suffixes, existing catalogue display, checkout/offer names and safe staff-save synchronization.');
