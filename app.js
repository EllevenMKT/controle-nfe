{
/* ================= utilidades ================= */
const $=s=>document.querySelector(s);
const fmt=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const money=v=>fmt.format(+v||0);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const parseVal=s=>{s=String(s??'').trim().replace(/[R$\s]/g,'');if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');const n=parseFloat(s);return isFinite(n)?Math.round(n*100)/100:NaN};
const toD=s=>{if(!s)return null;const[y,m,d]=String(s).slice(0,10).split('-').map(Number);return new Date(y,m-1,d)};
const today=()=>{const t=new Date();t.setHours(0,0,0,0);return t};
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const br=s=>{const d=toD(s);return d?d.toLocaleDateString('pt-BR'):'—'};
const days=s=>Math.round((toD(s)-today())/864e5);
const uid=()=>crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c=='x'?r:(r&3|8)).toString(16)});
const pl=(n,a,b)=>n==1?a:b;
const ls={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};

/* tabelas responsivas: rótulo de cada célula no celular */
new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document,{childList:true,subtree:true});

const toast=t=>{const e=$('#toast');e.textContent=t;e.classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove('on'),2800)};
const note=t=>{$('#noteBox').innerHTML=t?`<div class="note">${esc(t)}</div>`:''};
const show=v=>{for(const id of ['vLogin','vDenied','vReset','vApp'])$('#'+id).hidden=id!=v};

/* ================= estado ================= */
let ordB=ls.get('nfe.ordB','venc'),ordN=ls.get('nfe.ordN','emissao');
const lancado=x=>x.criado?'lançado '+new Date(x.criado).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
let NF={},BO={},loaded=false,alertDays=ls.get('nfe.alert',7),filt='abertos',user=null,chan=null;
$('#alertDays').value=alertDays;

/* banco ⇄ app */
const nfFromRow=r=>({criado:r.criado_em||'',numero:r.numero,serie:r.serie||'',emitente:r.emitente,cnpj:r.cnpj||'',emissao:r.emissao||'',valor:+r.valor,chave:r.chave||'',obs:r.obs||''});
const boFromRow=r=>({criado:r.criado_em||'',nfeId:r.nfe_id||'',parcela:r.parcela||'',valor:+r.valor,venc:r.venc,banco:r.banco||'',linha:r.linha||'',pago:!!r.pago,pagoEm:r.pago_em||'',obs:r.obs||''});
const nfToRow=(id,n)=>({id,numero:n.numero,serie:n.serie||null,emitente:n.emitente,cnpj:n.cnpj||null,emissao:n.emissao||null,valor:n.valor,chave:n.chave||null,obs:n.obs||null});
const boToRow=(id,b)=>({id,nfe_id:b.nfeId||null,parcela:b.parcela||null,valor:b.valor,venc:b.venc,banco:b.banco||null,linha:b.linha||null,pago:!!b.pago,pago_em:b.pago?(b.pagoEm||iso(today())):null,obs:b.obs||null});

/* ================= Supabase ================= */
const cfg=window.APP_CONFIG||{};
const configured=cfg.SUPABASE_URL&&!/SEU-PROJETO/.test(cfg.SUPABASE_URL)&&window.supabase;
// "Manter conectado": com a opção ligada a sessão fica no aparelho (localStorage);
// desligada, só até fechar o navegador/app (sessionStorage).
const lembrar=()=>ls.get('nfe.lembrar',true);
const guarda={
  getItem:k=>{try{return sessionStorage.getItem(k)??localStorage.getItem(k)}catch(e){return null}},
  setItem:(k,v)=>{try{if(lembrar()){localStorage.setItem(k,v);sessionStorage.removeItem(k)}else{sessionStorage.setItem(k,v);localStorage.removeItem(k)}}catch(e){}},
  removeItem:k=>{try{localStorage.removeItem(k);sessionStorage.removeItem(k)}catch(e){}}};
