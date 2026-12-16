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
function textGba(str){return Uint8Array.from([...Array.from(str,c=>c==='?'?172:c===' '?0:c.charCodeAt(0)+(c===c.toUpperCase()?122:116)),255]);}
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

// Old upstream Item ABI omits ItemInfo's final callback; pic and palette
// stay at +36/+40. Verify import itself, with and without RHHEXP and with a
// forked pocket numbering that cannot certify pricing/pockets.
function expansion14ItemRom(withRhh,forkPockets){
  const rom=new Uint8Array(2*1024*1024),v=new DataView(rom.buffer);
  const w=(at,value)=>v.setUint32(at,value>>>0,true),h=0x200,table=0x30000;
  const write=(at,str)=>rom.set(Buffer.from(str,'ascii'),at);
  const gba=(at,str)=>{
    const bytes=Array.from(str,c=>c===' '?0:c>='0'&&c<='9'?c.charCodeAt(0)+113:
      c>='A'&&c<='Z'?c.charCodeAt(0)+122:c>='a'&&c<='z'?c.charCodeAt(0)+116:0xad);
    rom.set([...bytes,255],at);
  };
  write(0xa0,'EXPANSION QA');write(0xac,'BPEE');rom[0xb2]=0x96;
  w(h,2);w(h+4,2);write(h+8,'pokemon emerald version');
  w(h+188,cpu(0x10000));w(h+112,151);
  w(h+136,3500);w(h+140,3900);w(h+144,0x234);w(h+148,0x238);
  w(h+200,cpu(table));
  const names=['','Poke Ball','Great Ball','Ultra Ball','Master Ball','Potion','Oran Berry','Old Rod'];
  if(withRhh){
    const f=0x500;write(f,'RHHEXP');rom[f+6]=1;rom[f+7]=14;rom[f+8]=3;
    v.setUint16(f+10,300,true);v.setUint16(f+12,151,true);v.setUint16(f+20,430,true);
  }
  for(let id=1;id<=421;id++){
    const p=table+44*id,text=0x50000+id*112,img=0x90000+id*320,colors=img+288;
    // SMOL: literal 144 words => 299-byte stream plus alignment.
    const pic=0xb5000+id*320;
    let name=names[id]||'Example Item '+id;
    gba(text,name);gba(text+36,'This test item has a clear original description '+id+'.');
    w(p,id===7?0:id*10);w(p+12,cpu(text+36));w(p+20,cpu(text));
    rom[p+30]=(forkPockets?(id<=4?7:6):(id<=4?1:id===6?3:id===7?4:0))<<3;
    w(p+36,cpu(pic));w(p+40,cpu(colors));
    w(pic,1+(72<<4)+(144<<18));w(pic+4,3<<19);
    rom.fill(0x21,pic+8,pic+32);rom.set([0,144,1],pic+296);
    v.setUint16(colors+2,0x1f,true);v.setUint16(colors+4,0x3e0,true);
  }
  return rom;
}
const older=R.importRom(expansion14ItemRom(true,false));
assert.equal(older.rhh.version,'1.14.3');
assert.equal(older.data.itemDetails[1].pocket,'Poké Balls');
assert.equal(older.data.itemDetails[7].price,0);
assert.equal(older.itemIcons.count,421);
assert.equal(older.itemIcons.get(420).length,24*24*4);
const fork=R.importRom(expansion14ItemRom(true,true));
assert.equal(fork.data.itemDetails[1].price,undefined);
assert.equal(fork.itemIcons.get(420).length,24*24*4);
const noRhh=R.importRom(expansion14ItemRom(false,false));
assert.equal(noRhh.rhh,null);
assert.equal(noRhh.itemIcons.get(1).length,24*24*4);
assert.equal(noRhh.itemIcons.has(420),false,'without a validated count the existing name-table limit still applies');
console.log('Expansion 1.14 Item ABI and missing-count behavior passed');

// The older move ABI has zero-based categories. Priority sits at +20
// under the GBA compiler layout; +16 carries unrelated bits.
const legacyMoves={
  1:['Pound',1,0,40,100,35,0],2:['Tackle',1,0,40,100,35,0],
  3:['Quick Attack',1,0,40,100,30,1],4:['Flamethrower',11,1,90,100,15,0],
  5:['Ice Beam',16,1,90,100,10,0],6:['Thunderbolt',14,1,90,100,15,0],
  7:['Swords Dance',1,2,0,0,20,0],8:['Growl',1,2,0,100,40,0],
  9:['Protect',1,2,0,0,10,4],10:['Focus Punch',2,0,150,100,20,-3],
  11:['Counter',2,0,1,100,20,-5],12:['Tail Whip',1,2,0,100,30,0],
};
function syntheticMoveDetails(stride,categoryBase,scramblePriority){
  const mb=new Uint8Array(4096),dv=new DataView(mb.buffer),names={};
  mb.set(textGba('A reliable detail description'),1500);
  for(const [id,[name,type,category,power,accuracy,pp,priority]] of Object.entries(legacyMoves)){
    const p=+id*stride;names[id]=name;
    dv.setUint32(p+4,cpu(1500),true);
    dv.setUint16(p+10,type|((category+categoryBase)<<5)|(power<<7),true);
    mb[p+12]=accuracy;mb[p+14]=pp;mb[p+16]=9;mb[p+20]=scramblePriority?7:priority&15;
  }
  return R.readModernMoveDetails(mb,0,{stride,names},[null,...types]);
}
for(const [stride,categoryBase] of [[60,0],[64,1]]){
  const m=syntheticMoveDetails(stride,categoryBase,false);
  assert.deepEqual([m[1].type,m[1].category,m[1].power,m[1].accuracy,m[1].pp,m[1].priority],
    ['Normal','Physical',40,100,35,0]);
  assert.deepEqual([m[4].type,m[4].category,m[4].power,m[4].accuracy,m[4].pp],
    ['Fire','Special',90,100,15]);
  assert.equal(m[3].priority,1);
  assert.equal(m[7].category,'Status');
  assert.equal(m[10].priority,-3);
}
assert.equal(syntheticMoveDetails(60,1,false),null);
assert.equal(syntheticMoveDetails(60,0,true)[10].priority,undefined);
// Older compiled type tables can have no Mystery palette. Fairy moves
// then follow Steel without a gap; mismatched gaps still fail closed.
word(0xa008,0);word(0xa00c,0);
word(typeBase+40*types.indexOf('Mystery')+36,0);
word(typeBase+40*types.indexOf('Fairy')+36,cpu(normalPal-17*32));
assert.equal(R.readModernMachineIconPairs(b,machineItems,machineMoves).size,24);
word(typeBase+40*types.indexOf('Fairy')+36,cpu(normalPal-18*32));
assert.equal(R.readModernMachineIconPairs(b,machineItems,machineMoves),null);
console.log('Expansion 1.14 move categories, signed priority and compact TM/HM palettes passed');
