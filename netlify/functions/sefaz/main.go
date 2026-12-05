// Ponte para a SEFAZ (NFeDistribuicaoDFe) em Go.
// O servidor da SEFAZ pede o certificado do cliente no meio da conexão (renegociação TLS 1.2).
// O Supabase (rustls) e o Node.js recusam isso; o Go aceita com Renegotiation: RenegotiateOnceAsClient.
// Recebe do servidor do app: certificado e chave (PEM) + envelope SOAP. Não guarda nada.
package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"regexp"
	"runtime"
	"strings"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-lambda-go/lambda"
)

const action = "http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse"

var urlDist = func() string {
	if u := os.Getenv("SEFAZ_URL_TESTE"); u != "" {
		return u
	}
	return "https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx"
}()

var soDist = regexp.MustCompile(`<distDFeInt[\s>]`)

type pedido struct {
	Cert     string `json:"cert"`
	Key      string `json:"key"`
	Envelope string `json:"envelope"`
}

func resposta(status int, v any) events.APIGatewayProxyResponse {
	b, _ := json.Marshal(v)
	return events.APIGatewayProxyResponse{StatusCode: status, Headers: map[string]string{"content-type": "application/json"}, Body: string(b)}
}

// Consultar faz o POST na SEFAZ com o certificado do cliente. Exportada para testes.
func Consultar(p pedido, inseguroTeste bool) (int, string, error) {
	cert, err := tls.X509KeyPair([]byte(p.Cert), []byte(p.Key))
	if err != nil {
		return 0, "", err
	}
	cfg := &tls.Config{
		Certificates:       []tls.Certificate{cert},
		MinVersion:         tls.VersionTLS12,
		MaxVersion:         tls.VersionTLS12, // renegociação só existe até o TLS 1.2
		Renegotiation:      tls.RenegotiateOnceAsClient,
		InsecureSkipVerify: inseguroTeste,
	}
	cli := &http.Client{Timeout: 9 * time.Second, Transport: &http.Transport{TLSClientConfig: cfg, ForceAttemptHTTP2: false}}
	req, _ := http.NewRequest("POST", urlDist, strings.NewReader(p.Envelope))
	req.Header.Set("Content-Type", `application/soap+xml; charset=utf-8; action="`+action+`"`)
	r, err := cli.Do(req)
	if err != nil {
		return 0, "", err
	}
	defer r.Body.Close()
	b, err := io.ReadAll(io.LimitReader(r.Body, 5<<20))
	return r.StatusCode, string(b), err
}

func handler(ctx context.Context, ev events.APIGatewayProxyRequest) (events.APIGatewayProxyResponse, error) {
	if ev.HTTPMethod == "GET" {
		return resposta(200, map[string]any{"ok": true, "go": runtime.Version()}), nil
	}
	if ev.HTTPMethod != "POST" {
		return resposta(405, map[string]string{"erro": "Método não suportado"}), nil
	}
	if tok := os.Getenv("PROXY_TOKEN"); tok != "" {
		got := ev.Headers["x-proxy-token"]
		if got == "" {
			got = ev.Headers["X-Proxy-Token"]
		}
		if got != tok {
			return resposta(401, map[string]string{"erro": "Não autorizado"}), nil
		}
	}
	var p pedido
	if err := json.Unmarshal([]byte(ev.Body), &p); err != nil || p.Cert == "" || p.Key == "" || p.Envelope == "" {
		return resposta(400, map[string]string{"erro": "Pedido inválido"}), nil
	}
	if len(p.Envelope) > 20000 || !soDist.MatchString(p.Envelope) {
		return resposta(400, map[string]string{"erro": "Só é aceita a consulta de distribuição de NF-e"}), nil
	}
	st, body, err := Consultar(p, false)
	if err != nil {
		return resposta(502, map[string]string{"erro": err.Error()}), nil
	}
	return resposta(200, map[string]any{"status": st, "body": body}), nil
}

func main() { lambda.Start(handler) }
