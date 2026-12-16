const assert=require('node:assert/strict');
const {decodeSmolGba}=require('../gba-rom-import.js');
const expected=Buffer.from([0x34,0x12,0x78,0x56]);
function fixture(mode){
  const lo=Buffer.from([0,2]), hasLo=mode>=4, hasSym=mode===2||mode===3||mode>=5;
  const delta=mode===3||mode===6, sequence=[];
  function digits(buf){return [...buf].flatMap(x=>[x&15,x>>>4]);}
  if(hasLo)sequence.push(...digits(lo));
  if(hasSym){
    let prev=0;
    for(const x of digits(expected)){sequence.push(delta?(x-prev)&15:x);prev=x;}
  }
  const stream=Buffer.alloc(Math.ceil(Math.max(0,(sequence.length-1)*4)/32)*4);
  let state=sequence.length?sequence.at(-1)*4:0;
  for(let i=sequence.length-2;i>=0;i--){
    stream[i>>>1]|=(state&15)<<((i&1)*4);
    state=sequence[i]*4+(state>>>4);
  }
  const f=Buffer.alloc(12), hdr=Buffer.alloc(8);
  for(let j=0;j<3;j++){
    let n=0;for(let k=0;k<5;k++)n|=4<<(k*6);
    if(j===1)n|=1<<30;
    f.writeUInt32LE(n,j*4);
  }
  hdr.writeUInt32LE(mode|1<<4|2<<18,0);
  hdr.writeUInt32LE(state|(stream.length/4)<<6|2<<19,4);
  return Buffer.concat([hdr,hasLo?f:Buffer.alloc(0),hasSym?f:Buffer.alloc(0),
    stream,hasSym?Buffer.alloc(0):expected,hasLo?Buffer.alloc(0):lo]);
}
for(let mode=1;mode<=6;mode++){
  const b=fixture(mode);
  assert.deepEqual(Buffer.from(decodeSmolGba(b,0,4)),expected,'mode '+mode);
  assert.equal(decodeSmolGba(b.subarray(0,-1),0,4),null,'truncated mode '+mode);
  assert.equal(decodeSmolGba(b,0,3),null,'budget mode '+mode);
}
const bad=fixture(1);bad[12]=2;bad[13]=9;
assert.equal(decodeSmolGba(bad,0,4),null);
const badTable=fixture(6);badTable[8]^=1;
assert.equal(decodeSmolGba(badTable,0,4),null);
console.log('SMOL image modes 1–6, delta entropy, omitted terminal state and strict bounds passed');
