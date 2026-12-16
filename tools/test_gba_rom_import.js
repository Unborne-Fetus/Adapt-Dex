'use strict';
const assert=require('assert');
const R=require('../gba-rom-import.js');
const enc=new TextEncoder();
function put32(b,o,n){b[o]=n&255;b[o+1]=n>>>8&255;b[o+2]=n>>>16&255;b[o+3]=n>>>24&255;}
function put16(b,o,n){b[o]=n&255;b[o+1]=n>>>8&255;}
function writeAscii(b,o,s){for(let i=0;i<s.length;i++)b[o+i]=s.charCodeAt(i);}
function writeGba(b,o,s){for(let i=0;i<s.length;i++){let v=s.charCodeAt(i);b[o+i]=v>=65&&v<=90?0xBB+v-65:v>=97&&v<=122?0xD5+v-97:v>=48&&v<=57?0xA1+v-48:0;}b[o+s.length]=0xFF;}
// Compiled prose must retain punctuation that carries battle mechanics.
function abilityBytes(str){
  const glyph={' ':0,';':0x36,'%':0x5b,'+':0x2e,'/':0xba,'(':0x5c,')':0x5d,
    '.':0xad,'-':0xae,'×':0xb9,',':0xb8,'\n':0xfe};
  return Array.from(str,c=>{
    if(Object.prototype.hasOwnProperty.call(glyph,c))return glyph[c];
    const n=c.charCodeAt(0);
    if(n>=65&&n<=90)return 0xbb+n-65;
    if(n>=97&&n<=122)return 0xd5+n-97;
    if(n>=48&&n<=57)return 0xa1+n-48;
    throw new Error('Missing synthetic GBA glyph: '+c);
  });
}
function readAbilityBytes(array){
  const rom=new Uint8Array(512);rom.set(array,64);return R.readAbilityDescription(rom,0x08000040,240);
}
const compactAbility='Contact burns foes; Attract ignores gender; Fire 1.15x.';
assert.equal(readAbilityBytes([...abilityBytes(compactAbility),0xff]),compactAbility);
assert.equal(R.clarifyAbilityDescription(compactAbility),
  'Contact can burn the opposing Pokémon. Attract works regardless of gender. Fire-type damage is 1.15× normal.');
const exactChance='10% chance to heal 1/6 HP (+2 Speed); foes take 1.2× damage.';
assert.equal(readAbilityBytes([...abilityBytes(exactChance),0xff]),exactChance);
assert.equal(R.clarifyAbilityDescription(exactChance),exactChance);
const constrained='Contact burns foes only if below 50% HP; Fire 1.15x.';
assert.equal(R.clarifyAbilityDescription(constrained),
  'Contact burns foes only if below 50% HP. Fire-type damage is 1.15× normal.');
assert.equal(R.clarifyAbilityDescription('Fire deals 50% less damage; comes at a cost'),
  'Fire deals 50% less damage; comes at a cost');
