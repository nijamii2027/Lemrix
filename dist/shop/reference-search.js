/* Staff-only reference fallback. Card data: CardCorpus (https://cardcorpus.com), CC BY 4.0.
   Photos and OCR remain on device. Download public reference lists, never upload scan data. */
window.LemrixReference=(()=>{
  'use strict';
  const root='https://pokemon.cardcorpus.com/v1/';
  const languages=Object.freeze({
    english:['English','en','eng'],japanese:['Japanese','ja','jpn'],
    korean:['Korean','ko','kor'],'zh-hans':['Chinese (Simplified)','zh-Hans','chi_sim'],
    'zh-hant':['Chinese (Traditional)','zh-Hant','chi_tra'],
    thai:['Thai','th','tha'],indonesian:['Indonesian','id','ind'],
    french:['French','fr','fra'],german:['German','de','deu'],italian:['Italian','it','ita'],
    spanish:['Spanish','es','spa'],portuguese:['Portuguese','pt','por'],
    'latin-american-spanish':['Latin American Spanish','es-419','spa'],
    dutch:['Dutch','nl','nld'],russian:['Russian','ru','rus'],polish:['Polish','pl','pol']
  });
  const cache=new Map();
  const norm=v=>String(v||'').normalize('NFKC').replace(/[\u00c0-\u024f]/g,c=>c.normalize('NFD').replace(/\p{M}/gu,'')).toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu,' ').trim().replace(/([\p{L}\p{N}])(vmax|vstar|ex|gx)(?= |$)/gu,'$1 $2');
  const compact=v=>norm(v).replace(/\s+/g,'');
  const nkey=v=>String(v||'').normalize('NFKC').toUpperCase().replace(/^NO\.?\s*/,'')
    .replace(/\s+/g,'').replace(/／/g,'/').replace(/(^|\/|[A-Z])0+(?=\d)/g,'$1');
  function mode(id){
    const selected=Object.hasOwn(languages,id)?languages[id]:null;
    if(!selected)return {key:'auto',ocr:'eng+jpn',local:true};
    const ocr=selected[2];
    return {key:id,ocr,local:ocr==='eng'||ocr==='jpn',langPath:'https://cdn.jsdelivr.net/npm/@tesseract.js-data/'+ocr+'@1.0.0/4.0.0_best_int/'};
  }
  function options(selected,language,text){
    if(Object.hasOwn(languages,selected))return [selected];
    if(/[\uac00-\ud7af]/.test(text||''))return ['korean'];
    if(language==='English')return ['english'];
    if(language==='Japanese')return ['japanese'];
    return ['english','japanese'];
  }
  async function get(path){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try{
      const r=await fetch(root+path,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
      if(!r.ok)throw Error('Reference unavailable');
      return await r.json();
    }finally{clearTimeout(timer);}
  }
  async function load(id){
    if(!Object.hasOwn(languages,id))throw Error('Unknown catalogue');
    if(!cache.has(id)){
      const task=Promise.all([get('cards/'+id+'.json'),get('sets/'+id+'.json')]).then(([cards,sets])=>{
        if(!Array.isArray(cards.cards)||!Array.isArray(sets.sets))throw Error('Invalid reference catalogue');
        const bySet=new Map(sets.sets.map(s=>[s.id,s]));
        const [language,code]=languages[id];
        const rows=cards.cards.filter(c=>c.language===code && typeof c.name==='string' && bySet.has(c.set));
        return {rows,bySet,language,id};
      }).catch(e=>{cache.delete(id);throw e;});
      cache.set(id,task);
    }
    return cache.get(id);
  }
  function headerMatch(header,name){
    const n=norm(name);
    if(!n)return false;
    const lines=String(header||'').split('\n').map(norm).filter(Boolean);
    if(n.length<2)return lines.some(l=>l===n);
    if(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0e00-\u0e7f]/.test(n))
      return lines.some(l=>compact(l).includes(compact(n)));
    return (' '+lines.join(' ')+' ').includes(' '+n+' ');
  }
  function matchingNumber(card,number,set){
    if(!number)return {match:false,exact:false};
    const input=nkey(number),printed=nkey(card.number?.printed),short=nkey(card.number?.short);
    if(printed&&input===printed)return {match:true,exact:input.includes('/')||/^[A-Z]+\d/.test(input)};
    if(input.includes('/'))return {match:false,exact:false};
    if(input===short&&short)return {match:true,exact:false};
    const prefix=/^(SWSH|SVP|MEP|SM|XY|BW)(\d+)$/.exec(input);
    if(prefix&&nkey(prefix[2])===short&&[set.printedCode,set.code].some(code=>nkey(code)===prefix[1]))return {match:true,exact:true};
    return {match:false,exact:false};
  }
  function asCandidate(row,set,language){
    const old=(window.LemrixSets||[]).filter(x=>x.language===language&&norm(x.name)===norm(set.name));
    const exact=old.length===1?old[0]:null;
    const number=row.number?.printed||row.number?.short||'';
    const image=row.picture?.front?.image;
    return {name:row.name,number,set:exact?.name||set.name,series:exact?.series||set.era?.name||'',
      language,year:String(row.released?.date||set.released?.date||'').slice(0,4),
      rarity:row.rarity||'',image:typeof image==='string'&&/^[a-f0-9]{32}$/i.test(image)?'https://img.cardcorpus.com/s1/240/'+image+'.avif':'',
      key:row.set+'/'+row.id};
  }
  function searchLoaded(data,fields,header,body){
    const found=[];
    const number=fields.cardNumber||'';
    for(const row of data.rows){
      const set=data.bySet.get(row.set);
      const match=matchingNumber(row,number,set);
      const nameMatch=headerMatch(header,row.name);
      if(number&&!match.match)continue;
      if(!nameMatch&&!number)continue;
      const code=String(set.printedCode||'');
      const codeMatch=!!number && code.length>=2 && String(body||'').split('\n').some(line=>{
        const l=norm(line), n=norm(number.split('/')[0]);
        return (' '+l+' ').includes(' '+norm(code)+' ') && n && (' '+l+' ').includes(' '+n+' ');
      });
      if(!nameMatch&&!codeMatch&&!match.exact)continue;
      found.push({...asCandidate(row,set,data.language),named:nameMatch,exact:match.exact,codeMatch,
        rank:(match.exact?60:match.match?25:0)+(nameMatch?40+Math.min(20,norm(row.name).length):0)+(codeMatch?25:0)});
    }
    if(found.some(x=>x.named)){
      const max=Math.max(...found.filter(x=>x.named).map(x=>norm(x.name).length));
      return found.filter(x=>x.named&&norm(x.name).length===max);
    }
    return found;
  }
  function fieldsFor(candidate,category='Singles'){
    const fields={name:candidate.name,set:candidate.set,series:candidate.series,language:candidate.language,cardNumber:candidate.number};
    if(/^(19|20)\d{2}$/.test(candidate.year))fields.year=candidate.year;
    if(category!=='Slabs')Object.assign(fields,{category:'Singles',format:'Raw card',productType:'card'});
    return fields;
  }
  async function lookup(result,{catalog='auto',header='',body=''}={}){
    if(['Packs','Accessories'].includes(result.fields.category))return result;
    const selected=options(catalog,result.fields.language,header);
    const loaded=await Promise.allSettled(selected.map(load));
    let matches=loaded.flatMap(x=>x.status==='fulfilled'?searchLoaded(x.value,result.fields,header,body):[]);
    // A misread collector number should still allow the owner to find the title.
    const nameOnly=!matches.length&&!!result.fields.cardNumber;
    if(nameOnly)matches=loaded.flatMap(x=>x.status==='fulfilled'?searchLoaded(x.value,{...result.fields,cardNumber:''},header,body):[]);
    const dedup=new Map();
    for(const m of matches.sort((a,b)=>b.rank-a.rank))if(!dedup.has(m.key))dedup.set(m.key,m);
    const rows=[...dedup.values()];
    if(!rows.length){
      if(loaded.every(x=>x.status==='rejected'))result.warning=[result.warning,'Extended card database is temporarily unavailable.'].filter(Boolean).join(' ');
      return result;
    }
    // Never infer an exact printing from just a title or a number.
    const exact=!nameOnly&&!!result.fields.cardNumber&&rows.length===1&&rows[0].named&&(rows[0].exact||rows[0].codeMatch)&&loaded.every(x=>x.status==='fulfilled');
    if(exact){
      Object.assign(result.fields,fieldsFor(rows[0],result.fields.category));
      result.warning='Matched in the extended card database. Check the printing against your photo.';
      result.unresolved=[];result.matched=true;
    }else{
      result.candidates=rows.slice(0,30);
      result.unresolved=['name','set','series','year'];
      if(result.fields.category!=='Slabs'){delete result.fields.name;delete result.fields.set;delete result.fields.series;delete result.fields.year;}
      result.warning=(nameOnly?'Collector number was unclear. ':'')+'Found '+rows.length+' possible '+(rows.length===1?'printing':'printings')+(rows.length>30?' (showing the first 30)':'')+'. Select the matching reference card or enter its details manually.';
    }
    return result;
  }
  return Object.freeze({languages,mode,lookup,fieldsFor,searchLoaded});
})();