const sb=configured?window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY,{auth:{storage:guarda,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null;
const here=location.origin+location.pathname;

const cacheKey=()=>'nfe.cache.'+(user?.id||'x');
const saveCache=()=>ls.set(cacheKey(),{NF,BO,at:Date.now()});

async function loadAll(){
  try{
    const [n,b]=await Promise.all([sb.from('nfes').select('*'),sb.from('boletos').select('*')]);
    if(n.error||b.error)throw(n.error||b.error);
    NF={};n.data.forEach(r=>NF[r.id]=nfFromRow(r));BO={};b.data.forEach(r=>BO[r.id]=boFromRow(r));
    loaded=true;saveCache();note('');$('#status').textContent='Sincronizado · '+new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
  }catch(e){
    const c=ls.get(cacheKey(),null);
    if(c){NF=c.NF;BO=c.BO;loaded=true;note(`Sem conexão — mostrando a última cópia salva (${new Date(c.at).toLocaleString('pt-BR')}). Alterações precisam de internet.`)}
    else{loaded=true;note('Não foi possível carregar os dados. Verifique a internet e tente de novo.')}
    $('#status').textContent='Offline';
  }
  render();maybeNotify();
}
let rl;const reloadSoon=()=>{clearTimeout(rl);rl=setTimeout(loadAll,400)};

async function enter(session){
  user=session?.user||null;
  if(!user){if(chan){sb.removeChannel(chan);chan=null}show('vLogin');return}
  $('#who').textContent='Conectado como '+user.email;
  // acesso liberado?
  const m=await sb.from('membros').select('email').limit(1);
  if(!m.error&&!m.data.length){$('#dnEmail').textContent=user.email;show('vDenied');return}
  show('vApp');
  const c=ls.get(cacheKey(),null);if(c&&!loaded){NF=c.NF;BO=c.BO;loaded=true;render()}
  await loadAll();
  loadCert();
  if(!chan){chan=sb.channel('mudancas')
    .on('postgres_changes',{event:'*',schema:'public',table:'nfes'},reloadSoon)
    .on('postgres_changes',{event:'*',schema:'public',table:'boletos'},reloadSoon).subscribe()}
}

const fail=e=>{const m=String(e?.message||'');toast(/fetch|network/i.test(m)?'Sem internet — a alteração não foi salva.':/row-level|permission/i.test(m)?'Sua conta não tem permissão para alterar os dados.':'Não foi possível salvar: '+m);throw e};
async function putNf(id,n){const r=await sb.from('nfes').upsert(nfToRow(id,n));if(r.error)fail(r.error);NF[id]={...n,criado:NF[id]?.criado||new Date().toISOString()};saveCache();render()}
async function putBo(id,b){const r=await sb.from('boletos').upsert(boToRow(id,b));if(r.error)fail(r.error);BO[id]={...b,criado:BO[id]?.criado||new Date().toISOString()};saveCache();render()}
async function putBos(list){if(!list.length)return;const r=await sb.from('boletos').insert(list.map(([id,b])=>boToRow(id,b)));if(r.error)fail(r.error);const agora=new Date().toISOString();list.forEach(([id,b])=>BO[id]={...b,criado:agora});saveCache();render()}
async function delNf(id){const r=await sb.from('nfes').delete().eq('id',id);if(r.error)fail(r.error);delete NF[id];for(const k in BO)if(BO[k].nfeId==id)delete BO[k];saveCache();render()}
async function delBo(id){const r=await sb.from('boletos').delete().eq('id',id);if(r.error)fail(r.error);delete BO[id];saveCache();render()}

/* ================= login ================= */
let signup=false;
const lgMode=()=>{$('#lgTitle').textContent=signup?'Criar conta':'Entrar';$('#lgBtn').textContent=signup?'Criar conta':'Entrar';$('#lgToggle').textContent=signup?'Já tenho conta':'Criar conta';$('#lgPass').autocomplete=signup?'new-password':'current-password';$('#lgMsg').textContent=''};
$('#lgToggle').onclick=()=>{signup=!signup;lgMode()};
$('#lgLembrar').checked=lembrar();if(lembrar()&&ls.get('nfe.email',''))$('#lgEmail').value=ls.get('nfe.email','');
$('#lgForm').onsubmit=async e=>{e.preventDefault();const email=$('#lgEmail').value.trim(),password=$('#lgPass').value;$('#lgMsg').textContent='Aguarde…';
  const lem=$('#lgLembrar').checked;ls.set('nfe.lembrar',lem);ls.set('nfe.email',lem?email:'');
  if(signup){const r=await sb.auth.signUp({email,password,options:{emailRedirectTo:here}});
    $('#lgMsg').textContent=r.error?'Erro: '+r.error.message:r.data.session?'':'Conta criada! Abra o link enviado para '+email+' para confirmar.'}
  else{const r=await sb.auth.signInWithPassword({email,password});$('#lgMsg').textContent=r.error?(/Invalid login/i.test(r.error.message)?'E-mail ou senha incorretos.':/not confirmed/i.test(r.error.message)?'Confirme seu e-mail pelo link que enviamos.':'Erro: '+r.error.message):''}};
$('#lgForgot').onclick=async()=>{const email=$('#lgEmail').value.trim();if(!email){$('#lgMsg').textContent='Digite seu e-mail acima e clique de novo.';return}
  const r=await sb.auth.resetPasswordForEmail(email,{redirectTo:here});$('#lgMsg').textContent=r.error?'Erro: '+r.error.message:'Enviamos um link para redefinir a senha.'};
$('#rsForm').onsubmit=async e=>{e.preventDefault();const r=await sb.auth.updateUser({password:$('#rsPass').value});if(r.error){toast('Erro: '+r.error.message);return}toast('Senha alterada');const s=await sb.auth.getSession();enter(s.data.session)};
$('#logout').onclick=$('#dnOut').onclick=async()=>{await sb.auth.signOut();NF={};BO={};loaded=false;show('vLogin')};
$('#dnRetry').onclick=async()=>{const s=await sb.auth.getSession();enter(s.data.session)};

/* ================= situação ================= */
const st=b=>{if(b.pago)return{k:'pago',t:'Pago'+(b.pagoEm?' em '+br(b.pagoEm):'')};const n=days(b.venc);
  if(n<0)return{k:'venc',t:`Vencido há ${-n} ${pl(-n,'dia','dias')}`};if(n==0)return{k:'prox',t:'Vence hoje'};
  if(n<=alertDays)return{k:'prox',t:`Vence em ${n} ${pl(n,'dia','dias')}`};return{k:'aberto',t:`Em aberto · ${n} dias`}};
const nfOf=b=>NF[b.nfeId];
const nfLabel=n=>n?`NF ${esc(n.numero)}${n.serie?'/'+esc(n.serie):''}`:'Sem nota';
const bosOf=id=>Object.entries(BO).filter(([,b])=>b.nfeId==id);
const nfSt=id=>{const n=NF[id],bs=bosOf(id).map(x=>x[1]),soma=bs.reduce((a,b)=>a+(+b.valor||0),0),pagos=bs.filter(b=>b.pago).length;
  let k,t;if(!bs.length){k='aberto';t='Sem boletos'}else if(pagos==bs.length){k='pago';t='Quitada'}
  else if(bs.some(b=>!b.pago&&days(b.venc)<0)){k='venc';t='Com vencido'}else if(pagos){k='prox';t='Parcial'}else{k='aberto';t='Em aberto'}
  return{k,t,soma,pagos,qt:bs.length,dif:Math.round(((+n?.valor||0)-soma)*100)/100}};
const dueList=()=>Object.entries(BO).filter(([,b])=>!b.pago&&b.venc&&days(b.venc)<=alertDays).sort((a,b)=>a[1].venc.localeCompare(b[1].venc));

/* ================= telas ================= */
function renderHome(){const h=new Date().getHours();$('#ola').textContent=h<12?'Bom dia!':h<18?'Boa tarde!':'Boa noite!';
  if(!loaded){$('#hSemana').textContent='…';return}
  const ini=segunda(0),fim=new Date(ini);fim.setDate(ini.getDate()+6);const a=iso(ini),z=iso(fim);
  const l=Object.values(BO).filter(b=>!b.pago&&b.venc&&b.venc>=a&&b.venc<=z),v=Object.values(BO).filter(b=>!b.pago&&b.venc&&b.venc<iso(today()));
  $('#hSemana').textContent=money(l.reduce((s,b)=>s+(+b.valor||0),0));
  $('#hSemanaSub').textContent=`${l.length} ${pl(l.length,'boleto','boletos')} de ${dm(ini)} a ${dm(fim)}`+(v.length?` · ${v.length} ${pl(v.length,'vencido','vencidos')} de antes`:'');}
function render(){renderHome();renderTop();renderSemana();renderAlerts();renderB();renderN();draw()}

function renderTop(){
  const ab=Object.values(BO).filter(b=>!b.pago&&b.venc),v=ab.filter(b=>days(b.venc)<0),p=ab.filter(b=>{const n=days(b.venc);return n>=0&&n<=alertDays});
  const sum=a=>a.reduce((s,b)=>s+(+b.valor||0),0);const t=today(),mes=Object.values(BO).filter(b=>{const d=toD(b.pagoEm);return b.pago&&d&&d.getMonth()==t.getMonth()&&d.getFullYear()==t.getFullYear()});
  const parts=[];if(v.length)parts.push(`${v.length} ${pl(v.length,'boleto vencido','boletos vencidos')}`);if(p.length)parts.push(`${p.length} ${pl(p.length,'vence','vencem')} nos próximos ${alertDays} dias`);
  $('#finding').textContent=!loaded?'Controle de NF-e e boletos':parts.length?parts.join(' · '):ab.length?'Nenhum boleto vencido ou próximo do vencimento':'Controle de NF-e e boletos';
  const nn=Object.keys(NF).length;
  $('#kpis').innerHTML=[['','Total a pagar',sum(ab),`${ab.length} ${pl(ab.length,'boleto em aberto','boletos em aberto')} · ${nn} ${pl(nn,'nota','notas')}`],['','Pago neste mês',sum(mes),`${mes.length} ${pl(mes.length,'boleto','boletos')}`]]
    .map(([c,l,val,s])=>`<div class="k ${c}"><span>${l}</span><b>${money(val)}</b><span>${s}</span></div>`).join('');
}

/* ================= ícones (desenhados aqui, traço simples) ================= */
const IC={
  alerta:'<path d="M12 3.5 2.8 19.5h18.4z"/><path d="M12 9.5v4.5"/><circle cx="12" cy="16.9" r=".6" fill="currentColor"/>',
  relogio:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  calendario:'<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  check:'<circle cx="12" cy="12" r="8.5"/><path d="m8 12.3 2.7 2.7L16.2 9.5"/>',
  boleto:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M6.5 9v6M9 9v6M11 9v6M14 9v6M16 9v6M18 9v6"/>',
  nota:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>',
  copiar:'<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>',
  editar:'<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  mais:'<path d="M12 5v14M5 12h14"/>',
  sino:'<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  desfazer:'<path d="M9 7 4.5 11.5 9 16"/><path d="M4.5 11.5H15a4.5 4.5 0 0 1 0 9h-2"/>',
  pronto:'<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  camera:'<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  voltar:'<path d="M15 5.5 8.5 12l6.5 6.5"/>'};
const ic=(n,c='')=>`<svg class="ico ${c}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${IC[n]}</svg>`;
const SEM=['domingo','segunda','terça','quarta','quinta','sexta','sábado'];
function quando(b){if(b.pago)return b.pagoEm?`Pago em ${br(b.pagoEm)}`:'Pago';const n=days(b.venc),d=toD(b.venc),dd=dm(d);
  if(n<-1)return `Venceu há ${-n} dias · ${dd}`;if(n==-1)return `Venceu ontem · ${dd}`;if(n==0)return 'Vence hoje';if(n==1)return 'Vence amanhã';
  if(n<7)return `Vence ${SEM[d.getDay()]}${d.getDay()>0&&d.getDay()<6?'-feira':''} · ${dd}`;return `Vence em ${br(b.venc)}`}
const icoSt={venc:'alerta',prox:'relogio',aberto:'calendario',pago:'check'};
function boCard(id,b,compacto){const n=nfOf(b),s=st(b);
  return `<article class="card st-${s.k}">
    <div class="ci">${ic(icoSt[s.k])}</div>
    <div class="cb"><strong class="ct">${esc(n?.fantasia||n?.emitente||b.banco||'Boleto')}</strong>
      <span class="m">${n?nfLabel(n):'Sem nota'}${b.parcela?' · parcela '+esc(b.parcela):''}${!compacto&&ordB=='rec'&&b.criado?' · '+lancado(b):''}</span>
      <span class="qd">${quando(b)}</span></div>
    <div class="cv">${money(b.valor)}</div>
    <div class="ca">${b.pago?`<button class="sm" data-unpay="${id}">${ic('desfazer')} Desfazer</button>`:`<button class="sm pagar" data-pay="${id}">${ic('pronto')} Marcar como pago</button>`}
      ${b.linha&&!b.pago?`<button class="sm" data-copy="${id}" title="Copiar código do boleto">${ic('copiar')} Copiar código</button>`:''}
      <button class="sm" data-eb="${id}" aria-label="Abrir boleto">${ic('editar')}${compacto?'':' Editar'}</button></div></article>`}
const boLine=(id,b)=>boCard(id,b,true);
function renderAlerts(){
  if(!loaded){$('#alerts').innerHTML='<div class="empty">Carregando…</div>';return}
  const l=dueList();
  $('#alerts').innerHTML=l.length?`<div class="cards">${l.slice(0,4).map(([id,b])=>boLine(id,b)).join('')}</div>${l.length>4?`<button class="maislink" data-go="boletos">Ver mais ${l.length-4} ${pl(l.length-4,'conta','contas')} para pagar</button>`:''}`:`<div class="empty vazio-ok">${ic(Object.keys(BO).length?'check':'boleto','grande')}<span>${Object.keys(BO).length?`Tudo em dia! Nada vencido nem vencendo nos próximos ${alertDays} dias.`:'Lance uma nota fiscal e seus boletos para começar a acompanhar os vencimentos.'}</span></div>`;
  $('#notifBtn').hidden=!('Notification' in window)||Notification.permission!='default';
}

const FILTS=[['abertos','Em aberto'],['venc','Vencidos'],['prox','Próximos'],['pago','Pagos'],['todos','Todos']];
function boFiltered(){const q=$('#qB').value.trim().toLowerCase(),fx=FAIXAS.find(f=>'faixa:'+f.k==filt);
  return Object.entries(BO).filter(([,b])=>{if(fx)return naFaixa(fx,b);if(filt.startsWith('dia:'))return b.venc==filt.slice(4);if(filt.startsWith('semana:')){const a=filt.slice(7),f=toD(a);f.setDate(f.getDate()+6);return b.venc>=a&&b.venc<=iso(f)}const k=st(b).k;return filt=='todos'||(filt=='abertos'?k!='pago':k==filt)})
    .filter(([,b])=>{if(!q)return true;const n=nfOf(b)||{};return[n.numero,n.emitente,n.cnpj,b.banco,b.linha,b.parcela,b.obs].join(' ').toLowerCase().includes(q)})
    .sort((a,b)=>ordB=='rec'?(b[1].criado||'').localeCompare(a[1].criado||''):filt=='pago'?(b[1].pagoEm||'').localeCompare(a[1].pagoEm||''):(a[1].venc||'').localeCompare(b[1].venc||''))}
function renderB(){
  const fx=FAIXAS.find(f=>'faixa:'+f.k==filt);
  $('#chips').innerHTML=FILTS.map(([k,l])=>`<button class="chip" aria-pressed="${filt==k}" data-f="${k}">${l}</button>`).join('')+(fx?`<button class="chip" aria-pressed="true" data-f="abertos" title="Limpar filtro">${fx.t} ✕</button>`:'')+(filt.startsWith('dia:')?`<button class="chip" aria-pressed="true" data-f="abertos" title="Limpar filtro">Dia ${br(filt.slice(4))} ✕</button>`:'')+(filt.startsWith('semana:')?(f=>{const z=toD(f);z.setDate(z.getDate()+6);return `<button class="chip" aria-pressed="true" data-f="abertos" title="Limpar filtro">Semana ${dm(toD(f))} a ${dm(z)} ✕</button>`})(filt.slice(7)):'');
  if(!loaded){$('#tblB').innerHTML='<div class="empty">Carregando…</div>';return}
  const l=boFiltered();
  if(!l.length){$('#tblB').innerHTML=`<div class="empty vazio-ok">${ic('boleto','grande')}<span>${Object.keys(BO).length?'Nenhum boleto neste filtro.':'Nenhum boleto lançado ainda. Toque em "+ Boleto" para começar.'}</span></div>`;return}
  const tot=l.reduce((s,[,b])=>s+(+b.valor||0),0);
  $('#tblB').innerHTML=`<p class="soma">${l.length} ${pl(l.length,'boleto','boletos')} · total <strong>${money(tot)}</strong></p><div class="cards">${l.map(([id,b])=>boCard(id,b)).join('')}</div>`;
}

function renderN(){
  if(!loaded){$('#tblN').innerHTML='<div class="empty">Carregando…</div>';return}
  const q=$('#qN').value.trim().toLowerCase();
  const l=Object.entries(NF).filter(([,n])=>!q||[n.numero,n.serie,n.emitente,n.cnpj,n.chave,n.obs].join(' ').toLowerCase().includes(q)).sort((a,b)=>ordN=='rec'?(b[1].criado||'').localeCompare(a[1].criado||''):(b[1].emissao||'').localeCompare(a[1].emissao||''));
  if(!l.length){$('#tblN').innerHTML=`<div class="empty vazio-ok">${ic('nota','grande')}<span>${Object.keys(NF).length?'Nenhuma nota encontrada.':'Nenhuma nota lançada ainda. Toque em "+ Nota fiscal" para começar.'}</span></div>`;return}
  $('#tblN').innerHTML=`<div class="cards">${l.map(([id,n])=>{const s=nfSt(id),pct=s.qt?Math.round(s.pagos/s.qt*100):0,abertoV=bosOf(id).filter(([,b])=>!b.pago).reduce((t,[,b])=>t+(+b.valor||0),0);
    const situ=!s.qt?'Nenhum boleto lançado':s.pagos==s.qt?'Todos os boletos pagos':`${s.pagos} de ${s.qt} ${pl(s.qt,'boleto pago','boletos pagos')} · falta pagar ${money(abertoV)}`;
    return `<article class="card nf st-${s.k}">
      <div class="ci">${ic(s.k=='pago'?'check':'nota')}</div>
      <div class="cb"><strong class="ct">${esc(n.fantasia||n.emitente)}</strong>
        <span class="m">${nfLabel(n)}${n.emissao?' · emitida em '+br(n.emissao):''}${ordN=='rec'&&n.criado?' · '+lancado(n):''}</span>
        ${s.qt?`<span class="prog" aria-hidden="true"><i style="width:${pct}%"></i></span>`:''}
        <span class="qd">${situ}</span>
        ${s.qt&&Math.abs(s.dif)>=.01?`<span class="warn">${ic('alerta')} ${s.dif>0?'Faltam':'Sobram'} ${money(Math.abs(s.dif))} em boletos para bater com o valor da nota</span>`:''}</div>
      <div class="cv">${money(n.valor)}<span class="tag ${s.k}">${s.t}</span></div>
      <div class="ca"><button class="sm" data-nb="${id}">${ic('mais')} Boleto</button><button class="sm" data-en="${id}">${ic('editar')} Editar</button></div></article>`}).join('')}</div>`;
}

/* ================= semana (segunda a domingo) ================= */
let semOff=0;
const segunda=off=>{const t=today(),d=new Date(t);d.setDate(t.getDate()-((t.getDay()+6)%7)+off*7);return d};
const dm=d=>d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'});
const DIAS=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
function renderSemana(){const box=$('#semana');if(!box)return;
  if(!loaded){box.innerHTML='<div class="k"><span>Semana</span><b>…</b></div>';return}
  const ini=segunda(semOff),fim=new Date(ini);fim.setDate(ini.getDate()+6);const a=iso(ini),z=iso(fim);
  const l=Object.values(BO).filter(b=>b.venc&&b.venc>=a&&b.venc<=z);
  const tot=l.reduce((s,b)=>s+(+b.valor||0),0),pago=l.filter(b=>b.pago).reduce((s,b)=>s+(+b.valor||0),0),falta=tot-pago;
  const nome=semOff==0?'Esta semana':semOff==1?'Próxima semana':semOff==-1?'Semana passada':'Semana';
  const hoje=iso(today());
  const dias=DIAS.map((n,i)=>{const d=new Date(ini);d.setDate(ini.getDate()+i);const di=iso(d),bs=l.filter(b=>b.venc==di),v=bs.filter(b=>!b.pago).reduce((s,b)=>s+(+b.valor||0),0),vp=bs.filter(b=>b.pago).reduce((s,b)=>s+(+b.valor||0),0);
    const atras=bs.some(b=>!b.pago&&di<hoje);
    return `<button class="sd ${di==hoje?'hoje':''} ${bs.length?'':'vazio'}" ${bs.length?`data-dia="${di}"`:'disabled'} aria-label="${n} ${dm(d)}: ${bs.length?money(v+vp):'nenhum boleto'}"><span class="sdn">${n} <span class="m">${dm(d)}</span></span><span class="sdv ${atras?'venc':''}">${bs.length?(v>0?money(v):'pago'):'—'}</span></button>`}).join('');
  const pct=tot?Math.round(pago/tot*100):0;
  box.innerHTML=`<div class="semh"><button class="sm semnav" id="semPrev" aria-label="Semana anterior">‹</button><div><strong>${nome}</strong><span class="m">${dm(ini)} a ${dm(fim)}</span></div><button class="sm semnav" id="semNext" aria-label="Próxima semana">›</button></div>
    <button class="semtot" ${l.length?`data-semana="${a}"`:'disabled'}><span class="m">${falta>0?'Falta pagar':l.length?'Tudo pago':'Nenhum boleto nesta semana'}</span><b>${money(falta)}</b>
    ${l.length?`<span class="m">${l.length} ${pl(l.length,'boleto','boletos')} · total ${money(tot)} · pago ${money(pago)}</span><span class="agb"><i class="pago" style="width:${pct}%"></i></span>`:''}</button>
    <div class="sdias">${dias}</div>${semOff!=0?`<button class="link" id="semHoje" style="margin-top:6px">Voltar para esta semana</button>`:''}`;
  $('#semPrev').onclick=()=>{semOff--;renderSemana()};$('#semNext').onclick=()=>{semOff++;renderSemana()};
  const h=$('#semHoje');if(h)h.onclick=()=>{semOff=0;renderSemana()};
}

/* ================= agenda de pagamentos ================= */
const FAIXAS=[
  {k:'venc',t:'Vencidos',c:'venc',de:-1e9,ate:-1},
  {k:'hoje',t:'Vencem hoje',c:'venc',de:0,ate:0},
  {k:'d7',t:'Próximos 7 dias',c:'prox',de:1,ate:7},
  {k:'d15',t:'De 8 a 15 dias',c:'aberto',de:8,ate:15},
  {k:'d30',t:'De 16 a 30 dias',c:'aberto',de:16,ate:30},
  {k:'mais',t:'Mais de 30 dias',c:'aberto',de:31,ate:1e9}];
const naFaixa=(f,b)=>!b.pago&&b.venc&&(n=>n>=f.de&&n<=f.ate)(days(b.venc));
const ateData=n=>{const d=new Date(today());d.setDate(d.getDate()+n);return d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})};
function draw(){const box=$('#agenda');if(!box)return;
  if(!loaded){box.innerHTML='<div class="empty">Carregando…</div>';return}
  const ab=Object.values(BO).filter(b=>!b.pago&&b.venc);
  if(!ab.length){box.innerHTML=`<div class="empty">${Object.keys(BO).length?'Nenhum boleto em aberto. Tudo pago!':'Quando você lançar boletos, aqui aparece quanto vence em cada período.'}</div>`;return}
  const rows=FAIXAS.map(f=>{const l=ab.filter(b=>naFaixa(f,b));return {f,q:l.length,v:l.reduce((s,b)=>s+(+b.valor||0),0)}});
  const max=Math.max(...rows.map(r=>r.v),1);
  box.innerHTML=rows.map(({f,q,v})=>{const quando=f.k=='venc'?'pague o quanto antes':f.k=='hoje'?'hoje, '+ateData(0):f.k=='mais'?'depois de '+ateData(30):`de ${ateData(f.de)} a ${ateData(f.ate)}`;
    return `<button class="ag ${q?'':'vazio'}" ${q?`data-faixa="${f.k}"`:'disabled'} aria-label="${f.t}: ${q} ${pl(q,'boleto','boletos')}, ${money(v)}">
      <i class="dot ${q?f.c:''}"></i><span class="agt"><strong>${f.t}</strong><span class="m">${q?`${q} ${pl(q,'boleto','boletos')} · ${quando}`:'nenhum boleto'}</span></span>
      <span class="agv ${q?f.c:''}">${q?money(v):'—'}</span><span class="agb"><i class="${f.c}" style="width:${q?Math.max(3,v/max*100):0}%"></i></span></button>`}).join('');
}

