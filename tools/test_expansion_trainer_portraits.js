const assert=require('node:assert/strict');
const {scanExpansionTrainerPortraits}=require('../gba-rom-import.js');
const teams=Array.from({length:14},(_,portraitId)=>({portraitId}));
function authored(base){
  const b=Buffer.alloc(0x8000);
  const addr=off=>0x08000000+off;
  for(let i=0;i<14;i++){
    const d=0x1100+i*20, back=0x1600+i*20, pal=0x2000+i*32, img=0x4000+i*16;
    b.writeUInt32LE(addr(d),base+i*8);
    b.writeUInt32LE(addr(back),base+i*8+4);
    b.writeUInt32LE(addr(img),d);
    b.writeUInt32LE(addr(pal),d+4);
    b.writeUInt16LE(512,d+16);
    b[back]=8;
    b.writeUInt32LE(addr(img),back+4);
    b.writeUInt32LE(addr(pal),back+12);
    b.writeUInt32LE(addr(d),back+16);
    b.writeUInt16LE(i+1,pal+2);
    b.writeUInt32LE((512<<4)|1|(1<<18),img);
    b.writeUInt32LE(3<<19,img+4);
    b.writeUInt16LE(0x1111,img+8);
    b.set([0xff,7,1],img+10);
  }
  return b;
}
for(const base of [0x328,0x7b4]){
  const b=authored(base), found=scanExpansionTrainerPortraits(b,teams);
  assert.ok(found);
  assert.equal(found.count,14);
  assert.deepEqual([...found.read(1).slice(0,4)],[16,0,0,255]);
  assert.equal(found.read(14),null);
  const dup=Buffer.from(b);b.copy(dup,0xa40,base,base+14*8);
  assert.equal(scanExpansionTrainerPortraits(dup,teams),null);
  const bad=Buffer.from(b);bad.writeUInt32LE(0x0800ffff,base+12*8);
  bad.writeUInt32LE(0x0800ffff,base+13*8);
  assert.equal(scanExpansionTrainerPortraits(bad,teams),null);
}
assert.equal(scanExpansionTrainerPortraits(authored(0x328),teams.slice(0,10)),null);
console.log('Expansion trainer portrait pointer, relocation, decoding and ambiguity tests passed');
