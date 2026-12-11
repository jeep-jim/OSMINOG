# Diagnostics only. Run in an STA on a disposable Windows Actions desktop.
param([string]$SourceRoot = (Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:CI -ne 'true' -or
    [Threading.Thread]::CurrentThread.GetApartmentState() -ne 'STA') { throw 'Requires Windows Actions and STA' }

# Exact LF checkout of 3787e33ed96e0ab4d77c3637ecffda8c37b21d92.
$driver = (Resolve-Path -LiteralPath (Join-Path $SourceRoot 'tools\mouse665-windows-document-drop.ps1')).Path
$fixtures = (Resolve-Path -LiteralPath (Join-Path $SourceRoot 'desktop\mouse-document-fixtures.cjs')).Path
if ((Get-FileHash -LiteralPath $driver).Hash -ne 'f22c12df041d20527d1781d608e9bf5a9f30453ad4a0dd3e75127340090bae15' -or
    (Get-FileHash -LiteralPath $fixtures).Hash -ne '20f6bb05fe34d908586f699468f5cb3c029b1b6931cb4a16c2716fa1520b7524') { throw 'Probe input bytes differ' }

Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$root = (New-Item -ItemType Directory -Path (Join-Path $env:RUNNER_TEMP ('drop-probe-' + [Guid]::NewGuid().ToString('N')))).FullName
$form = $child = $null
try {
    $ownedProfile = Join-Path $root 'Profile'
    $config = Join-Path $root 'documents-fixture.json'
    @{schema=1; version='6.0.65'; fixtureOnly=$true; profile=$ownedProfile} | ConvertTo-Json | Set-Content -LiteralPath $config -Encoding UTF8
    $stage = Join-Path $root 'fixtures'
    $digest = & node -e 'require(process.argv[1]).createFixtures(process.argv[2]).then(x=>console.log(x.hashes.pdf))' $fixtures $stage
    if ($LASTEXITCODE -ne 0 -or $digest -notmatch '^[0-9a-f]{64}$') { throw 'Fixture generation failed' }
    $pdf = Join-Path $ownedProfile 'DropFiles-probe\DropFiles-probe-01\Mouse625-original.pdf'
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($pdf))
    [IO.File]::Move((Join-Path $stage 'Mouse625-original.pdf'), $pdf)

    $observed = @{drops=0; paths=@()}
    $area = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea
    $form = [Windows.Forms.Form]::new()
    $form.Text = 'Mouse Explorer diagnostic target'
    $form.StartPosition = 'Manual'
    $form.SetBounds(($area.Right - 460), ($area.Top + 70), 420, 320)
    $form.AllowDrop = $true
    $form.add_DragEnter({ param($sender,$e)
        if ($e.Data.GetDataPresent([Windows.Forms.DataFormats]::FileDrop)) { $e.Effect = [Windows.Forms.DragDropEffects]::Copy }
    })
    $form.add_DragDrop({ param($sender,$e)
        $observed.drops++
        $observed.paths = @($e.Data.GetData([Windows.Forms.DataFormats]::FileDrop))
        $e.Effect = [Windows.Forms.DragDropEffects]::Copy
    })
    $form.Show()
    $form.Activate()
    [Windows.Forms.Application]::DoEvents()
    $point = $form.PointToScreen([Drawing.Point]::new(160,120))
    $info = [Diagnostics.ProcessStartInfo]::new()
    $info.FileName = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $info.WorkingDirectory = $root
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.StandardOutputEncoding = [Text.Encoding]::UTF8
    $info.EnvironmentVariables['MOUSE_TEST_PROFILE'] = $ownedProfile
    $info.EnvironmentVariables['MOUSE_664_WINDOWS_CONFIG'] = $config
    $deadline = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + 30000
    $info.Arguments = '-NoLogo -NoProfile -NonInteractive -STA -File "{0}" -File "{1}" -TargetPid {2} -TargetExecutable "{3}" -TargetHwnd {4} -TargetX {5} -TargetY {6} -DeadlineUnixMs {7}' -f $driver,$pdf,$PID,(Get-Process -Id $PID).Path,$form.Handle.ToInt64(),$point.X,$point.Y,$deadline
    $child = [Diagnostics.Process]::Start($info)
    $line = $child.StandardOutput.ReadToEndAsync()
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while (-not $child.HasExited) {
        [Windows.Forms.Application]::DoEvents()
        if ($timer.ElapsedMilliseconds -gt 35000) { throw 'Explorer driver timed out' }
        Start-Sleep -Milliseconds 10
    }
    [Windows.Forms.Application]::DoEvents()
    $raw = $line.GetAwaiter().GetResult()
    Write-Output ('MOUSE65_EXPLORER_DIAGNOSTIC ' + $raw.Trim())
    $result = $raw | ConvertFrom-Json
    if ($child.ExitCode -ne 0 -or -not $result.ok -or -not $result.selection.confirmed -or
        -not $result.ownedExplorerClosed -or -not $result.input.mouseReleased -or
        $result.input.mouseDowns -ne 1 -or $result.input.mouseUps -ne 1 -or
        $observed.drops -ne 1 -or $observed.paths.Count -ne 1 -or $observed.paths[0] -ne $pdf -or
        $result.file.sha256 -ne $digest -or (Get-FileHash -LiteralPath $pdf).Hash -ne $digest) { throw 'Expected exactly one Explorer drop of the owned PDF' }
    Write-Output 'MOUSE65_DIAGNOSTIC_ONLY WinForms received one unchanged PDF'
} finally {
    if ($child) {
        if (-not $child.HasExited) { $child.Kill(); [void]$child.WaitForExit(3000) }
        $child.Dispose()
    }
    if ($form) { $form.Dispose() }
    Remove-Item -LiteralPath $root -Recurse -Force
}
