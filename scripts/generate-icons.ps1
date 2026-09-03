Add-Type -AssemblyName System.Drawing

function New-RoundRectPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-ClassIslandIcon([int]$size, [string]$target) {
  $bitmap = New-Object System.Drawing.Bitmap($size, $size)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.Clear([System.Drawing.Color]::Transparent)
  $margin = [Math]::Max(1, $size * 0.06)
  $path = New-RoundRectPath $margin $margin ($size - 2 * $margin) ($size - 2 * $margin) ($size * 0.23)
  $gradientRect = [System.Drawing.RectangleF]::new($margin, $margin, ($size - 2 * $margin), ($size - 2 * $margin))
  $brush = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
    $gradientRect,
    [System.Drawing.Color]::FromArgb(255, 255, 94, 88),
    [System.Drawing.Color]::FromArgb(255, 139, 91, 255),
    35.0
  )
  $graphics.FillPath($brush, $path)
  $white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
  $barW = $size * 0.105
  $gap = $size * 0.065
  $baseX = $size * 0.31
  $heights = @(($size * 0.24), ($size * 0.45), ($size * 0.33))
  for ($index = 0; $index -lt 3; $index++) {
    $height = $heights[$index]
    $graphics.FillRectangle($white, $baseX + $index * ($barW + $gap), $size * 0.70 - $height, $barW, $height)
  }
  $directory = Split-Path -Parent $target
  New-Item -ItemType Directory -Force -Path $directory | Out-Null
  $bitmap.Save($target, [System.Drawing.Imaging.ImageFormat]::Png)
  $white.Dispose(); $brush.Dispose(); $path.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
}

$projectRoot = Split-Path -Parent $PSScriptRoot
New-ClassIslandIcon 256 (Join-Path $projectRoot "assets\app-icon.png")
New-ClassIslandIcon 32 (Join-Path $projectRoot "assets\tray-icon.png")
