// Busca a NF-e na SEFAZ pela chave de acesso, usando o certificado A1 guardado no Vault.
// Antes da manifestação do destinatário a SEFAZ entrega só o resumo (que já traz o valor total).
import { abrirPfx, admin, cors, json, membro } from '../_shared/comum.ts';
import { envelope, lerRetorno, URL_DIST } from '../_shared/sefaz.ts';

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

  // 3) Consulta
  const client = (Deno as any).createHttpClient({ cert: pem.certPem, key: pem.keyPem, http2: false, http1: true });
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 25000);
  let soap = '';
  try {
    const r = await fetch(URL_DIST, {
      method: 'POST', client, signal: ctrl.signal,
      headers: { 'Content-Type': 'application/soap+xml; charset=utf-8; action="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse"' },
      body: envelope(info.uf, pem.cnpj, ch),
    } as RequestInit);
    soap = await r.text();
    if (!r.ok && !soap.includes('retDistDFeInt')) return json({ erro: `A SEFAZ respondeu com erro ${r.status}. Tente novamente em alguns minutos.` }, 502);
  } catch (e) {
    console.error('consultar-nfe: falha de conexão com a SEFAZ', String(e));
    return json({ erro: (e as Error).name === 'AbortError' ? 'A SEFAZ demorou demais para responder. Digite o valor e tente a busca outra hora.' : 'A busca automática na SEFAZ ainda não está disponível. Digite o valor da nota.' }, 502);
  } finally { clearTimeout(t); client.close(); }

  const { cStat, xMotivo, nota } = await lerRetorno(soap);
  await sb.from('consultas_sefaz').upsert({ chave: ch, cstat: cStat, motivo: xMotivo, dados: nota, consultado_em: new Date().toISOString() });
  return json({ cstat: cStat, motivo: xMotivo, nota });
});
