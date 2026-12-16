const assert=require('node:assert/strict');
const {scanExpansionTrainerTeams}=require('../gba-rom-import.js');
const BASE=0x380, TABLE=52, MON=36, SLOTS=32, PARTY=0x5000;
const limits={species:512,moves:900,items:200,abilities:100};
function fixture(banks=2,base=BASE,legacy=false){
  const row=legacy?48:TABLE;
  const b=Buffer.alloc(0x9000);
  for(let bank=0;bank<banks;bank++){
    for(let i=1;i<SLOTS;i++){
      if(i===18)continue;
      const p=base+(bank*SLOTS+i)*row, q=PARTY+(bank*SLOTS+i)*MON*2;
      b.writeUInt32LE(0x08000000+q,p+8);
      if(legacy){
        b[p+20]=1+(i%8);b[p+22]=i%8;b[p+34]=i%2;b[p+35]=2;b[p+36]=2;
      }else{
        b[p+28]=1+(i%8);b[p+30]=0x40|(i%2);b[p+32]=i%8;
      }
      b.set([0xbb+(i%26),0x2d,0xbb+(Math.floor(i/26)),0xff],p+(legacy?23:33));
      for(let slot=0;slot<2;slot++){
        const m=q+slot*MON;
        b.writeUInt16LE(11+slot,m+12);b.writeUInt16LE(120+i+bank+slot,m+20);
        b.writeUInt16LE(2,m+22);b.writeUInt16LE(3,m+24);
        b[m+26]=10+i+bank;b[m+29]=0x80;
      }
    }
  }
  return b;
}
const names={species:{121:{name:'Example'}},moves:{11:'Move Test'},items:{2:'Item Test'},abilities:{3:'Ability Test'}};
for(const offset of [BASE,0x948]){
  const b=fixture(2,offset), h=scanExpansionTrainerTeams(b,limits,names);
  assert.ok(h);
  assert.equal(h.profile,'expansion-trainer52-mon36');
  assert.deepEqual([h.slots,h.banks,h.teams.length],[32,2,31]);
  assert.equal(h.teams[0].constant,'TRAINER_NONE');
  assert.equal(h.teams[1].name,'B&A');
  assert.equal(h.teams[1].trainerId,1);
  assert.equal(h.teams.some(t=>t.trainerId===18),false);
  assert.equal(h.teams[1].party[0].species,'Example');
  assert.deepEqual(h.teams[1].party[0].moves,['Move Test']);
  assert.equal(h.teams[1].party[0].fields.Ability,'Ability Test');
  assert.equal(h.teams[1].party[0].fields.Shiny,'Yes');
  assert.equal(h.teams[1].compiledVariants[0].party[0].speciesId,122);
  assert.equal(h.teams[1].compiledVariants[0].ordinal,2);
  assert.equal(h.teams[1].locations,undefined);
}
const b=fixture(1);
const standalone=scanExpansionTrainerTeams(b,limits,{});
assert.ok(standalone&&standalone.banks===1);
assert.equal(standalone.teams[1].party[0].species,'Species #121');
const tiny=Buffer.from(b);tiny.writeUInt32LE(0x08ffffff,BASE+2*TABLE+8);
assert.equal(scanExpansionTrainerTeams(tiny,limits,{}),null);
const corrupt=fixture();corrupt[PARTY+(SLOTS+15)*MON*2+26]=0;
assert.equal(scanExpansionTrainerTeams(corrupt,limits,{}),null);
const ambiguous=Buffer.alloc(0x14000);fixture(1).copy(ambiguous);
const another=fixture(1);
for(let i=1;i<SLOTS;i++){
  if(i===18)continue;
  const p=BASE+i*TABLE;
  another.writeUInt32LE(0x0800a000+PARTY+i*MON*2,p+8);
}
another.copy(ambiguous,0xa000);
assert.equal(scanExpansionTrainerTeams(ambiguous,limits,{}),null);
assert.equal(scanExpansionTrainerTeams(Buffer.alloc(0x8000),limits,{}),null);
for(const legacyBase of [0x65c,0x974]){
  const old=fixture(2,legacyBase,true);
  const probe=scanExpansionTrainerTeams(old,{...limits,version:'unrelated'},names);
  assert.ok(probe,'source-defined ABI is selected without any release identity');
  assert.equal(probe.profile,'expansion-trainer48-mon36');
  assert.deepEqual([probe.slots,probe.banks,probe.teams.length],[32,2,31]);
  assert.equal(probe.teams[1].name,'B&A');
  assert.equal(probe.teams[1].classId,2);
  assert.equal(probe.teams[1].portraitId,1);
  assert.equal(probe.teams[1].battleType,'Doubles');
  assert.equal(probe.teams[1].party[0].species,'Example');
  assert.equal(probe.teams[1].compiledVariants[0].party[0].speciesId,122);
  const damaged=Buffer.from(old);damaged[legacyBase+9*48+36]=7;
  assert.strictEqual(scanExpansionTrainerTeams(damaged,limits,{}),null);
}
const mixed=Buffer.alloc(0x14000); fixture(1).copy(mixed);
const unrelated=fixture(1,BASE,true);
for(let i=1;i<SLOTS;i++){
  if(i===18)continue;
  unrelated.writeUInt32LE(0x0800a000+PARTY+i*MON*2,BASE+i*48+8);
}
unrelated.copy(mixed,0xa000);
assert.strictEqual(scanExpansionTrainerTeams(mixed,limits,{}),null);
console.log('Both Expansion trainer layouts, relocation, ambiguity, variants and pointer bounds passed');