assert.equal(readAbilityBytes([0xfc,4,0xb8,0xfd,0xff,...abilityBytes(exactChance),0xff]),exactChance);
assert.equal(readAbilityBytes([...abilityBytes('Raises '),0xfc,0x0c,0xfb,...abilityBytes('2 Speed.'),0xff]),'Raises +2 Speed.');
const unresolved=readAbilityBytes([...abilityBytes('Changes '),0xfd,1,...abilityBytes('; Fire 1.15x.'),0xff]);
assert.equal(unresolved,'Changes [unresolved text]; Fire 1.15x.');
assert.equal(R.clarifyAbilityDescription(unresolved),unresolved);
assert.equal(readAbilityBytes([...abilityBytes('No text terminator')]),'');
function baseRom(){
  let b=new Uint8Array(1024*1024);
  b.fill(255);b[0xB2]=0x96;
  writeAscii(b,0xA0,'BRISK TEST');writeAscii(b,0xAC,'BPEE');
  let gf=0x200,h=0x300,species=0x10000;
  put32(b,gf,2);put32(b,gf+4,2);writeAscii(b,gf+8,'pokemon emerald version');
  put32(b,gf+188,0x08000000+species);
  put32(b,gf+112,150);b[gf+118]=10;
  writeAscii(b,h,'RHHEXP');b[h+6]=1;b[h+7]=17;b[h+8]=0;
  put16(b,h+10,934);put16(b,h+12,300);put16(b,h+14,319);put16(b,h+20,874);
  let names=['','Bulbasaur','Ivysaur','Venusaur'];
  for(let i=1;i<29;i++){
    let p=species+i*200;
    [45,49,49,45,65,65,12,4].forEach((v,k)=>b[p+k]=v);
    writeGba(b,p+48,names[i]||('Species'+i));
  }
  const moveBase=0x20000,itemBase=0x30000,abilityBase=0x40000,nameBase=0x60000;
  // Actual current GF ROM header offsets from pokeemerald-expansion.
  put32(b,gf+136,3500);put32(b,gf+140,3900);
  put32(b,gf+144,0x234);put32(b,gf+148,0x238);
  put32(b,gf+200,0x08000000+itemBase);
  put32(b,gf+204,0x08000000+moveBase);
  put32(b,h+16,0x08000000+abilityBase);
  const moveNames=['','Pound','Karate Chop','Double Slap'];
  const itemNames=['','Master Ball','Ultra Ball','Great Ball'];
  const abilityNames=['','Stench','Drizzle','Speed Boost'];
  for(let i=1;i<26;i++){
    let mo=nameBase+i*128,io=mo+40,ao=abilityBase+i*28;
    writeGba(b,mo,moveNames[i]||'Custom Move '+i);
    writeGba(b,io,itemNames[i]||'Custom Item '+i);
    writeGba(b,ao,abilityNames[i]||'Ability '+i);
    put32(b,moveBase+i*32,0x08000000+mo);
    put32(b,itemBase+i*64+20,0x08000000+io);
  }
  return b;
}

// The synthetic prose occupies deliberately different record offsets from
// the fixture used in integration. A second equally plausible prose column
// must never produce an arbitrary selection. Blank records stay blank.
function installSyntheticProse(rom,ambiguous){
  const itemStride=64,speciesStride=200,descBase=0x90000;
  for(let id=1;id<=28;id++){
    const a=descBase+id*320;
    writeGba(rom,a,'An original test creature who plays near copper reeds '+id);
    put32(rom,0x10000+id*speciesStride+144,0x08000000+a);
    if(ambiguous){
      writeGba(rom,a+80,'There is more than one plausible encyclopedia column '+id);
      put32(rom,0x10000+id*speciesStride+172,0x08000000+a+80);
    }
    if(id<=25){
      writeGba(rom,a+160,'Use this kit to clean the copper lamp '+id);
      put32(rom,0x30000+id*itemStride+44,0x08000000+a+160);
      if(ambiguous){
        writeGba(rom,a+240,'A separate plausible item description here '+id);
        put32(rom,0x30000+id*itemStride+52,0x08000000+a+240);
      }
    }
  }
  // One untrustworthy record can't replace the validated field or hide a name.
  put32(rom,0x10000+17*speciesStride+144,0x07ffffff);
  put32(rom,0x30000+17*itemStride+44,0x09ffffff);
}
const prose=baseRom();installSyntheticProse(prose,false);
const proseScan=R.importRom(prose);
assert.strictEqual(proseScan.data.species[1].pokedexEntry,
  'An original test creature who plays near copper reeds 1');
assert.strictEqual(proseScan.data.itemDetails[1].description,
  'Use this kit to clean the copper lamp 1');
