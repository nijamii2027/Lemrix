// Presentation only: old generated 1152-square files had a neutral 72px matte.
 // Never overwrite a stored image or crop an uncertain source.
globalThis.LemrixPhotoDisplay=(()=>{
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  function legacyBounds({data,width:w,height:h}){
    if(w!==288||h!==288||data.length!==w*h*4)return null;
    const matte=(x,y)=>{const p=(y*w+x)*4;return data[p+3]>=250&&Math.max(Math.abs(data[p]-239),Math.abs(data[p+1]-241),Math.abs(data[p+2]-243))<=12;};
    let border=0,good=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(x<10||x>=w-10||y<10||y>=h-10){border++;if(matte(x,y))good++;}
    if(good/border<.995)return null;
    const rows=new Uint16Array(h),cols=new Uint16Array(w);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(!matte(x,y)){rows[y]++;cols[x]++;}
    const limits=a=>{let lo=-1,hi=-1;for(let i=0;i<a.length;i++)if(a[i]>=3){if(lo<0)lo=i;hi=i;}return [lo,hi];};
    const [l,r]=limits(cols),[t,b]=limits(rows);
    const longest=Math.max(r-l+1,b-t+1);
    if(l<10||t<10||r>277||b>277||r-l<40||b-t<40||longest<244||longest>260||
       Math.abs(l+r-(w-1))>8||Math.abs(t+b-(h-1))>8)return null;
    const x=Math.max(0,l-3)*4,y=Math.max(0,t-3)*4;
    return {x,y,width:Math.min(w,r+4)*4-x,height:Math.min(h,b+4)*4-y};
  }
  const states=new WeakMap(),cache=new Map();
  function cropLegacy(image){
    if(image.naturalWidth!==1152||image.naturalHeight!==1152)return Promise.resolve(null);
    try{
      const sample=document.createElement('canvas');sample.width=sample.height=288;
      const ctx=sample.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(image,0,0,288,288);
      const bounds=legacyBounds(ctx.getImageData(0,0,288,288));if(!bounds)return Promise.resolve(null);
      const output=document.createElement('canvas');output.width=bounds.width;output.height=bounds.height;
      output.getContext('2d').drawImage(image,bounds.x,bounds.y,bounds.width,bounds.height,0,0,bounds.width,bounds.height);
      // Keep the exact decoded pixels in the display-only crop.
      return new Promise(resolve=>output.toBlob(blob=>{
        if(!blob){resolve(null);return;}
        const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>resolve(null);reader.readAsDataURL(blob);
      },'image/png'));
    }catch{return Promise.resolve(null);}
  }
  function setSource(image,source){
    if(!source){states.delete(image);image.removeAttribute('src');delete image.dataset.originalSrc;return;}
    const src=new URL(source,document.baseURI).href;
    if(states.get(image)?.src===src)return;
    const state={src};states.set(image,state);image.dataset.originalSrc=src;delete image.dataset.legacyMat;
    const isMedia=new URL(src).origin===location.origin&&/^\/media\/[a-f0-9]{32}$/.test(new URL(src).pathname);
    const inspect=()=>{
      if(states.get(image)!==state||!isMedia||image.naturalWidth!==1152||image.naturalHeight!==1152)return;
      if(!cache.has(src)){
        cache.set(src,cropLegacy(image));
        if(cache.size>24)cache.delete(cache.keys().next().value);
      }
      cache.get(src).then(result=>{
        if(result&&states.get(image)===state){image.dataset.legacyMat='true';image.src=result;}
      }).catch(()=>{});
    };
    image.addEventListener('load',inspect,{once:true});
    image.src=src;
  }
  function fitScale(w,h,vw,vh,dpr=1){return Math.min(Math.max(1,vw-24)/w,Math.max(1,vh-24)/h,1/Math.max(1,dpr));}
  function clampPan(x,y,w,h,scale,vw,vh){
    const mx=Math.max(0,(w*scale-vw)/2),my=Math.max(0,(h*scale-vh)/2);
    return {x:clamp(x,-mx,mx),y:clamp(y,-my,my)};
  }
  function zoomAt(x,y,oldScale,newScale,ax,ay,bx=ax,by=ay){
    const ratio=newScale/oldScale;return {x:bx-(ax-x)*ratio,y:by-(ay-y)*ratio};
  }
  return {legacyBounds,setSource,fitScale,clampPan,zoomAt,clamp};
})();
