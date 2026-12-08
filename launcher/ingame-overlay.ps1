param(
  [string]$WebappUrl = 'http://127.0.0.1:3000',
  [string]$Hotkey = 'F9',
  [double]$Opacity = 0.96,
  [switch]$WatchFifaBorderless = $true,
  [switch]$StartVisible = $false
)

$ErrorActionPreference = 'Stop'

# Validate WebApp URL strictly (http/https only)
$cleanUrl = $WebappUrl.Trim()
if ($cleanUrl -notmatch '^https?://[A-Za-z0-9.\-:]+(/[^\s"''`<>|&;$\\^!]*)?$') {
  throw "Ungueltige WebApp-URL fuer Overlay: $WebappUrl"
}

$clampedOpacity = [Math]::Min(1.0, [Math]::Max(0.5, $Opacity))
$alphaByte = [byte][Math]::Round($clampedOpacity * 255)

$hotkeyMap = @{
  'F1'  = 0x70
  'F2'  = 0x71
  'F3'  = 0x72
  'F4'  = 0x73
  'F5'  = 0x74
  'F6'  = 0x75
  'F7'  = 0x76
  'F8'  = 0x77
  'F9'  = 0x78
  'F10' = 0x79
  'F11' = 0x7A
  'F12' = 0x7B
}
$hotkeyKey = $Hotkey.Trim().ToUpperInvariant()
if (-not $hotkeyMap.ContainsKey($hotkeyKey)) {
  $hotkeyKey = 'F9'
}
$hotkeyVk = [uint32]$hotkeyMap[$hotkeyKey]

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

if (-not ('SuperLeagueOverlayNative' -as [type])) {
  Add-Type -ReferencedAssemblies @('System.Windows.Forms', 'System.Drawing') -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

public static class SuperLeagueOverlayNative {
  public const int GWL_STYLE = -16;
  public const int GWL_EXSTYLE = -20;

  public const int WS_POPUP = unchecked((int)0x80000000);
  public const int WS_CAPTION = 0x00C00000;
  public const int WS_THICKFRAME = 0x00040000;
  public const int WS_MINIMIZEBOX = 0x00020000;
  public const int WS_MAXIMIZEBOX = 0x00010000;
  public const int WS_SYSMENU = 0x00080000;
  public const int WS_BORDER = 0x00800000;
  public const int WS_DLGFRAME = 0x00400000;
  public const int WS_EX_LAYERED = 0x00080000;
  public const int WS_EX_TOPMOST = 0x00000008;
  public const int WS_EX_TOOLWINDOW = 0x00000080;

  public static void ApplyFramelessPopupStyle(IntPtr hwnd) {
    int style = GetWindowLong(hwnd, GWL_STYLE);
    int frameMask = WS_CAPTION | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU | WS_BORDER | WS_DLGFRAME;
    int nextStyle = (style & ~frameMask) | WS_POPUP;
    if (nextStyle != style) {
      SetWindowLong(hwnd, GWL_STYLE, nextStyle);
    }
  }

  public const uint SWP_NOSIZE = 0x0001;
  public const uint SWP_NOMOVE = 0x0002;
  public const uint SWP_NOZORDER = 0x0004;
  public const uint SWP_NOACTIVATE = 0x0010;
  public const uint SWP_FRAMECHANGED = 0x0020;
  public const uint SWP_SHOWWINDOW = 0x0040;

  public const int SW_HIDE = 0;
  public const int SW_SHOW = 5;
  public const int SW_RESTORE = 9;

  public const uint LWA_ALPHA = 0x00000002;
  public const int WM_HOTKEY = 0x0312;

  public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
  public static readonly IntPtr HWND_NOTOPMOST = new IntPtr(-2);

  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool UnregisterHotKey(IntPtr hWnd, int id);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

  [DllImport("user32.dll")]
  public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

  [DllImport("user32.dll")]
  public static extern bool SetForegroundWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();

  [DllImport("user32.dll")]
  public static extern bool IsWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool IsIconic(IntPtr hWnd);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool SetLayeredWindowAttributes(IntPtr hwnd, uint crKey, byte bAlpha, uint dwFlags);

  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

  [DllImport("user32.dll")]
  public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

  [DllImport("kernel32.dll")]
  public static extern uint GetCurrentThreadId();

  [DllImport("user32.dll")]
  public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

  [DllImport("user32.dll")]
  public static extern int GetWindowTextLength(IntPtr hWnd);

  public static IntPtr[] FindTopLevelWindowsForPids(uint[] pids) {
    var pidSet = new HashSet<uint>(pids);
    var results = new List<IntPtr>();
    EnumWindows((hwnd, lParam) => {
      uint pid;
      GetWindowThreadProcessId(hwnd, out pid);
      if (pidSet.Contains(pid)) {
        int len = GetWindowTextLength(hwnd);
        if (len > 0) {
          results.Add(hwnd);
        }
      }
      return true;
    }, IntPtr.Zero);
    return results.ToArray();
  }

  public static void ForceForeground(IntPtr targetHwnd) {
    if (targetHwnd == IntPtr.Zero || !IsWindow(targetHwnd)) return;
    IntPtr fgHwnd = GetForegroundWindow();
    uint fgPid;
    uint fgThread = fgHwnd != IntPtr.Zero ? GetWindowThreadProcessId(fgHwnd, out fgPid) : 0;
    uint curThread = GetCurrentThreadId();
    bool attached = false;
    if (fgThread != 0 && fgThread != curThread) {
      attached = AttachThreadInput(curThread, fgThread, true);
    }
    try {
      ShowWindow(targetHwnd, SW_RESTORE);
      SetForegroundWindow(targetHwnd);
    } finally {
      if (attached) {
        AttachThreadInput(curThread, fgThread, false);
      }
    }
  }
}

public class SuperLeagueHotkeyForm : Form {
  public event EventHandler HotkeyPressed;
  public const int HOTKEY_ID = 0x534C;

  public SuperLeagueHotkeyForm() {
    this.ShowInTaskbar = false;
    this.WindowState = FormWindowState.Minimized;
    this.FormBorderStyle = FormBorderStyle.FixedToolWindow;
    this.Opacity = 0;
    this.Width = 1;
    this.Height = 1;
    this.Text = "Super League Overlay Host";
  }

  protected override void WndProc(ref Message m) {
    if (m.Msg == SuperLeagueOverlayNative.WM_HOTKEY && m.WParam.ToInt32() == HOTKEY_ID) {
      var handler = HotkeyPressed;
      if (handler != null) {
        handler(this, EventArgs.Empty);
      }
    }
    base.WndProc(ref m);
  }
}
"@
}

