// Busca a NF-e na SEFAZ pela chave de acesso, usando o certificado A1 guardado no Vault.
// Antes da manifestação do destinatário a SEFAZ entrega só o resumo (que já traz o valor total).
import { abrirPfx, admin, cors, json, membro } from '../_shared/comum.ts';
import { envelope, lerRetorno } from '../_shared/sefaz.ts';

// Ponte em Go no Netlify: a SEFAZ pede o certificado no meio da conexão, o que o Supabase não aceita.
const PONTE = 'https://controle-nfe.netlify.app/.netlify/functions/sefaz';
const ESPERA_MIN = 10; // não repete a mesma consulta sem sucesso em menos de 10 minutos

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ erro: 'Método não suportado.' }, 405);
  if ((await membro(req)) === null) return json({ erro: 'Acesso não autorizado.' }, 401);

  const { chave } = await req.json().catch(() => ({}));
  const ch = String(chave ?? '').replace(/\D/g, '');
  if (ch.length !== 44) return json({ erro: 'Chave de acesso inválida.' }, 400);
  const sb = admin();

  // 1) Já consultada?
  const { data: cache } = await sb.from('consultas_sefaz').select('*').eq('chave', ch).maybeSingle();
  if (cache) {
    const recente = Date.now() - new Date(cache.consultado_em).getTime() < ESPERA_MIN * 60e3;
    if (cache.dados || recente)
      return json({ cstat: cache.cstat, motivo: cache.motivo, nota: cache.dados, cache: true });
  }

  // 2) Certificado
  const { data: cert } = await sb.rpc('cert_obter');
  const linha = Array.isArray(cert) ? cert[0] : cert;
  if (!linha?.dados) return json({ erro: 'Nenhum certificado digital configurado.', semCertificado: true }, 412);
  const { pfx, senha } = JSON.parse(linha.dados);
  const info = linha.info ?? {};
  let pem;
  try { pem = abrirPfx(pfx, senha); } catch { return json({ erro: 'Não consegui abrir o certificado guardado. Envie-o novamente.' }, 500); }
  if (new Date(pem.validade) < new Date()) return json({ erro: 'O certificado digital está vencido. Envie um certificado válido.' }, 412);

  // 3) Consulta, pela ponte
  let soap = '';
  try {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
    const r = await fetch(PONTE, {
      method: 'POST', signal: ctrl.signal, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cert: pem.certPem, key: pem.keyPem, envelope: envelope(info.uf, pem.cnpj, ch) }),
    }).finally(() => clearTimeout(t));
    const p = await r.json().catch(() => ({}));
    if (!r.ok || p.erro) {
      console.error('consultar-nfe: ponte', r.status, p.erro ?? '');
      return json({ erro: 'Não foi possível consultar a SEFAZ agora. Digite o valor da nota.', detalhe: String(p.erro ?? r.status).slice(0, 200) }, 502);
    }
    soap = String(p.body ?? '');
    if (p.status >= 400 && !soap.includes('retDistDFeInt')) {
      console.error('consultar-nfe: SEFAZ http', p.status, soap.slice(0, 300));
      return json({ erro: `A SEFAZ recusou a consulta (erro ${p.status}). Digite o valor da nota.` }, 502);
    }
  } catch (e) {
    console.error('consultar-nfe: falha', String(e));
    return json({ erro: (e as Error).name === 'AbortError' ? 'A SEFAZ demorou demais para responder. Digite o valor e tente a busca outra hora.' : 'Não foi possível consultar a SEFAZ agora. Digite o valor da nota.' }, 502);
  }

  const { cStat, xMotivo, nota } = await lerRetorno(soap);
  await sb.from('consultas_sefaz').upsert({ chave: ch, cstat: cStat, motivo: xMotivo, dados: nota, consultado_em: new Date().toISOString() });
  return json({ cstat: cStat, motivo: xMotivo, nota });
});
