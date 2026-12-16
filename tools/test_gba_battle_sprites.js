'use strict';
const assert=require('assert');
const {createBattleSpriteReader}=require('../gba-rom-import.js');

function fixture(gap,move){
  const b=new Uint8Array(256*1024), u=new DataView(b.buffer);
  const layout={base:0x400,stride:156+move,nameOffset:32+move},icon={pointer:100+move};
  const palField=icon.pointer-8,frontField=palField-8-gap*4;
  const ids=Array.from({length:28},(_,i)=>String(i+1));
  let cursor=0x4000;
  function image(pixel){
    let off=cursor;
    b.set([0x10,0x00,0x08,0x00],cursor);cursor+=4; // BIOS LZ77 literals
    for(let i=0;i<2048;i+=8){
      b[cursor++]=0;
      for(let j=0;j<8;j++)b[cursor++]=i===0&&j===0?pixel:0;
    }
    return 0x08000000+off;
  }
  const normal=0x2000,shiny=0x2020;
  [0,31,992].forEach((v,i)=>u.setUint16(normal+i*2,v,true));
  [0,31744,992].forEach((v,i)=>u.setUint16(shiny+i*2,v,true));
  for(const id of ids){
    let p=layout.base+Number(id)*layout.stride;
    u.setUint32(p+frontField,image(1),true);u.setUint32(p+frontField+4,image(2),true);
    u.setUint32(p+palField,0x08000000+normal,true);u.setUint32(p+palField+4,0x08000000+shiny,true);
  }
  return {b,u,layout,icon,ids,frontField};
}
for(const [gap,move] of [[0,0],[2,12]]){
  const {b,u,layout,icon,ids,frontField}=fixture(gap,move), view=createBattleSpriteReader(b,layout,icon,ids);
  assert.equal(view.count,28);
  assert.deepEqual(Array.from(view.get(1,'front',false).slice(0,8)),[255,0,0,255,0,0,0,0]);
  assert.deepEqual(Array.from(view.get(1,'front',true).slice(0,4)),[0,0,255,255]);
  assert.deepEqual(Array.from(view.get(1,'back',false).slice(0,4)),[0,255,0,255]);
  assert.equal(view.get(0,'front',false),null);
  assert.equal(view.get(1,'icon',false),null);
  // Lazy decoding rejects a corrupt LZ77 stream after accepting the structural profile.
  const ptr=u.getUint32(layout.base+layout.stride+frontField,true)-0x08000000;
  b[ptr+4]=0x80;b[ptr+5]=0;
  assert.equal(view.get(1,'front',false),null);
  assert(view.get(1,'back',false));
  assert.equal(createBattleSpriteReader(b,layout,{pointer:icon.pointer-4},ids),null);
  assert.equal(createBattleSpriteReader(b,layout,icon,ids.slice(0,12)),null);
}
console.log('GBA battle sprites: shifted layouts, front/back/shiny, and corrupt input passed');
