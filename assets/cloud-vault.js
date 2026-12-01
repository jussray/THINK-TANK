// Explicit opt-in cloud backup; local ideas are never uploaded automatically.
(() => {
  'use strict';
  const region = document.getElementById('cloudVault');
  if (!region || !globalThis.ThinkTankStores || !globalThis.ThinkTankContracts) return;
  const message = document.createElement('p');
  message.setAttribute('role', 'status');
  message.setAttribute('aria-live', 'polite');
  const list = document.createElement('div');
  const tools = document.createElement('div');
  tools.className = 'row';
  const store = new ThinkTankStores.LocalIdeaStore();
  region.append(message, tools, list);
  const tell = text => { message.textContent = text; };
  let researchGeneration=0;
  const pendingProviders=new Set();
  const researchRegion=document.createElement('section');
  researchRegion.className='card';
  researchRegion.hidden=true;
  region.append(researchRegion);
  const researchProviders=[
    {id:'firecrawl',label:'Firecrawl',status:'/api/research/status',run:'/api/research/market',topics:['retail','education','productivity','entertainment','accessibility']},
    {id:'exa',label:'Exa',status:'/api/research/exa/status',run:'/api/research/exa',topics:['retail','education','productivity','accessibility']},
  ];
  async function addResearch() {
    const generation=researchGeneration;
    const statuses=await Promise.all(researchProviders.map(async provider=>({
      provider,capability:await call(provider.status).catch(()=>null)
    })));
    if(generation!==researchGeneration)return;
    researchRegion.replaceChildren();
    for(const {provider,capability} of statuses){
      if(capability?.enabled!==true||capability.requiresExplicitConsent!==true)continue;
      const topics=provider.topics.filter(t=>Array.isArray(capability.topics)&&capability.topics.includes(t));
      if(!topics.length)continue;
      const panel=document.createElement('section');
      const heading=document.createElement('h3');
      heading.textContent=provider.label+' public research';
      const label=document.createElement('label');
      label.textContent='Public market research topic ';
      const select=document.createElement('select');
      for(const topic of topics){
        const option=document.createElement('option');option.value=topic;option.textContent=topic;select.append(option);
      }
      label.append(select);
      const output=document.createElement('div');
      output.setAttribute('aria-live','polite');
      const run=button('Search '+provider.label+' public sources',async()=>{
        if(pendingProviders.has(provider.id)||generation!==researchGeneration)return;
        const topic=select.value;
        if(!topics.includes(topic)||!confirm('Search a predefined public topic using '+provider.label+'? No saved idea or account information will be sent to the provider. This consumes the provider’s daily pilot attempt.'))return;
        pendingProviders.add(provider.id);run.disabled=true;output.textContent='Searching public sources…';
        try{
          const data=await call(provider.run,'POST',{topic,consent:true});
          if(generation!==researchGeneration)return;
          if(data?.provider!==provider.id||data.authorizing!==false||data.ideaMutation!==false||!Array.isArray(data.sources)||
            data.sources.some(source=>source?.provider!==provider.id||source.verificationState!=='UNKNOWN'||source.trust!=='UNTRUSTED'||typeof source.url!=='string'))throw Error('Unexpected research response');
          output.replaceChildren();
          const note=document.createElement('p');note.textContent='Unverified candidates · UNKNOWN · no idea changes saved';output.append(note);
          for(const source of data.sources.slice(0,3)){
            const item=document.createElement('p');item.textContent=String(source.title||'Public source')+' — '+source.url;output.append(item);
          }
          if(!data.sources.length){const empty=document.createElement('p');empty.textContent='No source candidates returned.';output.append(empty);}
        }catch{if(generation===researchGeneration)output.textContent='Research not completed. No automatic retry.';}
        finally{if(generation===researchGeneration){pendingProviders.delete(provider.id);run.disabled=false;}}
      });
      panel.append(heading,label,run,output);researchRegion.append(panel);
    }
    researchRegion.hidden=researchRegion.children.length===0;
  }
  function button(label, onClick) {
    const el = document.createElement('button');
    el.className = 'btn';
    el.textContent = label;
    el.type = 'button';
    el.addEventListener('click', () => void onClick());
    return el;
  }
  async function call(url, method = 'GET', body) {
    const options = { method, credentials: 'same-origin', cache: 'no-store' };
    if (body !== undefined) {
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify(body);
    }
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = new Error(data.error || 'Request failed');
      error.status = res.status;
      throw error;
    }
    return data;
  }
  async function refresh() {
    const { ideas } = await call('/api/ideas');
    list.replaceChildren();
    if (!Array.isArray(ideas) || !ideas.length) return tell('Private cloud vault is empty. Save an idea explicitly to back it up.');
    tell(ideas.length + ' private cloud idea(s). They are not public or shared.');
    for (const item of ideas) {
      const itemButton = button(item.title + ' · revision ' + item.revision, async () => {
        try {
          const selected = await call('/api/ideas/' + encodeURIComponent(item.id));
          const record = ThinkTankContracts.normalizeIdeaRecordV1(selected.idea.record);
          const locals = await store.listRecords();
          if (locals.some(x => x.id === record.id) && !confirm('Replace this browser’s copy with the cloud revision? Export a local backup first.')) {
            return tell('Import canceled. No local record was changed.');
          }
          await store.saveCurrent(record);
          location.reload();
        } catch (error) { tell('Cloud import refused: ' + error.message); }
      });
      list.append(itemButton);
    }
  }
  async function saveCurrent() {
    try {
      const current = await store.loadCurrent();
      if (!current) return tell('Create or import an idea in the local workspace first.');
      const record = ThinkTankContracts.normalizeIdeaRecordV1(current);
      const remote = await call('/api/ideas');
      const match = remote.ideas.find(x => x.id === record.id);
      if (match) {
        if (!confirm('Replace your cloud revision ' + match.revision + ' with this browser copy? Export a backup first.')) {
          return tell('Cloud overwrite canceled.');
        }
        await call('/api/ideas/' + record.id, 'PUT', { record, expectedRevision: match.revision });
      } else await call('/api/ideas', 'POST', { record });
      tell('Saved to your private cloud vault. Your local copy was preserved.');
      await refresh();
    } catch (error) { tell('Cloud save refused: ' + error.message); }
  }
  async function signOut() {
    if (!confirm('Sign out? Your browser still holds local ideas. Export a copy and clear browser data before sharing this device.')) return;
    try {
      await call('/api/auth/logout', 'POST', {});
      researchGeneration++;pendingProviders.clear();researchRegion.hidden=true;researchRegion.replaceChildren();
      tools.replaceChildren();
      list.replaceChildren();
      const link = document.createElement('a');
      link.href = './signin.html';
      link.textContent = 'Sign in again';
      tools.append(link);
      tell('Signed out of the cloud vault. Local browser ideas were not deleted.');
    } catch (error) { tell('Sign-out failed: ' + error.message); }
  }
  async function boot() {
    try {
      const { user, service } = await call('/api/auth/me');
      if (service !== 'think-tank-auth-v1' || !user?.userId) throw new Error('Invalid account service');
      const email = typeof user?.email === 'string' ? user.email : 'your account';
      tell('Signed in as ' + email + '. Nothing is uploaded automatically.');
      tools.append(button('Save current idea to private vault', saveCurrent), button('Refresh vault', refresh), button('Sign out of cloud', signOut));
      await refresh();
      await addResearch();
    } catch (error) {
      if (error.status === 401) {
        const link = document.createElement('a');
        link.href = './signin.html';
        link.textContent = 'Sign in to use a private cloud vault';
        tools.append(link);
        tell('Your ideas are currently only stored in this browser.');
      } else tell('Cloud vault is unavailable. Local ideas and exports still work.');
    }
  }
  void boot();
})();