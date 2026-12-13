Início: amostra mais antiga; duração total 898 s; degraus de 120 s.

| Fase | Usuários | Início (min) | Amostras | Vazão (req/s) | Vazão com sucesso (req/s) | Média (ms) | p95 (ms) | p99 (ms) | Máx (ms) | Erros (%) | p95 05 (ms) | Erros 05 (%) | p95 06 (ms) | Erros 06 (%) | Tipos de erro |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Degrau 1 | 50 | 0,0 | 2768 | 23,1 | 23,1 | 7 | 13 | 63 | 109 | 0,0 | 11 | 0,0 | 9 | 0,0 |  |
| Degrau 2 | 100 | 2,0 | 5709 | 47,6 | 47,6 | 7 | 12 | 61 | 113 | 0,0 | 10 | 0,0 | 10 | 0,0 |  |
| Degrau 3 | 200 | 4,0 | 11504 | 95,9 | 95,9 | 8 | 20 | 74 | 243 | 0,0 | 15 | 0,0 | 12 | 0,0 |  |
| Degrau 4 | 400 | 6,0 | 22832 | 190,3 | 190,3 | 21 | 122 | 298 | 625 | 0,0 | 106 | 0,0 | 91 | 0,0 |  |
| Degrau 5 | 600 | 8,0 | 34198 | 285,0 | 285,0 | 46 | 184 | 1060 | 2754 | 0,0 | 169 | 0,0 | 148 | 0,0 |  |
| Degrau 6 | 800 | 10,0 | 43385 | 361,5 | 361,5 | 144 | 250 | 4555 | 8114 | 0,0 | 219 | 0,0 | 206 | 0,0 |  |
| Recuperação | 50 | 12,0 | 4386 | 24,6 | 24,6 | 10 | 20 | 30 | 109 | 0,0 | 18 | 0,0 | 17 | 0,0 |  |

Último degrau dentro do RNF03 (p95 < 800 ms e erros < 1% em 05 e em 06, cada uma): Degrau 6 (800 usuários).
Nenhum erro durante os degraus.
Ruptura não atingida (erros ≤ 5% e p95 ≤ 5 s em todos os degraus).

Por requisição:

| Requisição | p95 > 800 ms a partir de | Erros a partir de | Erros no teste | Erros (%) | Falhas da própria requisição | Erros em cascata (401/404) | Tipos de erro |
|---|---|---|---|---|---|---|---|
| 01 Login | Degrau 5 (600) | sem erros | 0 | 0,0 | 0 | 0 |  |
| 02 Painel inicial | não passou | sem erros | 0 | 0,0 | 0 | 0 |  |
| 03 Notificações não lidas | não passou | sem erros | 0 | 0,0 | 0 | 0 |  |
| 04 Médicos ativos | não passou | sem erros | 0 | 0,0 | 0 | 0 |  |
| 05 Horários livres (RNF03) | não passou | sem erros | 0 | 0,0 | 0 | 0 |  |
| 06 Agenda do dia (RNF03) | não passou | sem erros | 0 | 0,0 | 0 | 0 |  |
