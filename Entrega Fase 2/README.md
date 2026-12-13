# Plano de testes e validação do MedAgenda

Repositório do grupo no projeto da disciplina Teste de Software (2026.2, Unifacisa). Aqui estão os testes
automatizados, os planos do JMeter, os resultados e todas as evidências citadas no documento da entrega final.

Equipe: Alexsandra Batista de Luna, Bruna Rafaela de Menezes Paulino e Hugo Bezerra Figueiroa.
Professor: Bruno Rafael Araújo Vasconcelos.

## Resultado

- 152 casos de teste (133 pela API e 19 pela interface), executados em 10/12/2026: 88 passaram e 63 falharam. Todas as 63 falhas se repetiram numa segunda execução.
- 51 relatórios de defeito: 7 críticos, 14 altos, 21 médios e 9 baixos.
- Duas sessões exploratórias de 45 minutos (SE-01, assistente virtual; SE-02, relatórios e PDFs), com 17 achados e
  24 casos novos.
- JMeter: com 50 usuários, p95 de 13 ms (horários livres) e 14 ms (agenda do dia), sem erros. No stress, a API ficou
  dentro do RNF03 até 1.000 usuários, quebrou com 1.200 e se recuperou sozinha quando a carga voltou a 50.

## Organização

| Pasta | Conteúdo |
|---|---|
| `tests/api` | Casos da API em `node:test` (arquivos 01 a 11) e funções de apoio em `apoio/` |
| `tests/ui` | Casos de interface: abrem o Chrome sem janela e conferem as telas pelo protocolo de depuração |
| `tests/exploratorio` | Scripts usados nas sessões exploratórias (registro com horário, fotos das telas, linha do tempo) |
| `evidencias/api` | Um JSON por caso da API (requisições, respostas, resultado), PDFs gerados e a saída de cada rodada |
| `evidencias/ui` | Um JSON por caso de interface e os prints em `ui/telas` |
| `evidencias/confirmacao` | Segunda execução dos 63 casos que falharam |
| `evidencias/sessoes` | Relatório, registro bruto (`.log`), linha do tempo, prints e PDFs de cada sessão |
| `evidencias/jmeter` | Prints da árvore dos planos, dos gráficos do relatório HTML e do `docker stats` |
| `docs/defeitos` | Relatórios de defeito (`defeitos.json`) e os relatos das sessões (`se-01.json`, `se-02.json`) |
| `docs/diagramas` | Diagramas do plano (SVG e PNG) e o script que os gera |
| `jmeter` | Planos `.jmx`, `usuarios.csv`, resultados `.jtl`, relatórios HTML e scripts de análise |
| `Entrega Fase 1` | Plano de testes entregue na Entrega 1 (versão 1.0, PDF) |

O nome de cada evidência traz o caso, a data e a situação, por exemplo `evidencias/api/CT-021_2026-12-10_falhou.json`.

## Antes de testar

1. Subir o MedAgenda pela pasta do sistema: `docker compose up -d --build`. A API fica em http://localhost:3000/api e a
   interface em http://localhost:8080.
2. Restaurar os dados antes de cada rodada:

   ```
   docker compose exec -T api npm run seed
   docker compose restart api
   ```

   O seed cria 3 médicos, 10 pacientes, 198 consultas e as contas do guia. Nas rodadas funcionais a API foi reiniciada
   logo depois do seed, porque a rotina de lembretes roda quando a API sobe e a cada 5 minutos. Para o JMeter basta o seed.

Ferramentas usadas: Node.js 20 ou mais novo (os testes usam só `node:test` e `fetch`, não há nada para instalar com
npm), Google Chrome, Java 21 ou mais novo, Apache JMeter 5.6.3 e Python 3 (só biblioteca padrão).

## Casos de teste da API

```
cd tests
npm run test:api
```

Roda todos os arquivos `tests/api/*.test.mjs`, um de cada vez, e grava as evidências em `evidencias/api` (mais o
`resultado-junit.xml`). Para rodar só um arquivo ou só alguns casos:

