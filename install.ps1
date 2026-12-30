# Installs the latest VSCodium with Projects on Windows, for the current user:
#   irm https://raw.githubusercontent.com/Pramodhsurya/vscodium/master/install.ps1 | iex

& {
  $ErrorActionPreference = 'Stop'
  # the progress bar makes downloads many times slower in Windows PowerShell
  $ProgressPreference = 'SilentlyContinue'

  $base = if ($env:VSCODIUM_DOWNLOAD_URL) { $env:VSCODIUM_DOWNLOAD_URL } else { 'https://github.com/Pramodhsurya/vscodium/releases/latest/download' }
  $cpu = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
  $arch = switch ($cpu) { 'AMD64' { 'x64' } 'ARM64' { 'arm64' } default { throw "Windows on $cpu is not supported." } }

  if (Get-Process -Name VSCodium -ErrorAction SilentlyContinue) {
    throw 'VSCodium is open. Close it, then run this again.'
  }

  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

  $file = "VSCodium-windows-$arch.exe"
  $work = Join-Path ([IO.Path]::GetTempPath()) ('vscodium-' + [Guid]::NewGuid())
  New-Item -ItemType Directory -Path $work | Out-Null

  try {
    $setup = Join-Path $work $file
    Write-Host "Downloading $file..."
    Invoke-WebRequest -UseBasicParsing -Uri "$base/$file" -OutFile $setup
    Invoke-WebRequest -UseBasicParsing -Uri "$base/$file.sha256" -OutFile "$setup.sha256"

    $expected = ((Get-Content -Raw "$setup.sha256").Trim() -split '\s+')[0]
    $actual = (Get-FileHash -Algorithm SHA256 $setup).Hash
    if ($expected -ne $actual) { throw 'The download is damaged: its checksum does not match.' }

    Write-Host 'Installing...'
    $run = Start-Process -FilePath $setup -ArgumentList '/VERYSILENT', '/NORESTART', '/MERGETASKS=!runcode' -Wait -PassThru
    if ($run.ExitCode -ne 0) { throw "The installer stopped with code $($run.ExitCode)." }

    Write-Host 'Installed VSCodium. Open it from the Start menu.'
  }
  finally {
    Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
  }
}
