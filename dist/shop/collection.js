// Keep visitor first paint independent of staff tools and the full set directory.
const loadShopScript = (() => {
  const base = document.currentScript.src;
  const loading = new Map();
  return function load(file) {
    if (!loading.has(file)) {
      const script = document.createElement('script');
      script.src = new URL(file, base).href;
      const ready = new Promise((resolve, reject) => {
        script.onload = resolve;
        script.onerror = () => {
          loading.delete(file);
          script.remove();
          reject(new Error('Could not load shop tools. Please try again.'));
        };
      });
      loading.set(file, ready);
      document.head.append(script);
    }
    return loading.get(file);
  };
})();

// Shoppers only see sets with stock; the full set database loads in staff tools.
window.LemrixCollection=(()=>{
  const id=s=>document.getElementById(s);
  const form=id('catalogue-tools'),faces=id('photo-faces');
  const catalogue=window.LemrixCatalogueState;
  const norm=s=>String(s||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  const params=()=>{
    const hash=location.hash.slice(1);
    const query=hash.startsWith('collection/')||hash.startsWith('catalogue?')
      ? hash.split('?')[1]||'' : ['catalogue','showroom'].includes(hash)?'':hash;
    return new URLSearchParams(query);
  };
  const written=q=>{
    q.delete('view');
    q.delete('catalogue');
    q.delete('showroom');
    const base=location.hash.startsWith('#collection/')?location.hash.split('?')[0]:'';
    const query=q.toString();
    location.hash=base?(base+(query?'?'+query:'')):(query?'#'+query:'#catalogue');
  };
  const setValue=(q,k,v)=>v?q.set(k,v):q.delete(k);
  const stockCount=catalogue.stockCount;
  const kind=item=>item.card?.productType || (item.category==='Singles'?'card':item.category==='Slabs'?'slab':item.category==='Packs'?'pack':'accessory');
  const badge=item=>[item.card?.grader,item.card?.grade].filter(Boolean).join(' ');
  function amount(item) {
    if (!item.copies?.length) return item.cents;
    const available=item.copies.filter(copy=>copy.canBuy);
    const prices=(available.length?available:item.copies).map(copy=>copy.cents).filter(cents=>Number.isSafeInteger(cents) && cents>0);
    return prices.length?Math.min(...prices):0;
  }
  const eq=(a,b)=>norm(a)===norm(b);
  let current=null,front='',back='',side='front';
  function apply(items,{recent=false}={}){
    const q=params(),type=q.get('type'),lang=q.get('language'),set=q.get('set'),series=q.get('era'),sort=q.get('sort')||(recent?'new':'');
    const out=items.filter(item=>(!type||kind(item)===type)&&(!lang||eq(item.card?.language,lang))&&
      (!set||eq(item.card?.set,set))&&(!series||eq(item.card?.series,series))&&(!q.has('stock')||stockCount(item)>0));
    if(sort==='low'||sort==='high')out.sort((a,b)=>(amount(a)-amount(b))*(sort==='high'?-1:1));
    else if(sort==='name')out.sort((a,b)=>a.name.localeCompare(b.name));
    else if(sort==='new')out.sort(catalogue.newestFirst);
    return out;
  }
  const baseLanguages = new Set([...form.elements.language.options].map(option => norm(option.value)));
  let languageMenuKey;
  function syncLanguages() {
    const names = new Map();
    for (const item of products) {
      const name = item.card?.language, key = norm(name);
      if (key && !baseLanguages.has(key)) names.set(key, name);
    }
    const values = [...names.values()].sort((a,b) => a.localeCompare(b));
    const key = JSON.stringify(values);
    if (key === languageMenuKey) return;
    languageMenuKey = key;
    const select = form.elements.language;
    select.querySelectorAll('[data-custom-language]').forEach(option => option.remove());
    for (const value of values) {
      const option = new Option(value,value);
      option.dataset.customLanguage = '';
      select.add(option);
    }
  }
  let setMenuKey;
  function syncSets() {
    const values=catalogue.stockedSetNames(products),key=JSON.stringify(values);
    if(key===setMenuKey)return;
    setMenuKey=key;
    const select=form.elements.set;
    select.replaceChildren(new Option('All stocked sets',''),...values.map(name=>new Option(name,name)));
    select.disabled=!values.length;
  }
  function sync({recent=false}={}) {
    syncLanguages();
    syncSets();
    const q=params();
    for(const k of ['type','language'])form.elements[k].value=q.get(k)||'';
    form.elements.sort.options[0].disabled=recent;
    form.elements.sort.value=q.get('sort')||(recent?'new':'');
    const selected=q.get('set')||'',setSelect=form.elements.set;
    const matched=[...setSelect.options].find(option=>eq(option.value,selected));
    setSelect.value=matched?.value||'';
    form.elements.stock.checked=q.has('stock');
    const clear=id('applied-set');clear.hidden=!selected;
    clear.firstElementChild.textContent=selected+(selected&&!matched?' · Not currently in stock':'');
  }
  form.addEventListener('submit',event=>event.preventDefault());
  form.addEventListener('change',event=>{
    const q=params();
    for(const k of ['type','language','sort'])setValue(q,k,form.elements[k].value);
    if(event.target===form.elements.set){
      setValue(q,'set',form.elements.set.value);
      q.delete('era');
    }
    setValue(q,'stock',form.elements.stock.checked?'1':'');written(q);
  });
  id('applied-set').querySelector('button').onclick=()=>{const q=params();q.delete('set');q.delete('era');written(q);};
  function element(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;n.textContent=txt;return n;}
  for(const d of document.querySelectorAll('.collector-dialog')){
    d.querySelector('[data-close]').onclick=()=>d.close();
    d.addEventListener('click',e=>{if(e.target!==d)return;const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();});
  }
  function paintFace(){
    const src=side==='back'?back:front;
    for(const b of faces.children)b.setAttribute('aria-pressed',String(b.dataset.side===side));
    const img=id('detail-art');
    window.LemrixPhotoDisplay.setSource(img,src);
    img.alt=current.name+' · '+side;
    id('closeup').dataset.photo=src.startsWith('/media/')?'uploaded':'illustration';
    const zoom=id('closeup');zoom.setAttribute('aria-pressed','false');zoom.setAttribute('aria-label',window.shopEditor?.active?'Edit '+side+' photo':'Zoom '+side+' photo');
    zoom.style.removeProperty('--zoom-point');
  }
  function inspect(item,copyIndex=0){
    current=item;side='front';
    const copy=item.copies?.[copyIndex];
    front=copy?.photos?.front||item.image||'art/'+item.id+'.webp';
    back=copy?.photos?.back||(!copy||copyIndex===0?item.backImage:'');
    faces.hidden=!back;paintFace();
    const c=item.card||{},dl=id('card-facts'),nodes=[];
    for(const [label,value] of [['Set',c.set],['Era',c.series],['Number',c.cardNumber],['Language',c.language],['Year',c.year],['Grade',badge(item)],['Condition',c.itemCondition],['Certificate',c.certificate]]){
      if(!value)continue;
      const dt=element('dt','',label),dd=element('dd','',value);
      if(label==='Certificate' && eq(c.grader,'PSA') && /^\d{5,12}$/.test(value)){
        const link=element('a','',value+' · View PSA record');link.href='https://www.psacard.com/cert/'+value;link.target='_blank';link.rel='noopener';dd.replaceChildren(link);
      }
      nodes.push(dt,dd);
    }
    dl.replaceChildren(...nodes);dl.hidden=!nodes.length;
    id('card-facts-heading').hidden=!nodes.length;
  }
  for(const b of faces.children)b.onclick=()=>{
    side=b.dataset.side;paintFace();document.dispatchEvent(new CustomEvent('lemrix-photo-face',{detail:side}));
  };
  return {apply,sync,inspect,badge,stockCount,amount,photoFace:()=>side,selectedSet:()=>params().get('set')};
})();
