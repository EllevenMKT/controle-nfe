// Consulta de NF-e pela chave no Ambiente Nacional (NFeDistribuicaoDFe, NT 2014.002).

export const URL_DIST = 'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx';

export function envelope(cUFAutor: string, cnpj: string, chave: string) {
  return '<?xml version="1.0" encoding="utf-8"?>' +
    '<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">' +
    '<soap12:Body><nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe"><nfeDadosMsg>' +
    `<distDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><tpAmb>1</tpAmb><cUFAutor>${cUFAutor}</cUFAutor><CNPJ>${cnpj}</CNPJ>` +
    `<consChNFe><chNFe>${chave}</chNFe></consChNFe></distDFeInt>` +
    '</nfeDadosMsg></nfeDistDFeInteresse></soap12:Body></soap12:Envelope>';
}

const tag = (xml: string, nome: string) => {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${nome}>`));
  return m ? m[1].trim() : '';
};
const todos = (xml: string, nome: string) =>
  [...xml.matchAll(new RegExp(`<(?:\\w+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${nome}>`, 'g'))].map((m) => m[1]);
const ent = (s: string) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");

export async function gunzipBase64(b64: string): Promise<string> {
  const bin = Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0));
  const ds = new DecompressionStream('gzip');
  const out = new Response(new Blob([bin]).stream().pipeThrough(ds));
  return await out.text();
}

export type Nota = {
  tipo: 'resumo' | 'completa';
  chave: string; cnpj: string; emitente: string; fantasia?: string;
  emissao: string; valor: number; numero?: string; serie?: string; situacao?: string;
  parcelas?: { numero: string; vencimento: string; valor: number }[];
};

export function lerResumo(xml: string): Nota {
  return {
    tipo: 'resumo', chave: tag(xml, 'chNFe'), cnpj: tag(xml, 'CNPJ'), emitente: ent(tag(xml, 'xNome')),
    emissao: tag(xml, 'dhEmi').slice(0, 10), valor: +tag(xml, 'vNF') || 0,
    situacao: ({ '1': 'autorizada', '2': 'denegada', '3': 'cancelada' } as Record<string, string>)[tag(xml, 'cSitNFe')] ?? '',
  };
}

export function lerCompleta(xml: string): Nota {
  const emit = tag(xml, 'emit'), ide = tag(xml, 'ide'), tot = tag(xml, 'ICMSTot'), cobr = tag(xml, 'cobr');
  const chave = (xml.match(/Id="NFe(\d{44})"/) ?? [])[1] ?? tag(xml, 'chNFe');
  return {
    tipo: 'completa', chave, cnpj: tag(emit, 'CNPJ'), emitente: ent(tag(emit, 'xNome')), fantasia: ent(tag(emit, 'xFant')),
    emissao: (tag(ide, 'dhEmi') || tag(ide, 'dEmi')).slice(0, 10), valor: +tag(tot, 'vNF') || 0,
    numero: tag(ide, 'nNF'), serie: tag(ide, 'serie'),
    parcelas: todos(cobr, 'dup').map((d) => ({ numero: tag(d, 'nDup'), vencimento: tag(d, 'dVenc'), valor: +tag(d, 'vDup') || 0 })),
  };
}

/** Lê a resposta SOAP: status e os documentos (resumo ou NF-e completa). */
export async function lerRetorno(soap: string) {
  const ret = tag(soap, 'retDistDFeInt') || soap;
  const cStat = tag(ret, 'cStat'), xMotivo = ent(tag(ret, 'xMotivo'));
  const docs = [...ret.matchAll(/<(?:\w+:)?docZip[^>]*schema="([^"]+)"[^>]*>([^<]+)<\/(?:\w+:)?docZip>/g)];
  let nota: Nota | null = null;
  for (const [, schema, b64] of docs) {
    const xml = await gunzipBase64(b64);
    if (/^procNFe|^nfeProc/i.test(schema) || /<nfeProc|<NFe[\s>]/.test(xml)) { nota = lerCompleta(xml); break; }
    if (/^resNFe/i.test(schema)) nota = nota ?? lerResumo(xml);
  }
  return { cStat, xMotivo, nota };
}
