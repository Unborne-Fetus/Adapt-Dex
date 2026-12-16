'use strict';
const assert=require('node:assert/strict');
const R=require('../gba-rom-import.js');
const b=new Uint8Array(0x10000);
const view=new DataView(b.buffer);
const cpu=i=>0x08000000+i;
const word=(i,v)=>view.setUint32(i,v,true);
const palette=0x400;
view.setUint16(palette+2,0x1f,true);
view.setUint16(palette+4,0x3e0,true);
function lzLiteral(at,tiles){
  word(at,0x10+tiles.length*256);
  for(let i=0,p=at+4;i<tiles.length;i+=8){
    b[p++]=0;b.set(tiles.subarray(i,i+8),p);p+=8;
  }
}
const ids={},meta={};
for(let id=1;id<=10;id++){
  const at=0x1000+id*512,p=id*48;
  const tiles=new Uint8Array(288);
  tiles.fill(0x11,0,32);
  tiles.fill(0x22,128,160); // center of a 3x3 grid
  tiles[id+1]=0x12; // differing compressed content
  lzLiteral(at,tiles);
  word(p+36,cpu(at));word(p+40,cpu(palette));
  ids[id]='Item '+id;
  meta[id]={pocket:id===10?'TMs & HMs':'Items'};
}
const reader=R.createModernItemIconReader(b,0,{stride:48,names:ids},meta);
assert(reader.has(1));
assert.equal(reader.count,Object.keys(meta).length-1);
assert(!reader.has(10),'TM record is not taken as a direct item icon');
assert.equal(reader.get(999),null);
const pixels=reader.get(1);
assert.equal(pixels.length,24*24*4);
const rgba=(x,y)=>Array.from(pixels.subarray((y*24+x)*4,(y*24+x)*4+4));
assert.deepEqual(rgba(0,0),[255,0,0,255]);
assert.deepEqual(rgba(8,8),[0,255,0,255]);
assert.equal(rgba(23,23)[3],0);
assert.equal(R.readModernItemIcon(b,cpu(0xfffc),cpu(palette)),null);
assert.equal(R.readModernItemIcon(b,cpu(0x1200),cpu(0xfffe)),null);
word(0x1200,0x10+512*256);
assert.equal(reader.get(1),null,'incorrect decoded dimensions fail closed');
assert.equal(R.createModernItemIconReader(b,0,{stride:48,names:ids},{1:meta[1]}),null,'one pointer pair is not enough to support the ABI');
console.log('Modern GBA item icons passed');

// Explicit synthetic compiled machine table, TypeInfo palette pointers,
// and two distinct 3x3 SMOL streams in the original declaration order.
const machineItems={}, machineMoves={};
const itemLookup=0x6004, typeBase=0x7000, normalPal=0x9000;
const types=['Normal','Fighting','Flying','Poison','Ground','Rock','Bug','Ghost','Steel','Mystery','Fire','Water','Grass','Electric','Psychic','Ice','Dragon','Dark','Fairy','Stellar'];
const order=['Normal','Fire','Water','Electric','Grass','Ice','Fighting','Poison','Ground','Flying','Psychic','Bug','Rock','Ghost','Dragon','Dark','Steel','Mystery','Fairy'];
for(let i=0;i<24;i++){
  // TM25–TM50 are deliberately reserved/omitted, like a ROM with spare IDs.
  const isHm=i>=20, id=isHm?200+i:100+i;
  machineItems[id]={name:(isHm?'HM':'TM')+String(isHm?i-19:i+1).padStart(2,'0'),pocket:'TMs & HMs',description:'Valid machine'};
  machineMoves[i+1]={type:i%2?'Steel':'Fire'};
  view.setUint16(itemLookup+4*i,id,true);
  view.setUint16(itemLookup+4*i+2,i+1,true);
}
machineItems[120]={name:'TM21',pocket:'TMs & HMs'};
function textGba(str){return Uint8Array.from([...Array.from(str,c=>c==='?'?172:c.charCodeAt(0)+(c===c.toUpperCase()?122:116)),255]);}
for(let i=0;i<types.length;i++){
  const type=types[i],slot=typeBase+40*i,r=Math.max(0,order.indexOf(type));
  b.set(textGba(type==='Mystery'?'???':type),slot);
  word(slot+36,cpu(normalPal-32*r));
  view.setUint16(normalPal-32*r+2,r+1,true);
}
function smolLiteral(at,tile){
  word(at,1+(72<<4)+(144<<18));
  word(at+4,3<<19);
  b.fill(0x11,at+8+32*tile,at+8+32*(tile+1));
  b.set([0,144,1],at+296);
}
const hmPic=normalPal+32,tmPic=hmPic+300;
smolLiteral(hmPic,4);smolLiteral(tmPic,1);
word(0xa000,cpu(hmPic));word(0xa004,cpu(tmPic));
let directMachines=R.readModernMachineIconPairs(b,machineItems,machineMoves);
assert.equal(directMachines.size,24);
assert.deepEqual(directMachines.get(100),[cpu(tmPic),cpu(normalPal-32)]);
assert.deepEqual(directMachines.get(220),[cpu(hmPic),cpu(normalPal-32)]);
assert(!directMachines.has(120),'reserved blank machines must remain unassigned');
reader.registerMachines(directMachines);
assert.equal(reader.count,Object.keys(meta).length-1+directMachines.size);
word(0xa008,cpu(hmPic));word(0xa00c,cpu(tmPic));
assert.equal(R.readModernMachineIconPairs(b,machineItems,machineMoves),null,'ambiguous source reference must fail closed');
console.log('Modern GBA TM/HM pairing passed');
