(() => {
  'use strict';
  const allowed = new Set(['home','health','expenses','weight','memories','animals','settings']);
  let account = '', consent = null, pending = null, epoch = 0;
  const sent = new Set(), inflight = new Set();
  const client = () => window.AnimoaAuth?.getClient?.();
  function identity() { const id = window.AnimoaAuth?.getUser?.()?.id || ''; if (id !== account) { account=id; consent=null; pending=null; epoch++; sent.clear(); inflight.clear(); } return id; }
  function show() { const node=document.getElementById('usageConsentStatus'); if(node) node.textContent=consent===true?'Statistiques autorisées.':consent===false?'Statistiques désactivées.':'Statut indisponible.'; }
  async function check() { if (!identity() || !client()) return false; if(consent!==null) return consent; if(pending) return pending; const generation=epoch; const task=client().rpc('get_my_animoa_usage_consent').then(({data,error})=>{if(generation===epoch&&!error) consent=data===true; return generation===epoch&&consent===true;}).catch(()=>false).finally(()=>{if(generation===epoch)pending=null;}); pending=task; return task; }
  async function visit(page) { if(!identity() || !client())return; const generation=epoch; if(!await check() || generation!==epoch){show();return;} show(); if(window.AnimoaFunnel?.isExcluded?.() || !allowed.has(page))return; const day=new Date().toISOString().slice(0,10); const key=day+':'+page; if(sent.has(key)||inflight.has(key))return; inflight.add(key); try {const {data,error}=await client().rpc('record_animoa_usage_day',{p_module:page}); if(!error&&data===true&&generation===epoch)sent.add(key);}catch{}finally{inflight.delete(key);} }
  document.addEventListener('click',async e=>{const b=e.target.closest('[data-usage-consent]');if(!b||!identity()||!client())return; const generation=++epoch; pending=null; consent=null; const buttons=[...document.querySelectorAll('[data-usage-consent]')];buttons.forEach(x=>x.disabled=true);try{const {data,error}=await client().rpc('set_my_animoa_usage_consent',{p_enabled:b.dataset.usageConsent==='true'});if(error)throw error;if(generation!==epoch)return;consent=data===true;sent.clear();show();}catch{const node=document.getElementById('usageConsentStatus');if(node)node.textContent='Impossible de modifier ce choix. Réessayez.';}finally{buttons.forEach(x=>x.disabled=false);}});
  window.AnimoaUsage={visit:page=>{visit(page).catch(()=>{});}};
})();
