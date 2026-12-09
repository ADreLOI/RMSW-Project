param([ValidateRange(1,32)][int]$Workers = 6)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$sim = Join-Path $repo 'code/simulator'
$lab = Join-Path $sim 'results/lab'
$source = Join-Path $lab 'coastal-inputs-20261201'
$run = Join-Path $lab 'coastal-all75'
$cache = Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe'
$gis = Join-Path $env:LOCALAPPDATA 'Temp/rmsw-gis-20261202'
$image = 'rmsw-coastal-all-days'

function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program exited with code $LASTEXITCODE" }
}

New-Item -ItemType Directory -Force $run | Out-Null
$owner = [IO.File]::Open((Join-Path $run 'launcher.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
Push-Location $repo
try {
    Invoke-Checked docker @('info', '--format', '{{.ServerVersion}}')
    if (!(Test-Path -LiteralPath $cache)) { throw "Runtime Python 3.12 atteso in $cache" }
    if (!(Test-Path -LiteralPath (Join-Path $gis 'rasterio'))) {
        Copy-Item -LiteralPath (Join-Path $source 'gis-python') -Destination $gis -Recurse
    }
    $env:PYTHONPATH = "$gis;$sim"
    $env:OPENBLAS_NUM_THREADS = '1'
    $data = Join-Path $run 'data'
    if (!(Test-Path (Join-Path $data 'provenance.json'))) {
        Invoke-Checked $cache @((Join-Path $PSScriptRoot 'prepare_coastal_inputs.py'), $source,
            '--all-eligible', '--output', $data, '--stage', 'environment')
    }
    Invoke-Checked docker @('build', '--target', 'engine', '-t', 'rmsw-coastal-base', './code')
    @'
FROM rmsw-coastal-base
RUN python -m pip install --no-cache-dir "/lab/code[coastal-prep]"
RUN apt-get update && apt-get install -y --no-install-recommends libexpat1 && rm -rf /var/lib/apt/lists/*
RUN python -c "import rasterio, pyproj, scipy.ndimage, scipy.sparse.csgraph, shapely"
'@ | docker build -t $image -f - ./code
    if ($LASTEXITCODE -ne 0) { throw "Build coastal-prep fallita" }
    $common = @('run', '--rm', '--mount', "type=bind,source=$repo,target=/repo,readonly",
        '--mount', "type=bind,source=$run,target=/run75", '--workdir', '/repo/code/simulator',
        '--env', 'PYTHONPATH=/repo/code/simulator', '--env', 'PYTHONDONTWRITEBYTECODE=1',
        '--env', 'OPENBLAS_NUM_THREADS=1', '--env', 'USV_COASTAL_DATA=/run75/data',
        $image, 'python', '-u')
    if (!(Test-Path (Join-Path $run 'maps.ready'))) {
        Invoke-Checked docker ($common + @('scripts/prepare_coastal_inputs.py',
            'results/lab/coastal-inputs-20261201', '--all-eligible', '--stage', 'maps', '--output', '/run75/data'))
        New-Item -ItemType File -Force (Join-Path $run 'maps.ready') | Out-Null
    }
    Invoke-Checked $cache @('-u', (Join-Path $PSScriptRoot 'prepare_all_days_waves.py'),
        '--lab', $lab, '--output', $run, '--workers', $Workers)
    Invoke-Checked docker ($common + @('scripts/run_coastal_all_days.py', '--root', '/run75', '--workers', $Workers))
    Write-Host "Analisi completata. Risultati: $run\campaign\report.json"
} finally {
    Pop-Location
    $owner.Dispose()
}
