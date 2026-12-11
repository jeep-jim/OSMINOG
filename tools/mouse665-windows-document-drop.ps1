[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$File,
  [Parameter(Mandatory=$true)][int]$TargetPid,
  [Parameter(Mandatory=$true)][string]$TargetExecutable,
  [Parameter(Mandatory=$true)][long]$TargetHwnd,
  [Parameter(Mandatory=$true)][int]$TargetX,
  [Parameter(Mandatory=$true)][int]$TargetY,
  [Parameter(Mandatory=$true)][long]$DeadlineUnixMs
)
# Owned installed acceptance only. Shell32 selects a real Explorer file;
# UI Automation observes its rectangle. User32 performs one ordinary drag.
# https://learn.microsoft.com/windows/win32/api/shlobj_core/nf-shlobj_core-shopenfolderandselectitems
# https://learn.microsoft.com/windows/win32/shell/shellfolderview-selecteditems
# https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-sendinput
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
function Require($Value, [string]$Message) { if (-not $Value) { throw $Message } }
function SamePath([string]$A,[string]$B) { return [string]::Equals([IO.Path]::GetFullPath($A),[IO.Path]::GetFullPath($B),[StringComparison]::OrdinalIgnoreCase) }
function Fixture-Sha256([string]$Path) {
  $sha=[Security.Cryptography.SHA256]::Create()
  try {
    $stream=[IO.File]::OpenRead($Path)
    try { return [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','').ToLowerInvariant() }
    finally { $stream.Dispose() }
  } finally { $sha.Dispose() }
}
function Remaining-Milliseconds { return $driverLimit-$driverClock.ElapsedMilliseconds }
function Wait-Observed([scriptblock]$Read,[string]$Label,[int]$Milliseconds=12000,[int]$Reserve=6000) {
  $available=(Remaining-Milliseconds)-$Reserve
  Require ($available -gt 0) ('No safe remaining observation budget: '+$Label)
  $end=$driverClock.ElapsedMilliseconds+[Math]::Min([long]$Milliseconds,[long]$available)
  do { $value=& $Read; if ($value) { return $value }; Start-Sleep -Milliseconds 40 } while ($driverClock.ElapsedMilliseconds -lt $end)
  throw ('Explorer observation timeout: '+$Label)
}
function Box($R) { return @{x=[double]$R.X;y=[double]$R.Y;width=[double]$R.Width;height=[double]$R.Height} }
function Inside($R,[double]$X,[double]$Y) { return $X -ge $R.X -and $Y -ge $R.Y -and $X -lt $R.X+$R.Width -and $Y -lt $R.Y+$R.Height }

$driverClock=[Diagnostics.Stopwatch]::StartNew()
$driverLimit=$DeadlineUnixMs-[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$receipt=[ordered]@{schema=1;fixtureOnly=$true;source='Windows Explorer';coordinateSpace='physical-screen-pixels';ok=$false;startedAt=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds();deadlineUnixMs=$DeadlineUnixMs}
$ownedExplorer=[IntPtr]::Zero;$oldDpi=[IntPtr]::Zero;$down=$false;$shell=$null;$exitCode=1
try {
  Require ($driverLimit -gt 6000 -and $driverLimit -le 30000) 'One bounded driver deadline with a reserved release/cleanup interval is required'
  Require ($env:CI -eq 'true' -and [Environment]::OSVersion.Platform -eq 'Win32NT') 'Windows CI is required'
  Require ($env:MOUSE_TEST_PROFILE -match '^[A-Za-z]:\\' -and $env:MOUSE_664_WINDOWS_CONFIG -match '^[A-Za-z]:\\') 'Owned absolute profile/config required'
  Require ([Threading.Thread]::CurrentThread.GetApartmentState() -eq 'STA') 'Explorer requires the ordinary STA COM apartment'
  $config=Get-Content -LiteralPath $env:MOUSE_664_WINDOWS_CONFIG -Raw -Encoding UTF8 | ConvertFrom-Json
  Require ($config.schema -eq 1 -and $config.version -eq '6.0.65' -and $config.fixtureOnly -eq $true -and (SamePath $config.profile $env:MOUSE_TEST_PROFILE)) 'Owned documents config differs'
  $ownedProfile=[IO.Path]::GetFullPath($config.profile).TrimEnd('\');$filePath=[IO.Path]::GetFullPath($File)
  Require ($filePath.StartsWith($ownedProfile+'\DropFiles-',[StringComparison]::OrdinalIgnoreCase)) 'Only isolated owned drop fixtures are allowed'
  $item=Get-Item -LiteralPath $filePath -Force
  Require ($item -is [IO.FileInfo] -and $item.Length -gt 0 -and $item.Length -le 33554432) 'Bounded ordinary fixture required'
  Require (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0) 'Linked fixture paths are refused'
  # FileInfo.Directory and DirectoryInfo.Parent return plain .NET directories.
  $ancestor=$item.Directory
  while ($ancestor -and $ancestor.FullName.Length -ge $ownedProfile.Length) {
    Require (($ancestor.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0) 'Linked fixture paths are refused'
    if (SamePath $ancestor.FullName $ownedProfile) { break }
    $ancestor=$ancestor.Parent
  }
  Require ($ancestor -and (SamePath $ancestor.FullName $ownedProfile)) 'Fixture escaped the owned profile'
  $items=@(Get-ChildItem -LiteralPath $item.DirectoryName -Force)
  Require ($items.Count -eq 1 -and (SamePath $items[0].FullName $filePath)) 'Explorer folder must contain exactly the selected fixture'
  $fileHash=Fixture-Sha256 $filePath
  $receipt.file=@{path=$filePath;name=$item.Name;size=[long]$item.Length;sha256=$fileHash;folder=$item.DirectoryName;folderItems=1}
  Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,WindowsBase
  Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class Mouse65ExplorerInput {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left,Top,Right,Bottom; public int X {get{return Left;}} public int Y {get{return Top;}} public int Width {get{return Right-Left;}} public int Height {get{return Bottom-Top;}} }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int x,y; public POINT(int a,int b){x=a;y=b;} }
  [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int cbSize; public RECT monitor,work; public uint flags; }
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx,dy; public uint mouseData,dwFlags,time; public UIntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSEINPUT mouse; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public UNION data; }
  [DllImport("shell32.dll",CharSet=CharSet.Unicode)] static extern int SHParseDisplayName(string name,IntPtr bind,out IntPtr pidl,uint attrs,out uint outAttrs);
  [DllImport("shell32.dll")] static extern int SHOpenFolderAndSelectItems(IntPtr pidl,uint count,IntPtr children,uint flags);
  [DllImport("ole32.dll")] static extern void CoTaskMemFree(IntPtr memory);
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out RECT bounds);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd,uint flags);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr monitor,ref MONITORINFO info);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int width,int height,uint flags);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT point);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x,int y);
  [DllImport("user32.dll")] static extern bool GetPhysicalCursorPos(out POINT point);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll",SetLastError=true)] static extern uint SendInput(uint count,INPUT[] input,int size);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hwnd,uint message,IntPtr w,IntPtr l);
  [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool QueryFullProcessImageName(IntPtr process,uint flags,StringBuilder path,ref uint size);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr value);
  public static int Moves=0,Downs=0,Ups=0;
  public static uint Pid(IntPtr hwnd){uint pid; if(GetWindowThreadProcessId(hwnd,out pid)==0||pid==0)throw new Exception("Unobserved native window PID");return pid;}
  public static string Executable(uint pid){IntPtr process=OpenProcess(0x1000,false,pid);if(process==IntPtr.Zero)throw new Exception("Cannot inspect actual process executable");try{uint size=32768;StringBuilder value=new StringBuilder((int)size);if(!QueryFullProcessImageName(process,0,value,ref size))throw new Exception("Cannot read actual process executable");return value.ToString();}finally{CloseHandle(process);}}
  public static RECT Bounds(IntPtr hwnd){RECT value;if(!GetWindowRect(hwnd,out value)||value.Width<=0||value.Height<=0)throw new Exception("No actual native bounds");return value;}
  public static RECT Work(IntPtr hwnd){MONITORINFO value=new MONITORINFO();value.cbSize=Marshal.SizeOf(typeof(MONITORINFO));if(!GetMonitorInfo(MonitorFromWindow(hwnd,2),ref value))throw new Exception("No actual monitor work area");return value.work;}
  public static long RootAt(int x,int y){return GetAncestor(WindowFromPoint(new POINT(x,y)),2).ToInt64();}
  public static POINT Pointer(){POINT point;if(!GetPhysicalCursorPos(out point))throw new Exception("Cannot observe physical cursor");return point;}
  public static void Move(int x,int y){if(!SetCursorPos(x,y))throw new Exception("Native cursor movement failed");POINT actual=Pointer();if(actual.x!=x||actual.y!=y)throw new Exception("Native cursor did not reach its point");Moves++;}
  public static void Button(bool down){INPUT value=new INPUT();value.type=0;value.data.mouse.dwFlags=down?2u:4u;if(SendInput(1,new INPUT[]{value},Marshal.SizeOf(typeof(INPUT)))!=1)throw new Exception("Native mouse event was not posted");if(down)Downs++;else Ups++;}
  public static void Select(string file){IntPtr pidl;uint attrs;int result=SHParseDisplayName(file,IntPtr.Zero,out pidl,0,out attrs);Marshal.ThrowExceptionForHR(result);try{Marshal.ThrowExceptionForHR(SHOpenFolderAndSelectItems(pidl,0,IntPtr.Zero,0));}finally{CoTaskMemFree(pidl);}}
}
'@
  $oldDpi=[Mouse65ExplorerInput]::SetThreadDpiAwarenessContext([IntPtr](-4))
  Require ($oldDpi -ne [IntPtr]::Zero) 'Physical per-monitor coordinate context unavailable'
  $target=[IntPtr]$TargetHwnd
  Require ([Mouse65ExplorerInput]::IsWindow($target) -and [Mouse65ExplorerInput]::IsWindowVisible($target) -and -not [Mouse65ExplorerInput]::IsIconic($target)) 'Target must be the real visible installed Mouse window'
  Require ([Mouse65ExplorerInput]::Pid($target) -eq $TargetPid -and (SamePath ([Mouse65ExplorerInput]::Executable($TargetPid)) $TargetExecutable)) 'Target window/process identity differs'
  $targetBounds=[Mouse65ExplorerInput]::Bounds($target);$work=[Mouse65ExplorerInput]::Work($target)
  Require ($work.Width -ge 1072 -and $work.Height -ge 600 -and (Inside $targetBounds $TargetX $TargetY)) 'Unusable native work area or outside target point'
  Require ([Mouse65ExplorerInput]::RootAt($TargetX,$TargetY) -eq $TargetHwnd) 'Target point is not visibly owned by Mouse'
  $receipt.target=@{pid=$TargetPid;hwnd=$TargetHwnd;executable=[Mouse65ExplorerInput]::Executable($TargetPid);bounds=(Box $targetBounds);workArea=(Box $work);x=$TargetX;y=$TargetY}
  $shell=New-Object -ComObject Shell.Application
  $existing=@($shell.Windows() | ForEach-Object { [long]$_.HWND })
  [Mouse65ExplorerInput]::Select($filePath)
  # Folder navigation and selection complete separately. Never act on a
  # pre-existing view or mistake the Shell32 return value for a selection.
  $selectionEnd=$driverClock.ElapsedMilliseconds+12000
  $receipt.selection=[ordered]@{folderSeen=$false;requestIssued=$false;confirmed=$false}
  $explorer=Wait-Observed {
    foreach ($window in @($shell.Windows())) {
      try {
        $hwndValue=[long]$window.HWND
        if ($hwndValue -eq 0 -or $existing -contains $hwndValue -or $window.Busy) { continue }
        $folder=$window.Document.Folder
        if (-not (SamePath ([string]$folder.Self.Path) $item.DirectoryName)) { continue }
        $receipt.selection.folderSeen=$true
        $entry=$folder.ParseName($item.Name)
        if ($null -ne $entry -and (SamePath ([string]$entry.Path) $filePath)) { return $window }
      } catch { $receipt.selection.lastHResult=$_.Exception.HResult }
    }
    return $null
  } 'new Explorer view of the owned folder and file'
  $handle=[IntPtr]([long]$explorer.HWND)
  Require ($existing -notcontains $handle.ToInt64()) 'Refusing to move or close a pre-existing Explorer window'
  $explorerPid=[Mouse65ExplorerInput]::Pid($handle);$explorerPath=[Mouse65ExplorerInput]::Executable($explorerPid)
  $expectedExplorer=Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::Windows)) 'explorer.exe'
  Require ((SamePath $explorerPath $expectedExplorer) -and $explorerPid -ne $TargetPid) 'Selected folder is not the actual system Explorer process'
  $ownedExplorer=$handle
  $view=$explorer.Document
  Require (SamePath ([string]$view.Folder.Self.Path) $item.DirectoryName) 'Explorer navigated away from the fixture'
  $entry=$view.Folder.ParseName($item.Name)
  Require ($null -ne $entry -and (SamePath ([string]$entry.Path) $filePath)) 'Explorer item is not the owned file'
  $initial=$view.SelectedItems()
  Require ($null -ne $initial -and ($initial.Count -eq 0 -or ($initial.Count -eq 1 -and (SamePath ([string]$initial.Item(0).Path) $filePath)))) 'Unexpected initial Explorer selection'
  if ($initial.Count -eq 0) {
    # Select, ensure visible and focus. No synthetic drop or second drag.
    $receipt.selection.requestIssued=$true
    $null=$view.SelectItem($entry,25)
  }
  $selectionBudget=$selectionEnd-$driverClock.ElapsedMilliseconds
  Require ($selectionBudget -gt 0) 'Explorer selection observation budget expired'
  $null=Wait-Observed {
    if ([long]$explorer.HWND -ne $handle.ToInt64() -or -not (SamePath ([string]$explorer.Document.Folder.Self.Path) $item.DirectoryName)) { return $false }
    $selected=$explorer.Document.SelectedItems()
    return ($selected.Count -eq 1 -and (SamePath ([string]$selected.Item(0).Path) $filePath))
  } 'one selected owned file' $selectionBudget
  $receipt.selection.confirmed=$true
  $width=[Math]::Min(560,[int][Math]::Floor($work.Width*0.45));$height=[Math]::Min(760,$work.Height)
  $left=if($TargetX -ge $work.X+$work.Width/2){$work.X}else{$work.X+$work.Width-$width}
  Require ([Mouse65ExplorerInput]::SetWindowPos($handle,[IntPtr]::Zero,[int]$left,$work.Y,[int]$width,[int]$height,0x0044)) 'Cannot position owned Explorer'
  Require ([Mouse65ExplorerInput]::SetForegroundWindow($handle)) 'Explorer foreground request was refused'
  $null=Wait-Observed { [Mouse65ExplorerInput]::GetForegroundWindow() -eq $handle } 'actual Explorer foreground'
  Require ([Mouse65ExplorerInput]::RootAt($TargetX,$TargetY) -eq $TargetHwnd) 'Explorer covers the drop target'
  $element=Wait-Observed {
    $root=[System.Windows.Automation.AutomationElement]::FromHandle($handle)
    $condition=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.SelectionItemPattern]::IsSelectedProperty,$true)
    $rows=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,$condition)
    $matchingItems=@()
    foreach ($candidate in $rows) {
      $current=$candidate.Current
      if ($current.ControlType -ne [System.Windows.Automation.ControlType]::ListItem -and $current.ControlType -ne [System.Windows.Automation.ControlType]::DataItem) { continue }
      if ($current.ProcessId -eq $explorerPid -and -not $current.IsOffscreen -and $current.IsEnabled -and $current.BoundingRectangle.Width -gt 0 -and $current.BoundingRectangle.Height -gt 0 -and ($current.Name -eq $item.Name -or $current.Name -eq [IO.Path]::GetFileNameWithoutExtension($item.Name))) { $matchingItems+=,$candidate }
    }
    if ($matchingItems.Count -eq 1) { return $matchingItems[0] };return $null
  } 'selected native Explorer file rectangle'
  $selected=$explorer.Document.SelectedItems()
  Require ([long]$explorer.HWND -eq $handle.ToInt64() -and [Mouse65ExplorerInput]::Pid($handle) -eq $explorerPid -and (SamePath ([string]$explorer.Document.Folder.Self.Path) $item.DirectoryName)) 'Explorer view changed before input'
  Require ($selected.Count -eq 1 -and (SamePath ([string]$selected.Item(0).Path) $filePath)) 'Explorer selection changed before input'
  $bounds=$element.Current.BoundingRectangle;$windowBounds=[Mouse65ExplorerInput]::Bounds($handle)
  $fromX=[int][Math]::Floor($bounds.X+$bounds.Width/2);$fromY=[int][Math]::Floor($bounds.Y+$bounds.Height/2)
  Require ((Inside $windowBounds $fromX $fromY) -and [Mouse65ExplorerInput]::RootAt($fromX,$fromY) -eq $handle.ToInt64()) 'Selected file point is not visibly owned by Explorer'
  Require ([Math]::Abs($TargetX-$fromX)+[Math]::Abs($TargetY-$fromY) -ge 32) 'A real cross-window drag is required'
  $receipt.explorer=@{pid=[int]$explorerPid;hwnd=$handle.ToInt64();executable=$explorerPath;newWindow=$true;selectedCount=1;selectedPath=[string]$selected.Item(0).Path;folder=[string]$explorer.Document.Folder.Self.Path;bounds=(Box $windowBounds);item=@{name=$element.Current.Name;processId=$element.Current.ProcessId;offscreen=$element.Current.IsOffscreen;enabled=$element.Current.IsEnabled;controlType=$element.Current.ControlType.ProgrammaticName;bounds=(Box $bounds)}}
  Require (([Mouse65ExplorerInput]::GetAsyncKeyState(1) -band 0x8000) -eq 0) 'A mouse button was already held before the owned drag'
  $beforeInputRemaining=Remaining-Milliseconds
  Require ($beforeInputRemaining -gt 6000) 'Insufficient time remains to release and clean up the single native drag'
  [Mouse65ExplorerInput]::Move($fromX,$fromY)
  $receipt.input=[ordered]@{backend='User32';gesture='one Explorer OLE drag';from=@{x=$fromX;y=$fromY};to=@{x=$TargetX;y=$TargetY};targetBefore=[Mouse65ExplorerInput]::RootAt($TargetX,$TargetY);startedAt=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds();beforeInputRemaining=$beforeInputRemaining;path=@()}
  [Mouse65ExplorerInput]::Button($true);$down=$true
  for($step=1;$step -le 32;$step++) {
    $x=[int][Math]::Round($fromX+($TargetX-$fromX)*$step/32);$y=[int][Math]::Round($fromY+($TargetY-$fromY)*$step/32)
    [Mouse65ExplorerInput]::Move($x,$y);$receipt.input.path+=,@{x=$x;y=$y};Start-Sleep -Milliseconds 25
  }
  $receipt.input.targetBeforeRelease=[Mouse65ExplorerInput]::RootAt($TargetX,$TargetY)
  Require ($receipt.input.targetBeforeRelease -eq $TargetHwnd) 'Target changed during the owned drag'
  [Mouse65ExplorerInput]::Button($false);$down=$false
  $null=Wait-Observed { ([Mouse65ExplorerInput]::GetAsyncKeyState(1) -band 0x8000) -eq 0 } 'actual mouse release' 2000 2500
  $pointer=[Mouse65ExplorerInput]::Pointer()
  $receipt.input.finishedAt=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $receipt.input.pointer=@{x=$pointer.x;y=$pointer.y};$receipt.input.mouseDowns=[Mouse65ExplorerInput]::Downs;$receipt.input.mouseUps=[Mouse65ExplorerInput]::Ups;$receipt.input.pointerMoves=[Mouse65ExplorerInput]::Moves;$receipt.input.posted=[Mouse65ExplorerInput]::Downs+[Mouse65ExplorerInput]::Ups;$receipt.input.mouseReleased=$true
  Require ($pointer.x -eq $TargetX -and $pointer.y -eq $TargetY -and (Fixture-Sha256 $filePath) -ceq $fileHash -and (Get-Item -LiteralPath $filePath).Length -eq $item.Length) 'Drop pointer or original file changed'
  $receipt.originalUnchanged=$true;$receipt.ok=$true;$exitCode=0
} catch {
  $receipt.error=@{name=$_.Exception.GetType().FullName;message=$_.Exception.Message;position=$_.InvocationInfo.PositionMessage}
  $receipt.ok=$false
} finally {
  if ($down) { try { [Mouse65ExplorerInput]::Button($false);$receipt.emergencyRelease=$true } catch { $receipt.releaseError=$_.Exception.Message };$receipt.ok=$false;$exitCode=1 }
  if ($ownedExplorer -ne [IntPtr]::Zero) {
    try {
      Require ([Mouse65ExplorerInput]::PostMessage($ownedExplorer,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)) 'Cannot close only the newly opened owned Explorer window'
      $null=Wait-Observed { -not [Mouse65ExplorerInput]::IsWindow($ownedExplorer) } 'owned Explorer closed' 2000 0
      $receipt.ownedExplorerClosed=$true
    } catch { $receipt.cleanupError=$_.Exception.Message;$receipt.ok=$false;$exitCode=1 }
  }
  if ($oldDpi -ne [IntPtr]::Zero) { $null=[Mouse65ExplorerInput]::SetThreadDpiAwarenessContext($oldDpi) }
  $receipt.finishedAt=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $receipt | ConvertTo-Json -Depth 12 -Compress
}
exit $exitCode
