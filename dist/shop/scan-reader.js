/* Worker-based capture suggestions. All assets and recognition requests stay on this origin. */
(() => {
  'use strict';
  const assets = new URL('ocr/', document.currentScript.src);
  const scripts = new Map(), indexes = new Map();
  const directory = () => Array.isArray(window.LemrixSets) ? window.LemrixSets : [];
  const normalize = value => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/[^a-z0-9\u3040-\u30ff\u3400-\u9fff]+/g,' ').trim();
  const plainNumber = n => String(n).toUpperCase().replace(/^([A-Z]*)0+(?=\d)/,'$1');
  const clean = value => String(value || '').normalize('NFKC').replace(/[\u0000-\u0008]/g,'').slice(0,18000);
  const neat = text => text.replace(/\s+/g,' ').trim();
  const titleCase = text => text===text.toUpperCase() ? text.toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase()).replace(/\bEx\b/g,'ex') : text;
  const words = value => ' '+normalize(value)+' ';
  const first = (text,expression) => expression.exec(text)?.[1];
  const promoSeries = {SM:'Sun & Moon',XY:'XY',SWSH:'Sword & Shield',SV:'Scarlet & Violet',BW:'Black & White'};
  const qrHost = /^(?:www\.)?psacard\.com$/i;
  function certificateFromQR(value) {
    try {
      const url=new URL(value);
      return url.protocol==='https:' && qrHost.test(url.hostname) ?
        first(url.pathname,/^\/cert\/(\d{6,12})(?:\/|$)/i) : undefined;
    } catch { return undefined; }
  }
  function languageOf(text) {
    if (/\b(?:JPN|JAPANESE|JAPAN)\b|日本語/i.test(text)) return 'Japanese';
    if (/\b(?:ENGLISH|ENG)\b/i.test(text)) return 'English';
    // Older English Mega EX cards have Japanese attack lettering in their art.
    // Read the language of the rules, not decorative characters.
    if (/\b(?:weakness|retreat(?: cost)?|stage [12]|basic energy|discard pile|your opponent|your turn ends|active pok[eé]mon|booster (?:pack|box|bundle)|elite trainer box)\b/i.test(text)) return 'English';
    if (/ポケモン|エネルギー|たねポケモン|ワザ|トレーナーズ|にげる|弱点|相手の|自分の|拡張パック|強化拡張|ブースターパック/.test(text)) return 'Japanese';
    return '';
  }

  // A number is evidence only in collector-number syntax, not any number on a card.
  function collector(text,slab) {
    const fraction=text.match(/(?:^|[^A-Za-z0-9])((?:[A-Z]{1,4})?\d{1,4}[a-z]?)\s*[/／]\s*((?:[A-Z]{1,4})?\d{1,4}|(?:SM|SV|XY|S|DP|BW|M)-?P)(?![A-Za-z\d])/i);
    if(fraction && !(Number(fraction[2])>=1900 && Number(fraction[2])<=2099))
      return fraction[1].toUpperCase()+'/'+fraction[2].toUpperCase();
    // Modern promos print a namespace and language beside a separate number.
    const promo=text.match(/\b(SWSH|SVP|MEP|SM|XY|BW)\s*(?:EN\s*)?(\d{2,3})(?![A-Za-z\d])/i);
    if(promo)return (promo[1]+promo[2]).toUpperCase();
    const numbered=first(text,/(?:#|№|No\.\s*)\s*([a-z]{0,4}\d{1,4}[a-z]?)(?![a-z\d])/i);
    if(numbered) return numbered.toUpperCase();
  }
  function namespaceOf(number=''){
    const [n,d]=number.toUpperCase().split('/');
    const pref=/^(SWSH|SVP|MEP|SM|XY|BW)(\d{2,3})$/.exec(n);
    if(pref)return {id:{SWSH:'swshp',SVP:'svp',MEP:'mep',SM:'smp',XY:'xyp',BW:'bwp'}[pref[1]],language:'English',num:pref[2]};
    if(d && /^(?:SM|SV|XY|S|DP|BW|M)-?P$/.test(d))return {id:d.replace(/-?P$/,'-P'),language:'Japanese',num:n};
    return null;
  }
  function explicitSetCode(text,language,number){
    // Restrict set-code recognition to a code printed next to the number.
    // Do not search attacks, rule boxes or flavour text for expansion names.
    if(!number)return null;
    const n=number.split('/')[0].replace(/^[A-Z]+(?=\d)/,'');
    const normalized=String(text).normalize('NFKC').toUpperCase();
    const escaped=n.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');
    const hits=directory().filter(entry=>{
      if(language && entry.language!==language)return false;
      const code=String(entry.code||'').toUpperCase();
      if(!/^[A-Z0-9-]{2,8}$/.test(code)||/^(?:PR|BASE|PROMO|POP)$/.test(code))return false;
      const pattern=code.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');
      return new RegExp('(?:^|[^A-Z0-9])'+pattern+'[ \\t]+(?:(?:EN|JP|JA|JPN)[ \\t]+)?0*'+escaped+'(?![A-Z0-9])','i').test(normalized);
    });
    return hits.length===1?hits[0]:null;
  }
  function findSet(text,language) {
    const input=words(text);
    const hits=[];
    for(const entry of directory()) {
      if(language && entry.language && entry.language!==language)continue;
      const aliases=[entry.name,...(entry.aliases||[])].filter(Boolean);
      if(entry.code?.length>=3 && !/^(?:base|promo)$/i.test(entry.code)) aliases.push(entry.code);
      let best=0;
      for(const alias of aliases){
        const candidate=normalize(alias);
        if(candidate.length<3 || /^(?:base|promo|jungle|rocket|151)$/.test(candidate))continue;
        if(input.includes(' '+candidate+' ') || (/[\u3040-\u30ff\u4e00-\u9fff]/.test(alias) && text.includes(alias))) best=Math.max(best,candidate.length);
      }
      if(best)hits.push({entry,score:best});
    }
    // Modern packs print both an era and its expansion. The era's name is also
    // the base set's name, so prefer a named expansion from that same era.
    const candidates=hits.filter(({entry})=> normalize(entry.name)!==normalize(entry.series) ||
      !hits.some(other=>other.entry!==entry && other.entry.language===entry.language &&
        other.entry.series===entry.series && normalize(other.entry.name)!==normalize(entry.series)));
    candidates.sort((a,b)=>b.score-a.score);
    if(candidates[0] && (!candidates[1] || candidates[0].score>candidates[1].score ||
      candidates[1].entry.name===candidates[0].entry.name))return candidates[0].entry;
    return null;
  }
  function parseText(frontText='',backText='',hints={}) {
    const front=clean(frontText), back=clean(backText);
    const header=clean(hints.header || front), text=[front,back].filter(Boolean).join('\n');
    const fields={}, notices=[];
    const packageLabel=front.match(/\b(?:elite trainer box|booster (?:box(?:es)?|bundle|display)|blister pack|display box|trainer.s toolkit|collection box|collector.s tin|mini tin)\b/i) ||
      front.match(/\b(booster pack)s?\b/i);
    const localBox=/プレミアムトレーナーボックス|デッキビルド[ ]*BOX|ブースター[ ]*BOX/i.test(front);
    const localPack=/強化拡張パック|拡張パック|ブースターパック/.test(front);
    const packFormat=packageLabel ? titleCase((packageLabel[1] || packageLabel[0]).toUpperCase()) :
      localBox ? 'Box' : localPack ? 'Booster Pack' : '';
    const grader=first(header+' '+back,/\b(PSA|CGC|BGS|SGC|ARK|BECKETT)\b/i)?.toUpperCase();
    const gradeWords=/\b(?:GEM\s*(?:MT|MINT)|(?:NEAR\s+)?MINT|PRISTINE|NM(?:[- ]MT)?|EX[- ]MT)\b/i;
    const labelGrade=gradeWords.test(header);
    const isSlab=Boolean(grader || hints.qrCertificate || (hints.redLabel && (labelGrade || /\b(?:19|20)\d{2}\b/.test(header))) ||
      (labelGrade && /(?:#\d{1,4}|\b\d{8,10}\b)/.test(header)));
    const lang=hints.language||languageOf(front)||languageOf(header);
    if(lang)fields.language=lang;
    const frontNumber=collector(front,isSlab), headerNumber=collector(header,isSlab);
    const number=isSlab?(headerNumber||frontNumber):(frontNumber||headerNumber);
    if(number)fields.cardNumber=number;
    if(isSlab){
      fields.category='Slabs';fields.format='Graded card';fields.productType='slab';
      if(grader)fields.grader=grader==='BECKETT'?'BGS':grader;
      else if(hints.qrCertificate || (hints.redLabel && labelGrade && /\b\d{7,10}\b/.test(header+' '+back)))fields.grader='PSA';
      const inlineGrade=first(header,/(?:\b(?:PSA|CGC|BGS|SGC|ARK|GEM\s*MT|GEM\s*MINT|MINT|PRISTINE|NM(?:[- ]MT)?|EX(?:[- ]MT)?|VG(?:[- ]EX)?|GOOD|FR|PR))\s*[:\-]?\s*(10|[1-9](?:\.5)?)(?![.\d])/i);
      // A PSA grade often occupies the right column on the row below MINT.
      const lineGrade=hints.redLabel && first(header,/\b(?:MINT|GEM\s*MT|NM(?:[- ]MT)?|EX(?:[- ]MT)?|VG(?:[- ]EX)?)[ \t]*\n[^\n#]{0,64}?[ \t]+(10|[1-9](?:\.5)?)[ \t]*(?:\n|$)/i);
      const grades=[...new Set([inlineGrade,hints.grade,lineGrade].filter(value=>value && /^(?:10|[1-9](?:\.5)?)$/.test(value)).map(String))];
      if(grades.length===1)fields.grade=grades[0];
      if(grades.length>1)notices.push('The grade readings disagree. Check the number on the grading label before saving.');
      const frontCert=first(header,/\b(\d{7,10})\b/), backCert=first(back,/\b(\d{7,10})\b/);
      const certs=[...new Set([hints.qrCertificate,frontCert,backCert].filter(Boolean))];
      if(certs.length===1 && fields.grader)fields.certificate=certs[0];
      if(certs.length>1)notices.push('The certificate readings disagree. Compare the two photos before entering it.');
      const lines=header.split('\n').map(neat).filter(Boolean);
      const yr=lines.findIndex(l=>/\b(?:19|20)\d{2}\b/.test(l) && /[A-Za-z]{2}/.test(l));
      if(yr>=0){
        const printedYear=first(lines[yr],/^((?:19|20)\d{2})\b/);
        if(printedYear)fields.year=printedYear;
        for(const candidate of lines.slice(yr+1,yr+4)){
          let name=candidate.replace(/\s+(?:GEM\s*(?:MT|MINT)|PRISTINE|MINT|NM-MT|EX-MT|#\s*\d+).*$/i,'').trim();
          if(/^[A-Za-z\u3040-\u30ff\u3400-\u9fff][A-Za-zÀ-ž\u3040-\u30ff\u3400-\u9fff0-9 '\u2019.\-:]{1,42}$/.test(name) &&
            !gradeWords.test(name) && !/^(?:PSA|PROMO|POKEMON|TRAINER|HOLO|MUNCH:|GEM)\b/i.test(name)){
            fields.name=titleCase(name);break;
          }
        }
      }
    }else if(packFormat){
      fields.category='Packs';fields.format=packFormat;fields.productType=/box|tin|bundle|display|toolkit/i.test(packFormat)?'box':'pack';
    }else if(number || /\b(?:HP\s*\d{2,3}|\d{2,3}\s*HP|retreat cost|weakness)\b|にげる|弱点/i.test(front)){
      fields.category='Singles';fields.format='Raw card';fields.productType='card';
    }else if(/\b(?:binder|deck sleeves|card sleeves|deck box)\b/i.test(front)) {
      fields.category='Accessories';fields.format=titleCase(front.match(/\b(?:binder|deck sleeves|card sleeves|deck box)\b/i)[0].toUpperCase());fields.productType='accessory';
    }
    const guessedNamespace=namespaceOf(number);
    const namespace=guessedNamespace&&(!hints.language||hints.language===guessedNamespace.language)?guessedNamespace:null;
    const set=namespace?directory().find(s=>s.id===namespace.id&&s.language===namespace.language):
      isSlab||fields.category==='Packs'?findSet(isSlab?header:front,lang):
      fields.category==='Singles'?explicitSetCode(front,lang,number):null;
    if(set) { fields.set=set.name;fields.series=set.series; }
    if(namespace)fields.language=namespace.language;
    else if(isSlab){
      const promo=first(header,/\b(SM|XY|SWSH|SV|BW)[. ]+(?:BLACK STAR )?PROMOS?\b/i)?.toUpperCase();
      if(promo){fields.set=promo+' Promo';fields.series=promoSeries[promo];}
    }
    if(fields.category==='Packs' && fields.set) fields.name=fields.set+' '+fields.format;
    return {fields,text,warning:notices.join(' ')};
  }

  function normalizedPrinting(value){
    return normalize(value).replace(/([a-z0-9])(vmax|vstar|ex|gx)(?= |$)/g,'$1 $2').replace(/\s+/g,' ').trim();
  }
  function printingName(text,name){
    const normalized=normalizedPrinting(name);
    return normalized.length>=2 && (text.includes(' '+normalized+' ') ||
      (/[\u3040-\u30ff\u4e00-\u9fff]/.test(normalized) && text.replace(/ /g,'').includes(normalized.replace(/ /g,''))));
  }
  function indexKey(value){
    return plainNumber(value);
  }
  async function getIndex(lang){
    if(!indexes.has(lang)){
      const task=fetch(new URL(lang+'-printings.idx',assets)).then(async response=>{
        if(!response.ok)throw Error('Reference unavailable.');
        const groups=await response.json(),index=new Map();
        for(const [set,items] of Object.entries(groups))for(const [num,name] of items){
          const keys=new Set([indexKey(num)]);
          if(set==='svp')keys.add(indexKey('SVP'+num));
          if(set==='mep')keys.add(indexKey('MEP'+num));
          for(const n of keys){
            if(!index.has(n))index.set(n,[]);
            index.get(n).push({set,num,name});
          }
        }
        return index;
      }).catch(error=>{indexes.delete(lang);throw error;});
      indexes.set(lang,task);
    }
    return indexes.get(lang);
  }
  function uncertain(result,message){
    result.warning=[result.warning,message].filter(Boolean).join(' ');
    // Unverified raw-card metadata must not survive a subsequent scan.
    result.unresolved=['set','series','name'];
    delete result.fields.set;delete result.fields.series;
    return result;
  }
  async function matchPrinting(result) {
    const f=result.fields;
    if(!['Singles','Slabs'].includes(f.category))return result;
    const raw=f.category==='Singles';
    if(!f.cardNumber)return raw?uncertain(result,'Could not read the collector number. Photograph the bottom of the card clearly or choose its set manually.'):result;
    const [num,denom]=f.cardNumber.split('/');
    const namespace=namespaceOf(f.cardNumber);
    const options=namespace?[namespace.language==='Japanese'?'ja':'en']:f.language==='English'?['en']:f.language==='Japanese'?['ja']:['en','ja'];
    const text=' '+normalizedPrinting([f.name,result.text].filter(Boolean).join(' '))+' ';
    const matches=[];
    for(const lang of options){
      const language=lang==='ja'?'Japanese':'English';
      const catalogue=await getIndex(lang);
      const key=indexKey(namespace?.language==='Japanese'?namespace.num:num);
      const rows=catalogue.get(key)||[];
      for(const row of rows){
        const entry=directory().find(s=>s.id===row.set && s.language===language);
        if(!entry || namespace && entry.id!==namespace.id)continue;
        const sameSet=Boolean(f.set && normalize(entry.name)===normalize(f.set));
        if(f.set && !sameSet)continue;
        const named=printingName(text,row.name);
        if(!sameSet && !namespace && !named)continue;
        const printed=entry.printedTotal ?? entry.official;
        if(denom && /^\d+$/.test(denom)){
          // Yellow A reprints retain the ORIGINAL expansion denominator, not
          // the number of cards in the database's alternate-art subgroup.
          if(entry.id==='xya'){
            const original=rows.some(other=>other.set!=='xya' &&
              normalizedPrinting(other.name)===normalizedPrinting(row.name) &&
              directory().some(set=>set.id===other.set&&set.language===language&&Number(set.printedTotal??set.official)===Number(denom)));
            if(!original)continue;
          }else if(printed && Number(denom)!==Number(printed))continue;
          else if(raw && !printed && !sameSet && !namespace)continue;
        }
        if(raw && !denom && !sameSet && !namespace && !/[A-Z]$/i.test(num))continue;
        // Prefix alone establishes the promo set, but only a matching name or
        // an explicitly printed namespace/code can establish the printing.
        matches.push({...row,language,entry,named});
      }
    }
    let candidates=matches;
    if(candidates.some(m=>m.named))candidates=candidates.filter(m=>m.named);
    // The index lists some Yellow A cards twice: in the original expansion
    // and in the alternate-art group. The printed suffix identifies the
    // alternate; collapse only identical names and collector numbers.
    const alternates=candidates.filter(m=>m.entry.id==='xya' && /[a-z]$/i.test(num));
    if(alternates.length===1){
      const alt=alternates[0];
      candidates=candidates.filter(m=>m===alt || m.language!==alt.language ||
        normalizedPrinting(m.name)!==normalizedPrinting(alt.name) || indexKey(m.num)!==indexKey(alt.num));
    }
    if(candidates.length!==1){
      if(raw)return uncertain(result,candidates.length?'Several printings match. Check the collector number and select the exact set.':'No verified card/set match. Retake the photo or search the set database.');
      return result;
    }
    const match=candidates[0];
    f.name=match.name;f.language=match.language;f.set=match.entry.name;f.series=match.entry.series;
    result.matched=true;
    return result;
  }

  function loadScript(file) {
    if(!scripts.has(file)) scripts.set(file,new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src=new URL(file,assets);script.async=true;
      script.onload=resolve;
      script.onerror=()=>{scripts.delete(file);script.remove();reject(Error('Scan tools could not load.'));};
      document.head.append(script);
    }));
    return scripts.get(file);
  }
  let engine,engineTask,engineMode='',generation=0,idleTimer,activeAbort,reportProgress;
  async function worker(mode) {
    if(!engineTask){
      const token=generation;engineMode=mode.key;
      engineTask=(async()=>{
        await loadScript('tesseract.min.js');
        if(token!==generation)throw Error('Capture changed.');
        reportProgress?.('Loading photo recognition for the first scan…');
        const w=await Tesseract.createWorker(mode.ocr,1,{
          workerPath:new URL('worker.min.js',assets).href,workerBlobURL:false,
          corePath:new URL('tesseract-core-lstm.js',assets).href,langPath:mode.local?assets.href:mode.langPath,
          cacheMethod:'none',errorHandler:()=>{}
        });
        if(token!==generation){await w.terminate();throw Error('Capture changed.');}
        engine=w;
        await w.setParameters({tessedit_pageseg_mode:'11',user_defined_dpi:'300'});
        return w;
      })().catch(e=>{if(generation===token)engineTask=null;throw e;});
    }
    return engineTask;
  }
  function release() {
    clearTimeout(idleTimer);generation++;
    if(engine)engine.terminate().catch(()=>{});
    engine=null;engineTask=null;engineMode='';
  }
  function cancel() {
    activeAbort?.();activeAbort=null;release();
  }
  function patch(image,x=0,y=0,w=1,h=1,target=900,scaleLimit=3) {
    const sw=Math.max(1,Math.round(w*image.width)),sh=Math.max(1,Math.round(h*image.height));
    const scale=Math.min(target/Math.max(sw,sh),scaleLimit);
    const result=document.createElement('canvas');
    result.width=Math.max(1,Math.round(sw*scale));result.height=Math.max(1,Math.round(sh*scale));
    const ctx=result.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,result.width,result.height);
    ctx.drawImage(image,Math.round(x*image.width),Math.round(y*image.height),sw,sh,0,0,result.width,result.height);
    return result;
  }
  function redLabel(image) {
    const cap=patch(image,0,0,1,.34,440,1);
    const data=cap.getContext('2d').getImageData(0,0,cap.width,cap.height).data;
    const groups=[];let band;
    for(let y=0;y<cap.height;y++){
      let left=cap.width,right=-1,count=0;
      for(let x=0;x<cap.width;x++){
        const i=4*(y*cap.width+x),r=data[i],g=data[i+1],b=data[i+2];
        if(r>100 && r>1.55*g && r>1.43*b){left=Math.min(left,x);right=x;count++;}
      }
      if(count>cap.width*.40 && right-left>cap.width*.53){
        if(!band || band.end!==y-1){band={start:y,end:y,left,right};groups.push(band);}
        else {band.end=y;band.left=Math.min(band.left,left);band.right=Math.max(band.right,right);}
      }
    }
    for(let i=0;i<groups.length-1;i++)for(let j=i+1;j<groups.length;j++){
      const top=groups[i],bottom=groups[j];
      const w=(top.right-top.left)/cap.width, h=(bottom.start-top.end)/cap.height*.34;
      if(h<.065 || h>.22 || Math.abs(bottom.left-top.left)>cap.width*.16)continue;
      return {x:top.left/cap.width+w*.025,y:top.end/cap.height*.34,w:w*.95,h};
    }
    return null;
  }
  async function detectQR(image){
    if(!image)return;
    await loadScript('jsQR.js');
    const head=patch(image,0,0,1,.32,800,2);
    const pixels=head.getContext('2d').getImageData(0,0,head.width,head.height);
    return certificateFromQR(window.jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'dontInvert'})?.data);
  }
  async function scan(front,back,token,onProgress,mode){
    const label=redLabel(front);
    const ensureCurrent=()=>{if(token!==generation)throw Error('Capture changed.');};
    const qrTask=detectQR(back).catch(()=>undefined);
    const w=await worker(mode);
    ensureCurrent();
    onProgress('Reading the front photo…');
    let header='',body='',rear='',grade;
    async function readPatch(canvas,psm='11',onlyDigits=false){
      ensureCurrent();
      await w.setParameters({tessedit_pageseg_mode:psm,tessedit_char_whitelist:onlyDigits?'0123456789.':''});
      ensureCurrent();
      const data=await w.recognize(canvas);
      return clean(data.data.text);
    }
    if(label) {
      const {x,y,w:width,h}=label;
      header=await readPatch(patch(front,x,y,width,h,1180,4),'6');
      const digit=await readPatch(patch(front,x+width*.89,y+h*.44,width*.11,h*.355,200,5),'7',true);
      if(/^(10|[1-9](?:\.5)?)$/.test(digit.trim()))grade=digit.trim();
    } else {
      header=await readPatch(patch(front,0,0,1,.25,1550,4),'11');
      body=await readPatch(patch(front,0,0,1,1,1550),'11');
      const lower=await readPatch(patch(front,0,.76,1,.24,1650,4),'11');
      body+='\n'+lower;
      // Foil cards frequently have tiny collector numbers. Give the lower
      // edge a second, magnified read when the ordinary pass missed it.
      if(!collector(header+'\n'+body,false)){
        const lowerLine=await readPatch(patch(front,0,.86,1,.14,2000,5),'6');
        body+='\n'+lowerLine;
      }
    }
    if(back){onProgress('Checking the back photo…');rear=await readPatch(patch(back,0,0,1,.24,1100),'11');}
    const qrCertificate=await qrTask;
    const language=window.LemrixReference?.languages[mode.key]?.[0];
    const result=parseText(header+'\n'+body,rear,{header,grade,redLabel:Boolean(label),qrCertificate,language});
    onProgress('Matching the card and set…');
    if(mode.local)try { await matchPrinting(result); } catch {if(result.fields.category==='Singles')uncertain(result,'The local card database could not be loaded.');}
    ensureCurrent();
    if(!result.matched && window.LemrixReference && !['Packs','Accessories'].includes(result.fields.category)){
      onProgress('Checking the extended card catalogue…');
      try {await window.LemrixReference.lookup(result,{catalog:mode.key,header,body});}catch{}
    }
    ensureCurrent();
    if(!Object.keys(result.fields).length)result.warning='No clear label was found. Retake the photo or enter its details.';
    return result;
  }
  async function read(front,back,options={}) {
    if(!front?.width || !front.height)return {fields:{},text:'',warning:'Capture the front first.'};
    if(activeAbort)cancel();
    const mode=window.LemrixReference?.mode(options.catalog)||{key:'auto',ocr:'eng+jpn',local:true};
    if(engineMode && engineMode!==mode.key)release();
    clearTimeout(idleTimer);
    const token=generation;
    const onProgress=message=>{if(token===generation && typeof options.onProgress==='function')options.onProgress(message);};
    reportProgress=onProgress;
    let timeout;
    const interrupted=new Promise((_,reject)=>{activeAbort=()=>reject(Error('Capture changed.'));});
    const limit=new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Scanning took too long.')),80000);});
    try { return await Promise.race([scan(front,back,token,onProgress,mode),limit,interrupted]); }
    catch(error) {
      if(token!==generation)return {fields:{},text:'',cancelled:true};
      release();
      return {fields:{},text:'',warning:'Photo recognition is unavailable for this capture. Retake it or enter the details.'};
    } finally {
      clearTimeout(timeout);
      if(token===generation){activeAbort=null;reportProgress=null;idleTimer=setTimeout(release,120000);}
      else if(!engineTask)activeAbort=null;
    }
  }
  window.addEventListener('pagehide',cancel);
  window.LemrixScan=Object.freeze({read,parseText,matchPrinting,cancel});
})();