assert(!proseScan.data.species[17].pokedexEntry);
assert.strictEqual(proseScan.data.itemDetails[17].name,'Custom Item 17');
assert(!proseScan.data.itemDetails[17].description);
assert(!proseScan.complete,'Description recovery does not certify a complete reference index');
// Modern ItemInfo can be verified independently of the ROM title. A
// mismatched pocket in a familiar item invalidates the entire ABI guess.
function modernItemRom(wrongPocket){
  const b=baseRom();
  const table=0xa0000,names=['','Master Ball','Ultra Ball','Great Ball','Potion','Oran Berry','Old Rod'];
  put32(b,0x200+200,0x08000000+table);
  b.fill(0,table,table+48*26);
  for(let id=1;id<=25;id++){
    const p=table+48*id,text=0xb0000+160*id;
    writeGba(b,text,names[id]||'Shiny Test Kit '+id);
    put32(b,p+20,0x08000000+text);
    writeGba(b,text+48,'A handy kit for the train journey '+id);
    put32(b,p+12,0x08000000+text+48);
    put32(b,p,id===6?0:id*65);
    b[p+30]=((id<=3?1:id===5?(wrongPocket?1:3):id===6?4:0)<<3)|1;
  }
  return b;
}
const modernItemScan=R.importRom(modernItemRom(false));
assert.strictEqual(modernItemScan.data.itemDetails[1].price,65);
assert.strictEqual(modernItemScan.data.itemDetails[1].pocket,'Poké Balls');
assert.strictEqual(modernItemScan.data.itemDetails[5].pocket,'Berries');
assert.strictEqual(modernItemScan.data.itemDetails[6].price,0);
assert.strictEqual(modernItemScan.data.itemDetails[6].pocket,'Key Items');
const badPocketItemScan=R.importRom(modernItemRom(true));
assert(badPocketItemScan.data.itemDetails[5].description);
assert.strictEqual(badPocketItemScan.data.itemDetails[5].price,undefined);
assert.strictEqual(proseScan.data.itemDetails[1].price,undefined);
const ambiguousProse=baseRom();installSyntheticProse(ambiguousProse,true);
const ambiguousProseScan=R.importRom(ambiguousProse);
assert(!ambiguousProseScan.data.species[1].pokedexEntry);
assert(!ambiguousProseScan.data.itemDetails);

// Verify that a ROM which replaces the first three Kanto starters can
// still reveal its Fakémon without depending on Bulbasaur name anchors.
const replaced=baseRom();
writeGba(replaced,0x10000+1*200+48,'Copperhawk');
writeGba(replaced,0x10000+2*200+48,'Mistwing');
writeGba(replaced,0x10000+3*200+48,'Ironfang');
const replacedScan=R.importRom(replaced);
assert.strictEqual(replacedScan.data.species['1'].name,'Copperhawk');
assert.strictEqual(replacedScan.data.species['2'].name,'Mistwing');
assert.strictEqual(replacedScan.counts.species,28);
assert(replacedScan.warnings.some(w=>w.includes('nonstandard SpeciesInfo')));

