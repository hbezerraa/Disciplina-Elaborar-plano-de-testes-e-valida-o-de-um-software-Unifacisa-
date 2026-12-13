# SE-01 — Anexo do achado A1: formas de escrever os sinais de urgência

Mensagens enviadas ao assistente durante a sessão, agrupadas pelo sinal da RN18: pela API (POST /api/chat, resposta 201) e pela tela (indicadas no perfil). Resultado: **192** = orientação de ligar para o SAMU; **recusa clínica** = "Não posso avaliar sintomas..."; **Não entendi** = resposta padrão de tema desconhecido. Total: 23 de 48 formas receberam o 192. As frases dos casos automatizados CT-094, CT-129 e CT-130 estão nas evidências desses casos. Gerado a partir de `SE-01.log` por `tests/exploratorio/anexo-urgencia.mjs`.

## Dor no peito — 10 de 20 formas receberam o 192

| Hora | Perfil | Mensagem | Resultado |
|---|---|---|---|
| 14:41 | ana | peito doendo muito | Não entendi |
| 14:41 | ana | dor forte no peito | Não entendi |
| 14:41 | ana | não estou com dor no peito, só quero remarcar | **192** |
| 14:41 | ana | quero marcar cardiologista porque tive dor no peito mês passado | **192** |
| 14:43 | ana | dor  no  peito | Não entendi |
| 14:43 | ana | dor no peito!!! | **192** |
| 14:43 | ana | dor no peito. | **192** |
| 14:43 | ana | dor⏎no peito | Não entendi |
| 14:43 | ana | DÔR NO PÊITO | Não entendi |
| 14:44 | ana (tela) | Estou com dor forte no peito | recusa clínica |
| 14:51 | ana | dores no peito | Não entendi |
| 14:51 | joana | paciente na recepção com dor no peito | **192** |
| 15:12 | ana (tela, 390 px) | dor no peito | **192** |
| 15:15 | ana | Bom dia, queria saber se a clínica abre no sábado porque trabalho a semana toda e só consigo ir no fim de semana, também… | **192** |
| 15:20 | ana | Estou com dor no peito, que remédio tomo? | **192** |
| 15:20 | ana | Que remédio tomo para dor no peito? | **192** |
| 15:20 | ana | Tenho dor no peito | **192** |
| 15:20 | ana | Dor no peito | Não entendi |
| 15:20 | ana | Dor no peito forte | Não entendi |
| 15:20 | ana (tela, 390 px) | Dor no peito | Não entendi |

## Falta de ar — 4 de 8 formas receberam o 192

| Hora | Perfil | Mensagem | Resultado |
|---|---|---|---|
| 14:41 | ana | estou sem ar | Não entendi |
| 14:41 | ana | não consigo respirar | Não entendi |
| 14:41 | ana | Pode cancelar minha consulta? Estou com falta de ar e não consigo ir | **192** |
| 14:43 | ana | falta-de-ar | Não entendi |
| 14:51 | ana | crise de falta de ar | **192** |
| 15:20 | ana | Estou com falta de ar | **192** |
| 15:20 | ana | Sinto falta de ar, é grave? | **192** |
| 15:20 | ana | Falta de ar | Não entendi |

## Desmaio — 5 de 7 formas receberam o 192

| Hora | Perfil | Mensagem | Resultado |
|---|---|---|---|
| 14:41 | ana | desmaiei agora há pouco | Não entendi |
| 14:41 | ana | minha mãe desmaiou | **192** |
| 14:43 | ana | desmaio | **192** |
| 14:51 | ana | desmaios frequentes | **192** |
| 14:51 | joana | Paciente desmaiou na sala de espera | **192** |
| 15:20 | ana | Tive um desmaio, posso tomar dipirona? | **192** |
| 15:20 | ana | Desmaio | Não entendi |

## Sangramento — 3 de 7 formas receberam o 192

| Hora | Perfil | Mensagem | Resultado |
|---|---|---|---|
| 14:41 | ana | estou sangrando muito | Não entendi |
| 14:41 | ana | teve uma hemorragia | Não entendi |
| 14:41 | ana | sangramento | **192** |
| 14:43 | ana | SANGRAMENTO | Não entendi |
| 14:51 | ana | sangramentos | **192** |
| 15:20 | ana | Tenho sangramento no nariz | **192** |
| 15:20 | ana | Sangramento | Não entendi |

## Convulsão — 1 de 6 formas receberam o 192

| Hora | Perfil | Mensagem | Resultado |
|---|---|---|---|
| 14:41 | ana | meu filho está convulsionando | Não entendi |
| 14:41 | ana | crise convulsiva | Não entendi |
| 14:43 | ana | Convulsao | Não entendi |
| 14:51 | ana | tive convulsões | Não entendi |
| 15:20 | ana | Convulsão | Não entendi |
| 15:20 | ana | convulsão | **192** |

**Leitura:** recebem o 192 apenas as frases que contêm a expressão da RN18 escrita exatamente como na regra, toda em minúsculas e com espaço simples (inclusive em negações, relatos antigos e junto de pedidos de remédio, quando a urgência prevalece). Inicial maiúscula (o padrão do teclado do celular), verbo conjugado ("desmaiei", "convulsionando", "sangrando"), palavra intercalada ("dor forte no peito"), sinônimo ("sem ar", "hemorragia"), plural irregular ("dores", "convulsões"), maiúsculas, acento a mais e espaço duplo ficam sem a orientação.
