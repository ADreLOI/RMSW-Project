param(
    [ValidateSet('Dashboard','Test','Smoke','Full','CoastalPilot')][string]$Action = 'Dashboard',
    [switch]$Setup,
    [ValidateRange(1024,65535)][int]$Port = 8768,
    [ValidateRange(1,8)][int]$Workers = 2
)
$ErrorActionPreference = 'Stop'
$simulationPath = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$venvPython = Join-Path $simulationPath '.venv/Scripts/python.exe'
if ($Setup) {
    if (-not (Test-Path -LiteralPath $venvPython)) {
        & python -m venv (Join-Path $simulationPath '.venv')
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the local Python environment.' }
    }
    & $venvPython -m pip install -e (Split-Path $simulationPath)
    if ($LASTEXITCODE -ne 0) { throw 'Package installation failed.' }
}
$labPython = if (Test-Path -LiteralPath $venvPython) { $venvPython } else { 'python' }
$previousPythonPath = $env:PYTHONPATH
$env:PYTHONPATH = $simulationPath + [IO.Path]::PathSeparator + (Split-Path $simulationPath) + [IO.Path]::PathSeparator + $previousPythonPath
Push-Location -LiteralPath $simulationPath
try {
    & $labPython -c 'import numpy, matplotlib, psutil'
    if ($LASTEXITCODE -ne 0) { throw 'Dependencies are missing. Run this script again with -Setup.' }
    switch ($Action) {
        'Dashboard' { & $labPython -m usv_sim.dashboard --port $Port }
        'Test' { & $labPython -m unittest discover -s tests -v }
        'Smoke' { & $labPython -m usv_sim.workflow --preset smoke }
        'Full' { & $labPython -m usv_sim.workflow --preset full --workers $Workers }
        'CoastalPilot' { & $labPython -m usv_sim.coastal --site the-narrows --policy S1 --link ideal }
    }
    if ($LASTEXITCODE -ne 0) { throw "Lab command failed with exit code $LASTEXITCODE." }
} finally {
    Pop-Location
    $env:PYTHONPATH = $previousPythonPath
}
