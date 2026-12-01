/* Pokémon creation is free and unlimited. This keeps the old CreationCredits interface so the
   creation page works unchanged: status() never runs out and spend() just runs the action. */
(()=>{'use strict';
 try{globalThis.localStorage&&globalThis.localStorage.removeItem('pokemon-creation-credits-preview-v1')}catch{}
 const UNLIMITED=Number.MAX_SAFE_INTEGER;
 function status(){return {balance:UNLIMITED,monthly:0,permanent:UNLIMITED,cost:0,daily:0,lastDaily:null,unlimited:true}}
 function spend(action){if(typeof action!=='function')throw Error('Creation action is missing.');return action()}
 globalThis.CreationCredits=Object.freeze({status,spend,cost:0,daily:0,unlimited:true});
})();
