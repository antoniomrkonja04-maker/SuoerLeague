param(
  [string]$ImagePath = '',
  [switch]$RequireFifaWindow = $true
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Storage.FileAccessMode, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType = WindowsRuntime]
$null = [Windows.Foundation.IAsyncOperation`1, Windows.Foundation, ContentType = WindowsRuntime]

if (-not ('Fifa16ScreenCaptureNative' -as [type])) {
  Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class Fifa16ScreenCaptureNative {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
  }

  public const uint PW_RENDERFULLCONTENT = 0x00000002;

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

  [DllImport("user32.dll")]
  public static extern bool IsIconic(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);
}
"@
}

function Await-WinRt {
  param($AsyncOp, [Type]$ResultType)
  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $task = $asTask.Invoke($null, @($AsyncOp))
  $task.Wait() | Out-Null
  return $task.Result
}

function Find-Fifa16Window {
  $procs = Get-Process -Name 'fifa16', 'fifa16_demo' -ErrorAction SilentlyContinue
  foreach ($proc in $procs) {
    $hwnd = $proc.MainWindowHandle
    if ($hwnd -eq [IntPtr]::Zero) { continue }
    if ([Fifa16ScreenCaptureNative]::IsIconic($hwnd)) { continue }
    if (-not [Fifa16ScreenCaptureNative]::IsWindowVisible($hwnd)) { continue }

    $rect = New-Object Fifa16ScreenCaptureNative+RECT
    if (-not [Fifa16ScreenCaptureNative]::GetWindowRect($hwnd, [ref]$rect)) { continue }

    $width = $rect.Right - $rect.Left
    $height = $rect.Bottom - $rect.Top
    if ($width -lt 100 -or $height -lt 100) { continue }

    return [PSCustomObject]@{
      Handle = $hwnd
      Left   = $rect.Left
      Top    = $rect.Top
      Width  = $width
      Height = $height
    }
  }
  return $null
}

function Test-BitmapMostlyBlack {
  param([System.Drawing.Bitmap]$Bitmap)
  if ($null -eq $Bitmap -or $Bitmap.Width -le 0 -or $Bitmap.Height -le 0) {
    return $true
  }
  $xFracs = @(0.10, 0.30, 0.50, 0.70, 0.90)
  $yFracs = @(0.15, 0.38, 0.62, 0.85)
  $total = 0
  $black = 0
  foreach ($xf in $xFracs) {
    $px = [Math]::Min($Bitmap.Width - 1, [Math]::Max(0, [int]([Math]::Floor($Bitmap.Width * $xf))))
    foreach ($yf in $yFracs) {
      $py = [Math]::Min($Bitmap.Height - 1, [Math]::Max(0, [int]([Math]::Floor($Bitmap.Height * $yf))))
      $color = $Bitmap.GetPixel($px, $py)
      $total += 1
      if ($color.R -le 3 -and $color.G -le 3 -and $color.B -le 3) {
        $black += 1
      }
    }
  }
  if ($total -le 0) { return $true }
  return (($black / [double]$total) -gt 0.98)
}

function Capture-Fifa16WindowBitmap {
  param($WindowInfo)
  $width = [int]$WindowInfo.Width
  $height = [int]$WindowInfo.Height
  $bitmap = New-Object System.Drawing.Bitmap($width, $height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $printed = $false
  try {
    $hdc = [IntPtr]::Zero
    try {
      $hdc = $graphics.GetHdc()
      $printed = [Fifa16ScreenCaptureNative]::PrintWindow($WindowInfo.Handle, $hdc, [Fifa16ScreenCaptureNative]::PW_RENDERFULLCONTENT)
    } finally {
      if ($hdc -ne [IntPtr]::Zero) {
        $graphics.ReleaseHdc($hdc)
      }
    }

    if (-not $printed -or (Test-BitmapMostlyBlack -Bitmap $bitmap)) {
      $graphics.CopyFromScreen(
        [int]$WindowInfo.Left,
        [int]$WindowInfo.Top,
        0,
        0,
        (New-Object System.Drawing.Size($width, $height)),
        [System.Drawing.CopyPixelOperation]::SourceCopy
      )
    }
  } finally {
    $graphics.Dispose()
  }
  return $bitmap
}

$tempFile = $null
$stream = $null
try {
  if ([string]::IsNullOrWhiteSpace($ImagePath)) {
    $fifaWindow = Find-Fifa16Window
    if ($null -eq $fifaWindow) {
      if ($RequireFifaWindow) {
        [Console]::Out.Write('__NO_FIFA_WINDOW__')
        exit 0
      }
      $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
      $bitmap = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
      $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
      try {
        $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
      } finally {
        $graphics.Dispose()
      }
    } else {
      $bitmap = Capture-Fifa16WindowBitmap -WindowInfo $fifaWindow
      if (Test-BitmapMostlyBlack -Bitmap $bitmap) {
        $bitmap.Dispose()
        [Console]::Out.Write('__BLACK_FRAME_FULLSCREEN__')
        exit 0
      }
    }

    $tempFile = Join-Path ([System.IO.Path]::GetTempPath()) ("sl-ocr-" + [Guid]::NewGuid().ToString('N') + ".png")
    try {
      $bitmap.Save($tempFile, [System.Drawing.Imaging.ImageFormat]::Png)
    } finally {
      $bitmap.Dispose()
    }
    $targetPath = $tempFile
  } else {
    $targetPath = [System.IO.Path]::GetFullPath($ImagePath)
    if (-not (Test-Path -LiteralPath $targetPath)) {
      throw "Image file not found: $targetPath"
    }
  }

  $file = Await-WinRt ([Windows.Storage.StorageFile]::GetFileFromPathAsync($targetPath)) ([Windows.Storage.StorageFile])
  $stream = Await-WinRt ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $decoder = Await-WinRt ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $softwareBitmap = Await-WinRt ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])

  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
  if ($null -eq $engine) {
    $langs = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages
    if ($langs.Count -gt 0) {
      $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($langs[0])
    }
  }
  if ($null -eq $engine) {
    throw 'Keine Windows-OCR-Sprache verfuegbar.'
  }

  $ocrResult = Await-WinRt ($engine.RecognizeAsync($softwareBitmap)) ([Windows.Media.Ocr.OcrResult])
  $lines = @()
  foreach ($line in $ocrResult.Lines) {
    if (-not [string]::IsNullOrWhiteSpace($line.Text)) {
      $lines += $line.Text.Trim()
    }
  }
  [Console]::Out.Write(($lines -join "`n"))
} finally {
  if ($null -ne $stream) {
    try { $stream.Dispose() } catch {}
  }
  if ($tempFile -and (Test-Path -LiteralPath $tempFile)) {
    Remove-Item -LiteralPath $tempFile -Force -ErrorAction SilentlyContinue
  }
}
