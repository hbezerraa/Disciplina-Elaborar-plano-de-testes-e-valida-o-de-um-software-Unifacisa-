# Executa um plano do JMeter do jeito usado na entrega: restaura a massa, roda o JMeter sem interface,
# gera o relatório HTML e grava o docker stats a cada 10 segundos enquanto o teste roda.
# Uso (na pasta jmeter):
#   powershell -ExecutionPolicy Bypass -File rodar-jmeter.ps1 -Teste carga -PastaMedAgenda "C:\caminho\do\medagenda"
#   powershell -ExecutionPolicy Bypass -File rodar-jmeter.ps1 -Teste stress -Granularidade 10000 -PastaMedAgenda "..."
param(
    [string]$Teste = "carga",
    [int]$Granularidade = 5000,
    [Parameter(Mandatory = $true)][string]$PastaMedAgenda,
    [string]$JMeter = "C:\ferramentas\apache-jmeter-5.6.3\bin\jmeter.bat"
)
$ErrorActionPreference = "Continue"
$pasta = $PSScriptRoot
$log = Join-Path $pasta "resultados\$Teste-console.txt"
$stats = Join-Path $pasta "resultados\$Teste-docker-stats.txt"
New-Item -ItemType Directory -Force (Join-Path $pasta "resultados") | Out-Null

# 1. Massa restaurada antes da execução
Set-Location $PastaMedAgenda
"Seed iniciado: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" | Out-File $log -Encoding utf8
docker compose exec -T api npm run seed 2>&1 | Out-File $log -Append -Encoding utf8
Start-Sleep -Seconds 5

# 2. O JMeter não grava por cima de resultados antigos
Set-Location $pasta
Remove-Item "resultados\$Teste.jtl" -ErrorAction SilentlyContinue
Remove-Item "relatorios\$Teste" -Recurse -Force -ErrorAction SilentlyContinue

# 3. Leitura do docker stats em segundo plano
$coletor = Start-Job -ArgumentList $stats -ScriptBlock {
    param($arquivo)
    "" | Out-File $arquivo -Encoding utf8
    while ($true) {
        "=== $(Get-Date -Format 'HH:mm:ss')" | Out-File $arquivo -Append -Encoding utf8
        docker stats --no-stream --format "{{.Name}};{{.CPUPerc}};{{.MemUsage}};{{.MemPerc}};{{.NetIO}};{{.PIDs}}" 2>&1 |
            Out-File $arquivo -Append -Encoding utf8
        Start-Sleep -Seconds 10
    }
}

# 4. JMeter sem interface gráfica, com o relatório HTML no fim
"JMeter iniciado: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" | Out-File $log -Append -Encoding utf8
& $JMeter -n -t "$Teste.jmx" -l "resultados\$Teste.jtl" -e -o "relatorios\$Teste" "-Jjmeter.reportgenerator.overall_granularity=$Granularidade" 2>&1 |
    Where-Object { $_ -notmatch "StatusConsoleListener|sun.misc.Unsafe|consider reporting|will be removed" } |
    ForEach-Object { "$(Get-Date -Format 'HH:mm:ss') $_" } | Out-File $log -Append -Encoding utf8
"JMeter terminou: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" | Out-File $log -Append -Encoding utf8

Stop-Job $coletor; Remove-Job $coletor
Get-Content $log -Tail 15
