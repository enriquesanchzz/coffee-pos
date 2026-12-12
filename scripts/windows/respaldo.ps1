# Respaldo del servidor en Windows: base de datos (pg_dump) + fotos.
# Equivalente a ~/.coffee-pos-scripts/backup-db.sh de la Mac. Ver
# docs/servidor-windows.md para programarlo con el Programador de tareas.
#
# Uso (desde la carpeta del repo):
#   powershell -ExecutionPolicy Bypass -File scripts\windows\respaldo.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\windows\respaldo.ps1 -Destino "D:\Respaldos" -Dias 60
#
# - Lee DATABASE_URL del .env del repo (sin imprimirla).
# - Guarda nomada_pos_AAAA-MM-DD_HHmm.dump (formato custom: se restaura con
#   pg_restore) y borra los .dump de más de -Dias días.
# - Copia a <Destino>\fotos solo las fotos nuevas de la carpeta de subidas
#   (UPLOAD_DIR del .env o %USERPROFILE%\.coffee-pos-data\uploads). Nunca
#   borra fotos del respaldo.
# - Deja un registro en <Destino>\respaldo.log.

param(
  [string]$Destino = (Join-Path $env:USERPROFILE "OneDrive\Respaldos coffee-pos"),
  [int]$Dias = 30
)

$ErrorActionPreference = "Stop"
$repo = Resolve-Path (Join-Path $PSScriptRoot "..\..")
New-Item -ItemType Directory -Force -Path $Destino | Out-Null
$log = Join-Path $Destino "respaldo.log"
function Log($msg) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $msg" | Tee-Object -FilePath $log -Append }

try {
  # --- Variables del .env ---------------------------------------------------
  $envFile = Join-Path $repo ".env"
  if (-not (Test-Path $envFile)) { throw "No existe $envFile" }
  function LeerEnv($nombre) {
    $linea = Get-Content $envFile | Where-Object { $_ -match "^\s*$nombre\s*=" } | Select-Object -First 1
    if (-not $linea) { return $null }
    return ($linea -replace "^\s*$nombre\s*=\s*", "").Trim().Trim('"').Trim("'")
  }
  $dbUrl = LeerEnv "DATABASE_URL"
  if (-not $dbUrl) { throw "DATABASE_URL no está en .env" }
  # Prisma acepta ?schema=public; pg_dump no.
  $dbUrl = $dbUrl -replace "\?.*$", ""

  # --- pg_dump ----------------------------------------------------------------
  $pgDump = (Get-Command pg_dump -ErrorAction SilentlyContinue).Source
  if (-not $pgDump) {
    $pgDump = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\pg_dump.exe" -ErrorAction SilentlyContinue |
      Sort-Object { [int]$_.Directory.Parent.Name } -Descending | Select-Object -First 1 -ExpandProperty FullName
  }
  if (-not $pgDump) { throw "No se encontró pg_dump.exe (instala PostgreSQL o agrégalo al PATH)" }

  $archivo = Join-Path $Destino ("nomada_pos_{0}.dump" -f (Get-Date -Format "yyyy-MM-dd_HHmm"))
  & $pgDump --format=custom --no-owner --file="$archivo" --dbname="$dbUrl"
  if ($LASTEXITCODE -ne 0) { throw "pg_dump terminó con código $LASTEXITCODE" }
  $kb = [math]::Round((Get-Item $archivo).Length / 1KB)
  Log "Base respaldada: $(Split-Path $archivo -Leaf) ($kb KB)"

  # Purga de respaldos viejos de la base (solo .dump de este script).
  Get-ChildItem $Destino -Filter "nomada_pos_*.dump" |
    Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$Dias) } |
    ForEach-Object { Remove-Item $_.FullName; Log "Borrado (más de $Dias días): $($_.Name)" }

  # --- Fotos --------------------------------------------------------------------
  $uploads = LeerEnv "UPLOAD_DIR"
  if (-not $uploads) { $uploads = Join-Path $env:USERPROFILE ".coffee-pos-data\uploads" }
  if (Test-Path $uploads) {
    $fotos = Join-Path $Destino "fotos"
    # /E subcarpetas, /XO no reemplaza lo que ya está, sin /MIR para no borrar nada.
    robocopy "$uploads" "$fotos" /E /XO /R:2 /W:5 /NP /NJH /NJS /NDL | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy de fotos falló (código $LASTEXITCODE)" }
    Log "Fotos al día en $fotos"
  } else {
    Log "Sin carpeta de fotos ($uploads); se omite"
  }
  exit 0
} catch {
  Log "ERROR: $($_.Exception.Message)"
  exit 1
}
