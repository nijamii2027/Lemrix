import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const context = {};
runInNewContext(await readFile(new URL('../dist/shop/showroom-layout.js',import.meta.url),'utf8'),context);
const {fit,step} = context.LemrixShowroomLayout;
const photo = height => fit(580,height,1222,2048);
const neighbours = image => [{...image,scale:.59,tilt:6},{...image,scale:.59,tilt:-6}];
const tall = photo(548), short = photo(255);
const tallStep = step(tall,neighbours(tall),1100,1440);
const shortStep = step(short,neighbours(short),1100,1440);
assert.ok(shortStep < tallStep*.6,'Short windows bring neighbours closer with the resized photos');
const gapRatio = (image,distance) => {
  const side = (image.width*Math.cos(Math.PI/30)+image.height*Math.sin(Math.PI/30))*.59;
  return (distance-image.width/2-side/2)/image.width;
};
assert.ok(Math.abs(gapRatio(tall,tallStep)-gapRatio(short,shortStep))<.025,'Wide windows retain consistent space relative to the card');
for(const [width,height] of [[320,205],[390,305],[640,365],[844,165],[1440,255],[2560,548]]){
  const image=fit(Math.min(width*.78,580),height,1222,2048);
  const distance=step(image,neighbours(image),width,width,width<=640);
  assert.ok(Number.isFinite(distance)&&distance>0&&distance<=width*.42,'Finite bounded spacing at '+width+'px');
}
assert.equal(fit(0,200,1222,2048),null);
assert.equal(step(null,[],1000,1440),null);
console.log('Verified proportional showroom spacing in short, tall, mobile and wide windows.');