/* ---------- leitura de códigos (câmera, foto, colar, leitor USB) ---------- */
const ZX_URL='https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
let zxP=null;const loadZX=()=>zxP||(zxP=new Promise((ok,no)=>{const s=document.createElement('script');s.src=ZX_URL;s.onload=()=>ok(window.ZXing);s.onerror=()=>{zxP=null;no(new Error('zxing'))};document.head.appendChild(s)}));
async function bdOk(){if(!('BarcodeDetector' in window))return false;try{const f=await BarcodeDetector.getSupportedFormats();return f.includes('itf')&&f.includes('code_128')}catch(e){return false}}
async function zxReader(){const ZX=await loadZX();const h=new Map();h.set(ZX.DecodeHintType.POSSIBLE_FORMATS,[ZX.BarcodeFormat.ITF,ZX.BarcodeFormat.CODE_128]);h.set(ZX.DecodeHintType.TRY_HARDER,true);return new ZX.BrowserMultiFormatReader(h,150)}
async function decodeImage(file){
  if(await bdOk()){const bmp=await createImageBitmap(file);const r=await new BarcodeDetector({formats:['itf','code_128']}).detect(bmp);if(r.length)return r[0].rawValue}
  const rd=await zxReader(),url=URL.createObjectURL(file);try{return (await rd.decodeFromImageUrl(url)).getText()}finally{URL.revokeObjectURL(url)}}