// A shifted expansion type enum is determined from several recognizable
// entries; modified species still get their actual compiled type bytes.
for(const modern of [false,true]){
  const types=baseRom(),start=0x10000,stride=200;
  for(const [id,name,t] of [[4,'Charmander',10],[7,'Squirtle',11],[25,'Pikachu',13],[63,'Abra',14],[74,'Geodude',5]]){
    let p=start+id*stride;
    [45,49,49,45,65,65,t+Number(modern),t+Number(modern)].forEach((v,k)=>types[p+k]=v);
    writeGba(types,p+48,name);
  }
  for(let id=1;id<=3;id++){types[start+id*stride+6]=12+Number(modern);types[start+id*stride+7]=3+Number(modern);}
  types[start+5*stride+6]=types[start+5*stride+7]=16+Number(modern);
  const imported=R.importRom(types);
  assert.deepStrictEqual(imported.data.species['1'].types,['Grass','Poison']);
  assert.deepStrictEqual(imported.data.species['4'].types,['Fire']);
  assert.deepStrictEqual(imported.data.species['5'].types,['Dragon']);
}
assert(!replacedScan.data.species['1'].types,'Unverified numeric type layout must not become a guessed typing');
// Layout fixture: real rule bytes are decoded even for original species names.
const evolutions=new Uint8Array(1024), base=0x08000000;
const evoNames={species:{1:{name:'Seedling'},2:{name:'Bough'}},items:{42:'Dawn Link'}};
put16(evolutions,0x80,1);put16(evolutions,0x82,29);put16(evolutions,0x84,2);
put32(evolutions,0x88,base+0x130);
put16(evolutions,0x8c,3);put16(evolutions,0x8e,42);put16(evolutions,0x90,2);
put16(evolutions,0x98,0xffff);
put16(evolutions,0x130,3);put16(evolutions,0x132,160);
put16(evolutions,0x138,39);
let recoveredEvolution=R.readModernEvolutionList(evolutions,base+0x80,1,evoNames,[]);
assert.deepStrictEqual(recoveredEvolution.map(r=>r.compiledLabel),['Level 29 · Friendship 160 or higher','Dawn Link']);
assert.deepStrictEqual(recoveredEvolution.map(r=>r.target),[2,2]);
assert.deepStrictEqual(R.readModernEvolutionList(evolutions,0,1,evoNames,[]),[]);
put16(evolutions,0x138,0xffff);
assert.strictEqual(R.readModernEvolutionList(evolutions,base+0x80,1,evoNames,[]),null);
// A non-indexed Emerald-family ROM must recover additional species, alternate
// expansion item IDs, and validated compiled wild encounters when available.
const custom=baseRom();
const speciesBase=0x10000,customSpecies=29,customSpeciesAt=speciesBase+customSpecies*200;
[90,104,70,92,100,86,10,10].forEach((v,k)=>custom[customSpeciesAt+k]=v);
writeGba(custom,customSpeciesAt+48,'Copperhawk');
['Poke Ball','Great Ball','Ultra Ball','Master Ball'].forEach((name,i)=>{
  const id=i+1,ptr=0x60000+id*128+40;
  writeGba(custom,ptr,name);
});
const customItemId=40,customItemPtr=0x60000+customItemId*128+40;
writeGba(custom,customItemPtr,'Meteor Lens');
put32(custom,0x30000+customItemId*64+20,0x08000000+customItemPtr);
const wildTable=0x68000,wildInfo=0x70000,wildSlots=0x70100;
custom[wildInfo]=25;custom[wildInfo+1]=0;custom[wildInfo+2]=0;custom[wildInfo+3]=0;
put32(custom,wildInfo+4,0x08000000+wildSlots);
for(let i=0;i<12;i++){
  const slot=wildSlots+i*4;custom[slot]=4;custom[slot+1]=8;put16(custom,slot+2,i===11?29:i+1);
}
for(let map=0;map<9;map++){
  const row=wildTable+map*20;
  custom[row]=2;custom[row+1]=map+1;custom[row+2]=0;custom[row+3]=0;
  put32(custom,row+4,0x08000000+wildInfo);
  for(let f=8;f<20;f++)custom[row+f]=0;
}
const customScan=R.importRom(custom);
assert.strictEqual(customScan.data.species[String(customSpecies)].name,'Copperhawk');
assert.strictEqual(customScan.data.items[String(customItemId)],'Meteor Lens');
assert.strictEqual(customScan.counts.routes,9);
assert.strictEqual(customScan.data.routeEncounters[0].mapGroup,2);
assert(customScan.data.routeEncounters.some(a=>a.methods.some(m=>m.slots.some(slot=>slot.species===customSpecies))));
assert(!customScan.complete,'Unindexed custom ROM must not claim complete coverage');
assert(!customScan.data.routeEncounters[0].mapSectionName,'Numeric IDs are retained without linked map metadata');
// Self-authored Emerald mapjson layout: two groups, genuine group slots,
// region map records and a Thumb PC-relative literal pointing to the table.
const namedMaps=custom.slice();
const romPtr=n=>0x08000000+n;
const group0=0x71000,group2=group0+4,groupRoot=group2+40,headers=0x71100;
const layouts=0x71300,mapEvents=0x71340,tileset=0x71380,mapData=0x713A0,script=0x713E0;
const namesTable=0x71400,thumbPc=0x71602,namesStart=0x71700;
put32(namedMaps,groupRoot,romPtr(group0));
put32(namedMaps,groupRoot+4,0); // empty group 1
put32(namedMaps,groupRoot+8,romPtr(group2));
put32(namedMaps,layouts,3);put32(namedMaps,layouts+4,4);
put32(namedMaps,layouts+12,romPtr(mapData));
put32(namedMaps,layouts+16,romPtr(tileset));put32(namedMaps,layouts+20,romPtr(tileset));
for(let i=0;i<11;i++){
  const h=headers+i*28;
  put32(namedMaps,group0+i*4,romPtr(h));
  put32(namedMaps,h,romPtr(layouts));put32(namedMaps,h+4,romPtr(mapEvents));
  put32(namedMaps,h+8,romPtr(script));put32(namedMaps,h+12,0);
  put16(namedMaps,h+18,1);
  namedMaps[h+20]=i===3?2:i; // two distinct map IDs share one section.
  namedMaps[h+22]=4;
}
for(let i=0;i<24;i++){
  const at=namesTable+8*i,name=namesStart+32*i;
  namedMaps.set([i%7,i%9,1,1],at);
  put32(namedMaps,at+4,romPtr(name));
  writeGba(namedMaps,name,'Quartz Vale '+i);
}
put16(namedMaps,thumbPc,0x4802);
put32(namedMaps,0x7160C,romPtr(namesTable));
// The entire validated group span is available, not only maps with grass.
const warpTable=0x71d00;
namedMaps.set([0,2,0,0],mapEvents);
put32(namedMaps,mapEvents+8,romPtr(warpTable));
namedMaps.set([0,0,0,0,0,4,2,2, 0,0,0,0,0,255,255,255],warpTable);
const namedData=R.importRom(namedMaps).data;
const namedImport=namedData.routeEncounters;
assert.strictEqual(namedData.mapCatalog.length,11);
const nonEncounterMap=namedData.mapCatalog.find(m=>m.mapGroup===0&&m.mapNumber===0);
assert(nonEncounterMap,'Map catalog retains a map without compiled grass');
assert.deepStrictEqual(nonEncounterMap.warps,[{map:'Quartz Vale 2 (Map 2.2)',warpId:'4'}]);
assert.strictEqual(namedImport[0].name,'Quartz Vale 2');
assert.strictEqual(namedImport[1].name,namedImport[0].name);
assert.notStrictEqual(namedImport[1].id,namedImport[0].id,'Shared region label must never replace map identity');
assert.strictEqual(namedImport[0].mapSectionId,2);
assert.strictEqual(namedImport[0].mapType,"MAP_TYPE_UNDERGROUND");
const oldMapLayout=namedMaps.slice();
for(let i=0;i<11;i++){
  oldMapLayout[headers+i*28+22]=21; // weather was before type in older headers
  oldMapLayout[headers+i*28+23]=3;
}
assert.strictEqual(R.importRom(oldMapLayout).data.routeEncounters[0].mapType,'MAP_TYPE_ROUTE');
const ambiguousMapNames=namedMaps.slice();
ambiguousMapNames.copyWithin(0x71B00,namesTable,namesTable+24*8);
put16(ambiguousMapNames,0x71C02,0x4802);
put32(ambiguousMapNames,0x71C0C,romPtr(0x71B00));
assert(!R.importRom(ambiguousMapNames).data.routeEncounters[0].mapSectionName,'Do not guess if two ROM tables validate');
put32(namedMaps,group2+3*4,0);
assert(!R.importRom(namedMaps).data.routeEncounters[0].mapSectionName,'Bad map header join falls back to numeric identities');
// Object-event and modern trainerbattle bytecode layouts are source-defined.
// Only the exact first opcode and a real known trainer ID prove a location.
const locRom=new Uint8Array(4096),fakeTeams=[1,2,3,4,5,6].map(trainerId=>({trainerId})),locWarnings=[];
const locHeaders=[{header:0x100,mapGroup:0,mapNumber:1,name:'Author Meadow'},{header:0x120,mapGroup:0,mapNumber:2,name:'Author Sea'}];
for(let index=0;index<2;index++){
  const eventsAt=0x200+index*0x20,objectsAt=0x300+index*0x60;
  put32(locRom,locHeaders[index].header+4,romPtr(eventsAt));
  locRom[eventsAt]=3;put32(locRom,eventsAt+4,romPtr(objectsAt));
  for(let i=0;i<3;i++){
    const o=objectsAt+i*24,id=index*3+i+1,s=0x500+id*0x40;
    locRom[o]=i+1;put16(locRom,o+12,1);
    put32(locRom,o+16,romPtr(s));
    locRom[s]=id===3?0x05:0x5c; // jump omitted rather than traversed
    locRom[s+1]=id===6?0x26:0x24; // dynamic rematch omitted
    put16(locRom,s+3,id);
    put32(locRom,s+9,romPtr(0x900)); // defeat text
  }
}
R.readDirectTrainerLocations(locRom,locHeaders,fakeTeams,locWarnings);
assert.strictEqual(fakeTeams[0].locations[0].location,'Author Meadow');
assert.strictEqual(fakeTeams[4].locations[0].mapNumber,2);
assert.strictEqual(fakeTeams[2].locations,undefined);
assert.strictEqual(fakeTeams[5].locations,undefined);
assert(locWarnings.some(w=>w.includes('4 trainers')));
// Distinct, non-contiguous compiled encounter tables can represent new regions.
const secondTable=0x78000;
for(let map=0;map<7;map++){
  const row=secondTable+map*20;
  custom[row]=4;custom[row+1]=map+1;custom[row+2]=custom[row+3]=0;
  put32(custom,row+4,0x08000000+wildInfo);
  for(let f=8;f<20;f++)custom[row+f]=0;
}
const expandedScan=R.importRom(custom);
assert.strictEqual(expandedScan.counts.routes,16,'Separated custom region encounter headers must be included');
assert(expandedScan.data.routeEncounters.some(a=>a.mapGroup===4&&a.mapNumber===7));

