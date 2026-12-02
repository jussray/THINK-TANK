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
  let aiAvailable = false;
  let aiPending = false;
  let sessionGeneration = 0;
  const aiResult = document.createElement('section');
  aiResult.className = 'card';
  aiResult.setAttribute('aria-live', 'polite');
  aiResult.hidden = true;
  region.append(aiResult);
  region.append(message, tools, list);
  const tell = text => { message.textContent = text; };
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
    const generation=sessionGeneration;
    const statuses=await Promise.all(researchProviders.map(async provider=>({
      provider,capability:await call(provider.status).catch(()=>null)
    })));
    if(generation!==sessionGeneration)return;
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
        if(pendingProviders.has(provider.id)||generation!==sessionGeneration)return;
        const topic=select.value;
        if(!topics.includes(topic)||!confirm('Search a predefined public topic using '+provider.label+'? No saved idea or account information will be sent to the provider. This consumes the provider’s daily pilot attempt.'))return;
        pendingProviders.add(provider.id);run.disabled=true;output.textContent='Searching public sources…';
        try{
          const data=await call(provider.run,'POST',{topic,consent:true});
          if(generation!==sessionGeneration)return;
          if(data?.provider!==provider.id||data.authorizing!==false||data.ideaMutation!==false||!Array.isArray(data.sources)||
            data.sources.some(source=>source?.provider!==provider.id||source.verificationState!=='UNKNOWN'||source.trust!=='UNTRUSTED'||typeof source.url!=='string'))throw Error('Unexpected research response');
          output.replaceChildren();
          const note=document.createElement('p');note.textContent='Unverified candidates · UNKNOWN · no idea changes saved';output.append(note);
          for(const source of data.sources.slice(0,3)){
            const item=document.createElement('p');item.textContent=String(source.title||'Public source')+' — '+source.url;output.append(item);
          }
          if(!data.sources.length){const empty=document.createElement('p');empty.textContent='No source candidates returned.';output.append(empty);}
        }catch{if(generation===sessionGeneration)output.textContent='Research not completed. No automatic retry.';}
        finally{if(generation===sessionGeneration){pendingProviders.delete(provider.id);run.disabled=false;}}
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
  async function useAi(ideaId, operation, expectedRevision) {
    if (!aiAvailable || aiPending) return;
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision<1) return tell('Refresh your vault before requesting AI.');
    const kind = operation === 'synthesize' ? 'a nine-module draft startup package' : 'one follow-up question';
    const agreed = confirm(
      'Send saved revision ' + expectedRevision + ' of this private idea and its interview answers to Anthropic to generate ' + kind +
      '? Your idea will be shared with an external AI provider for this request. ' +
      'The response will be a draft; Think Tank will not automatically publish or overwrite any work.'
    );
    if (!agreed) return tell('AI request canceled. Nothing was sent.');
    const generation = sessionGeneration;
    aiPending = true;
    aiResult.setAttribute('aria-busy', 'true');
    tell('Requesting an AI draft for the selected private idea…');
    aiResult.hidden = false;
    aiResult.replaceChildren();
    const status = document.createElement('p');
    status.textContent = 'Requesting ' + kind + '…';
    aiResult.append(status);
    try {
      const data = await call('/api/ai/' + operation, 'POST', {
        ideaId, expectedRevision, externalAIConsent: true
      });
      if (generation !== sessionGeneration) return;
      if (data.ideaId !== ideaId || data.sourceVaultRevision !== expectedRevision) throw new Error('AI response does not match the approved idea revision');
      aiResult.replaceChildren();
      const label = document.createElement('p');
      label.textContent = 'AI-generated draft · unverified · no changes saved';
      aiResult.append(label);
      if (operation === 'interview') {
        const question = document.createElement('p');
        question.textContent = data.question;
        aiResult.append(question);
      } else if (data.status === 'pending-founder-review' && data.modules) {
        for (const [name, text] of Object.entries(data.modules)) {
          const section = document.createElement('details');
          const title = document.createElement('summary');
          title.textContent = name.replaceAll('_', ' ');
          const description = document.createElement('p');
          description.textContent = String(text);
          section.append(title, description);
          aiResult.append(section);
        }
      } else throw new Error('AI returned an invalid draft');
      tell('AI response ready for your review. Your saved record was not modified.');
    } catch (error) {
      if (generation !== sessionGeneration) return;
      aiResult.replaceChildren();
      const warning = document.createElement('p');
      warning.textContent = 'AI request not completed: ' + error.message;
      aiResult.append(warning,button('Check request receipt (no new AI call)',async()=>{
        if(generation!==sessionGeneration)return;
        try {
          const {executionReceipt:r}=await call('/api/ai/receipt','POST',{ideaId,expectedRevision,action:operation});
          if(generation!==sessionGeneration)return;
          tell('Receipt '+r.id+': '+r.status+'. This does not recover the draft or prove provider billing.');
        } catch (lookupError) {
          if(generation===sessionGeneration)tell('Receipt lookup: '+lookupError.message+'. No AI retry was made.');
        }
      }));
      tell('AI request failed. Your saved ideas remain unchanged.');
    } finally {
      if (generation === sessionGeneration) {
        aiPending = false;
        aiResult.removeAttribute('aria-busy');
      }
    }
  }
  async function refresh() {
    const generation = sessionGeneration;
    const { ideas } = await call('/api/ideas');
    if (generation !== sessionGeneration) return;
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
      if (aiAvailable) {
        const row = document.createElement('div');
        row.className = 'row';
        row.append(
          itemButton,
          button('Ask AI a question', () => useAi(item.id, 'interview', item.revision)),
          button('Draft startup package', () => useAi(item.id, 'synthesize', item.revision))
        );
        list.append(row);
      } else {
        list.append(itemButton);
      }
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
      sessionGeneration++;
      aiAvailable = false;
      aiPending = false;
      aiResult.replaceChildren();
      aiResult.hidden = true;
      aiResult.removeAttribute('aria-busy');
      pendingProviders.clear();
      researchRegion.hidden = true;
      researchRegion.replaceChildren();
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
    const generation = sessionGeneration;
    try {
      const { user, service } = await call('/api/auth/me');
      if (service !== 'think-tank-auth-v1' || !user?.userId) throw new Error('Invalid account service');
      const email = typeof user?.email === 'string' ? user.email : 'your account';
      tell('Signed in as ' + email + '. Nothing is uploaded automatically.');
      tools.append(button('Save current idea to private vault', saveCurrent), button('Refresh vault', refresh), button('Sign out of cloud', signOut));
      // Only render AI actions when the authenticated backend explicitly
      // reports an enabled, rate-limited provider. No data leaves on page load.
      const capability = await call('/api/ai/status').catch(() => ({ enabled: false }));
      if (generation !== sessionGeneration) return;
      aiAvailable = capability.enabled === true && capability.requiresExplicitConsent === true;
      await refresh();
      if (generation === sessionGeneration) await addResearch();
    } catch (error) {
      if (generation !== sessionGeneration) return;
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