function scan(title,accept){
  const sc=$('#scan'),video=$('#scVideo'),msg=t=>$('#scMsg').textContent=t;let stop=()=>{},done=false;
  sc.classList.add('on');$('#scTitle').textContent=title;msg('Abrindo a câmera…');
  const finish=()=>{done=true;stop();sc.classList.remove('on')};
  $('#scCancel').onclick=finish;
  const handle=t=>{if(done)return;const d=String(t||'').replace(/\D/g,'');if(d.length<40)return;if(accept(d)){try{navigator.vibrate?.(80)}catch(e){}finish()}else msg('O código lido não confere. Ajuste a posição e tente de novo.')};
  $('#scFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;msg('Lendo a foto…');try{handle(await decodeImage(f));if(!done)msg('Não encontrei um código válido nessa foto.')}catch(x){msg('Não encontrei código de barras nessa foto. Tente uma foto mais próxima e nítida.')}};
  const cons={video:{facingMode:'environment',width:{ideal:1920},height:{ideal:1080}}};
  (async()=>{try{
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('sem camera');
    if(await bdOk()){const stream=await navigator.mediaDevices.getUserMedia(cons);let tm;stop=()=>{clearTimeout(tm);stream.getTracks().forEach(t=>t.stop());video.srcObject=null};if(done){stop();return}
      video.srcObject=stream;await video.play();const det=new BarcodeDetector({formats:['itf','code_128']});msg('Aponte para o código de barras, na horizontal.');
      const loop=async()=>{if(done)return;try{for(const x of await det.detect(video)){handle(x.rawValue);if(done)return}}catch(e){}tm=setTimeout(loop,120)};loop();
    }else{const rd=await zxReader();stop=()=>{try{rd.reset()}catch(e){}};if(done)return;
      await rd.decodeFromConstraints(cons,video,res=>{if(res)handle(res.getText())});if(done){stop();return}msg('Aponte para o código de barras, na horizontal.')}
  }catch(e){msg(/NotAllowed|Permission/i.test(e?.name||String(e))?'O acesso à câmera foi negado. Libere a câmera nas configurações do navegador, use "Ler de uma foto" ou cole o código.':'Não foi possível abrir a câmera. Use "Ler de uma foto" ou cole o código.')}})();
}
// leitor USB digita e aperta Enter: não deixa o Enter enviar o formulário
const noEnter=el=>el.addEventListener('keydown',e=>{if(e.key=='Enter'){e.preventDefault();el.dispatchEvent(new Event('input'))}});

/* ---------- busca do nome do fornecedor pelo CNPJ ---------- */
const nomeCache=ls.get('nfe.cnpj',{});
async function nomeFornecedor(cnpj){
  for(const n of Object.values(NF))if((n.cnpj||'').replace(/\D/g,'')==cnpj&&n.emitente)return n.emitente;
  if(nomeCache[cnpj])return nomeCache[cnpj];
  try{const r=await fetch('https://brasilapi.com.br/api/cnpj/v1/'+cnpj);if(!r.ok)return '';const j=await r.json();const nome=j.nome_fantasia||j.razao_social||'';if(nome){nomeCache[cnpj]=nome;ls.set('nfe.cnpj',nomeCache)}return nome}catch(e){return ''}}

/* ---------- certificado digital e consulta à SEFAZ ---------- */
let CERT=null; // {cnpj,nome,validade,uf,...} ou null
async function fn(name,opts){try{const {data,error}=await sb.functions.invoke(name,opts||{});if(error){let b=null;try{b=await error.context.json()}catch(e){}return b||{erro:'Não foi possível falar com o servidor. Verifique a internet.'}}return data}catch(e){return {erro:'Não foi possível falar com o servidor. Verifique a internet.'}}}
async function loadCert(){const r=await fn('certificado',{method:'GET'});CERT=r&&!r.erro?r.certificado:CERT;return r}
const UFS=[['12','AC'],['27','AL'],['16','AP'],['13','AM'],['29','BA'],['23','CE'],['53','DF'],['32','ES'],['52','GO'],['21','MA'],['51','MT'],['50','MS'],['31','MG'],['15','PA'],['25','PB'],['41','PR'],['26','PE'],['22','PI'],['33','RJ'],['24','RN'],['43','RS'],['11','RO'],['14','RR'],['42','SC'],['35','SP'],['28','SE'],['17','TO']];
const cnpjFmt=c=>String(c||'').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5');
async function certForm(){
  open(`<h2>Certificado digital (A1)</h2><p class="sub">Com o certificado da empresa, o app busca na SEFAZ o valor da nota assim que você escaneia a chave. O arquivo fica guardado criptografado no servidor e é usado só para consultar notas destinadas à empresa.</p><div id="certBox" style="margin:16px 0"><div class="empty">Verificando…</div></div>
  <form id="f" autocomplete="off"><fieldset><legend id="certLeg">Enviar certificado</legend><div class="g" style="margin:6px 0 0">
  <label class="w">Arquivo do certificado (.pfx ou .p12)<input type="file" id="pfx" accept=".pfx,.p12,application/x-pkcs12" required></label>
  <label>Senha do certificado<input type="password" id="senha" autocomplete="off" required></label>
  <label>Estado (UF) da empresa<select id="uf" required><option value="">Escolha…</option>${UFS.map(([c,s])=>`<option value="${c}">${s}</option>`).join('')}</select></label></div>
  <p class="sub" style="font-size:14px;margin:10px 0 0">Use somente com autorização da empresa dona do certificado.</p></fieldset>
  <div class="foot" style="margin-top:16px"><button type="button" id="cancel">Fechar</button><button class="pri">Enviar certificado</button></div></form>`);
  $('#cancel').onclick=close;
  const show=c=>{const box=dlg.querySelector('#certBox');if(!box)return;
    if(!c){box.innerHTML='<div class="empty">Nenhum certificado configurado.</div>';return}
    const venc=new Date(c.validade),dias=Math.round((venc-new Date())/864e5);
    box.innerHTML=`<div class="ai" style="grid-template-columns:auto minmax(0,1fr) auto"><i class="dot ${dias<0?'venc':dias<=30?'prox':'aberto'}"></i><div><strong>${esc(c.nome||'Certificado')}</strong><br><span class="m">CNPJ ${esc(cnpjFmt(c.cnpj))} · UF ${esc((UFS.find(u=>u[0]==c.uf)||[])[1]||c.uf)} · válido até ${venc.toLocaleDateString('pt-BR')}${dias<0?' (vencido)':dias<=30?` (vence em ${dias} dias)`:''}</span><br><span class="m">Enviado por ${esc(c.enviado_por||'')}</span></div><button type="button" class="sm dng" id="certDel">Remover</button></div>`;
    dlg.querySelector('#certLeg').textContent='Trocar certificado';
    dlg.querySelector('#certDel').onclick=()=>confirmDlg('Remover o certificado digital?',async()=>{const r=await fn('certificado',{method:'DELETE'});if(r.erro){toast(r.erro);throw 0}CERT=null;toast('Certificado removido')})};
  const r=await loadCert();if(r.erro)dlg.querySelector('#certBox').innerHTML=`<div class="note">${esc(r.erro)}</div>`;else show(CERT);
  $('#f').onsubmit=async e=>{e.preventDefault();const file=dlg.querySelector('#pfx').files[0];if(!file)return;
    if(file.size>100000){toast('Arquivo grande demais para um certificado A1.');return}
    const b64=await new Promise((ok,no)=>{const fr=new FileReader();fr.onload=()=>ok(String(fr.result).split(',')[1]);fr.onerror=no;fr.readAsDataURL(file)});
    const btn=dlg.querySelector('button.pri');btn.disabled=true;btn.textContent='Enviando…';
    const r=await fn('certificado',{method:'POST',body:{pfx:b64,senha:dlg.querySelector('#senha').value,uf:dlg.querySelector('#uf').value}});
    btn.disabled=false;btn.textContent='Enviar certificado';
    if(r.erro){toast(r.erro);return}
    CERT=r.certificado;dlg.querySelector('#senha').value='';dlg.querySelector('#pfx').value='';show(CERT);toast('Certificado salvo')};
}
$('#certBtn').onclick=certForm;

async function buscarSefaz(chave){
  const r=await fn('consultar-nfe',{body:{chave}});
  if(r.erro)return {msg:r.semCertificado?'':r.erro+(r.detalhe?` (detalhe: ${r.detalhe})`:'')};
  const st=String(r.cstat||'');
  if(r.nota)return {nota:r.nota};
  if(st=='137'||st=='632'||st=='640')return {msg:'A SEFAZ ainda não liberou esta nota para o CNPJ da empresa. Isso pode levar alguns minutos depois da emissão, ou a nota não é destinada a ela. Digite o valor.'};
  if(st=='656')return {msg:'A SEFAZ bloqueou novas consultas por excesso de pedidos. Tente de novo daqui a 1 hora.'};
  return {msg:`SEFAZ: ${r.motivo||'sem resposta'}${st?` (${st})`:''}`};
}

/* ================= formulários ================= */
const ov=$('#ov'),dlg=$('#dlg');
const open=h=>{dlg.innerHTML=`<div class="dlgtop"><button type="button" class="voltar" aria-label="Voltar" data-voltar>${ic('voltar')}<span>Voltar</span></button></div>`+h;
  if(!ov.classList.contains('on'))history.pushState({janela:1},'',location.href);
  ov.classList.add('on');document.body.classList.add('travado');ov.scrollTop=0;
  setTimeout(()=>{if(matchMedia('(pointer:fine)').matches)(dlg.querySelector('[data-first]')||dlg.querySelector('input,select'))?.focus()},30)};
const close=()=>{if(!ov.classList.contains('on'))return;ov.classList.remove('on');document.body.classList.remove('travado');if(history.state&&history.state.janela)history.back()};
dlg.addEventListener('click',e=>{if(e.target.closest('[data-voltar]'))close()});
ov.addEventListener('click',e=>{if(e.target==ov)close()});document.addEventListener('keydown',e=>{if(e.key=='Escape'){if($('#scan').classList.contains('on'))$('#scCancel').click();else close()}});
const v=id=>dlg.querySelector('#'+id)?.value.trim()||'';
const setv=(id,x)=>{const el=dlg.querySelector('#'+id);if(el)el.value=x};
const busy=(on,btn)=>{const b=btn||dlg.querySelector('button.pri');if(b){b.disabled=on;if(on){b.dataset.t=b.textContent;b.textContent='Salvando…'}else if(b.dataset.t)b.textContent=b.dataset.t}};
const parseMsg=(cls,html)=>{const el=dlg.querySelector('#parse');el.className='parse '+cls;el.innerHTML=html};

let parcelasSefaz=[];
function nfForm(id){parcelasSefaz=[];const n=id?NF[id]:{emissao:iso(today())};const d1=new Date(today());d1.setDate(d1.getDate()+30);
  open(`<h2>${id?'Editar nota fiscal':'Nova nota fiscal'}</h2><form id="f" autocomplete="off"><div class="g">
  <div class="w">${id?'':`<button type="button" class="bigscan" id="scanNf">${ic('camera')}<span><strong>Escanear a nota</strong><span>Aponte a câmera para o código de barras da DANFE</span></span></button>`}
    <label for="chave">${id?'Chave de acesso':'Ou digite / cole a chave'} <span class="m">(opcional)</span></label>
    <div class="codebox"><input id="chave" data-first inputmode="numeric" value="${esc(n.chave)}" placeholder="44 dígitos">${id?'<button type="button" id="scanNf">Escanear</button>':''}</div>
    <div id="parse" class="parse"></div><div id="sefaz" class="parse"></div></div>
  <label>Valor total *<input id="valor" required inputmode="decimal" placeholder="0,00" value="${n.valor!=null?String(n.valor).replace('.',','):''}"></label><span></span>
  <div class="w resumo" id="resumoNf"></div>
  <div class="w g det" id="det" ${id?'':'hidden'} style="margin:0">
  <label>Número *<input id="numero" value="${esc(n.numero)}" inputmode="numeric"></label><label>Série<input id="serie" value="${esc(n.serie)}"></label>
  <label class="w">Fornecedor / emitente *<input id="emitente" value="${esc(n.emitente)}"></label>
  <label>CNPJ<input id="cnpj" value="${esc(n.cnpj)}" inputmode="numeric"></label><label>Data de emissão<input id="emissao" type="date" value="${esc(n.emissao)}"></label>
  <label class="w">Observações<textarea id="obs" rows="2">${esc(n.obs)}</textarea></label>
  ${id?'':`<details class="w"><summary>Gerar parcelas automaticamente (sem os boletos em mãos)</summary><fieldset style="margin-top:10px"><label class="ck" style="margin-bottom:10px"><input type="checkbox" id="gen"> Criar parcelas</label>
  <div class="g" style="margin:0"><label>Parcelas<input id="parc" type="number" min="1" max="60" value="1"></label><label>Intervalo (dias)<input id="intv" type="number" min="1" value="30"></label>
  <label class="w">1º vencimento<input id="v1" type="date" value="${iso(d1)}"></label></div></fieldset></details>`}
  </div></div><div class="foot">${id?`<button type="button" class="dng" id="delNfB">Excluir</button>`:''}<button type="button" id="cancel">Cancelar</button><button class="pri">${id?'Salvar':'Salvar e lançar boletos'}</button></div></form>`);
  $('#cancel').onclick=close;
  const det=dlg.querySelector('#det');
  const updResumo=()=>{const el=dlg.querySelector('#resumoNf');if(!el)return;const num=v('numero'),em=v('emitente');
    if(!det.hidden){el.innerHTML=id?'':`<button type="button" class="link" data-tog-det>Ocultar detalhes</button>`;return}
    el.innerHTML=(num||em)?`<div class="resbox"><div><strong>${esc(em||'Fornecedor não identificado')}</strong><br><span class="m">${num?`NF ${esc(num)}${v('serie')?' série '+esc(v('serie')):''}`:'Sem número'}${v('emissao')?' · emitida em '+br(v('emissao')):''}</span></div><button type="button" class="link" data-tog-det>Editar detalhes</button></div>`
      :`<button type="button" class="link" data-tog-det>Não tem a chave? Preencher à mão</button>`};
  dlg.querySelector('#f').addEventListener('click',e=>{if(e.target.closest('[data-tog-det]')){det.hidden=!det.hidden;updResumo();if(!det.hidden)dlg.querySelector(v('numero')?'#emitente':'#numero')?.focus()}});
  dlg.querySelector('#f').addEventListener('input',e=>{if(e.target.closest('#det'))updResumo()});
  const ch=dlg.querySelector('#chave');noEnter(ch);
  const onChave=async()=>{const r=Codigos.lerChave(ch.value);
    if(!r.ok){parseMsg(r.erro?'bad':'',esc(r.erro));return}
    ch.value=r.chave;
    const dup=Object.entries(NF).find(([k,x])=>k!=id&&x.chave==r.chave);
    setv('numero',r.numero);setv('serie',r.serie);setv('cnpj',r.cnpjFmt);
    const e=toD(v('emissao')),t=today();if(!id&&(!e||e.getMonth()+1!=r.mes||e.getFullYear()!=r.ano))setv('emissao',(t.getMonth()+1==r.mes&&t.getFullYear()==r.ano)?iso(t):`${r.ano}-${String(r.mes).padStart(2,'0')}-01`);
    updResumo();
    parseMsg(r.valida?'ok':'bad',`${r.valida?'Chave válida':'Atenção: o dígito verificador não confere — confira a chave'} · ${r.modelo} ${esc(r.numero)} série ${esc(r.serie)} · ${r.uf} · ${String(r.mes).padStart(2,'0')}/${r.ano}`+
      (dup?`<br><strong>Esta nota já foi lançada.</strong> <button type="button" class="link" data-open-nf="${dup[0]}">Abrir a nota</button>`:''));
    const sz=dlg.querySelector('#sefaz');parcelasSefaz=[];
    if(CERT&&!id&&!dup&&r.valida){sz.className='parse';sz.textContent='Buscando a nota na SEFAZ…';const vEl=dlg.querySelector('#valor');if(vEl&&!vEl.value)vEl.placeholder='Buscando…';
      const res=await buscarSefaz(r.chave);if(ch.value!=r.chave||!dlg.querySelector('#sefaz'))return;if(vEl)vEl.placeholder='0,00';
      if(res.nota){const nt=res.nota;
        if(nt.valor>0)setv('valor',nt.valor.toFixed(2).replace('.',','));if(nt.emitente)setv('emitente',nt.fantasia||nt.emitente);if(nt.emissao)setv('emissao',nt.emissao);updResumo();
        parcelasSefaz=(nt.parcelas||[]).filter(p=>p.vencimento&&p.valor>0);
        sz.className='parse ok';sz.innerHTML=`Dados da SEFAZ: ${esc(nt.emitente)} · ${money(nt.valor)}${nt.situacao&&nt.situacao!='autorizada'?` · <strong style="color:var(--mag)">nota ${esc(nt.situacao)}</strong>`:''}`+
          (parcelasSefaz.length?`<div class="avisoParc"><div class="apTop">${ic('boleto')}<strong>Esta nota tem ${parcelasSefaz.length} ${pl(parcelasSefaz.length,'parcela','parcelas')} para pagar</strong></div>
            <ul class="apList">${parcelasSefaz.map((p,i)=>`<li><span>Parcela ${i+1}${parcelasSefaz.length>1?'/'+parcelasSefaz.length:''}</span><span>vence ${br(p.vencimento)}</span><strong>${money(p.valor)}</strong></li>`).join('')}</ul>
            <label class="ck apCk"><input type="checkbox" id="usarParc" checked> <span>Ao salvar, lançar ${pl(parcelasSefaz.length,'esta parcela','estas parcelas')} como ${pl(parcelasSefaz.length,'boleto','boletos')} automaticamente</span></label>
            <p class="apObs">Depois é só escanear cada boleto de papel: o app completa a parcela certa com o código para pagamento.</p></div>`:'');
        const bt=dlg.querySelector('#f button.pri'),up=dlg.querySelector('#usarParc');
        const txt=()=>{if(bt)bt.textContent=up&&up.checked?`Salvar e lançar ${parcelasSefaz.length} ${pl(parcelasSefaz.length,'parcela','parcelas')}`:'Salvar e lançar boletos'};
        if(up)up.onchange=txt;txt();
        if(!parcelasSefaz.length)bt?.focus();return}
      sz.className=res.msg?'parse bad':'parse';sz.textContent=res.msg||''}
    if(!v('emitente')){setv('emitente','');dlg.querySelector('#emitente').placeholder='Buscando fornecedor…';const nome=await nomeFornecedor(r.cnpj);const el=dlg.querySelector('#emitente');if(el){el.placeholder='';if(nome&&!el.value)el.value=nome;updResumo()}}
    if(!v('valor'))dlg.querySelector('#valor')?.focus()};
  ch.addEventListener('input',onChave);
  if(n.chave)onChave();else updResumo();
  $('#scanNf').onclick=()=>scan('Escanear a nota (DANFE)',d=>{const r=Codigos.lerChave(d);if(!r.ok||!r.valida)return false;ch.value=d;onChave();return true});
  if(id)$('#delNfB').onclick=()=>{const q=bosOf(id).length;confirmDlg(`Excluir ${nfLabel(n)}${q?` e ${q} ${pl(q,'boleto vinculado','boletos vinculados')}`:''}?`,async()=>{await delNf(id);toast('Nota excluída')})};
  $('#f').onsubmit=async e=>{e.preventDefault();const val=parseVal(v('valor'));if(isNaN(val)){toast('Valor inválido');return}
    if(!v('numero')||!v('emitente')){det.hidden=false;updResumo();dlg.querySelector(v('numero')?'#emitente':'#numero').focus();toast('Preencha o número da nota e o fornecedor');return}
    const chave=v('chave').replace(/\D/g,'');if(chave&&chave.length!=44){toast('A chave de acesso deve ter 44 dígitos (ou deixe em branco)');return}
    const nid=id||uid();const obj={numero:v('numero'),serie:v('serie'),emitente:v('emitente'),cnpj:v('cnpj'),emissao:v('emissao'),valor:val,chave,obs:v('obs')};
    busy(true);
    try{await putNf(nid,obj);let gerou=false;
      if(!id&&dlg.querySelector('#gen')?.checked&&v('v1')){gerou=true;const p=Math.max(1,Math.min(60,+v('parc')||1)),iv=+v('intv')||30,c=Math.round(val*100),base=Math.floor(c/p),list=[];
        for(let i=0;i<p;i++){const d=toD(v('v1'));d.setDate(d.getDate()+iv*i);const cents=i==p-1?c-base*(p-1):base;
          list.push([uid(),{nfeId:nid,parcela:p>1?`${i+1}/${p}`:'',valor:cents/100,venc:iso(d),banco:'',linha:'',pago:false,pagoEm:'',obs:''}])}
        await putBos(list)}
      if(!id&&!gerou&&parcelasSefaz.length&&dlg.querySelector('#usarParc')?.checked){gerou=true;const q=parcelasSefaz.length;
        await putBos(parcelasSefaz.map((p,i)=>[uid(),{nfeId:nid,parcela:q>1?`${i+1}/${q}`:'',valor:p.valor,venc:p.vencimento,banco:'',linha:'',pago:false,pagoEm:'',obs:''}]));
        toast(`Nota salva e ${q} ${pl(q,'parcela lançada','parcelas lançadas')}`);boForm(null,nid,{lancadas:q});return}
      toast(id?'Nota atualizada':'Nota lançada');if(!id&&!gerou)boForm(null,nid);else close()}catch(e){busy(false)}};
}

function boForm(id,nfeId,opt={}){const b=id?BO[id]:{nfeId:nfeId||'',venc:'',pago:false};
  const opts=Object.entries(NF).sort((a,c)=>(c[1].emissao||'').localeCompare(a[1].emissao||'')).map(([k,n])=>`<option value="${k}" ${k==b.nfeId?'selected':''}>${nfLabel(n)} — ${esc(n.emitente)}</option>`).join('');
  const qtd=nid=>bosOf(nid).filter(([k])=>k!=id).length;
  open(`<h2>${id?'Editar boleto':'Novo boleto'}</h2>${opt.lancadas?`<div class="okbox">${ic('check')}<div><strong>${opt.lancadas} ${pl(opt.lancadas,'parcela desta nota já foi lançada','parcelas desta nota já foram lançadas')}</strong><span>Agora escaneie cada boleto de papel para completar o código de pagamento.</span></div></div>`:''}<form id="f" autocomplete="off"><div class="g">
  <label class="w">Nota fiscal vinculada<select id="nfeId"><option value="">— sem nota —</option>${opts}</select><span class="m" id="falta" style="font-weight:400"></span></label>
  <div class="w" id="parcNota"></div>
  <div class="w">${id?'':`<button type="button" class="bigscan" id="scanBo">${ic('camera')}<span><strong>Escanear o boleto</strong><span>Aponte a câmera para o código de barras</span></span></button>`}
    <label for="linha">${id?'Código do boleto':'Ou cole a linha digitável / use o leitor'}</label>
    <div class="codebox"><input id="linha" data-first inputmode="numeric" value="${esc(b.linha)}" placeholder="Ou cole a linha digitável aqui">${id?'<button type="button" id="scanBo">Escanear</button>':''}</div>
    <div id="parse" class="parse"></div></div>
  <label>Valor *<input id="valor" required inputmode="decimal" placeholder="0,00" value="${b.valor!=null?String(b.valor).replace('.',','):''}"></label>
  <label>Vencimento *<input id="venc" type="date" required value="${esc(b.venc)}"></label>
  <details class="w maisdet" ${id?'open':''}><summary>Mais detalhes (parcela, banco, pagamento, observações)</summary><div class="g" style="margin:10px 0 0">
  <label>Parcela<input id="parcela" placeholder="ex.: 1/3" value="${esc(b.parcela)}"></label><label>Banco / beneficiário<input id="banco" value="${esc(b.banco)}"></label>
  <label class="ck w"><input type="checkbox" id="pago" ${b.pago?'checked':''}> Pago</label>
  <label>Data do pagamento<input id="pagoEm" type="date" value="${esc(b.pagoEm)}"></label><span></span>
  <label class="w">Observações<textarea id="obs" rows="2">${esc(b.obs)}</textarea></label></div></details>
  </div><div class="foot">${id?`<button type="button" class="dng" id="delBoB">Excluir</button>`:''}<button type="button" id="cancel">${id?'Cancelar':'Fechar'}</button>${id?'':`<button type="button" id="saveNext">Salvar e próximo boleto</button>`}<button class="pri">Salvar</button></div></form>`);
  $('#cancel').onclick=close;
  const sel=dlg.querySelector('#nfeId');
  const falta=()=>{const nid=sel.value,el=dlg.querySelector('#falta');if(!nid){el.textContent='';return}const n=NF[nid],soma=bosOf(nid).filter(([k])=>k!=id).reduce((s,[,x])=>s+(+x.valor||0),0),f=Math.round(((+n.valor||0)-soma)*100)/100;
    el.textContent=` ${qtd(nid)} ${pl(qtd(nid),'boleto lançado','boletos lançados')} · ${f>0?'faltam '+money(f)+' para fechar a nota':f<0?'boletos já passam '+money(-f)+' do valor da nota':'nota completa'}`;listaParc()};
  const listaParc=()=>{const box=dlg.querySelector('#parcNota');if(!box)return;const nid=sel.value;
    const ps=nid?bosOf(nid).filter(([k])=>k!=id).sort((a,c)=>(a[1].venc||'').localeCompare(c[1].venc||'')):[];
    if(!ps.length||id){box.innerHTML='';return}
    box.innerHTML=`<div class="parcbox"><strong>Boletos desta nota</strong><ul>${ps.map(([k,x])=>`<li class="${k==matchId?'alvo':''}"><span>${esc(x.parcela||'Boleto')} · ${br(x.venc)}</span><span>${money(x.valor)}</span><span class="pst ${x.pago?'ok':x.linha?'ok':'falta'}">${x.pago?ic('check')+' pago':x.linha?ic('check')+' com código':ic('relogio')+' falta o código'}</span></li>`).join('')}</ul></div>`};
  let matchId=null;
  sel.onchange=falta;falta();
  const li=dlg.querySelector('#linha');noEnter(li);
  const onCode=()=>{const r=Codigos.lerBoleto(li.value);
    if(!r.ok){parseMsg(r.erro?'bad':'',esc(r.erro));return}
    li.value=r.linhaFmt;
    if(r.valor>0)setv('valor',String(r.valor.toFixed(2)).replace('.',','));if(r.venc)setv('venc',r.venc);if(r.banco&&!v('banco'))setv('banco',r.banco);
    const dup=Object.entries(BO).find(([k,x])=>k!=id&&(x.linha||'').replace(/\D/g,'')==r.linha);
    matchId=null;
    if(!id&&sel.value&&!dup){const m=Object.entries(BO).find(([k,x])=>x.nfeId==sel.value&&!x.linha&&!x.pago&&Math.abs((+x.valor||0)-r.valor)<0.01&&(!r.venc||x.venc==r.venc));
      if(m){matchId=m[0];if(m[1].parcela&&!v('parcela'))setv('parcela',m[1].parcela)}}
    parseMsg(r.valida?'ok':'bad',`${r.valida?'Código válido':'Atenção: os dígitos verificadores não conferem — confira o código'} · ${esc(r.banco||'Convênio')} · ${r.valor>0?money(r.valor):'valor não informado'} · ${r.venc?'vence '+br(r.venc):'sem vencimento no código'}`+
      (dup?`<br><strong>Este boleto já foi lançado</strong> (${esc(nfLabel(nfOf(dup[1])))}, ${br(dup[1].venc)}).`:'')+
      (matchId?`<br>Vai completar a parcela ${esc(BO[matchId].parcela||'')} desta nota, que já estava lançada.`:''));listaParc()};
  li.addEventListener('input',onCode);if(b.linha)onCode();
  $('#scanBo').onclick=()=>scan('Escanear o boleto',d=>{const r=Codigos.lerBoleto(d);if(!r.ok||!r.valida)return false;li.value=d;onCode();return true});
  $('#pago').onchange=e=>{if(e.target.checked&&!v('pagoEm'))$('#pagoEm').value=iso(today())};
  if(id)$('#delBoB').onclick=()=>confirmDlg('Excluir este boleto?',async()=>{await delBo(id);toast('Boleto excluído')});
  const save=async(next,btn)=>{const val=parseVal(v('valor'));if(isNaN(val)){toast('Valor inválido');return}if(!v('venc')){toast('Informe o vencimento');return}
    const pago=$('#pago').checked;const obj={nfeId:v('nfeId'),valor:val,venc:v('venc'),parcela:v('parcela'),banco:v('banco'),linha:v('linha'),pago,pagoEm:pago?(v('pagoEm')||iso(today())):'',obs:v('obs')};
    busy(true,btn);try{await putBo(id||matchId||uid(),obj);toast(id?'Boleto atualizado':'Boleto lançado');if(next)boForm(null,obj.nfeId);else close()}catch(e){busy(false,btn)}};
  $('#f').onsubmit=e=>{e.preventDefault();save(false)};
  if(!id)$('#saveNext').onclick=e=>{if(dlg.querySelector('#f').reportValidity())save(true,e.currentTarget)};
}

function confirmDlg(msg,fn){open(`<h2>${esc(msg)}</h2><p class="sub">Esta ação não pode ser desfeita.</p><div class="foot" style="margin-top:18px"><button id="no">Cancelar</button><button class="pri" id="yes" style="background:var(--mag);border-color:var(--mag)">Excluir</button></div>`);
  $('#no').onclick=close;$('#yes').onclick=async()=>{try{await fn();close()}catch(e){}}}

async function setPaid(id,p){const b=BO[id];if(!b)return;try{await putBo(id,{...b,pago:p,pagoEm:p?iso(today()):''});toast(p?'Boleto marcado como pago':'Pagamento desfeito')}catch(e){}}

/* ================= notificações e instalação ================= */
async function maybeNotify(){
  if(!('Notification' in window)||Notification.permission!='granted')return;
  const l=dueList();if(!l.length)return;const k=iso(today());if(ls.get('nfe.notified','')==k)return;
  const v=l.filter(([,b])=>days(b.venc)<0).length,p=l.length-v;
  const body=[v?`${v} ${pl(v,'boleto vencido','boletos vencidos')}`:'',p?`${p} ${pl(p,'vence','vencem')} em até ${alertDays} dias`:''].filter(Boolean).join(' · ');
  try{const reg=await navigator.serviceWorker?.ready;if(reg)reg.showNotification('Boletos precisam de atenção',{body,icon:'icons/icon-192.png',badge:'icons/icon-192.png',tag:'nfe-alertas'});else new Notification('Boletos precisam de atenção',{body});ls.set('nfe.notified',k)}catch(e){}
}
$('#notifBtn').onclick=async()=>{try{const r=await Notification.requestPermission();renderAlerts();if(r=='granted'){toast('Notificações ativadas');maybeNotify()}}catch(e){}};

let installEvt=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvt=e;$('#install').hidden=false});
$('#install').onclick=async()=>{if(!installEvt)return;installEvt.prompt();await installEvt.userChoice;installEvt=null;$('#install').hidden=true};
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});