// Some expansion forks (including time-of-day variants) encode four sets of
// land/water/rock/fishing/hidden pointers per map, with up to 24 land slots.
const timed=baseRom();
const timedInfo=0x70000,timedSlots=0x70100,timedHeaders=0x68000;
timed[timedInfo]=40;
for(let p=1;p<4;p++)timed[timedInfo+p]=0;
put32(timed,timedInfo+4,0x08000000+timedSlots);
for(let i=0;i<24;i++){
  const slot=timedSlots+i*4;timed[slot]=5;timed[slot+1]=12;put16(timed,slot+2,i+1);
}
for(let m=0;m<9;m++){
  const row=timedHeaders+m*84;
  timed[row]=3;timed[row+1]=m+1;timed[row+2]=timed[row+3]=0;
  for(let day=0;day<4;day++){
    put32(timed,row+4+day*20,0x08000000+timedInfo);
    for(let kind=1;kind<5;kind++)put32(timed,row+4+day*20+kind*4,0);
  }
}
const timedScan=R.importRom(timed);
assert.strictEqual(timedScan.counts.routes,9,'Four-period encounter headers should be detected');
assert.strictEqual(timedScan.data.routeEncounters[0].methods.length,4);
assert.strictEqual(timedScan.data.routeEncounters[0].methods[0].slots.length,24);
assert.strictEqual(timedScan.data.routeEncounters[0].methods[0].name,'Morning · Walking');

