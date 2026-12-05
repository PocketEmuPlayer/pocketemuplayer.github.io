(() => {
 'use strict';
 const KEY='pokemon-save-game-theme-v1';
 const themes={unbound:['Pokémon Unbound','#553b85','#e6c6ff'],firered:['FireRed','#873c32','#ffc3a2'],leafgreen:['LeafGreen','#315e43','#b6efbd'],ruby:['Ruby','#7d3045','#ffc0c8'],sapphire:['Sapphire','#234e86','#acd8ff'],emerald:['Emerald','#186251','#a7f1cd'],dp:['Diamond / Pearl','#65527c','#eed3ff'],pt:['Platinum','#5b6078','#e0e5ff'],hgss:['HeartGold / SoulSilver','#7a6130','#ffe4a3'],bw:['Black / White','#4d536d','#e0e6ff'],b2w2:['Black 2 / White 2','#514e82','#d9d3ff'],xy:['X / Y','#454b90','#cdd4ff'],oras:['Omega Ruby / Alpha Sapphire','#46598b','#cbdcff'],sm:['Sun / Moon','#a05c36','#ffe0a8'],usum:['Ultra Sun / Ultra Moon','#7d4881','#f8c4ef'],lgpe:['Let’s Go Pikachu / Eevee','#827032','#fff0a4'],swsh:['Sword / Shield','#395d91','#bce5ff'],bdsp:['Brilliant Diamond / Shining Pearl','#725581','#f5d3ff'],pla:['Legends: Arceus','#536c5d','#d3ead0'],sv:['Scarlet / Violet','#74417c','#f5c6f6']};
 const themeFor=p=>themes[p]||(String(p).startsWith('gen1-')?['Generation I','#765b49','#ffdebc']:String(p).startsWith('gen2-')?['Generation II','#776630','#fff0a7']:null);
 const worlds={unbound:['BORRIUS','Frontier expedition','gba','mountain'],firered:['KANTO','A classic adventure','gba','forest'],leafgreen:['KANTO','A classic adventure','gba','forest'],ruby:['HOENN','Land and sea','gba','ocean'],sapphire:['HOENN','Land and sea','gba','ocean'],emerald:['HOENN','Land and sea','gba','ocean'],dp:['SINNOH','The northern journey','ds','mountain'],pt:['SINNOH','The northern journey','ds','mountain'],hgss:['JOHTO','A journey remembered','ds','tower'],bw:['UNOVA','A new beginning','ds','city'],b2w2:['UNOVA','A new chapter','ds','city'],xy:['KALOS','A journey in bloom','modern','tower'],oras:['HOENN','Land and sea','modern','ocean'],sm:['ALOLA','Island adventure','modern','ocean'],usum:['ALOLA','Island adventure','modern','ocean'],lgpe:['KANTO','A classic adventure','modern','forest'],swsh:['GALAR','The stadium challenge','modern','city'],bdsp:['SINNOH','The northern journey','modern','mountain'],pla:['HISUI','An ancient frontier','frontier','mountain'],sv:['PALDEA','An open-world journey','modern','mountain']};
 const worldFor=p=>worlds[p]||(String(p).startsWith('gen1-')?['KANTO','The original journey','classic','forest']:String(p).startsWith('gen2-')?['JOHTO','A journey remembered','classic','tower']:null);
 const scene={forest:'M0 104 L60 48 86 75 130 30 176 84 223 44 267 89 315 32 367 91 406 49 460 108V160H0Z',mountain:'M0 126 L74 59 103 84 176 16 238 85 272 47 338 110 380 65 460 132V160H0Z',ocean:'M0 113 Q45 100 90 113 T180 113 T270 113 T360 113 T460 113 V160 H0Z M185 98 L225 35 266 98Z',tower:'M0 133H146V99H164V77H176V60H188V39H201V20H211V39H224V60H236V77H248V99H266V133H460V160H0Z',city:'M0 128V86H36V63H63V98H87V49H118V80H149V31H179V98H207V64H239V110H271V45H302V82H337V24H366V94H395V61H429V92H460V160H0Z'};
 let current=null,lastEditor='';
 function apply(data,persist=true){
  current=data;const theme=data&&themeFor(data.profile),root=document.documentElement;
  const world=data&&worldFor(data.profile);
  const intro=document.getElementById('shinySaversIntro');if(intro){if(theme&&world){intro.dataset.gameName=theme[0];intro.dataset.gameRegion=world[0]}else{delete intro.dataset.gameName;delete intro.dataset.gameRegion}}
  if(theme){root.style.setProperty('--game-hue',theme[1]);root.style.setProperty('--game-accent',theme[2]);document.body.dataset.gameTheme=data.profile;document.body.dataset.gameEra=world?.[2]||'modern'}else{root.style.removeProperty('--game-hue');root.style.removeProperty('--game-accent');delete document.body.dataset.gameTheme;delete document.body.dataset.gameEra}
  let badge=document.getElementById('game-theme-context');if(!badge){badge=document.createElement('div');badge.id='game-theme-context';badge.setAttribute('role','status');document.querySelector('.side')?.appendChild(badge)}
  if(badge){badge.textContent=data?`Visual theme · ${theme?theme[0]:'Game unidentified'}${data.name?' · '+data.name:''}${data.uncertain?' · suggested':''}`:'Visual theme · Mew';badge.title='Visual theme only; it does not change save compatibility or game identification.'}
  if(persist)try{localStorage.setItem(KEY,JSON.stringify(data))}catch{}
  decorate();
 }
 function decorate(){
  const main=document.getElementById('main');if(!main)return;
  main.querySelector('.game-world-banner')?.remove();
  const theme=current&&themeFor(current.profile),world=current&&worldFor(current.profile);if(!theme||!world)return;
  if(!((typeof state!=='undefined'&&!!state)||!!(globalThis.Gen3Editor&&Gen3Editor.active)||!!(globalThis.ClassicEditor&&ClassicEditor.active)||!!(globalThis.Gen67Items&&Gen67Items.active)))return; // no save open: no game banner
  const banner=document.createElement('section');banner.className='game-world-banner';banner.setAttribute('aria-label','Active game visual context');
  banner.innerHTML='<div class="game-world-copy"><span class="game-world-kicker"></span><strong></strong><span class="game-world-subtitle"></span></div><div class="game-world-art" aria-hidden="true"><svg viewBox="0 0 460 160" preserveAspectRatio="xMidYMax slice"><circle class="game-world-sun" cx="337" cy="48" r="28"/><path class="game-world-land"/></svg><span class="game-world-number"></span></div>';
  banner.querySelector('.game-world-kicker').textContent=world[0]+'  /  POKELOOM';banner.querySelector('strong').textContent=theme[0];banner.querySelector('.game-world-subtitle').textContent=(current.name||world[1])+(current.uncertain?' · suggested game':'');banner.querySelector('path').setAttribute('d',scene[world[3]]);banner.querySelector('.game-world-number').textContent=world[1];
  main.prepend(banner);
  const heading=main.querySelector('.px-welcome h1'),intro=main.querySelector('.px-welcome>div:first-child p:not(.px-small)');
  const editorLoaded=(typeof state!=='undefined'&&!!state)||!!(globalThis.Gen3Editor&&Gen3Editor.active)||!!(globalThis.ClassicEditor&&ClassicEditor.active)||!!(globalThis.Gen67Items&&Gen67Items.active);
  if(editorLoaded){const saveBadge=document.getElementById('saveBadge');if(saveBadge)saveBadge.removeAttribute('title');if(current.id)banner.querySelector('.game-world-subtitle').textContent+=' · Save open in the editor'}
  if(current.id&&!editorLoaded){const saveBadge=document.getElementById('saveBadge');if(saveBadge){saveBadge.textContent='LIBRARY SAVE';saveBadge.title='A save is collected in the library; the separate Unbound editor is not loaded.'}}
  if(heading){
   heading.textContent=world[1]+'.';
   if(intro)intro.textContent=editorLoaded?'Your working save is open. Inspect your team, make a focused change, and review the result before exporting.':current.id?'Your '+theme[0]+' save is in the library. Explore its collected Pokémon and review supported transfers.':'Your last workspace used the '+theme[0]+' appearance. Load a save to continue editing.';
   if(current.id&&!editorLoaded){
    const action=main.querySelector('.px-welcome .px-actions .btn.primary');if(action){action.textContent='Open game library';action.setAttribute('onclick',"UI.go('converter')")}
    const small=main.querySelector('.px-welcome>div:first-child .px-small');if(small)small.textContent='Library save · Editing availability depends on the game';
    const panel=main.querySelector('.px-session');if(panel){panel.innerHTML='<div class="px-section-label">COLLECTED GAME</div><h2></h2><p></p><button class="btn" type="button">Open Transfer Hub</button>';panel.querySelector('h2').textContent=theme[0];panel.querySelector('p').textContent='Your original is in the library. Review what this game supports before creating a separate save copy.';panel.querySelector('button').setAttribute('onclick',"UI.go('converter')")}
   }
  }
 }
 function fromArchive(a){} // a save collected in Transfer Hub doesn't change the site's look
 apply(null,false); /* the site wears a game's look only while that game's save is open (owner 2026-11-26): no remembered theme on load */
 const L=globalThis.Librarian;
 if(L){
  const intake=L.intake;L.intake=async function(...args){const result=await intake.apply(this,args);const last=[...this.intakeResults].reverse().find(x=>x.id&&!x.error);if(last)fromArchive(this.archives.find(a=>a.id===last.id));return result};
  const confirm=L.confirmAdapter;L.confirmAdapter=async function(id,...args){const result=await confirm.call(this,id,...args);if(current?.id===id)fromArchive(this.archives.find(a=>a.id===id));return result};
  const remove=L.removeArchive;L.removeArchive=async function(id){const result=await remove.call(this,id);if(current?.id===id)apply(null);return result};
  document.addEventListener('click',event=>{const button=event.target.closest('[data-game-theme-id]');if(button)fromArchive(L.archives.find(a=>a.id===button.dataset.gameThemeId))});
 }
 if(typeof UI!=='undefined'){const render=UI.render;UI.render=function(...args){if(typeof state!=='undefined'&&state){const key=String(state.loadedAt||'')+'|'+String(state.filename||'');if(key!==lastEditor){lastEditor=key;apply({profile:'unbound',name:state.filename||'Working save',uncertain:false})}}const result=render.apply(this,args);decorate();return result}}
 decorate();
})();
