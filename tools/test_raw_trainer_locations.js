const assert=require('node:assert/strict');
const {readDirectTrainerLocations,findExpansionRematchLocations,markTrainerRematchFamilies}=require('../gba-rom-import.js');
const ptr=x=>0x08000000+x;
const b=Buffer.alloc(0x7000);
const teams=Array.from({length:12},(_,i)=>({trainerId:i+1}));
const maps=[{header:0x100,mapGroup:0,mapNumber:1,name:'One'},
  {header:0x120,mapGroup:0,mapNumber:2,name:'Two'}];
function object(event,i,type,entry){
  const p=event+24*i;b[p]=i+1;b.writeUInt16LE(type,p+12);b.writeUInt32LE(ptr(entry),p+16);
}
function battle(p,id,second=0,flags=0x24){
  b[p]=0x5c;b[p+1]=flags;b.writeUInt16LE(id,p+3);b.writeUInt32LE(ptr(0x1500),p+9);
  if(second){b.writeUInt16LE(second,p+18);b.writeUInt32LE(ptr(0x1500),p+24);}
}
for(let i=0;i<2;i++){
  const h=maps[i].header, events=0x200+i*0x20, obj=0x300+i*0x100;
  b.writeUInt32LE(ptr(events),h+4);b[events]=i===0?5:2;b.writeUInt32LE(ptr(obj),events+4);
}
object(0x300,0,1,0x600);battle(0x600,1);
object(0x300,1,1,0x640);battle(0x640,2);
object(0x400,0,1,0x680);battle(0x680,3);
object(0x400,1,1,0x6c0);battle(0x6c0,4);
// A call returns into the same event script; conditional goto then splits.
object(0x300,2,0,0x700);
b[0x700]=0x04;b.writeUInt32LE(ptr(0x800),0x701);b[0x800]=0x5a;b[0x801]=3;
b[0x705]=0x2b;b.writeUInt16LE(1,0x706);
b[0x708]=0x06;b[0x709]=1;b.writeUInt32LE(ptr(0x840),0x70a);
battle(0x70e,5);battle(0x840,6,7);
// Cycles and opaque native call are never traversed past.
object(0x300,3,0,0x880);
b[0x880]=5;b.writeUInt32LE(ptr(0x880),0x881);battle(0x885,8);
object(0x300,4,0,0x8c0);
b[0x8c0]=0x23;b.writeUInt32LE(ptr(0xa00),0x8c1);battle(0x8c5,9);
// Valid coordinate trigger and map conditional subtable are explicit roots.
b[0x220+2]=1;b.writeUInt32LE(ptr(0x1600),0x220+12);b.writeUInt32LE(ptr(0x900),0x160c);battle(0x900,10);
b.writeUInt32LE(ptr(0x1700),0x120+8);b[0x1700]=2;b.writeUInt32LE(ptr(0x1720),0x1701);
b.writeUInt16LE(0x4000,0x1720);b.writeUInt32LE(ptr(0x940),0x1724);battle(0x940,11);
const warnings=[];
readDirectTrainerLocations(b,maps,teams,warnings);
for(let id=1;id<=4;id++)assert.equal(teams[id-1].locations[0].method,'Direct trainer battle');
for(let id=5;id<=7;id++)assert.equal(teams[id-1].locations[0].method,'Object event trainer script');
assert.equal(teams[7].locations,undefined);
assert.equal(teams[8].locations,undefined);
assert.equal(teams[9].locations[0].method,'Coordinate event trainer script');
assert.equal(teams[10].locations[0].method,'Map event trainer script');
assert(warnings.some(v=>v.includes('9 trainers')));
// Legacy mode 4 is a static double battle, not a modern early-rival bit.
// Use an exact 40-byte payload at EOF and omit the dynamic rematch mode.
const older=b.subarray(0,0x7028);
const legacy=Buffer.alloc(0x7028);older.copy(legacy);
legacy.writeUInt32LE(ptr(0x7000),0x300+16);
b.copy(legacy,0x7000,0x600,0x628);legacy[0x7001]=0x45;
legacy[0x641]=0x56;
const oldTeams=Array.from({length:12},(_,i)=>({trainerId:i+1}));
readDirectTrainerLocations(legacy,maps,oldTeams,[],'expansion-trainer48-mon36');
assert.equal(oldTeams[0].locations[0].method,'Direct trainer battle');
assert.equal(oldTeams[1].locations,undefined);
const newTeams=Array.from({length:12},(_,i)=>({trainerId:i+1}));
readDirectTrainerLocations(legacy,maps,newTeams,[],'expansion-trainer52-mon36');
assert.equal(newTeams[0].locations,undefined);
function indexed(stride,offset=0x2400){
  const bytes=Buffer.alloc(0x7000), authored=[], links=new Map(), rows=new Map();
  const headers=Array.from({length:8},(_,i)=>({header:0x500+i*0x20,mapGroup:1,mapNumber:i,name:'Map '+i}));
  for(let i=0;i<26;i++){
    const id=2*i+1, base=offset+i*stride, m=headers[i%8], name='Trainer '+id;
    rows.set(id,{trainerId:id,name});rows.set(id+1,{trainerId:id+1,name});
    links.set(id,new Map([[i,{mapGroup:m.mapGroup,mapNumber:m.mapNumber}]]));
    bytes.writeUInt16LE(id,base);bytes.writeUInt16LE(id+1,base+2);
    bytes.writeUInt16LE(m.mapGroup,base+10);bytes.writeUInt16LE(m.mapNumber,base+12);
    authored.push(id);
  }
  bytes[0x100]=1;bytes[0x101]=0x48;bytes.writeUInt32LE(ptr(offset),0x108);
  return {bytes,headers,rows,links,authored};
}
for(const stride of [14,16]){
  const a=indexed(stride);
  const result=findExpansionRematchLocations(a.bytes,a.headers,a.rows,a.links);
  assert(result&&result.rows.length===26&&result.stride===stride);
  assert.deepEqual(result.rows.map(r=>r.base),a.authored);
  assert.equal(result.rows[10].map.name,'Map 2');
  assert.deepEqual(result.rows[10].ids,[21,22]);
  assert.equal(findExpansionRematchLocations(a.bytes,a.headers,a.rows,new Map()),null);
  a.bytes.copy(a.bytes,0x3800,0x2400,0x2400+26*stride);
  a.bytes[0x110]=1;a.bytes[0x111]=0x48;a.bytes.writeUInt32LE(ptr(0x3800),0x118);
  assert.equal(findExpansionRematchLocations(a.bytes,a.headers,a.rows,a.links),null);
}
console.log('Static trainer wrappers, explicit event roots, second opponents, cycles, and rematch agreement passed');

const people=new Map([
  [101,{name:'Valerie',classId:14,portraitId:31}],[102,{name:'Valerie',classId:14,portraitId:31}],
  [111,{name:'Valerie',classId:71,portraitId:109}],[120,{name:'Valerie',classId:14,portraitId:31}]
]);
markTrainerRematchFamilies([{base:101,ids:[101,102],names:true},{base:111,ids:[111,120],names:true}],people);
assert.equal(people.get(101).rematchFamilyId,101);
assert.equal(people.get(102).rematchSequence,1);
assert.equal(people.get(111).rematchFamilyId,undefined);
assert.equal(people.get(120).rematchFamilyId,undefined,'Similar names are not evidence of family membership');
const duplicate=new Map([1,2,3].map(id=>[id,{name:'Shared',classId:1,portraitId:2}]));
markTrainerRematchFamilies([{base:1,ids:[1,2],names:true},{base:2,ids:[2,3],names:true}],duplicate);
assert.equal(duplicate.get(2).rematchFamilyId,undefined,'Conflicting compiled families must not be combined');
console.log('Verified rematch family grouping excludes lookalikes and conflicting rows');