# Single-instance mutex so multiple launches never collide on F9 hotkey
$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\SuperLeagueInGameOverlay', [ref]$createdNew)
if (-not $createdNew) {
  Write-Output 'Super League In-Game Overlay laeuft bereits.'
  exit 0
}

function Find-OverlayBrowser {
  $localApp = $env:LOCALAPPDATA
  $candidates = @(
    'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
    'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
    'C:\Program Files\Google\Chrome\Application\chrome.exe',
    'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe'
  )
  if ($localApp) {
    $candidates += (Join-Path $localApp 'Microsoft\Edge\Application\msedge.exe')
    $candidates += (Join-Path $localApp 'Google\Chrome\Application\chrome.exe')
  }
  foreach ($candidate in $candidates) {
    if (Test-Path -LiteralPath $candidate) {
      return $candidate
    }
  }
  return $null
}

$script:FullscreenOverlay = $false

function Get-TargetMonitorBounds {
  $fifaHwnd = Get-Fifa16MainWindow
  if ($fifaHwnd -ne [IntPtr]::Zero) {
    try {
      return [System.Windows.Forms.Screen]::FromHandle($fifaHwnd).Bounds
    } catch {}
  }
  return [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
}

function Get-OverlayBounds {
  $screen = Get-TargetMonitorBounds
  if ($script:FullscreenOverlay) {
    return [PSCustomObject]@{ X = $screen.X; Y = $screen.Y; Width = $screen.Width; Height = $screen.Height }
  }
  $w = [int]([Math]::Round($screen.Width * 0.94))
  $h = [int]([Math]::Round($screen.Height * 0.94))
  $x = [int]($screen.X + [Math]::Round(($screen.Width - $w) / 2))
  $y = [int]($screen.Y + [Math]::Round(($screen.Height - $h) / 2))
  return [PSCustomObject]@{ X = $x; Y = $y; Width = $w; Height = $h }
}

function Get-Fifa16MainWindow {
  $procs = Get-Process -Name 'fifa16', 'fifa16_demo' -ErrorAction SilentlyContinue
  foreach ($proc in $procs) {
    if ($proc.MainWindowHandle -ne [IntPtr]::Zero -and [SuperLeagueOverlayNative]::IsWindow($proc.MainWindowHandle)) {
      return $proc.MainWindowHandle
    }
  }
  return [IntPtr]::Zero
}

function Apply-Fifa16BorderlessWindow {
  $fifaHwnd = Get-Fifa16MainWindow
  if ($fifaHwnd -eq [IntPtr]::Zero) { return $false }
  if ([SuperLeagueOverlayNative]::IsIconic($fifaHwnd)) { return $false }

  [SuperLeagueOverlayNative]::ApplyFramelessPopupStyle($fifaHwnd)

  $screen = [System.Windows.Forms.Screen]::FromHandle($fifaHwnd).Bounds
  $flags = [SuperLeagueOverlayNative]::SWP_FRAMECHANGED -bor [SuperLeagueOverlayNative]::SWP_NOZORDER -bor [SuperLeagueOverlayNative]::SWP_NOACTIVATE
  $null = [SuperLeagueOverlayNative]::SetWindowPos($fifaHwnd, [IntPtr]::Zero, $screen.X, $screen.Y, $screen.Width, $screen.Height, $flags)
  return $true
}

$script:ProfileDir = Join-Path ([System.IO.Path]::GetTempPath()) 'superleague-overlay-profile'
$script:BrowserExe = Find-OverlayBrowser
if (-not $script:BrowserExe) {
  $mutex.ReleaseMutex()
  $mutex.Dispose()
  throw 'Weder Microsoft Edge noch Google Chrome wurde fuer das In-Game Overlay gefunden.'
}
$script:BrowserProcName = [System.IO.Path]::GetFileNameWithoutExtension($script:BrowserExe)
$script:OverlayProc = $null
$script:OverlayHwnd = [IntPtr]::Zero
$script:OverlayVisible = $false

function Resolve-OverlayWindowHandle {
  if ($script:OverlayHwnd -ne [IntPtr]::Zero -and [SuperLeagueOverlayNative]::IsWindow($script:OverlayHwnd)) {
    return $script:OverlayHwnd
  }
  $pids = New-Object System.Collections.Generic.List[uint32]
  if ($null -ne $script:OverlayProc -and -not $script:OverlayProc.HasExited) {
    $pids.Add([uint32]$script:OverlayProc.Id)
  }
  try {
    $escapedTag = [Regex]::Escape('superleague-overlay-profile')
    $cimProcs = Get-CimInstance Win32_Process -Filter ("Name = '" + $script:BrowserProcName + ".exe'") -ErrorAction SilentlyContinue
    foreach ($cp in $cimProcs) {
      if ($cp.CommandLine -and $cp.CommandLine -match $escapedTag) {
        $pidVal = [uint32]$cp.ProcessId
        if (-not $pids.Contains($pidVal)) {
          $pids.Add($pidVal)
        }
      }
    }
  } catch {
    # Ignore CIM lookup errors and rely on direct PID
  }

  if ($pids.Count -gt 0) {
    $handles = [SuperLeagueOverlayNative]::FindTopLevelWindowsForPids($pids.ToArray())
    foreach ($h in $handles) {
      if ($h -ne [IntPtr]::Zero -and [SuperLeagueOverlayNative]::IsWindow($h)) {
        $script:OverlayHwnd = $h
        return $h
      }
    }
  }
  return [IntPtr]::Zero
}

function Apply-OverlayWindowStyle {
  param([IntPtr]$Hwnd, [bool]$ShowNow)
  if ($Hwnd -eq [IntPtr]::Zero -or -not [SuperLeagueOverlayNative]::IsWindow($Hwnd)) { return }
  $bounds = Get-OverlayBounds
  # Strip Windows titlebar/frame completely (WS_POPUP) for native embedded in-game browser feel
  [SuperLeagueOverlayNative]::ApplyFramelessPopupStyle($Hwnd)
  $exStyle = [SuperLeagueOverlayNative]::GetWindowLong($Hwnd, [SuperLeagueOverlayNative]::GWL_EXSTYLE)
  $newExStyle = $exStyle -bor [SuperLeagueOverlayNative]::WS_EX_LAYERED -bor [SuperLeagueOverlayNative]::WS_EX_TOPMOST
  if ($newExStyle -ne $exStyle) {
    $null = [SuperLeagueOverlayNative]::SetWindowLong($Hwnd, [SuperLeagueOverlayNative]::GWL_EXSTYLE, $newExStyle)
  }
  $null = [SuperLeagueOverlayNative]::SetLayeredWindowAttributes($Hwnd, 0, $alphaByte, [SuperLeagueOverlayNative]::LWA_ALPHA)
  if ($ShowNow) {
    $flags = [SuperLeagueOverlayNative]::SWP_SHOWWINDOW -bor [SuperLeagueOverlayNative]::SWP_FRAMECHANGED
    $null = [SuperLeagueOverlayNative]::SetWindowPos(
      $Hwnd,
      [SuperLeagueOverlayNative]::HWND_TOPMOST,
      $bounds.X,
      $bounds.Y,
      $bounds.Width,
      $bounds.Height,
      $flags
    )
    $null = [SuperLeagueOverlayNative]::ShowWindow($Hwnd, [SuperLeagueOverlayNative]::SW_SHOW)
    [SuperLeagueOverlayNative]::ForceForeground($Hwnd)
    $script:OverlayVisible = $true
  } else {
    $flags = [SuperLeagueOverlayNative]::SWP_NOACTIVATE -bor [SuperLeagueOverlayNative]::SWP_FRAMECHANGED
    $null = [SuperLeagueOverlayNative]::SetWindowPos(
      $Hwnd,
      [SuperLeagueOverlayNative]::HWND_TOPMOST,
      $bounds.X,
      $bounds.Y,
      $bounds.Width,
      $bounds.Height,
      $flags
    )
    $null = [SuperLeagueOverlayNative]::ShowWindow($Hwnd, [SuperLeagueOverlayNative]::SW_HIDE)
    $script:OverlayVisible = $false
  }
}

function Start-OverlayBrowserWindow {
  param([bool]$VisibleOnStart)
  if (-not (Test-Path -LiteralPath $script:ProfileDir)) {
    New-Item -ItemType Directory -Path $script:ProfileDir -Force | Out-Null
  }
  $bounds = Get-OverlayBounds
  $args = @(
    "--app=$cleanUrl",
    "--user-data-dir=$($script:ProfileDir)",
    "--window-size=$($bounds.Width),$($bounds.Height)",
    "--window-position=$($bounds.X),$($bounds.Y)",
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-session-crashed-bubble'
  )
  $script:OverlayHwnd = [IntPtr]::Zero
  $script:OverlayProc = Start-Process -FilePath $script:BrowserExe -ArgumentList $args -PassThru

  for ($i = 0; $i -lt 40; $i += 1) {
    Start-Sleep -Milliseconds 150
    $hwnd = Resolve-OverlayWindowHandle
    if ($hwnd -ne [IntPtr]::Zero) {
      Apply-OverlayWindowStyle -Hwnd $hwnd -ShowNow $VisibleOnStart
      return $true
    }
  }
  return $false
}

function Toggle-OverlayVisibility {
  $hwnd = Resolve-OverlayWindowHandle
  if ($hwnd -eq [IntPtr]::Zero) {
    $null = Start-OverlayBrowserWindow -VisibleOnStart $true
    return
  }

  $currentlyVisible = [SuperLeagueOverlayNative]::IsWindowVisible($hwnd) -and $script:OverlayVisible
  if ($currentlyVisible) {
    $null = [SuperLeagueOverlayNative]::ShowWindow($hwnd, [SuperLeagueOverlayNative]::SW_HIDE)
    $script:OverlayVisible = $false
    $fifaHwnd = Get-Fifa16MainWindow
    if ($fifaHwnd -ne [IntPtr]::Zero) {
      [SuperLeagueOverlayNative]::ForceForeground($fifaHwnd)
    }
  } else {
    Apply-OverlayWindowStyle -Hwnd $hwnd -ShowNow $true
  }
}

function Stop-OverlayBrowser {
  try {
    $escapedTag = [Regex]::Escape('superleague-overlay-profile')
    $cimProcs = Get-CimInstance Win32_Process -Filter ("Name = '" + $script:BrowserProcName + ".exe'") -ErrorAction SilentlyContinue
    foreach ($cp in $cimProcs) {
      if ($cp.CommandLine -and $cp.CommandLine -match $escapedTag) {
        Stop-Process -Id $cp.ProcessId -Force -ErrorAction SilentlyContinue
      }
    }
  } catch {}
  if ($null -ne $script:OverlayProc -and -not $script:OverlayProc.HasExited) {
    try { $script:OverlayProc.Kill() } catch {}
  }
}

$hostForm = New-Object SuperLeagueHotkeyForm
$trayIcon = New-Object System.Windows.Forms.NotifyIcon
$trayMenu = New-Object System.Windows.Forms.ContextMenuStrip
$fifaTimer = New-Object System.Windows.Forms.Timer

try {
  $null = $hostForm.Handle
  $registered = [SuperLeagueOverlayNative]::RegisterHotKey($hostForm.Handle, [SuperLeagueHotkeyForm]::HOTKEY_ID, 0, $hotkeyVk)
  if (-not $registered) {
    throw "Globales Hotkey $hotkeyKey konnte nicht registriert werden (bereits von einer anderen App belegt)."
  }

  $hostForm.add_HotkeyPressed({
    Toggle-OverlayVisibility
  })

  $itemToggle = $trayMenu.Items.Add("Overlay ein-/ausblenden ($hotkeyKey)")
  $itemToggle.add_Click({ Toggle-OverlayVisibility })

  $itemFullscreen = $trayMenu.Items.Add('Overlay Groesse: 94% / Vollbild umschalten')
  $itemFullscreen.add_Click({
    $script:FullscreenOverlay = -not $script:FullscreenOverlay
    $hwnd = Resolve-OverlayWindowHandle
    if ($hwnd -ne [IntPtr]::Zero) {
      Apply-OverlayWindowStyle -Hwnd $hwnd -ShowNow $script:OverlayVisible
    }
  })

  $itemBorderless = $trayMenu.Items.Add('FIFA 16 Borderless jetzt anwenden')
  $itemBorderless.add_Click({ $null = Apply-Fifa16BorderlessWindow })

  $itemExit = $trayMenu.Items.Add('Super League Overlay beenden')
  $itemExit.add_Click({ $hostForm.Close() })

  $trayIcon.Icon = [System.Drawing.SystemIcons]::Application
  $trayIcon.Text = "Super League Overlay ($hotkeyKey)"
  $trayIcon.ContextMenuStrip = $trayMenu
  $trayIcon.Visible = $true
  $trayIcon.add_DoubleClick({ Toggle-OverlayVisibility })

  if ($WatchFifaBorderless) {
    $null = Apply-Fifa16BorderlessWindow
  }
  $fifaTimer.Interval = 2000
  $fifaTimer.add_Tick({
    if ($WatchFifaBorderless) {
      $null = Apply-Fifa16BorderlessWindow
    }
    if ($script:OverlayVisible) {
      $hwnd = Resolve-OverlayWindowHandle
      if ($hwnd -ne [IntPtr]::Zero -and [SuperLeagueOverlayNative]::IsWindowVisible($hwnd)) {
        $null = [SuperLeagueOverlayNative]::SetWindowPos(
          $hwnd,
          [SuperLeagueOverlayNative]::HWND_TOPMOST,
          0, 0, 0, 0,
          ([SuperLeagueOverlayNative]::SWP_NOMOVE -bor [SuperLeagueOverlayNative]::SWP_NOSIZE -bor [SuperLeagueOverlayNative]::SWP_NOACTIVATE)
        )
      }
    }
  })
  $fifaTimer.Start()

  $null = Start-OverlayBrowserWindow -VisibleOnStart ([bool]$StartVisible)
  Write-Output "Super League In-Game Overlay aktiv ($hotkeyKey -> $cleanUrl)"
  [System.Windows.Forms.Application]::Run($hostForm)
} finally {
  $fifaTimer.Stop()
  $fifaTimer.Dispose()
  try {
    [SuperLeagueOverlayNative]::UnregisterHotKey($hostForm.Handle, [SuperLeagueHotkeyForm]::HOTKEY_ID) | Out-Null
  } catch {}
  $trayIcon.Visible = $false
  $trayIcon.Dispose()
  $trayMenu.Dispose()
  Stop-OverlayBrowser
  $hostForm.Dispose()
  try { $mutex.ReleaseMutex() } catch {}
  $mutex.Dispose()
}
