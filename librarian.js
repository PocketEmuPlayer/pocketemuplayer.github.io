/* Library orchestration. Original archives are immutable; outputs are new snapshots. */

(() => {

 'use strict';

 const H=TransferHub, DB=TransferHubDB;

 const clone=x=>structuredClone(x), now=()=>new Date().toISOString();
 /* Species Unbound doesn't have (e.g. Burmy, Snivy) used to show as "National #412" with a missing sprite in Transfer Hub (what-if A6); use the full national name list from card-names.js. */
 /* Browser storage refusals (private window, blocked site data, full disk) used to reach the page as "blocked" or "The quota has been exceeded." (what-if E3). */
 const plainError=e=>{const n=e&&e.name,m=String(e&&e.message||e||'');if(n==='QuotaExceededError'||/quota/i.test(m))return 'This browser has no room left to store saves for this site. Remove saves you no longer need from Transfer Hub (or export a library backup and clear it), then try again.';if(['SecurityError','InvalidStateError','UnknownError','NotAllowedError'].includes(n)||/IndexedDB is unavailable/i.test(m))return 'Transfer Hub needs this browser’s storage, and it is turned off here (a private window, or site data blocked in the browser settings). Load Save and Card Import still work.';return m};
 const nationalName=n=>(globalThis.CardNames&&CardNames.species&&CardNames.species[n])||`National #${n}`;

 /* A reviewed plan keeps its transfer date: re-checking it after midnight UTC must rebuild the same plan. */
 let planDateOverride=null;
 const planToday=()=>planDateOverride?new Date(Date.UTC(planDateOverride[0],planDateOverride[1]-1,planDateOverride[2])):new Date();
 const withPlanDate=async(plan,fn)=>{const prev=planDateOverride;planDateOverride=Array.isArray(plan?.transferDate)?plan.transferDate:null;try{return await fn()}finally{planDateOverride=prev}};

 const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);

 const buffer=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);

 const fail=message=>{throw new Error(message)};

 const safeName=n=>String(n||'save.sav').split(/[\\/]/).pop().slice(0,200);

 const identity=r=>r.individualKey||HubCanonical.identityKey(H.upgradeRecord(clone(r)));

 const digest=async bytes=>{

  if(!globalThis.crypto?.subtle)fail('Secure browser storage requires HTTPS or localhost.');

  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');

 };

 const storage={

  all:store=>DB.all(store), get:(store,id)=>DB.get(store,id),

  async removeArchive(id,recordIds){

   const db=await DB.open();return new Promise((resolve,reject)=>{const tx=db.transaction(['archives','pokemon'],'readwrite');tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(tx.error||new Error('Archive removal failed.'));try{tx.objectStore('archives').delete(id);for(const rid of recordIds)tx.objectStore('pokemon').delete(rid)}catch(e){tx.abort();reject(e)}});

  },

  async commit(archives,records,removeRecords=[]){

   const db=await DB.open();

   return new Promise((resolve,reject)=>{

    const tx=db.transaction(['archives','pokemon'],'readwrite');

    tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(tx.error||new Error('Library transaction failed; no partial import was saved.'));

    try{for(const id of removeRecords)tx.objectStore('pokemon').delete(id);for(const a of archives)tx.objectStore('archives').put(a);for(const r of records)tx.objectStore('pokemon').put(r)}catch(e){tx.abort();reject(e)}

   });

  }

 };

 const L={

  version:'2026.10.08-library-1',store:storage,busy:false,ready:false,error:'',view:'intake',archives:[],records:[],

  selected:new Set(),destinations:new Set(),drafts:new Map(),plans:[],results:[],intakeResults:[],query:'',sourceFilter:'',page:0,allowClones:false,keepLevels:false,bdspDonorId:'',

  async refresh(){

   const [archives,records]=await Promise.all([this.store.all('archives'),this.store.all('pokemon')]);

   this.archives=archives.map(({bytes,...a})=>({...a,hasBytes:!!bytes})).sort((a,b)=>String(b.importedAt).localeCompare(String(a.importedAt)));

   this.records=records.map(r=>H.upgradeRecord(r)).sort((a,b)=>String(b.importedAt).localeCompare(String(a.importedAt)));

   const ids=new Set(this.records.map(r=>r.id));this.selected=new Set([...this.selected].filter(id=>ids.has(id)));

   this.destinations=new Set([...this.destinations].filter(id=>this.archives.some(a=>a.id===id)));

   this.ready=true;

  },

  invalidate(){this.plans=[];this.error=''},
  /* Levels follow the destination's progress (save-progress.js): a Pokémon above the highest level in the party (the PC if the party is empty, Lv.5 for a new game) arrives at that level, never below its species' lowest level in that game. "Keep original levels" (keepLevels) turns this off for a build. */
  progressFor(a,bytes){if(!globalThis.SaveProgress)fail('The level module (save-progress.js) has not loaded. Reload the page and try again.');const p=SaveProgress.of(bytes,a.name,a.profile);if(!p)fail('Your progress in this save could not be read, so levels could not be matched to it.');return {level:p.level,from:p.from}},
  levelRow(gen,m,progress,floor){/* floor: original met level before a cross-generation conversion (SaveProgress.metFloor) */const p=SaveProgress.plan(gen,m,progress.level,floor);/* met: the floor too, so the review says "the level it was met at" for a Groudon held at Lv.45 after Pal Park, not "the lowest level it can have" */return p?{from:p.from,to:p.to,met:Math.max(p.metMoves?0:p.met,Number(floor)||0),capped:!this.keepLevels&&p.to<p.from}:null},
  async levelOutput(plan,accepted,report,hash,game){const above=accepted.filter(r=>r.levels&&r.levels.to<r.levels.from);report.levels={progress:plan.progress,keptOriginal:!!plan.keepLevels,changed:above.map(r=>({id:r.id,name:r.name,from:r.levels.from,to:plan.keepLevels?r.levels.from:r.levels.to}))};if(plan.keepLevels&&above.length)await SaveProgress.recordBoosted(hash,game,above.length)},

  async init(){try{await this.refresh()}catch(e){this.error=plainError(e);this.ready=true}this.render()},

  render(){if(typeof document!=='undefined'&&current==='converter')UI.render()},

  async action(fn){if(this.busy)return;this.busy=true;this.error='';this.render();try{return await fn()}catch(e){this.error=plainError(e);return null}finally{this.busy=false;this.render()}},

  async intake(files,profile='auto'){

   if(files.length>200)fail('Choose at most 200 files per intake.');

   if(profile!=='auto'&&profile!=='unknown'&&!H.profile(profile))fail('Choose a supported adapter or Archive only.');

   this.invalidate();this.intakeResults=[];

   for(const file of files){

    try{

     const name=safeName(file.name);

     if(!/\.(sav|srm|sa1|sps|bin|dsv|gci|dat)$/i.test(name)&&!/^[^.]+$/.test(name))fail('Choose an in-game save file, not a ROM or emulator state.');

     if((/\.(dsv|gci|dat)$/i.test(name)||/^[^.]+$/.test(name))&&profile!=='auto'&&profile!=='unknown')fail('This container can only be archived until an adapter supports it.');

     if(file.size<1||file.size>64*1024*1024)fail('Save must be between 1 byte and 64 MiB.');

     const bytes=new Uint8Array(await file.arrayBuffer()),hash=await digest(bytes);let id=`save:${hash}`,swsh=null,sv=null,pla=null;if(profile==='auto'&&globalThis.Gen8aInspect&&bytes.length>=0x120000&&bytes.length<=0x150000){try{pla=await Gen8aInspect.parse(bytes)}catch{}}if(profile==='auto'&&globalThis.Gen8Inspect&&bytes.length>=0x160000&&bytes.length<=0x200000){try{swsh=await Gen8Inspect.parse(bytes)}catch{}}if(profile==='auto'&&globalThis.Gen9Inspect&&bytes.length>=0x300000&&bytes.length<=0x500000){try{sv=await Gen9Inspect.parse(bytes)}catch{}}

     const all=await this.store.all('archives');

     let existing=all.find(a=>a.contentHash===hash||a.id===id);

     if(!existing)for(const a of all){if(a.bytes&&a.size===bytes.length&&same(new Uint8Array(a.bytes),bytes)){existing=a;break}}

     if(existing){if(existing.status==='stored-only'&&profile==='auto'&&(globalThis.Gen1Inspect?.profile(bytes)||globalThis.Gen2Inspect?.profile(bytes)||globalThis.Gen4Inspect?.profile(bytes)||globalThis.Gen5Inspect?.profile(bytes)||globalThis.Gen6Inspect?.profile(bytes)||globalThis.Gen7bInspect?.profile(bytes)||globalThis.Gen8bInspect?.profile(bytes)||swsh||sv||pla))id=existing.id;else{this.intakeResults.push({name,status:'Already collected',id:existing.id});continue}}

     if(profile==='auto'&&pla){
      const st=pla,stamp=now(),nameOf=n=>Gen8aInspect.name(n);let available=0;try{available=Gen8aCopy.availableSlots(st).length}catch{}const a={id,name,contentHash:hash,size:bytes.length,bytes:buffer(bytes),profile:'pla',profileName:'Pokémon Legends: Arceus',importedAt:stamp,status:'readable',readStatus:'readable',writeSafety:'read-only',readOnly:true,adapterConfirmed:false,detectionMode:'pla-sha256-blocks',party:st.party.length,pc:st.boxes.flat().filter(Boolean).length,empty:available,error:st.invalidRecords.length?`${st.invalidRecords.length} Pokémon records failed validation and were not collected.`:''};const records=[];const add=(m,source,box,slot)=>{m.species=nameOf(m.nationalId);const r=H.canonicalFrom(m,a,source,box,slot);r.level=null;r.gen8Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};st.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));st.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));await this.store.commit([a],records);this.intakeResults.push({name,id,status:`Inspected ${records.length} Pokémon (Legends: Arceus experimental copy)`,count:records.length});continue;
     }

     if(profile==='auto'&&sv){
      const st=sv,stamp=now(),nameOf=n=>{const ub=ConverterSpeciesMap.toUnbound(n);return ub?UnboundData.species(ub):nationalName(n)};let available=0;try{available=Gen9Copy.availableSlots(st).length}catch{}const a={id,name,contentHash:hash,size:bytes.length,bytes:buffer(bytes),profile:'sv',profileName:'Pokémon Scarlet / Violet',importedAt:stamp,status:'readable',readStatus:'readable',writeSafety:'read-only',readOnly:true,adapterConfirmed:false,detectionMode:'sv-sha256-blocks',party:st.party.length,pc:st.boxes.flat().filter(Boolean).length,empty:available,error:st.invalidRecords.length?`${st.invalidRecords.length} Pokémon records failed validation and were not collected.`:''};const records=[];const add=(m,source,box,slot)=>{m.species=nameOf(m.nationalId);const r=H.canonicalFrom(m,a,source,box,slot);r.level=null;r.gen9Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};st.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));st.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));await this.store.commit([a],records);this.intakeResults.push({name,id,status:`Inspected ${records.length} Pokémon (Scarlet / Violet read-only)`,count:records.length});continue;
     }

     if(profile==='auto'&&swsh){
      const st=swsh,stamp=now(),nameOf=n=>{const ub=ConverterSpeciesMap.toUnbound(n);return ub?UnboundData.species(ub):nationalName(n)};let available=0;try{available=Gen8Copy.availableSlots(st).length}catch{}const a={id,name,contentHash:hash,size:bytes.length,bytes:buffer(bytes),profile:'swsh',profileName:'Pokémon Sword / Shield',importedAt:stamp,status:'readable',readStatus:'readable',writeSafety:'read-only',readOnly:true,adapterConfirmed:false,detectionMode:'swsh-sha256-blocks',party:st.party.length,pc:st.boxes.flat().filter(Boolean).length,empty:available,error:st.invalidRecords.length?`${st.invalidRecords.length} Pokémon records failed validation and were not collected.`:''};const records=[];const add=(m,source,box,slot)=>{m.species=nameOf(m.nationalId);const r=H.canonicalFrom(m,a,source,box,slot);r.level=null;r.gen8Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};st.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));st.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));await this.store.commit([a],records);this.intakeResults.push({name,id,status:`Inspected ${records.length} Pokémon (Sword / Shield read-only)`,count:records.length});continue;
     }

     if(profile==='auto'&&globalThis.Gen8bInspect?.profile(bytes)){

      const st=Gen8bInspect.parse(bytes),stamp=now(),nameOf=n=>{const ub=ConverterSpeciesMap.toUnbound(n);return ub?UnboundData.species(ub):nationalName(n)};let available=0;try{available=Gen8bCopy.availableSlots(bytes).length}catch{}

      const a={id,name,contentHash:hash,size:bytes.length,bytes:buffer(bytes),profile:'bdsp',profileName:'Pokémon Brilliant Diamond / Shining Pearl',importedAt:stamp,status:'readable',readStatus:'readable',writeSafety:'read-only',readOnly:true,adapterConfirmed:false,detectionMode:'bdsp-md5',party:st.party.length,pc:st.boxes.flat().filter(Boolean).length,empty:available,error:st.invalidRecords.length?`${st.invalidRecords.length} Pokémon records failed validation and were not collected.`:''};

      const records=[];const add=(m,source,box,slot)=>{m.species=nameOf(m.nationalId);const r=H.canonicalFrom(m,a,source,box,slot);r.level=null;r.gen8Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};st.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));st.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));await this.store.commit([a],records);this.intakeResults.push({name,id,status:`Inspected ${records.length} Pokémon (experimental BDSP copy)`,count:records.length});continue;

     }

     if(profile==='auto'&&globalThis.Gen7bInspect?.profile(bytes)){

      const st=Gen7bInspect.parse(bytes),stamp=now(),nameOf=n=>{const ub=ConverterSpeciesMap.toUnbound(n);return ub?UnboundData.species(ub):nationalName(n)};

      const a={id,name,contentHash:hash,size:bytes.length,bytes:buffer(bytes),profile:st.profile,profileName:'Pokémon Let’s Go Pikachu / Eevee',importedAt:stamp,status:'readable',readStatus:'readable',writeSafety:'read-only',readOnly:true,adapterConfirmed:false,detectionMode:'lets-go-collection-checksums',party:st.party.length,pc:st.boxes.flat().filter(Boolean).length,empty:st.empty,error:[...st.warnings,...(st.invalidRecords.length?[`${st.invalidRecords.length} Pokémon records failed validation and were not collected.`]:[])].join(' ')};

      const records=[];const add=(m,source,box,slot)=>{m.species=nameOf(m.nationalId);const r=H.canonicalFrom(m,a,source,box,slot);r.level=null;r.happiness=null;r.gen7Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};st.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));st.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));await this.store.commit([a],records);this.intakeResults.push({name,id,status:`Inspected ${records.length} Pokémon (experimental Let’s Go copy)`,count:records.length});continue;

     }

     if(profile==='auto'&&globalThis.Gen6Inspect?.profile(bytes)){

      const st=Gen6Inspect.parse(bytes),stamp=now(),nameOf=n=>{const ub=ConverterSpeciesMap.toUnbound(n);return ub?UnboundData.species(ub):nationalName(n)};

      const a={id,name,contentHash:hash,size:bytes.length,bytes:buffer(bytes),profile:st.profile,profileName:({xy:'Pokémon X / Y',oras:'Pokémon Omega Ruby / Alpha Sapphire',sm:'Pokémon Sun / Moon',usum:'Pokémon Ultra Sun / Ultra Moon'})[st.profile],importedAt:stamp,status:'readable',readStatus:'readable',writeSafety:'read-only',readOnly:true,adapterConfirmed:false,detectionMode:'3ds-footer',party:st.party.length,pc:st.boxes.flat().filter(Boolean).length,empty:st.boxes.flat().filter(x=>!x).length,error:st.invalidRecords.length?`${st.invalidRecords.length} Pokémon records failed validation and were not collected.`:''};

      const records=[];const add=(m,source,box,slot)=>{m.species=nameOf(m.nationalId);const r=H.canonicalFrom(m,a,source,box,slot);r.level=null;r.happiness=null;r.gen6Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};st.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));st.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));await this.store.commit([a],records);this.intakeResults.push({name,id,status:`Inspected ${records.length} Pokémon (${['xy','oras'].includes(st.profile)?'experimental Generation VI copy':'experimental Generation VII copy'})`,count:records.length});continue;

     }

     if(profile==='auto'&&globalThis.Gen1Inspect?.profile(bytes)){

      const st=Gen1Inspect.parse(bytes),stamp=now(),nameOf=n=>{const ub=ConverterSpeciesMap.toUnbound(n);return ub?UnboundData.species(ub):nationalName(n)};

      const a={id,name,contentHash:hash,size:bytes.length,bytes:buffer(bytes),profile:st.profile,profileName:`Pokémon Red / Blue / Yellow · ${st.language}`,importedAt:stamp,status:'readable',readStatus:'readable',writeSafety:'read-only',readOnly:true,adapterConfirmed:false,detectionMode:'gen1-checksum',party:st.party.length,pc:st.boxes.flat().filter(Boolean).length,empty:Gen1Inspect.capacity(st),error:[...st.warnings,...st.invalidRecords].join(' ')};

      const records=[];const add=(m,source,box,slot)=>{m.species=nameOf(m.nationalId);const r=H.canonicalFrom(m,a,source,box,slot);r.level=m.level;r.pid=null;r.natureId=null;r.nature='';r.shiny=null;r.abilityIndex=null;r.itemId=null;r.ballId=null;r.happiness=null;r.ivs={};r.evs={};r.gen1={dvs:m.dvs,statExperience:m.statExperience,trainerName:m.otName,language:st.language};r.individualKey=`legacy-observation:${r.id}`;r.readOnly=true;records.push(r)};st.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));st.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));await this.store.commit([a],records);this.intakeResults.push({name,id,status:`Inspected ${records.length} Pokémon (experimental Generation I copy)`,count:records.length});continue;

     }

     if(profile==='auto'&&globalThis.Gen2Inspect?.profile(bytes)){

      const st=Gen2Inspect.parse(bytes),stamp=now(),nameOf=n=>{const ub=ConverterSpeciesMap.toUnbound(n);return ub?UnboundData.species(ub):nationalName(n)};

      const a={id,name,contentHash:hash,size:bytes.length,bytes:buffer(bytes),profile:st.profile,profileName:`Pokémon ${st.profileName}`,importedAt:stamp,status:'readable',readStatus:'readable',writeSafety:'read-only',readOnly:true,adapterConfirmed:false,detectionMode:'gen2-checksum',party:st.party.length,pc:st.boxes.flat().filter(Boolean).length,empty:st.boxes.flat().filter(x=>!x).length,error:[...st.warnings,...st.invalidRecords].join(' ')};

      const records=[];const add=(m,source,box,slot)=>{m.species=nameOf(m.nationalId);const r=H.canonicalFrom(m,a,source,box,slot);r.level=m.level;r.pid=null;r.natureId=null;r.nature='';r.shiny=m.shiny;r.abilityIndex=null;r.itemId=null;r.ballId=null;r.happiness=m.friendship;r.ivs={};r.evs={};r.isEgg=m.isEgg;r.gen2={dvs:m.dvs,statExperience:m.statExperience,trainerName:m.otName,heldItemId:m.itemId,pokerus:m.pokerus};r.individualKey=`legacy-observation:${r.id}`;r.readOnly=true;records.push(r)};st.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));st.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));await this.store.commit([a],records);this.intakeResults.push({name,id,status:`Inspected ${records.length} Pokémon (experimental Generation II copy)`,count:records.length});continue;

     }

     if(profile==='auto'&&globalThis.Gen4Inspect?.profile(bytes)){

      const st=Gen4Inspect.parse(bytes),stamp=now(),nameOf=n=>{const ub=ConverterSpeciesMap.toUnbound(n);return ub?UnboundData.species(ub):nationalName(n)};

      const a={id,name,contentHash:hash,size:bytes.length,bytes:buffer(bytes),profile:st.profile,profileName:({dp:'Pokémon Diamond / Pearl',pt:'Pokémon Platinum',hgss:'Pokémon HeartGold / SoulSilver'})[st.profile],importedAt:stamp,status:'readable',readStatus:'readable',writeSafety:'read-only',readOnly:true,adapterConfirmed:false,detectionMode:'gen4-blocks',party:st.party.length,pc:st.boxes.flat().filter(Boolean).length,empty:st.boxes.flat().filter(x=>!x).length,error:[...st.warnings,...(st.invalidRecords.length?[`${st.invalidRecords.length} Pokémon records failed checksum validation and were not collected.`]:[])].join(' ')};

      const records=[];const add=(m,source,box,slot)=>{m.species=nameOf(m.nationalId);const r=H.canonicalFrom(m,a,source,box,slot);r.level=null;r.gen4Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};st.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));st.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));await this.store.commit([a],records);this.intakeResults.push({name,id,status:`Inspected ${records.length} Pokémon (experimental Generation IV copy)`,count:records.length});continue;

     }

     // The Generation V inspector is strictly read-only and separate from writer adapters.

     if(profile==='auto'&&globalThis.Gen5Inspect?.profile(bytes)){

      const st=Gen5Inspect.parse(bytes),stamp=now(),nameOf=n=>{const ub=ConverterSpeciesMap.toUnbound(n);return ub?UnboundData.species(ub):nationalName(n)};

      const a={id,name,contentHash:hash,size:bytes.length,bytes:buffer(bytes),profile:st.profile,profileName:st.profile==='bw'?'Pokémon Black / White':'Pokémon Black 2 / White 2',importedAt:stamp,status:'readable',readStatus:'readable',writeSafety:'read-only',readOnly:true,adapterConfirmed:false,detectionMode:'gen5-footer',party:st.party.length,pc:st.boxes.flat().filter(Boolean).length,empty:st.boxes.flat().filter(x=>!x).length,error:[...st.warnings,...(st.invalidRecords.length?[`${st.invalidRecords.length} Pokémon records failed checksum validation and were not collected.`]:[])].join(' ')};

      const records=[];const add=(m,source,box,slot)=>{m.species=nameOf(m.nationalId);const r=H.canonicalFrom(m,a,source,box,slot);r.level=null;r.gen5Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};

      st.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));st.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));

      await this.store.commit([a],records);this.intakeResults.push({name,id,status:`Inspected ${records.length} Pokémon (experimental Generation V copy)`,count:records.length});continue;

     }

     const archiveOnly=profile==='unknown'||/^[^.]+$/.test(name)||/\.(dsv|gci|dat)$/i.test(name)||bytes.length>8*1024*1024;

     const det=archiveOnly?{profile:'unknown',decoded:null,candidates:[],mode:'archive-only'}:H.detectProfile(bytes,name,profile);

     // Filename/structure hints never authorize a writer. Confirm the exact game explicitly.

     const confirmed=profile!=='auto'&&profile!=='unknown'&&!!det.decoded;

     const readable=!!det.decoded,stamp=now();

     const a={id,name,contentHash:hash,size:bytes.length,bytes:buffer(bytes),profile:det.profile||'unknown',profileName:H.profileName(det.profile||'unknown'),importedAt:stamp,status:readable?'readable':'stored-only',readStatus:readable?(confirmed?'readable':'readable-ambiguous'):'stored-only',writeSafety:confirmed?'test':'read-only',adapterConfirmed:confirmed,detectionMode:det.mode,detectionCandidates:det.candidates||[],error:det.error||'',party:det.decoded?.party||0,pc:det.decoded?.pc||0,empty:readable?H.emptyCount(det.decoded,det.profile):0};

     const records=readable?H.recordsFromDecoded(det.decoded,a):[];

     await this.store.commit([a],records);

     this.intakeResults.push({name,id,status:confirmed?`Collected ${records.length} Pokémon` :readable?`Read ${records.length}; confirm game`:'Archived only',count:records.length});

    }catch(e){this.intakeResults.push({name:safeName(file.name),status:'Failed',error:plainError(e)})}

    this.render();

   }

   await this.refresh();this.view='intake';return this.intakeResults;

  },

  async removeArchive(id){

   const archive=await this.store.get('archives',id);if(!archive)fail('Archive no longer exists.');

   const records=(await this.store.all('pokemon')).filter(r=>r.archiveId===id);

   if(!this.store.removeArchive)fail('Archive removal is unavailable.');

   await this.store.removeArchive(id,records.map(r=>r.id));this.invalidate();await this.refresh();return records.length;

  },

  async confirmAdapter(id,profile){

   if(!H.profile(profile))fail('Choose the exact supported game.');

   const a=await this.store.get('archives',id);if(!a?.bytes)fail('Re-import the original save; archived bytes are missing.');

   const decoded=FullTreeConverter.decode(new Uint8Array(a.bytes),profile,a.name);

   const updated={...a,profile,profileName:H.profileName(profile),status:'readable',readStatus:'readable',writeSafety:'test',adapterConfirmed:true,adapterConfirmedAt:now(),party:decoded.party,pc:decoded.pc,empty:H.emptyCount(decoded,profile),error:(()=>{try{return SaveSniff.gen3Check(new Uint8Array(a.bytes)).note||''}catch{return ''}})()};/* keep the 'newest copy damaged' note after confirming the game (what-if A8) */

   const old=(await this.store.all('pokemon')).filter(r=>r.archiveId===id),oldById=new Map(old.map(r=>[r.id,r]));

   const records=H.recordsFromDecoded(decoded,updated).map(r=>{const prev=oldById.get(r.id);return prev&&a.profile===profile?{...r,history:prev.history||[],representations:prev.representations||r.representations}:r});

   await this.store.commit([updated],records,old.map(r=>r.id));this.invalidate();await this.refresh();

  },

  async setVCGame(id,version){

   const a=await this.store.get('archives',id);if(!a?.bytes)fail('Re-import the original save first.');const p=String(a.profile),v=Number(version),allowed=p.startsWith('gen1-')?(p.endsWith('-jp')?[35,36,37,38]:[35,36,38]):p.startsWith('gen2-c-')?[41]:p.startsWith('gen2-gs-')?[39,40]:[];if(!allowed.includes(v))fail('Choose a game matching the save format.');await this.store.commit([{...a,vcSourceVersion:v}],[]);this.invalidate();await this.refresh();

  },

  confirmed(a){return !!a?.adapterConfirmed&&a.status==='readable'&&a.hasBytes!==false},

  filtered(){const q=this.query.trim().toLowerCase();return this.records.filter(r=>(!this.sourceFilter||r.archiveId===this.sourceFilter)&&(!q||[r.nickname,r.species,r.sourceSave,r.sourceGame,String(r.nationalId)].some(x=>String(x||'').toLowerCase().includes(q))))},

  toggle(id){if(this.busy)return;this.selected.has(id)?this.selected.delete(id):this.selected.add(id);this.invalidate();this.render()},

  selectVisible(){if(this.busy)return;for(const r of this.filtered())this.selected.add(r.id);this.invalidate();this.render()},

  clearSelection(){if(this.busy)return;this.selected.clear();this.drafts.clear();this.invalidate();this.render()},

  chooseDestination(id){if(this.busy)return;this.destinations.has(id)?this.destinations.delete(id):this.destinations.add(id);this.invalidate();this.render()},

  setDraft(id,values){

   const r=this.records.find(x=>x.id===id);if(!r)fail('Library record no longer exists.');

   const d={};

   if(values.nickname!==undefined&&values.nickname!==''){

    const n=String(values.nickname);if(n.length>10||TextCodec.decode(TextCodec.encode(n,10))!==n)fail('Nickname must fit 10 characters supported by the game.');d.nickname=n;

   }

   for(const [key,min,max] of [['level',1,100],['happiness',0,255]])if(values[key]!==undefined&&values[key]!==''){

    const n=Number(values[key]);if(!Number.isInteger(n)||n<min||n>max)fail(`${key} must be an integer from ${min} to ${max}.`);d[key]=n;

   }

   if(values.shiny==='yes')d.shiny=true;else if(values.shiny==='no')d.shiny=false;

   this.drafts.set(id,d);this.invalidate();

  },

  applyDraft(r,target){

   const out=clone(r),d=this.drafts.get(r.id)||{};Object.assign(out,d);

   if(d.level!==undefined){const sp=target==='unbound'?(Number(r.unboundSpeciesId)||ConverterSpeciesMap.toUnbound(r.nationalId)):Gen3Compat.nationalToInternal(r.nationalId);out.exp=UnboundData.exp(target==='unbound'?UnboundData.growthRate(sp):Gen3Classic.growth(r.nationalId),d.level)}

   return out;

  },

  async prepare(destinationId,recordIds=[...this.selected]){

   const candidate=await this.store.get('archives',destinationId);if(candidate?.profile==='pla')return this.prepareGen8a(candidate,recordIds);if(candidate?.profile==='sv')return this.prepareGen9(candidate,recordIds);if(candidate?.profile==='swsh')return this.prepareGen8(candidate,recordIds);if(candidate?.profile==='bdsp')return this.prepareGen8b(candidate,recordIds);if(candidate?.profile==='lgpe')return this.prepareGen7b(candidate,recordIds);if(candidate&&String(candidate.profile).startsWith('gen1-'))return this.prepareGen1(candidate,recordIds);if(candidate&&String(candidate.profile).startsWith('gen2-'))return this.prepareGen2(candidate,recordIds);if(candidate&&['dp','pt','hgss'].includes(candidate.profile))return this.prepareGen4(candidate,recordIds);if(candidate&&['bw','b2w2'].includes(candidate.profile))return this.prepareGen5(candidate,recordIds);if(candidate&&['xy','oras'].includes(candidate.profile))return this.prepareGen6(candidate,recordIds);if(candidate&&['sm','usum'].includes(candidate.profile))return this.prepareGen7(candidate,recordIds);

   const a=candidate;if(!this.confirmed(a)||!a.bytes)fail('Confirm the destination game and import its save bytes first.');

   const bytes=new Uint8Array(a.bytes),before=FullTreeConverter.decode(bytes,a.profile,a.name);

   if(a.profile==='unbound'&&before.state.audit.fail)fail('Destination integrity checks failed.');
   const progress=this.progressFor(a,bytes);if(a.profile==="unbound"&&globalThis.UnboundLiveData)await UnboundLiveData.ensure();

   const targetRecords=H.recordsFromDecoded(before,a),targetKeys=new Set(targetRecords.map(identity)),used=new Set(),rows=[];

   const allRecords=await this.store.all('pokemon'),byId=new Map(allRecords.map(r=>[r.id,r]));

   const allArchives=await this.store.all('archives'),archiveById=new Map(allArchives.map(x=>[x.id,x]));

   for(const id of recordIds){

    const source=byId.get(id);if(!source)fail('A selected record was removed. Review the library again.');

    const sourceArchive=archiveById.get(source.archiveId),record=this.applyDraft(H.upgradeRecord(clone(source)),a.profile);

    const key=identity(source),isDuplicate=targetKeys.has(key)||used.has(key);

    const compat=H.compatibilityRecord.call({...H,destination:()=>a,cloneAllowed:new Set(this.allowClones?[id]:[])},record,a.profile);

    let reason=compat.reason||'';

    if(sourceArchive?.readOnly)reason='This source format is currently available for inspection only; transfer conversion is not implemented.';

    else if(!this.confirmed(sourceArchive))reason='Confirm the source game before transferring its data.';

    else if(isDuplicate&&!this.allowClones)reason='This Pokémon is already in the destination save or in your selection.';

    else if(!compat.ok)reason=compat.reason;

    else reason='';

    if(!reason)used.add(key);

    const mapped=clone(compat.mapped);mapped.libraryId=source.id;let lv=null;
    if(!reason&&!mapped.isEgg&&!mapped.isBadEgg){const nat=Number(mapped.nationalId)||0,from=Number(mapped.level),met=(Number(mapped.originInfo)||0)&0x7f,to=SaveProgress.cap(from,3,nat,progress.level,met);if(nat&&Number.isInteger(from)&&from>=1&&from<=100){lv={from,to,met,capped:!this.keepLevels&&to<from};if(lv.capped){const ub=a.profile==='unbound'?((mapped.sourceGame==='unbound'&&Number(mapped.unboundSpeciesId)&&UnboundData.baseStats(Number(mapped.unboundSpeciesId)))?Number(mapped.unboundSpeciesId):ConverterSpeciesMap.toUnbound(nat)):0;mapped.level=to;mapped.exp=SaveProgress.arrivalExp(3,nat,to,to===met,Object.values(mapped.evs||{}),ub)}}}

    // Keep move slots and their PP aligned. Existing Gen III writer compacts nonzero moves.

    if(a.profile!=='unbound'){

     const indexes=mapped.moves.map((m,i)=>m?i:-1).filter(i=>i>=0),moves=indexes.map(i=>mapped.moves[i]),pp=indexes.map(i=>record.movePp?.[i]||0);let ppUps=0;

     indexes.forEach((old,i)=>ppUps|=((Number(record.ppUps||0)>>(old*2))&3)<<(i*2));mapped.moves=moves;mapped.movePp=pp;mapped.ppUps=ppUps;

    }

    // Lowered level: replace moves it could not know yet at the new level (SaveProgress.fixMoves).
    if(lv&&lv.capped&&Array.isArray(mapped.moves)){if(a.profile!=='unbound'){const fx=SaveProgress.fixMoves(mapped.moves,SaveProgress.learnsetsFor(3,Number(mapped.nationalId)),lv.to);if(fx){const om=mapped.moves.slice(),op=(mapped.movePp||[]).slice(),ou=Number(mapped.ppUps)||0;let up=0;const nm=fx.moves.filter(Boolean);mapped.movePp=nm.map((mv,i)=>{const j=om.indexOf(mv);if(j>=0){up|=((ou>>(j*2))&3)<<(i*2);return op[j]||SaveProgress.ppOf(3,mv)}return SaveProgress.ppOf(3,mv)});mapped.moves=nm;mapped.ppUps=up;lv.movesFixed=fx.replaced}}
     else{const ub=Number(mapped.unboundSpeciesId)||ConverterSpeciesMap.toUnbound(Number(mapped.nationalId)),ls=globalThis.UnboundLiveData&&UnboundLiveData.learnset(ub);if(ls){const fx=SaveProgress.fixMoves(mapped.moves,[ls.events.map(e=>[e.level,e.moveId])],lv.to);if(fx){const keep=mapped.moves.length;mapped.moves=fx.moves.slice(0,Math.max(keep,fx.moves.filter(Boolean).length));lv.movesFixed=fx.replaced}}}}
    rows.push({id:source.id,sourceArchiveId:source.archiveId,sourceGame:source.sourceGame,name:source.nickname,species:source.species,ok:!reason,reason,changed:compat.changed,normalizations:sourceArchive?.readOnly?[]:[...compat.badMoves.map(x=>x.reason),...(compat.itemLost?[compat.item.reason]:[]),...(compat.abilityChanged?['Ability slot changes for this destination.']:[])],levels:lv,alterations:clone(this.drafts.get(id)||{}),mapped,sourceFingerprint:JSON.stringify(source)});

   }

   const eligible=rows.filter(r=>r.ok),capacity=H.emptyCount(before,a.profile);

   const problem=!eligible.length?'No eligible Pokémon for this destination.':eligible.length>capacity?`Needs ${eligible.length} empty PC slots; this save has ${capacity}.`:'';

   return {destinationId:a.id,name:a.name,profile:a.profile,hash:await digest(bytes),rows,capacity,eligible:eligible.length,blocked:rows.length-eligible.length,problem,allowClones:this.allowClones,progress,keepLevels:this.keepLevels,recordIds,createdAt:now()};

  },

  async prepareGen5(a,recordIds){

   if(!a.bytes||!a.readOnly)fail('Re-import the Generation V destination before creating an output.');

   const bytes=new Uint8Array(a.bytes),dest=Gen5Inspect.parse(bytes),progress=this.progressFor(a,bytes);if(dest.profile!==a.profile)fail('Destination format changed.');if(dest.writeBlocked||dest.invalidRecords.length)fail((dest.warnings||[]).find(w=>/is damaged/.test(w))||'Destination copy is ambiguous or has invalid Pokémon records; generation is disabled.');

   const existing=new Set([...dest.party,...dest.boxes.flat().filter(Boolean)].map(x=>`${x.otid}:${x.pid}:${x.nationalId}`)),used=new Set(),rows=[],all=await this.store.all('pokemon'),byId=new Map(all.map(r=>[r.id,r])),archives=await this.store.all('archives'),byArchive=new Map(archives.map(x=>[x.id,x])),cache=new Map(),today=planToday(),transferDate=[today.getUTCFullYear(),today.getUTCMonth()+1,today.getUTCDate()];

   for(const id of recordIds){const r=byId.get(id);if(!r)fail('A selected record was removed. Review again.');const src=byArchive.get(r.archiveId),isGen4=['dp','pt','hgss'].includes(src?.profile),isGen3=['firered','leafgreen','ruby','sapphire','emerald'].includes(src?.profile);let reason='',hash='',normalizations=[],lv=null;const key=`${r.otid}:${r.pid}:${r.nationalId}`;

    if(!src?.bytes||(!isGen4&&!isGen3&&!['bw','b2w2'].includes(src.profile)))reason='Only supported Generation III, IV and V source saves are available.';

    else if(isGen3&&!this.confirmed(src))reason='Confirm the source game before transferring its data.';

    else if(!this.allowClones&&(existing.has(key)||used.has(key)))reason='This Pokémon is already in the destination save or in your selection.';

    else if(this.drafts.has(id)&&Object.keys(this.drafts.get(id)).length)reason='Clear staged alterations; Generation III–V transfers do not support alterations.';

    else{let info=cache.get(src.id);if(!info){const data=new Uint8Array(src.bytes);if(isGen3&&!Gen3Compat.scan(data,src.profile).success)fail('Generation III source save is invalid.');info={parsed:isGen3?Gen3Compat.parse(data,src.profile):isGen4?Gen4Inspect.parse(data):Gen5Inspect.parse(data),profile:isGen4?Gen4Inspect.profile(data):null,hash:await digest(data)};cache.set(src.id,info)}hash=info.hash;const mon=r.source==='party'?info.parsed.party.find(x=>x.slot===r.sourceSlot):info.parsed.boxes[r.sourceBox-1]?.[r.sourceSlot-1];if(info.parsed.writeBlocked||info.parsed.invalidRecords?.length||(isGen4&&(info.profile.general.ambiguous||info.profile.storage.ambiguous)))reason='Source copy is ambiguous or contains invalid Pokémon.';else if(!mon||mon.pid!==r.pid||mon.otid!==r.otid||mon.nationalId!==r.nationalId||!same(mon.raw,r.representations?.[src.profile]?.raw||[]))reason='Source record changed; re-import the save.';else if(isGen4||isGen3){reason=isGen3?Gen3To4.restriction(mon):Gen4To5.restriction(mon);if(reason&&isGen3)reason=reason.replace('to Generation IV','to Generation V');/* a Gen III egg bound for Gen V used to read "to Generation IV" */if(!reason){try{const intermediate=isGen3?Gen3To4.convert(mon,transferDate):mon;reason=Gen4To5.restriction(intermediate);if(reason)throw Error(reason);const converted=Gen4To5.convert(intermediate);reason=Gen5Inspect.compatibility(a.profile,a.profile,converted);lv=this.levelRow(5,converted,progress,SaveProgress.metFloor(isGen3?3:4,mon));normalizations=['Poké Transfer sets friendship to 70, restores PP and updates encounter data.'];if(isGen3)normalizations.unshift('Pal Park maps held items, removes incompatible HM moves and records the transfer date.');const removed=mon.moves.filter(x=>x&&!converted.moves.includes(x));if(removed.length)normalizations.push(`HM moves removed: ${removed.join(', ')}.`);if(mon.itemId!==converted.itemId)normalizations.push(`Held item mapped from ${mon.itemId} to ${converted.itemId||'none'}.`);if(!isGen3&&mon.form!==converted.form)normalizations.push(`Form changes from ${mon.form} to ${converted.form}.`);if(mon.nickname!==converted.nickname)normalizations.push(`Nickname changes from ${mon.nickname} to ${converted.nickname} under transfer encoding.`);const originalTrainer=isGen3?Gen3Classic.decode(mon.otNameRaw,mon.language):mon.otName;if(originalTrainer!==converted.otName)normalizations.push(`Trainer name changes from ${originalTrainer} to ${converted.otName} under transfer encoding.`)}catch(e){reason=e.message}}}else{reason=Gen5Inspect.compatibility(src.profile,a.profile,mon);lv=this.levelRow(5,mon,progress)}}

    if(!reason)used.add(key);rows.push({id:r.id,sourceArchiveId:r.archiveId,sourceProfile:src?.profile,sourceHash:hash,name:r.nickname,species:r.species,source:r.source,box:r.sourceBox,slot:r.sourceSlot,ok:!reason,reason,normalizations:reason?[]:normalizations,levels:reason?null:lv,alterations:{},fingerprint:JSON.stringify(Object.fromEntries(Object.entries(r).filter(([key])=>key!=='history'&&key!=='representations')))});

   }

   const eligible=rows.filter(r=>r.ok).length,capacity=dest.boxes.flat().filter(x=>!x).length,problem=!eligible?'No eligible Pokémon for this destination.':eligible>capacity?`Needs ${eligible} empty PC slots; this save has ${capacity}.`:'';

   return {destinationId:a.id,name:a.name,profile:a.profile,hash:await digest(bytes),rows,capacity,eligible,allowClones:this.allowClones,blocked:rows.length-eligible,problem,recordIds,transferDate,progress,keepLevels:this.keepLevels,gen5:true};

  },

  async generateGen5One(plan){

   const a=await this.store.get('archives',plan.destinationId),fresh=await withPlanDate(plan,()=>this.prepareGen5(a,plan.recordIds));if(JSON.stringify(fresh)!==JSON.stringify(plan))fail('The library or plan changed after review. Review again before creating files.');if(fresh.problem)fail(fresh.problem);

   const original=new Uint8Array(a.bytes),cache=new Map(),sources=[];for(const row of fresh.rows.filter(r=>r.ok)){let bytes=cache.get(row.sourceArchiveId);if(!bytes){const ar=await this.store.get('archives',row.sourceArchiveId);bytes=new Uint8Array(ar.bytes);cache.set(row.sourceArchiveId,bytes)}sources.push({bytes,sourceProfile:row.sourceProfile,transferDate:fresh.transferDate,location:row.source==='party'?{party:true,slot:row.slot}:{box:row.box,slot:row.slot}})}

   const result=Gen5Inspect.insertMultiple(sources,original,{allowClones:fresh.allowClones,levelCap:fresh.keepLevels?null:fresh.progress.level}),decoded=Gen5Inspect.parse(result.bytes),hash=await digest(result.bytes),id=`save:${hash}`,stamp=now(),filename=`${safeName(a.name).replace(/\.[^.]+$/,'')}_library_${a.profile}_${hash.slice(0,8)}.${decoded.container==='desmume'?'dsv':'sav'}`;

   const accepted=fresh.rows.filter(r=>r.ok),report={version:1,createdAt:stamp,destinationId:a.id,destinationProfile:a.profile,outputId:id,outputHash:hash,filename,inserted:result.inserted.map((x,i)=>({...x,libraryId:accepted[i].id,sourceArchiveId:accepted[i].sourceArchiveId,name:accepted[i].name,species:accepted[i].species})),skipped:fresh.rows.filter(r=>!r.ok).map(({id,name,reason})=>({id,name,reason})),changes:accepted.filter(x=>x.normalizations.length).map(x=>({id:x.id,name:x.name,normalizations:x.normalizations})),verification:'Generation V PC slots and checksums re-read successfully',worldState:'Only selected PC slots and their checksums changed.',emulatorValidated:false};

   await this.levelOutput(fresh,accepted,report,hash,a.profile);const prev=await this.store.get('archives',id);if(prev)return {id,filename:prev.name,report:prev.report||report,reused:true};

   const output={id,name:filename,contentHash:hash,profile:a.profile,profileName:a.profileName,size:result.bytes.length,bytes:buffer(result.bytes),importedAt:stamp,status:'readable',readStatus:'generated-verified',writeSafety:'test',adapterConfirmed:false,readOnly:true,generated:true,parentArchiveId:a.id,party:decoded.party.length,pc:decoded.boxes.flat().filter(Boolean).length,empty:decoded.boxes.flat().filter(x=>!x).length,report};

   const records=[];const add=(m,source,box,slot)=>{const ub=ConverterSpeciesMap.toUnbound(m.nationalId);m.species=ub?UnboundData.species(ub):nationalName(m.nationalId);const r=H.canonicalFrom(m,output,source,box,slot);r.level=null;r.gen5Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};decoded.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));decoded.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));

   const updates=[];for(let i=0;i<accepted.length;i++){const source=await this.store.get('pokemon',accepted[i].id);if(!source)fail('Source record disappeared before output commit.');const event={type:'materialized',at:stamp,outputHash:hash,archivedOutputId:id,destinationArchiveId:a.id,toProfile:a.profile,box:result.inserted[i].box,slot:result.inserted[i].slot,alterations:{}};const updated=clone(source);updated.history=[...(updated.history||[]),event];updates.push(updated);const record=records.find(r=>r.source==='pc'&&r.sourceBox===event.box&&r.sourceSlot===event.slot);if(record){record.derivedFrom=source.id;record.individualKey=identity(source);record.history=[...(source.history||[]),event]}}

   await this.store.commit([output],[...updates,...records]);return {id,filename,report};

  },

  async prepareGen6(a,recordIds){

   if(!a.bytes||!a.readOnly)fail('Re-import the Generation VI destination before creating an output.');const bytes=new Uint8Array(a.bytes),dest=Gen6Inspect.parse(bytes);if(dest.profile!==a.profile)fail('Destination format changed.');if(dest.invalidRecords.length)fail('Destination contains invalid Pokémon records; generation is disabled.');

   const existing=new Set([...dest.party,...dest.boxes.flat().filter(Boolean)].map(x=>`${x.otid}:${x.pid}:${x.nationalId}`)),used=new Set(),rows=[],all=await this.store.all('pokemon'),byId=new Map(all.map(r=>[r.id,r])),archives=await this.store.all('archives'),byArchive=new Map(archives.map(x=>[x.id,x])),cache=new Map();let trainer=null;const today=planToday(),transferDate=[today.getUTCFullYear(),today.getUTCMonth()+1,today.getUTCDate()];

   for(const id of recordIds){const r=byId.get(id);if(!r)fail('A selected record was removed. Review again.');const src=byArchive.get(r.archiveId),isGen5=['bw','b2w2'].includes(src?.profile),isGen4=['dp','pt','hgss'].includes(src?.profile),isGen3=['firered','leafgreen','ruby','sapphire','emerald'].includes(src?.profile);let reason='',hash='',normalizations=[],key=`${r.otid}:${r.pid}:${r.nationalId}`;

    if(!src?.bytes||(!isGen5&&!isGen4&&!isGen3&&!['xy','oras'].includes(src.profile)))reason='Only supported Generation III, IV, V and VI source saves are available.';

    else if(isGen3&&!this.confirmed(src))reason='Confirm the source game before transferring its data.';

    else if(this.drafts.has(id)&&Object.keys(this.drafts.get(id)).length)reason='Clear staged alterations; Generation III–VI transfers do not support alterations.';

    else{let info=cache.get(src.id);if(!info){const data=new Uint8Array(src.bytes);if(isGen3&&!Gen3Compat.scan(data,src.profile).success)fail('Generation III source save is invalid.');info={parsed:isGen3?Gen3Compat.parse(data,src.profile):isGen4?Gen4Inspect.parse(data):isGen5?Gen5Inspect.parse(data):Gen6Inspect.parse(data),profile:isGen4?Gen4Inspect.profile(data):null,hash:await digest(data)};cache.set(src.id,info)}hash=info.hash;const mon=r.source==='party'?info.parsed.party.find(x=>x.slot===r.sourceSlot):info.parsed.boxes[r.sourceBox-1]?.[r.sourceSlot-1];if(info.parsed.writeBlocked||info.parsed.invalidRecords?.length||(isGen4&&(info.profile.general.ambiguous||info.profile.storage.ambiguous)))reason='Source copy is ambiguous or contains invalid Pokémon.';else if(!mon||mon.pid!==r.pid||mon.otid!==r.otid||mon.nationalId!==r.nationalId||!same(mon.raw,r.representations?.[src.profile]?.raw||[]))reason='Source record changed; re-import the save.';else if(isGen5||isGen4||isGen3){reason=isGen3?Gen3To4.restriction(mon):isGen4?Gen4To5.restriction(mon):Gen5To6.restriction(mon);if(!reason){try{trainer??=Gen6Inspect.trainerInfo(bytes);const first=isGen3?Gen3To4.convert(mon,transferDate):mon;const intermediate=isGen3||isGen4?Gen4To5.convert(first):first;reason=Gen5To6.restriction(intermediate);if(reason)throw Error(reason);const converted=Gen5To6.convert(intermediate,trainer);key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;reason=Gen6Inspect.compatibility(a.profile==='xy'?'oras':'xy',a.profile,converted);normalizations=['Poké Transporter resets friendship, restores PP, updates ribbons and assigns the destination trainer as handler.'];if(isGen3)normalizations.unshift('Pal Park conversion maps held items, removes incompatible HM moves and records the transfer date.');if(isGen3||isGen4){normalizations.unshift('Poké Transfer removes incompatible HM moves and updates encounter metadata.');const removed=mon.moves.filter(x=>x&&!intermediate.moves.includes(x));if(removed.length)normalizations.push(`HM moves removed: ${removed.join(', ')}.`)}if(mon.itemId)normalizations.push(`Held item ${mon.itemId} is removed.`);if(!isGen3&&mon.form!==converted.form)normalizations.push(`Form changes from ${mon.form} to ${converted.form}.`);if(mon.pid!==converted.pid)normalizations.push('Personality ID changes to preserve the original shiny status.');if(Object.values(mon.evs).some(x=>x>252))normalizations.push('EVs above 252 are capped.');if(mon.nickname!==converted.nickname)normalizations.push(`Nickname changes from ${mon.nickname} to ${converted.nickname} during transfer.`);const originalTrainer=isGen3?Gen3Classic.decode(mon.otNameRaw,mon.language):mon.otName;if(originalTrainer!==converted.otName)normalizations.push(`Trainer name changes from ${originalTrainer} to ${converted.otName} during transfer.`)}catch(e){reason=e.message}}}else reason=Gen6Inspect.compatibility(src.profile,a.profile,mon);}

    if(!reason&&(existing.has(key)||used.has(key)))reason='This Pokémon is already in the destination save or in your selection.';if(!reason)used.add(key);rows.push({id:r.id,sourceArchiveId:r.archiveId,sourceProfile:src?.profile,sourceHash:hash,name:r.nickname,species:r.species,source:r.source,box:r.sourceBox,slot:r.sourceSlot,ok:!reason,reason,normalizations:reason?[]:normalizations,alterations:{},fingerprint:JSON.stringify(Object.fromEntries(Object.entries(r).filter(([key])=>key!=='history'&&key!=='representations')))});

   }

   const eligible=rows.filter(r=>r.ok).length,capacity=dest.boxes.flat().filter(x=>!x).length,problem=!eligible?'No eligible Pokémon for this destination.':eligible>capacity?`Needs ${eligible} empty PC slots; this save has ${capacity}.`:'';return {destinationId:a.id,name:a.name,profile:a.profile,hash:await digest(bytes),rows,capacity,eligible,blocked:rows.length-eligible,problem,recordIds,trainer,transferDate,gen6:true};

  },

  async generateGen6One(plan){

   const a=await this.store.get('archives',plan.destinationId),fresh=await withPlanDate(plan,()=>this.prepareGen6(a,plan.recordIds));if(JSON.stringify(fresh)!==JSON.stringify(plan))fail('The library or plan changed after review. Review again before creating files.');if(fresh.problem)fail(fresh.problem);

   const original=new Uint8Array(a.bytes),cache=new Map(),sources=[];for(const row of fresh.rows.filter(r=>r.ok)){let bytes=cache.get(row.sourceArchiveId);if(!bytes){const ar=await this.store.get('archives',row.sourceArchiveId);bytes=new Uint8Array(ar.bytes);cache.set(row.sourceArchiveId,bytes)}sources.push({bytes,sourceProfile:row.sourceProfile,trainer:fresh.trainer,transferDate:fresh.transferDate,location:row.source==='party'?{party:true,slot:row.slot}:{box:row.box,slot:row.slot}})}

   const result=Gen6Inspect.insertMultiple(sources,original),decoded=Gen6Inspect.parse(result.bytes),hash=await digest(result.bytes),id=`save:${hash}`,stamp=now(),filename=`${safeName(a.name).replace(/\.[^.]+$/,'')}_library_${a.profile}_${hash.slice(0,8)}.sav`;

   const accepted=fresh.rows.filter(r=>r.ok),report={version:1,createdAt:stamp,destinationId:a.id,destinationProfile:a.profile,outputId:id,outputHash:hash,filename,inserted:result.inserted.map((x,i)=>({...x,libraryId:accepted[i].id,sourceArchiveId:accepted[i].sourceArchiveId,name:accepted[i].name,species:accepted[i].species})),skipped:fresh.rows.filter(r=>!r.ok).map(({id,name,reason})=>({id,name,reason})),changes:accepted.filter(x=>x.normalizations.length).map(x=>({id:x.id,name:x.name,normalizations:x.normalizations})),verification:'Generation VI PC slots and checksums re-read successfully',worldState:'Only selected PC slots and their checksums changed.',emulatorValidated:false};

   const prev=await this.store.get('archives',id);if(prev)return {id,filename:prev.name,report:prev.report||report,reused:true};

   const output={id,name:filename,contentHash:hash,profile:a.profile,profileName:a.profileName,size:result.bytes.length,bytes:buffer(result.bytes),importedAt:stamp,status:'readable',readStatus:'generated-verified',writeSafety:'test',adapterConfirmed:false,readOnly:true,generated:true,parentArchiveId:a.id,party:decoded.party.length,pc:decoded.boxes.flat().filter(Boolean).length,empty:decoded.boxes.flat().filter(x=>!x).length,report};

   const records=[];const add=(m,source,box,slot)=>{const ub=ConverterSpeciesMap.toUnbound(m.nationalId);m.species=ub?UnboundData.species(ub):nationalName(m.nationalId);const r=H.canonicalFrom(m,output,source,box,slot);r.level=null;r.gen6Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};decoded.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));decoded.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));

   const updates=[];for(let i=0;i<accepted.length;i++){const source=await this.store.get('pokemon',accepted[i].id);if(!source)fail('Source record disappeared before output commit.');const event={type:'materialized',at:stamp,outputHash:hash,archivedOutputId:id,destinationArchiveId:a.id,toProfile:a.profile,box:result.inserted[i].box,slot:result.inserted[i].slot,alterations:{}};const updated=clone(source);updated.history=[...(updated.history||[]),event];updates.push(updated);const record=records.find(r=>r.source==='pc'&&r.sourceBox===event.box&&r.sourceSlot===event.slot);if(record){record.derivedFrom=source.id;record.individualKey=identity(source);record.history=[...(source.history||[]),event]}}

   await this.store.commit([output],[...updates,...records]);return {id,filename,report};

  },

  async prepareGen7(a,recordIds){

   if(!a.bytes||!a.readOnly)fail('Re-import the Generation VII destination before creating an output.');const bytes=new Uint8Array(a.bytes),dest=Gen6Inspect.parse(bytes);if(dest.profile!==a.profile)fail('Destination format changed.');if(dest.invalidRecords.length)fail('Destination contains invalid Pokémon records; generation is disabled.');

   const existing=new Set([...dest.party,...dest.boxes.flat().filter(Boolean)].map(x=>`${x.otid}:${x.pid}:${x.nationalId}`)),used=new Set(),rows=[],all=await this.store.all('pokemon'),byId=new Map(all.map(r=>[r.id,r])),archives=await this.store.all('archives'),byArchive=new Map(archives.map(x=>[x.id,x])),cache=new Map(),today=planToday(),transferDate=[today.getUTCFullYear(),today.getUTCMonth()+1,today.getUTCDate()];let trainer=null;

   for(const id of recordIds){const r=byId.get(id);if(!r)fail('A selected record was removed. Review again.');const src=byArchive.get(r.archiveId),isGen3=['firered','leafgreen','ruby','sapphire','emerald'].includes(src?.profile),isGen4=['dp','pt','hgss'].includes(src?.profile),isGen5=['bw','b2w2'].includes(src?.profile),isGen6=['xy','oras'].includes(src?.profile),isVC=String(src?.profile||'').startsWith('gen1-')||String(src?.profile||'').startsWith('gen2-'),legacy=isGen3||isGen4||isGen5;let reason='',hash='',normalizations=[],key=`${r.otid}:${r.pid}:${r.nationalId}`;

    if(src?.profile==='lgpe')reason='Let’s Go Pokémon are currently read-only; transfers require additional conversion.';

    else if(!src?.bytes||(!legacy&&!isGen6&&!isVC&&!['sm','usum'].includes(src.profile)))reason='Only supported Generation I–VII source saves are available.';

    else if(isGen3&&!this.confirmed(src))reason='Confirm the source game before transferring its data.';

    else if(this.drafts.has(id)&&Object.keys(this.drafts.get(id)).length)reason='Clear staged alterations; Generation I–VII transfers do not support alterations.';

    else if(isVC){try{let info=cache.get(src.id);if(!info){const data=new Uint8Array(src.bytes),gen2=src.profile.startsWith('gen2-');info={parsed:gen2?Gen2Inspect.parse(data):Gen1Inspect.parse(data),hash:await digest(data)};cache.set(src.id,info)}hash=info.hash;const m=r.source==='party'?info.parsed.party.find(x=>x.slot===r.sourceSlot):info.parsed.boxes[r.sourceBox-1]?.[r.sourceSlot-1];if(info.parsed.invalidRecords.length)reason='Source contains invalid Pokémon or box data.';else if(!m||m.nationalId!==r.nationalId||m.otid!==r.otid||m.nickname!==r.nickname||!same(m.raw.slice(0,src.profile.startsWith('gen2-')?32:33),(r.representations?.[src.profile]?.raw||[]).slice(0,src.profile.startsWith('gen2-')?32:33)))reason='Source record changed; re-import the save.';else if(m.isEgg)reason='Eggs cannot use the Virtual Console transfer.';else{trainer??=Gen6Inspect.trainerInfo(bytes);const converted=await Gen12To7.convert(m,src.profile,trainer,hash,r.id,transferDate,src.vcSourceVersion??(src.profile.startsWith('gen2-c-')?41:undefined));key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;normalizations=['Virtual Console transfer generates a new personality, encryption constant and IVs while preserving DV-derived shiny status and gender. Original DVs remain in the source archive.','The transfer resets friendship, restores PP, removes held items and assigns the destination trainer as handler.',`Source game: ${({35:'Red',36:src.profile.endsWith('-jp')?'Green':'Blue',37:'Blue (Japan)',38:'Yellow',39:'Gold',40:'Silver',41:'Crystal'})[src.vcSourceVersion??(src.profile.startsWith('gen1-')?35:src.profile.startsWith('gen2-c-')?41:40)]}${src.vcSourceVersion?' (selected)':' (default; choose the game in Collected saves)'}.${src.profile.startsWith('gen2-')?' Crystal caught data can override this selection.':''}`];if(m.moves.includes(146)&&src.profile.startsWith('gen2-'))normalizations.push('Dizzy Punch is removed during transfer.');if(m.nickname!==converted.nickname)normalizations.push(`Nickname changes from ${m.nickname} to ${converted.nickname} during transfer.`)}}catch(e){reason=e.message}}

    else{let info=cache.get(src.id);if(!info){const data=new Uint8Array(src.bytes);if(isGen3&&!Gen3Compat.scan(data,src.profile).success)fail('Generation III source save is invalid.');info={parsed:isGen3?Gen3Compat.parse(data,src.profile):isGen4?Gen4Inspect.parse(data):isGen5?Gen5Inspect.parse(data):Gen6Inspect.parse(data),profile:isGen4?Gen4Inspect.profile(data):null,hash:await digest(data)};cache.set(src.id,info)}hash=info.hash;const mon=r.source==='party'?info.parsed.party.find(x=>x.slot===r.sourceSlot):info.parsed.boxes[r.sourceBox-1]?.[r.sourceSlot-1];if(info.parsed.writeBlocked||info.parsed.invalidRecords?.length||(isGen4&&(info.profile.general.ambiguous||info.profile.storage.ambiguous)))reason='Source copy is ambiguous or contains invalid Pokémon.';else if(!mon||mon.pid!==r.pid||mon.otid!==r.otid||mon.nationalId!==r.nationalId||!same(mon.raw,r.representations?.[src.profile]?.raw||[]))reason='Source record changed; re-import the save.';else if(legacy){reason=isGen3?Gen3To4.restriction(mon):isGen4?Gen4To5.restriction(mon):Gen5To6.restriction(mon);if(!reason){try{trainer??=Gen6Inspect.trainerInfo(bytes);const mid4=isGen3?Gen3To4.convert(mon,transferDate):mon,mid5=isGen3||isGen4?Gen4To5.convert(mid4):mid4;reason=Gen5To6.restriction(mid5);if(reason)throw Error(reason);const mid6=Gen5To6.convert(mid5,trainer);key=`${mid6.otid}:${mid6.pid}:${mid6.nationalId}`;reason=Gen6Inspect.compatibility('xy',a.profile,mid6);normalizations=['Poké Transporter resets friendship, restores PP, updates ribbons and assigns the destination trainer as handler.','Generation VI record converted: markings, ability where needed, move PP and transfer memory updated.'];if(isGen3)normalizations.unshift('Pal Park maps held items, removes incompatible HM moves and records the transfer date.');if(isGen3||isGen4){normalizations.unshift('Poké Transfer removes incompatible HM moves and updates encounter metadata.');const removed=mon.moves.filter(x=>x&&!mid5.moves.includes(x));if(removed.length)normalizations.push(`HM moves removed: ${removed.join(', ')}.`)}if(mon.itemId)normalizations.push(`Held item ${mon.itemId} is removed.`);if(mon.pid!==mid6.pid)normalizations.push('Personality ID changes to preserve the original shiny status.');if(Object.values(mon.evs).some(x=>x>252))normalizations.push('EVs above 252 are capped.');if(mon.nickname!==mid6.nickname)normalizations.push(`Nickname changes from ${mon.nickname} to ${mid6.nickname} during transfer.`);const originalTrainer=isGen3?Gen3Classic.decode(mon.otNameRaw,mon.language):mon.otName;if(originalTrainer!==mid6.otName)normalizations.push(`Trainer name changes from ${originalTrainer} to ${mid6.otName} during transfer.`);if(!isGen3&&mon.form!==mid6.form)normalizations.push(`Form changes from ${mon.form} to ${mid6.form}.`)}catch(e){reason=e.message}}}else{reason=Gen6Inspect.compatibility(src.profile,a.profile,mon);if(isGen6)normalizations=['Generation VI record converted: markings, ability where needed, move PP and transfer memory updated.'];}}

    if(!reason&&(existing.has(key)||used.has(key)))reason='This Pokémon is already in the destination save or in your selection.';if(!reason)used.add(key);rows.push({id:r.id,sourceArchiveId:r.archiveId,sourceProfile:src?.profile,sourceVersion:isVC?(src.vcSourceVersion??(src.profile.startsWith('gen2-c-')?41:null)):null,sourceHash:hash,name:r.nickname,species:r.species,source:r.source,box:r.sourceBox,slot:r.sourceSlot,ok:!reason,reason,normalizations:reason?[]:normalizations,alterations:{},fingerprint:JSON.stringify(Object.fromEntries(Object.entries(r).filter(([key])=>key!=='history'&&key!=='representations')))});

   }

   const eligible=rows.filter(r=>r.ok).length,capacity=dest.boxes.flat().filter(x=>!x).length,problem=!eligible?'No eligible Pokémon for this destination.':eligible>capacity?`Needs ${eligible} empty PC slots; this save has ${capacity}.`:'';return {destinationId:a.id,name:a.name,profile:a.profile,hash:await digest(bytes),rows,capacity,eligible,blocked:rows.length-eligible,problem,recordIds,trainer,transferDate,gen7:true};

  },

  async generateGen7One(plan){

   const a=await this.store.get('archives',plan.destinationId),fresh=await withPlanDate(plan,()=>this.prepareGen7(a,plan.recordIds));if(JSON.stringify(fresh)!==JSON.stringify(plan))fail('The library or plan changed after review. Review again before creating files.');if(fresh.problem)fail(fresh.problem);

   const original=new Uint8Array(a.bytes),cache=new Map(),sources=[];for(const row of fresh.rows.filter(r=>r.ok)){let bytes=cache.get(row.sourceArchiveId);if(!bytes){const ar=await this.store.get('archives',row.sourceArchiveId);bytes=new Uint8Array(ar.bytes);cache.set(row.sourceArchiveId,bytes)}if(String(row.sourceProfile).startsWith('gen1-')||String(row.sourceProfile).startsWith('gen2-')){if(await digest(bytes)!==row.sourceHash)fail('Source changed after review.');const parsed=String(row.sourceProfile).startsWith('gen1-')?Gen1Inspect.parse(bytes):Gen2Inspect.parse(bytes),m=row.source==='party'?parsed.party.find(x=>x.slot===row.slot):parsed.boxes[row.box-1]?.[row.slot-1];if(!m||m.isEgg||parsed.invalidRecords.length)fail('Source record is no longer available.');const converted=await Gen12To7.convert(m,row.sourceProfile,fresh.trainer,row.sourceHash,row.id,fresh.transferDate,row.sourceVersion??undefined);sources.push({convertedRecord:converted.raw})}else sources.push({bytes,sourceProfile:row.sourceProfile,trainer:fresh.trainer,transferDate:fresh.transferDate,location:row.source==='party'?{party:true,slot:row.slot}:{box:row.box,slot:row.slot}})}

   const result=await Gen6Inspect.insertGen7Multiple(sources,original),decoded=Gen6Inspect.parse(result.bytes),hash=await digest(result.bytes),id=`save:${hash}`,stamp=now(),filename=`${safeName(a.name).replace(/\.[^.]+$/,'')}_library_${a.profile}_${hash.slice(0,8)}.sav`;

   const accepted=fresh.rows.filter(r=>r.ok),report={version:1,createdAt:stamp,destinationId:a.id,destinationProfile:a.profile,outputId:id,outputHash:hash,filename,inserted:result.inserted.map((x,i)=>({...x,libraryId:accepted[i].id,sourceArchiveId:accepted[i].sourceArchiveId,name:accepted[i].name,species:accepted[i].species,normalizations:accepted[i].normalizations})),skipped:fresh.rows.filter(r=>!r.ok).map(({id,name,reason})=>({id,name,reason})),changes:accepted.filter(x=>x.normalizations.length).map(x=>({id:x.id,name:x.name,normalizations:x.normalizations})),verification:'Generation VII PC slots and checksums re-read successfully; save signature regenerated',worldState:'Only selected PC slots, the storage checksum, and the save signature changed.',emulatorValidated:false};

   const prev=await this.store.get('archives',id);if(prev)return {id,filename:prev.name,report:prev.report||report,reused:true};

   const output={id,name:filename,contentHash:hash,profile:a.profile,profileName:a.profileName,size:result.bytes.length,bytes:buffer(result.bytes),importedAt:stamp,status:'readable',readStatus:'generated-verified',writeSafety:'test',adapterConfirmed:false,readOnly:true,generated:true,parentArchiveId:a.id,party:decoded.party.length,pc:decoded.boxes.flat().filter(Boolean).length,empty:decoded.boxes.flat().filter(x=>!x).length,report};

   const records=[];const add=(m,source,box,slot)=>{const ub=ConverterSpeciesMap.toUnbound(m.nationalId);m.species=ub?UnboundData.species(ub):nationalName(m.nationalId);const r=H.canonicalFrom(m,output,source,box,slot);r.level=null;r.gen7Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};decoded.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));decoded.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));

   const updates=[];for(let i=0;i<accepted.length;i++){const source=await this.store.get('pokemon',accepted[i].id);if(!source)fail('Source record disappeared before output commit.');const event={type:'materialized',at:stamp,outputHash:hash,archivedOutputId:id,destinationArchiveId:a.id,toProfile:a.profile,box:result.inserted[i].box,slot:result.inserted[i].slot,alterations:{}};const updated=clone(source);updated.history=[...(updated.history||[]),event];updates.push(updated);const record=records.find(r=>r.source==='pc'&&r.sourceBox===event.box&&r.sourceSlot===event.slot);if(record){record.derivedFrom=source.id;record.individualKey=identity(source);record.history=[...(source.history||[]),event]}}

   await this.store.commit([output],[...updates,...records]);return {id,filename,report};

  },

  async legacyToBDSP(src,r,donor,transferDate){
   if(!src?.bytes)fail('Source save is unavailable.');if(!donor?.trainer)fail('Import a readable Generation VI or VII save to provide the intermediate trainer and region for this transfer.');
   const profile=src.profile,is1=profile.startsWith('gen1-'),is2=profile.startsWith('gen2-'),is3=['firered','leafgreen','ruby','sapphire','emerald'].includes(profile),is4=['dp','pt','hgss'].includes(profile),is5=['bw','b2w2'].includes(profile),data=new Uint8Array(src.bytes),hash=await digest(data);
   if(is3&&!this.confirmed(src))fail('Confirm the source game before transferring its data.');if(is3&&!Gen3Compat.scan(data,profile).success)fail('Generation III source save is invalid.');
   const parsed=is1?Gen1Inspect.parse(data):is2?Gen2Inspect.parse(data):is3?Gen3Compat.parse(data,profile):is4?Gen4Inspect.parse(data):is5?Gen5Inspect.parse(data):null;if(!parsed)fail('This source generation is not supported.');
   const info=is4?Gen4Inspect.profile(data):null;if(parsed.writeBlocked||parsed.invalidRecords?.length||(info&&(info.general.ambiguous||info.storage.ambiguous)))fail('Source copy is ambiguous or contains invalid Pokémon.');
   const m=r.source==='party'?parsed.party.find(x=>x.slot===r.sourceSlot):parsed.boxes[r.sourceBox-1]?.[r.sourceSlot-1];if(!m||m.nationalId!==r.nationalId||m.otid!==r.otid)fail('Source record changed; re-import the save.');
   const archived=r.representations?.[profile]?.raw||[];if(is1||is2){if(m.nickname!==r.nickname||!same(m.raw.slice(0,is2?32:33),archived.slice(0,is2?32:33)))fail('Source record changed; re-import the save.');if(m.isEgg)fail('Eggs cannot use the Virtual Console transfer.');const mid=await Gen12To7.convert(m,profile,donor.trainer,hash,r.id,transferDate,src.vcSourceVersion??(profile.startsWith('gen2-c-')?41:undefined));return {m,mid,hash,is1,is2,is3,is4,is5};}
   if(m.pid!==r.pid||!same(m.raw,archived))fail('Source record changed; re-import the save.');let reason=is3?Gen3To4.restriction(m):is4?Gen4To5.restriction(m):Gen5To6.restriction(m);if(reason)fail(reason);const mid4=is3?Gen3To4.convert(m,transferDate):m,mid5=is3||is4?Gen4To5.convert(mid4):mid4;reason=Gen5To6.restriction(mid5);if(reason)fail(reason);const mid6=Gen5To6.convert(mid5,donor.trainer);reason=Gen6Inspect.compatibility('xy','usum',mid6);if(reason)fail(reason);const mid=Gen6Inspect.decodeRecord(Gen6Inspect.convert6to7(mid6),807);return {m,mid,hash,is1,is2,is3,is4,is5};
  },
  async prepareGen9(a,recordIds){
   if(!a.bytes||!a.readOnly)fail('Re-import the Scarlet / Violet destination before creating an output.');const bytes=new Uint8Array(a.bytes),dest=await Gen9Inspect.parse(bytes),trainer=Gen9Copy.trainerInfo(dest),today=planToday(),transferDate=[today.getUTCFullYear(),today.getUTCMonth()+1,today.getUTCDate()];if(dest.invalidRecords.length)fail('Destination contains invalid Pokémon.');const existing=new Set([...dest.party,...dest.boxes.flat().filter(Boolean)].map(m=>`${m.otid}:${m.pid}:${m.nationalId}`)),used=new Set(),rows=[],all=await this.store.all('pokemon'),byId=new Map(all.map(r=>[r.id,r])),archives=await this.store.all('archives'),byArchive=new Map(archives.map(x=>[x.id,x])),cache=new Map();let donor=null;const candidates=archives.filter(x=>['xy','oras','sm','usum'].includes(x.profile)&&x.bytes).sort((x,y)=>String(x.id).localeCompare(String(y.id)));for(const candidate of(this.bdspDonorId?candidates.filter(x=>x.id===this.bdspDonorId):candidates)){try{const data=new Uint8Array(candidate.bytes);donor={id:candidate.id,name:candidate.name,hash:await digest(data),trainer:Gen6Inspect.trainerInfo(data)};break}catch{}}
   for(const id of recordIds){const r=byId.get(id);if(!r)fail('A selected record was removed. Review again.');const src=byArchive.get(r.archiveId),cross=['swsh','bdsp','pla'].includes(src?.profile),is6=['xy','oras'].includes(src?.profile),is7=['sm','usum'].includes(src?.profile),legacy=!!src&&(['firered','leafgreen','ruby','sapphire','emerald','dp','pt','hgss','bw','b2w2'].includes(src.profile)||String(src.profile).startsWith('gen1-')||String(src.profile).startsWith('gen2-'));let reason='',hash='',normalizations=[],key=`${r.otid}:${r.pid}:${r.nationalId}`;if((src?.profile!=='sv'&&!cross&&!is6&&!is7&&!legacy)||!src.bytes)reason='This source save cannot yet be transferred to Scarlet / Violet.';else if(this.drafts.has(id)&&Object.keys(this.drafts.get(id)).length)reason='Clear staged alterations before copying to Scarlet / Violet.';else if(legacy){try{if(this.bdspDonorId&&!donor)fail('The selected intermediate trainer save is missing or has invalid trainer data. Choose another save.');const old=await this.legacyToBDSP(src,r,donor,transferDate);hash=old.hash;reason=Gen7To9.restriction(old.mid);if(reason)fail(reason);const converted=await Gen7To9.convert(old.mid,trainer,hash,r.id);if(!Gen9Copy.supports(converted,dest))fail('This species or form is not supported by this Scarlet / Violet save revision.');key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;normalizations=[`Intermediate transfer trainer ${donor.trainer.name}, country ${donor.trainer.country}, region ${donor.trainer.region}, and console region ${donor.trainer.consoleRegion} come from ${donor.name}.`,...(old.is1||old.is2?['Virtual Console transfer generates a new personality, encryption constant and IVs while preserving DV-derived shiny status and gender.']:['Pal Park / Poké Transfer / Poké Transporter steps apply where relevant; held items and incompatible moves may be removed, friendship and transfer metadata updated.','Generation VI to VII conversion updates markings, applicable abilities, move PP and transfer memory.']),'Simulated HOME-style conversion; no Pokémon HOME tracker is issued.','Moves reset to Scarlet / Violet level-up moves and PP is restored; held items are removed.','Tera type and scale are assigned for Scarlet / Violet.','Height and weight are regenerated.','The destination trainer becomes the handling trainer where appropriate.','Pokédex entries are updated; a valid display gender is chosen deterministically.'];if(old.is1||old.is2){const v=src.vcSourceVersion??(old.is1?35:src.profile.startsWith('gen2-c-')?41:40),game=({35:'Red',36:src.profile.endsWith('-jp')?'Green':'Blue',37:'Blue (Japan)',38:'Yellow',39:'Gold',40:'Silver',41:'Crystal'})[v];normalizations.push(`Source game: ${game}${src.vcSourceVersion?' (selected)':' (default; choose the game in Collected saves)'}.${old.is2?' Crystal caught data can override this selection.':''}`)}if(old.m.nickname!==converted.nickname)normalizations.push(`Nickname changes from ${old.m.nickname} to ${converted.nickname} during conversion.`);if(existing.has(key)||used.has(key))fail('This Pokémon is already in the destination save or in your selection.')}catch(e){reason=e.message}}
   else{let info=cache.get(src.id);if(!info){const data=new Uint8Array(src.bytes);info={parsed:is6||is7?Gen6Inspect.parse(data):cross?(src.profile==='swsh'?await Gen8Inspect.parse(data):src.profile==='pla'?await Gen8aInspect.parse(data):Gen8bInspect.parse(data)):await Gen9Inspect.parse(data),hash:await digest(data)};cache.set(src.id,info)}hash=info.hash;const m=r.source==='party'?info.parsed.party.find(x=>x.slot===r.sourceSlot):info.parsed.boxes[r.sourceBox-1]?.[r.sourceSlot-1];if(info.parsed.invalidRecords.length)reason='Source contains invalid Pokémon.';else if(!m||m.nationalId!==r.nationalId||m.pid!==r.pid||m.otid!==r.otid||!same(m.raw,r.representations?.[src.profile]?.raw||[]))reason='Source record changed; re-import the save.';else if(is6||is7){reason=is6?Gen6Inspect.compatibility(src.profile,'usum',m):'';if(!reason)try{const mid=is6?Gen6Inspect.decodeRecord(Gen6Inspect.convert6to7(m),807):m;reason=Gen7To9.restriction(mid);if(reason)fail(reason);const converted=await Gen7To9.convert(mid,trainer,hash,r.id);if(!Gen9Copy.supports(converted,dest))fail('This species or form is not supported by this Scarlet / Violet save revision.');key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;normalizations=[...(is6?['Generation VI to VII conversion updates markings, applicable abilities, move PP and transfer memory.']:[]),'Simulated HOME-style conversion; no Pokémon HOME tracker is issued.','Moves reset to Scarlet / Violet level-up moves and PP is restored; held items are removed.','Tera type and scale are assigned for Scarlet / Violet.','Height and weight are regenerated.','The destination trainer becomes the handling trainer where appropriate.','Pokédex entries are updated; a valid display gender is chosen deterministically.'];if(m.form!==converted.form)normalizations.push(`Form changes from ${m.form} to ${converted.form}.`);if(m.nickname!==converted.nickname)normalizations.push(`Nickname changes from ${m.nickname} to ${converted.nickname} during conversion.`)}catch(e){reason=e.message}}else if(cross){reason=src.profile==='pla'?PLAToHome.restriction(m,'sv'):Home8To9.restriction(m);if(!reason)try{const converted=src.profile==='pla'?PLAToHome.convert(m,trainer,'sv'):await Home8To9.convert(m,trainer,hash,r.id);if(!Gen9Copy.supports(converted,dest))fail('This species or form is not supported by this Scarlet / Violet save revision.');key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;normalizations=['Simulated HOME-style conversion; no new Pokémon HOME tracker is issued.','Moves reset to Scarlet / Violet level-up moves and PP is restored; held items are removed.','Tera type and scale are assigned for Scarlet / Violet.','The destination trainer becomes the handling trainer where appropriate.','Pokédex entries are updated; a valid display gender is chosen deterministically.'];if(src.profile==='pla')normalizations.push('Legends effort levels and move mastery are not retained; Alpha status is represented as an Alpha mark where supported.');if(converted.generatedSize)normalizations.push('Height and weight are regenerated because both were zero.');if(m.form!==converted.form)normalizations.push(`Form changes from ${m.form} to ${converted.form}.`)}catch(e){reason=e.message}}else if(!Gen9Copy.supports(m,dest))reason='This species or form is not supported by this Scarlet / Violet save revision.';if(!reason&&(existing.has(key)||used.has(key)))reason='This Pokémon is already in the destination save or in your selection.'}if(!reason)used.add(key);rows.push({id:r.id,sourceArchiveId:r.archiveId,sourceProfile:src?.profile,sourceHash:hash,name:r.nickname,species:r.species,source:r.source,box:r.sourceBox,slot:r.sourceSlot,ok:!reason,reason,normalizations:reason?[]:((cross||is6||is7||legacy)?normalizations:r.isEgg?['A traded egg records the destination trainer and the review date; an egg returned to its original trainer has its trainer and name fields reset. Gift eggs retain their original data where applicable. Eggs do not update the Pokédex.']:['The destination trainer becomes the handling trainer where appropriate.','Pokédex entries are updated; a valid display gender is chosen deterministically.']),alterations:{},fingerprint:JSON.stringify(Object.fromEntries(Object.entries(r).filter(([key])=>key!=='history'&&key!=='representations')))});}
   const eligible=rows.filter(r=>r.ok).length,capacity=Gen9Copy.availableSlots(dest).length,problem=!eligible?'No eligible Pokémon for this destination.':eligible>capacity?`Needs ${eligible} available unlocked PC slots; this save has ${capacity}.`:'';return {destinationId:a.id,name:a.name,profile:'sv',hash:await digest(bytes),rows,capacity,eligible,blocked:rows.length-eligible,problem,recordIds,trainer,transferDate,donor:rows.some(r=>r.ok&&(['firered','leafgreen','ruby','sapphire','emerald','dp','pt','hgss','bw','b2w2'].includes(r.sourceProfile)||String(r.sourceProfile).startsWith('gen1-')||String(r.sourceProfile).startsWith('gen2-')))?donor:null,gen9:true};
  },
  async prepareGen8(a,recordIds){
   if(!a.bytes||!a.readOnly)fail('Re-import the Sword / Shield destination before creating an output.');const bytes=new Uint8Array(a.bytes),dest=await Gen8Inspect.parse(bytes),trainer=Gen8Copy.trainerInfo(dest),today=planToday(),transferDate=[today.getUTCFullYear(),today.getUTCMonth()+1,today.getUTCDate()];if(dest.invalidRecords.length)fail('Destination contains invalid Pokémon.');const existing=new Set([...dest.party,...dest.boxes.flat().filter(Boolean)].map(m=>`${m.otid}:${m.pid}:${m.nationalId}`)),used=new Set(),rows=[],all=await this.store.all('pokemon'),byId=new Map(all.map(r=>[r.id,r])),archives=await this.store.all('archives'),byArchive=new Map(archives.map(x=>[x.id,x])),cache=new Map();let donor=null;const candidates=archives.filter(x=>['xy','oras','sm','usum'].includes(x.profile)&&x.bytes).sort((x,y)=>String(x.id).localeCompare(String(y.id)));for(const candidate of(this.bdspDonorId?candidates.filter(x=>x.id===this.bdspDonorId):candidates)){try{const data=new Uint8Array(candidate.bytes);donor={id:candidate.id,name:candidate.name,hash:await digest(data),trainer:Gen6Inspect.trainerInfo(data)};break}catch{}}
   for(const id of recordIds){const r=byId.get(id);if(!r)fail('A selected record was removed. Review again.');const src=byArchive.get(r.archiveId),is6=['xy','oras'].includes(src?.profile),is7=['sm','usum'].includes(src?.profile),isBDSP=src?.profile==='bdsp',is9=src?.profile==='sv',isPLA=src?.profile==='pla',legacy=!!src&&(['firered','leafgreen','ruby','sapphire','emerald','dp','pt','hgss','bw','b2w2'].includes(src.profile)||String(src.profile).startsWith('gen1-')||String(src.profile).startsWith('gen2-'));let reason='',hash='',key=`${r.otid}:${r.pid}:${r.nationalId}`,normalizations=[];
    if(!src?.bytes||(!legacy&&!is6&&!is7&&!isBDSP&&!is9&&!isPLA&&src.profile!=='swsh'))reason='This source save cannot yet be transferred to Sword / Shield.';
    else if(this.drafts.has(id)&&Object.keys(this.drafts.get(id)).length)reason='Clear staged alterations before copying to Sword / Shield.';
    else try{let m,mid;if(legacy){if(this.bdspDonorId&&!donor)fail('The selected intermediate trainer save is missing or has invalid trainer data. Choose another save.');const info=await this.legacyToBDSP(src,r,donor,transferDate);m=info.m;mid=info.mid;hash=info.hash;normalizations.push(`Intermediate transfer trainer ${donor.trainer.name}, country ${donor.trainer.country}, region ${donor.trainer.region}, and console region ${donor.trainer.consoleRegion} come from ${donor.name}.`);if(info.is1||info.is2){normalizations.push('Virtual Console transfer generates a new personality, encryption constant and IVs while preserving DV-derived shiny status and gender.');const v=src.vcSourceVersion??(info.is1?35:src.profile.startsWith('gen2-c-')?41:40),game=({35:'Red',36:src.profile.endsWith('-jp')?'Green':'Blue',37:'Blue (Japan)',38:'Yellow',39:'Gold',40:'Silver',41:'Crystal'})[v];normalizations.push(`Source game: ${game}${src.vcSourceVersion?' (selected)':' (default; choose the game in Collected saves)'}.${info.is2?' Crystal caught data can override this selection.':''}`)}else normalizations.push('Pal Park / Poké Transfer / Poké Transporter steps apply where relevant; held items and incompatible moves may be removed, friendship and transfer metadata updated.','Generation VI to VII conversion updates markings, applicable abilities, move PP and transfer memory.');}
     else{let info=cache.get(src.id);if(!info){const data=new Uint8Array(src.bytes);info={parsed:is6||is7?Gen6Inspect.parse(data):isBDSP?Gen8bInspect.parse(data):is9?await Gen9Inspect.parse(data):isPLA?await Gen8aInspect.parse(data):await Gen8Inspect.parse(data),hash:await digest(data)};cache.set(src.id,info)}hash=info.hash;m=r.source==='party'?info.parsed.party.find(x=>x.slot===r.sourceSlot):info.parsed.boxes[r.sourceBox-1]?.[r.sourceSlot-1];if(info.parsed.invalidRecords.length)fail('Source contains invalid Pokémon.');if(!m||m.nationalId!==r.nationalId||m.pid!==r.pid||m.otid!==r.otid||!same(m.raw,r.representations?.[src.profile]?.raw||[]))fail('Source record changed; re-import the save.');if(is6){reason=Gen6Inspect.compatibility(src.profile,'usum',m);if(reason)fail(reason);mid=Gen6Inspect.decodeRecord(Gen6Inspect.convert6to7(m),807);normalizations.push('Generation VI to VII conversion updates markings, applicable abilities, move PP and transfer memory.')}else mid=m;}
     if(isPLA){reason=PLAToHome.restriction(mid,'swsh');if(reason)fail(reason);const converted=PLAToHome.convert(mid,trainer,'swsh');if(!Gen8Copy.supports(converted,dest))fail('This species or form is not supported by this Sword / Shield save revision.');key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;normalizations.push('Simulated HOME-style conversion; no new Pokémon HOME tracker is issued.','Moves reset to Sword / Shield level-up moves and PP is restored; held items are removed.','Legends effort levels and move mastery are not retained; Alpha status is represented as an Alpha mark where supported.','Encounter location and original game may be remapped for Sword / Shield.','The destination trainer becomes the handling trainer where appropriate.','Pokédex entries are updated; acquisition records remain unchanged.');if(m.form!==converted.form)normalizations.push(`Form changes from ${m.form} to ${converted.form}.`)}else if(is9){reason=Home9To8.restriction(mid,'swsh');if(reason)fail(reason);const converted=Home9To8.convert(mid,trainer,'swsh');if(!Gen8Copy.supports(converted,dest))fail('This species or form is not supported by this Sword / Shield save revision.');key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;normalizations.push('Simulated HOME-style conversion; no new Pokémon HOME tracker is issued.','Moves reset to Sword / Shield level-up moves and PP is restored; held items are removed.','Scarlet / Violet scale becomes height; Tera-specific data is not retained.','Encounter location and original game may be remapped for Sword / Shield.','The destination trainer becomes the handling trainer where appropriate.','Pokédex entries are updated; acquisition records remain unchanged.');if(m.form!==converted.form)normalizations.push(`Form changes from ${m.form} to ${converted.form}.`)}else if(isBDSP){reason=BDSPToSwsh.restriction(mid);if(reason)fail(reason);const converted=await BDSPToSwsh.convert(mid,trainer,hash,r.id);if(!Gen8Copy.supports(converted,dest))fail('This species or form is not supported by this Sword / Shield save revision.');key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;normalizations.push('Simulated HOME-style conversion; no new Pokémon HOME tracker is issued.','Moves reset to Sword / Shield level-up moves and PP is restored; held items are removed.','Encounter location and original game may be remapped for Sword / Shield.','The destination trainer becomes the handling trainer where appropriate.','Pokédex entries are updated; acquisition records remain unchanged.');if(converted.generatedSize)normalizations.push('Height and weight are regenerated because both were zero.');if(m.form!==converted.form)normalizations.push(`Form changes from ${m.form} to ${converted.form}.`)}else if(legacy||is6||is7){reason=Gen7To8.restriction(mid);if(reason)fail(reason);const converted=await Gen7To8.convert(mid,trainer,hash,r.id);if(!Gen8Copy.supports(converted,dest))fail('This species or form is not supported by this Sword / Shield save revision.');key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;normalizations.push('Simulated HOME-style conversion; no Pokémon HOME tracker is issued.','Generation VII moves and PP are retained; held items are removed.','Height and weight are regenerated.','The destination trainer becomes the handling trainer where appropriate.','Pokédex entries are updated; acquisition records remain unchanged.');if(Number.isInteger(m.form)&&m.form!==converted.form)normalizations.push(`Form changes from ${m.form} to ${converted.form}.`);if(m.nickname!==converted.nickname)normalizations.push(`Nickname changes from ${m.nickname} to ${converted.nickname} during conversion.`);if(m.pid!==undefined&&m.pid!==converted.pid)normalizations.push('Personality ID changes to preserve the original shiny status.');if(m.evs&&Object.values(m.evs).some(x=>x>252))normalizations.push('EVs above 252 are capped during earlier transfers.');}
     else{if(!Gen8Copy.supports(m,dest))fail('This species or form is not supported by this Sword / Shield save revision.');normalizations=r.isEgg?['A newly traded egg records the review date and link-trade location; eggs do not update the Pokédex.']:['The destination trainer becomes the handling trainer where appropriate.','Pokédex entries are updated; acquisition records remain unchanged.'];}if(existing.has(key)||used.has(key))fail('This Pokémon is already in the destination save or in your selection.');
    }catch(e){reason=e.message}if(!reason)used.add(key);rows.push({id:r.id,sourceArchiveId:r.archiveId,sourceProfile:src?.profile,sourceHash:hash,name:r.nickname,species:r.species,source:r.source,box:r.sourceBox,slot:r.sourceSlot,ok:!reason,reason,normalizations:reason?[]:normalizations,alterations:{},fingerprint:JSON.stringify(Object.fromEntries(Object.entries(r).filter(([key])=>key!=='history'&&key!=='representations')))});
   }
   const eligible=rows.filter(r=>r.ok).length,capacity=Gen8Copy.availableSlots(dest).length,problem=!eligible?'No eligible Pokémon for this destination.':eligible>capacity?`Needs ${eligible} available unlocked PC slots; this save has ${capacity}.`:'';return {destinationId:a.id,name:a.name,profile:'swsh',hash:await digest(bytes),rows,capacity,eligible,blocked:rows.length-eligible,problem,recordIds,trainer,transferDate,donor:rows.some(r=>r.ok&&(['firered','leafgreen','ruby','sapphire','emerald','dp','pt','hgss','bw','b2w2'].includes(r.sourceProfile)||String(r.sourceProfile).startsWith('gen1-')||String(r.sourceProfile).startsWith('gen2-')))?donor:null,gen8:true};
  },
  async generateGen9One(plan){
   const a=await this.store.get('archives',plan.destinationId),fresh=await withPlanDate(plan,()=>this.prepareGen9(a,plan.recordIds));if(JSON.stringify(fresh)!==JSON.stringify(plan))fail('The library or plan changed after review. Review again before creating files.');if(fresh.problem)fail(fresh.problem);const original=new Uint8Array(a.bytes),cache=new Map(),sources=[];for(const row of fresh.rows.filter(r=>r.ok)){const legacy=['firered','leafgreen','ruby','sapphire','emerald','dp','pt','hgss','bw','b2w2'].includes(row.sourceProfile)||String(row.sourceProfile).startsWith('gen1-')||String(row.sourceProfile).startsWith('gen2-');if(legacy){const ar=await this.store.get('archives',row.sourceArchiveId),record=await this.store.get('pokemon',row.id),converted=await this.legacyToBDSP(ar,record,fresh.donor,fresh.transferDate);if(converted.hash!==row.sourceHash)fail('Source changed after review.');sources.push((await Gen7To9.convert(converted.mid,fresh.trainer,row.sourceHash,row.id)).raw);continue}let info=cache.get(row.sourceArchiveId);if(!info){const ar=await this.store.get('archives',row.sourceArchiveId),bytes=new Uint8Array(ar.bytes);if(await digest(bytes)!==row.sourceHash)fail('Source changed after review.');info=['xy','oras','sm','usum'].includes(row.sourceProfile)?Gen6Inspect.parse(bytes):row.sourceProfile==='pla'?await Gen8aInspect.parse(bytes):row.sourceProfile==='swsh'?await Gen8Inspect.parse(bytes):row.sourceProfile==='bdsp'?Gen8bInspect.parse(bytes):await Gen9Inspect.parse(bytes);cache.set(row.sourceArchiveId,info)}const m=row.source==='party'?info.party.find(x=>x.slot===row.slot):info.boxes[row.box-1]?.[row.slot-1];if(!m)fail('Source Pokémon is unavailable.');const is6=['xy','oras'].includes(row.sourceProfile),is7=['sm','usum'].includes(row.sourceProfile),mid=is6?Gen6Inspect.decodeRecord(Gen6Inspect.convert6to7(m),807):m;sources.push(row.sourceProfile==='pla'?PLAToHome.convert(m,fresh.trainer,'sv').raw:is6||is7?(await Gen7To9.convert(mid,fresh.trainer,row.sourceHash,row.id)).raw:['swsh','bdsp'].includes(row.sourceProfile)?(await Home8To9.convert(m,fresh.trainer,row.sourceHash,row.id)).raw:m.raw)}const result=await Gen9Copy.insertRecords(original,sources,fresh.transferDate),decoded=await Gen9Inspect.parse(result.bytes),hash=await digest(result.bytes),id=`save:${hash}`,stamp=now(),filename=`${safeName(a.name).replace(/\.[^.]+$/,'')}_library_sv_${hash.slice(0,8)}.bin`,accepted=fresh.rows.filter(r=>r.ok),report={version:1,createdAt:stamp,destinationId:a.id,destinationProfile:'sv',outputId:id,outputHash:hash,filename,inserted:result.inserted.map((x,i)=>({...x,libraryId:accepted[i].id,sourceArchiveId:accepted[i].sourceArchiveId,name:accepted[i].name,species:accepted[i].species})),skipped:fresh.rows.filter(r=>!r.ok).map(({id,name,reason})=>({id,name,reason})),changes:accepted.map(r=>({id:r.id,name:r.name,normalizations:r.normalizations})),verification:'Scarlet / Violet box records and save SHA-256 re-read successfully',worldState:'Selected unlocked box slots, Pokédex entries and the save hash changed; acquisition records were preserved.',intermediateTrainerSource:fresh.donor?{archiveId:fresh.donor.id,name:fresh.donor.name,hash:fresh.donor.hash,trainer:fresh.donor.trainer}:null,emulatorValidated:false};const prev=await this.store.get('archives',id);if(prev)return {id,filename:prev.name,report:prev.report||report,reused:true};const output={id,name:filename,contentHash:hash,profile:'sv',profileName:a.profileName,size:result.bytes.length,bytes:buffer(result.bytes),importedAt:stamp,status:'readable',readStatus:'generated-verified',writeSafety:'test',adapterConfirmed:false,readOnly:true,generated:true,parentArchiveId:a.id,party:decoded.party.length,pc:decoded.boxes.flat().filter(Boolean).length,empty:Gen9Copy.availableSlots(decoded).length,report};const records=[];const add=(m,source,box,slot)=>{const ub=ConverterSpeciesMap.toUnbound(m.nationalId);m.species=ub?UnboundData.species(ub):nationalName(m.nationalId);const r=H.canonicalFrom(m,output,source,box,slot);r.level=null;r.gen9Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};decoded.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));decoded.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));const updates=[];for(let i=0;i<accepted.length;i++){const source=await this.store.get('pokemon',accepted[i].id);if(!source)fail('Source record disappeared before output commit.');const event={type:'materialized',at:stamp,outputHash:hash,archivedOutputId:id,destinationArchiveId:a.id,toProfile:'sv',box:result.inserted[i].box,slot:result.inserted[i].slot,alterations:{}};const updated=clone(source);updated.history=[...(updated.history||[]),event];updates.push(updated);const r=records.find(x=>x.source==='pc'&&x.sourceBox===event.box&&x.sourceSlot===event.slot);if(r){r.derivedFrom=source.id;r.individualKey=identity(source);r.history=[...(source.history||[]),event]}}await this.store.commit([output],[...updates,...records]);return {id,filename,report};
  },
  async generateGen8One(plan){
   const a=await this.store.get('archives',plan.destinationId),fresh=await withPlanDate(plan,()=>this.prepareGen8(a,plan.recordIds));if(JSON.stringify(fresh)!==JSON.stringify(plan))fail('The library or plan changed after review. Review again before creating files.');if(fresh.problem)fail(fresh.problem);const original=new Uint8Array(a.bytes),cache=new Map(),sources=[];for(const row of fresh.rows.filter(r=>r.ok)){const legacy=['firered','leafgreen','ruby','sapphire','emerald','dp','pt','hgss','bw','b2w2'].includes(row.sourceProfile)||String(row.sourceProfile).startsWith('gen1-')||String(row.sourceProfile).startsWith('gen2-');if(legacy){const ar=await this.store.get('archives',row.sourceArchiveId),record=await this.store.get('pokemon',row.id),converted=await this.legacyToBDSP(ar,record,fresh.donor,fresh.transferDate);if(converted.hash!==row.sourceHash)fail('Source changed after review.');sources.push((await Gen7To8.convert(converted.mid,fresh.trainer,row.sourceHash,row.id)).raw);continue}let info=cache.get(row.sourceArchiveId);if(!info){const ar=await this.store.get('archives',row.sourceArchiveId),bytes=new Uint8Array(ar.bytes);if(await digest(bytes)!==row.sourceHash)fail('Source changed after review.');info=['xy','oras','sm','usum'].includes(row.sourceProfile)?Gen6Inspect.parse(bytes):row.sourceProfile==='bdsp'?Gen8bInspect.parse(bytes):row.sourceProfile==='sv'?await Gen9Inspect.parse(bytes):row.sourceProfile==='pla'?await Gen8aInspect.parse(bytes):await Gen8Inspect.parse(bytes);cache.set(row.sourceArchiveId,info)}const m=row.source==='party'?info.party.find(x=>x.slot===row.slot):info.boxes[row.box-1]?.[row.slot-1];if(!m)fail('Source Pokémon is unavailable.');const is6=['xy','oras'].includes(row.sourceProfile),is7=['sm','usum'].includes(row.sourceProfile),mid=is6?Gen6Inspect.decodeRecord(Gen6Inspect.convert6to7(m),807):m;sources.push(row.sourceProfile==='pla'?PLAToHome.convert(mid,fresh.trainer,'swsh').raw:row.sourceProfile==='sv'?Home9To8.convert(mid,fresh.trainer,'swsh').raw:row.sourceProfile==='bdsp'?(await BDSPToSwsh.convert(mid,fresh.trainer,row.sourceHash,row.id)).raw:is6||is7?(await Gen7To8.convert(mid,fresh.trainer,row.sourceHash,row.id)).raw:m.raw)}const result=await Gen8Copy.insertRecords(original,sources,fresh.transferDate),decoded=await Gen8Inspect.parse(result.bytes),hash=await digest(result.bytes),id=`save:${hash}`,stamp=now(),filename=`${safeName(a.name).replace(/\.[^.]+$/,'')}_library_swsh_${hash.slice(0,8)}.bin`,accepted=fresh.rows.filter(r=>r.ok),report={version:1,createdAt:stamp,destinationId:a.id,destinationProfile:'swsh',outputId:id,outputHash:hash,filename,inserted:result.inserted.map((x,i)=>({...x,libraryId:accepted[i].id,sourceArchiveId:accepted[i].sourceArchiveId,name:accepted[i].name,species:accepted[i].species})),skipped:fresh.rows.filter(r=>!r.ok).map(({id,name,reason})=>({id,name,reason})),changes:accepted.map(r=>({id:r.id,name:r.name,normalizations:r.normalizations})),verification:'Sword / Shield box records and save SHA-256 re-read successfully',worldState:'Selected unlocked box slots, Pokédex entries and the save hash changed; acquisition records were preserved.',intermediateTrainerSource:fresh.donor?{archiveId:fresh.donor.id,name:fresh.donor.name,hash:fresh.donor.hash,trainer:fresh.donor.trainer}:null,emulatorValidated:false};const prev=await this.store.get('archives',id);if(prev)return {id,filename:prev.name,report:prev.report||report,reused:true};const output={id,name:filename,contentHash:hash,profile:'swsh',profileName:a.profileName,size:result.bytes.length,bytes:buffer(result.bytes),importedAt:stamp,status:'readable',readStatus:'generated-verified',writeSafety:'test',adapterConfirmed:false,readOnly:true,generated:true,parentArchiveId:a.id,party:decoded.party.length,pc:decoded.boxes.flat().filter(Boolean).length,empty:Gen8Copy.availableSlots(decoded).length,report};const records=[];const add=(m,source,box,slot)=>{const ub=ConverterSpeciesMap.toUnbound(m.nationalId);m.species=ub?UnboundData.species(ub):nationalName(m.nationalId);const r=H.canonicalFrom(m,output,source,box,slot);r.level=null;r.gen8Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};decoded.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));decoded.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));const updates=[];for(let i=0;i<accepted.length;i++){const source=await this.store.get('pokemon',accepted[i].id);if(!source)fail('Source record disappeared before output commit.');const event={type:'materialized',at:stamp,outputHash:hash,archivedOutputId:id,destinationArchiveId:a.id,toProfile:'swsh',box:result.inserted[i].box,slot:result.inserted[i].slot,alterations:{}};const updated=clone(source);updated.history=[...(updated.history||[]),event];updates.push(updated);const r=records.find(x=>x.source==='pc'&&x.sourceBox===event.box&&x.sourceSlot===event.slot);if(r){r.derivedFrom=source.id;r.individualKey=identity(source);r.history=[...(source.history||[]),event]}}await this.store.commit([output],[...updates,...records]);return {id,filename,report};
  },
  async prepareGen8a(a,recordIds){
   if(!a.bytes||!a.readOnly)fail('Re-import the Legends: Arceus destination before creating an output.');const bytes=new Uint8Array(a.bytes),dest=await Gen8aInspect.parse(bytes),trainer=Gen8aCopy.trainerInfo(dest),today=planToday(),transferDate=[today.getUTCFullYear(),today.getUTCMonth()+1,today.getUTCDate()];if(dest.invalidRecords.length)fail('Destination contains invalid Pokémon.');const existing=new Set([...dest.party,...dest.boxes.flat().filter(Boolean)].map(m=>`${m.otid}:${m.pid}:${m.nationalId}`)),used=new Set(),rows=[],all=await this.store.all('pokemon'),byId=new Map(all.map(r=>[r.id,r])),archives=await this.store.all('archives'),byArchive=new Map(archives.map(x=>[x.id,x])),cache=new Map();let donor=null;const candidates=archives.filter(x=>['xy','oras','sm','usum'].includes(x.profile)&&x.bytes).sort((x,y)=>String(x.id).localeCompare(String(y.id)));for(const candidate of(this.bdspDonorId?candidates.filter(x=>x.id===this.bdspDonorId):candidates)){try{const data=new Uint8Array(candidate.bytes);donor={id:candidate.id,name:candidate.name,hash:await digest(data),trainer:Gen6Inspect.trainerInfo(data)};break}catch{}}for(const id of recordIds){const r=byId.get(id);if(!r)fail('A selected record was removed. Review again.');const src=byArchive.get(r.archiveId),legacy=!!src&&(['firered','leafgreen','ruby','sapphire','emerald','dp','pt','hgss','bw','b2w2'].includes(src.profile)||String(src.profile).startsWith('gen1-')||String(src.profile).startsWith('gen2-'));let reason='',hash='',key=`${r.otid}:${r.pid}:${r.nationalId}`;if((!legacy&&!['pla','swsh','bdsp','sv','xy','oras','sm','usum'].includes(src?.profile))||!src.bytes)reason='This source save cannot yet be transferred into Legends: Arceus.';else if(this.drafts.has(id)&&Object.keys(this.drafts.get(id)).length)reason='Clear staged alterations before copying to Legends: Arceus.';else if(legacy){try{if(this.bdspDonorId&&!donor)fail('The selected intermediate trainer save is missing or has invalid trainer data. Choose another save.');const old=await this.legacyToBDSP(src,r,donor,transferDate);hash=old.hash;const why=Gen7ToPLA.restriction(old.mid);if(why)fail(why);const converted=await Gen7ToPLA.convert(old.mid,trainer,hash,r.id);if(!Gen8aCopy.supports(converted))fail('This species or form is not supported by Legends: Arceus.');key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;if(existing.has(key)||used.has(key))fail('This Pokémon is already in the destination save or in your selection.')}catch(e){reason=e.message}}else{try{let info=cache.get(src.id);if(!info){const data=new Uint8Array(src.bytes);info={parsed:['xy','oras','sm','usum'].includes(src.profile)?Gen6Inspect.parse(data):src.profile==='pla'?await Gen8aInspect.parse(data):src.profile==='swsh'?await Gen8Inspect.parse(data):src.profile==='bdsp'?Gen8bInspect.parse(data):await Gen9Inspect.parse(data),hash:await digest(data)};cache.set(src.id,info)}hash=info.hash;const m=r.source==='party'?info.parsed.party.find(x=>x.slot===r.sourceSlot):info.parsed.boxes[r.sourceBox-1]?.[r.sourceSlot-1];if(info.parsed.invalidRecords.length)fail('Source contains invalid Pokémon.');if(!m||m.nationalId!==r.nationalId||m.pid!==r.pid||m.otid!==r.otid||!same(m.raw,r.representations?.[src.profile]?.raw||[]))fail('Source record changed; re-import the save.');if(src.profile!=='pla'){const is6=['xy','oras'].includes(src.profile),is7=['sm','usum'].includes(src.profile);if(is6){const why=Gen6Inspect.compatibility(src.profile,'usum',m);if(why)fail(why)}const mid=is6?Gen6Inspect.decodeRecord(Gen6Inspect.convert6to7(m),807):m,why=is6||is7?Gen7ToPLA.restriction(mid):HomeToPLA.restriction(mid,src.profile);if(why)fail(why);const converted=is6||is7?await Gen7ToPLA.convert(mid,trainer,hash,r.id):HomeToPLA.convert(mid,trainer,src.profile);if(!Gen8aCopy.supports(converted))fail('This species or form is not supported by Legends: Arceus.');key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;r.plaGeneratedSize=converted.generatedSize===true}else if(!Gen8aCopy.supports(m))fail('This species, form, or egg is not supported by Legends: Arceus.');if(existing.has(key)||used.has(key))fail('This Pokémon is already in the destination save or in your selection.')}catch(e){reason=e.message}}if(!reason)used.add(key);rows.push({id:r.id,sourceArchiveId:r.archiveId,sourceProfile:src?.profile,sourceHash:hash,name:r.nickname,species:r.species,source:r.source,box:r.sourceBox,slot:r.sourceSlot,ok:!reason,reason,normalizations:reason?[]:[...(legacy?[`Intermediate transfer trainer ${donor.trainer.name}, country ${donor.trainer.country}, region ${donor.trainer.region}, and console region ${donor.trainer.consoleRegion} come from ${donor.name}.`,'Virtual Console, Pal Park, Poké Transfer and Poké Transporter steps apply where relevant; personality, moves, and transfer metadata can change.']:[]),...(src.profile==='pla'?[]:[...(['xy','oras'].includes(src.profile)?['Generation VI to VII conversion updates markings, applicable abilities, move PP and transfer memory.']:[]),...(legacy||['xy','oras','sm','usum'].includes(src.profile)?['Height and weight are generated deterministically for this source record.']:[]),'Simulated HOME-style conversion; no new Pokémon HOME tracker is issued.','Moves reset to Legends: Arceus level-up moves; held items are removed, effort levels start at zero, and size is recalculated.',...(r.plaGeneratedSize?['Source size values are missing; neutral height and weight are assigned.']:[])]),'The destination trainer becomes the handling trainer where appropriate.','Research counters, obtained forms and size records are updated.']})}const eligible=rows.filter(r=>r.ok).length,capacity=Gen8aCopy.availableSlots(dest).length,problem=!eligible?'No eligible Pokémon for this destination.':eligible>capacity?`Needs ${eligible} available unlocked pasture slots; this save has ${capacity}.`:'';return {destinationId:a.id,name:a.name,profile:'pla',hash:await digest(bytes),rows,capacity,eligible,blocked:rows.length-eligible,problem,recordIds,trainer,transferDate,donor:rows.some(r=>r.ok&&(['firered','leafgreen','ruby','sapphire','emerald','dp','pt','hgss','bw','b2w2'].includes(r.sourceProfile)||String(r.sourceProfile).startsWith('gen1-')||String(r.sourceProfile).startsWith('gen2-')))?donor:null,gen8a:true};
  },
  async generateGen8aOne(plan){
   const a=await this.store.get('archives',plan.destinationId),fresh=await withPlanDate(plan,()=>this.prepareGen8a(a,plan.recordIds));if(JSON.stringify(fresh)!==JSON.stringify(plan))fail('The library or plan changed after review. Review again before creating files.');if(fresh.problem)fail(fresh.problem);const original=new Uint8Array(a.bytes),cache=new Map(),sources=[];for(const row of fresh.rows.filter(r=>r.ok)){const legacy=['firered','leafgreen','ruby','sapphire','emerald','dp','pt','hgss','bw','b2w2'].includes(row.sourceProfile)||String(row.sourceProfile).startsWith('gen1-')||String(row.sourceProfile).startsWith('gen2-');if(legacy){const ar=await this.store.get('archives',row.sourceArchiveId),record=await this.store.get('pokemon',row.id),converted=await this.legacyToBDSP(ar,record,fresh.donor,fresh.transferDate);if(converted.hash!==row.sourceHash)fail('Source changed after review.');sources.push((await Gen7ToPLA.convert(converted.mid,fresh.trainer,row.sourceHash,row.id)).raw);continue}let info=cache.get(row.sourceArchiveId);if(!info){const ar=await this.store.get('archives',row.sourceArchiveId),bytes=new Uint8Array(ar.bytes);if(await digest(bytes)!==row.sourceHash)fail('Source changed after review.');info=['xy','oras','sm','usum'].includes(row.sourceProfile)?Gen6Inspect.parse(bytes):row.sourceProfile==='pla'?await Gen8aInspect.parse(bytes):row.sourceProfile==='swsh'?await Gen8Inspect.parse(bytes):row.sourceProfile==='bdsp'?Gen8bInspect.parse(bytes):await Gen9Inspect.parse(bytes);cache.set(row.sourceArchiveId,info)}const m=row.source==='party'?info.party.find(x=>x.slot===row.slot):info.boxes[row.box-1]?.[row.slot-1];if(!m)fail('Source Pokémon is unavailable.');const is6=['xy','oras'].includes(row.sourceProfile),is7=['sm','usum'].includes(row.sourceProfile),mid=is6?Gen6Inspect.decodeRecord(Gen6Inspect.convert6to7(m),807):m;sources.push(row.sourceProfile==='pla'?m.raw:is6||is7?(await Gen7ToPLA.convert(mid,fresh.trainer,row.sourceHash,row.id)).raw:HomeToPLA.convert(mid,fresh.trainer,row.sourceProfile).raw)}const result=await Gen8aCopy.insertRecords(original,sources),decoded=await Gen8aInspect.parse(result.bytes),hash=await digest(result.bytes),id=`save:${hash}`,stamp=now(),filename=`${safeName(a.name).replace(/\.[^.]+$/,'')}_library_pla_${hash.slice(0,8)}.bin`,accepted=fresh.rows.filter(r=>r.ok),report={version:1,createdAt:stamp,destinationId:a.id,destinationProfile:'pla',outputId:id,outputHash:hash,filename,inserted:result.inserted.map((x,i)=>({...x,libraryId:accepted[i].id,sourceArchiveId:accepted[i].sourceArchiveId,name:accepted[i].name,species:accepted[i].species})),skipped:fresh.rows.filter(r=>!r.ok).map(({id,name,reason})=>({id,name,reason})),changes:accepted.map(r=>({id:r.id,name:r.name,normalizations:r.normalizations})),verification:'Pasture records and save SHA-256 re-read successfully',worldState:'Selected unlocked pasture slots, research Pokédex and save hash changed.',intermediateTrainerSource:fresh.donor?{archiveId:fresh.donor.id,name:fresh.donor.name,hash:fresh.donor.hash,trainer:fresh.donor.trainer}:null,emulatorValidated:false};const prev=await this.store.get('archives',id);if(prev)return {id,filename:prev.name,report:prev.report||report,reused:true};const output={id,name:filename,contentHash:hash,profile:'pla',profileName:a.profileName,size:result.bytes.length,bytes:buffer(result.bytes),importedAt:stamp,status:'readable',readStatus:'generated-verified',writeSafety:'test',adapterConfirmed:false,readOnly:true,generated:true,parentArchiveId:a.id,party:decoded.party.length,pc:decoded.boxes.flat().filter(Boolean).length,empty:Gen8aCopy.availableSlots(decoded).length,report};const records=[];const add=(m,source,box,slot)=>{m.species=Gen8aInspect.name(m.nationalId);const r=H.canonicalFrom(m,output,source,box,slot);r.level=null;r.gen8Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};decoded.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));decoded.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));const updates=[];for(let i=0;i<accepted.length;i++){const source=await this.store.get('pokemon',accepted[i].id);if(!source)fail('Source record disappeared before output commit.');const event={type:'materialized',at:stamp,outputHash:hash,archivedOutputId:id,destinationArchiveId:a.id,toProfile:'pla',box:result.inserted[i].box,slot:result.inserted[i].slot,alterations:{}};const updated=clone(source);updated.history=[...(updated.history||[]),event];updates.push(updated);const r=records.find(x=>x.source==='pc'&&x.sourceBox===event.box&&x.sourceSlot===event.slot);if(r){r.derivedFrom=source.id;r.individualKey=identity(source);r.history=[...(source.history||[]),event]}}await this.store.commit([output],[...updates,...records]);return {id,filename,report};
  },
  async prepareGen8b(a,recordIds){

   if(!a.bytes||!a.readOnly)fail('Re-import the BDSP destination before creating an output.');const bytes=new Uint8Array(a.bytes),dest=Gen8bInspect.parse(bytes),trainer=Gen8bInspect.trainerInfo(bytes),today=planToday(),transferDate=[today.getUTCFullYear(),today.getUTCMonth()+1,today.getUTCDate()];if(dest.invalidRecords.length)fail('Destination contains invalid Pokémon.');const existing=new Set([...dest.party,...dest.boxes.flat().filter(Boolean)].map(m=>`${m.otid}:${m.pid}:${m.nationalId}`)),used=new Set(),rows=[],all=await this.store.all('pokemon'),byId=new Map(all.map(r=>[r.id,r])),archives=await this.store.all('archives'),byArchive=new Map(archives.map(x=>[x.id,x])),cache=new Map();let donor=null;const donorCandidates=archives.filter(x=>['xy','oras','sm','usum'].includes(x.profile)&&x.bytes).sort((x,y)=>String(x.id).localeCompare(String(y.id)));for(const candidate of (this.bdspDonorId?donorCandidates.filter(x=>x.id===this.bdspDonorId):donorCandidates)){try{const data=new Uint8Array(candidate.bytes),intermediateTrainer=Gen6Inspect.trainerInfo(data);donor={id:candidate.id,name:candidate.name,hash:await digest(data),trainer:intermediateTrainer};break}catch{}}

   for(const id of recordIds){

    const r=byId.get(id);if(!r)fail('A selected record was removed. Review again.');const src=byArchive.get(r.archiveId),isGen6=['xy','oras'].includes(src?.profile),isGen7=['sm','usum'].includes(src?.profile),isGen8=src?.profile==='swsh',isGen9=src?.profile==='sv',isPLA=src?.profile==='pla',isLegacy=!!src&&(['firered','leafgreen','ruby','sapphire','emerald','dp','pt','hgss','bw','b2w2'].includes(src.profile)||String(src.profile).startsWith('gen1-')||String(src.profile).startsWith('gen2-'));let reason='',hash='',key=`${r.otid}:${r.pid}:${r.nationalId}`,normalizations=[];

    if((src?.profile!=='bdsp'&&!isGen6&&!isGen7&&!isGen8&&!isGen9&&!isPLA&&!isLegacy)||!src.bytes)reason='This source save cannot yet be transferred to BDSP.';

    else if(this.drafts.has(id)&&Object.keys(this.drafts.get(id)).length)reason='Clear staged alterations before copying to BDSP.';

    else if(isLegacy){try{if(this.bdspDonorId&&!donor)fail('The selected intermediate trainer save is missing or has invalid trainer data. Choose another save.');const legacy=await this.legacyToBDSP(src,r,donor,transferDate);hash=legacy.hash;reason=Gen7To8b.restriction(legacy.mid);if(reason)throw Error(reason);const converted=await Gen7To8b.convert(legacy.mid,trainer,hash,r.id);key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;normalizations=[`Intermediate transfer trainer ${donor.trainer.name}, country ${donor.trainer.country}, region ${donor.trainer.region}, and console region ${donor.trainer.consoleRegion} come from ${donor.name}.`,...(legacy.is1||legacy.is2?['Virtual Console transfer generates a new personality, encryption constant and IVs while preserving DV-derived shiny status and gender.']:['Pal Park / Poké Transfer / Poké Transporter steps apply where relevant; held items and incompatible moves may be removed, friendship and transfer metadata updated.','Generation VI to VII conversion updates markings, applicable abilities, move PP and transfer memory.']),'Simulated HOME-style conversion; no Pokémon HOME tracker is issued.','Moves reset to BDSP level-up moves and PP is restored; held items are removed.','Height and weight are regenerated.','The destination trainer becomes the handling trainer where appropriate.','Pokédex entries are updated; acquisition records remain unchanged.'];if(legacy.is1||legacy.is2){const version=src.vcSourceVersion??(legacy.is1?35:src.profile.startsWith('gen2-c-')?41:40),game=({35:'Red',36:src.profile.endsWith('-jp')?'Green':'Blue',37:'Blue (Japan)',38:'Yellow',39:'Gold',40:'Silver',41:'Crystal'})[version];normalizations.push(`Source game: ${game}${src.vcSourceVersion?' (selected)':' (default; choose the game in Collected saves)'}.${legacy.is2?' Crystal caught data can override this selection.':''}`)}if(legacy.m.pid!==undefined&&legacy.m.pid!==converted.pid)normalizations.push('Personality ID changes to preserve the original shiny status.');if(legacy.m.evs&&Object.values(legacy.m.evs).some(x=>x>252))normalizations.push('EVs above 252 are capped.');if(legacy.m.nickname!==converted.nickname)normalizations.push(`Nickname changes from ${legacy.m.nickname} to ${converted.nickname} during conversion.`);if(existing.has(key)||used.has(key))reason='This Pokémon is already in the destination save or in your selection.'}catch(e){reason=e.message}}
    else{let info=cache.get(src.id);if(!info){const data=new Uint8Array(src.bytes);info={parsed:isGen6||isGen7?Gen6Inspect.parse(data):isGen8?await Gen8Inspect.parse(data):isGen9?await Gen9Inspect.parse(data):isPLA?await Gen8aInspect.parse(data):Gen8bInspect.parse(data),hash:await digest(data)};cache.set(src.id,info)}hash=info.hash;const m=r.source==='party'?info.parsed.party.find(x=>x.slot===r.sourceSlot):info.parsed.boxes[r.sourceBox-1]?.[r.sourceSlot-1];

     if(info.parsed.invalidRecords.length)reason='Source contains invalid Pokémon.';

     else if(!m||m.nationalId!==r.nationalId||m.pid!==r.pid||m.otid!==r.otid||!same(m.raw,r.representations?.[src.profile]?.raw||[]))reason='Source record changed; re-import the save.';

     else if(isPLA){reason=PLAToHome.restriction(m,'bdsp');if(!reason)try{const converted=PLAToHome.convert(m,trainer,'bdsp');key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;normalizations=['Simulated HOME-style conversion; no new Pokémon HOME tracker is issued.','Moves reset to BDSP level-up moves and PP is restored; held items are removed.','Legends effort levels and move mastery are not retained; Alpha status is represented as an Alpha mark where supported.','The destination trainer becomes the handling trainer where appropriate.','Pokédex entries are updated; acquisition records remain unchanged.'];if(m.form!==converted.form)normalizations.push(`Form changes from ${m.form} to ${converted.form}.`)}catch(e){reason=e.message}}
     else if(isGen9){reason=Home9To8.restriction(m,'bdsp');if(!reason)try{const converted=Home9To8.convert(m,trainer,'bdsp');key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;normalizations=['Simulated HOME-style conversion; no new Pokémon HOME tracker is issued.','Moves reset to BDSP level-up moves and PP is restored; held items are removed.','Scarlet / Violet scale becomes height; Tera-specific data is not retained.','The destination trainer becomes the handling trainer where appropriate.','Pokédex entries are updated; acquisition records remain unchanged.'];if(m.form!==converted.form)normalizations.push(`Form changes from ${m.form} to ${converted.form}.`)}catch(e){reason=e.message}}
     else if(isGen8){reason=SwshToBDSP.restriction(m);if(!reason)try{const converted=await SwshToBDSP.convert(m,trainer,hash,r.id);key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;normalizations=['Simulated HOME-style conversion; no new Pokémon HOME tracker is issued.','Moves reset to BDSP level-up moves and PP is restored; held items are removed.','The destination trainer becomes the handling trainer where appropriate.','Pokédex entries are updated; acquisition records remain unchanged.'];if(converted.generatedSize)normalizations.push('Height and weight are regenerated because both were zero.');if(m.form!==converted.form)normalizations.push(`Form changes from ${m.form} to ${converted.form}.`)}catch(e){reason=e.message}}
     else if(isGen6||isGen7){reason=isGen6?Gen6Inspect.compatibility(src.profile,'usum',m):'';if(!reason)try{const mid=isGen6?Gen6Inspect.decodeRecord(Gen6Inspect.convert6to7(m),807):m;reason=Gen7To8b.restriction(mid);if(reason)throw Error(reason);const converted=await Gen7To8b.convert(mid,trainer,hash,r.id);key=`${converted.otid}:${converted.pid}:${converted.nationalId}`;normalizations=['Simulated HOME-style conversion; no Pokémon HOME tracker is issued.','Moves reset to BDSP level-up moves and PP is restored; held items are removed.','Height and weight are regenerated.','The destination trainer becomes the handling trainer where appropriate.','Pokédex entries are updated; acquisition records remain unchanged.'];if(isGen6)normalizations.unshift('Generation VI to VII conversion updates markings, applicable abilities, move PP and transfer memory.');if(m.form!==converted.form)normalizations.push(`Form changes from ${m.form} to ${converted.form}.`);if(m.nickname!==converted.nickname)normalizations.push(`Nickname changes from ${m.nickname} to ${converted.nickname} during conversion.`)}catch(e){reason=e.message}}

     else if(!Gen8bCopy.supports(m))reason='This species or form is not supported in BDSP.';

     else normalizations=['The destination trainer becomes the handling trainer where appropriate.',...(r.isEgg?['A newly traded egg records the review date and link-trade location; eggs do not update the Pokédex.']:['Pokédex entries are updated; acquisition records remain unchanged.'])];

     if(!reason&&(existing.has(key)||used.has(key)))reason='This Pokémon is already in the destination save or in your selection.';

    }

    if(!reason)used.add(key);rows.push({id:r.id,sourceArchiveId:r.archiveId,sourceProfile:src?.profile,sourceHash:hash,name:r.nickname,species:r.species,source:r.source,box:r.sourceBox,slot:r.sourceSlot,ok:!reason,reason,normalizations:reason?[]:normalizations,alterations:{},fingerprint:JSON.stringify(Object.fromEntries(Object.entries(r).filter(([key])=>key!=='history'&&key!=='representations')))});

   }

   const eligible=rows.filter(r=>r.ok).length,capacity=Gen8bCopy.availableSlots(bytes).length,problem=!eligible?'No eligible Pokémon for this destination.':eligible>capacity?`Needs ${eligible} available unlocked PC slots; this save has ${capacity}.`:'';return {destinationId:a.id,name:a.name,profile:'bdsp',hash:await digest(bytes),rows,capacity,eligible,blocked:rows.length-eligible,problem,recordIds,trainer,transferDate,donor:rows.some(r=>r.ok&&(['firered','leafgreen','ruby','sapphire','emerald','dp','pt','hgss','bw','b2w2'].includes(r.sourceProfile)||String(r.sourceProfile).startsWith('gen1-')||String(r.sourceProfile).startsWith('gen2-')))?donor:null,gen8b:true};

  },

  async generateGen8bOne(plan){

   const a=await this.store.get('archives',plan.destinationId),fresh=await withPlanDate(plan,()=>this.prepareGen8b(a,plan.recordIds));if(JSON.stringify(fresh)!==JSON.stringify(plan))fail('The library or plan changed after review. Review again before creating files.');if(fresh.problem)fail(fresh.problem);const original=new Uint8Array(a.bytes),cache=new Map(),sources=[];for(const row of fresh.rows.filter(r=>r.ok)){const legacy=['firered','leafgreen','ruby','sapphire','emerald','dp','pt','hgss','bw','b2w2'].includes(row.sourceProfile)||String(row.sourceProfile).startsWith('gen1-')||String(row.sourceProfile).startsWith('gen2-');if(legacy){const ar=await this.store.get('archives',row.sourceArchiveId),record=await this.store.get('pokemon',row.id),converted=await this.legacyToBDSP(ar,record,fresh.donor,fresh.transferDate);if(converted.hash!==row.sourceHash)fail('Source changed after review.');sources.push((await Gen7To8b.convert(converted.mid,fresh.trainer,row.sourceHash,row.id)).raw);continue}let info=cache.get(row.sourceArchiveId);if(!info){const ar=await this.store.get('archives',row.sourceArchiveId),bytes=new Uint8Array(ar.bytes);if(await digest(bytes)!==row.sourceHash)fail('Source changed after review.');info=['xy','oras','sm','usum'].includes(row.sourceProfile)?Gen6Inspect.parse(bytes):row.sourceProfile==='swsh'?await Gen8Inspect.parse(bytes):row.sourceProfile==='sv'?await Gen9Inspect.parse(bytes):row.sourceProfile==='pla'?await Gen8aInspect.parse(bytes):Gen8bInspect.parse(bytes);cache.set(row.sourceArchiveId,info)}const m=row.source==='party'?info.party.find(x=>x.slot===row.slot):info.boxes[row.box-1]?.[row.slot-1];if(!m)fail('Source Pokémon is unavailable.');const gen6=['xy','oras'].includes(row.sourceProfile),gen7=['sm','usum'].includes(row.sourceProfile),mid=gen6?Gen6Inspect.decodeRecord(Gen6Inspect.convert6to7(m),807):m;sources.push(row.sourceProfile==='pla'?PLAToHome.convert(mid,fresh.trainer,'bdsp').raw:row.sourceProfile==='sv'?Home9To8.convert(mid,fresh.trainer,'bdsp').raw:row.sourceProfile==='swsh'?(await SwshToBDSP.convert(mid,fresh.trainer,row.sourceHash,row.id)).raw:gen6||gen7?(await Gen7To8b.convert(mid,fresh.trainer,row.sourceHash,row.id)).raw:m.raw)}const result=Gen8bCopy.insertRecords(original,sources,fresh.transferDate),decoded=Gen8bInspect.parse(result.bytes),hash=await digest(result.bytes),id=`save:${hash}`,stamp=now(),filename=`${safeName(a.name).replace(/\.[^.]+$/,'')}_library_bdsp_${hash.slice(0,8)}.bin`,accepted=fresh.rows.filter(r=>r.ok),report={version:1,createdAt:stamp,destinationId:a.id,destinationProfile:'bdsp',outputId:id,outputHash:hash,filename,inserted:result.inserted.map((x,i)=>({...x,libraryId:accepted[i].id,sourceArchiveId:accepted[i].sourceArchiveId,name:accepted[i].name,species:accepted[i].species})),skipped:fresh.rows.filter(r=>!r.ok).map(({id,name,reason})=>({id,name,reason})),changes:accepted.map(r=>({id:r.id,name:r.name,normalizations:r.normalizations})),verification:'BDSP box records and save MD5 re-read successfully',worldState:'Selected unlocked box slots, Pokédex entries, Spinda pattern data where applicable, and the save checksum changed; acquisition records were preserved.',intermediateTrainerSource:fresh.donor?{archiveId:fresh.donor.id,name:fresh.donor.name,hash:fresh.donor.hash,trainer:fresh.donor.trainer}:null,emulatorValidated:false};const prev=await this.store.get('archives',id);if(prev)return {id,filename:prev.name,report:prev.report||report,reused:true};const output={id,name:filename,contentHash:hash,profile:'bdsp',profileName:a.profileName,size:result.bytes.length,bytes:buffer(result.bytes),importedAt:stamp,status:'readable',readStatus:'generated-verified',writeSafety:'test',adapterConfirmed:false,readOnly:true,generated:true,parentArchiveId:a.id,party:decoded.party.length,pc:decoded.boxes.flat().filter(Boolean).length,empty:Gen8bCopy.availableSlots(result.bytes).length,report};const records=[];const add=(m,source,box,slot)=>{const ub=ConverterSpeciesMap.toUnbound(m.nationalId);m.species=ub?UnboundData.species(ub):nationalName(m.nationalId);const r=H.canonicalFrom(m,output,source,box,slot);r.level=null;r.gen8Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};decoded.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));decoded.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));const updates=[];for(let i=0;i<accepted.length;i++){const source=await this.store.get('pokemon',accepted[i].id);if(!source)fail('Source record disappeared before output commit.');const event={type:'materialized',at:stamp,outputHash:hash,archivedOutputId:id,destinationArchiveId:a.id,toProfile:'bdsp',box:result.inserted[i].box,slot:result.inserted[i].slot,alterations:{}};const updated=clone(source);updated.history=[...(updated.history||[]),event];updates.push(updated);const r=records.find(x=>x.source==='pc'&&x.sourceBox===event.box&&x.sourceSlot===event.slot);if(r){r.derivedFrom=source.id;r.individualKey=identity(source);r.history=[...(source.history||[]),event]}}await this.store.commit([output],[...updates,...records]);return {id,filename,report};

  },

  async prepareGen7b(a,recordIds){

   if(!a.bytes||!a.readOnly)fail('Re-import the Let’s Go destination before creating an output.');const bytes=new Uint8Array(a.bytes),dest=Gen7bInspect.validateAppend(bytes),dex=Gen7bInspect.dexStatus(bytes),trainer=Gen7bInspect.trainerInfo(bytes),today=planToday(),transferDate=[today.getUTCFullYear(),today.getUTCMonth()+1,today.getUTCDate()],existing=new Set([...dest.party,...dest.boxes.flat().filter(Boolean)].map(m=>`${m.otid}:${m.pid}:${m.nationalId}`)),used=new Set(),rows=[],all=await this.store.all('pokemon'),byId=new Map(all.map(r=>[r.id,r])),archives=await this.store.all('archives'),byArchive=new Map(archives.map(x=>[x.id,x])),cache=new Map();

   for(const id of recordIds){const r=byId.get(id);if(!r)fail('A selected record was removed. Review again.');const src=byArchive.get(r.archiveId);let reason='',hash='',key=`${r.otid}:${r.pid}:${r.nationalId}`;if(src?.profile!=='lgpe'||!src.bytes)reason='Only Let’s Go source Pokémon can be copied into this destination.';else if(this.drafts.has(id)&&Object.keys(this.drafts.get(id)).length)reason='Clear staged alterations before copying to Let’s Go.';else{let info=cache.get(src.id);if(!info){const data=new Uint8Array(src.bytes);info={parsed:Gen7bInspect.parse(data),hash:await digest(data)};cache.set(src.id,info)}hash=info.hash;const m=r.source==='party'?info.parsed.party.find(x=>x.slot===r.sourceSlot):info.parsed.boxes[r.sourceBox-1]?.[r.sourceSlot-1];if(info.parsed.invalidRecords.length||info.parsed.count!==info.parsed.occupied)reason='Source collection is inconsistent.';else if(!m||m.nationalId!==r.nationalId||m.pid!==r.pid||m.otid!==r.otid||!same(m.raw,r.representations?.lgpe?.raw||[]))reason='Source record changed; re-import the save.';else if(Gen7bInspect.restriction(m))reason=Gen7bInspect.restriction(m);else if(existing.has(key)||used.has(key))reason='This Pokémon is already in the destination save or in your selection.'}if(!reason)used.add(key);rows.push({id:r.id,sourceArchiveId:r.archiveId,sourceProfile:src?.profile,sourceHash:hash,name:r.nickname,species:r.species,source:r.source,box:r.sourceBox,slot:r.sourceSlot,ok:!reason,reason,normalizations:reason?[]:['The destination trainer becomes the handling trainer where appropriate; friendship and received date are updated as needed.',dex.available?'The destination Pokédex is updated; capture statistics remain unchanged.':'The destination Pokédex is not initialized and remains unchanged; capture statistics remain unchanged.'],alterations:{},fingerprint:JSON.stringify(Object.fromEntries(Object.entries(r).filter(([key])=>key!=='history'&&key!=='representations')))});}

   const eligible=rows.filter(r=>r.ok).length,capacity=dest.empty,problem=!eligible?'No eligible Pokémon for this destination.':eligible>capacity?`Needs ${eligible} empty collection slots; this save has ${capacity}.`:'';return {destinationId:a.id,name:a.name,profile:'lgpe',hash:await digest(bytes),rows,capacity,eligible,blocked:rows.length-eligible,problem,recordIds,trainer,transferDate,dexAvailable:dex.available,gen7b:true};

  },

  async generateGen7bOne(plan){

   const a=await this.store.get('archives',plan.destinationId),fresh=await withPlanDate(plan,()=>this.prepareGen7b(a,plan.recordIds));if(JSON.stringify(fresh)!==JSON.stringify(plan))fail('The library or plan changed after review. Review again before creating files.');if(fresh.problem)fail(fresh.problem);const original=new Uint8Array(a.bytes),cache=new Map(),sources=[];for(const row of fresh.rows.filter(r=>r.ok)){let bytes=cache.get(row.sourceArchiveId);if(!bytes){const ar=await this.store.get('archives',row.sourceArchiveId);bytes=new Uint8Array(ar.bytes);if(await digest(bytes)!==row.sourceHash)fail('Source changed after review.');cache.set(row.sourceArchiveId,bytes)}sources.push({bytes,location:row.source==='party'?{party:true,slot:row.slot}:{box:row.box,slot:row.slot}})}const result=Gen7bInspect.insertMultiple(sources,original,fresh.transferDate),decoded=Gen7bInspect.parse(result.bytes),hash=await digest(result.bytes),id=`save:${hash}`,stamp=now(),filename=`${safeName(a.name).replace(/\.[^.]+$/,'')}_library_lgpe_${hash.slice(0,8)}.bin`,accepted=fresh.rows.filter(r=>r.ok),report={version:1,createdAt:stamp,destinationId:a.id,destinationProfile:'lgpe',outputId:id,outputHash:hash,filename,inserted:result.inserted.map((x,i)=>({...x,libraryId:accepted[i].id,sourceArchiveId:accepted[i].sourceArchiveId,name:accepted[i].name,species:accepted[i].species})),skipped:fresh.rows.filter(r=>!r.ok).map(({id,name,reason})=>({id,name,reason})),changes:accepted.map(r=>({id:r.id,name:r.name,normalizations:r.normalizations})),verification:result.dexUpdated?'Let’s Go collection and Pokédex checksums re-read successfully':'Let’s Go collection records and checksums re-read successfully',worldState:result.dexUpdated?'Appended collection records, collection count, Pokédex entries and affected checksums changed; capture statistics were preserved.':'Appended collection records, collection count and affected checksums changed; uninitialized Pokédex and capture statistics were preserved.',emulatorValidated:false};const prev=await this.store.get('archives',id);if(prev)return {id,filename:prev.name,report:prev.report||report,reused:true};const output={id,name:filename,contentHash:hash,profile:'lgpe',profileName:a.profileName,size:result.bytes.length,bytes:buffer(result.bytes),importedAt:stamp,status:'readable',readStatus:'generated-verified',writeSafety:'test',adapterConfirmed:false,readOnly:true,generated:true,parentArchiveId:a.id,party:decoded.party.length,pc:decoded.boxes.flat().filter(Boolean).length,empty:decoded.empty,report};const records=[];const add=(m,source,box,slot)=>{const ub=ConverterSpeciesMap.toUnbound(m.nationalId);m.species=ub?UnboundData.species(ub):nationalName(m.nationalId);const r=H.canonicalFrom(m,output,source,box,slot);r.level=null;r.gen7Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};decoded.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));decoded.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));const updates=[];for(let i=0;i<accepted.length;i++){const source=await this.store.get('pokemon',accepted[i].id);if(!source)fail('Source record disappeared before output commit.');const event={type:'materialized',at:stamp,outputHash:hash,archivedOutputId:id,destinationArchiveId:a.id,toProfile:'lgpe',box:result.inserted[i].box,slot:result.inserted[i].slot,alterations:{}};const updated=clone(source);updated.history=[...(updated.history||[]),event];updates.push(updated);const r=records.find(x=>x.source==='pc'&&x.sourceBox===event.box&&x.sourceSlot===event.slot);if(r){r.derivedFrom=source.id;r.individualKey=identity(source);r.history=[...(source.history||[]),event]}}await this.store.commit([output],[...updates,...records]);return {id,filename,report};

  },

  async prepareGen1(a,recordIds){

   if(!a?.bytes||!a.readOnly)fail('Re-import the Generation I destination before creating an output.');const bytes=new Uint8Array(a.bytes),dest=Gen1Inspect.parse(bytes),progress=this.progressFor(a,bytes);if(dest.profile!==a.profile||dest.invalidRecords.length)fail('Destination format changed or contains invalid Pokémon data.');

   const existing=new Set([...dest.party,...dest.boxes.flat().filter(Boolean)].map(Gen1Inspect.identity)),used=new Set(),rows=[],records=await this.store.all('pokemon'),byId=new Map(records.map(r=>[r.id,r])),archives=await this.store.all('archives'),byArchive=new Map(archives.map(x=>[x.id,x])),cache=new Map();

   for(const id of recordIds){const r=byId.get(id);if(!r)fail('A selected record was removed. Review again.');const src=byArchive.get(r.archiveId);let reason='',hash='',key='',lv=null;if(!src?.bytes||!String(src.profile).startsWith('gen1-')&&!String(src.profile).startsWith('gen2-'))reason='Only Generation I and II source saves are supported.';else if(this.drafts.has(id)&&Object.keys(this.drafts.get(id)).length)reason='Clear staged alterations; Generation I and II transfers do not support alterations.';else{const isGen2=String(src.profile).startsWith('gen2-');reason=isGen2?Gen1Inspect.compatibilityGen2(src.profile,a.profile):Gen1Inspect.compatibility(src.profile,a.profile);if(!reason){let info=cache.get(src.id);if(!info){const data=new Uint8Array(src.bytes);info={parsed:isGen2?Gen2Inspect.parse(data):Gen1Inspect.parse(data),hash:await digest(data)};cache.set(src.id,info)}hash=info.hash;const m=r.source==='party'?info.parsed.party.find(x=>x.slot===r.sourceSlot):info.parsed.boxes[r.sourceBox-1]?.[r.sourceSlot-1];if(info.parsed.invalidRecords.length)reason='Source contains invalid Pokémon or box data.';else if(!m||m.nationalId!==r.nationalId||m.otid!==r.otid||m.nickname!==r.nickname||!same(m.raw.slice(0,isGen2?32:33),(r.representations?.[src.profile]?.raw||[]).slice(0,isGen2?32:33)))reason='Source record changed; re-import the save.';else if(isGen2&&Gen2To1.restriction(m))reason=Gen2To1.restriction(m);else{const conv=isGen2?Gen2To1.convert(m):m,floor=isGen2?SaveProgress.metFloor(2,m):0;key=Gen1Inspect.identity(conv);lv=this.levelRow(1,conv,progress,floor);const ckey=lv?.capped?Gen1Inspect.identity(SaveProgress.capMon(1,conv,progress.level,floor)):key;if(!this.allowClones&&(existing.has(key)||used.has(key)||existing.has(ckey)))reason='This Pokémon is already in the destination save or in your selection.';}}}

    if(!reason)used.add(key);rows.push({id:r.id,sourceArchiveId:r.archiveId,sourceHash:hash,name:r.nickname,species:r.species,source:r.source,box:r.sourceBox,slot:r.sourceSlot,ok:!reason,reason,normalizations:!reason&&String(src.profile).startsWith('gen2-')?['Generation II held item becomes a catch-rate value; friendship, Pokérus and caught data cannot be stored in Generation I; names may be re-encoded.']:[],levels:reason?null:lv,alterations:{},fingerprint:JSON.stringify(Object.fromEntries(Object.entries(r).filter(([key])=>key!=='history'&&key!=='representations')))});

   }

   const eligible=rows.filter(r=>r.ok).length,capacity=Gen1Inspect.capacity(dest),problem=!eligible?'No eligible Pokémon for this destination.':eligible>capacity?`Needs ${eligible} empty PC slots; this save has ${capacity}.${dest.initialized?'':' Red, Blue and Yellow only set up the other PC boxes after you first change box in the game; change box once in the game and save to unlock the other 11 boxes.'}`:'';/* a new Gen I game has only its current box (what-if A5) */return {destinationId:a.id,name:a.name,profile:a.profile,hash:await digest(bytes),rows,capacity,eligible,blocked:rows.length-eligible,problem,recordIds,allowClones:this.allowClones,warnings:[...dest.warnings.map(w=>`Destination: ${w}`),...Array.from(cache,([id,info])=>info.parsed.warnings.map(w=>`${byArchive.get(id)?.name||"Source"}: ${w}`)).flat()],progress,keepLevels:this.keepLevels,gen1:true};

  },

  async generateGen1One(plan){

   const a=await this.store.get('archives',plan.destinationId),fresh=await withPlanDate(plan,()=>this.prepareGen1(a,plan.recordIds));if(JSON.stringify(fresh)!==JSON.stringify(plan))fail('The library or plan changed after review. Review again before creating files.');if(fresh.problem)fail(fresh.problem);

   const original=new Uint8Array(a.bytes),cache=new Map(),sources=[];for(const row of fresh.rows.filter(r=>r.ok)){let bytes=cache.get(row.sourceArchiveId);if(!bytes){const ar=await this.store.get('archives',row.sourceArchiveId);bytes=new Uint8Array(ar.bytes);cache.set(row.sourceArchiveId,bytes)}sources.push({bytes,location:row.source==='party'?{party:true,slot:row.slot}:{box:row.box,slot:row.slot}})}

   const result=Gen1Inspect.insertMultiple(sources,original,{allowClones:fresh.allowClones,levelCap:fresh.keepLevels?null:fresh.progress.level}),decoded=Gen1Inspect.parse(result.bytes),hash=await digest(result.bytes),id=`save:${hash}`,stamp=now(),ext=/\.srm$/i.test(a.name)?'srm':'sav',filename=`${safeName(a.name).replace(/\.[^.]+$/,'')}_library_${a.profile}_${hash.slice(0,8)}.${ext}`;

   const accepted=fresh.rows.filter(r=>r.ok),report={version:1,createdAt:stamp,destinationId:a.id,destinationProfile:a.profile,outputId:id,outputHash:hash,filename,inserted:result.inserted.map((x,i)=>({box:x.box,slot:x.slot,nationalId:x.nationalId,libraryId:accepted[i].id,sourceArchiveId:accepted[i].sourceArchiveId,name:accepted[i].name,species:accepted[i].species})),skipped:fresh.rows.filter(r=>!r.ok).map(({id,name,reason})=>({id,name,reason})),changes:accepted.filter(x=>x.normalizations.length).map(x=>({id:x.id,name:x.name,normalizations:x.normalizations})),warnings:fresh.warnings,verification:'Generation I box records and main checksum re-read successfully',worldState:'Selected PC box data and applicable checksums changed. Uninitialized box banks remain untouched.',emulatorValidated:false};

   await this.levelOutput(fresh,accepted,report,hash,a.profile);const prev=await this.store.get('archives',id);if(prev)return {id,filename:prev.name,report:prev.report||report,reused:true};const output={id,name:filename,contentHash:hash,profile:a.profile,profileName:a.profileName,size:result.bytes.length,bytes:buffer(result.bytes),importedAt:stamp,status:'readable',readStatus:'generated-verified',writeSafety:'test',adapterConfirmed:false,readOnly:true,generated:true,parentArchiveId:a.id,party:decoded.party.length,pc:decoded.boxes.flat().filter(Boolean).length,empty:Gen1Inspect.capacity(decoded),error:decoded.warnings.join(' '),report};

   const records=[];const add=(m,source,box,slot)=>{const ub=ConverterSpeciesMap.toUnbound(m.nationalId);m.species=ub?UnboundData.species(ub):nationalName(m.nationalId);const r=H.canonicalFrom(m,output,source,box,slot);r.level=m.level;r.pid=null;r.natureId=null;r.nature='';r.shiny=null;r.abilityIndex=null;r.itemId=null;r.ballId=null;r.happiness=null;r.ivs={};r.evs={};r.gen1={dvs:m.dvs,statExperience:m.statExperience,trainerName:m.otName,language:decoded.language};r.individualKey=`legacy-observation:${r.id}`;r.readOnly=true;records.push(r)};decoded.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));decoded.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));

   const updates=[];for(let i=0;i<accepted.length;i++){const source=await this.store.get('pokemon',accepted[i].id);if(!source)fail('Source record disappeared before output commit.');const event={type:'materialized',at:stamp,outputHash:hash,archivedOutputId:id,destinationArchiveId:a.id,toProfile:a.profile,box:result.inserted[i].box,slot:result.inserted[i].slot,alterations:{}};const updated=clone(source);updated.history=[...(updated.history||[]),event];updates.push(updated);const record=records.find(r=>r.source==='pc'&&r.sourceBox===event.box&&r.sourceSlot===event.slot);if(record){record.derivedFrom=source.id;record.individualKey=source.individualKey||`legacy-observation:${source.id}`;record.history=[...(source.history||[]),event]}}

   await this.store.commit([output],[...updates,...records]);return {id,filename,report};

  },

  async prepareGen2(a,recordIds){

   if(!a?.bytes||!a.readOnly)fail('Re-import the Generation II destination before creating an output.');const bytes=new Uint8Array(a.bytes),dest=Gen2Inspect.parse(bytes),progress=this.progressFor(a,bytes);if(dest.profile!==a.profile||dest.invalidRecords.length)fail('Destination format changed or contains invalid Pokémon data.');

   const existing=new Set([...dest.party,...dest.boxes.flat().filter(Boolean)].map(Gen2Inspect.identity)),used=new Set(),rows=[],records=await this.store.all('pokemon'),byId=new Map(records.map(r=>[r.id,r])),archives=await this.store.all('archives'),byArchive=new Map(archives.map(x=>[x.id,x])),cache=new Map();

   for(const id of recordIds){const r=byId.get(id);if(!r)fail('A selected record was removed. Review again.');const src=byArchive.get(r.archiveId);let reason='',hash='',key='',lv=null;if(!src?.bytes||!String(src.profile).startsWith('gen2-')&&!String(src.profile).startsWith('gen1-'))reason='Only Generation I and II source saves are supported.';else if(this.drafts.has(id)&&Object.keys(this.drafts.get(id)).length)reason='Clear staged alterations; Generation I and II transfers do not support alterations.';else{const isGen1=String(src.profile).startsWith('gen1-');reason=isGen1?Gen2Inspect.compatibilityGen1(src.profile,a.profile):Gen2Inspect.compatibility(src.profile,a.profile);if(!reason){let info=cache.get(src.id);if(!info){const data=new Uint8Array(src.bytes);info={parsed:isGen1?Gen1Inspect.parse(data):Gen2Inspect.parse(data),hash:await digest(data)};cache.set(src.id,info)}hash=info.hash;const m=r.source==='party'?info.parsed.party.find(x=>x.slot===r.sourceSlot):info.parsed.boxes[r.sourceBox-1]?.[r.sourceSlot-1];if(info.parsed.invalidRecords.length)reason='Source contains invalid Pokémon or box data.';else if(!m||m.nationalId!==r.nationalId||m.otid!==r.otid||m.nickname!==r.nickname||!same(m.raw.slice(0,isGen1?33:32),(r.representations?.[src.profile]?.raw||[]).slice(0,isGen1?33:32)))reason='Source record changed; re-import the save.';else if(isGen1&&Gen1To2.restriction(m))reason=Gen1To2.restriction(m);else{const conv=isGen1?Gen1To2.convert(m):m;key=Gen2Inspect.identity(conv);lv=this.levelRow(2,conv,progress);const ckey=lv?.capped?Gen2Inspect.identity(SaveProgress.capMon(2,conv,progress.level)):key;if(!this.allowClones&&(existing.has(key)||used.has(key)||existing.has(ckey)))reason='This Pokémon is already in the destination save or in your selection.';}}}

    if(!reason)used.add(key);rows.push({id:r.id,sourceArchiveId:r.archiveId,sourceHash:hash,name:r.nickname,species:r.species,source:r.source,box:r.sourceBox,slot:r.sourceSlot,ok:!reason,reason,normalizations:!reason&&String(src.profile).startsWith('gen1-')?['Generation I catch rate converted to a held item; friendship and level initialized for Generation II; names may be re-encoded.']:[],levels:reason?null:lv,alterations:{},fingerprint:JSON.stringify(Object.fromEntries(Object.entries(r).filter(([key])=>key!=='history'&&key!=='representations')))});

   }

   const eligible=rows.filter(r=>r.ok).length,capacity=dest.boxes.flat().filter(x=>!x).length,problem=!eligible?'No eligible Pokémon for this destination.':eligible>capacity?`Needs ${eligible} empty PC slots; this save has ${capacity}.`:'';return {destinationId:a.id,name:a.name,profile:a.profile,hash:await digest(bytes),rows,capacity,eligible,blocked:rows.length-eligible,problem,recordIds,allowClones:this.allowClones,warnings:[...Array.from(cache,([id,info])=>info.parsed.warnings.map(w=>`${byArchive.get(id)?.name||"Source"}: ${w}`)).flat()],progress,keepLevels:this.keepLevels,gen2:true};

  },

  async generateGen2One(plan){

   const a=await this.store.get('archives',plan.destinationId),fresh=await withPlanDate(plan,()=>this.prepareGen2(a,plan.recordIds));if(JSON.stringify(fresh)!==JSON.stringify(plan))fail('The library or plan changed after review. Review again before creating files.');if(fresh.problem)fail(fresh.problem);

   const original=new Uint8Array(a.bytes),cache=new Map(),sources=[];for(const row of fresh.rows.filter(r=>r.ok)){let bytes=cache.get(row.sourceArchiveId);if(!bytes){const ar=await this.store.get('archives',row.sourceArchiveId);bytes=new Uint8Array(ar.bytes);cache.set(row.sourceArchiveId,bytes)}sources.push({bytes,location:row.source==='party'?{party:true,slot:row.slot}:{box:row.box,slot:row.slot}})}

   const result=Gen2Inspect.insertMultiple(sources,original,{allowClones:fresh.allowClones,levelCap:fresh.keepLevels?null:fresh.progress.level}),decoded=Gen2Inspect.parse(result.bytes),hash=await digest(result.bytes),id=`save:${hash}`,stamp=now(),ext=/\.srm$/i.test(a.name)?'srm':'sav',filename=`${safeName(a.name).replace(/\.[^.]+$/,'')}_library_${a.profile}_${hash.slice(0,8)}.${ext}`;

   const accepted=fresh.rows.filter(r=>r.ok),report={version:1,createdAt:stamp,destinationId:a.id,destinationProfile:a.profile,outputId:id,outputHash:hash,filename,inserted:result.inserted.map((x,i)=>({box:x.box,slot:x.slot,nationalId:x.nationalId,libraryId:accepted[i].id,sourceArchiveId:accepted[i].sourceArchiveId,name:accepted[i].name,species:accepted[i].species})),skipped:fresh.rows.filter(r=>!r.ok).map(({id,name,reason})=>({id,name,reason})),warnings:fresh.warnings,changes:accepted.filter(x=>x.normalizations.length).map(x=>({id:x.id,name:x.name,normalizations:x.normalizations})),verification:'Generation II box records and main checksum re-read successfully',worldState:result.activeBoxUpdated?'Only selected PC box data and the current-box mirror changed.':'Only selected PC box data changed.',emulatorValidated:false};

   await this.levelOutput(fresh,accepted,report,hash,a.profile);const prev=await this.store.get('archives',id);if(prev)return {id,filename:prev.name,report:prev.report||report,reused:true};const output={id,name:filename,contentHash:hash,profile:a.profile,profileName:a.profileName,size:result.bytes.length,bytes:buffer(result.bytes),importedAt:stamp,status:'readable',readStatus:'generated-verified',writeSafety:'test',adapterConfirmed:false,readOnly:true,generated:true,parentArchiveId:a.id,party:decoded.party.length,pc:decoded.boxes.flat().filter(Boolean).length,empty:decoded.boxes.flat().filter(x=>!x).length,error:decoded.warnings.join(' '),report};

   const records=[];const add=(m,source,box,slot)=>{const ub=ConverterSpeciesMap.toUnbound(m.nationalId);m.species=ub?UnboundData.species(ub):nationalName(m.nationalId);const r=H.canonicalFrom(m,output,source,box,slot);r.level=m.level;r.pid=null;r.natureId=null;r.nature='';r.shiny=m.shiny;r.abilityIndex=null;r.itemId=null;r.ballId=null;r.happiness=m.friendship;r.ivs={};r.evs={};r.isEgg=m.isEgg;r.gen2={dvs:m.dvs,statExperience:m.statExperience,trainerName:m.otName,heldItemId:m.itemId,pokerus:m.pokerus};r.individualKey=`legacy-observation:${r.id}`;r.readOnly=true;records.push(r)};decoded.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));decoded.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));

   const updates=[];for(let i=0;i<accepted.length;i++){const source=await this.store.get('pokemon',accepted[i].id);if(!source)fail('Source record disappeared before output commit.');const event={type:'materialized',at:stamp,outputHash:hash,archivedOutputId:id,destinationArchiveId:a.id,toProfile:a.profile,box:result.inserted[i].box,slot:result.inserted[i].slot,alterations:{}};const updated=clone(source);updated.history=[...(updated.history||[]),event];updates.push(updated);const record=records.find(r=>r.source==='pc'&&r.sourceBox===event.box&&r.sourceSlot===event.slot);if(record){record.derivedFrom=source.id;record.individualKey=source.individualKey||`legacy-observation:${source.id}`;record.history=[...(source.history||[]),event]}}

   await this.store.commit([output],[...updates,...records]);return {id,filename,report};

  },

  async prepareGen4(a,recordIds){

   if(!a.bytes||!a.readOnly)fail('Re-import the Generation IV destination before creating an output.');

   const bytes=new Uint8Array(a.bytes),dest=Gen4Inspect.parse(bytes),dp=Gen4Inspect.profile(bytes),progress=this.progressFor(a,bytes);if(dest.profile!==a.profile)fail('Destination format changed.');if(dp.general.ambiguous||dp.storage.ambiguous||dest.invalidRecords.length)fail('Destination copy is ambiguous or has invalid Pokémon records; generation is disabled.');

   const today=planToday(),transferDate=[today.getUTCFullYear(),today.getUTCMonth()+1,today.getUTCDate()],existing=new Set([...dest.party,...dest.boxes.flat().filter(Boolean)].map(x=>`${x.otid}:${x.pid}:${x.nationalId}`)),used=new Set(),rows=[],all=await this.store.all('pokemon'),byId=new Map(all.map(r=>[r.id,r])),archives=await this.store.all('archives'),byArchive=new Map(archives.map(x=>[x.id,x])),cache=new Map(),gen3=['firered','leafgreen','ruby','sapphire','emerald'];

   for(const id of recordIds){const r=byId.get(id);if(!r)fail('A selected record was removed. Review again.');const src=byArchive.get(r.archiveId);let reason='',hash='',normalizations=[],lv=null;const key=`${r.otid}:${r.pid}:${r.nationalId}`,isGen3=gen3.includes(src?.profile);

    if(!src?.bytes||(!isGen3&&!['dp','pt','hgss'].includes(src.profile)))reason='Only supported Generation III and IV source saves are available.';

    else if(isGen3&&!this.confirmed(src))reason='Confirm the source game before transferring its data.';

    else if(!this.allowClones&&(existing.has(key)||used.has(key)))reason='This Pokémon is already in the destination save or in your selection.';

    else if(this.drafts.has(id)&&Object.keys(this.drafts.get(id)).length)reason='Clear staged alterations; Generation III and IV transfers do not support alterations.';

    else{let info=cache.get(src.id);if(!info){const data=new Uint8Array(src.bytes);if(isGen3){if(!Gen3Compat.scan(data,src.profile).success)fail('Generation III source save is invalid.');info={parsed:Gen3Compat.parse(data,src.profile),hash:await digest(data)}}else info={parsed:Gen4Inspect.parse(data),profile:Gen4Inspect.profile(data),hash:await digest(data)};cache.set(src.id,info)}hash=info.hash;const mon=r.source==='party'?info.parsed.party.find(x=>x.slot===r.sourceSlot):info.parsed.boxes[r.sourceBox-1]?.[r.sourceSlot-1];if(!isGen3&&(info.profile.general.ambiguous||info.profile.storage.ambiguous||info.parsed.invalidRecords.length))reason='Source copy is ambiguous or contains invalid Pokémon.';else if(!mon||mon.pid!==r.pid||mon.otid!==r.otid||mon.nationalId!==r.nationalId||!same(mon.raw,r.representations?.[src.profile]?.raw||[]))reason='Source record changed; re-import the save.';else if(isGen3){reason=Gen3To4.restriction(mon);if(!reason){try{const converted=Gen3To4.convert(mon,transferDate);reason=Gen4Inspect.compatibility(a.profile,a.profile,converted);lv=this.levelRow(4,converted,progress,SaveProgress.metFloor(3,mon));normalizations=['Pal Park conversion sets friendship to 70, restores move PP and records the transfer date.'];const removed=mon.moves.filter(x=>x&&!converted.moves.includes(x));if(removed.length)normalizations.push(`HM moves removed: ${removed.join(', ')}.`);if(mon.itemId!==converted.itemId)normalizations.push(`Held item mapped from ${mon.itemId} to ${converted.itemId||'none'}.`);if(mon.nickname!==converted.nickname)normalizations.push(`Nickname changes from ${mon.nickname} to ${converted.nickname} under Pal Park encoding.`);const trainer=Gen3Classic.decode(mon.otNameRaw,mon.language);if(trainer!==converted.otName)normalizations.push(`Trainer name changes from ${trainer} to ${converted.otName} under Pal Park encoding.`)}catch(e){reason=e.message}}}else{reason=Gen4Inspect.compatibility(src.profile,a.profile,mon);lv=this.levelRow(4,mon,progress)}}

    if(!reason)used.add(key);rows.push({id:r.id,sourceArchiveId:r.archiveId,sourceProfile:src?.profile,sourceHash:hash,name:r.nickname,species:r.species,source:r.source,box:r.sourceBox,slot:r.sourceSlot,ok:!reason,reason,normalizations:reason?[]:normalizations,levels:reason?null:lv,alterations:{},fingerprint:JSON.stringify(Object.fromEntries(Object.entries(r).filter(([key])=>key!=='history'&&key!=='representations')))});

   }

   const eligible=rows.filter(r=>r.ok).length,capacity=dest.boxes.flat().filter(x=>!x).length,problem=!eligible?'No eligible Pokémon for this destination.':eligible>capacity?`Needs ${eligible} empty PC slots; this save has ${capacity}.`:'';

   return {destinationId:a.id,name:a.name,profile:a.profile,hash:await digest(bytes),rows,capacity,eligible,allowClones:this.allowClones,blocked:rows.length-eligible,problem,recordIds,transferDate,progress,keepLevels:this.keepLevels,gen4:true};

  },

  async generateGen4One(plan){

   const a=await this.store.get('archives',plan.destinationId),fresh=await withPlanDate(plan,()=>this.prepareGen4(a,plan.recordIds));if(JSON.stringify(fresh)!==JSON.stringify(plan))fail('The library or plan changed after review. Review again before creating files.');if(fresh.problem)fail(fresh.problem);

   const original=new Uint8Array(a.bytes),cache=new Map(),sources=[];for(const row of fresh.rows.filter(r=>r.ok)){let bytes=cache.get(row.sourceArchiveId);if(!bytes){const ar=await this.store.get('archives',row.sourceArchiveId);bytes=new Uint8Array(ar.bytes);cache.set(row.sourceArchiveId,bytes)}sources.push({bytes,sourceProfile:row.sourceProfile,date:fresh.transferDate,location:row.source==='party'?{party:true,slot:row.slot}:{box:row.box,slot:row.slot}})}

   const result=Gen4Inspect.insertMultiple(sources,original,{allowClones:fresh.allowClones,levelCap:fresh.keepLevels?null:fresh.progress.level}),decoded=Gen4Inspect.parse(result.bytes),hash=await digest(result.bytes),id=`save:${hash}`,stamp=now(),filename=`${safeName(a.name).replace(/\.[^.]+$/,'')}_library_${a.profile}_${hash.slice(0,8)}.${decoded.container==='desmume'?'dsv':'sav'}`;

   const accepted=fresh.rows.filter(r=>r.ok),report={version:1,createdAt:stamp,destinationId:a.id,destinationProfile:a.profile,outputId:id,outputHash:hash,filename,inserted:result.inserted.map((x,i)=>({...x,libraryId:accepted[i].id,sourceArchiveId:accepted[i].sourceArchiveId,name:accepted[i].name,species:accepted[i].species})),skipped:fresh.rows.filter(r=>!r.ok).map(({id,name,reason})=>({id,name,reason})),changes:accepted.filter(x=>x.normalizations.length).map(x=>({id:x.id,name:x.name,normalizations:x.normalizations})),verification:'Generation IV PC slots and checksums re-read successfully',worldState:'Only selected PC slots, storage checksum and, for HeartGold/SoulSilver, box-change flags changed.',emulatorValidated:false};

   await this.levelOutput(fresh,accepted,report,hash,a.profile);const prev=await this.store.get('archives',id);if(prev)return {id,filename:prev.name,report:prev.report||report,reused:true};

   const output={id,name:filename,contentHash:hash,profile:a.profile,profileName:a.profileName,size:result.bytes.length,bytes:buffer(result.bytes),importedAt:stamp,status:'readable',readStatus:'generated-verified',writeSafety:'test',adapterConfirmed:false,readOnly:true,generated:true,parentArchiveId:a.id,party:decoded.party.length,pc:decoded.boxes.flat().filter(Boolean).length,empty:decoded.boxes.flat().filter(x=>!x).length,report};

   const records=[];const add=(m,source,box,slot)=>{const ub=ConverterSpeciesMap.toUnbound(m.nationalId);m.species=ub?UnboundData.species(ub):nationalName(m.nationalId);const r=H.canonicalFrom(m,output,source,box,slot);r.level=null;r.gen4Form=m.form;r.isEgg=m.isEgg;r.readOnly=true;records.push(r)};decoded.party.forEach((m,i)=>add(m,'party',0,m.slot||i+1));decoded.boxes.forEach((box,b)=>box.forEach((m,i)=>{if(m)add(m,'pc',b+1,i+1)}));

   const updates=[];for(let i=0;i<accepted.length;i++){const source=await this.store.get('pokemon',accepted[i].id);if(!source)fail('Source record disappeared before output commit.');const event={type:'materialized',at:stamp,outputHash:hash,archivedOutputId:id,destinationArchiveId:a.id,toProfile:a.profile,box:result.inserted[i].box,slot:result.inserted[i].slot,alterations:{}};const updated=clone(source);updated.history=[...(updated.history||[]),event];updates.push(updated);const record=records.find(r=>r.source==='pc'&&r.sourceBox===event.box&&r.sourceSlot===event.slot);if(record){record.derivedFrom=source.id;record.individualKey=identity(source);record.history=[...(source.history||[]),event]}}

   await this.store.commit([output],[...updates,...records]);return {id,filename,report};

  },

  async review(){

   if(!this.selected.size)fail('Select Pokémon from the library first.');if(!this.destinations.size)fail('Select at least one uploaded destination save.');

   const plans=[];for(const id of this.destinations){try{plans.push(await this.prepare(id))}catch(e){const a=this.archives.find(x=>x.id===id);plans.push({destinationId:id,name:a?.name||id,problem:e.message,rows:[],eligible:0,blocked:this.selected.size})}}

   this.plans=plans;this.reviewNotes=await this.editorNotes();this.view='review';return plans;
  },
  /* A save used here that is also open in the Gen III editor with edits not downloaded: Transfer Hub reads the file as
     collected, not the editor's working copy (what-if D2). Kept outside the plans, which are compared byte for byte. */
  async editorNotes(){
   try{
    const e=globalThis.Gen3Editor&&Gen3Editor._test.S,n=e&&e.active?e.changes.length-(e.dlChanges||0):0;if(n<=0)return [];
    const ids=new Set([...this.destinations,...[...this.selected].map(id=>this.records.find(r=>r.id===id)?.archiveId).filter(Boolean)]),out=[];
    for(const id of ids){const a=await this.store.get('archives',id);if(a?.bytes&&same(new Uint8Array(a.bytes),e.input))out.push(`${a.name} has ${n} edit${n===1?'':'s'} in the editor that ${n===1?"isn't":"aren't"} downloaded; Transfer Hub uses the file as collected. Download the edited save first if you want ${n===1?'it':'them'} included.`)}
    return out;
   }catch{return []}

  },

  verifyPreservation(before,after,profile,inserted){

   const allowed=new Set(),mark=(o,n)=>{for(let i=o;i<o+n;i++)allowed.add(i)};

   if(profile==='unbound'){

    for(const x of inserted){const slot=PokemonRepository.pcSlot(before,x.box,x.slot);if(slot.kind==='stream')for(const s of PokemonRepository.pcSegments(before,x.box,x.slot))mark(s.offset,s.length);else if(slot.kind==='absolute'||slot.kind==='preset')mark(slot.offset,CFG.MON);else fail('Output used an unmapped PC slot.')}

    for(const s of before.sections.filter(s=>s.live))mark(s.offset+0xff6,2);

   }else{

    for(const x of inserted){const logical=4+((x.box-1)*30+x.slot-1)*80;for(let j=0;j<80;j++){const pos=logical+j,sec=before.sectorIds.get(5+Math.floor(pos/0xf80));if(!sec)fail('PC sector is missing.');mark(sec.ofs+pos%0xf80,1)}}

    for(const s of before.sectorIds.values())if(s.id>=5)mark(s.ofs+0xff6,2);

   }

   if(before.raw.length!==after.raw.length)fail('Canonical save size changed.');

   for(let i=0;i<before.raw.length;i++)if(before.raw[i]!==after.raw[i]&&!allowed.has(i))fail(`Writer changed data outside planned PC slots (offset ${i.toString(16)}).`);

  },

  verifyRecords(decoded,inserted){

   for(const x of inserted){

    const m=decoded.state.boxes[x.box-1]?.[x.slot-1],r=x.record;if(!m||!r)fail('Output record is missing.');

    const nick=decoded.state.format==='gen3'?r.nickname:TextCodec.decode(TextCodec.encode(r.nickname||r.species,10));

    if(decoded.state.format==='gen3'&&!!m.isEgg!==!!r.isEgg)fail('Output egg status did not match the plan.');

    if(m.nickname!==nick||m.natureId!==Number(r.natureId)||m.shiny!==!!r.shiny||m.level!==Number(r.level)||m.happiness!==Number(r.happiness))fail(`Output details did not match the plan for ${r.nickname}.`);

    if(Number(r.otid)&&m.otid!==(Number(r.otid)>>>0))fail('Original trainer identity changed.');

   }

  },

  async generateOne(plan){

   if(plan.gen8a)return this.generateGen8aOne(plan);if(plan.gen9)return this.generateGen9One(plan);if(plan.gen8)return this.generateGen8One(plan);if(plan.gen8b)return this.generateGen8bOne(plan);if(plan.gen7b)return this.generateGen7bOne(plan);if(plan.gen1)return this.generateGen1One(plan);if(plan.gen2)return this.generateGen2One(plan);if(plan.gen4)return this.generateGen4One(plan);if(plan.gen5)return this.generateGen5One(plan);if(plan.gen6)return this.generateGen6One(plan);if(plan.gen7)return this.generateGen7One(plan);

   const fresh=await this.prepare(plan.destinationId,plan.recordIds);

   const material=r=>{const {history,representations,...rest}=r;return rest};

   const signature=p=>JSON.stringify({hash:p.hash,allowClones:p.allowClones,keepLevels:!!p.keepLevels,rows:p.rows.map(r=>({id:r.id,ok:r.ok,mapped:material(r.mapped),sourceFingerprint:material(JSON.parse(r.sourceFingerprint))}))});

   if(signature(fresh)!==signature(plan))fail('The library or plan changed after review. Review again before creating files.');

   if(fresh.problem)fail(fresh.problem);

   const a=await this.store.get('archives',plan.destinationId),bytes=new Uint8Array(a.bytes),original=bytes.slice(),before=FullTreeConverter.decode(bytes,a.profile,a.name);

   const result=a.profile==='unbound'?H.buildUnbound(fresh.rows.filter(r=>r.ok).map(r=>r.mapped),bytes,a):H.buildGen3(fresh.rows.filter(r=>r.ok).map(r=>r.mapped),bytes,a);

   if(result.excluded.length||result.inserted.length!==fresh.eligible)fail('Writer did not insert every approved Pokémon. No output was committed.');

   if(!same(bytes,original))fail('Destination input was modified.');

   const decoded=FullTreeConverter.decode(result.bytes,a.profile,'library-output.sav');

   this.verifyPreservation(before.state,decoded.state,a.profile,result.inserted);this.verifyRecords(decoded,result.inserted);

   const hash=await digest(result.bytes),id=`save:${hash}`,stamp=now();

   const filename=`${safeName(a.name).replace(/\.[^.]+$/,'')}_library_${a.profile}_${hash.slice(0,8)}.sav`;

   const report={version:1,createdAt:stamp,destinationId:a.id,destinationProfile:a.profile,outputId:id,outputHash:hash,filename,inserted:result.inserted.map(x=>({libraryId:x.record.libraryId,sourceArchiveId:fresh.rows.find(r=>r.id===x.record.libraryId)?.sourceArchiveId,box:x.box,slot:x.slot,name:x.record.nickname,species:x.species})),skipped:fresh.rows.filter(r=>!r.ok).map(({id,name,reason})=>({id,name,reason})),changes:fresh.rows.filter(r=>r.ok&&(r.changed||Object.keys(r.alterations).length)).map(({id,name,normalizations,alterations})=>({id,name,normalizations,alterations})),verification:result.verification,worldState:'Only planned PC slots and their checksums changed; other canonical bytes match the uploaded destination.',emulatorValidated:false};

   await this.levelOutput(fresh,fresh.rows.filter(r=>r.ok),report,hash,a.profile);const existing=await this.store.get('archives',id);if(existing)return {id,filename:existing.name,report:existing.report||report,reused:true};

   const output={id,name:filename,contentHash:hash,profile:a.profile,profileName:H.profileName(a.profile),size:result.bytes.length,bytes:buffer(result.bytes),importedAt:stamp,status:'readable',readStatus:'generated-verified',writeSafety:'test',adapterConfirmed:true,generated:true,parentArchiveId:a.id,party:decoded.party,pc:decoded.pc,empty:H.emptyCount(decoded,a.profile),report};

   const records=H.recordsFromDecoded(decoded,output),updates=[];

   for(const x of result.inserted){

    const source=await this.store.get('pokemon',x.record.libraryId);if(!source)fail('Source record disappeared before the output could be committed.');

    const updated=clone(source),event={type:'materialized',at:stamp,outputHash:hash,archivedOutputId:id,destinationArchiveId:a.id,toProfile:a.profile,box:x.box,slot:x.slot,alterations:clone(this.drafts.get(source.id)||{})};

    updated.history=[...(updated.history||[]),event];updates.push(updated);

    const record=records.find(r=>r.source==='pc'&&r.sourceBox===x.box&&r.sourceSlot===x.slot);if(record){record.derivedFrom=source.id;record.individualKey=identity(source);record.history=[...(source.history||[]),event]}

   }

   await this.store.commit([output],[...updates,...records]);return {id,filename,report};

  },

  async generate(){

   if(!this.plans.length)fail('Review the transfer plan first.');

   this.results=[];

   for(const plan of this.plans){try{if(plan.problem)fail(plan.problem);this.results.push({ok:true,...await this.generateOne(plan)})}catch(e){this.results.push({ok:false,filename:plan.name,error:e.message})}this.render()}

   await this.refresh();this.view='outputs';return this.results;

  },

  async download(id,kind='save'){

   const a=await this.store.get('archives',id);if(!a)fail('Output is no longer stored.');

   if(kind==='save'&&!a.bytes)fail('Archived bytes are missing.');

   const data=kind==='report'?JSON.stringify(a.report,null,2):a.bytes;

   const url=URL.createObjectURL(new Blob([data],{type:kind==='report'?'application/json':'application/octet-stream'}));

   const link=document.createElement('a');link.href=url;link.download=kind==='report'?a.name+'.report.json':a.name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);

  },

  async backup(){

   const archives=await this.store.all('archives'),pokemon=await this.store.all('pokemon');

   const payload={format:'PokemonProgramLibrary',version:1,createdAt:now(),archives:archives.map(({bytes,...a})=>({...a,bytesBase64:bytes?H.bytesToBase64(bytes):undefined})),pokemon};

   const url=URL.createObjectURL(new Blob([JSON.stringify(payload)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=`pokemon-library-full-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);

  },

  async restore(file){

   if(file.size>512*1024*1024)fail('Backup exceeds 512 MiB.');const data=JSON.parse(await file.text());

   if(!((data.format==='PokemonProgramLibrary'&&data.version===1)||(data.format==='PokemonProgramTransferHubBackup'&&data.version===2))||!Array.isArray(data.archives)||!Array.isArray(data.pokemon)||data.archives.length>1000||data.pokemon.length>200000)fail('Invalid library backup.');

   const validId=id=>typeof id==='string'&&/^[A-Za-z0-9:._-]{1,300}$/.test(id),archives=[],records=[],seen=new Set();

   for(const src of data.archives){

    if(!validId(src.id)||seen.has(src.id)||typeof src.name!=='string')fail('Invalid archive identity.');seen.add(src.id);

    const existing=await this.store.get('archives',src.id);if(existing)continue;

    const a=clone(src);if(src.bytesBase64){const bytes=H.base64ToBytes(src.bytesBase64);if(!bytes.length||bytes.length>64*1024*1024)fail('Invalid archived size.');const hash=await digest(bytes);if(src.contentHash&&src.contentHash!==hash)fail('Backup content hash does not match.');a.bytes=buffer(bytes);a.contentHash=hash;a.size=bytes.length}else delete a.bytes;

    delete a.bytesBase64;a.adapterConfirmed=false;a.writeSafety='read-only';a.generated=!!a.generated;archives.push(a);

   }

   const added=new Set(archives.map(a=>a.id)),seenRecords=new Set();

   for(const r of data.pokemon){if(!validId(r.id)||!validId(r.archiveId)||seenRecords.has(r.id))fail('Invalid Pokémon identity.');seenRecords.add(r.id);if(added.has(r.archiveId))records.push(clone(r))}

   await this.store.commit(archives,records);this.invalidate();await this.refresh();this.view='intake';return archives.length;

  }

 };

 globalThis.Librarian=L;

 // Source formatting is untrusted. UI code uses escaped text and data attributes.

 if(typeof document!=='undefined')L.init();

})();