```
node --test api/03-agendamento.test.mjs
node --test --test-name-pattern="CT-14[0-2]" api/11-casos-das-sessoes.test.mjs
```

Variáveis opcionais: `MEDAGENDA_API` (padrão http://localhost:3000/api) e `PASTA_EVIDENCIAS_API` (para gravar em outra
pasta, como foi feito na segunda execução, em `evidencias/confirmacao/api`).

## Casos de interface

```
cd tests
npm run test:ui
```

Abre o Chrome sem janela em 1280 × 800 (e 390 × 844 nos casos de celular) e grava em `evidencias/ui`. Variáveis
opcionais: `CASOS=CT-133,CT-134` para rodar só alguns casos, `CHROME` com o caminho do navegador, `MEDAGENDA_WEB`
(padrão http://localhost:8080) e `PASTA_EVIDENCIAS_UI`.

## Sessões exploratórias

Os relatórios estão em `evidencias/sessoes/SE-01.md` e `SE-02.md`. Durante a sessão, cada chamada à API e cada tela
foram registradas com horário pelos scripts de `tests/exploratorio`:

```
node sessao.mjs SE-01 chamar ana GET /consultas
node sessao.mjs SE-01 nota "texto da anotação"
node tela.mjs SE-01 ana /assistente assistente-html "Qual é a minha próxima consulta?"
node linha-do-tempo.mjs SE-01
```

A linha do tempo (`SE-01-linha-do-tempo.md`) é montada a partir do `.log` e não mostra senhas nem tokens.

## Testes de carga e stress (JMeter)

Dentro da pasta `jmeter`, com a massa restaurada antes de cada execução:

```
jmeter -n -t carga.jmx -l resultados/carga.jtl -e -o relatorios/carga -Jjmeter.reportgenerator.overall_granularity=5000
jmeter -n -t stress-ate-800.jmx -l resultados/stress-ate-800.jtl -e -o relatorios/stress-ate-800 -Jjmeter.reportgenerator.overall_granularity=10000
jmeter -n -t stress.jmx -l resultados/stress.jtl -e -o relatorios/stress -Jjmeter.reportgenerator.overall_granularity=10000
```

Se o `.jtl` ou a pasta do relatório já existirem, apague-os antes ou acrescente `-f`: o JMeter não gera o relatório
numa pasta que não está vazia. O script `rodar-jmeter.ps1` faz a sequência usada nas execuções (seed, JMeter, relatório HTML e leitura do
`docker stats` a cada 10 segundos):

```
powershell -ExecutionPolicy Bypass -File rodar-jmeter.ps1 -Teste carga -PastaMedAgenda "C:\caminho\do\medagenda"
```

| Plano | Usuários | Duração |
|---|---|---|
| `carga.jmx` | 50, subindo em 60 s | 5 minutos |
| `stress-ate-800.jmx` | 50, 100, 200, 400, 600 e 800, um degrau a cada 2 minutos, e 3 minutos de recuperação com 50 | 15 minutos |
| `stress.jmx` | os mesmos degraus e mais oito, de 200 em 200, até 2.400; recuperação com 50 a partir do minuto 28 | 31 minutos |

Tabelas e gráfico-resumo calculados a partir dos `.jtl`:

```
python analisar_resultados.py carga resultados/carga.jtl
python analisar_resultados.py stress resultados/stress-ate-800.jtl --degraus 50,50,100,200,200,200
python analisar_resultados.py stress resultados/stress.jtl
python gerar_graficos.py resultados/stress-serie.csv relatorios/graficos/stress.svg --titulo "Teste de stress até 2.400 usuários" --ruptura 14 --rotulo-ruptura "Primeiros erros e ruptura (1.200 usuários)" --recuperacao 28
```

O `stress.jtl` tem cerca de 95 MB e por isso está compactado em `resultados/stress.jtl.zip`; extraia na mesma pasta antes
de rodar a análise. Para ver um relatório HTML, abra `relatorios/<teste>/index.html` no navegador.