# Lumen Home launcher for Windows (started by "Start Lumen.bat").
# Uses a private Node.js in .runtime\ (downloaded and checksum-verified on first run) or a system Node meeting the
# toolchain's floor, then hands over to scripts\launch.mjs, which installs, builds, starts and opens the browser.
param(
  # `powershell -File bootstrap.ps1 -SelfTest` checks the version comparison in isolation (no Node exec, no network).
  [switch]$SelfTest,
  # Everything else (--no-open, --port N, ...) passes straight through to scripts\launch.mjs.
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$LaunchArgs
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'  # the progress bar makes Invoke-WebRequest very slow

$NodeVersion = 'v24.21.0'
# vite/rolldown need `^20.19 || >=22.12`; openai needs `>=22`. A system Node has to clear both, so >=22.12.
$MinMajor = 22
$MinMinor = 12
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$Runtime = Join-Path $Root '.runtime'
$LocalNode = Join-Path $Runtime 'node\node.exe'

# Pure major.minor comparison against the floor above; no I/O, so -SelfTest can exercise it directly.
function Test-VersionMeetsFloor([int]$Major, [int]$Minor) {
  if ($Major -gt $MinMajor) { return $true }
  return ($Major -eq $MinMajor) -and ($Minor -ge $MinMinor)
}

function Invoke-SelfTest {
  $failed = $false
  foreach ($case in @(@(20, 11, $false), @(22, 4, $false), @(22, 12, $true), @(24, 15, $true))) {
    $major, $minor, $expect = $case
    $got = Test-VersionMeetsFloor -Major $major -Minor $minor
    if ($got -eq $expect) { $label = 'ok' } else { $label = 'FAIL'; $failed = $true }
    $want = if ($expect) { 'accepted' } else { 'rejected' }
    Write-Host "  $label  $major.$minor -> expected $want"
  }
  if ($failed) { Write-Host 'self-test FAILED'; exit 1 } else { Write-Host 'self-test passed'; exit 0 }
}

if ($SelfTest) { Invoke-SelfTest }

function Test-Node([string]$Bin) {
  if (-not $Bin -or -not (Test-Path -LiteralPath $Bin)) { return $false }
  try {
    $verStr = & $Bin -p "process.versions.node" 2>$null
    $parts = $verStr -split '\.'
    if ($parts.Length -lt 2) { return $false }
    return Test-VersionMeetsFloor -Major ([int]$parts[0]) -Minor ([int]$parts[1])
  } catch {
    return $false
  }
}

function Install-Node {
  $isArm = ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') -or ($env:PROCESSOR_ARCHITEW6432 -eq 'ARM64')
  $arch = if ($isArm) { 'arm64' } else { 'x64' }
  $name = "node-$NodeVersion-win-$arch"
  $base = "https://nodejs.org/dist/$NodeVersion"
  Write-Host "Lumen Home needs Node.js. Downloading a private copy ($NodeVersion, win-$arch) into .runtime\ ..."
  New-Item -ItemType Directory -Force -Path $Runtime | Out-Null
  $tmp = Join-Path $Runtime ('download-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    $sums = Join-Path $tmp 'SHASUMS256.txt'
    $zip = Join-Path $tmp "$name.zip"
    Invoke-WebRequest -UseBasicParsing -Uri "$base/SHASUMS256.txt" -OutFile $sums
    Invoke-WebRequest -UseBasicParsing -Uri "$base/$name.zip" -OutFile $zip
    $line = Select-String -LiteralPath $sums -Pattern ('\s' + [regex]::Escape("$name.zip") + '$') | Select-Object -First 1
    if (-not $line) { throw 'the checksum list has no entry for this download' }
    $expected = ($line.Line -split '\s+')[0].ToLower()
    $actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $zip).Hash.ToLower()
    if ($expected -ne $actual) { throw 'the Node.js download did not pass its checksum check' }
    Write-Host "Checksum verified (sha256 $actual)."
    if (Get-Command tar -ErrorAction SilentlyContinue) {
      tar -xf $zip -C $tmp
      if ($LASTEXITCODE -ne 0) { throw 'could not unpack Node.js' }
    } else {
      Expand-Archive -LiteralPath $zip -DestinationPath $tmp -Force
    }
    $dest = Join-Path $Runtime 'node'
    if (Test-Path -LiteralPath $dest) { Remove-Item -Recurse -Force -LiteralPath $dest }
    Move-Item -LiteralPath (Join-Path $tmp $name) -Destination $dest
  } finally {
    Remove-Item -Recurse -Force -LiteralPath $tmp -ErrorAction SilentlyContinue
  }
}

try {
  $node = $null
  if (Test-Node $LocalNode) {
    $node = $LocalNode
  } else {
    $cmd = Get-Command node -ErrorAction SilentlyContinue
    if ($cmd -and (Test-Node $cmd.Source)) { $node = $cmd.Source }
  }
  if (-not $node) {
    Install-Node
    if (-not (Test-Node $LocalNode)) { throw 'Node.js could not be set up. Delete the .runtime folder and try again.' }
    $node = $LocalNode
  }
  Write-Host "Using Node.js $(& $node -v) ($node)"
  $env:Path = (Split-Path -Parent $node) + ';' + $env:Path
  & $node (Join-Path $Root 'scripts\launch.mjs') @LaunchArgs
  exit $LASTEXITCODE
} catch {
  Write-Host ''
  Write-Host "Lumen Home could not start: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host 'Check the internet connection (needed on the first run only), then double-click "Start Lumen.bat" again.'
  exit 1
}
