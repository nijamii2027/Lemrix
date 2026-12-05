window.LemrixCapture = function createDesk(form) {
  const id=s=>document.getElementById(s);
  const field=s=>form.elements.namedItem(s);
  const names=['set','series','cardNumber','language','grader','grade','certificate','year','itemCondition','productType'];
  const groups={card:'Singles',slab:'Slabs',pack:'Packs',box:'Packs',accessory:'Accessories'};
  const thumbs=[...form.querySelectorAll('[data-capture]')];
  const key=face=>copy+':'+face;
  const entries=new Map(), incoming=new Map(), suggested=new Map(), edited=new Set();
  const directory=()=>window.LemrixSets||[];
  let kindWasSet=false,categoryWasSet=false,cameraGeneration=0,correction,previewing=false,shutterBusy=false;
  let item,copy=0,side='front',epoch=0,scanEpoch=0,loading=0,stream,cleanup,changed,scanTimer,scanning=false,hasScanned=false;
  let candidates=[],candidateVersion=0,candidateCategory='Singles';
  function hideMatches(){candidates=[];id('scan-matches').hidden=true;id('scan-reference-image').hidden=true;id('scan-reference-image').removeAttribute('src');}
  function showReference(){const candidate=candidates[Number(id('scan-match-choice').value)];const image=id('scan-reference-image');image.hidden=!candidate?.image;if(candidate?.image)image.setAttribute('src',candidate.image);else image.removeAttribute('src');}
  function showMatches(list,version,category){hideMatches();if(!list?.length)return;candidates=list;candidateVersion=version;candidateCategory=category||'Singles';const select=id('scan-match-choice');select.replaceChildren(...list.map((c,i)=>new Option([c.name,c.number,c.set,c.language,c.year].filter(Boolean).join(' · '),String(i))));select.value='0';id('scan-matches').hidden=false;showReference();}
  function tell(value){id('capture-hint').textContent=value;}
  function paintScan(){
    const button=id('read-label');
    button.hidden=!!item;
    button.disabled=!scanning && (!entries.get(key('front'))?.prepared || incoming.size>0);
    button.textContent=scanning?'Stop autofill':hasScanned?'Autofill again':'Autofill from photo';
    button.setAttribute('aria-busy',String(scanning));
  }
  function cancelScan(){
    scanEpoch++;clearTimeout(scanTimer);scanTimer=null;scanning=false;hideMatches();
    window.LemrixScan?.cancel();paintScan();
  }
  function clearSuggestions(){
    for(const [name,value] of suggested){
      const input=field(name);
      if(edited.has(name) || input.value!==value)continue;
      const empty=name==='category'?'Singles':name==='productType'?'card':'';
      if(window.LemrixTaxonomy.has(name))window.LemrixTaxonomy.selectValue(input,empty);
      else input.value=empty;
    }
    suggested.clear();
  }
  function stop() {
    cameraGeneration++;
    stream?.getTracks().forEach(track=>track.stop());
    stream=null;id('desk-video').srcObject=null;id('live-capture').hidden=true;
  }
  window.addEventListener('pagehide',stop);
  function discard(entry){
    entry?.prepared?.release();
    if(entry?.url)URL.revokeObjectURL(entry.url);
  }
  function reset(){
    epoch++;cancelScan();loading=0;stop();cleanup?.();cleanup=null;
    entries.forEach(discard);entries.clear();incoming.clear();suggested.clear();edited.clear();correction=null;previewing=false;shutterBusy=false;hasScanned=false;
  }
  function open(row,markDirty,copyIndex=0,face='front') {
    reset();item=row;kindWasSet=!!row;categoryWasSet=!!row;changed=markDirty;copy=row?.copies?.[copyIndex]?copyIndex:0;side=face==='back'?'back':'front';
    for (const n of ['category', ...names].filter(window.LemrixTaxonomy.has)) {
      window.LemrixTaxonomy.attach(field(n), n, n === 'category' ? (row?.category || 'Singles') : row?.card?.[n]);
    }
    for(const n of names.filter(name=>!window.LemrixTaxonomy.has(name)))field(n).value=row?.card?.[n] || (n==='productType'? (row?.category==='Slabs'?'slab':row?.category==='Packs'?'pack':row?.category==='Accessories'?'accessory':'card'):'');
    if(!row)field('quantity').value='1';
    id('scan-language-wrap').hidden=!!row;id('scan-reference-credit').hidden=!!row;id('scan-language').value='auto';
    const select=id('capture-copy');
    select.replaceChildren(...(row?.copies||[]).map((c,i)=>new Option('Copy '+String.fromCharCode(65+i)+' · '+c.condition,i)));
    if(row?.copies)select.value=String(copy);
    id('capture-copy-wrap').hidden=!row?.copies;
    id('camera-start').textContent=item?'Take photo':'Take photo & autofill';
    id('desk-upload').textContent=item?'Upload photo':'Upload & autofill';
    if(id('capture-intro'))id('capture-intro').textContent=item?
      'Replace the front or back photo. Your listing details stay as you saved them.':
      'Take a front photo to fill in the card details. Add the back, then review and price your listing.';
    tell(item?'Choose a side, then take or upload its replacement photo.':
      'Start with the front. Card details fill in automatically; review them and set your price.');
    paint();
  }
  function previous(face){
    if(item?.copies){const c=item.copies[copy];if(c?.photos?.[face])return c.photos[face];if(copy!==0)return '';}
    return face==='front'?(item?.image || (item?'/shop/art/'+item.id+'.webp':'')):item?.backImage;
  }
  function paint(){
    for (const b of thumbs){
      const face=b.dataset.capture,img=b.querySelector('img'),src=entries.get(key(face))?.url || previous(face);
      b.setAttribute('aria-pressed',String(face===side));
      if(src){if(img.getAttribute('src')!==src)img.src=src;}else img.removeAttribute('src');
      img.hidden=!src;
    }
    const cur=entries.get(key(side));
    id('crop-review').hidden=!cur?.prepared;
    paintScan();
    id('desk-shutter').textContent='Capture '+side;id('desk-shutter').disabled=shutterBusy;
    if(cur!==correction){
      cleanup?.();cleanup=null;correction=cur;previewing=false;
      if(cur?.prepared)cleanup=window.LemrixPhoto.mountCorrection(id('crop-corners'),cur.prepared,()=>{if(cur.crop)refreshPhoto(cur);});
    }
    const result=id('crop-proof');
    if(cur?.url && result.getAttribute('src')!==cur.url)result.src=cur.url;
    if(!cur?.url)result.removeAttribute('src');
    id('crop-corners').hidden=previewing || !cur?.crop;result.hidden=!!cur?.crop && !previewing;
    id('crop-preview-toggle').hidden=!cur?.crop;
    id('crop-preview-toggle').textContent=previewing?'Adjust crop':'Preview result';
    id('crop-preview-toggle').setAttribute('aria-pressed',String(previewing));
    if(cur?.prepared){
      id('desk-balance').checked=cur.balance;
      id('desk-crop').checked=cur.crop;
      const source=cur.prepared;
      id('photo-quality').textContent=source.keepsOriginal(cur.rotation,cur.balance,cur.crop)?'Original photo preserved · '+source.originalWidth+' × '+source.originalHeight+' px':(cur.crop?'Optional crop · ':'High-quality export · ')+source.sourceWidth+' × '+source.sourceHeight+' px source';
    }
  }
  const toBlob=canvas=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Could not prepare the image.')),'image/jpeg',.94));
  async function refreshPhoto(entry){
    const seq=++entry.seq,at=epoch;loading++;changed();
    entry.blob=null;
    try{
      // Consecutive keyboard nudges or rotations only export the last pose.
      await new Promise(resolve=>setTimeout(resolve,65));
      if(at!==epoch || seq!==entry.seq || entries.get(entry.slot)!==entry)return;
      const blob=await entry.prepared.proof(entry.rotation,entry.balance,entry.crop);
      if(at!==epoch || seq!==entry.seq || entries.get(entry.slot)!==entry)return;
      const oldUrl=entry.url;
      entry.blob=blob;entry.url=URL.createObjectURL(blob);paint();
      if(oldUrl)URL.revokeObjectURL(oldUrl);
    }catch(e){if(at===epoch && seq===entry.seq && entries.get(entry.slot)===entry)tell(e.message);}
    finally{if(at===epoch)loading--;}
  }
  async function ingest(file,fromCamera=false,face=side){
    if(!file)return;
    const at=epoch,slot=key(face);
    const entry={slot,prepared:null,url:null,blob:null,rotation:0,balance:false,crop:false,seq:0};
    incoming.set(slot,entry);loading++;changed();cancelScan();
    tell('Preparing your original photo…');
    try{
      const kind=kindWasSet?field('productType').value:'auto';
      entry.prepared=await window.LemrixPhoto.openPhoto(file,kind==='pack'?'box':kind);
      if(epoch!==at || incoming.get(slot)!==entry)return;
      entry.blob=await entry.prepared.proof(0,false,false);
      if(epoch!==at || incoming.get(slot)!==entry)return;
      entry.url=URL.createObjectURL(entry.blob);
      const previousEntry=entries.get(slot);
      if(!item && face==='front' && previousEntry){clearSuggestions();hasScanned=false;}
      entries.set(slot,entry);
      if(fromCamera && side===face && face==='front')side='back';
      paint();discard(previousEntry);
      tell(fromCamera && side==='back' && face==='front'?'Front ready. Capture the back.':
        'Photo ready. Original framing kept. Enable Crop only if you need it.');
      if(!item && entries.get(key('front'))?.prepared)scanTimer=setTimeout(()=>{scanTimer=null;readLabel();},450);
    }catch(e){if(at===epoch && incoming.get(slot)===entry)tell(e.message||'Could not read this photo.');}
    finally{
      if(entries.get(slot)!==entry)discard(entry);
      if(at===epoch){if(incoming.get(slot)===entry)incoming.delete(slot);loading--;paintScan();}
    }
  }
  function applySuggestions(fields,before) {
    const accepted=[],preserved=[];
    // Apply the grade and number first, so an automatic title reflects the
    // fields the owner will actually save, including their deliberate edits.
    const values=Object.entries(fields||{}).sort(([a],[b])=>(a==='name')-(b==='name'));
    for(const [n,raw] of values) {
      if((kindWasSet && (n==='productType'||n==='category')) || (categoryWasSet && n==='category'))continue;
      if(!raw||!['name','category','format',...names].includes(n))continue;
      const input=field(n);
      let value=String(raw);
      if(n==='name')value=[value,field('cardNumber').value,
        [field('grader').value,field('grade').value].filter(Boolean).join(' ')].filter(Boolean).join(' ');
      if(!input)continue;
      if(edited.has(n) || input.value!==before[n]){if(input.value!==value)preserved.push(n);continue;}
      const provisional=n==='category'&&input.value==='Singles' || n==='productType'&&input.value==='card';
      if(input.value && input.value!==suggested.get(n) && !(provisional && !item)){if(input.value!==value)preserved.push(n);continue;}
      if(window.LemrixTaxonomy.has(n))window.LemrixTaxonomy.selectValue(input,value);
      else {
        if(input.tagName==='SELECT' && ![...input.options].some(o=>o.value===value))continue;
        input.value=value.slice(0,input.maxLength>0?input.maxLength:180);
      }
      suggested.set(n,input.value);accepted.push(n);
    }
    // Keep this factual: the recognized card/format, number and set are enough
    // to start the required description. Grade stays in its dedicated fields.
    const identity=[accepted.includes('name')?fields.name:accepted.includes('format')?fields.format:'',
      accepted.includes('cardNumber')?field('cardNumber').value:''].filter(Boolean).join(' ');
    const facts=[identity,accepted.includes('set')?field('set').value:''].filter(Boolean);
    if(facts.length){
      const input=field('description'),value=facts.join(' · ')+'.';
      if(!edited.has('description') && input.value===before.description &&
        (!input.value || input.value===suggested.get('description'))){
        input.value=value.slice(0,input.maxLength>0?input.maxLength:3000);
        suggested.set('description',input.value);accepted.push('description');
      }else if(input.value!==value)preserved.push('description');
    }
    return {accepted,preserved};
  }
  async function readLabel() {
    const front=entries.get(key('front')),back=entries.get(key('back'));
    if(item || !front?.prepared || incoming.size)return;
    clearTimeout(scanTimer);scanTimer=null;
    hideMatches();const version=++scanEpoch,copyAt=copy,at=epoch;
    scanning=true;paintScan();
    const isCurrent=()=>version===scanEpoch && at===epoch && copy===copyAt &&
      front===entries.get(key('front')) && back===entries.get(key('back'));
    const before=Object.fromEntries(['name','description','category','format',...names].map(n=>[n,field(n).value]));
    const object=entry=>entry?.prepared?.forLabel(entry.rotation) || null;
    try {
      tell('Reading the photo… You can keep editing; your changes will be kept.');
      const photos=await Promise.all([object(front),object(back)]);
      if(!isCurrent())return;
      const result=await window.LemrixScan.read(...photos,{catalog:id('scan-language').value,onProgress:message=>{
        if(isCurrent())tell(message+' Your edits are kept.');
      }});
      if(!isCurrent())return;
      if(result.cancelled)return;
      hasScanned=true;
      for(const name of ['certificate','grade'])if(result.warning?.includes(name+' readings disagree') && !edited.has(name) && suggested.has(name) && field(name).value===suggested.get(name)){
        field(name).value='';suggested.delete(name);changed();
      }
      if(result.unresolved?.length){
        for(const name of [...result.unresolved,'description']){
          if(edited.has(name)||!suggested.has(name)||field(name).value!==suggested.get(name))continue;
          const input=field(name);
          if(window.LemrixTaxonomy.has(name))window.LemrixTaxonomy.selectValue(input,'');else input.value='';
          suggested.delete(name);before[name]=input.value;changed();
        }
      }
      const {accepted,preserved}=applySuggestions(result.fields,before);
      showMatches(result.candidates,version,result.fields.category);
      if(accepted.length)changed();
      const conflict=window.LemrixListingGradeConflict?.(field('name').value,
        Object.fromEntries(names.map(n=>[n,field(n).value])));
      const summary=accepted.length?'Autofilled '+accepted.length+' fields. Review the details'+
        (!back && ['card','slab'].includes(field('productType').value)?', add the back photo':'')+' and set your price.':
        'No new fields were filled. You can retake the front photo or complete the details below.';
      tell([summary,preserved.length?'Your typed details were kept.':'',result.warning,conflict].filter(Boolean).join(' '));
      form.dispatchEvent(new CustomEvent('lemrix:autofill',{bubbles:true,detail:{fields:result.fields,accepted}}));
    }catch{if(isCurrent())tell('Could not autofill this photo. Try a straight, well-lit front photo or enter the details below.');}
    finally{if(isCurrent()){scanning=false;paintScan();}}
  }
  async function startCamera(preferredDevice){
    const at=epoch;
    if(!navigator.mediaDevices?.getUserMedia) {id('desk-mobile').click();return;}
    stop();
    const requestNumber=cameraGeneration;
    try{
      const device=preferredDevice?{deviceId:{exact:preferredDevice}}:{facingMode:{ideal:'environment'}};
      const feed=await navigator.mediaDevices.getUserMedia({audio:false,video:{...device,width:{ideal:2560},height:{ideal:1920}}});
      if(at!==epoch || requestNumber!==cameraGeneration){feed.getTracks().forEach(t=>t.stop());return;}
      stream=feed;const video=id('desk-video');video.srcObject=stream;id('live-capture').hidden=false;await video.play();paint();
      const cameras=await navigator.mediaDevices.enumerateDevices().catch(()=>[]);
      if(requestNumber!==cameraGeneration)return;
      const choices=cameras.filter(d=>d.kind==='videoinput'&&d.deviceId),picker=id('desk-camera');
      picker.replaceChildren(...choices.map((d,i)=>new Option(d.label||'Camera '+(i+1),d.deviceId)));
      picker.value=feed.getVideoTracks()[0]?.getSettings().deviceId||'';
      id('camera-picker').hidden=choices.length<2;
    }catch(e){if(at===epoch && requestNumber===cameraGeneration){stop();tell('Camera unavailable. Upload a photo, or use your device camera.');id('mobile-pick').hidden=false;}}
  }
  id('capture-copy').onchange=e=>{cancelScan();copy=Number(e.target.value);side='front';paint();};
  thumbs.forEach(b=>b.onclick=()=>{side=b.dataset.capture;paint();});
  id('camera-start').onclick=()=>startCamera();id('desk-camera').onchange=e=>startCamera(e.target.value);id('camera-stop').onclick=stop;
  id('desk-shutter').onclick=async()=>{
    const v=id('desk-video');if(!v.videoWidth||shutterBusy)return;
    shutterBusy=true;id('desk-shutter').disabled=true;
    const at=epoch,face=side;
    try{
      const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;
      c.getContext('2d').drawImage(v,0,0);
      const blob=await toBlob(c);if(at===epoch)await ingest(blob,true,face);
    }
    catch(e){if(at===epoch)tell(e.message);}
    finally{if(at===epoch){shutterBusy=false;id('desk-shutter').disabled=false;}}
  };
  id('desk-upload').onclick=()=>id('desk-file').click();id('mobile-pick').onclick=()=>id('desk-mobile').click();
  for(const name of ['desk-file','desk-mobile'])id(name).onchange=e=>{const file=e.target.files[0];e.target.value='';ingest(file,name==='desk-mobile');};
  id('crop-preview-toggle').onclick=()=>{previewing=!previewing;paint();};
  id('desk-crop').onchange=e=>{const entry=entries.get(key(side));if(entry){entry.crop=e.target.checked;previewing=false;paint();refreshPhoto(entry);}};
  id('desk-balance').onchange=e=>{const entry=entries.get(key(side));if(entry){entry.balance=e.target.checked;refreshPhoto(entry);}};
  id('desk-rotate').onclick=()=>{const entry=entries.get(key(side));if(entry){cancelScan();entry.rotation=(entry.rotation+1)%4;refreshPhoto(entry).then(readLabel);}};
  id('scan-language').onchange=()=>{cancelScan();if(!item&&entries.get(key('front'))?.prepared)readLabel();};
  id('scan-match-choice').onchange=showReference;
  id('scan-match-use').onclick=()=>{if(item||scanning||candidateVersion!==scanEpoch)return;const candidate=candidates[Number(id('scan-match-choice').value)];if(!candidate)return;const fields=window.LemrixReference.fieldsFor(candidate,candidateCategory);const before=Object.fromEntries(['name','description','category','format',...names].map(n=>[n,field(n).value]));const {accepted,preserved}=applySuggestions(fields,before);hideMatches();if(accepted.length)changed();tell('Reference printing selected. Review the details and set your price.'+(preserved.length?' Your typed details were kept.':''));form.dispatchEvent(new CustomEvent('lemrix:autofill',{bubbles:true,detail:{fields,accepted}}));};
  id('read-label').onclick=()=>{
    if(scanning){cancelScan();tell('Autofill stopped. You can enter the details or try again.');}
    else readLabel();
  };
  // An intentional clear counts as an edit too. A delayed scan must not put
  // old text back after the owner has removed it.
  for(const name of ['name','description','category','format',...names]){
    const input=field(name);
    for(const event of ['input','change'])input.addEventListener(event,()=>edited.add(name));
  }
  field('category').addEventListener('change',()=>{categoryWasSet=true;});
  field('productType').onchange=()=>{kindWasSet=true;if(!categoryWasSet)window.LemrixTaxonomy.selectValue(field('category'),groups[field('productType').value]);};
  // Set selection and its matching era/language are shared with the inline editor.
  // LemrixTaxonomy preserves owner-written metadata when a different set is chosen.
  function validate(){
    if(scanning || scanTimer)return 'Wait for photo autofill to finish, or choose Stop autofill to enter the details yourself.';
    if(loading || [...entries.values()].some(v=>!v.blob))return 'Wait for the crop to finish or replace the unreadable photo.';
    if(item && !entries.size)return 'Choose a photo to save.';
    if(!item && !entries.has('0:front'))return 'Add a front photo first.';
    if(!item && ['card','slab'].includes(field('productType').value) && !entries.has('0:back'))return 'Add the back photo for this card.';
    return '';
  }
  async function save(row,upload){
    const card=Object.fromEntries(names.map(n=>[n,field(n).value.trim()]));
    const photos=row.copies?.map(c=>({...c.photos}));
    for(const [key,entry] of entries){
      const [index,face]=key.split(':');
      entry.uploaded=entry.uploaded?.blob===entry.blob?entry.uploaded:{blob:entry.blob,path:(await upload(entry.blob)).image};
      const path=entry.uploaded.path;
      if(photos)photos[Number(index)][face]=path;
      if(Number(index)===0){if(face==='front')row.image=path;else row.backImage=path;}
    }
    if(!item)row.card=card;
    if(photos)row.copies=row.copies.map((c,i)=>({...c,photos:photos[i]}));
    return {card,backImage:row.backImage,copyPhotos:photos};
  }
  return {open,reset,validate,save};
};