/* ================= eventos ================= */
document.addEventListener('click',e=>{const a=e.target.closest('[data-faixa],[data-dia],[data-semana]');if(!a)return;filt=a.dataset.faixa?'faixa:'+a.dataset.faixa:a.dataset.dia?'dia:'+a.dataset.dia:'semana:'+a.dataset.semana;go('boletos');renderB()});
document.addEventListener('click',async e=>{const t=e.target.closest('[data-pay],[data-unpay],[data-eb],[data-en],[data-nb],[data-copy],[data-f],[data-open-nf]');if(!t)return;const d=t.dataset;
  if(d.openNf)nfForm(d.openNf);else if(d.pay)setPaid(d.pay,true);else if(d.unpay)setPaid(d.unpay,false);else if(d.eb)boForm(d.eb);else if(d.en)nfForm(d.en);else if(d.nb)boForm(null,d.nb);
  else if(d.f){filt=d.f;renderB()}
  else if(d.copy){try{await navigator.clipboard.writeText(BO[d.copy].linha);toast('Linha digitável copiada')}catch(x){toast('Não foi possível copiar')}}});
$('#addNf').onclick=()=>nfForm();
$('#addBo').onclick=()=>boForm();
$('#qB').oninput=renderB;$('#qN').oninput=renderN;
$('#ordB').value=ordB;$('#ordN').value=ordN;
$('#ordB').onchange=e=>{ordB=e.target.value;ls.set('nfe.ordB',ordB);renderB()};
$('#ordN').onchange=e=>{ordN=e.target.value;ls.set('nfe.ordN',ordN);renderN()};
$('#irLista').onclick=()=>{ordB='rec';ordN='rec';ls.set('nfe.ordB',ordB);ls.set('nfe.ordN',ordN);$('#ordB').value='rec';$('#ordN').value='rec';filt='todos';render();go('boletos')};
$('#alertDays').onchange=e=>{alertDays=Math.max(1,Math.min(60,+e.target.value||7));e.target.value=alertDays;ls.set('nfe.alert',alertDays);ls.set('nfe.notified','');render()};
/* ---------- navegação por telas (como app de banco) ---------- */
const TELAS=['inicio','agenda','boletos','notas','mais'];
function go(t,push=true){if(!TELAS.includes(t))t='inicio';
  for(const x of TELAS)$('#t-'+x).hidden=x!=t;
  document.querySelectorAll('.navb [data-go]').forEach(b=>b.toggleAttribute('aria-current',b.dataset.go==t));
  if(push&&location.hash!='#'+t)history.pushState(null,'','#'+t);
  window.scrollTo(0,0);if(t=='agenda')draw()}
