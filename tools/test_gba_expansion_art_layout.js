'use strict';
const assert=require('assert');
const {findExpansionIconLayout,readExpansionIconSheet,createBattleSpriteReader}=require('../gba-rom-import.js');

function fixture(gender,footprint){
  const b=new Uint8Array(320*1024),v=new DataView(b.buffer),base=0x400,stride=200,field=104;
  const u16=(p,x)=>v.setUint16(p,x,true),u32=(p,x)=>v.setUint32(p,x,true),ptr=(p,x)=>u32(p,0x08000000+x);
  const ids=Array.from({length:30},(_,i)=>String(i+1)),paletteTable=0x20;
  let cursor=0x6000;
  const normal=0x2000,shiny=0x2020;
  for(let i=0;i<6;i++){
    const pal=0x100+i*32;ptr(paletteTable+8*i,pal);u16(paletteTable+8*i+4,56000+i);
    for(let j=0;j<16;j++)u16(pal+2*j,j===1?0x7fff:0x4210);
  }
  const iconData=new Uint8Array(1024);
  for(let i=0;i<iconData.length;i++)if(i%5===0)iconData[i]=i%2===0?0x32:0x54;
  function compressed(frame){
    const p=cursor;cursor+=4;
    b[p]=0x10;b[p+1]=frame.length&255;b[p+2]=frame.length>>8;
    for(let i=0;i<frame.length;i+=8){b[cursor++]=0;b.set(frame.slice(i,i+8),cursor);cursor+=8;}
    return p;
  }
  const firstPic=new Uint8Array(2048);firstPic[0]=1;const otherPic=firstPic.slice();otherPic[0]=2;
  for(let k=0;k<3;k++){u16(normal+2*k,[0,31,992][k]);u16(shiny+2*k,[0,31744,992][k]);}
  const dims=field+4+(gender?20:0)+(footprint?4:0),selector=dims+4+(gender?2:0);
  for(const id of ids){
    const p=base+Number(id)*stride;
    let f=compressed(firstPic),bk=compressed(otherPic);
    ptr(p+field-16,f);ptr(p+field-12,bk);ptr(p+field-8,normal);ptr(p+field-4,shiny);
    if(id==='1')ptr(p+field,compressed(iconData));
    else{ptr(p+field,cursor);b.set(iconData,cursor);cursor+=1024;}
    b[p+dims]=0x66;b[p+dims+1]=8;b[p+dims+2]=0x66;b[p+dims+3]=10;
    if(gender){b[p+dims+4]=0x55;b[p+dims+5]=0x55;}
    if(footprint)ptr(p+dims-4,0x2180);
    b[p+selector]=Number(id)%6;
  }
  return {b,v,ids,ptr,u16,u32,base,stride,field,dims,selector,normal,shiny,compressed,firstPic,otherPic,
    layout:{base,stride,nameOffset:44},header:{iconPalettes:paletteTable}};
}

for(const gender of [false,true])for(const footprint of [false,true]){
  const f=fixture(gender,footprint),p=f.base+f.stride;
  const icon=findExpansionIconLayout(f.b,f.header,f.layout,f.ids);
  assert(icon,JSON.stringify({gender,footprint}));
  assert.equal(icon.pointer,f.field);assert.equal(icon.selector,f.selector);assert.equal(icon.monochrome,true);
  assert.equal(readExpansionIconSheet(f.b,f.v.getUint32(p+f.field,true)).length,1024);
  assert.equal(readExpansionIconSheet(f.b,f.v.getUint32(p+f.field,true))[5],0x54);
  const reader=createBattleSpriteReader(f.b,f.layout,icon,f.ids);
  assert.equal(reader.count,30);assert(reader.get(1,'front',true));
  // Corrupt picture dimensions across the population: low-color palettes
  // alone must never allow a guess at a palette-selector byte.
  for(const id of f.ids)f.b[f.base+id*f.stride+f.dims]=0;
  assert.equal(findExpansionIconLayout(f.b,f.header,f.layout,f.ids),null);
}

const f=fixture(true,true),icon=findExpansionIconLayout(f.b,f.header,f.layout,f.ids);
const p=f.base+f.stride;
const readFront=()=>f.v.getUint32(p+f.field-16,true)-0x08000000;
const old=f.compressed(f.firstPic),short=old-8;
// Three used RGB555 entries plus padding, followed immediately by a known
// compressed picture pointer. Never use color indexes outside these bytes.
[0,31,992,0].forEach((value,i)=>f.u16(short+2*i,value));
f.ptr(p+f.field-8,short);f.ptr(p+f.field-16,old);
const reader=createBattleSpriteReader(f.b,f.layout,icon,f.ids);
assert(reader&&reader.get(1,'front',false));
f.b[readFront()+5]=5; // LZ77 literal: now indexes absent palette data.
assert.equal(reader.get(1,'front',false),null);
assert(reader.get(1,'front',true)); // independently verified full shiny palette.
console.log('Expansion graphics: optional old ABI fields, raw/LZ77 icons and short palettes verified');