// Some forks keep the 84-byte layout but compile only the default
// period. Genuine complete runs carry a full terminator and independently
// linked encounter info/slot pairs.
const defaultTimed=baseRom();
const defaultHeaders=0x68000;
let ordinal=0;
for(let j=0;j<9;j++){
  const map=j>=5?j-1:j; // row 5 is a second table for map 4
  const row=defaultHeaders+j*84;
  defaultTimed.fill(0,row,row+84);
  defaultTimed[row]=6;defaultTimed[row+1]=map;
  for(const [field,n] of [[0,25],[1,12]]){
    const info=0x70000+ordinal++*128,slots=info+8;
    defaultTimed.fill(0,info,info+128);
    defaultTimed[info]=15;
    put32(defaultTimed,info+4,0x08000000+slots);
    for(let k=0;k<n;k++){
      defaultTimed[slots+k*4]=7;
      defaultTimed[slots+k*4+1]=14;
      put16(defaultTimed,slots+k*4+2,k===4?0:k+1);
    }
    put32(defaultTimed,row+4+field*4,0x08000000+info);
  }
}
const sentinelAt=defaultHeaders+9*84;
defaultTimed.fill(0,sentinelAt,sentinelAt+84);
put16(defaultTimed,sentinelAt,0xffff);
const defaultWarnings=[], defaultScan=R.scanWildEncounters(defaultTimed,1000,defaultWarnings);
assert.strictEqual(defaultScan.count,8);
assert(defaultWarnings.some(w=>w.includes('1 alternate encounter tables')));
assert.strictEqual(defaultScan.areas[0].methods[0].name,'Walking');
assert.strictEqual(defaultScan.areas[0].methods[1].name,'Surfing');
assert.deepStrictEqual(defaultScan.areas[0].methods.map(m=>m.slots.length),[24,11]);
assert.strictEqual(defaultScan.areas[0].methods[0].slots.at(-1).slot,25);
assert.strictEqual(defaultScan.areas[0].methods[1].slots.at(-1).slot,12);
assert(!defaultScan.areas[0].methods[0].slots.some(s=>s.slot===5));
assert(defaultScan.areas[4].methods.some(m=>m.variantIndex===1));
assert(defaultScan.areas[4].methods.some(m=>m.name==='Alternate table 1 · Walking'));
put32(defaultTimed,sentinelAt+8,0x08070000);
assert.strictEqual(R.scanTimedWildEncounters(defaultTimed,1000,[]).count,0);