const setTab=k=>go(k=='N'?'notas':'boletos');
document.addEventListener('click',e=>{const g=e.target.closest('[data-go]');if(g){e.preventDefault();go(g.dataset.go)}});
window.addEventListener('popstate',()=>{if($('#ov').classList.contains('on')){close();return}go(location.hash.slice(1),false)});
go(location.hash.slice(1),false);
$('#fab').onclick=()=>{open(`<h2>O que você quer lançar?</h2><div class="escolha"><button type="button" id="escNf"><span class="ai2">${ic('nota')}</span><span><strong>Nota fiscal</strong><span class="m">Escaneie a chave da DANFE</span></span></button><button type="button" id="escBo"><span class="ai2">${ic('boleto')}</span><span><strong>Boleto</strong><span class="m">Escaneie ou cole o código</span></span></button></div>`);
  $('#escNf').onclick=()=>nfForm();$('#escBo').onclick=()=>boForm()};
$('#csv').onclick=()=>{const rows=[['Vencimento','Nota','Serie','Emitente','CNPJ','Parcela','Valor','Situacao','Pago em','Banco','Linha digitavel']];
  Object.values(BO).sort((a,b)=>(a.venc||'').localeCompare(b.venc||'')).forEach(b=>{const n=nfOf(b)||{};rows.push([br(b.venc),n.numero,n.serie,n.emitente,n.cnpj,b.parcela,String(b.valor).replace('.',','),st(b).t,b.pagoEm?br(b.pagoEm):'',b.banco,b.linha])});
  const csv='﻿'+rows.map(r=>r.map(c=>`"${String(c??'').replace(/"/g,'""')}"`).join(';')).join('\r\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=`boletos-${iso(today())}.csv`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&user&&loaded)reloadSoon()});
setInterval(()=>{if(loaded)render()},60*60*1000);

/* ================= início ================= */
if(!sb){show('vLogin');$('#lgForm').hidden=true;$('#lgToggle').hidden=$('#lgForgot').hidden=true;$('#lgMsg').textContent='App ainda não configurado: preencha o arquivo config.js com os dados do Supabase.'}
else{
  sb.auth.onAuthStateChange((ev,session)=>{if(ev=='PASSWORD_RECOVERY'){show('vReset');return}if(ev=='SIGNED_IN'||ev=='SIGNED_OUT'||ev=='INITIAL_SESSION')setTimeout(()=>enter(session),0)});
}
}
