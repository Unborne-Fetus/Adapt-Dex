(function(root,factory){
  var api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.BriskRomImporter=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
var MAGIC='BDXROM1!', MAGIC_V2='BDXROM2!', MAX_PACK=48*1024*1024, MAX_SPECIES=4096;
function bytesOf(value){
  if(value instanceof Uint8Array)return value;
  if(value instanceof ArrayBuffer)return new Uint8Array(value);
  if(ArrayBuffer.isView(value))return new Uint8Array(value.buffer,value.byteOffset,value.byteLength);
  throw new Error('Expected GBA file bytes.');
}
function u16(b,o){return o>=0&&o+2<=b.length?b[o]|b[o+1]<<8:null;}
function u32(b,o){return o>=0&&o+4<=b.length?(b[o]|b[o+1]<<8|b[o+2]<<16|b[o+3]<<24)>>>0:null;}
function offset(b,address,min){var v=Number(address)>>>0;return v>=0x08000000&&v-0x08000000+(min||1)<=b.length?v-0x08000000:null;}
function asOffset(b,address,min){if(Number.isInteger(address)&&address>=0&&address+(min||1)<=b.length&&address<0x08000000)return address;return offset(b,address,min);}
function text(b,o,n){if(o==null||o<0||o+n>b.length)return '';var t='';for(var i=0;i<n;i++){var c=b[o+i];if(c===0||c===255)break;if(c>=32&&c<127)t+=String.fromCharCode(c);}return t.trim();}
function crc32(b,start,end){var c=0xFFFFFFFF;for(var i=start;i<end;i++){c^=b[i];for(var j=0;j<8;j++)c=(c>>>1)^((c&1)?0xEDB88320:0);}return (c^0xFFFFFFFF)>>>0;}
var special={0x00:' ',0x01:'À',0x02:'Á',0x03:'Â',0x04:'Ç',0x05:'È',0x06:'É',0x07:'Ê',0x08:'Ë',0x09:'Ì',0x0B:'Î',0x0C:'Ï',0x0D:'Ò',0x0E:'Ó',0x0F:'Ô',0x10:'Œ',0x11:'Ù',0x12:'Ú',0x13:'Û',0x14:'Ñ',0x15:'ß',0x16:'à',0x17:'á',0x19:'ç',0x1A:'è',0x1B:'é',0x1C:'ê',0x1D:'ë',0x1E:'ì',0x20:'î',0x21:'ï',0x22:'ò',0x23:'ó',0x24:'ô',0x25:'œ',0x26:'ù',0x27:'ú',0x28:'û',0x29:'ñ',0x2A:'º',0x2B:'ª',0xAC:'?',0xAB:'!',0xAD:'.',0xAE:'-',0xB8:',',0xB4:"'",0xB5:'♂',0xB6:'♀',0xF0:':'};
function gbaChar(c){if(c>=0xA1&&c<=0xAA)return String.fromCharCode(48+c-0xA1);if(c>=0xBB&&c<=0xD4)return String.fromCharCode(65+c-0xBB);if(c>=0xD5&&c<=0xEE)return String.fromCharCode(97+c-0xD5);return special[c]||'';}
function gbaString(b,o,n){if(o==null||o<0||o+n>b.length)return '';var s='';for(var i=0;i<n;i++){var c=b[o+i];if(c===255)break;s+=gbaChar(c);}return s.trim();}
function encodeGba(s){var out=[];for(var i=0;i<s.length;i++){var c=s.charCodeAt(i);out.push(c>=65&&c<=90?0xBB+c-65:c>=97&&c<=122?0xD5+c-97:c>=48&&c<=57?0xA1+c-48:0);}return out;}
function findBytes(b,pattern,from,to){outer:for(var i=from;i+pattern.length<=to;i++){for(var j=0;j<pattern.length;j++)if(b[i+j]!==pattern[j])continue outer;return i;}return -1;}
function scanHeader(b){
  var needle=[112,111,107,101,109,111,110,32],pos=0;
  while((pos=findBytes(b,needle,pos,Math.min(b.length,1024*1024)))>=0){
    // GFRomHeader is shared by multiple Gen III families. Never search only
    // for Emerald's internal description: it would skip FRLG and Ruby/Sapphire.
    var banner=text(b,pos,32);
    if(!/^pokemon\s+(?:emerald|ruby|sapphire|fire\s?red|leaf\s?green)\s+version/i.test(banner)){pos++;continue;}
    var base=pos-8;
    if(base<0||u32(b,base)>25||offset(b,u32(b,base+188),8)==null){pos++;continue;}
    // This layout follows the public GFRomHeader in pokeemerald-expansion.
    // Older forks use a shortened header; retain conservative fallback
    // pointers only when the current layout's fields are unresolvable.
    var itemNew=offset(b,u32(b,base+200),4),moveNew=offset(b,u32(b,base+204),4);
    var itemLegacy=offset(b,u32(b,base+192),4),moveLegacy=offset(b,u32(b,base+196),4);
    var saveBlock2=u32(b,base+136),saveBlock1=u32(b,base+140);
    var partyCount=u32(b,base+144),partyOffset=u32(b,base+148);
    var hasLayout=saveBlock1>=1024&&saveBlock1<=65536&&saveBlock2>=256&&saveBlock2<=65536&&
      partyCount<3968&&partyOffset<3968&&partyOffset>partyCount&&partyOffset+600<=3968;
    return {
      base:base,version:u32(b,base),name:text(b,pos,32),
      speciesInfo:offset(b,u32(b,base+188),8),
      iconPalettes:offset(b,u32(b,base+64),8),
      icons:offset(b,u32(b,base+56),4),
      iconPaletteIds:offset(b,u32(b,base+60),1),
      speciesNames:offset(b,u32(b,base+68),1),
      moveNames:offset(b,u32(b,base+72),1),
      itemsInfo:itemNew!=null?itemNew:itemLegacy,
      movesInfo:moveNew!=null?moveNew:moveLegacy,
      abilitiesInfo:offset(b,u32(b,base+192),4),
      abilityDescriptions:offset(b,u32(b,base+196),4),
      pokedexCount:u32(b,base+112),nameLength:b[base+118]||10,
      saveLayout:hasLayout?{
        saveBlock1Size:saveBlock1,saveBlock2Size:saveBlock2,
        partyCountOffset:partyCount,partyOffset:partyOffset,
        playerNameOffset:u32(b,base+160),playerGenderOffset:u32(b,base+164),
        trainerIdOffset:u32(b,base+156),pokedexOffset:u32(b,base+88),
        flagsOffset:u32(b,base+80),varsOffset:u32(b,base+84),
        seenOffset:u32(b,base+92),
        bagCounts:[b[base+228],b[base+229],b[base+230],b[base+231],b[base+232]],
        pcItemsOffset:u32(b,base+236)
      }:null
    };
  }
  return null;
}
function scanRhh(b){
  var pat=[82,72,72,69,88,80],pos=0;
  while((pos=findBytes(b,pat,pos,Math.min(b.length,1024*1024)))>=0){
    var species=u16(b,pos+12),moves=u16(b,pos+10);
    if(species>50&&species<=MAX_SPECIES&&moves>100&&moves<4096)return {base:pos,version:[b[pos+6],b[pos+7],b[pos+8]].join('.'),species:species,moves:moves,abilities:u16(b,pos+14),items:u16(b,pos+20),abilitiesPointer:offset(b,u32(b,pos+16),4)};
    pos++;
  }return null;
}
// Layout from the public pokeemerald-expansion Trainer and TrainerMon definitions.
// A successful probe identifies a compiled table, not the scripting/runtime roster
// selection, class names, encounter locations or portraits.
function scanExpansionTrainerTeams(b,limits,names){
  // The earlier layout stores class/picture/name before separate battle and
  // party-size bytes; the newer layout packs size into the trainer flags.
  // Verify both ABI shapes against ROM contents rather than trusting a ROM's
  // RHHEXP version string or game code to select a layout.
  var profiles=[
    {id:'expansion-trainer52-mon36',row:52,trainerClass:28,music:29,picture:32,name:33,battle:30,size:30,sizeShift:5},
    {id:'expansion-trainer48-mon36',row:48,trainerClass:20,music:21,picture:22,name:23,battle:34,size:36,sizeShift:0}
  ], chosen=null;
  for(var profile of profiles){
    var detected=probeExpansionTrainerTeams(b,limits,names,profile);
    if(detected){if(chosen)return null;chosen=detected;}
  }
  return chosen;
}
function probeExpansionTrainerTeams(b,limits,names,profile){
  var ROW=profile.row, MON=36, MIN_ROWS=24, MAX_ROWS=4096, MAX_BANKS=8;
  function partyCount(p){return b[p+profile.size]>>>profile.sizeShift;}
  if(!limits||!Number.isInteger(limits.species)||limits.species<1||limits.species>4096)return null;
  names=names||{};
  function label(table,id,fallback){
    var v=table&&table[id];return (typeof v==='string'?v:(v&&v.name))||fallback;
  }
  function idOK(id,max){return id!==null&&id>=0&&id<=(max||4095);}
  function wholeName(p){
    var s='', terminated=false;
    for(var n=0;n<11;n++){
      var c=b[p+profile.name+n];
      if(c===255){terminated=true;break;}
      var ch=c===0x2d?'&':gbaChar(c);if(!ch)return null;
      s+=ch;
    }
    return terminated&&s.trim()?s.trim():null;
  }
  function empty(p){
    if(p<0||p+ROW>b.length||u32(b,p)!==0||u32(b,p+4)!==0||
       b[p+profile.trainerClass]||b[p+profile.music]||b[p+profile.battle]||b[p+profile.size])return false;
    for(var j=0;j<11;j++)if(b[p+profile.name+j])return false;
    var ptr=u32(b,p+8);return ptr===0||offset(b,ptr,MON)!=null;
  }
  function parse(p,details){
    if(p<0||p+ROW>b.length)return null;
    var n=partyCount(p), type=b[p+profile.battle]&3;
    if(!n)return empty(p)?{empty:true}:null;
    if(n>6||type>1)return null;
    var name=wholeName(p);if(!name)return null;
    var target=offset(b,u32(b,p+8),n*MON);
    if(target==null||target%4||target===p)return null;
    var party=details?[]:null;
    for(var k=0;k<n;k++){
      var q=target+k*MON, species=u16(b,q+20), item=u16(b,q+22), ability=u16(b,q+24), level=b[q+26];
      var nicknamePtr=u32(b,q), evPtr=u32(b,q+4);
      if(!species||species>limits.species||!level||level>100||!idOK(item,limits.items)||
         !idOK(ability,limits.abilities)||(nicknamePtr&&offset(b,nicknamePtr,1)==null)||
         (evPtr&&offset(b,evPtr,6)==null))return null;
      var moves=[], ids=[];
      for(var j=0;j<4;j++){
        var move=u16(b,q+12+2*j);if(!idOK(move,limits.moves))return null;
        if(details&&move){ids.push(move);moves.push(label(names.moves,move,'Move #'+move));}
      }
      if(details){
        var fields={Level:String(level)};
        if(ability)fields.Ability=label(names.abilities,ability,'Ability #'+ability);
        if(b[q+29]&0x80)fields.Shiny='Yes';
        party.push({speciesId:species,species:label(names.species,species,'Species #'+species),
          itemId:item,item:item?label(names.items,item,'Item #'+item):'',abilityId:ability,fields:fields,
          moveIds:ids,moves:moves});
      }
    }
    return {name:name,classId:b[p+profile.trainerClass],portraitId:b[p+profile.picture],battleType:type?'Doubles':'No',party:party,
      target:target, count:n};
  }
  function identity(x,y){return x&&y&&x.name===y.name&&x.classId===y.classId;}
  function headerMatches(p,first){
    if(!empty(p))return false;
    for(var j=0;j<first.length;j++)if(!identity(first[j],parse(p+(j+1)*ROW,false)))return false;
    return true;
  }
  function probe(start){
    var first=[];
    for(var j=1;j<=8;j++){var row=parse(start+j*ROW,false);if(!row||!row.name)return null;first.push(row);}
    var rows=[{empty:true}], active=0, multi=0, blank=0, minParty=b.length;
    for(var id=1;id<MAX_ROWS;id++){
      var p=start+id*ROW;
      if(id>=MIN_ROWS&&headerMatches(p,first))break;
      var r=parse(p,false);
      if(!r){
        var next=parse(p+ROW,false), after=parse(p+2*ROW,false);
        if(next&&next.name&&after&&after.name)return null;
        break;
      }
      if(r.empty){if(++blank>4)break;}
      else{blank=0;active++;if(r.count>1)multi++;minParty=Math.min(minParty,r.target);}
      rows.push(r);
    }
    if(blank)rows.length-=Math.min(blank,4);
    var slots=rows.length;
    if(slots===MAX_ROWS||active<MIN_ROWS||multi<4||active<slots*0.88||
       minParty<start+slots*ROW&&minParty>=start)return null;
    // A repeated physical bank must agree on every trainer's identity and
    // satisfy the same row/party constraints. Its ordinal is not a mode name.
    var banks=[start];
    for(var k=1;k<MAX_BANKS;k++){
      var next=start+k*slots*ROW;
      if(!headerMatches(next,first))break;
      for(var id2=1;id2<slots;id2++){
        var a=rows[id2],z=parse(next+id2*ROW,false);
        if(!z||(a.empty?!z.empty:!identity(a,z)))return null;
      }
      banks.push(next);
    }
    var regionEnd=start+slots*banks.length*ROW;
    for(var bi=0;bi<banks.length;bi++)for(var ri=1;ri<slots;ri++){
      var check=bi?parse(banks[bi]+ri*ROW,false):rows[ri];
      if(!check.empty&&check.target<regionEnd&&check.target+check.count*MON>start)return null;
    }
    return {start:start,slots:slots,active:active,banks:banks};
  }
  var best=null, alternative=0, candidates=0;
  for(var p=0;p+(MIN_ROWS+1)*ROW<=b.length;p+=4){
    if(b[p]||b[p+1]||b[p+profile.trainerClass]||b[p+profile.size]||!partyCount(p+ROW)||!empty(p))continue;
    if(!parse(p+ROW,false))continue;
    var hasEarlierRow=false;
    for(var previous=1;previous<=4;previous++){
      var prior=parse(p-previous*ROW,false);
      if(prior&&prior.name){hasEarlierRow=true;break;}
    }
    if(hasEarlierRow)continue;
    if(++candidates>4096)return null;
    var candidate=probe(p);if(!candidate)continue;
    if(!best||candidate.active>best.active){if(best)alternative=Math.max(alternative,best.active);best=candidate;}
    else alternative=Math.max(alternative,candidate.active);
    p+=candidate.slots*candidate.banks.length*ROW-4;
  }
  if(!best||alternative*2>=best.active)return null;
  var teams=[{constant:'TRAINER_NONE',name:'',party:[]}];
  for(var id=1;id<best.slots;id++){
    var member=parse(best.start+id*ROW,true);if(!member||member.empty)continue;
    var variants=[];
    for(var bank=1;bank<best.banks.length;bank++)variants.push({ordinal:bank+1,party:parse(best.banks[bank]+id*ROW,true).party});
    teams.push({constant:'TRAINER_ROM_'+id,trainerId:id,name:member.name,class:'Class #'+member.classId,
      classId:member.classId,portraitId:member.portraitId,battleType:member.battleType,party:member.party,
      compiledVariants:variants});
  }
  return {teams:teams,slots:best.slots,banks:best.banks.length,profile:profile.id};
}
function findTrailer(b){
  var first=Math.max(0,b.length-32*1024*1024),magic1=Array.from(MAGIC).map(function(c){return c.charCodeAt(0);}),magic2=Array.from(MAGIC_V2).map(function(c){return c.charCodeAt(0);});
  for(var i=b.length-8;i>=first;i--){
    if(b[i]!==magic1[0])continue;
    var version=0;
    for(var choice=1;choice<=2;choice++){
      var magic=choice===1?magic1:magic2,ok=true;
      for(var j=1;j<8;j++)if(b[i+j]!==magic[j]){ok=false;break;}
      if(ok){version=choice;break;}
    }
    if(!version)continue;
    var size=u32(b,i-8),checksum=u32(b,i-4),start=i-8-size;
    if(size==null||size<2||size>MAX_PACK||start<0)throw new Error('ROM metadata trailer has invalid size.');
    if(crc32(b,start,i-8)!==checksum)throw new Error('ROM metadata checksum does not match.');
    return {version:version,bytes:b.subarray(start,i-8)};
  }
  return null;
}
function parseManifestBytes(data){
  var raw;
  if(typeof TextDecoder!=='undefined')raw=new TextDecoder('utf-8',{fatal:true}).decode(data);
  else if(typeof Buffer!=='undefined')raw=Buffer.from(data).toString('utf8');
  else throw new Error('No UTF-8 decoder is available.');
  var manifest=JSON.parse(raw);
  if(!manifest||manifest.format!=='briskdex-rom-v1'||!manifest.data||typeof manifest.data!=='object')
    throw new Error('Unsupported embedded ROM data format.');
  return manifest;
}
function parseEmbedded(b){
  var trailer=findTrailer(b);
  if(!trailer)return null;
  if(trailer.version!==1)throw new Error('Compressed ROM index requires asynchronous import.');
  return parseManifestBytes(trailer.bytes);
}
async function parseEmbeddedAsync(b){
  var trailer=findTrailer(b);
  if(!trailer)return null;
  if(trailer.version===1)return parseManifestBytes(trailer.bytes);
  if(typeof DecompressionStream!=='undefined'&&typeof Blob!=='undefined'){
    var stream=new Blob([trailer.bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    var buf=await new Response(stream).arrayBuffer();
    if(buf.byteLength>64*1024*1024)throw new Error('Decompressed ROM index exceeds safety limit.');
    return parseManifestBytes(new Uint8Array(buf));
  }
  if(typeof module==='object'&&module.exports&&typeof require==='function'){
    var z=require('zlib'),decompressed=z.inflateSync(Buffer.from(trailer.bytes),{maxOutputLength:64*1024*1024});
    return parseManifestBytes(decompressed);
  }
  throw new Error('This browser cannot decompress the ROM data index.');
}
function findSpeciesLayout(b,base,count){
  var names=['Bulbasaur','Ivysaur','Venusaur'],variants=names.map(function(x){return [encodeGba(x),encodeGba(x.toUpperCase()),Array.from(x).map(function(c){return c.charCodeAt(0);})];});
  var found=variants.map(function(list){var candidates=[];for(var i=0;i<list.length;i++){var at=0;while((at=findBytes(b,list[i],at,Math.min(b.length,base+8192)))>=0){if(at>=base&&candidates.length<15)candidates.push(at);at+=list[i].length;if(candidates.length>=15)break;}}return candidates;});
  for(var a=0;a<found[0].length;a++)for(var c=0;c<found[1].length;c++){
    var stride=found[1][c]-found[0][a],nameOffset=found[0][a]-base-stride;
    if(stride<96||stride>1024||stride%4!==0||nameOffset<0||nameOffset>=stride)continue;
    if(found[2].indexOf(found[0][a]+2*stride)<0)continue;
    var valid=0;for(var k=1;k<Math.min(count,25);k++){var name=gbaString(b,base+k*stride+nameOffset,14);if(name.length>=3&&/^[A-Za-zÀ-ÿ0-9 .'-]+$/.test(name))valid++;}
    if(valid>=16)return {stride:stride,nameOffset:nameOffset,confidence:'high',sample:valid};
  }return null;
}
// Not every hack preserves the first three Kanto starters. When the public GF
// ROM header supplies a trusted SpeciesInfo pointer, independently score
// candidate compiled structure layouts using name terminators, base stats,
// types, and unique species names rather than assuming Bulbasaur is present.
function inferSpeciesLayoutFromStructure(b,base,count){
  if(base==null||base<0||base>=b.length||count<12)return null;
  var sample=Math.min(24,count-1),candidates=[],maxOffset=192;
  for(var stride=96;stride<=704;stride+=4){
    if(base+sample*stride+16>b.length)continue;
    for(var nameOffset=12;nameOffset<=Math.min(stride-14,maxOffset);nameOffset+=4){
      var valid=0,totalChars=0,names=new Set(),nonPokemon=0;
      for(var id=1;id<=sample;id++){
        var p=base+id*stride;
        var statsOk=true;
        for(var stat=0;stat<6;stat++)if(b[p+stat]===0||b[p+stat]===255){statsOk=false;break;}
        if(!statsOk||b[p+6]>20||b[p+7]>20)continue;
        var raw=p+nameOffset,length=0,unknown=0,terminated=false;
        for(var j=0;j<14;j++){
          var c=b[raw+j];
          if(c===0xFF){terminated=true;break;}
          if(c===0||(!gbaChar(c)&&c!==0x00)){unknown++;break;}
          length++;
        }
        if(!terminated||unknown||length<3||length>13)continue;
        var nm=gbaString(b,raw,14);
        if(!/^[A-Za-zÀ-ÿ0-9 .'-]{3,13}$/.test(nm))continue;
        valid++;totalChars+=nm.length;names.add(nm.toLowerCase());
        if(nm.indexOf('????')>=0)nonPokemon++;
      }
      // Never trust tiny coincidental runs of decoded text.
      if(valid<Math.max(9,Math.floor(sample*.75))||names.size<Math.floor(valid*.9)||nonPokemon)continue;
      candidates.push({stride:stride,nameOffset:nameOffset,valid:valid,
        score:valid*100+names.size*20+totalChars,confidence:'structure-validated'});
    }
  }
  if(!candidates.length)return null;
  candidates.sort(function(a,b){return b.score-a.score||a.nameOffset-b.nameOffset||a.stride-b.stride;});
  var best=candidates[0];
  // If competing *different strides* appear equally plausible, the ROM
  // header alone isn't enough to identify a safe structure.
  if(candidates.some(function(c){return c.stride!==best.stride&&c.score>=best.score-8;}))return null;
  return {stride:best.stride,nameOffset:best.nameOffset,confidence:best.confidence,sample:best.valid};
}

var LEGACY_TYPES=['Normal','Fighting','Flying','Poison','Ground','Rock','Bug','Ghost','Steel',null,'Fire','Water','Grass','Electric','Psychic','Ice','Dragon','Dark','Fairy'];
var MODERN_TYPES=[null].concat(LEGACY_TYPES,['Stellar']);
// Determine the NUMBERING, not any individual Pokémon's typing. Corroborate
// across distinct known names/types before decoding all actual ROM bytes.
function inferTypeNumbering(b,layout){
  var anchors={bulbasaur:'Grass',charmander:'Fire',squirtle:'Water',pikachu:'Electric',
    geodude:'Rock',gastly:'Ghost',abra:'Psychic',machop:'Fighting',dratini:'Dragon',
    treecko:'Grass',torchic:'Fire',mudkip:'Water',eevee:'Normal'};
  var counts=[0,0],groups=[new Set(),new Set()];
  [1,4,7,25,63,66,74,92,133,147,252,255,258,277,280,283].forEach(function(id){
    var p=layout.base+id*layout.stride,wanted=anchors[recognizeName(gbaString(b,p+layout.nameOffset,14))];
    if(typeof wanted!=='string')return;
    [LEGACY_TYPES,MODERN_TYPES].forEach(function(types,i){
      if(types[b[p+6]]===wanted||types[b[p+7]]===wanted){counts[i]++;groups[i].add(wanted);}
    });
  });
  var best=counts[1]>counts[0]?1:0;
  return counts[best]>=4&&groups[best].size>=4&&counts[best]>=counts[1-best]+3?
    (best?MODERN_TYPES:LEGACY_TYPES):null;
}
function readLearnset(b,ptr,moves){
  var begin=offset(b,ptr,4),out=[],previous=0;
  if(begin==null||begin%2)return null;
  for(var off=begin;off+4<=b.length&&out.length<100;off+=4){
    var move=u16(b,off),lv=u16(b,off+2);
    if(move===0xffff)return lv===0&&out.length?out:null;
    if(!move||!moves[move]||lv>100||lv<previous)return null;
    out.push({move:move,level:lv});previous=lv;
  }
  return null;
}
// Modern expansion evolution records are method, parameter, species and an
// optional pointer to a terminated table of 8-byte extra conditions. These
// describe the selected ROM's rules, not canonical Pokémon evolution data.
var EVO_NAMES=['NONE','LEVEL','TRADE','ITEM','SPLIT_FROM_EVO','SCRIPT_TRIGGER','LEVEL_BATTLE_ONLY','BATTLE_END','SPIN'];
function readEvolutionConditions(b,ptr,names,types){
  if(!ptr)return [];
  var p=offset(b,ptr,8),out=[];
  if(p==null||p%2)return null;
  for(var i=0;i<16&&p+8<=b.length;i++,p+=8){
    var tag=u16(b,p),a=u16(b,p+2),other=u16(b,p+4);
    if(tag===39)return out;
    if(tag>=39)return null;
    var time=['morning','day','evening','night'][a];
    var named=function(table,id,fallback){var e=table&&table[id];return (typeof e==='string'?e:e&&e.name)||fallback+' #'+id;};
    var text={
      0:a===0?'Male':a===254?'Female':'Gender condition #'+a,
      1:time?'During '+time:'Time condition #'+a,
      2:time?'Not during '+time:'Excluded time #'+a,
      3:'Friendship '+a+' or higher',4:'Attack > Defense',5:'Attack = Defense',6:'Attack < Defense',
      7:'Holding '+named(names.items,a,'item'),
      11:'Beauty '+a+' or higher',12:'Coolness '+a+' or higher',13:'Smartness '+a+' or higher',
      14:'Toughness '+a+' or higher',15:'Cuteness '+a+' or higher',
      16:'With '+named(names.species,a,'species')+' in the party',
      17:'At map '+(a>>>8)+'.'+(a&255),18:'In map section #'+a,
      19:'Knows '+named(names.moves,a,'move'),
      20:'Trade for '+named(names.species,a,'species'),
      21:'With a '+(types[a]||('type #'+a))+' Pokémon in the party',
      23:'Knows a '+(types[a]||('type #'+a))+' move',
      30:'Use '+named(names.moves,a,'move')+' '+other+' times',
      35:'Walk '+a+' steps',37:'In region #'+a,38:'Not in region #'+a
    }[tag];
    out.push(text||('Additional ROM condition #'+tag+' ('+[a,other,u16(b,p+6)].join(', ')+')'));
  }
  return null;
}
function readModernEvolutionList(b,ptr,id,names,types){
  if(!ptr)return [];
  var p=offset(b,ptr,12),out=[];
  if(p==null||p%4)return null;
  for(var i=0;i<40&&p+12<=b.length;i++,p+=12){
    var method=u16(b,p),param=u16(b,p+2),target=u16(b,p+4),cond=u32(b,p+8);
    if(method===0xffff)return param===0&&target===0&&!cond&&i>0?out:null;
    if(method>=EVO_NAMES.length||!names.species[target]||target===id||u16(b,p+6))return null;
    if((method===1||method===6)&&param>100)return null;
    if(method===3&&(!param||!names.items[param]))return null;
    var conditions=readEvolutionConditions(b,cond,names,types);
    if(!conditions)return null;
    if(method===0)continue; // offspring-only entry, not a player evolution
    var text=[null,param?'Level '+param:'Level up','Trade',names.items[param]||('Item #'+param),
      'Split evolution','Overworld trigger',param?'Level '+param+' in battle':'Level up in battle','End of battle','Spin'][method];
    out.push({target:target,method:'EVO_'+EVO_NAMES[method],parameter:param,
      compiledLabel:[text].concat(conditions).join(' · '),conditions:conditions});
  }
  return null;
}
function enrichModernEvolutions(b,layout,data,warnings){
  var learn=layout.learnPointerOffset;
  if(!Number.isInteger(learn)||learn+16>layout.stride)return;
  // The modern layout stores level-up, teachable, egg moves, then evolution
  // pointers. Require corroborating independent lists before reading any.
  var field=learn+12,ids=Object.keys(data.species||{}).map(Number),names=data,types=layout.typeNames;
  var evidence=0,distinct=new Set(),failed=0,rows=new Map();
  ids.forEach(function(id){
    var ptr=u32(b,layout.base+id*layout.stride+field);
    var row=readModernEvolutionList(b,ptr,id,names,types);
    if(ptr){
      if(row&&row.length){evidence++;distinct.add(ptr);}
      else if(row==null)failed++;
    }
    if(row!=null)rows.set(id,row);
  });
  if(evidence<12||distinct.size<12||failed>evidence/5)return;
  rows.forEach(function(row,id){
    data.species[id].evolutions=row;
    data.species[id].evolutionVerified=true;
  });
  warnings.push('Recovered evolution links from '+evidence+' compiled species records. Conditions that cannot be named are shown by their ROM IDs.');
}

function enrichModernSpecies(b,layout,species,moves,abilities,warnings){
  var rows=Object.keys(species),sample=rows.slice(0,80),anchored={bulbasaur:'Overgrow',
    charmander:'Blaze',squirtle:'Torrent',pikachu:'Static',treecko:'Overgrow',
    torchic:'Blaze',mudkip:'Torrent',caterpie:'Shield Dust',rattata:'Run Away',magikarp:'Swift Swim'};
  // Modern SpeciesInfo stores three little-endian ability IDs between the
  // first fixed numeric fields and the two inline names.
  var abilityCandidates=[];
  for(var a=18;a<layout.nameOffset-12;a+=2){
    var points=0,names=new Set(),valid=0,nonzero=0;
    sample.concat(['129','252','255','258']).forEach(function(id){
      var p=layout.base+Number(id)*layout.stride+a,ids=[u16(b,p),u16(b,p+2),u16(b,p+4)];
      if(ids.some(function(x){return x==null||x&&!abilities[x];}))return;
      valid++;if(ids[0])nonzero++;
      var wanted=anchored[recognizeName(species[id]&&species[id].name)];
      if(typeof wanted==='string'&&abilities[ids[0]]===wanted){points++;names.add(wanted);}
    });
    if(points>=4&&names.size>=3&&valid>=sample.length*.8&&nonzero>=sample.length*.75)
      abilityCandidates.push({at:a,points:points});
  }
  abilityCandidates.sort(function(x,y){return y.points-x.points;});
  var abilityAt=abilityCandidates.length&&
    (abilityCandidates.length===1||abilityCandidates[0].points>abilityCandidates[1].points)?abilityCandidates[0].at:null;
  var learnCandidates=[];
  for(var f=Math.ceil((layout.nameOffset+20)/4)*4;f+4<=layout.stride;f+=4){
    var valid=0,distinct=new Set();
    sample.forEach(function(id){
      var ptr=u32(b,layout.base+id*layout.stride+f),ls=readLearnset(b,ptr,moves);
      if(ls&&ls.length>=3){valid++;distinct.add(ptr);}
    });
    if(valid>=Math.max(8,sample.length*.65)&&distinct.size>=8)learnCandidates.push({at:f,valid:valid});
  }
  learnCandidates.sort(function(x,y){return y.valid-x.valid;});
  var learnAt=learnCandidates.length&&
    (learnCandidates.length===1||learnCandidates[0].valid>learnCandidates[1].valid+sample.length*.12)?learnCandidates[0].at:null;
  var abilityCount=0,learnCount=0;
  rows.forEach(function(id){
    var p=layout.base+id*layout.stride,e=species[id];
    if(abilityAt!=null){
      var ids=[u16(b,p+abilityAt),u16(b,p+abilityAt+2),u16(b,p+abilityAt+4)];
      if(ids.every(function(x){return x===0||typeof abilities[x]==='string';})&&ids.some(Boolean)){
        e.abilityIds=ids.filter(Boolean);
        e.abilities=ids.map(function(x){return abilities[x]||null;});
        abilityCount++;
      }
    }
    if(learnAt!=null){
      var ls=readLearnset(b,u32(b,p+learnAt),moves);
      if(ls){e.levelUpMoves=ls;e.learnableMoves=Array.from(new Set(ls.map(function(x){return x.move;})));learnCount++;}
    }
  });
  if(abilityCount||learnCount)warnings.push('Recovered ability slots for '+abilityCount+' species and level-up moves for '+learnCount+'. TM, tutor, and egg moves are not included in the level-up list.');
  return learnAt;
}
function readShortDescription(b,ptr,max){
  var start=offset(b,ptr,1);
  if(start==null)return '';
  var out='',unknown=0;
  for(var i=0;i<max&&start+i<b.length;i++){
    var byte=b[start+i];
    if(byte===255)return out.trim().length>=8&&unknown<=i/10?out.trim():'';
    if(byte===254||byte===250||byte===251)out+=' ';
    else {var c=gbaChar(byte);if(c)out+=c;else unknown++;}
  }
  return '';
}
// Ability prose needs punctuation that the historical species-name
// decoder deliberately ignores. These are Gen III international glyphs,
// not ROM-specific mechanics or a list of predefined ability names.
var ABILITY_GLYPHS={0x2d:'&',0x2e:'+',0x35:'=',0x36:';',0x39:'~',0x51:'¿',0x52:'¡',
  0x5a:'Í',0x5b:'%',0x5c:'(',0x5d:')',0x68:'â',0x6f:'í',0x85:'<',0x86:'>',
  0xaf:'·',0xb0:'…',0xb1:'“',0xb2:'”',0xb3:'‘',0xb7:'¥',0xb9:'×',0xba:'/',
  0xf1:'Ä',0xf2:'Ö',0xf3:'Ü',0xf4:'ä',0xf5:'ö',0xf6:'ü'};
var ABILITY_TEXT_COMMANDS={1:1,2:1,3:1,4:3,5:1,6:1,7:0,8:1,9:0,10:0,11:2,12:1,
  13:1,14:1,15:0,16:2,17:1,18:1,19:1,20:1,21:0,22:0,23:0,24:0,25:1,26:1,27:1,28:3};
function readAbilityDescription(b,ptr,max){
  var start=offset(b,ptr,1);
  if(start==null)return '';
  var end=Math.min(start+max,b.length),out='',unknown=0;
  for(var at=start;at<end;at++){
    var byte=b[at];
    if(byte===255){
      out=out.replace(/ +/g,' ').trim();
      return out.length>=8&&unknown<=(at-start)/10&&/[a-z]{3}/i.test(out)?out:'';
    }
    if(byte===0xfa||byte===0xfb||byte===0xfe){out+=' ';continue;}
    if(byte===0xfc){
      var cmd=b[++at],n=ABILITY_TEXT_COMMANDS[cmd];
      if(n==null||at+n>=end)return '';
      if(cmd===12){
        // The international escaped tall plus is a real modifier.
        out+=b[at+1]===0xfb?'+':'�';
      }
      if(cmd===21||cmd===22)out+='�'; // language switches require a different glyph map
      at+=n;
      continue;
    }
    if(byte===0xfd||byte===0xf7){
      if(++at>=end)return '';
      out+='[unresolved text]';
      continue;
    }
    if(byte===0x53&&at+1<end&&b[at+1]===0x54){out+='Pokémon';at++;continue;}
    var glyph=ABILITY_GLYPHS[byte]||gbaChar(byte);
    if(glyph)out+=glyph;
    else {out+='�';unknown++;}
  }
  return '';
}
function clarifyAbilityDescription(raw){
  if(!raw||/�|\[unresolved text\]/.test(raw))return raw;
  // Expand only bounded, complete clauses. Do not "recognize" an ability
  // by name or guess missing directions, thresholds, chances or targets.
  var clauses=raw.split(';'),changed=false;
  var types='Normal|Fighting|Flying|Poison|Ground|Rock|Bug|Ghost|Steel|Fire|Water|Grass|Electric|Psychic|Ice|Dragon|Dark|Fairy|Stellar';
  var typeScale=new RegExp('^('+types+') ([0-9]+(?:\\.[0-9]+)?)[x×]$','i');
  var typeMoveScale=new RegExp('^('+types+')(?:-type)? moves ([0-9]+(?:\\.[0-9]+)?)[x×] damage$','i');
  var lines=clauses.map(function(clause){
    var text=clause.trim(),body=text.replace(/\.$/,''),m,result=null;
    if(/^Attract ignores gender$/i.test(body))result='Attract works regardless of gender';
    else if(/^Contact burns foes$/i.test(body))result='Contact can burn the opposing Pokémon';
    else if((m=/^([0-9]+(?:\.[0-9]+)?)[x×] singles damage$/i.exec(body)))
      result='Damage is multiplied by '+m[1]+'× in single battles';
    else if((m=typeMoveScale.exec(body)))result=m[1]+'-type moves deal '+m[2]+'× damage';
    else if((m=typeScale.exec(body)))result=m[1]+'-type damage is '+m[2]+'× normal';
    if(result){changed=true;return result+'.';}
    return text;
  });
  if(!changed)return raw;
  // Keep the literal wording of unmatched clauses. Replace separators
  // with sentence punctuation only when at least one clause was clarified.
  return lines.filter(Boolean).map(function(line){
    return /[.!?]$/.test(line)?line:line+'.';
  }).join(' ');
}
// Admit prose only behind a discovered record's aligned ROM pointer. Names,
// binary data and unterminated text cannot identify a description field.
function readReferenceProse(b,ptr,max,minWords){
  var start=offset(b,ptr,1),out='',unknown=0;
  if(start==null)return '';
  for(var i=0;i<max&&start+i<b.length;i++){
    var byte=b[start+i];
    if(byte===255){
      var description=out.replace(/ +/g,' ').trim();
      var words=description.match(/[A-Za-zÀ-ÿ]{2,}/g)||[];
      return unknown<=i/20&&description.length>=13&&words.length>=minWords
        &&/[A-Za-zÀ-ÿ]/.test(description.charAt(0))?description:'';
    }
    if(byte===254||byte===250||byte===251)out+=' ';
    else {
      // Runtime controls, placeholders and macros are not literal prose.
      if(byte===252||byte===253||byte===247||byte===249)return '';
      var c=gbaChar(byte);if(c)out+=c;else {unknown++;out+=' ';}
    }
  }
  return '';
}
function inferReferenceDescriptions(b,base,stride,names,nameOffset,max,minWords){
  if(base==null||!Number.isInteger(stride)||stride<20||stride>2048)return null;
  var ids=Object.keys(names).map(Number).filter(function(id){
    return id>0&&base+id*stride+stride<=b.length;
  }).sort(function(a,c){return a-c;});
  if(ids.length<12)return null;
  // Mix the initial entries with a stratified sample from the whole set so
  // placeholder-heavy gaps cannot establish a field by themselves.
  var sample=Array.from(new Set(ids.slice(0,24).concat(
    Array.from({length:32},function(_,i){return ids[Math.floor(i*(ids.length-1)/31)];}))));
  var candidates=[];
  for(var field=0;field+4<=stride;field+=4){
    if(field===nameOffset)continue;
    var count=0,distinct=new Set(),firstCoverage=0;
    for(var j=0;j<sample.length;j++){
      var id=sample[j],record=base+id*stride;
      var decoded=readReferenceProse(b,u32(b,record+field),max,minWords);
      if(!decoded)continue;
      count++;distinct.add(decoded);
      if(j<12)firstCoverage++;
    }
    if(count>=Math.max(10,Math.ceil(sample.length*.62))&&firstCoverage>=7&&distinct.size>=8)
      candidates.push({field:field,count:count,distinct:distinct.size});
  }
  if(!candidates.length)return null;
  candidates.sort(function(a,c){return c.count-a.count||c.distinct-a.distinct;});
  var winner=candidates[0],runner=candidates[1];
  if(runner&&winner.count-runner.count<Math.max(3,Math.ceil(sample.length*.1)))return null;
  var rows={};
  for(var id of ids){
    var prose=readReferenceProse(b,u32(b,base+id*stride+winner.field),max,minWords);
    if(prose)rows[id]=prose;
  }
  return {rows:rows,field:winner.field};
}
// Expansion's 44-byte Item and 48-byte ItemInfo share these fields.
// The extended layout adds a final shop-criteria callback after the palette.
function expansionItemLayout(table,nameField,descriptionField){
  return !!(table&&(table.stride===44||table.stride===48)&&nameField===20&&descriptionField===12);
}
function readModernItemMetadata(b,base,table,nameField,descriptionField){
  if(!expansionItemLayout(table,nameField,descriptionField))return null;
  var pockets=['Items','Poké Balls','TMs & HMs','Berries','Key Items'],rows={};
  var anchors=new Map([['potion',0],['rarecandy',0],['pokeball',1],['greatball',1],
    ['ultraball',1],['masterball',1],['oranberry',3],['sitrusberry',3],['oldrod',4],['townmap',4]]);
  var groups=new Set(),prices=new Set(),valid=0,total=0,mismatches=0;
  Object.keys(table.names).forEach(function(id){
    var p=base+Number(id)*table.stride,totalName=recognizeName(table.names[id]);
    if(p+table.stride>b.length)return;
    total++;
    var pocket=b[p+30]>>>3,price=u32(b,p),expected=anchors.get(totalName);
    if(/^tm0*1$/.test(totalName))expected=2;
    if(expected!=null){
      if(pocket===expected)groups.add(expected);
      else mismatches++;
    }
    // Values exceeding common expansion shop limits are not evidence.
    if(pocket>5||price>9999999)return;
    valid++;prices.add(price);
    rows[id]={price:price};
    if(pocket<5)rows[id].pocket=pockets[pocket];
  });
  return total>=20&&valid>=Math.ceil(total*.95)&&mismatches===0&&groups.has(1)
    &&groups.size>=3&&prices.has(0)&&prices.size>=6?rows:null;
}
function readModernMoveDetails(b,base,table,types){
  var rows={},valid=0,names=Object.keys(table.names);
  // Expansion 1.14 packs Physical/Special/Status as 0/1/2; the
  // 64-byte revision prepends a "none" enum. Validate with several
  // familiar moves across all categories instead of trusting a ROM version.
  var zeroBased=table.stride===60, categoryBase=zeroBased?0:1;
  if(zeroBased){
    var anchors=new Map([['pound',0],['tackle',0],['quickattack',0],['flamethrower',1],
      ['icebeam',1],['thunderbolt',1],['swordsdance',2],['growl',2],['protect',2]]);
    var matched=0,seen=0,categories=new Set();
    names.forEach(function(id){
      var expected=anchors.get(recognizeName(table.names[id]));
      if(expected==null)return;
      var packed=u16(b,base+Number(id)*table.stride+10);
      if(packed==null)return;
      seen++;
      if(((packed>>>5)&3)===expected){matched++;categories.add(expected);}
    });
    if(matched<6||matched<Math.ceil(seen*.8)||categories.size!==3)return null;
  }
  // These profiles place the signed priority nibble at +20 under
  // arm-none-eabi's alignment rules, not next to PP at +16.
  var priorityAnchors=new Map([['pound',0],['swordsdance',0],['quickattack',1],
    ['machpunch',1],['protect',4],['detect',4],['focuspunch',-3],['counter',-5]]);
  var priorities=new Set(),confirmed=0;
  if(table.stride===60||table.stride===64)names.forEach(function(id){
    var expected=priorityAnchors.get(recognizeName(table.names[id])),p=base+Number(id)*table.stride;
    if(expected==null||p+21>b.length)return;
    if((b[p+20]<<28>>28)===expected){confirmed++;priorities.add(Math.sign(expected));}
  });
  var priorityVerified=confirmed>=4&&priorities.size===3;
  names.forEach(function(id){
    var p=base+Number(id)*table.stride,word=u16(b,p+10);
    if(word==null||p+17>b.length)return;
    var type=types[word&31],category=['Physical','Special','Status'][((word>>>5)&3)-categoryBase],
      power=word>>>7,accuracy=b[p+12]&127,pp=b[p+14],
      description=readShortDescription(b,u32(b,p+4),220);
    if(!category||accuracy>100||pp>64||power>300||!description)return;
    rows[id]={name:table.names[id],type:type||null,category:category,power:power,accuracy:accuracy,
      pp:pp,description:description};
    if(priorityVerified&&p+21<=b.length)rows[id].priority=(b[p+20]<<28)>>28;
    valid++;
  });
  return valid>=Math.max(12,names.length*.7)?rows:null;
}

function extractSpecies(b,layout,count,limit,warnings){
  var out={},root=layout.base==null?null:asOffset(b,layout.base,1),stride=Number(layout.stride),nameOffset=Number(layout.nameOffset);
  if(root==null||!Number.isInteger(stride)||stride<12||stride>2048||!Number.isInteger(nameOffset)||nameOffset<0||nameOffset+12>stride)return out;
  var n=Math.min(count||limit||386,limit||count||386,MAX_SPECIES,Math.floor((b.length-root)/stride));
  for(var i=1;i<n;i++){
    var p=root+i*stride,nm=gbaString(b,p+nameOffset,Math.min(14,stride-nameOffset));
    if(!nm||/^\?+$/.test(nm))continue;
    var entry={name:nm,constant:'SPECIES_ROM_'+i,romSpeciesId:i};
    var hp=b[p],atk=b[p+1],def=b[p+2],spe=b[p+3],spa=b[p+4],spd=b[p+5];
    if([hp,atk,def,spe,spa,spd].every(function(x){return x>0&&x<=255;})){
      entry.baseStats=[hp,atk,def,spe,spa,spd];
      entry.bst=hp+atk+def+spe+spa+spd;
    }
    var typeNames=layout.typeNames||[],type1=typeNames[b[p+6]],type2=typeNames[b[p+7]];
    if(type1&&type2)entry.types=type1===type2?[type1]:[type1,type2];
    out[String(i)]=entry;
  }
  if(Object.keys(out).length<10)warnings.push('Species table was not readable at the detected layout.');
  return out;
}
function extractNames(b,base,step,count){var out={};if(base==null||step<2||step>64)return out;for(var i=1;i<Math.min(count,MAX_SPECIES);i++){var s=gbaString(b,base+i*step,step);if(s&&s.length>1)out[String(i)]=s;}return out;}
// Recover named move/item/ability tables when the ROM retains the
// documented Emerald/Expansion pointers. Strides are verified against
// multiple known entries to avoid reading arbitrary code as game data.
function recognizeName(s){return String(s||'').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');}
function inferPointerTable(b,base,fieldOffset,firstNames,count,minStride,maxStride){
  if(base==null)return null;
  for(var stride=minStride;stride<=maxStride;stride+=4){
    var hits=0,total=0;
    Object.keys(firstNames).forEach(function(key){
      var p=base+stride*Number(key)+fieldOffset;
      if(p+4>b.length)return;
      var nameOff=offset(b,u32(b,p),32);
      if(nameOff==null)return;
      total++;
      if(recognizeName(gbaString(b,nameOff,40))===recognizeName(firstNames[key]))hits++;
    });
    if(hits!==Object.keys(firstNames).length||total!==hits)continue;
    var names={},good=0;
    for(var n=1;n<Math.min(count||350,4096);n++){
      var o=base+stride*n+fieldOffset,ptr=offset(b,u32(b,o),2);
      if(ptr==null)continue;
      var name=gbaString(b,ptr,40);
      if(name.length>=2&&name.length<=30&&/^[A-Za-zÀ-ÿ0-9 .!?'-]+$/.test(name)){
        names[String(n)]=name;
        if(n<25)good++;
      }
    }
    if(good>=12)return {names:names,stride:stride};
  }
  return null;
}
function inferInlineNameTable(b,base,names,count,minStride,maxStride){
  if(base==null)return null;
  for(var stride=minStride;stride<=maxStride;stride+=4){
    var hits=0;
    Object.keys(names).forEach(function(key){
      var name=gbaString(b,base+stride*Number(key),40);
      if(recognizeName(name)===recognizeName(names[key]))hits++;
    });
    if(hits!==Object.keys(names).length)continue;
    var out={},good=0;
    for(var i=1;i<Math.min(count||350,4096);i++){
      var n=gbaString(b,base+stride*i,Math.min(stride,40));
      if(n.length>=2&&/^[A-Za-zÀ-ÿ0-9 .!?'-]+$/.test(n)){out[i]=n;if(i<25)good++;}
    }
    if(good>=12)return {names:out,stride:stride};
  }
  return null;
}
// Header modes and entropy coding described by pokeemerald-expansion's
// decompression format. This implementation bounds every input and output read.
function decodeSmolGba(b,start,maxBytes){
  if(!Number.isInteger(start)||start<0||start+8>b.length)return null;
  var word=u32(b,start), second=u32(b,start+4), mode=word&15;
  var bytes=((word>>>4)&0x3fff)*4, ns=word>>>18, nl=second>>>19;
  if(mode<1||mode>6||!bytes||bytes>(maxBytes||16384)||!ns||!nl||ns>bytes/2)return null;
  var hasLo=mode>=4, hasSym=mode===2||mode===3||mode>=5, delta=mode===3||mode===6;
  var off=start+8, state=second&63, bit=0, width=((second>>>6)&8191)*4;
  function table(at){
    if(at+12>b.length)return null;
    var f=new Uint8Array(16), result=[];
    for(var i=0;i<3;i++){
      var part=u32(b,at+i*4);
      for(var j=0;j<5;j++)f[5*i+j]=(part>>>(j*6))&63;
      f[15]+=(part>>>30)<<(i*2);
    }
    for(var symbol=0;symbol<16;symbol++){
      for(var x=f[symbol];x<2*f[symbol];x++){
        var n=6-Math.floor(Math.log2(x)), base=(x<<n)-64;
        result.push([symbol,n,base]);
      }
    }
    return result.length===64?result:null;
  }
  var loTable=hasLo?table(off):null;if(hasLo){if(!loTable)return null;off+=12;}
  var symTable=hasSym?table(off):null;if(hasSym){if(!symTable)return null;off+=12;}
  if(!(hasLo||hasSym))width=0;
  if(off+width+(hasSym?0:2*ns)+(hasLo?0:nl)>b.length)return null;
  var input=off, result=new Uint16Array(bytes/2), sym=new Uint16Array(ns), lo=new Uint8Array(nl);
  function nibble(t,last){
    var entry=t[state], n=entry[1];
    // The last symbol is encoded in the current state; its next state is not stored.
    if(last)return entry[0];
    if(bit+n>width*8)return -1;
    var v=0;
    for(var i=0;i<n;i++,bit++)v|=((b[input+(bit>>>3)]>>>(bit&7))&1)<<i;
    state=entry[2]+v;
    return entry[0];
  }
  if(hasLo)for(var i=0;i<nl;i++){
    var a=nibble(loTable), z=nibble(loTable,!hasSym&&i===nl-1);
    if(a<0||z<0)return null;
    lo[i]=a|(z<<4);
  }
  off+=width;
  if(hasSym){
    var prev=0;
    for(var j=0;j<ns;j++){
      var w=0;
      for(var k=0;k<4;k++){
        var c=nibble(symTable,j===ns-1&&k===3);if(c<0)return null;
        prev=delta?(prev+c)&15:c;
        w|=prev<<(k*4);
      }
      sym[j]=w;
    }
  }else{
    for(var q=0;q<ns;q++)sym[q]=u16(b,off+2*q);
    off+=2*ns;
  }
  if(!hasLo)lo.set(b.subarray(off,off+nl));
  var l=0, s=0, d=0;
  function integer(){
    if(l>=nl)return -1;
    var x=lo[l++];if(!(x&128))return x;
    return l<nl?(x&127)|(lo[l++]<<7):-1;
  }
  while(l<nl){
    var length=integer(), distance=integer();
    if(length<0||distance<=0)return null;
    if(length){
      if(s>=ns||d+length+1>result.length||distance>d+1)return null;
      result[d++]=sym[s++];
      for(var n=0;n<length;n++,d++)result[d]=result[d-distance];
    }else{
      if(s+distance>ns||d+distance>result.length)return null;
      result.set(sym.subarray(s,s+distance),d); s+=distance; d+=distance;
    }
  }
  if(d!==result.length||s!==ns)return null;
  var output=new Uint8Array(bytes);
  for(var p=0;p<result.length;p++){output[p*2]=result[p];output[p*2+1]=result[p]>>>8;}
  return output;
}

function lz77(b,off,maxBytes){
  if(off==null||b[off]!==0x10||off+4>b.length)return null;
  var length=b[off+1]|(b[off+2]<<8)|(b[off+3]<<16);
  if(length<=0||length>(maxBytes||262144))return null;
  var out=new Uint8Array(length),src=off+4,dst=0;
  while(dst<length){
    if(src>=b.length)return null;var flags=b[src++];
    for(var bit=7;bit>=0&&dst<length;bit--){
      if(!(flags&(1<<bit))){if(src>=b.length)return null;out[dst++]=b[src++];continue;}
      if(src+1>=b.length)return null;
      var x=b[src++],y=b[src++],size=(x>>4)+3,back=((x&15)<<8)+y+1;
      if(back>dst||dst+size>length)return null;
      while(size--)out[dst]=out[dst++-back];
    }
  }return out;
}
function tilesToRgba(tiles,palette,width,height){
  if(!tiles||tiles.length<(width*height/2)||!palette||palette.length<32)return null;
  var pixels=new Uint8ClampedArray(width*height*4),tilesWide=width/8;
  for(var y=0;y<height;y++)for(var x=0;x<width;x++){
    var tile=((y>>3)*tilesWide+(x>>3))*32+((y&7)*4)+((x&7)>>1);
    var val=tiles[tile],c=(x&1)?val>>4:val&15,color=u16(palette,c*2),idx=(y*width+x)*4;
    pixels[idx]=(color&31)*255/31;pixels[idx+1]=((color>>5)&31)*255/31;pixels[idx+2]=((color>>10)&31)*255/31;pixels[idx+3]=c===0?0:255;
  }return pixels;
}
// Expansion ItemInfo stores a 3x3 4bpp tile pic and a raw BGR555
// palette. TMs/HMs select their art and move-type palette in game code,
// not through these two columns, so an empty record is not a generic disc.
function readModernItemIcon(b,pic,pal){
  var at=offset(b,pic,8), palette=offset(b,pal,32);
  if(at==null||palette==null||at%4||palette%2)return null;
  for(var i=0;i<16;i++)if(u16(b,palette+i*2)>0x7fff)return null;
  var tiles=b[at]===0x10?lz77(b,at,288):decodeSmolGba(b,at,288);
  if(!tiles||tiles.length!==288)return null;
  var ink=0;
  for(var packed of tiles){if(packed&15)ink++;if(packed>>>4)ink++;}
  return ink>=8&&ink<576?tilesToRgba(tiles,b.subarray(palette,palette+32),24,24):null;
}
// Extra modern expansion path for machines: the runtime combines a
// shared TM/HM picture with the compiled move type's palette. Require the
// machine-to-move table, named TypeInfo records, the reversed contiguous
// palette/graphics layout and a real paired reference to both pictures.
function readModernMachineIconPairs(b,items,moves){
  if(!items||!moves)return null;
  var machines=[];
  for(var id of Object.keys(items)){
    var item=items[id],needle=/^(TM|HM)([0-9]+)$/i.exec(item.name);
    if(item.pocket==='TMs & HMs'&&item.description&&needle)machines.push({id:+id,kind:needle[1].toUpperCase(),index:+needle[2]});
  }
  machines.sort(function(a,c){return a.id-c.id;});
  if(machines.length<24||machines.length>256||machines[0].index!==1||machines[0].kind!=='TM')return null;
  for(var i=1;i<machines.length;i++){
    var last=machines[i-1],next=machines[i];
    if(next.kind===last.kind?next.index!==last.index+1:last.kind!=='TM'||next.index!==1)return null;
  }
  if(machines[machines.length-1].kind!=='HM')return null;
  var lookup=null,head=machines[0].id;
  for(var at=4;at+machines.length*4<=b.length;at+=4){
    if(b[at]!== (head&255)||u16(b,at)!==head||u32(b,at-4)!==0)continue;
    var matches=machines.every(function(m,k){
      var move=u16(b,at+4*k+2);
      return u16(b,at+4*k)===m.id&&!!(move&&moves[move]&&moves[move].type);
    });
    if(matches){if(lookup!==null)return null;lookup=at;}
  }
  if(lookup===null)return null;
  var names=['Normal','Fighting','Flying','Poison','Ground','Rock','Bug','Ghost','Steel','Mystery',
    'Fire','Water','Grass','Electric','Psychic','Ice','Dragon','Dark','Fairy','Stellar'];
  var types=null,first=encodeGba(names[0]).concat([255]),start=0;
  while((start=findBytes(b,first,start,b.length))>=0){
    var base=start++;if(base%4||base+40*names.length>b.length||
      !names.every(function(n,k){return gbaString(b,base+40*k,9)===(n==='Mystery'?'???':n);}))continue;
    var pal=new Map(names.map(function(n,k){return [n,u32(b,base+40*k+36)];}));
    var normal=pal.get('Normal'),normalOff=offset(b,normal,32);
    var compiledOrder=['Normal','Fire','Water','Electric','Grass','Ice','Fighting','Poison','Ground','Flying',
      'Psychic','Bug','Rock','Ghost','Dragon','Dark','Steel','Mystery','Fairy'];
    // Some older builds omit the unused Mystery palette entirely.
    if(pal.get('Mystery')===0)compiledOrder=compiledOrder.filter(function(n){return n!=='Mystery';});
    if(normalOff==null||!compiledOrder.every(function(n,k){return pal.get(n)===normal-32*k;}))continue;
    if(types)return null;types=pal;
  }
  if(!types)return null;
  var hm=types.get('Normal')+32,hmOff=offset(b,hm,8);
  if(hmOff==null)return null;
  // SMOL header lengths mirror the shared decoder. A following aligned
  // stream is expected because the two declarations are consecutive.
  var a=u32(b,hmOff),c=u32(b,hmOff+4),mode=a&15;
  if(mode<1||mode>6)return null;
  var hasLo=mode>=4,hasSym=mode===2||mode===3||mode>=5;
  var packed=8+12*(Number(hasLo)+Number(hasSym))+((hasLo||hasSym)?((c>>>6)&8191)*4:0)
    +(hasSym?0:(a>>>18)*2)+(hasLo?0:c>>>19);
  var tm=hm+Math.ceil(packed/4)*4;
  if(!readModernItemIcon(b,hm,types.get('Normal'))||!readModernItemIcon(b,tm,types.get('Normal')))return null;
  var refs=[];
  for(var addr of [hm,tm])for(var j=0;j<4;j++)refs.push((addr>>>(j*8))&255);
  var ref=findBytes(b,refs,0,b.length);
  if(ref<0||ref%4||findBytes(b,refs,ref+1,b.length)>=0)return null;
  var result=new Map();
  for(var k=0;k<machines.length;k++){
    var m=machines[k],move=moves[u16(b,lookup+4*k+2)],palette=types.get(move.type);
    if(!palette)return null;
    result.set(m.id,[m.kind==='TM'?tm:hm,palette]);
  }
  return result;
}
function createModernItemIconReader(b,base,table,metadata){
  if(!table||!table.names||(table.stride!==44&&table.stride!==48))return null;
  var pairs=new Map(),names=table.names;
  Object.keys(metadata||names).forEach(function(id){
    if(metadata?(metadata[id]&&metadata[id].pocket==='TMs & HMs'):/^(TM|HM)[0-9]+$/i.test(names[id]))return;
    var p=base+Number(id)*table.stride,pic=u32(b,p+36),pal=u32(b,p+40);
    var at=offset(b,pic,8), colors=offset(b,pal,32);
    if(at==null||colors==null||at%4||colors%2)return;
    var head=u32(b,at);
    if(!((b[at]===0x10&&(head>>>8)===288)||
      ((head&15)>=1&&(head&15)<=6&&(((head>>>4)&0x3fff)*4)===288)))return;
    pairs.set(Number(id),[pic,pal]);
  });
  var unique=Array.from(new Map(Array.from(pairs.values()).map(function(pair){return [pair.join(':'),pair];})).values());
  if(unique.length<8)return null;
  var valid=0,n=Math.min(unique.length,16);
  for(var i=0;i<n;i++){
    var pair=unique[Math.floor(i*(unique.length-1)/(n-1))];
    if(readModernItemIcon(b,pair[0],pair[1]))valid++;
  }
  if(valid<Math.ceil(n*.8))return null;
  return {get count(){return pairs.size;},has:function(id){return pairs.has(Number(id));},get:function(id){
    var pair=pairs.get(Number(id));
    return pair?readModernItemIcon(b,pair[0],pair[1]):null;
  },registerMachines:function(machines){
    machines.forEach(function(pair,id){if(!pairs.has(id))pairs.set(id,pair);});
  }};
}
function readIcon(b,iconPtr,palettePtr){
  // Most Emerald icons are raw 4bpp, but expanded graphics packs can use
  // LZ77 for either tiles or the palette.
  var icon=asOffset(b,iconPtr,4),pal=asOffset(b,palettePtr,4);
  if(icon==null||pal==null)return null;
  var packedTiles=b[icon]===0x10?lz77(b,icon,512):null;
  var packedPalette=b[pal]===0x10?lz77(b,pal,32):null;
  var tiles=packedTiles&&packedTiles.length===512?packedTiles:b.subarray(icon,icon+512);
  var palette=packedPalette&&packedPalette.length>=32?packedPalette:b.subarray(pal,pal+32);
  return tilesToRgba(tiles,palette,32,32);
}
// Modern inline icons are two raw 32×32 4bpp frames. Validate the
// palette table and look for one pointer column with consistently transparent
// margins and similar, not identical, frames across many species.
function findModernIconLayout(b,header,layout,ids){
  var pal=header&&header.iconPalettes,learn=layout.learnPointerOffset;
  if(pal==null||!Number.isInteger(learn)||learn<30)return null;
  var tag=u16(b,pal+4),paletteAt=[];
  for(var i=0;i<6;i++){
    var at=offset(b,u32(b,pal+i*8),32);
    if(at==null||u16(b,pal+i*8+4)!==tag+i||u16(b,pal+i*8+6)!==0)return null;
    var colors=new Set();
    for(var j=0;j<16;j++){var color=u16(b,at+j*2);if(color>=32768)return null;colors.add(color);}
    if(colors.size<4)return null;
    paletteAt.push(at);
  }
  // Packed icon-palette flags precede the aligned shadow parameters and move
  // pointers in modern SpeciesInfo. Reject the layout if that byte doesn't
  // behave like a palette selector.
  var selector=learn-10,sample=ids.slice(0,80),palOk=0,selected=new Set();
  sample.forEach(function(id){
    var index=b[layout.base+id*layout.stride+selector]&7;
    if(index<6){palOk++;selected.add(index);}
  });
  if(sample.length<24||palOk<sample.length*.95||selected.size<3)return null;
  function iconLike(ptr){
    var p=offset(b,ptr,1024);
    if(p==null||p%4||[0,480,512,992].some(function(i){return b[p+i]!==0;}))return false;
    var filled=[0,0],colors=[new Set(),new Set()],same=0;
    for(var i=0;i<1024;i++){
      var value=b[p+i],lo=value&15,hi=value>>>4,frame=i>>>9;
      filled[frame]+=Number(!!lo)+Number(!!hi);colors[frame].add(lo);colors[frame].add(hi);
      if(i<512&&value===b[p+i+512])same++;
    }
    return same>210&&same<511&&filled.every(function(n){return n>75&&n<760;})
      &&colors.every(function(set){return set.size>=5&&set.has(0);});
  }
  var candidates=[];
  for(var field=Math.ceil((layout.nameOffset+24)/4)*4;field<=learn-16;field+=4){
    var score=0;
    sample.forEach(function(id){if(iconLike(u32(b,layout.base+id*layout.stride+field)))score++;});
    if(score>=Math.max(12,sample.length*.25))candidates.push({field:field,score:score});
  }
  candidates.sort(function(x,y){return y.score-x.score;});
  if(!candidates.length||(candidates.length>1&&candidates[0].score-candidates[1].score<8))return null;
  return {pointer:candidates[0].field,selector:selector,paletteAt:paletteAt};
}
// Older Expansion records retain the size/offset bytes and packed icon
// selector, but gender/footprint features change their relative positions.
// The official 1.14.3 ABI declares 4bpp sprites and six icon palettes.
// Recover roles from aligned pointer/size/palette evidence instead of tying
// graphics to independently detected move or type tables.
function readExpansionIconSheet(b,ptr){
  var off=offset(b,ptr,4);
  if(off==null||off%4)return null;
  var declared=b[off+1]|b[off+2]<<8|b[off+3]<<16;
  if(b[off]===0x10&&(declared===512||declared===1024)){
    var decoded=lz77(b,off,1024);
    if(decoded)return decoded;
  }
  return off+1024<=b.length?b.subarray(off,off+1024):null;
}
function findExpansionIconLayout(b,header,layout,ids){
  if(!layout||!Number.isInteger(layout.base)||!Number.isInteger(layout.stride)
    ||!Number.isInteger(layout.nameOffset)||ids.length<24)return null;
  var pal=header&&header.iconPalettes;
  if(pal==null||pal+48>b.length)return null;
  var tag=u16(b,pal+4),paletteAt=[],lowColor=0;
  function colorPalette(off,min){
    if(off==null||off+32>b.length||(off&1))return false;
    var set=new Set();
    for(var c=0;c<16;c++){
      var color=u16(b,off+c*2);if(color>=0x8000)return false;
      set.add(color);
    }
    return set.size>=min;
  }
  for(var i=0;i<6;i++){
    var p=offset(b,u32(b,pal+8*i),32);
    if(u16(b,pal+8*i+4)!==tag+i||u16(b,pal+8*i+6)||!colorPalette(p,2)||paletteAt.includes(p))return null;
    if(!colorPalette(p,3))lowColor++;
    paletteAt.push(p);
  }
  function picture(ptr){
    var p=offset(b,ptr,8);if(p==null||(p&3))return false;
    var word=u32(b,p),kind=word&15,n=0;
    if(b[p]===0x10)n=word>>>8;
    else if(kind>=1&&kind<=6&&(word>>>18)>0&&(u32(b,p+4)>>>19)>0)n=(word>>>4&0x3fff)*4;
    return n>=2048&&n<=16384&&n%2048===0;
  }
  var candidates=[],sample=ids.slice(0,64).map(Number).filter(function(id){return Number.isInteger(id)&&id>0&&layout.base+(id+1)*layout.stride<=b.length;});
  if(sample.length<24)return null;
  function plausibleIcon(sheet){
    if(!sheet)return false;
    for(var frame=0;frame<sheet.length/512;frame++){
      var fill=0,seen=0;
      for(var i=0;i<512;i++){
        var v=sheet[frame*512+i];fill+=Number(!!(v&15))+Number(!!(v>>>4));
        seen|=1<<(v&15)|1<<(v>>>4);
      }
      var colors=0;while(seen){seen&=seen-1;colors++;}
      if(fill<55||fill>925||colors<4)return false;
    }
    return true;
  }
  function picSize(v){return (v>>>4)>=1&&(v>>>4)<=8&&(v&15)>=1&&(v&15)<=8;}
  for(var field=(layout.nameOffset+24+3)&~3;field+13<=Math.min(layout.stride,layout.nameOffset+140);field+=4){
    var profiles=[];
    for(var gap of [0,8]){
      var valid=[];
      for(var id of sample){
        var p=layout.base+id*layout.stride,icon=u32(b,p+field);
        if(!colorPalette(offset(b,u32(b,p+field-8),32),3)||
          !colorPalette(offset(b,u32(b,p+field-4),32),3)||
          !picture(u32(b,p+field-16-gap))||!picture(u32(b,p+field-12-gap))||
          !plausibleIcon(readExpansionIconSheet(b,icon)))continue;
        valid.push({p:p,icon:icon});
      }
      if(valid.length>=Math.ceil(sample.length*.75)&&new Set(valid.map(x=>x.icon)).size>=12)profiles.push(valid);
    }
    if(!profiles.length)continue;
    profiles.sort(function(a,c){return c.length-a.length;});
    var rows=profiles[0];
    for(var gender of [false,true])for(var footprint of [false,true]){
      var dimensions=field+4+(gender?20:0)+(footprint?4:0),
        selector=dimensions+4+(gender?2:0);
      if(selector>=layout.stride)continue;
      var votes=0,indices=new Set();
      for(var row of rows){
        var p=row.p+dimensions,ix=b[row.p+selector]&7;
        if(!picSize(b[p])||!picSize(b[p+2])||b[p+1]>64||b[p+3]>64||ix>=6)continue;
        // The optional footprint field must be absent or a valid aligned pointer.
        if(footprint&&u32(b,p-4)&&offset(b,u32(b,p-4),8)==null)continue;
        votes++;indices.add(ix);
      }
      if(votes>=Math.ceil(sample.length*.7)&&indices.size>=3)
        candidates.push({pointer:field,selector:selector,paletteAt:paletteAt,score:votes,structural:true,monochrome:lowColor===6});
    }
  }
  candidates.sort(function(a,c){return c.score-a.score;});
  if(!candidates.length||candidates.length>1&&candidates[0].score-candidates[1].score<Math.max(3,sample.length*.08))return null;
  return candidates[0];
}
// Modern expansion SpeciesInfo places normal/shiny palettes immediately
// before its icon pointer. Front/back compressed sheets precede those palettes;
// a small number of revision-specific fields may appear between them.
function createBattleSpriteReader(b,layout,icon,ids){
  if(!layout||!icon||!Number.isInteger(icon.pointer)||icon.pointer<24||icon.pointer+4>layout.stride)return null;
  var palAt=icon.pointer-8,frameSize=2048,maxSheet=16384,fields=[],sample=ids.slice(0,80);
  if(sample.length<24)return null;
  function sheetOffset(ptr){
    var off=offset(b,ptr,8);
    if(off==null||off%4)return null;
    var size=0;
    if(b[off]===0x10)size=b[off+1]|b[off+2]<<8|b[off+3]<<16;
    else {
      var word=u32(b,off),mode=word&15,params=u32(b,off+4);
      if(mode>=1&&mode<=6&&(word>>>18)>0&&(params>>>19)>0)
        size=(word>>>4&0x3fff)*4;
    }
    return size>=frameSize&&size<=maxSheet&&size%frameSize===0?off:null;
  }
  function paletteAt(off,neighborOffsets){
    if(off==null||(off&1))return null;
    var bound=Math.min(b.length,off+80);
    for(var p of neighborOffsets)if(p!=null&&p>off&&p<bound)bound=p;
    var palette=b[off]===0x10&&bound>=off+4?lz77(b.subarray(0,bound),off,32):null;
    if(!palette||palette.length!==32)palette=b.subarray(off,Math.min(off+32,bound));
    if(palette.length<6||palette.length%2)return null;
    var colors=new Set();
    for(var i=0;i<palette.length/2;i++){
      var color=u16(palette,i*2);
      if(color==null||color>=0x8000)return null;
      colors.add(color);
    }
    return colors.size>=3?palette:null;
  }
  function getPair(id,field){
    if(!/^\d{1,5}$/.test(String(id))||+id<=0)return null;
    var p=layout.base+Number(id)*layout.stride,
      front=sheetOffset(u32(b,p+field)),back=sheetOffset(u32(b,p+field+4)),
      normalOffset=offset(b,u32(b,p+palAt),6),shinyOffset=offset(b,u32(b,p+palAt+4),6),
      neighbors=[front,back,normalOffset,shinyOffset],
      normal=paletteAt(normalOffset,neighbors),shiny=paletteAt(shinyOffset,neighbors);
    return front!=null&&back!=null&&normal?{front:front,back:back,normal:normal,shiny:shiny}:null;
  }
  // In addition to matching the sprite/palette shapes, require diverse pairs
  // in many independent records. Never choose between close layout candidates.
  for(var gaps=0;gaps<=3;gaps++){
    var field=palAt-8-gaps*4;
    if(field<layout.nameOffset+20)continue;
    var seen=new Set(),score=0,shinyCount=0;
    sample.forEach(function(id){
      var pair=getPair(id,field);
      if(pair&&pair.front!==pair.back){score++;seen.add(pair.front+':'+pair.back);if(pair.shiny)shinyCount++;}
    });
    if(score>=sample.length*.8&&seen.size>=12&&shinyCount>=score*.8)fields.push({field:field,score:score});
  }
  fields.sort(function(a,c){return c.score-a.score;});
  if(!fields.length||fields.length>1&&fields[0].score-fields[1].score<sample.length*.15)return null;
  var chosen=fields[0].field,pairs=new Map();
  ids.forEach(function(id){
    var pair=getPair(id,chosen);
    if(pair)pairs.set(String(id),pair);
  });
  return {
    count:pairs.size,
    shinyCount:Array.from(pairs.values()).filter(function(pair){return !!pair.shiny;}).length,
    get:function(id,side,shiny){
      var pair=pairs.get(String(id));
      if(!pair||(side!=='front'&&side!=='back')||(shiny&&!pair.shiny))return null;
      var off=pair[side],sheet=b[off]===0x10?lz77(b,off,maxSheet):
        typeof decodeSmolGba==='function'?decodeSmolGba(b,off,maxSheet):null;
      if(!sheet||sheet.length<frameSize||sheet.length%frameSize)return null;
      var frame=sheet.subarray(0,frameSize);
      if(!frame.some(Boolean))return null;
      var palette=shiny?pair.shiny:pair.normal;
      // Some expansion packs omit unused palette entries. Only advertise
      // the preview if every used index is in the verified palette extent.
      if(palette.length<32){
        var colors=palette.length/2;
        if(frame.some(function(v){return (v&15)>=colors||(v>>>4)>=colors;}))return null;
        var padded=new Uint8Array(32);padded.set(palette);palette=padded;
      }
      return tilesToRgba(frame,palette,64,64);
    }
  };
}
function collectIcons(b,header,layout,species,limit,warnings,modernHint){
  var result={},ids=Object.keys(species),table=layout&&layout.iconTable,base=layout&&layout.speciesInfo&&asOffset(b,layout.speciesInfo.base,1);
  var palBase=header&&header.iconPalettes,ptrOff=layout&&layout.iconPointerOffset;
  var modern=base!=null&&!table&&!Number.isInteger(ptrOff)
    ?(modernHint===undefined&&layout.typeNames===MODERN_TYPES?findModernIconLayout(b,header,layout,ids):modernHint):null;
  if(modern){
    ids.slice(0,limit||MAX_SPECIES).forEach(function(id){
      var p=base+id*layout.stride;
      var raw=readExpansionIconSheet(b,u32(b,p+modern.pointer)),pal=modern.paletteAt[b[p+modern.selector]&7];
      if(!raw||pal==null)return;
      var tiles=raw.subarray(0,512),visible=0;
      for(var i=0;i<tiles.length;i++)if(tiles[i])visible++;
      if(visible<15||visible>480)return;
      var rgba=tilesToRgba(tiles,b.subarray(pal,pal+32),32,32);
      if(rgba)result[id]=rgba;
    });
    return result;
  }
  if(!Number.isInteger(ptrOff)&&base!=null&&layout.stride&&layout.nameOffset!=null&&layout.typeNames!==MODERN_TYPES){
    // Check likely pointer fields after the name in species info against several real entries.
    // Do not guess if there is no reliable three-species run.
    var lo=layout.nameOffset+12,hi=Math.min(layout.stride-4,lo+104),best=null;
    for(var f=Math.ceil(lo/4)*4;f<=hi;f+=4){
      var hits=0;
      [1,2,3,4,5].forEach(function(id){
        var entry=base+id*layout.stride+f,p=offset(b,u32(b,entry),512);
        if(p!=null){var nonzero=0;for(var z=0;z<512;z++)if(b[p+z])nonzero++;if(nonzero>128)hits++;}
      });
      if(hits===5){if(best!=null){best=null;break;}best=f;}
    }
    if(best!=null)ptrOff=best;
  }
  if(table==null && !(base!=null&&Number.isInteger(ptrOff)) && !(header&&header.icons!=null))return result;
  var paletteIndexOffset=layout&&layout.iconPaletteIndexOffset;
  for(var ix=0;ix<ids.length&&ix<(limit||MAX_SPECIES);ix++){
    var id=Number(ids[ix]),p=null,index=0;
    if(table!=null){var to=asOffset(b,table,4*(id+1));if(to!=null)p=u32(b,to+id*4);}
    else if(base!=null&&Number.isInteger(ptrOff))p=u32(b,base+id*layout.stride+ptrOff);
    else if(header&&header.icons!=null)p=u32(b,header.icons+id*4);
    if(Number.isInteger(paletteIndexOffset)&&base!=null)index=b[base+id*layout.stride+paletteIndexOffset]&7;
    else if(header&&header.iconPaletteIds!=null)index=b[header.iconPaletteIds+id]&7;
    if(index>5)index=0;
    var palettePtr=layout&&layout.palettePointers&&layout.palettePointers[index];
    if(palettePtr==null&&palBase!=null)palettePtr=u32(b,palBase+index*8);
    var rgba=readIcon(b,p,palettePtr);
    if(rgba)result[id]=rgba;
  }
  if(Object.keys(result).length&&base!=null&&!Number.isInteger(paletteIndexOffset)&&!(header&&header.iconPaletteIds!=null))
    warnings.push('Expansion icon palettes could not be identified per species; preview colors may be inaccurate.');
  return result;
}


// Some expansion forks store four time-of-day encounter sets per map, each
// with five categories (land, water, rock, fishing and hidden). That compiled
// header occupies 84 bytes instead of the vanilla 20-byte map record.
// Expansion trainer art uses a two-pointer TrainerPicInfo array. The front
// descriptor refers to a 64x64 tile frame and its embedded RGB555 palette.
// Back records are validation anchors; only front graphics are rendered.
// Earlier Expansion TrainerSprite records embed tagged CompressedSpriteSheet
// and SpritePalette fields instead of a TrainerPicInfo pointer graph.
// Require both compiled tags to match the table index, then verify the art.
function scanExpansionLegacyTrainerPortraits(b,teams){
  var ids=Array.from(new Set((teams||[]).map(function(t){return t.portraitId;}).filter(function(id){
    return Number.isInteger(id)&&id>=0&&id<256;
  }))).sort(function(a,z){return a-z;});
  if(ids.length<12)return null;
  var span=(ids[ids.length-1]+1)*32,best=null,candidates=0;
  function record(at,id){
    if(u16(b,at+8)!==2048||u16(b,at+10)!==id||u16(b,at+16)!==id)return null;
    var graphic=offset(b,u32(b,at+4),8),palette=offset(b,u32(b,at+12),32);
    if(graphic==null||graphic%4||palette==null||palette%2)return null;
    var header=u32(b,graphic),mode=header&15;
    if(mode>6||(mode===0?(b[graphic]!==16||header>>>8!==2048):((header>>>4)&16383)*4!==2048))return null;
    var seen=new Set();
    for(var i=0;i<16;i++){var c=u16(b,palette+2*i);if(c>32767)return null;seen.add(c);}
    if(seen.size<2)return null;
    return {graphic:graphic,palette:palette,mode:mode};
  }
  function read(pic){
    var bytes=pic.mode?decodeSmolGba(b,pic.graphic,2048):lz77(b,pic.graphic,2048);
    return bytes&&bytes.length===2048&&bytes.some(function(px){return px!==0;})?
      tilesToRgba(bytes,b.subarray(pic.palette,pic.palette+32),64,64):null;
  }
  for(var start=0;start+span<=b.length;start+=4){
    if(b[start+8]||b[start+9]!==8||b[start+10]||b[start+11]||b[start+16]||b[start+17])continue;
    if(!record(start,0)||!record(start+32,1)||!record(start+64,2))continue;
    if(++candidates>64)return null;
    var graphics=new Set(),matches={};
    for(var id of ids){
      var pic=record(start+id*32,id);
      if(pic&&read(pic)){matches[id]=pic;graphics.add(pic.graphic+':'+pic.palette);}
    }
    var count=Object.keys(matches).length;
    if(count<ids.length*.9||graphics.size<ids.length*.5)continue;
    if(best)return null; // Competing tables are insufficient evidence.
    best={count:count,table:matches};
  }
  return best?{count:best.count,read:function(id){
    if(!Number.isInteger(id)||!Object.hasOwn(best.table,id))return null;
    return read(best.table[id]);
  }}:null;
}

function scanExpansionTrainerPortraits(b,teams){
  var ids=Array.from(new Set((teams||[]).map(function(t){return t.portraitId;}).filter(function(id){
    return Number.isInteger(id)&&id>=0&&id<256;
  }))).sort(function(a,z){return a-z;});
  if(ids.length<12)return null;
  var cache=new Map(), span=(ids[ids.length-1]+1)*8;
  function front(p){
    var d=offset(b,u32(b,p),20);
    if(d==null||d%4)return null;
    if(cache.has(d))return cache.get(d);
    var img=offset(b,u32(b,d),8),pal=offset(b,u32(b,d+4),32),animation=u32(b,d+8),
      rotation=u16(b,d+16), result=null;
    if(img!=null&&img%4===0&&pal!=null&&pal%2===0&&
       (animation===0||offset(b,animation,4)!=null)&&rotation>=128&&rotation<=1024){
      var sig=u32(b,img), mode=sig&15, total=mode===0?sig>>>8:((sig>>>4)&16383)*4;
      if(total===2048&&((mode===0&&b[img]===16)||(mode>=1&&mode<=6))){
        var colors=new Set();
        for(var j=0;j<16;j++){
          var c=u16(b,pal+j*2);if(c>32767){colors.clear();break;}
          colors.add(c);
        }
        if(colors.size>=2)result={img:img,pal:pal,mode:mode};
      }
    }
    if(cache.size<8192)cache.set(d,result);
    return result;
  }
  function back(p){
    var d=offset(b,u32(b,p),20);
    return d!=null&&d%4===0&&b[d]===8&&b[d+1]<16&&offset(b,u32(b,d+4),4)!=null&&
      offset(b,u32(b,d+12),32)!=null&&offset(b,u32(b,d+16),4)!=null;
  }
  function read(p){
    var pixels=p.mode?decodeSmolGba(b,p.img,2048):lz77(b,p.img,2048);
    return pixels&&pixels.length===2048&&pixels.some(function(x){return x!==0;})?
      tilesToRgba(pixels,b.subarray(p.pal,p.pal+32),64,64):null;
  }
  var best=null, attempts=0, ambiguous=false;
  for(var p=0;p+span<=b.length;p+=4){
    if(b[p+3]<8||b[p+3]>9||b[p+7]<8||b[p+7]>9||b[p+15]<8||b[p+15]>9)continue;
    if(!back(p+4)||!back(p+12)||!front(p)||!front(p+8))continue;
    if(p>=8&&back(p-4)&&front(p-8))continue;
    if(++attempts>128)return null;
    var structural=0, matches={};
    for(var j=0;j<ids.length;j++){var n=ids[j], desc=front(p+n*8);if(desc){structural++;matches[n]=desc;}}
    if(structural<ids.length*.95||new Set(Object.values(matches).map(function(m){return m.img+':'+m.pal;})).size<ids.length*.5)continue;
    var covered={};
    Object.keys(matches).forEach(function(n){if(read(matches[n]))covered[n]=matches[n];});
    var count=Object.keys(covered).length;
    if(count<ids.length*.9)continue;
    if(best&&best.count===count)ambiguous=true;
    if(!best||count>best.count){best={count:count,table:covered};ambiguous=false;}
  }
  if(!best||ambiguous)return null;
  return {count:best.count,read:function(id){
    if(!Number.isInteger(id)||!Object.hasOwn(best.table,id))return null;
    return read(best.table[id]);
  }};
}
function scanTimedWildEncounters(b,speciesLimit,warnings){
  var limit=Math.min(b.length,32*1024*1024),stride=84,dayNames=['Morning','Day','Evening','Night'];
  var kinds=[
    {key:'land_mons',name:'Walking',counts:[25,24,12]},
    {key:'water_mons',name:'Surfing',counts:[12,11,5]},
    {key:'rock_smash_mons',name:'Rock Smash',counts:[5]},
    {key:'fishing_mons',name:'Fishing',counts:[10]},
    {key:'hidden_mons',name:'Hidden',counts:[5,3]}
  ];
  var infoCache=new Map();
  function parseInfo(ptr,counts,k){
    var cacheKey=ptr+':'+k;
    if(infoCache.has(cacheKey))return infoCache.get(cacheKey);
    if(infoCache.size>=16384)infoCache.clear();
    var info=offset(b,ptr,8),result=null;
    // Zero is a valid compiled parameter; e.g. a hidden encounter may
    // be unlocked via another mechanic instead of random movement checks.
    if(info!=null&&info%4===0&&b[info]<=100&&!b[info+1]&&!b[info+2]&&!b[info+3]){
      var pointer=u32(b,info+4);
      for(var ci=0;ci<counts.length;ci++){
        var n=counts[ci],slotsAt=offset(b,pointer,n*4);
        if(slotsAt==null||slotsAt%2||(slotsAt<info+8&&slotsAt+n*4>info))continue;
        var slots=[],good=true;
        for(var j=0;j<n;j++){
          var o=slotsAt+j*4,lo=b[o],hi=b[o+1],mon=u16(b,o+2);
          // Empty species rows are legal placeholders, either zeroed or with
          // the template's level range (for example, an unused water slot).
          if(mon===0&&lo===0&&hi===0)continue;
          if(mon==null||mon>speciesLimit||lo<1||hi>100||hi<lo){good=false;break;}
          if(mon)slots.push({species:mon,minLevel:lo,maxLevel:hi,slot:j+1});
        }
        if(good&&slots.length){
          result={slots:slots,encounterRate:b[info],roster:slotsAt};
          break;
        }
      }
    }
    infoCache.set(cacheKey,result);return result;
  }
  function rowAt(at){
    if(at+stride>limit||b[at]>=100||b[at+1]>=240||b[at+2]!==0||b[at+3]!==0)return null;
    var methods=[],activeDays=0,refs=[];
    for(var day=0;day<4;day++){
      var dayHas=false;
      for(var k=0;k<5;k++){
        var ptr=u32(b,at+4+day*20+k*4);
        if(ptr===0)continue;
        var data=parseInfo(ptr,kinds[k].counts,k);
        if(!data)return null;
        dayHas=true;
        refs.push(data.roster);
        methods.push({
          name:kinds[k].name,
          type:kinds[k].key,encounterRate:data.encounterRate,slots:data.slots,period:day
        });
      }
      if(dayHas)activeDays++;
    }
    if(!activeDays)return null;
    // Slot zero serves as the all-day roster on uncomplicated ROMs, so
    // don't label it Morning unless the table actually has other periods.
    methods.forEach(function(m){
      if(m.period||activeDays>1)m.name=dayNames[m.period]+' · '+m.name;
    });
    return {mapGroup:b[at],mapNumber:b[at+1],methods:methods,activeDays:activeDays,refs:refs};
  }
  function sentinel(at){
    if(at+stride>limit||u32(b,at)!==65535)return false;
    for(var j=4;j<stride;j+=4)if(u32(b,at+j)!==0)return false;
    return true;
  }
  var best=[],bestAt=-1,bestTerminated=false;
  for(var at=0;at+stride*6<=limit;at+=4){
    if(b[at+2]!==0||b[at+3]!==0||b[at]>=100)continue;
    var plausible=false;
    for(var k=0;k<20;k++){var hi=b[at+7+k*4];if(hi===8||hi===9){plausible=true;break;}}
    if(!plausible)continue;
    var first=rowAt(at);if(!first)continue;
    var rows=[],seen=new Set(),rosters=new Set(),strongMaps=0,alternateRows=0,variant=0,lastKey=null,end=at;
    for(;end+stride<=limit&&rows.length<2048;end+=stride){
      var row=rowAt(end);if(!row)break;
      var key=row.mapGroup+':'+row.mapNumber;
      if(seen.has(key)){
        // Consecutive duplicates can be real alternate rosters for the same
        // map (such as rotating cave encounters). Keep them distinct; a
        // later non-consecutive repeat does not define an unambiguous run.
        if(key!==lastKey)break;
        row.variantIndex=++variant;
        alternateRows++;
      }else{
        seen.add(key);row.variantIndex=variant=0;
        if(row.refs.some(function(p){return !rosters.has(p);}))strongMaps++;
      }
      for(var p of row.refs)rosters.add(p);
      lastKey=key;rows.push(row);
    }
    // A one-period row resembles ordinary pointer-filled data. Admit it
    // only inside a complete sentinel-terminated run with independently
    // linked encounter info/roster pairs for at least six maps. Compiler
    // placement is not part of the format: rosters may precede Info.
    var strong=sentinel(end)&&strongMaps>=6;
    var eligible=seen.size>=6&&(strong||(!alternateRows&&rows.every(function(row){return row.activeDays>=2;})));
    if(eligible&&((strong&&!bestTerminated)||(strong===bestTerminated&&rows.length>best.length))){
      best=rows;bestAt=at;bestTerminated=strong;
    }
    if(eligible&&rows.length>1)at+=stride*(rows.length-1);
  }
  if(best.length<6)return {areas:[],count:0};
  var areas=[],variantCount=0;
  for(var row of best){
    if(row.variantIndex){
      var area=areas[areas.length-1];
      for(var method of row.methods)area.methods.push(Object.assign({},method,{
        name:'Alternate table '+row.variantIndex+' · '+method.name,variantIndex:row.variantIndex
      }));
      variantCount++;
    }else{
      areas.push({
        id:'ROM_MAP_GROUP_'+row.mapGroup+'_MAP_'+row.mapNumber,
        name:'Map group '+row.mapGroup+' · map '+row.mapNumber,
        mapGroup:row.mapGroup,mapNumber:row.mapNumber,
        source:'verified-time-of-day-wild-headers',methods:row.methods
      });
    }
  }
  warnings.push('Recovered '+areas.length+' expanded wild-encounter maps (compiled default or populated time tables) at ROM offset 0x'+bestAt.toString(16)+'. Map-specific aliases, exact availability and slot chances require a source-matched index.');
  if(variantCount)warnings.push('Preserved '+variantCount+' alternate encounter tables separately; their activation rules are unknown.');
  return {areas:areas,count:areas.length,terminated:bestTerminated};
}

// Emerald-style mapjson output stores group arrays consecutively immediately
// before gMapGroups. Validate the complete join against the already recovered
// encounter IDs before using a map header's region section byte. Section
// labels can be shared by several floors/interiors; they are not map IDs.
function addCompiledMapSectionNames(b,areas,warnings,rawTrainerProbe){
  if(areas.length<6)return;
  var base=0x08000000,limit=Math.min(b.length,32*1024*1024),byGroup=new Map(),lastGroup=-1;
  for(var area of areas){
    if(!byGroup.has(area.mapGroup))byGroup.set(area.mapGroup,[]);
    byGroup.get(area.mapGroup).push(area.mapNumber);
    lastGroup=Math.max(lastGroup,area.mapGroup);
  }
  function ptr(at,min){return offset(b,u32(b,at),min);}
  function headerAt(slot){
    var h=ptr(slot,28);
    if(h==null||(h&3)||(b[h+22]>16&&b[h+23]>16)||!u16(b,h+18))return null;
    var l=ptr(h,24),events=ptr(h+4,20);
    if(l==null||(l&3)||events==null||(events&3)||ptr(h+8,1)==null||(u32(b,h+12)&&ptr(h+12,8)==null))return null;
    var w=u32(b,l),height=u32(b,l+4);
    if(!w||!height||w>512||height>512||ptr(l+12,w*height*2)==null||ptr(l+16,16)==null||ptr(l+20,16)==null)return null;
    return h;
  }
  var sections=null,types=null,topology=null;
  for(var at=0xc0;at+4*(lastGroup+1)<=limit;at+=4){
    if(b[at+3]!==8&&b[at+3]!==9)continue;
    var first=u32(b,at)-base;
    if((first&3)||first<0xc0||at-first<areas.length*4||at-first>32768||headerAt(first)==null)continue;
    var starts=[],previous=first-4,valid=true;
    for(var g=0;g<=lastGroup;g++){
      var word=u32(b,at+4*g);
      if(!word&&!byGroup.has(g))continue;
      var start=word-base;
      if(start<=previous||start>=at||(start&3)||headerAt(start)==null){valid=false;break;}
      starts.push({g:g,at:start});previous=start;
    }
    if(!valid)continue;
    // A following group supplies the upper bound of the final selected group.
    // Skip only null group placeholders (the generator emits no array).
    var end=at;
    for(var g=lastGroup+1;g<100&&at+4*g+4<=limit;g++){
      var word=u32(b,at+4*g),start=word-base;
      if(!word)continue;
      if(start>previous&&start<at&&!(start&3)&&headerAt(start)!=null)end=start;
      break;
    }
    var trial=new Map(),trialTypes=new Map(),uniqueSections=new Set(),headers=new Set();
    for(var i=0;i<starts.length&&valid;i++){
      var group=starts[i],bound=i+1<starts.length?starts[i+1].at:end;
      for(var map of byGroup.get(group.g)||[]){
        var slot=group.at+4*map,h=slot<bound?headerAt(slot):null;
        if(h==null||headers.has(h)){valid=false;break;}
        headers.add(h);
        var section=b[h+20];
        trial.set(group.g+':'+map,section);trialTypes.set(group.g+':'+map,[b[h+22],b[h+23]]);uniqueSections.add(section);
      }
    }
    if(valid&&trial.size===areas.length&&uniqueSections.size>=4){
      if(sections)return; // competing roots: keep the ordinary numeric labels
      sections=trial;types=trialTypes;
      {
        // Extend through the generated root's contiguous group spans. Reject
        // extra roots that overlap a prior group's bound or lack real records.
        for(var g=lastGroup+1;g<100&&at+4*g+4<=limit;g++){
          var word=u32(b,at+4*g);
          if(!word)continue;
          var start=word-base;
          if(start<=previous||start>=at||(start&3)||headerAt(start)==null)break;
          starts.push({g:g,at:start});previous=start;
        }
        topology=[];
        for(var i=0;i<starts.length;i++){
          var span=starts[i],bound=i+1<starts.length?starts[i+1].at:at;
          var size=(bound-span.at)/4,checkedHeaders=[];
          if(size<1||size>255)continue;
          for(var m=0;m<size;m++){
            var h=headerAt(span.at+4*m);
            if(h==null)break;
            checkedHeaders.push({mapGroup:span.g,mapNumber:m,header:h});
          }
          if(checkedHeaders.length===size)topology.push.apply(topology,checkedHeaders);
        }
      }
    }
  }
  if(!sections)return;
  var mapTypes=['NONE','TOWN','CITY','ROUTE','UNDERGROUND','UNDERWATER','OCEAN_ROUTE','UNKNOWN','INDOOR','SECRET_BASE'];
  // Older Emerald headers store weather at +0x16 and type at +0x17.
  // Modern Expansion forks store type at +0x16 and signed floor at +0x17.
  // Require independent map evidence rather than treating weather as type.
  var typeScores=[0,0];
  for(var pair of types.values())for(var i=0;i<2;i++)if(pair[i]>0&&pair[i]<mapTypes.length)typeScores[i]++;
  var advantage=typeScores[0]-typeScores[1],margin=Math.max(2,Math.ceil(types.size*.08));
  if(Math.abs(advantage)>=margin){
    for(var area of areas){
      var type=mapTypes[types.get(area.mapGroup+':'+area.mapNumber)[advantage>0?0:1]];
      if(type)area.mapType='MAP_TYPE_'+type;
    }
  }
  function regionRecord(at){
    if(at+8>limit||b[at]>64||b[at+1]>64||b[at+2]<1||b[at+2]>32||b[at+3]<1||b[at+3]>32)return null;
    var p=ptr(at+4,1);if(p==null)return null;
    var name='',dynamic=false;
    for(var i=p;i<Math.min(p+41,limit);i++){
      var c=b[i];
      if(c===0xff)return (name.trim().length>=2&&/[\p{L}]/u.test(name))||dynamic||i===p?{name:dynamic?'':name.trim()}:null;
      // ROMs can encode a localized substitution (not a static name).
      if(c===0xfd&&i+1<limit&&b[i+1]<0x40){dynamic=true;i++;continue;}
      var ch=gbaChar(c);if(!ch)return null;
      name+=ch;
    }
    return null;
  }
  // Require code-style Thumb literal references to the array start, plus a
  // long run of actual RegionMapLocation records and encounter coverage.
  // No per-ROM fingerprint, text seed, address, or region-number mapping.
  var checked=new Set(),best=null;
  for(var pc=0xc0;pc+2<limit;pc+=2){
    if(b[pc+1]<0x48||b[pc+1]>0x4f)continue;
    var p=ptr(((pc+4)&~3)+4*b[pc],8*24);
    if(p==null||(p&3)||checked.has(p))continue;
    if(!regionRecord(p)||!regionRecord(p+8)||!regionRecord(p+16)||!regionRecord(p+24))continue;
    checked.add(p);
    var names=[];
    for(var i=0;i<256;i++){var r=regionRecord(p+8*i);if(!r)break;names.push(r.name);}
    if(names.length<24||new Set(names.filter(Boolean)).size<16)continue;
    var covered=0;
    for(var id of sections.values())if(names[id])covered++;
    if(covered<Math.max(6,Math.ceil(areas.length*.8)))continue;
    if(best)return; // competing candidates: no guessed names
    best=names;
  }
  if(!best)return;
  var named=0;
  for(var area of areas){
    var section=sections.get(area.mapGroup+':'+area.mapNumber),name=best[section];
    if(!name)continue;
    area.name=name;
    area.mapSectionName=name;
    area.mapSectionId=section;
    named++;
  }
  if(named)warnings.push('Read '+named+' encounter area labels from the ROM’s region map; floors can share a label. Unnamed areas retain their numerical map IDs.');
  if(topology){
    for(var map of topology)map.name=best[b[map.header+20]]||('Map '+map.mapGroup+'.'+map.mapNumber);
    if(rawTrainerProbe)readDirectTrainerLocations(b,topology,rawTrainerProbe.teams,warnings,rawTrainerProbe.profile);
    return {topology:topology,mapCatalog:makeCompiledMapCatalog(b,topology,mapTypes)};
  }
}

// Add only links whose destination is in the validated map topology.
function makeCompiledMapCatalog(b,topology,types){
  var byId=new Map(),directions=[null,'South','North','West','East','Dive','Emerge'];
  topology.forEach(function(map){byId.set(map.mapGroup+':'+map.mapNumber,map);});
  function id(map){return 'Map '+map.mapGroup+'.'+map.mapNumber;}
  function dest(group,num){
    var map=byId.get(group+':'+num);
    return map?(map.name===id(map)?map.name:map.name+' ('+id(map)+')'):null;
  }
  return topology.map(function(map){
    var h=map.header,name=map.name,links=[],warps=[];
    var conn=offset(b,u32(b,h+12),8),c=conn==null?0:u32(b,conn);
    if(c>0&&c<=64){
      var slots=offset(b,u32(b,conn+4),c*12);
      if(slots!=null)for(var i=0;i<c;i++){
        var z=slots+i*12,heading=directions[b[z]],label=dest(b[z+8],b[z+9]);
        if(heading&&label)links.push({direction:heading,map:label});
      }
    }
    var events=offset(b,u32(b,h+4),20),w=events==null?0:b[events+1];
    if(w>0){
      var warp=offset(b,u32(b,events+8),w*8);
      if(warp!=null)for(var j=0;j<w;j++){
        var z=warp+j*8,label=dest(b[z+7],b[z+6]),number=b[z+5];
        if(label&&number!==255)warps.push({map:label,warpId:String(number)});
      }
    }
    var type=types[b[h+22]]||'UNKNOWN';
    return {id:id(map),name:name,section:type.replaceAll('_',' ').toLowerCase(),type:'MAP_TYPE_'+type,
      mapGroup:map.mapGroup,mapNumber:map.mapNumber,connections:links,warps:warps};
  });
}

// A compiled Expansion rematch entry stores five trainer IDs and two map
// indices. Accept only a Thumb literal-referenced run corroborated by planted
// matching trainers and verified map identities; the map comes from the ROM
// row, never from name matching or copying a base trainer's location.
function findExpansionRematchLocations(b,maps,byId,linked){
  var mapIndex=new Map(maps.map(function(m){return [m.mapGroup+':'+m.mapNumber,m];}));
  var MIN=24, MAX=512, used=new Set(), candidates=[];
  function row(at,stride){
    if(at<0xc0||at+stride>b.length||(stride===16&&u16(b,at+14)!==0))return null;
    var group=u16(b,at+10), number=u16(b,at+12), map=mapIndex.get(group+':'+number);
    if(!map)return null;
    var ids=[], base=u16(b,at), trainer=byId.get(base);
    if(!trainer)return null;
    for(var i=0;i<5;i++){
      var id=u16(b,at+i*2);
      if(!id||id===65535)continue;
      if(!byId.has(id))return null;
      if(!ids.includes(id))ids.push(id);
    }
    var name=trainer.name, names=!!name&&ids.every(function(id){return byId.get(id).name===name;});
    var observed=linked.get(base), anchors=false;
    if(observed)for(var place of observed.values()){
      var original=mapIndex.get(place.mapGroup+':'+place.mapNumber);
      if(original&&(original===map||(original.name&&map.name&&original.name===map.name&&
          b[original.header+20]===b[map.header+20]))){anchors=true;break;}
    }
    return {base:base,ids:ids,map:map,names:names,anchor:anchors};
  }
  for(var pc=0xc0;pc+2<b.length;pc+=2){
    if(b[pc+1]<0x48||b[pc+1]>0x4f)continue;
    var start=offset(b,u32(b,((pc+4)&~3)+4*b[pc]),14*MIN);
    if(start==null||start&1||used.has(start))continue;
    used.add(start);
    for(var stride of [14,16]){
      var a=row(start,stride),z=row(start+stride,stride),c=row(start+2*stride,stride);
      if(!a||!z||!c||!a.names||!z.names||!c.names||a.ids.length<2)continue;
      var prev=row(start-stride,stride);if(prev&&prev.names&&prev.ids.length>1)continue;
      var rows=[], anchors=0, concordant=0, variants=0, visited=new Set(), mapKeys=new Set();
      for(var i=0;i<MAX;i++){
        var r=row(start+i*stride,stride);
        if(!r||visited.has(r.base))break;
        rows.push(r);visited.add(r.base);mapKeys.add(r.map.mapGroup+':'+r.map.mapNumber);
        if(r.anchor)anchors++;if(r.names)concordant++;if(r.ids.length>1)variants++;
      }
      if(rows.length<MIN||rows.length===MAX||mapKeys.size<6||
         anchors<rows.length*.65||concordant<rows.length*.9||variants<rows.length*.7)continue;
      candidates.push({rows:rows,stride:stride});
      if(candidates.length>1)return null;
    }
  }
  return candidates.length===1?candidates[0]:null;
}

// A rematch family comes only from an unambiguous compiled row. Shared
// names alone do not establish identity (e.g. unrelated trainers).
function markTrainerRematchFamilies(rows,byId){
  var matches=new Map(),validRows=[];
  rows.forEach(function(row){
    var base=byId.get(row.base);
    if(!row.names||!base||row.ids.length<2||row.ids[0]!==row.base||
      !row.ids.every(function(id){
        var trainer=byId.get(id);
        return trainer&&trainer.name===base.name&&trainer.classId===base.classId&&trainer.portraitId===base.portraitId;
      }))return;
    validRows.push(row);
    row.ids.forEach(function(id){
      if(!matches.has(id))matches.set(id,[]);
      matches.get(id).push(row.base);
    });
  });
  validRows.forEach(function(row){
    if(!row.ids.every(function(id){var m=matches.get(id);return m&&m.length===1&&m[0]===row.base;}))return;
    row.ids.forEach(function(id,index){
      var trainer=byId.get(id);
      trainer.rematchFamilyId=row.base;
      trainer.rematchSequence=index;
    });
  });
}

// Clear-ROM Expansion event script layouts from the public script command
// table/macros. Walk only anchored, supported bytecode; never search script
// data for raw opcode/ID pairs or emulate opaque native calls.
function readDirectTrainerLocations(b,mapHeaders,teams,warnings,profile){
  var older=profile==='expansion-trainer48-mon36',
      olderStaticModes=new Set([0,1,2,3,4,6,8,13]);
  var byId=new Map(), found=new Map(), matchedMaps=new Set();
  for(var team of teams)if(team.trainerId>0)byId.set(team.trainerId,team);
  var mapScriptTags=new Set([1,2,3,4,5,6,7]);
  var simple={0x00:1,0x01:1,0x16:5,0x17:5,0x18:5,0x19:5,0x1a:5,
    0x21:5,0x22:5,0x28:3,0x29:3,0x2a:3,0x2b:3,0x2f:3,0x30:1,
    0x51:3,0x5a:1,0x60:3,0x61:3,0x62:3,0x66:1,0x68:1,0x69:1,
    0x6a:1,0x6b:1,0x6c:1,0x6d:1,0x6e:3,0x97:2,0x98:3,0xd9:1};
  var conditionOps=new Set([0x21,0x22,0x2b,0x60,0x6e]);
  var direct=0, expanded=0, rematches=0;
  function ptr(p,size){return offset(b,u32(b,p),size);}
  function add(id,map,method,event){
    var places=found.get(id);
    if(!places){places=new Map();found.set(id,places);}
    var key=map.mapGroup+':'+map.mapNumber, prev=places.get(key);
    if(prev&&prev.method==='Direct trainer battle')return;
    if(!prev||method==='Direct trainer battle'){
      places.set(key,{
        location:map.name||('Map group '+map.mapGroup+' · map '+map.mapNumber),
        method:method,mapGroup:map.mapGroup,mapNumber:map.mapNumber,
        eventLocalId:event||undefined
      });
      matchedMaps.add(key);
    }
  }
  function inspect(p,root,map,locals,method){
    var todo=[{p:p,stack:[],comparison:false}], seen=new Set(), traversed=0;
    while(todo.length&&traversed<384){
      var state=todo.pop(), at=state.p, stack=state.stack, cmp=state.comparison;
      while(at>=0xc0&&at<b.length&&traversed++<384){
        var key=at+'|'+stack.join(',')+'|'+(cmp?1:0);
        if(seen.has(key))break;
        seen.add(key);
        var op=b[at];
        if(op===2)break;
        if(op===3){if(!stack.length)break;at=stack[stack.length-1];stack=stack.slice(0,-1);continue;}
        if(op===4||op===5||op===6||op===7){
          var conditional=op===6||op===7, call=op===4||op===7, step=conditional?6:5;
          var dest=ptr(at+(conditional?2:1),1);
          if(dest==null||(conditional&&(!cmp||b[at+1]>5))||(call&&stack.length>=6))break;
          if(conditional)todo.push({p:at+step,stack:stack,comparison:cmp});
          if(call)stack=stack.concat(at+step);
          at=dest;continue;
        }
        if(op===0x5c){
          // Older Expansion has a four-bit mode and no rival-flags byte.
          // Only its fixed trainer battle modes map the encoded ID directly.
          var flags=b[at+1];
          if(older?at+40>b.length||(flags&2)||!olderStaticModes.has(flags>>>4):
                   at+41>b.length||(flags&0x42))break;
          var a=u16(b,at+3), z=u16(b,at+18), localA=b[at+2], localB=b[at+17];
          if(!byId.has(a)||(z&&!byId.has(z))||(localA&&!locals.has(localA))||
             (z&&localB&&!locals.has(localB))||(!u32(b,at+5)&&!u32(b,at+9)))break;
          if([5,9,13,20,24,28,32,36].some(function(delta){return u32(b,at+delta)&&ptr(at+delta,1)==null;}))break;
          var directRoot=method==='Object event trainer script'&&at===root.start&&root.trainerType>=1&&
            root.trainerType<=3&&(!localA||localA===root.local);
          add(a,map,directRoot?'Direct trainer battle':method,localA||root.local);
          if(z)add(z,map,method,localB||root.local);
          // Do not infer flow from an unmodeled post-battle state.
          break;
        }
        if(op===0x4f||op===0x50||op===0x67){
          var n=op===0x4f?7:op===0x50?9:5;
          if(at+n>b.length||ptr(at+(op===0x67?1:3),1)==null)break;
          at+=n;continue;
        }
        var len=simple[op];
        if(!len||at+len>b.length)break;
        if(conditionOps.has(op))cmp=true;
        at+=len;
      }
    }
  }
  function scriptRoots(top){
    var roots=[], tags=new Set();
    if(top==null)return roots;
    for(var i=0;i<=7;i++){
      var p=top+5*i;
      if(p>=b.length)return [];
      var tag=b[p];if(!tag)return roots;
      if(!mapScriptTags.has(tag)||tags.has(tag)||p+5>b.length)return [];
      tags.add(tag);
      var q=ptr(p+1,1);
      if(q==null)return [];
      if(tag!==2&&tag!==4){roots.push(q);continue;}
      var terminated=false;
      for(var j=0;j<=32;j++){
        var r=q+j*8, condition=u16(b,r);
        if(condition===0){terminated=true;break;}
        if(condition==null||r+8>b.length)return [];
        // The subtable selects scripts with a saved or special variable.
        if(condition<0x4000||condition>=0x9000)return [];
        var target=ptr(r+4,1);if(target==null)return [];
        roots.push(target);
      }
      if(!terminated)return [];
    }
    return [];
  }
  for(var map of mapHeaders){
    var events=ptr(map.header+4,20), roots=[], locals=new Set();
    if(events!=null&&!(events&3)){
      var objects=ptr(events+4,b[events]*24);
      if(objects!=null&&!(objects&3))for(var i=0;i<b[events];i++){
        var o=objects+i*24,type=u16(b,o+12),local=b[o];
        if(!local||b[o+3]!==0||type>3||locals.has(local))continue;
        locals.add(local);
        var start=ptr(o+16,1);
        if(start!=null)roots.push({start:start,local:local,trainerType:type,method:'Object event trainer script'});
      }
      var coords=ptr(events+12,b[events+2]*16);
      if(coords!=null&&!(coords&3))for(var j=0;j<b[events+2];j++){
        var c=ptr(coords+j*16+12,1);
        if(c!=null)roots.push({start:c,method:'Coordinate event trainer script'});
      }
      var backgrounds=ptr(events+16,b[events+3]*12);
      if(backgrounds!=null&&!(backgrounds&3))for(var k=0;k<b[events+3];k++){
        var g=backgrounds+k*12;
        if(b[g+5]>4)continue; // Hidden items and secret bases are not scripts.
        var s=ptr(g+8,1);
        if(s!=null)roots.push({start:s,method:'Background event trainer script'});
      }
    }
    for(var mounted of scriptRoots(ptr(map.header+8,1)))roots.push({start:mounted,method:'Map event trainer script'});
    for(var root of roots)inspect(root.start,root,map,locals,root.method);
  }
  if(found.size<4||matchedMaps.size<2)return;
  var indexed=findExpansionRematchLocations(b,mapHeaders,byId,found);
  var rematchAdded=new Set();
  if(indexed)markTrainerRematchFamilies(indexed.rows,byId);
  if(indexed)for(var row of indexed.rows)for(var id of row.ids){
    if(!found.has(id))rematchAdded.add(id);
    add(id,row.map,'Indexed rematch location');
  }
  for(var entry of found){
    var values=Array.from(entry[1].values());
    byId.get(entry[0]).locations=values;
    if(rematchAdded.has(entry[0]))rematches++;
    else if(values.some(function(place){return place.method==='Direct trainer battle';}))direct++;else expanded++;
  }
  warnings.push('Verified map references for '+found.size+' trainers ('+direct+' direct, '+expanded+
    ' additional scripted, '+rematches+' additional indexed rematches). Dynamic roster or event conditions are not resolved.');
}

// Fixed pickup and direct mart formats used by modern pokeemerald-expansion.
// Input topology must already be validated against the ROM's map-group root.
function readDirectItemLocations(b,mapHeaders,itemDetails,warnings,legacyHidden){
  if(!Array.isArray(mapHeaders)||!itemDetails)return null;
  var byItem=new Map(),ballScripts=new Map(),matched=new Set(),
    counts={fixedPickups:0,hiddenPickups:0,scriptedGifts:0,shopStock:0},visitedMaps=new Set();
  function known(id){return id>0&&Object.prototype.hasOwnProperty.call(itemDetails,id)
    &&itemDetails[id]&&typeof itemDetails[id].name==='string'&&itemDetails[id].name.trim().length>1;}
  function ptr(at,min){
    if(!Number.isInteger(at)||at<0||at+4>b.length)return null;
    return offset(b,u32(b,at),min);
  }
  function mapName(map){return map.name||('Map group '+map.mapGroup+' · map '+map.mapNumber);}
  function record(id,map,kind,x,y,qty,conditional){
    if(!known(id))return;
    var floor=kind==='shopStock'?null:[x,y,qty],k=[map.mapGroup,map.mapNumber,kind,floor&&x,floor&&y].join(':');
    if(!byItem.has(id))byItem.set(id,new Map());
    var locations=byItem.get(id),where={location:mapName(map),mapGroup:map.mapGroup,mapNumber:map.mapNumber,
      source:'verified-compiled-map-events',kind:kind,method:kind==='shopStock'?
        (conditional?'Shop stock (progress-dependent branch)':'Shop stock'):
        (kind==='hiddenPickups'?'Hidden item':kind==='scriptedGifts'?
          (conditional?'Scripted gift (conditional)':'Scripted gift'):'Item ball')+
        ' · ('+x+', '+y+')'+(qty>1?' ×'+qty:'')};
    if(floor){where.x=x;where.y=y;where.quantity=qty;}
    if(kind==='shopStock'||kind==='scriptedGifts')where.conditional=!!conditional;
    if(locations.has(k)){
      if((kind==='shopStock'||kind==='scriptedGifts')&&!conditional&&locations.get(k).conditional)locations.set(k,where);
      return;
    }
    locations.set(k,where);
    counts[kind]++;
    matched.add(map.mapGroup+':'+map.mapNumber);
  }
  function commonItemBall(at){
    // Verify the shared finditem/variable hand-off, not just the object's art.
    // Native target is only range-checked; no ROM code or scripts are executed.
    if(at==null||at+18>b.length||b[at]!==0x23||(u32(b,at+1)&1)!==1
        ||offset(b,u32(b,at+1)&~1,2)==null)return false;
    var tail=[0x1a,0,0x80,0x0d,0x80,0x1a,1,0x80,9,0x80,9,1,2];
    return tail.every(function(value,i){return b[at+5+i]===value;});
  }
  function literalItemBall(at){
    if(at==null||at+13>b.length||b[at]!==0x1a||u16(b,at+1)!==0x8000
      ||b[at+5]!==0x1a||u16(b,at+6)!==0x8001
      ||b[at+10]!==9||b[at+11]!==1||b[at+12]!==2)return null;
    var id=u16(b,at+3),qty=u16(b,at+8);
    return id<0x4000&&known(id)&&qty>0&&qty<=999?{id:id,qty:qty}:null;
  }
  function martList(start){
    if(start==null||(start&1))return null;
    var ids=[],seen=new Set();
    for(var i=0;i<=64;i++){
      var at=start+2*i;if(at+2>b.length)return null;
      var id=u16(b,at);
      if(!id)return ids.length>=2?ids:null;
      if(!known(id)||seen.has(id))return null;
      seen.add(id);ids.push(id);
    }
    return null;
  }
  var martCache=new Map();
  function martScript(start){
    if(start==null)return [];
    if(martCache.has(start))return martCache.get(start);
    var pending=[{pc:start,flag:false}],found=[],seen=new Set(),budget=24;
    while(pending.length&&budget>0){
      var work=pending.pop(),pc=work.pc,flag=work.flag;
      while(pc<b.length&&budget-->0){
        var key=pc+':'+flag;
        if(seen.has(key))break;
        seen.add(key);
        var cmd=b[pc];
        if(cmd===0x6a||cmd===0x5a||cmd===0x66){pc++;continue;} // lock, faceplayer, waitmessage
        if(cmd===0x67&&pc+5<=b.length&&ptr(pc+1,1)!=null){pc+=5;continue;} // message
        // Standard msgbox expansion: loadword destination 0; callstd type.
        if(cmd===0x0f&&pc+8<=b.length&&b[pc+1]===0&&ptr(pc+2,1)!=null
          &&b[pc+6]===9&&b[pc+7]>=2&&b[pc+7]<=4){pc+=8;continue;}
        // Only directly recognizable flag conditionals, both paths marked as
        // conditional. Never follow a generic call/goto, native hook or var.
        if(cmd===0x2b&&pc+9<=b.length&&u16(b,pc+1)&&b[pc+3]===6&&b[pc+4]<=1){
          var branch=ptr(pc+5,1);
          if(branch==null||pending.length>=4)break;
          pending.push({pc:branch,flag:true});flag=true;pc+=9;continue;
        }
        if(cmd===0x86){
          var list=martList(ptr(pc+1,2));if(list)found.push({list:list,conditional:flag});
        }
        break;
      }
    }
    martCache.set(start,found);
    return found;
  }
  // Follow only whole, source-confirmed opcodes from a verified event.
  // This is bounded static literal provenance, not script execution. Unknown
  // effects terminate the path; never make a gift from a bare opcode match.
  var scriptCache=new Map();
  var noArg=new Set([0x5a,0x66,0x68,0x69,0x6a,0x6b,0x6c,0x6d,0x30,0x32]);
  var shortArg=new Set([0x28,0x29,0x2a,0x2f,0x31,0x51]);
  function scriptedItems(start){
    if(start==null||start<0xc0)return [];
    if(scriptCache.has(start))return scriptCache.get(start);
    var found=[],seen=new Set(),steps=0,pending=[{pc:start,stack:[],item:null,qty:null,cmp:false,conditional:false}];
    while(pending.length&&steps<96){
      var state=pending.pop(),pc=state.pc,stack=state.stack,item=state.item,
        qty=state.qty,cmp=state.cmp,conditional=state.conditional;
      while(pc>=0xc0&&pc<b.length&&steps++<96){
        var key=[pc,stack.join(','),item,qty,cmp,conditional].join('|');
        if(seen.has(key))break;
        seen.add(key);
        var op=b[pc];
        if(op===2)break;
        if(op===3){if(!stack.length)break;pc=stack[stack.length-1];stack=stack.slice(0,-1);continue;}
        if(op>=4&&op<=7){
          var branch=op>=6,isCall=op===4||op===7,len=branch?6:5;
          var dest=ptr(pc+(branch?2:1),1);
          if(dest==null||dest<0xc0||(isCall&&stack.length>=3))break;
          if(branch){
            if(!cmp||b[pc+1]>5||pending.length>=12)break;
            pending.push({pc:pc+len,stack:stack,item:item,qty:qty,cmp:false,conditional:true});
            conditional=true;cmp=false;
          }
          if(isCall)stack=stack.concat(pc+len);
          pc=dest;continue;
        }
        if(noArg.has(op)){pc++;continue;}
        if(shortArg.has(op)&&pc+3<=b.length){pc+=3;continue;}
        if(op===0x2b&&pc+3<=b.length&&u16(b,pc+1)){cmp=true;pc+=3;continue;}
        if((op===0x21||op===0x22)&&pc+5<=b.length&&u16(b,pc+1)>=0x4000
          &&(op!==0x22||u16(b,pc+3)>=0x4000)){cmp=true;pc+=5;continue;}
        if(op===0x6e&&pc+3<=b.length){pc+=3;continue;} // yes/no stores its result; compare is separate
        if((op===0x16||op===0x1a)&&pc+5<=b.length){
          var reg=u16(b,pc+1),value=u16(b,pc+3);
          if(reg<0x4000)break;
          // SetOrCopyVar with a variable operand is not a literal.
          if(op===0x1a&&value>=0x4000)value=null;
          if(reg===0x8000)item=value;
          if(reg===0x8001)qty=value;
          pc+=5;continue;
        }
        if(op===0x67&&ptr(pc+1,1)!=null){pc+=5;continue;}
        if((op===0x4f||op===0x50)&&pc+(op===0x4f?7:9)<=b.length&&ptr(pc+3,1)!=null){
          pc+=op===0x4f?7:9;continue;
        }
        if(op===0x0f&&pc+8<=b.length&&b[pc+1]===0&&ptr(pc+2,1)!=null
          &&b[pc+6]===9&&b[pc+7]>=2&&b[pc+7]<=6){cmp=false;pc+=8;continue;}
        if(op===0x09&&pc+2<=b.length&&b[pc+1]<=1){
          if(known(item)&&qty>0&&qty<=999)
            found.push({id:item,qty:qty,conditional:conditional,kind:b[pc+1]===0?'scriptedGifts':'fixedPickups'});
          // The standard script uses these scratch variables. Do not reuse
          // them across this call or infer its result.
          item=qty=null;cmp=false;pc+=2;continue;
        }
        if(op===0x86){
          var list=martList(ptr(pc+1,2));
          if(list)found.push({list:list,conditional:conditional,kind:'shopStock'});
        }
        break;
      }
    }
    scriptCache.set(start,found);
    return found;
  }
  function readScriptRewards(script,map,x,y,coordinate){
    for(var award of scriptedItems(script)){
      if(award.kind==='shopStock'){
        for(var item of award.list)record(item,map,'shopStock',null,null,1,coordinate||award.conditional);
      }else if(award.kind==='scriptedGifts'||!coordinate){
        record(award.id,map,award.kind,x,y,award.qty,coordinate||award.conditional);
      }
    }
  }
  for(var map of mapHeaders){
    if(!map||!Number.isInteger(map.header)||map.header<0||map.header+8>b.length
      ||!Number.isInteger(map.mapGroup)||!Number.isInteger(map.mapNumber))continue;
    var mk=map.mapGroup+':'+map.mapNumber;
    if(visitedMaps.has(mk))continue;
    visitedMaps.add(mk);
    var layout=ptr(map.header,8),events=ptr(map.header+4,20);
    if(layout==null||events==null||(events&3))continue;
    var w=u32(b,layout),h=u32(b,layout+4);
    if(!w||!h||w>512||h>512)continue;
    var bgCount=b[events+3],bg=ptr(events+16,bgCount*12);
    if(bgCount&&bg!=null&&!(bg&3))for(var i=0;i<bgCount;i++){
      var e=bg+12*i,x=u16(b,e),y=u16(b,e+2);
      if(b[e+5]!==7||x>=w||y>=h)continue;
      // The corroborated older event/table ABI stores u16 item and u16
      // flag, with implicit quantity one. Newer layouts pack quantity.
      var hidden=u32(b,e+8),id=legacyHidden?u16(b,e+8):hidden&2047,
        qty=legacyHidden?1:(hidden>>>24)&127;
      if(qty)record(id,map,'hiddenPickups',x,y,qty,false);
    }
    var coords=ptr(events+12,b[events+2]*16);
    if(b[events+2]&&coords!=null&&!(coords&3))for(var j=0;j<b[events+2];j++){
      var c=coords+j*16,x=u16(b,c),y=u16(b,c+2);
      if(x<w&&y<h)readScriptRewards(ptr(c+12,1),map,x,y,true);
    }
    var objects=ptr(events+4,b[events]*24);
    if(!b[events]||objects==null||(objects&3))continue;
    for(var i=0;i<b[events];i++){
      var o=objects+24*i,x=u16(b,o+4),y=u16(b,o+6);
      if(!b[o]||b[o+3]||u16(b,o+12)||x>=w||y>=h)continue;
      var script=ptr(o+16,1),id=u16(b,o+14);
      if(known(id)&&b[o]===i+1&&u16(b,o+20)&&commonItemBall(script)){
        if(!ballScripts.has(script))ballScripts.set(script,[]);
        ballScripts.get(script).push({id:id,map:map,x:x,y:y,qty:(b[o+10]&15)||1});
      }
      if(!id&&u16(b,o+20)){
        var literal=literalItemBall(script);
        if(literal)record(literal.id,map,'fixedPickups',x,y,literal.qty,false);
      }
      if(!id)for(var inventory of martScript(script))for(var item of inventory.list)
        record(item,map,'shopStock',null,null,1,inventory.conditional);
      if(!id)readScriptRewards(script,map,x,y,false);
    }
  }
  var confirmed=Array.from(ballScripts.values()).filter(function(rows){
    return rows.length>=4&&new Set(rows.map(x=>x.map.mapGroup+':'+x.map.mapNumber)).size>=2;
  });
  if(confirmed.length===1)for(var ball of confirmed[0])
    record(ball.id,ball.map,'fixedPickups',ball.x,ball.y,ball.qty,false);
  if(!byItem.size)return null;
  for(var entry of byItem){
    var detail=itemDetails[entry[0]];
    // Preserve source-matched information and place new verified records after it.
    detail.locations=(Array.isArray(detail.locations)?detail.locations:[]).concat(Array.from(entry[1].values()));
  }
  counts.maps=matched.size;
  if(Array.isArray(warnings))warnings.push('Verified '+counts.fixedPickups+' item balls, '+counts.hiddenPickups+
    ' hidden pickups, '+counts.scriptedGifts+' scripted gift sites and '+counts.shopStock+' item/shop pairs from compiled maps. Dynamic stock and unproven routes through scripts are omitted.');
  return counts;
}

// Recover the standard compiled Emerald gWildMonHeaders structure when there
// is no source-generated ROM index. This reports map-group/number identity,
// NOT invented route names or unsupported map geometry.
function scanWildEncounters(b,speciesLimit,warnings){
  var kinds=[
    {key:'land_mons',name:'Walking',slots:12},
    {key:'water_mons',name:'Surfing',slots:5},
    {key:'rock_smash_mons',name:'Rock Smash',slots:5},
    {key:'fishing_mons',name:'Fishing',slots:10}
  ];
  var cache=new Map(),limit=Math.min(b.length,32*1024*1024);
  function infoAt(ptr,slotCount){
    var p=offset(b,ptr,8);
    if(p==null)return null;
    var rate=b[p],slotBase=offset(b,u32(b,p+4),slotCount*4);
    if(rate<1||rate>100||slotBase==null)return null;
    var slots=[],good=0,nonzero=0;
    for(var i=0;i<slotCount;i++){
      var o=slotBase+i*4,lo=b[o],hi=b[o+1],species=u16(b,o+2);
      if(lo<1||lo>100||hi<lo||hi>100||species==null||species>speciesLimit)return null;
      if(species!==0){
        nonzero++;
        slots.push({species:species,minLevel:lo,maxLevel:hi,slot:i+1});
      }
      good++;
    }
    return good===slotCount&&nonzero>=2?{encounterRate:rate,slots:slots}:null;
  }
  function rowAt(at){
    if(cache.has(at))return cache.get(at);
    var row=null;
    if(at+20<=limit&&b[at]!==255&&b[at]<100&&b[at+1]<240&&b[at+2]===0&&b[at+3]===0){
      var mapGroup=b[at],mapNumber=b[at+1],valid=true,methods=[];
      for(var k=0;k<4;k++){
        var ptr=u32(b,at+4+k*4);
        if(!ptr)continue;
        var parsed=infoAt(ptr,kinds[k].slots);
        if(!parsed){valid=false;break;}
        methods.push({name:kinds[k].name,type:kinds[k].key,encounterRate:parsed.encounterRate,slots:parsed.slots});
      }
      if(valid&&methods.length)row={mapGroup:mapGroup,mapNumber:mapNumber,methods:methods};
    }
    cache.set(at,row);
    return row;
  }
  var best=[],bestStart=-1,verifiedRuns=[];
  // Quickly prefilter aligned structs. For each promising row, require a long
  // consecutive run of independently validated wild-mon pointers and slots.
  for(var at=0;at+160<=limit;at+=4){
    if(b[at+2]!==0||b[at+3]!==0||b[at]===255||b[at]>90)continue;
    var ptrBits=b[at+7],ptr2=b[at+11],ptr3=b[at+15],ptr4=b[at+19];
    if(ptrBits!==8&&ptrBits!==9&&ptr2!==8&&ptr2!==9&&ptr3!==8&&ptr3!==9&&ptr4!==8&&ptr4!==9)continue;
    var first=rowAt(at);if(!first)continue;
    var rows=[],keys=new Set();
    for(var next=at;next+20<=limit&&rows.length<2048;next+=20){
      var row=rowAt(next);
      if(!row)break;
      var key=row.mapGroup+':'+row.mapNumber;
      if(keys.has(key))break;
      keys.add(key);rows.push(row);
    }
    if(rows.length>best.length){best=rows;bestStart=at;}
    if(rows.length>=6)verifiedRuns.push({start:at,rows:rows});
    if(rows.length>1)at+=20*(rows.length-1);
  }
  // A handful of plausible structs can occur by coincidence; avoid claiming
  // real encounters until enough independent map records agree.
  var timedWarnings=[],timed=scanTimedWildEncounters(b,speciesLimit,timedWarnings);
  if(best.length<6){warnings.push.apply(warnings,timedWarnings);return timed;}
  // Hacks may append additional encounter-header runs for added regions or
  // difficulty modes. The former longest-run-only scan missed those maps.
  // Deduplicate by the actual compiled map group/number, not a guessed name.
  verifiedRuns.sort(function(a,b){return b.rows.length-a.rows.length;});
  var merged=[],seenMaps=new Set();
  verifiedRuns.forEach(function(run){
    run.rows.forEach(function(row){
      var key=row.mapGroup+':'+row.mapNumber;
      if(!seenMaps.has(key)&&merged.length<2048){seenMaps.add(key);merged.push(row);}
    });
  });
  // A legacy-looking side table can coexist with the real Expansion table.
  // Compare coverage only after the complete 84-byte layout is validated.
  if(timed.terminated&&timed.count>=merged.length){
    warnings.push.apply(warnings,timedWarnings);
    return timed;
  }
  var areas=merged.map(function(row){
    return {
      id:'ROM_MAP_GROUP_'+row.mapGroup+'_MAP_'+row.mapNumber,
      name:'Map group '+row.mapGroup+' · map '+row.mapNumber,
      mapGroup:row.mapGroup,mapNumber:row.mapNumber,
      source:'verified-emerald-wild-headers',
      methods:row.methods
    };
  });
  warnings.push('Recovered '+areas.length+' compiled wild-encounter maps across '+verifiedRuns.length+' validated table run(s), first at ROM offset 0x'+bestStart.toString(16)+'. These have verified species and levels but only map group/number IDs; route names, custom slot counts and maps with no wild encounters require a source-matched ROM index.');
  warnings.push('Unindexed wild encounter slot percentages are unknown and intentionally not estimated.');
  return {areas:areas,count:areas.length};
}

function basicDetails(b){
  if(b.length<0xC0||b[0xB2]!==0x96)throw new Error('This is not a recognizable Game Boy Advance ROM (invalid header).');
  var code=text(b,0xAC,4).toUpperCase(),family=/^BPR/.test(code)?'firered':
    /^BPG/.test(code)?'leafgreen':/^AXV/.test(code)?'ruby':
    /^AXP/.test(code)?'sapphire':/^BPE/.test(code)?'emerald':'unknown-gen3';
  return {title:text(b,0xA0,12),gameCode:text(b,0xAC,4),maker:text(b,0xB0,2),
    size:b.length,version:b[0xBC],generation:3,platform:'Game Boy Advance',gameFamily:family};
}
function cleanIndexedArt(data){
  var fields=['frontSprite','backSprite','frontShinySprite','backShinySprite',
    'frontAnimation','backAnimation','frontShinyAnimation','backShinyAnimation','cry'];
  if(!data||!data.species||typeof data.species!=='object')return;
  Object.keys(data.species).forEach(function(id){
    var entry=data.species[id];
    if(!entry||typeof entry!=='object')return;
    fields.forEach(function(field){
      var value=entry[field];
      if(value==null)return;
      if(typeof value!=='string'||value.length>1500000||
        !/^data:(?:image\/(?:png|gif)|audio\/(?:wav|ogg|mpeg|aiff));base64,[A-Za-z0-9+/=]+$/i.test(value))
        delete entry[field];
    });
  });
}

function normalizedManifest(manifest){
  var d=manifest.data||{},o={};
  ['species','moves','items','abilities','itemDetails','moveDetails','abilityDetails','movePP'].forEach(function(k){if(d[k]&&typeof d[k]==='object'&&!Array.isArray(d[k]))o[k]=d[k];});
  ['routeEncounters','trainerTeams','changes','mapCatalog'].forEach(function(k){if(Array.isArray(d[k]))o[k]=d[k];});
  if(Number.isInteger(d.shinyOdds)&&d.shinyOdds>0)o.shinyOdds=d.shinyOdds;
  cleanIndexedArt(o);
  return o;
}
function importRom(value,options){
  var b=bytesOf(value),details=basicDetails(b),warnings=[],header=scanHeader(b),rhh=scanRhh(b);
  var embedded=(options&&options.manifest)||parseEmbedded(b),layout=(options&&options.layout)||(embedded&&embedded.layout)||{};
  var data=embedded?normalizedManifest(embedded):{},source=embedded?'embedded-manifest':'rom-tables';
  var indexedSaveProfile=embedded&&embedded.compatibility&&embedded.compatibility.profile;
  if(!indexedSaveProfile||typeof indexedSaveProfile!=='object'||Array.isArray(indexedSaveProfile))
    indexedSaveProfile=null;
  var speciesLayout=layout.speciesInfo||null,count=Number(layout.speciesCount)||(rhh&&rhh.species)||(header&&header.pokedexCount+1)||387;
  if(!data.species){
    if(!speciesLayout&&header&&header.speciesInfo!=null){
      var candidate=findSpeciesLayout(b,header.speciesInfo,count);
      if(!candidate)candidate=inferSpeciesLayoutFromStructure(b,header.speciesInfo,count);
      if(candidate){
        speciesLayout=Object.assign({base:header.speciesInfo},candidate);
        if(candidate.confidence==='structure-validated')
          warnings.push('Recognized a nonstandard SpeciesInfo structure using '+candidate.sample+' independent species records. Form/evolution details still require a source index.');
      }
    }
    if(speciesLayout){
      speciesLayout=Object.assign({},speciesLayout);
      speciesLayout.typeNames=speciesLayout.typeNames||inferTypeNumbering(b,speciesLayout);
      data.species=extractSpecies(b,speciesLayout,count,count,warnings);
      if(!speciesLayout.typeNames&&Object.keys(data.species).length)
        warnings.push('Species names and stats were recovered, but this ROM’s type numbering could not be validated. Unverified types are hidden.');
    }
    if((!data.species||!Object.keys(data.species).length)&&header&&header.speciesNames!=null){
      var step=(header.nameLength||10)+1;data.species={};
      var names=extractNames(b,header.speciesNames,step,Math.min(count,600));
      Object.keys(names).forEach(function(k){data.species[k]={name:names[k],constant:'SPECIES_ROM_'+k,romSpeciesId:Number(k)};});
    }
  }
  if(!embedded&&speciesLayout&&data.species){
    var dexDescriptions=inferReferenceDescriptions(b,asOffset(b,speciesLayout.base,1),
      speciesLayout.stride,data.species,speciesLayout.nameOffset,320,6);
    if(dexDescriptions){
      Object.keys(dexDescriptions.rows).forEach(function(id){
        if(!data.species[id].pokedexEntry)data.species[id].pokedexEntry=dexDescriptions.rows[id];
      });
      warnings.push('Recovered '+Object.keys(dexDescriptions.rows).length+' Pokédex descriptions from validated compiled species records.');
    }
  }
  var modernMoves=null, modernAbilities=null, itemIcons=null;
  if(!data.moves&&header&&header.moveNames!=null){data.moves=extractNames(b,header.moveNames,13,Math.min((rhh&&rhh.moves)||355,2048));}
  if(!data.moves&&header&&header.movesInfo!=null){
    var foundMoves=inferPointerTable(b,header.movesInfo,0,{1:'Pound',2:'Karate Chop',3:'Double Slap'},(rhh&&rhh.moves)||355,24,256);
    if(foundMoves){data.moves=foundMoves.names;modernMoves=foundMoves;}
  }
  if(!data.items&&header&&header.itemsInfo!=null){
    // Vanilla Emerald and pokeemerald-expansion assign different IDs to the
    // core Poké Balls, and some forks move the name pointer within ItemInfo.
    var knownItemOrders=[
      {1:'Master Ball',2:'Ultra Ball',3:'Great Ball'},
      {1:'Poke Ball',2:'Great Ball',3:'Ultra Ball',4:'Master Ball'},
      {1:'Poké Ball',2:'Great Ball',3:'Ultra Ball',4:'Master Ball'},
      // Expansion forks may prepend Strange Ball and other new Poké Balls.
      {2:'Poké Ball',3:'Great Ball',4:'Ultra Ball',5:'Master Ball'},
      {3:'Poké Ball',4:'Great Ball',5:'Ultra Ball',6:'Master Ball'},
      {4:'Poké Ball',5:'Great Ball',6:'Ultra Ball',7:'Master Ball'}
    ];
    var foundItems=null;
    outerItems:for(var f=0;f<=40;f+=4){
      for(var order=0;order<knownItemOrders.length;order++){
        var candidate=inferPointerTable(b,header.itemsInfo,f,knownItemOrders[order],(rhh&&rhh.items)||380,32,192);
        if(candidate){foundItems=candidate;break outerItems;}
      }
    }
    if(foundItems){
      data.items=foundItems.names;
      var itemDescriptions=inferReferenceDescriptions(b,header.itemsInfo,foundItems.stride,
        foundItems.names,f,240,3);
      if(itemDescriptions){
        var itemMetadata=readModernItemMetadata(b,header.itemsInfo,foundItems,f,itemDescriptions.field);
        data.itemDetails={};
        Object.keys(data.items).forEach(function(id){
          data.itemDetails[id]=Object.assign({name:data.items[id]},itemMetadata&&itemMetadata[id]);
          if(itemDescriptions.rows[id])data.itemDetails[id].description=itemDescriptions.rows[id];
        });
        // Image/palette validation is independent of prices and local
        // pocket enum numbering. Forks may customize either of the latter.
        if(expansionItemLayout(foundItems,f,itemDescriptions.field))
          itemIcons=createModernItemIconReader(b,header.itemsInfo,foundItems,itemMetadata);
        if(itemMetadata)warnings.push('Recovered prices and pocket fields from '+Object.keys(itemMetadata).length+' validated modern item records.');
        warnings.push('Recovered '+Object.keys(itemDescriptions.rows).length+' item descriptions from validated compiled item records.');
      }
    }
  }
  if(!data.abilities&&((rhh&&rhh.abilitiesPointer!=null)||(header&&header.abilitiesInfo!=null))){
    var abilityAnchors={1:'Stench',2:'Drizzle',3:'Speed Boost'},abilityBase=(rhh&&rhh.abilitiesPointer!=null)?rhh.abilitiesPointer:header.abilitiesInfo;
    var foundAbilities=inferInlineNameTable(b,abilityBase,abilityAnchors,(rhh&&rhh.abilities)||80,20,96);
    if(!foundAbilities)for(var af=0;af<=24&&!foundAbilities;af+=4)
      foundAbilities=inferPointerTable(b,abilityBase,af,abilityAnchors,(rhh&&rhh.abilities)||80,20,128);
    if(foundAbilities){
      data.abilities=foundAbilities.names;
      if(foundAbilities.stride>=24&&rhh&&abilityBase===rhh.abilitiesPointer)modernAbilities=foundAbilities;
    }
  }
  if(!embedded&&rhh&&speciesLayout&&speciesLayout.typeNames===MODERN_TYPES){
    if(modernMoves){
      var detailsFound=readModernMoveDetails(b,header.movesInfo,modernMoves,MODERN_TYPES);
      if(detailsFound){
        data.moveDetails=detailsFound;
        var machines=itemIcons&&readModernMachineIconPairs(b,data.itemDetails,detailsFound);
        if(machines){
          itemIcons.registerMachines(machines);
          warnings.push('Recovered '+machines.size+' compiled TM/HM icons with their move-type palettes.');
        }
        data.movePP=Object.fromEntries(Object.keys(detailsFound).map(function(id){return [id,detailsFound[id].pp];}));
      }
    }
    if(modernAbilities){
      var descriptions={},described=0,ids=Object.keys(data.abilities);
      ids.forEach(function(id){
        var p=rhh.abilitiesPointer+id*modernAbilities.stride,
          raw=readAbilityDescription(b,u32(b,p+modernAbilities.stride-8),220),
          description=clarifyAbilityDescription(raw);
        if(description)described++;
        descriptions[id]={name:data.abilities[id],description:description,flags:[]};
        if(description!==raw)descriptions[id].descriptionRaw=raw;
      });
      if(described>=ids.length*.65)data.abilityDetails=descriptions;
    }
    if(data.species){
      speciesLayout.learnPointerOffset=enrichModernSpecies(b,speciesLayout,data.species,data.moves||{},data.abilities||{},warnings);
      enrichModernEvolutions(b,speciesLayout,data,warnings);
    }
  }
  var icons={},battleSprites=null;
  if(data.species&&Object.keys(data.species).length){
    var artLayout=Object.assign({},layout,speciesLayout||{},{speciesInfo:speciesLayout||layout.speciesInfo});
    var artIds=Object.keys(data.species).filter(function(id){return /^\d{1,5}$/.test(id)&&+id>0;});
    var modernArt=!embedded&&speciesLayout&&speciesLayout.typeNames===MODERN_TYPES
      ?findModernIconLayout(b,header,speciesLayout,artIds):null;
    if(!modernArt&&!embedded&&speciesLayout&&rhh)
      modernArt=findExpansionIconLayout(b,header,speciesLayout,artIds);
    icons=collectIcons(b,header,artLayout,data.species,MAX_SPECIES,warnings,modernArt);
    if(modernArt){
      battleSprites=createBattleSpriteReader(b,speciesLayout,modernArt,artIds);
      if(modernArt.monochrome&&Object.keys(icons).length)
        warnings.push('The ROM stores two-color species icon palettes; icons use those embedded colors.');
    }
  }
  var rawEncounterAreas=null;
  if(!Array.isArray(data.routeEncounters)){
    var wildScan=scanWildEncounters(b,Math.max(386,Math.min(MAX_SPECIES,count)),warnings);
    if(wildScan.areas.length){
      rawEncounterAreas=wildScan.areas;
      data.routeEncounters=wildScan.areas;
    }
  }
  var rawTrainerProbe=null,trainerPortraits=null;
  if(!Array.isArray(data.trainerTeams)&&rhh){
    rawTrainerProbe=scanExpansionTrainerTeams(b,rhh,data);
    if(rawTrainerProbe){
      data.trainerTeams=rawTrainerProbe.teams;
      if(rawTrainerProbe.profile==='expansion-trainer52-mon36')trainerPortraits=scanExpansionTrainerPortraits(b,rawTrainerProbe.teams);
      else if(rawTrainerProbe.profile==='expansion-trainer48-mon36')trainerPortraits=scanExpansionLegacyTrainerPortraits(b,rawTrainerProbe.teams);
      warnings.push('The imported trainer rosters preserve compiled variants; in-game mode names require a source index.');
      if(!trainerPortraits)warnings.push('No compatible compiled trainer portrait table could be validated.');
    }
  }
  if(!Array.isArray(data.trainerTeams))warnings.push('Trainer teams are not indexed in this ROM; a validated ROM metadata manifest is required for complete trainer data.');
  var decodedMaps=rawEncounterAreas?addCompiledMapSectionNames(b,rawEncounterAreas,warnings,rawTrainerProbe):null;
  if(decodedMaps&&decodedMaps.mapCatalog.length){
    if(!Array.isArray(data.mapCatalog))data.mapCatalog=decodedMaps.mapCatalog;
    if(!embedded&&rhh&&speciesLayout&&speciesLayout.typeNames===MODERN_TYPES&&data.itemDetails)
      readDirectItemLocations(b,decodedMaps.topology,data.itemDetails,warnings,rawTrainerProbe&&rawTrainerProbe.profile==='expansion-trainer48-mon36');
    warnings.push('Cataloged '+decodedMaps.mapCatalog.length+' compiled maps; shared names and unresolved dynamic warp destinations are not guessed.');
  }
  if(!Array.isArray(data.routeEncounters))warnings.push('Unable to identify a reliable compiled wild-encounter table; complete routes and maps require a source-matched ROM metadata index.');
  if(!header)warnings.push('The standard Emerald GF ROM header was not located.');
  if(!rhh)warnings.push('Expansion metadata (RHHEXP) was not located; species limits may be incomplete.');
  var urls={},shinyUrls={};
  if(embedded&&embedded.assets){
    ['icons','shinyIcons'].forEach(function(k){
      var raw=embedded.assets[k],target=k==='icons'?urls:shinyUrls;
      if(!raw||typeof raw!=='object')return;
      Object.keys(raw).forEach(function(id){
        if(!/^\d{1,5}$/.test(id))return;
        var value=raw[id];
        if(typeof value==='string'&&value.length<100000&&/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(value))target[id]=value;
      });
    });
  }
  var counts={species:Object.keys(data.species||{}).length,icons:new Set(Object.keys(icons).concat(Object.keys(urls))).size,trainers:rawTrainerProbe?rawTrainerProbe.teams.length-1:(data.trainerTeams||[]).length,routes:(data.routeEncounters||[]).length,maps:(data.mapCatalog||[]).length,moves:Object.keys(data.moves||{}).length,items:Object.keys(data.items||{}).length,abilities:Object.keys(data.abilities||{}).length};
  var requiredObjects=['species','moves','abilities','items','itemDetails','moveDetails','abilityDetails'];
  var requiredArrays=['routeEncounters','trainerTeams','mapCatalog'];
  var missingIndexFields=embedded?requiredObjects.filter(function(k){return !data[k]||!Object.keys(data[k]).length;})
    .concat(requiredArrays.filter(function(k){return !Array.isArray(data[k]);})):[];
  var isComplete=!!embedded&&!missingIndexFields.length;
  if(embedded&&missingIndexFields.length)
    warnings.push('This ROM has an incomplete reference index: '+missingIndexFields.join(', ')+'. Missing fields are not verified.');
  return {details:details,header:header,rhh:rhh,trainerPortraits:trainerPortraits,rawTrainerProfile:rawTrainerProbe?{profile:rawTrainerProbe.profile,slots:rawTrainerProbe.slots,banks:rawTrainerProbe.banks}:null,data:data,battleSprites:battleSprites,itemIcons:itemIcons,icons:icons,iconUrls:urls,shinyIconUrls:shinyUrls,counts:counts,source:source,warnings:warnings,complete:isComplete,missingIndexFields:missingIndexFields,saveProfile:indexedSaveProfile};
}
// A CRC verifies transport integrity. A SHA-256 digest additionally binds the
// source-exported metadata to the exact live compiled ROM that was indexed.
// WebCrypto is unavailable in some Android WebViews and file:// contexts.
// This constant-memory implementation verifies indexed ROM fingerprints
// locally rather than silently skipping the identity check.
function portableSha256(source){
  source=bytesOf(source);
  var K=[
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ],H=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  var W=new Uint32Array(64),n=source.length,padded=Math.ceil((n+9)/64)*64;
  var lenBits=n*8,hi=Math.floor(lenBits/0x100000000)>>>0,lo=lenBits>>>0;
  function getByte(i){
    if(i<n)return source[i];
    if(i===n)return 128;
    if(i>=padded-8){
      var q=i-(padded-8);
      return q<4?(hi>>>(24-q*8))&255:(lo>>>(24-(q-4)*8))&255;
    }
    return 0;
  }
  for(var block=0;block<padded;block+=64){
    for(var i=0;i<16;i++){
      var p=block+i*4;
      W[i]=((getByte(p)<<24)|(getByte(p+1)<<16)|(getByte(p+2)<<8)|getByte(p+3))>>>0;
    }
    for(var j=16;j<64;j++){
      var v=W[j-15],u=W[j-2];
      var s0=(v>>>7|v<<25)^(v>>>18|v<<14)^(v>>>3);
      var s1=(u>>>17|u<<15)^(u>>>19|u<<13)^(u>>>10);
      W[j]=(W[j-16]+s0+W[j-7]+s1)>>>0;
    }
    var a=H[0],b=H[1],c=H[2],d=H[3],e=H[4],f=H[5],g=H[6],h=H[7];
    for(var t=0;t<64;t++){
      var S1=(e>>>6|e<<26)^(e>>>11|e<<21)^(e>>>25|e<<7);
      var ch=(e&f)^(~e&g);
      var temp1=(h+S1+ch+K[t]+W[t])>>>0;
      var S0=(a>>>2|a<<30)^(a>>>13|a<<19)^(a>>>22|a<<10);
      var maj=(a&b)^(a&c)^(b&c);
      var temp2=(S0+maj)>>>0;
      h=g;g=f;f=e;e=(d+temp1)>>>0;d=c;c=b;b=a;a=(temp1+temp2)>>>0;
    }
    H[0]=(H[0]+a)>>>0;H[1]=(H[1]+b)>>>0;H[2]=(H[2]+c)>>>0;H[3]=(H[3]+d)>>>0;
    H[4]=(H[4]+e)>>>0;H[5]=(H[5]+f)>>>0;H[6]=(H[6]+g)>>>0;H[7]=(H[7]+h)>>>0;
  }
  return H.map(function(v){return v.toString(16).padStart(8,'0');}).join('');
}

async function sha256Hex(bytes){
  var source=bytesOf(bytes),cryptoApi=typeof globalThis!=='undefined'?globalThis.crypto:null;
  if(cryptoApi&&cryptoApi.subtle&&cryptoApi.subtle.digest){
    var digest=new Uint8Array(await cryptoApi.subtle.digest('SHA-256',source));
    return Array.from(digest).map(function(b){return b.toString(16).padStart(2,'0');}).join('');
  }
  if(typeof require==='function'&&typeof Buffer!=='undefined'){
    return require('crypto').createHash('sha256').update(Buffer.from(source)).digest('hex');
  }
  return portableSha256(source);
}
async function verifyIndexedSource(b,manifest){
  var fp=manifest&&manifest.meta&&manifest.meta.sourceFingerprint;
  if(!fp)return {status:'legacy',reason:'This indexed ROM does not include a source fingerprint; the metadata cannot be bound to the game binary.'};
  if(fp.algorithm!=='sha256'||!Number.isInteger(fp.liveRomLength)||fp.liveRomLength<0xC0||
    fp.liveRomLength>b.length||!/^[0-9a-f]{64}$/i.test(fp.sha256||''))
    throw new Error('The indexed ROM has an invalid source fingerprint.');
  var observed=await sha256Hex(b.subarray(0,fp.liveRomLength));
  if(!observed)return {status:'unsupported',reason:'SHA-256 is not available on this device, so ROM/index identity remains unverified.'};
  if(observed.toLowerCase()!==fp.sha256.toLowerCase())
    throw new Error('The indexed reference data belongs to a different ROM build (source SHA-256 mismatch).');
  return {status:'verified',sha256:observed,liveRomLength:fp.liveRomLength};
}

async function importRomAsync(value,options){
  var b=bytesOf(value),pat=[66,68,88,82,79,77,90,33],found=-1;
  for(var i=b.length-pat.length;i>=Math.max(0,b.length-16*1024*1024);i--){
    var yes=true;for(var j=0;j<pat.length;j++)if(b[i+j]!==pat[j]){yes=false;break;}
    if(yes){found=i;break;}
  }
  if(found<0)return importRom(b,options);
  basicDetails(b);
  var size=u32(b,found-8),expected=u32(b,found-4),start=found-8-size;
  if(!size||size>MAX_PACK||start<0)throw new Error('Compressed ROM index has an invalid size.');
  if(crc32(b,start,found-8)!==expected)throw new Error('Compressed ROM index has a checksum mismatch.');
  var packed=b.slice(start,found-8),inflated;
  if(typeof DecompressionStream!=='undefined'&&typeof Blob!=='undefined'){
    var stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate'));
    var reader=stream.getReader(),chunks=[],total=0;
    while(true){
      var part=await reader.read();
      if(part.done)break;
      total+=part.value.byteLength;
      if(total>MAX_PACK){
        await reader.cancel();
        throw new Error('ROM index exceeds the 48 MiB decoded-data limit.');
      }
      chunks.push(part.value);
    }
    inflated=new Uint8Array(total);
    var position=0;
    chunks.forEach(function(chunk){inflated.set(chunk,position);position+=chunk.byteLength;});
  }else if(typeof require==='function'){
    inflated=bytesOf(require('zlib').inflateSync(Buffer.from(packed),{maxOutputLength:MAX_PACK}));
  }else throw new Error('This device cannot decode compressed ROM indexes.');
  if(inflated.length>MAX_PACK)throw new Error('ROM index exceeds the 48 MiB decoded-data limit.');
  var raw=typeof TextDecoder!=='undefined'?new TextDecoder('utf-8',{fatal:true}).decode(inflated):Buffer.from(inflated).toString('utf8');
  var manifest=JSON.parse(raw);
  if(!manifest||manifest.format!=='briskdex-rom-v1'||!manifest.data)throw new Error('Invalid compressed ROM index.');
  var integrity=await verifyIndexedSource(b,manifest);
  var imported=importRom(b,Object.assign({},options||{},{manifest:manifest}));
  imported.integrity=integrity;
  if(integrity.status==='verified')imported.romFingerprint='sha256:'+integrity.sha256;
  else imported.warnings.push(integrity.reason||'Indexed ROM source identity could not be verified.');
  return imported;
}
return {readModernMoveDetails:readModernMoveDetails,readAbilityDescription:readAbilityDescription,clarifyAbilityDescription:clarifyAbilityDescription,markTrainerRematchFamilies:markTrainerRematchFamilies,findExpansionRematchLocations:findExpansionRematchLocations,readModernMachineIconPairs:readModernMachineIconPairs,readDirectItemLocations:readDirectItemLocations,readDirectTrainerLocations:readDirectTrainerLocations,scanExpansionTrainerPortraits:scanExpansionTrainerPortraits,scanExpansionLegacyTrainerPortraits:scanExpansionLegacyTrainerPortraits,decodeSmolGba:decodeSmolGba,createBattleSpriteReader:createBattleSpriteReader,findExpansionIconLayout:findExpansionIconLayout,readExpansionIconSheet:readExpansionIconSheet,readModernItemIcon:readModernItemIcon,createModernItemIconReader:createModernItemIconReader,readModernEvolutionList:readModernEvolutionList,scanExpansionTrainerTeams:scanExpansionTrainerTeams,scanTimedWildEncounters:scanTimedWildEncounters,scanWildEncounters:scanWildEncounters,importRomAsync:importRomAsync,verifyIndexedSource:verifyIndexedSource,sha256Hex:sha256Hex,portableSha256:portableSha256,importRom:importRom,readIcon:readIcon,tilesToRgba:tilesToRgba,lz77:lz77,crc32:crc32,gbaString:gbaString,scanHeader:scanHeader,scanRhh:scanRhh,inferSpeciesLayoutFromStructure:inferSpeciesLayoutFromStructure,parseEmbedded:parseEmbedded,MAGIC:MAGIC};
});
