// Envia, consulta ou remove o certificado digital A1 da empresa.
// O arquivo e a senha ficam no Vault do Supabase (criptografados) e nunca voltam para o app.
import { abrirPfx, admin, cors, json, membro } from '../_shared/comum.ts';

const UFS = ['11','12','13','14','15','16','17','21','22','23','24','25','26','27','28','29','31','32','33','35','41','42','43','50','51','52','53'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const email = await membro(req);
  if (email === null) return json({ erro: 'Acesso não autorizado.' }, 401);
  const sb = admin();

  try {
    if (req.method === 'GET') {
      const { data } = await sb.rpc('cert_info');
      return json({ certificado: data ?? null });
    }

    if (req.method === 'DELETE') {
      await sb.rpc('cert_remover');
      return json({ ok: true });
    }

    if (req.method === 'POST') {
      const { pfx, senha, uf } = await req.json();
      if (!pfx || typeof pfx !== 'string') return json({ erro: 'Envie o arquivo .pfx do certificado.' }, 400);
      if (!UFS.includes(String(uf))) return json({ erro: 'Escolha o estado (UF) da empresa.' }, 400);
      let c;
      try { c = abrirPfx(pfx, senha ?? ''); }
      catch (e) {
        const m = String(e);
        return json({ erro: /password|MAC|Invalid|decrypt/i.test(m) ? 'Senha incorreta ou arquivo de certificado inválido.' : 'Não consegui abrir o certificado: ' + m.slice(0, 160) }, 400);
      }
      if (!c.cnpj) return json({ erro: 'Este certificado não parece ser um e-CNPJ (não encontrei o CNPJ nele).' }, 400);
      if (new Date(c.validade) < new Date()) return json({ erro: `Este certificado venceu em ${new Date(c.validade).toLocaleDateString('pt-BR')}.` }, 400);
      const info = { cnpj: c.cnpj, nome: c.nome, validade: c.validade, uf: String(uf), enviado_por: email, enviado_em: new Date().toISOString() };
      const { error } = await sb.rpc('cert_salvar', { dados: JSON.stringify({ pfx, senha: senha ?? '' }), info });
      if (error) throw error;
      return json({ certificado: info });
    }
    return json({ erro: 'Método não suportado.' }, 405);
  } catch (e) {
    return json({ erro: 'Erro no servidor: ' + String((e as Error)?.message ?? e).slice(0, 200) }, 500);
  }
});
