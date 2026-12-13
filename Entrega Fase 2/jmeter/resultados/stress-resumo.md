Início: amostra mais antiga; duração total 1859 s; degraus de 120 s.

| Fase | Usuários | Início (min) | Amostras | Vazão (req/s) | Vazão com sucesso (req/s) | Média (ms) | p95 (ms) | p99 (ms) | Máx (ms) | Erros (%) | p95 05 (ms) | Erros 05 (%) | p95 06 (ms) | Erros 06 (%) | Tipos de erro |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Degrau 1 | 50 | 0,0 | 2744 | 22,9 | 22,9 | 8 | 16 | 67 | 112 | 0,0 | 11 | 0,0 | 11 | 0,0 |  |
| Degrau 2 | 100 | 2,0 | 5749 | 47,9 | 47,9 | 8 | 13 | 62 | 125 | 0,0 | 9 | 0,0 | 10 | 0,0 |  |
| Degrau 3 | 200 | 4,0 | 11492 | 95,8 | 95,8 | 10 | 24 | 76 | 270 | 0,0 | 16 | 0,0 | 18 | 0,0 |  |
| Degrau 4 | 400 | 6,0 | 22711 | 189,3 | 189,3 | 26 | 143 | 300 | 803 | 0,0 | 121 | 0,0 | 101 | 0,0 |  |
| Degrau 5 | 600 | 8,0 | 33908 | 282,6 | 282,6 | 64 | 191 | 1380 | 4053 | 0,0 | 172 | 0,0 | 145 | 0,0 |  |
| Degrau 6 | 800 | 10,0 | 43031 | 358,6 | 358,6 | 184 | 286 | 6227 | 10445 | 0,0 | 240 | 0,0 | 225 | 0,0 |  |
| Degrau 7 | 1000 | 12,0 | 46440 | 387,0 | 387,0 | 546 | 1209 | 11787 | 17478 | 0,0 | 790 | 0,0 | 694 | 0,0 |  |
| Degrau 8 | 1200 | 14,0 | 46840 | 390,3 | 388,0 | 1039 | 5014 | 18198 | 30004 | 0,59 | 1477 | 0,68 | 4620 | 0,48 | HTTP 401 (188), SocketTimeoutException (Read timed out) (77), HTTP 404 (12) |
| Degrau 9 | 1400 | 16,0 | 47783 | 398,2 | 387,1 | 1563 | 12257 | 30001 | 30003 | 2,79 | 5637 | 3,29 | 12485 | 2,72 | HTTP 401 (746), SocketTimeoutException (Read timed out) (533), HTTP 404 (53) |
| Degrau 10 | 1600 | 18,0 | 49409 | 411,7 | 380,0 | 1901 | 16985 | 30002 | 30005 | 7,71 | 14111 | 8,46 | 15362 | 7,13 | HTTP 401 (2214), SocketTimeoutException (Read timed out) (1458), HTTP 404 (138) |
| Degrau 11 | 1800 | 20,0 | 52817 | 440,1 | 375,3 | 2071 | 17316 | 30002 | 30006 | 14,74 | 11382 | 15,0 | 12223 | 13,52 | HTTP 401 (5606), SocketTimeoutException (Read timed out) (2059), HTTP 404 (120) |
| Degrau 12 | 2000 | 22,0 | 57857 | 482,1 | 374,5 | 2145 | 25077 | 30002 | 30007 | 22,33 | 15591 | 22,47 | 14148 | 21,37 | HTTP 401 (10121), SocketTimeoutException (Read timed out) (2666), HTTP 404 (126), NoHttpResponseException (localhost:3000 failed to respond) (7) |
| Degrau 13 | 2200 | 24,0 | 61356 | 511,3 | 361,9 | 2324 | 30001 | 30002 | 30011 | 29,21 | 23365 | 29,24 | 23003 | 28,55 | HTTP 401 (14513), SocketTimeoutException (Read timed out) (3203), HTTP 404 (112), NoHttpResponseException (localhost:3000 failed to respond) (97) |
| Degrau 14 | 2400 | 26,0 | 65963 | 549,7 | 353,2 | 2170 | 23561 | 30002 | 30014 | 35,74 | 20291 | 36,42 | 18447 | 34,89 | HTTP 401 (20252), SocketTimeoutException (Read timed out) (3061), HTTP 404 (161), NoHttpResponseException (localhost:3000 failed to respond) (104) |
| Recuperação | 50 | 28,0 | 4444 | 24,9 | 24,9 | 7 | 12 | 20 | 445 | 0,0 | 10 | 0,0 | 10 | 0,0 |  |

Último degrau dentro do RNF03 (p95 < 800 ms e erros < 1% em 05 e em 06, cada uma): Degrau 7 (1000 usuários).
Primeiros erros: Degrau 8 (1200 usuários).
Ruptura (erros > 5% ou p95 > 5 s): Degrau 8 (1200 usuários) — erros 0.59%, p95 5014 ms.

Por requisição:

| Requisição | p95 > 800 ms a partir de | Erros a partir de | Erros no teste | Erros (%) | Falhas da própria requisição | Erros em cascata (401/404) | Tipos de erro |
|---|---|---|---|---|---|---|---|
| 01 Login | Degrau 5 (600) | Degrau 8 (1200) | 837 | 34,88 | 837 | 0 | SocketTimeoutException (Read timed out) (837) |
| 02 Painel inicial | Degrau 7 (1000) | Degrau 8 (1200) | 13564 | 12,22 | 2766 | 10798 | HTTP 401 (10798), SocketTimeoutException (Read timed out) (2706), NoHttpResponseException (localhost:3000 failed to respond) (60) |
| 03 Notificações não lidas | Degrau 8 (1200) | Degrau 8 (1200) | 13413 | 12,14 | 2687 | 10726 | HTTP 401 (10726), SocketTimeoutException (Read timed out) (2652), NoHttpResponseException (localhost:3000 failed to respond) (35) |
| 04 Médicos ativos | Degrau 8 (1200) | Degrau 8 (1200) | 13232 | 12,02 | 2333 | 10899 | HTTP 401 (10899), SocketTimeoutException (Read timed out) (2289), NoHttpResponseException (localhost:3000 failed to respond) (44) |
| 05 Horários livres (RNF03) | Degrau 8 (1200) | Degrau 8 (1200) | 13692 | 12,5 | 2331 | 11361 | HTTP 401 (10639), SocketTimeoutException (Read timed out) (2305), HTTP 404 (722), NoHttpResponseException (localhost:3000 failed to respond) (26) |
| 06 Agenda do dia (RNF03) | Degrau 8 (1200) | Degrau 8 (1200) | 12889 | 11,82 | 2311 | 10578 | HTTP 401 (10578), SocketTimeoutException (Read timed out) (2268), NoHttpResponseException (localhost:3000 failed to respond) (43) |
