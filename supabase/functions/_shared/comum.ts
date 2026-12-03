// Utilidades compartilhadas pelas funções do servidor.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import forge from 'npm:node-forge@1.3.1';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

export const admin = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

/** Confere se quem chamou está logado e liberado em "membros". Devolve o e-mail ou null. */
export async function membro(req: Request): Promise<string | null> {
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false },
  });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return null;
  const { data } = await sb.from('membros').select('email').limit(1);
  return data && data.length ? u.user.email ?? '' : null;
}

/** Abre o .pfx e devolve chave e certificados em PEM, mais dados do titular. */
export function abrirPfx(pfxBase64: string, senha: string) {
  const der = forge.util.decode64(pfxBase64);
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(der), senha);
  const bagsKey = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? [];
  const bagsKey2 = p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? [];
  const key = (bagsKey[0] ?? bagsKey2[0])?.key as forge.pki.rsa.PrivateKey | undefined;
  if (!key) throw new Error('O arquivo não tem a chave privada do certificado.');
  const certs = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [])
    .map((b) => b.cert).filter(Boolean) as forge.pki.Certificate[];
  const n = key.n.toString(16);
  const folha = certs.find((c) => (c.publicKey as forge.pki.rsa.PublicKey).n?.toString(16) === n);
  if (!folha) throw new Error('Não encontrei o certificado correspondente à chave.');
  const cadeia = [folha, ...certs.filter((c) => c !== folha)];
  const cn = String(folha.subject.getField('CN')?.value ?? '');
  const cnpj = (cn.match(/:(\d{14})\s*$/) ?? cn.match(/(\d{14})/))?.[1] ?? '';
  const nome = cn.replace(/:\d{14}\s*$/, '').trim();
  const keyPem = forge.pki.privateKeyInfoToPem(forge.pki.wrapRsaPrivateKey(forge.pki.privateKeyToAsn1(key)));
  const certPem = cadeia.map((c) => forge.pki.certificateToPem(c)).join('');
  return { keyPem, certPem, cnpj, nome, validade: folha.validity.notAfter.toISOString(), inicio: folha.validity.notBefore.toISOString() };
}