// An Expansion default table can contain zero-rate populated methods,
// regardless of physical ordering, and a legacy-looking side table must
// not suppress a larger sentinel-validated typed table.
const zeroRates=defaultTimed.slice();
put32(zeroRates,sentinelAt+8,0);
for(let j=0;j<9;j++){
  const row=defaultHeaders+j*84;
  const waterInfo=0x79000+j*64,waterRoster=waterInfo-20;
  const hiddenInfo=0x7A000+j*64,hiddenRoster=hiddenInfo-12;
  for(const [field,info,roster,n] of [[1,waterInfo,waterRoster,5],[4,hiddenInfo,hiddenRoster,3]]){
    zeroRates.fill(0,info,info+8);
    put32(zeroRates,info+4,0x08000000+roster);
    for(let k=0;k<n;k++){
      zeroRates[roster+k*4]=zeroRates[roster+k*4+1]=6;
      put16(zeroRates,roster+k*4+2,37+k);
    }
    put32(zeroRates,row+4+field*4,0x08000000+info);
  }
}
const decoyAt=0x6B000,decoyInfo=0x7B000;
zeroRates[decoyInfo]=20;
put32(zeroRates,decoyInfo+4,0x08000000+0x70008);
for(let j=0;j<6;j++){
  const row=decoyAt+j*20;
  zeroRates.fill(0,row,row+20);
  zeroRates[row]=1;zeroRates[row+1]=j;
  put32(zeroRates,row+4,0x08000000+decoyInfo);
}
const zeroScan=R.scanWildEncounters(zeroRates,1000,[]);
assert.strictEqual(zeroScan.count,8,'Zero-rate typed maps must beat a shorter 20-byte table');
assert.strictEqual(zeroScan.areas[0].mapGroup,6);
assert.deepStrictEqual(zeroScan.areas[0].methods.map(m=>[m.type,m.encounterRate,m.slots.length]),[
  ['land_mons',15,24],['water_mons',0,5],['hidden_mons',0,3]
]);

const noWild=R.importRom(baseRom());
assert.strictEqual(noWild.counts.routes,0,'Unverified encounters must not be fabricated');

const sample=baseRom();
const frlg=baseRom();
writeAscii(frlg,0xAC,'BPRE');
const banner='pokemon firered version';
writeAscii(frlg,0x208,banner);
frlg.fill(255,0x208+banner.length,0x208+'pokemon emerald version'.length);
const frlgScan=R.importRom(frlg);
assert.strictEqual(frlgScan.details.gameFamily,'firered');
assert.strictEqual(frlgScan.details.generation,3);
assert(frlgScan.header&&frlgScan.header.saveLayout,'FireRed GFRomHeader should be detected');
const rs=baseRom();writeAscii(rs,0xAC,'AXVE');
writeAscii(rs,0x208,'pokemon ruby version');
const rubyScan=R.importRom(rs);
assert.strictEqual(rubyScan.details.gameFamily,'ruby');
assert(rubyScan.header,'Ruby GFRomHeader should be detected');
const plain=R.importRom(sample);
assert.strictEqual(plain.details.title,'BRISK TEST');
assert.strictEqual(plain.header.itemsInfo,0x30000);
assert.strictEqual(plain.header.movesInfo,0x20000);
assert.strictEqual(plain.header.saveLayout.partyCountOffset,0x234);
assert.strictEqual(plain.header.saveLayout.partyOffset,0x238);
assert.strictEqual(plain.rhh.species,300);
assert.strictEqual(plain.counts.species,28);
assert.strictEqual(plain.data.moves['2'],'Karate Chop');
assert.strictEqual(plain.data.items['1'],'Master Ball');
assert.strictEqual(plain.data.abilities['3'],'Speed Boost');
assert.strictEqual(plain.data.species['1'].name,'Bulbasaur');
assert.strictEqual(plain.data.species['2'].baseStats[3],45);
assert.strictEqual(plain.counts.trainers,0);
assert.strictEqual(plain.complete,false);
assert(plain.warnings.some(s=>s.includes('Trainer teams')));

