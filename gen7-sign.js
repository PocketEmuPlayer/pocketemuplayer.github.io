/* Gen VII save signature implementation. Algorithm reference: PKHeX MemeCrypto, GPL-3.0, https://github.com/kwsch/PKHeX . */
(()=>{'use strict';
 const der=fromHex('307c300d06092a864886f70d0101010500036b003068026100b61e192091f90a8f76a6eaaa9a3ce58c863f39ae253f037816f5975854e07a9a456601e7c94c29759fe155c064eddfa111443f81ef1a428cf6cd32f9dac9d48e94cfb3f690120e8e6b9111addaf11e7c96208c37c0143ff2bf3d7e831141a9730203010001'), exponent=BigInt('0x00775455668fff3cba3026c2d0b26b8085895958341157aeb03b6b0495ee57803e2186eb6cb2eb62a71df18a3c9c6579077670961b3a6102dabe5a194ab58c3250aed597fc78978a326db1d7b28dcccb2a3e014edbd397ad33b8f28cd525054251'), modulus=BigInt('0xb61e192091f90a8f76a6eaaa9a3ce58c863f39ae253f037816f5975854e07a9a456601e7c94c29759fe155c064eddfa111443f81ef1a428cf6cd32f9dac9d48e94cfb3f690120e8e6b9111addaf11e7c96208c37c0143ff2bf3d7e831141a973');
 function fromHex(hex){return Uint8Array.from(hex.match(/../g),x=>parseInt(x,16))}
 const concat=(...arrays)=>{const o=new Uint8Array(arrays.reduce((n,a)=>n+a.length,0));let p=0;for(const a of arrays){o.set(a,p);p+=a.length}return o},xor=(a,b)=>Uint8Array.from(a,(v,i)=>v^b[i]);
 async function digest(algorithm,data){return new Uint8Array(await crypto.subtle.digest(algorithm,data))}
 function modpow(base,pow,mod){let result=1n;while(pow){if(pow&1n)result=result*base%mod;base=base*base%mod;pow>>=1n}return result}
 async function sign(input){
  if(!globalThis.crypto?.subtle)throw Error('Save signing requires Web Crypto in a secure browser context.');const out=new Uint8Array(input).slice(),ultra=out.length===0x6cc00;if(!ultra&&out.length!==0x6be00)throw Error('Unsupported Generation VII save size.');
  const table=out.subarray(out.length-0x200,out.length-0x200+(ultra?0x150:0x140)),start=(ultra?0x6c000:0x6ba00)+0x100,sig=new Uint8Array(128);sig.set(await digest('SHA-256',table),0);sig.set((await digest('SHA-1',sig.subarray(0,120))).subarray(0,8),120);
  const aesKey=(await digest('SHA-1',concat(der,sig.subarray(0,32)))).subarray(0,16),key=await crypto.subtle.importKey('raw',aesKey,{name:'AES-CBC'},false,['encrypt']);
  async function encrypt(block){return new Uint8Array(await crypto.subtle.encrypt({name:'AES-CBC',iv:new Uint8Array(16)},key,block)).subarray(0,16)}
  let blocks=[],prev=new Uint8Array(16);for(let i=0;i<6;i++){prev=await encrypt(xor(sig.subarray(32+16*i,48+16*i),prev));blocks.push(prev)}const t=xor(blocks[5],blocks[0]),mask=new Uint8Array(16);for(let i=0;i<16;i++)mask[i]=((t[i]<<1)&255)|(i<15?t[i+1]>>>7:0);if(t[0]&128)mask[15]^=0x87;blocks=blocks.map(b=>xor(b,mask));prev=new Uint8Array(16);for(let i=5;i>=0;i--){const next=blocks[i];blocks[i]=xor(await encrypt(next),prev);prev=next}const raw=concat(...blocks);raw[0]&=127;const value=BigInt('0x'+Array.from(raw,x=>x.toString(16).padStart(2,'0')).join('')),signed=modpow(value,exponent,modulus).toString(16).padStart(192,'0');if(modpow(BigInt('0x'+signed),65537n,modulus)!==value)throw Error('The new save signature failed its check, so the save was not changed.');sig.set(fromHex(signed),32);out.set(sig,start);return out;
 }
 /* Known-answer check against the player's own save: signing their unchanged original must reproduce the
    signature the game wrote. If it doesn't, our signing doesn't match the game and writing is refused. */
 async function selfTest(original){const o=new Uint8Array(original),ultra=o.length===0x6cc00;if(!ultra&&o.length!==0x6be00)throw Error('Unsupported Generation VII save size.');const start=(ultra?0x6c000:0x6ba00)+0x100,re=await sign(o);for(let i=start;i<start+128;i++)if(re[i]!==o[i])throw Error("This save's signature could not be reproduced, so writing to it is blocked to keep the save safe.");return true}
 globalThis.Gen7Sign=Object.freeze({sign,selfTest});
})();
