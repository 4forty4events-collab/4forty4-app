# Windows built-in OCR (Windows.Media.Ocr): local, free, no network. French recogniser covers
# Latin-script French and English; Windows offers no Arabic recogniser on this machine.
# Usage: powershell -File ocr.ps1 <list.txt> <out.jsonl> [lang]
# list.txt: one PNG/JPEG/BMP path per line. Writes one JSON line per image:
# {"path","lang","text","lines":[{"text","x","y","w","h"}],"error"}
param([string]$List, [string]$Out, [string]$Lang = 'fr-FR')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new($Lang))
if ($null -eq $engine) { throw "no OCR recogniser for $Lang" }
$w = [System.IO.StreamWriter]::new($Out, $true, [System.Text.UTF8Encoding]::new($false))
foreach ($p in Get-Content -LiteralPath $List -Encoding UTF8) {
  if (-not $p) { continue }
  $p = [string]$p
  $rec = [ordered]@{ path = $p; lang = $Lang; text = ''; lines = @(); error = $null }
  try {
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($p)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bmp = Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $res = Await ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
    $rec.text = $res.Text
    $rec.lines = @($res.Lines | ForEach-Object {
      $r = $_.Words | ForEach-Object { $_.BoundingRect }
      $x = ($r | Measure-Object X -Minimum).Minimum; $y = ($r | Measure-Object Y -Minimum).Minimum
      [ordered]@{ text = $_.Text; x = [int]$x; y = [int]$y; h = [int](($r | Measure-Object Height -Maximum).Maximum) }
    })
    $stream.Dispose(); $bmp.Dispose()
  } catch { $rec.error = $_.Exception.Message }
  $w.WriteLine(($rec | ConvertTo-Json -Compress -Depth 5))
  $w.Flush()
}
$w.Close()
