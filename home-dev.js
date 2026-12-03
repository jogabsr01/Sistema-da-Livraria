'use strict';
(() => {
  const ORIGIN=(globalThis.LivrariaOrigin?.current(location.origin)||'https://dev--merry-chimera-49a1f3.netlify.app');
  const $=id=>document.getElementById(id);
  const recentEntry=new URLSearchParams(location.search).get('entrada')==='confirmada';
  let entryDiagnostic=null;
  function failedEntry(http,code,elapsedMs){
    $('welcome').hidden=true;$('sign-in').hidden=true;$('entry-failure').hidden=false;$('retry').hidden=false;$('retry').textContent='Conferir sessão';
    $('status').textContent='Sua entrada ainda não pôde ser confirmada.';
    entryDiagnostic={version:1,environment:'dev',page:'home',at:new Date().toISOString(),http,code,elapsedMs};
    $('entry-diagnostic').textContent='Sessão / '+code+' / HTTP: '+http+' / espera: '+(elapsedMs/1000).toFixed(1)+'s';
  }
  $('download-entry-diagnostic').addEventListener('click',()=>{if(!entryDiagnostic)return;const url=URL.createObjectURL(new Blob([JSON.stringify(entryDiagnostic,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='livraria-diagnostico-home.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
  let memberAssetsLoaded=false;
  function memberAssets(){
    if(memberAssetsLoaded)return;memberAssetsLoaded=true;
    for(const src of ['/account-menu.js','/notification-badge.js']){const script=document.createElement('script');script.src=src;script.defer=true;document.head.append(script);}
  }
  let authenticated=false, destination='/catalogo-dev.html', stream=null, reader=null, generation=0, checking=false, cameraStartTimer;
  const sessionCacheKey='livraria.navigation.session.v1';
  function clearSessionCache(){try{sessionStorage.removeItem(sessionCacheKey);}catch{}}
  function cachedSession(){try{const value=JSON.parse(sessionStorage.getItem(sessionCacheKey)||'null'),now=Date.now();if(value&&typeof value.id==='string'&&value.id&&['SUPER_ADMIN','ADMIN','ATENDENTE'].includes(value.role)&&Number.isFinite(value.at)&&value.at<=now&&now-value.at<60000&&Number.isFinite(value.expiresAt)&&value.expiresAt>now)return value;}catch{}return null;}
  function cacheSession(user){if(typeof user.id!=='string'||!user.id||!Number.isFinite(user.expiresAt)||user.expiresAt<=Date.now())return;try{sessionStorage.setItem(sessionCacheKey,JSON.stringify({id:user.id,role:user.role,expiresAt:user.expiresAt,at:Date.now()}));}catch{}}
  function showMember(role){authenticated=true;document.body.dataset.sessionRole=role;window.dispatchEvent(new Event('livraria:session-ready'));$('welcome').hidden=true;$('member-intro').hidden=false;$('account-navigation').hidden=false;document.body.classList.add('is-member');$('home').hidden=false;$('status').textContent='O que você quer fazer agora?';memberAssets();document.querySelectorAll('[data-admin]').forEach(node=>node.hidden=!['SUPER_ADMIN','ADMIN'].includes(role));}
  function hideMember(){authenticated=false;$('home').hidden=true;$('member-intro').hidden=true;$('account-navigation').hidden=true;document.body.classList.remove('is-member');delete document.body.dataset.sessionRole;document.querySelectorAll('[data-admin]').forEach(node=>node.hidden=true);}
  function stopCamera(){
    generation++;reader?.reset();reader=null;
    clearTimeout(cameraStartTimer);
    stream?.getTracks().forEach(track=>track.stop());stream=null;
    $('barcode-video').srcObject=null;$('camera-panel').hidden=true;$('open-camera').disabled=false;
  }
  function go(query){
    if(!authenticated||!query.trim()||query.length>100)return;
    stopCamera();location.assign(destination+'?'+new URLSearchParams({q:query.trim()}));
  }
  function openLookup(purchase){
    if(!authenticated)return;
    stopCamera();destination=purchase?'/caixa-dev.html':'/catalogo-dev.html';
    $('lookup-title').textContent=purchase?'Nova compra':'Pesquisar produto';
    $('lookup-status').textContent='';$('book-query').value='';$('lookup').showModal();$('open-camera').focus();
  }
  $('new-purchase').addEventListener('click',()=>openLookup(true));
  $('search-product').addEventListener('click',()=>openLookup(false));
  $('close-lookup').addEventListener('click',()=>$('lookup').close());
  $('lookup').addEventListener('close',stopCamera);
  $('lookup').addEventListener('cancel',stopCamera);
  $('search-name').addEventListener('click',()=>{stopCamera();$('lookup-status').textContent='Digite o nome do livro para pesquisar.';$('book-query').focus();});
  $('stop-camera').addEventListener('click',()=>{stopCamera();$('lookup-status').textContent='Câmera desligada. Você também pode digitar o código ou o nome.';});
  $('lookup-form').addEventListener('submit',event=>{event.preventDefault();go($('book-query').value);});
  $('open-camera').addEventListener('click',async()=>{
    stopCamera();const ticket=generation;
    if(!authenticated||!$('lookup').open)return;
    if(!navigator.mediaDevices?.getUserMedia||!globalThis.ZXing){$('lookup-status').textContent='A leitura pela câmera não está disponível neste navegador. Digite o código de barras ou busque pelo nome.';return;}
    $('open-camera').disabled=true;$('lookup-status').textContent='Autorize a câmera para ler o código de barras.';
    try{
      const acquired=await LivrariaBarcodeCamera.open(navigator.mediaDevices,()=>ticket===generation&&$('lookup').open&&!document.hidden);
      if(!acquired)return;
      if(ticket!==generation||!$('lookup').open||document.hidden){acquired.getTracks().forEach(track=>track.stop());return;}
      stream=acquired;$('camera-panel').hidden=false;
      cameraStartTimer=setTimeout(()=>{if(ticket===generation&&(!$('barcode-video').videoWidth||$('barcode-video').paused)){stopCamera();$('lookup-status').textContent='A prévia da câmera não iniciou. Tente novamente ou digite o código.';}},8000);
      reader=LivrariaBarcodeCamera.createReader(ZXing);
      acquired.getVideoTracks()[0]?.addEventListener('ended',()=>{if(ticket===generation){stopCamera();$('lookup-status').textContent='A câmera foi interrompida. Abra novamente ou digite o código.';}},{once:true});
      $('lookup-status').textContent='Aponte a câmera para o código de barras do livro.';
      await reader.decodeFromStream(stream,$('barcode-video'),(result,error)=>{
        if(ticket!==generation||!$('lookup').open)return;
        if(error&&!LivrariaBarcodeCamera.isExpectedDecodeError(error,ZXing)){stopCamera();$('lookup-status').textContent='Não foi possível ler a imagem da câmera. Abra novamente ou digite o código.';return;}
        if(!result)return;
        const code=result.getText();
        if(typeof code==='string'&&/^[A-Za-z0-9][A-Za-z0-9 ._\/-]{0,99}$/.test(code))go(code);
      });
    }catch{
      if(ticket!==generation)return;
      stopCamera();$('lookup-status').textContent='Não foi possível abrir a câmera. Confira a permissão do navegador ou digite o código ou nome do livro.';
    }
  });
  async function load(){
    if(checking)return;const started=performance.now();let http=0;checking=true;$('entry-failure').hidden=true;$('sign-in').hidden=true;$('retry').textContent='Tentar novamente';$('welcome').hidden=true;$('retry').hidden=true;
    if(location.origin!==ORIGIN){$('status').textContent='Abra o endereço da livraria para continuar.';checking=false;return;}
    const cached=null;hideMember();
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
    try{
      if(!cached)$('status').textContent=recentEntry?'Abrindo sua livraria…':'Conferindo seu acesso…';
      const response=await fetch('/api/v1/session',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
      http=response.status;
      if((response.headers.get('content-type')||'').includes('text/html')){failedEntry(http,'SESSION_RESPONSE_HTML',Math.round(performance.now()-started));return;}
      if(response.status===401||response.status===403){clearSessionCache();hideMember();window.dispatchEvent(new CustomEvent('livraria:profile-invalidated',{detail:{wipe:true}}));if(recentEntry){let code='SESSION_REJECTED';try{const failure=await response.json();if(['UNAUTHENTICATED','WORKSPACE_UNAUTHENTICATED','FORBIDDEN','WORKSPACE_FORBIDDEN','REAUTHENTICATION_REQUIRED'].includes(failure?.error?.code))code=failure.error.code;}catch{}failedEntry(http,code,Math.round(performance.now()-started));return;}$('status').textContent='Entre na sua conta para abrir a livraria.';$('welcome').hidden=false;$('sign-in').hidden=false;return;}
      if(!response.ok)throw Error('UNAVAILABLE');
      const {data}=await response.json();
      if(!['SUPER_ADMIN','ADMIN','ATENDENTE'].includes(data?.user?.role))throw Error('INVALID_SESSION');
      if(cached&&cached.id!==data.user.id)window.dispatchEvent(new CustomEvent('livraria:profile-invalidated',{detail:{wipe:true}}));cacheSession(data.user);showMember(data.user.role);
    }catch{if(cached){$('status').textContent='Não foi possível atualizar a sessão. Tente novamente.';$('retry').hidden=false;}else if(recentEntry)failedEntry(http,'SESSION_UNAVAILABLE',Math.round(performance.now()-started));else{$('status').textContent='Não foi possível conferir seu acesso. Tente novamente.';$('retry').hidden=false;}}
    finally{clearTimeout(timer);checking=false;}
  }
  $('retry').addEventListener('click',load);
  window.addEventListener('pagehide',stopCamera);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopCamera();});
  window.addEventListener('pageshow',event=>{if(event.persisted){$('lookup').close();load();}});
  load();
})();
