'use strict';
const assert=require('assert');
const {readDirectItemLocations}=require('../gba-rom-import.js');
const b=new Uint8Array(4096), dv=new DataView(b.buffer), ROM=0x08000000;
const u16=(where,value)=>dv.setUint16(where,value,true),u32=(where,value)=>dv.setUint32(where,value,true);
const ptr=(where,address)=>u32(where,ROM+address);
const itemDetails={1:{name:'Potion'},2:{name:'Antidote'},3:{name:'Ether'}};
const maps=[];
for(let i=0;i<2;i++){
  const h=0x100+i*0x100,l=h+0x24,ev=h+0x40,o=h+0x60,bg=h+0xd8;
  maps.push({header:h,mapGroup:0,mapNumber:i,name:'Fixture '+i});
  ptr(h,l);ptr(h+4,ev);u32(l,12);u32(l+4,12);
  b[ev]=4;b[ev+3]=2;ptr(ev+4,o);ptr(ev+16,bg);
  // A valid one-shot shared item-ball script on each of two records/map.
  for(let j=0;j<2;j++){
    const e=o+24*j;b[e]=j+1;u16(e+4,j+1);u16(e+6,4);b[e+10]=j+2;
    u16(e+14,1);ptr(e+16,0x400);u16(e+20,100+j);
  }
  // Direct fixed gift script plus conditional mart, both beginning at NPC object.
  let a=o+48;b[a]=3;u16(a+4,3);u16(a+6,4);ptr(a+16,0x430);u16(a+20,120);
  a+=24;b[a]=4;u16(a+4,4);u16(a+6,4);ptr(a+16,0x460);
  // One real hidden item and one out-of-map entry.
  u16(bg,5);u16(bg+2,6);b[bg+5]=7;u32(bg+8,(3<<24)|(17<<11)|2);
  u16(bg+12,99);u16(bg+14,6);b[bg+17]=7;u32(bg+20,(1<<24)|3);
}
b[0x400]=0x23;ptr(0x401,0x511);
b.set([0x1a,0,0x80,0x0d,0x80,0x1a,1,0x80,9,0x80,9,1,2],0x405);
b.set([0x1a,0,0x80,3,0,0x1a,1,0x80,4,0,9,1,2],0x430);
// lock; checkflag; goto_if true; pokemart null (dynamic); end
b.set([0x6a,0x2b,1,0,6,1],0x460);ptr(0x466,0x480);b[0x46a]=0x86;b[0x46f]=2;
b[0x480]=0x86;ptr(0x481,0x4a0);u16(0x4a0,1);u16(0x4a2,2);u16(0x4a4,0);
const result=readDirectItemLocations(b,maps,itemDetails,[]);
assert.deepStrictEqual(result,{fixedPickups:6,hiddenPickups:2,scriptedGifts:0,shopStock:4,maps:2});
assert(itemDetails[1].locations.some(l=>l.x===2&&l.quantity===3));
assert(itemDetails[2].locations.some(l=>l.kind==='hiddenPickups'&&l.x===5&&l.y===6&&l.quantity===3));
assert(itemDetails[2].locations.some(l=>l.kind==='shopStock'&&l.conditional));
assert(itemDetails[3].locations.every(l=>l.kind==='fixedPickups'&&l.quantity===4));
const malformed=JSON.parse(JSON.stringify(itemDetails));Object.values(malformed).forEach(it=>delete it.locations);
b[0x405]=0xff;u16(0x4a4,99); // Break shared script and mall terminator.
const rejected=readDirectItemLocations(b,maps,malformed,[]);
assert.equal(rejected.fixedPickups,2);
assert.equal(rejected.shopStock,0);
assert(!malformed[1].locations);
console.log('GBA item locations: mapped pickups and conditional mart, rejected bad records');

// An object wrapper calls a gift subroutine and then a shop subroutine. It
// branches only from an explicitly decoded checkflag; duplicate results
// from two map objects do not collapse across distinct maps.
for(let i=0;i<2;i++){
  const ev=0x140+i*0x100,o=0x160+i*0x100,a=o+4*24;
  b[ev]=5;b[a]=5;u16(a+4,6);u16(a+6,7);ptr(a+16,0x600);
}
b[0x600]=4;ptr(0x601,0x620);b[0x605]=4;ptr(0x606,0x650);b[0x60a]=2;
// Set a known item, then (if appropriate) explicitly assign its quantity.
b.set([0x16,0,0x80,3,0,0x2b,1,0,6,1],0x620);ptr(0x62a,0x640);
b[0x62e]=3;
b.set([0x1a,1,0x80,2,0,9,0,3],0x640);
b[0x650]=0x86;ptr(0x651,0x670);b[0x655]=3;
u16(0x670,2);u16(0x672,3);u16(0x674,0);
const wrapped={1:{name:'Potion'},2:{name:'Antidote'},3:{name:'Ether'}};
const additional=readDirectItemLocations(b,maps,wrapped,[]);
assert.equal(additional.scriptedGifts,2);
assert.equal(additional.shopStock,4);
assert(wrapped[3].locations.some(l=>l.kind==='scriptedGifts'&&l.x===6&&l.y===7&&l.quantity===2&&l.conditional));
assert(wrapped[3].locations.some(l=>l.kind==='shopStock'));
const blocked={1:{name:'Potion'},2:{name:'Antidote'},3:{name:'Ether'}};
b[0x640]=0x23; // Opaque native command invalidates the gift path.
b[0x650]=5;ptr(0x651,0x650); // Loop never reaches a mart operation.
const safe=readDirectItemLocations(b,maps,blocked,[]);
assert.equal(safe.scriptedGifts,0);assert.equal(safe.shopStock,0);
console.log('GBA item locations: bounded wrapped shop and conditional gift scripts passed');

// Older BgEvent records have two halfwords and an implicit single item.
for(let i=0;i<2;i++){
  const bg=0x1d8+i*0x100;u16(bg+8,2);u16(bg+10,300+i);
}
const legacyDetails={1:{name:'Potion'},2:{name:'Antidote'},3:{name:'Ether'}};
readDirectItemLocations(b,maps,legacyDetails,[],true);
assert.equal(legacyDetails[2].locations.filter(l=>l.kind==='hiddenPickups').length,2);
assert(legacyDetails[2].locations.filter(l=>l.kind==='hiddenPickups').every(l=>l.quantity===1));
console.log('Legacy two-halfword hidden item ABI passed');