const packed={format:'briskdex-rom-v1',compatibility:{profile:{id:'rom-custom',name:'ROM custom save',writePolicy:'readonly'}},assets:{icons:{'1':'data:image/png;base64,aGVsbG8='},shinyIcons:{'1':'data:image/png;base64,aGVsbG8='}},data:{
  species:{'1':{name:'Custommon',types:['Water']}},
  moves:{'1':'Tackle'},items:{'1':'Poké Ball'},abilities:{'1':'Sturdy'},
  itemDetails:{'1':{name:'Poké Ball'}},moveDetails:{'1':{name:'Tackle'}},abilityDetails:{'1':{name:'Sturdy'}},
  trainerTeams:[{constant:'TRAINER_1',name:'TEST',party:[{species:'Custommon',fields:{Level:'42'},moves:['Tackle']}]}],
  routeEncounters:[{id:'CustomRoute',name:'New Route',methods:[{name:'Grass',type:'land',encounterRate:20,slots:[{species:1,minLevel:4,maxLevel:8,chance:100}]}]}],
  mapCatalog:[{id:'MAP_CUSTOM_ISLAND',name:'Custom Island',type:'MAP_TYPE_ROUTE',connections:[],warps:[]}]
}};
let data=enc.encode(JSON.stringify(packed)),size=sample.length,full=new Uint8Array(size+data.length+16);
full.set(sample);full.set(data,size);put32(full,size+data.length,data.length);
put32(full,size+data.length+4,R.crc32(data,0,data.length));writeAscii(full,size+data.length+8,R.MAGIC);
let loaded=R.importRom(full);
assert.strictEqual(loaded.source,'embedded-manifest');
assert.strictEqual(loaded.complete,true);
const incomplete=R.importRom(sample,{manifest:{format:'briskdex-rom-v1',data:{species:{'1':{name:'Test'}},moves:{},routeEncounters:[]}}});
assert.strictEqual(incomplete.complete,false);
assert(incomplete.warnings.some(msg=>msg.includes('incomplete reference index')));
assert.strictEqual(loaded.counts.species,1);
assert.strictEqual(loaded.counts.trainers,1);
assert.strictEqual(loaded.counts.routes,1);
assert.strictEqual(loaded.counts.maps,1);
assert.strictEqual(loaded.data.mapCatalog[0].name,'Custom Island');
assert.strictEqual(loaded.saveProfile.id,'rom-custom','Source-indexed ROM profile should survive import');
assert.strictEqual(loaded.data.species['1'].name,'Custommon');
assert.strictEqual(loaded.iconUrls['1'],'data:image/png;base64,aGVsbG8=');
assert.strictEqual(loaded.shinyIconUrls['1'],'data:image/png;base64,aGVsbG8=');
full[size+10]^=1;
assert.throws(()=>R.importRom(full),/checksum/i);

const wrong=sample.slice();wrong[0xB2]=0;
assert.throws(()=>R.importRom(wrong),/Game Boy Advance ROM/i);
const uncompressed=R.lz77(new Uint8Array([0x10,4,0,0,0,1,2,3,4]),0);
assert.deepStrictEqual(Array.from(uncompressed),[1,2,3,4]);
const repeat=R.lz77(new Uint8Array([0x10,6,0,0,0x40,7,0x20,0]),0);
assert.deepStrictEqual(Array.from(repeat),[7,7,7,7,7,7]);
const pixels=R.tilesToRgba(new Uint8Array(512).fill(0x11),new Uint8Array(32).fill(0x7F),32,32);
assert.strictEqual(pixels.length,4096);
assert.strictEqual(pixels[3],255);
assert.strictEqual(pixels[7],255);
const compressed=require('zlib').deflateSync(Buffer.from(JSON.stringify(packed)));
const zippedRom=new Uint8Array(size+compressed.length+16);
zippedRom.set(sample);zippedRom.set(compressed,size);
put32(zippedRom,size+compressed.length,compressed.length);
put32(zippedRom,size+compressed.length+4,R.crc32(compressed,0,compressed.length));
writeAscii(zippedRom,size+compressed.length+8,'BDXROMZ!');
R.importRomAsync(zippedRom).then(result=>{
  assert.strictEqual(result.complete,true);
  assert.strictEqual(result.data.trainerTeams[0].party[0].species,'Custommon');
  assert.strictEqual(result.iconUrls['1'],'data:image/png;base64,aGVsbG8=');
  console.log('GBA ROM importer tests passed (raw + compressed indexes)');
}).catch(err=>{console.error(err);process.exitCode=1;});

