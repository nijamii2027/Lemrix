// Portable adaptation of the Lemrix carousel. One instance per page.
function mountLemrixCarousel(items,onActivate=item=>{if(item.href)location.href=item.href;}){
  const byId=id=>document.getElementById(id),gallery=byId('gallery');
  const galleryLayout=window.LemrixShowroomLayout.attach(gallery);
  const products=items;
  if(!products.length)return;
  let selectedId=products[0].id,pointerStart=null,ignoreClickUntil=0;
  const filteredProducts=()=>products;
  const getSelected=list=>list.find(item=>item.id===selectedId)||list[0];
  const detailHash=item=>item.href||'#';
  const itemFormat=item=>item.subtitle||'';
  const listingPrice=item=>item.price||'';
  const activate=item=>onActivate(item);
  function createImage(item){const image=new Image();image.src=item.image;image.alt='';image.decoding='async';image.draggable=false;return image;}
const slots = new Map();
function rebuildGallery() {
  gallery.replaceChildren();
  slots.clear();
}

function gallerySlot(item, index) {
  if (slots.has(item.id)) return slots.get(item.id);
  const slot = document.createElement('button');
  slot.type = 'button';
  slot.className = 'slot';
  slot.dataset.pos = '2';
  slot.dataset.item = item.id;
  slot.dataset.photo = item.image ? 'uploaded' : 'illustration';
  slot.style.setProperty('--delay', (-index * .69) + 's');
  if (item.category === 'Packs' && !item.image) {
    const pair = document.createElement('span');
    pair.className = 'object-pair';
    pair.append(createImage(item), createImage(item));
    slot.append(pair);
  } else {
    slot.append(createImage(item));
  }
  slot.addEventListener('click', () => {
    if (performance.now() < ignoreClickUntil) return;
    if (selectedId === item.id) activate(item);
    else selectProduct(item);
  });
  gallery.append(slot);
  slots.set(item.id,slot);
  return slot;
}

function selectProduct(item, list = filteredProducts()) {
  selectedId = item.id;
  const indices = new Map(list.map((p,i)=>[p.id,i]));
  const activeIndex = indices.get(item.id);
  // Only the current product and its immediate neighbours are visible.
  // Keep previously visited slots for the transition as they leave the stage.
  for (const offset of [0, -1, 1]) {
    const index = (activeIndex + offset + list.length) % list.length;
    gallerySlot(list[index], index);
  }
  for (const [id,slot] of slots) {
    const index = indices.get(id) ?? -1;
    if(slot.hidden !== (index < 0))slot.hidden = index < 0;
    if (index < 0) continue;
    const product = list[index];
    let distance = index - activeIndex;
    if (distance > list.length / 2) distance -= list.length;
    if (distance < -list.length / 2) distance += list.length;
    const place = Math.max(-2, Math.min(2, distance));
    const pos=String(place), inert=Math.abs(place)>1, tabIndex=place===0?0:-1;
    const label=(place === 0 ? 'View ' : 'Show ') + product.name;
    if(slot.dataset.pos!==pos)slot.dataset.pos=pos;
    if(slot.inert!==inert)slot.inert=inert;
    if(slot.tabIndex!==tabIndex)slot.tabIndex=tabIndex;
    if(slot.getAttribute('aria-label')!==label)slot.setAttribute('aria-label',label);
  }
  byId('featured-title').textContent = item.name;
  byId('featured-title').title = item.name;
  byId('featured-title').classList.toggle('long-title',item.name.length>36);
  byId('featured-format').textContent = itemFormat(item);
  byId('featured-price').textContent = listingPrice(item);
  byId('featured-detail').href = detailHash(item);
  byId('position').textContent = String(activeIndex + 1).padStart(2, '0') + ' / ' + String(list.length).padStart(2, '0');
  for (const id of ['prev', 'next']) byId(id).disabled = list.length < 2;
  galleryLayout.refresh();
}

function step(direction) {
  const list = filteredProducts();
  if (list.length < 2) return;
  const index = list.indexOf(getSelected(list));
  selectProduct(list[(index + direction + list.length) % list.length], list);
}


byId('prev').addEventListener('click', () => step(-1));
byId('next').addEventListener('click', () => step(1));
byId('showroom').addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.target.closest('input,textarea,select')) return;
  const arrows = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
  if (e.key in arrows) {
    e.preventDefault();
    step(arrows[e.key]);
  } else if (e.key === 'Home' || e.key === 'End') {
    const list = filteredProducts();
    if (list.length) {
      e.preventDefault();
      selectProduct(e.key === 'Home' ? list[0] : list[list.length - 1], list);
    }
  } else return;
  if (e.target?.closest('.slot')) slots.get(selectedId)?.focus({ preventScroll: true });
});
gallery.addEventListener('pointerdown', e => {
  if (!e.isPrimary || e.button !== 0) return;
  pointerStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
});
gallery.addEventListener('pointermove', e => {
  if (!pointerStart || pointerStart.id !== e.pointerId) return;
  if (Math.abs(e.clientX - pointerStart.x) > 12) gallery.classList.add('dragging');
});
function finishDrag(e) {
  if (!pointerStart || e.pointerId !== pointerStart.id) return;
  const dx = e.clientX - pointerStart.x;
  const dy = e.clientY - pointerStart.y;
  pointerStart = null;
  gallery.classList.remove('dragging');
  if (e.type === 'pointercancel' || Math.abs(dx) < 35 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
  ignoreClickUntil = performance.now() + 320;
  step(dx > 0 ? -1 : 1);
}
window.addEventListener('pointerup', finishDrag);
window.addEventListener('pointercancel', finishDrag);
// Trackpad momentum can continue long after the finger leaves the surface. Count one
// item per gesture, while discrete mouse-wheel detents can repeat at a readable cadence.
let wheelLast = -Infinity, wheelMove = -Infinity, wheelTotal = 0;
let wheelSign = 0, wheelLatched = false, wheelMagnitude = 0;
byId('showroom').addEventListener('wheel', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || byId('next').disabled) return;
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
  const dx = e.deltaX * unit, dy = e.deltaY * unit;
  const horizontal = Math.abs(dx) > Math.abs(dy);
  if (!horizontal && document.documentElement.scrollHeight > innerHeight + 8 && !gallery.contains(e.target)) return;

  const delta = horizontal ? dx : dy;
  const size = Math.abs(delta);
  if (size < .35) return;
  if (e.cancelable) e.preventDefault();
  const now = performance.now();
  const gap = now - wheelLast;
  const sign = Math.sign(delta);
  const discrete = e.deltaMode !== 0 || (Number.isInteger(delta) && size >= 48 && gap >= 45);
  const renewed = size > 8 && size > wheelMagnitude * 2.7 && now - wheelMove > 180;
  if (gap > 135 || sign !== wheelSign || renewed || (discrete && now - wheelMove >= 150)) {
    wheelTotal = 0;
    wheelLatched = false;
  }
  wheelLast = now;
  wheelSign = sign;
  wheelMagnitude = size;
  if (wheelLatched) return;
  wheelTotal += size;
  if (wheelTotal < (e.deltaMode === 1 ? 28 : 42)) return;
  wheelMove = now;
  wheelLatched = true;
  step(sign);
}, { passive: false });


  byId('featured-detail').addEventListener('click',event=>{event.preventDefault();activate(getSelected(products));});
  selectProduct(products[0]);
  return {select:id=>{const item=products.find(p=>p.id===id);if(item)selectProduct(item);},next:()=>step(1),previous:()=>step(-1)};
}
