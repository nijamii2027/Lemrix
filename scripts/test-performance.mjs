import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const text=readFileSync(new URL('../dist/paper-texture.js',import.meta.url),'utf8');
const optimized='if(maxX>minX&&maxY>minY)ctx.putImageData(target,0,0,minX,minY,maxX-minX,maxY-minY);';
assert.ok(text.includes(optimized));
const full=text.replace(optimized,'ctx.putImageData(target,0,0);');
function image(w,h,kind='print'){
  const data=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4;
    data[i]=kind==='print'?(13*x+7*y)%256:Math.round(128+75*Math.sin(x*.41)*Math.sin(y*.33));
    data[i+1]=kind==='print'?(3*x+21*y)%256:Math.round(128+60*Math.cos(x*.22)*Math.sin(y*.41));
    data[i+2]=(11*x+5*y)%256;data[i+3]=255;
  }
  return {naturalWidth:w,naturalHeight:h,pixels:data,complete:true};
}
function harness(source){
  let current,uploaded=0,uploads=0;
  class Surface{
    constructor(){this._w=1;this._h=1;this.pixels=new Uint8ClampedArray(4);this.style={};}
    get width(){return this._w}set width(n){this._w=n;this.pixels=new Uint8ClampedArray(n*this._h*4)}
    get height(){return this._h}set height(n){this._h=n;this.pixels=new Uint8ClampedArray(n*this._w*4)}
    setAttribute(){}remove(){}
    getContext(kind){
      if(kind==='webgl')return null;
      const c=this;
      return {
        drawImage(src,dx,dy,w=src.naturalWidth,h=src.naturalHeight){
          for(let y=0;y<h;y++)for(let x=0;x<w;x++){
            const from=(Math.floor(y*src.naturalHeight/h)*src.naturalWidth+Math.floor(x*src.naturalWidth/w))*4;
            c.pixels.set(src.pixels.subarray(from,from+4),((y+dy)*c.width+x+dx)*4);
          }
        },
        getImageData(){return {data:c.pixels.slice()}},
        createImageData(w,h){return {width:w,height:h,data:new Uint8ClampedArray(w*h*4)}},
        putImageData(img,x,y,sx=0,sy=0,w=img.width,h=img.height){
          uploads++;uploaded+=w*h;
          for(let row=sy;row<sy+h;row++){
            const from=(row*img.width+sx)*4;
            c.pixels.set(img.data.subarray(from,from+w*4),((row+y)*c.width+sx+x)*4);
          }
        }
      };
    }
  }
  class MockImage{
    set src(value){Object.assign(this,value.includes('finger-fold')?image(64,16,'map'):image(16,16,'map'));}
  }
  const win={};
  const scene={querySelector(){return {before(element){current=element}}}};
  runInNewContext(source,{window:win,document:{currentScript:{src:'https://fixture.invalid/paper-texture.js'},createElement:()=>new Surface()},Image:MockImage,URL,devicePixelRatio:1,location:{href:'https://fixture.invalid/'}});
  const texture=win.LemrixPaperTexture(scene);
  return {texture,get pixels(){return current.pixels},get uploaded(){return uploaded},get uploads(){return uploads}};
}
const a=harness(text),b=harness(full);
for(const dims of [[101,79],[127,99]]){
  const [w,h]=dims;
  for(const harn of [a,b]){
    harn.texture.measure(w,h,w*.72,h*.48,23);
    assert.equal(harn.texture.prepare(image(w,h)),true);
  }
  for(let k=0;k<30;k++){
    const amount=k%7===0?0:(Math.sin(k*.7)+1)*.5;
    const patches=k%7===0?[]:[{index:0,x:25+k*1.5,y:29,radius:12,pressure:.7,cos:Math.cos(k*.1),sin:Math.sin(k*.1)}];
    a.texture.render(amount,patches);b.texture.render(amount,patches);
    assert.deepEqual(a.pixels,b.pixels,'Frame '+k+' must match a full canvas upload byte-for-byte');
  }
}
assert.ok(a.uploaded<b.uploaded,'Dirty-region upload must reduce pixel traffic');
console.log('Verified 60 software crease frames pixel-for-pixel, including clearing and resizing. Canvas upload pixels:',a.uploaded,'vs',b.uploaded);
