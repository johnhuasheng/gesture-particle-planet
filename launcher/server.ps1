# ==============================================================
#  手势粒子星球 · 本地启动器
#  纯 PowerShell 实现的静态文件服务器（Windows 自带，无需安装 Python / Node）
#  由同目录上一级的「启动星球.bat」调用
# ==============================================================
$ErrorActionPreference = 'Stop'
try { $Host.UI.RawUI.WindowTitle = '手势粒子星球 · 本地服务器' } catch { }

# 网站根目录 = launcher 的上一级
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$rootPrefix = $root.TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar

$mime = @{
  '.html' = 'text/html; charset=utf-8'
  '.htm'  = 'text/html; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.mjs'  = 'text/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.txt'  = 'text/plain; charset=utf-8'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.gif'  = 'image/gif'
  '.svg'  = 'image/svg+xml'
  '.ico'  = 'image/x-icon'
  '.webp' = 'image/webp'
  '.wasm' = 'application/wasm'
  '.task' = 'application/octet-stream'
  '.mp3'  = 'audio/mpeg'
  '.woff2'= 'font/woff2'
}

function Send-Response {
  param($Client, [int]$Code, [string]$Status, [string]$ContentType, [byte[]]$Body, [bool]$HeadOnly)
  $header = "HTTP/1.1 $Code $Status`r`n" +
            "Content-Type: $ContentType`r`n" +
            "Content-Length: $($Body.Length)`r`n" +
            "Cache-Control: no-cache`r`n" +
            "Connection: close`r`n`r`n"
  $hb = [System.Text.Encoding]::ASCII.GetBytes($header)
  $stream = $Client.GetStream()
  $stream.Write($hb, 0, $hb.Length)
  if (-not $HeadOnly -and $Body.Length -gt 0) { $stream.Write($Body, 0, $Body.Length) }
  $stream.Flush()
}

function Invoke-Request {
  param($Client, [string]$Request)
  $line = ($Request -split "`r`n")[0]
  $parts = $line -split ' '
  if ($parts.Count -lt 2) { return }
  $method = $parts[0].ToUpper()
  $headOnly = $method -eq 'HEAD'
  if ($method -ne 'GET' -and -not $headOnly) {
    Send-Response $Client 405 'Method Not Allowed' 'text/plain' ([byte[]]@()) $false
    return
  }

  $path = [System.Uri]::UnescapeDataString(($parts[1] -split '\?')[0])
  if ($path -eq '/' -or $path -eq '') { $path = '/index.html' }
  $rel = $path.TrimStart('/').Replace('/', [System.IO.Path]::DirectorySeparatorChar)
  $full = [System.IO.Path]::GetFullPath((Join-Path $root $rel))

  $inside = $full.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)
  if (-not $inside -or -not (Test-Path -LiteralPath $full -PathType Leaf)) {
    $body = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found: $path")
    Send-Response $Client 404 'Not Found' 'text/plain; charset=utf-8' $body $headOnly
    Write-Host "  404  $path" -ForegroundColor DarkGray
    return
  }

  $bytes = [System.IO.File]::ReadAllBytes($full)
  $ext = [System.IO.Path]::GetExtension($full).ToLower()
  $type = $mime[$ext]
  if (-not $type) { $type = 'application/octet-stream' }
  Send-Response $Client 200 'OK' $type $bytes $headOnly
  Write-Host "  200  $path" -ForegroundColor DarkGray
}

function Open-Browser {
  param([string]$Url)
  # 优先用 Chrome / Edge 的“应用窗口”模式打开（无地址栏，更像一个独立程序）
  $candidates = @(
    @($env:ProgramFiles, 'Google\Chrome\Application\chrome.exe'),
    @(${env:ProgramFiles(x86)}, 'Google\Chrome\Application\chrome.exe'),
    @($env:LOCALAPPDATA, 'Google\Chrome\Application\chrome.exe'),
    @(${env:ProgramFiles(x86)}, 'Microsoft\Edge\Application\msedge.exe'),
    @($env:ProgramFiles, 'Microsoft\Edge\Application\msedge.exe')
  )
  foreach ($c in $candidates) {
    if (-not $c[0]) { continue }
    $exe = Join-Path $c[0] $c[1]
    if (Test-Path -LiteralPath $exe) {
      Start-Process -FilePath $exe -ArgumentList @("--app=$Url", '--window-size=1440,900')
      return
    }
  }
  Start-Process $Url   # 没找到就用默认浏览器
}

# ---------- 找一个可用端口并启动 ----------
$listener = $null
$port = 0
foreach ($p in 8848..8899) {
  try {
    $l = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $p)
    $l.Start()
    $listener = $l
    $port = $p
    break
  } catch { }
}
if (-not $listener) {
  Write-Host '启动失败：8848-8899 端口都被占用了。' -ForegroundColor Red
  exit 1
}

$url = "http://127.0.0.1:$port/index.html"
Write-Host ''
Write-Host '  ============================================' -ForegroundColor DarkYellow
Write-Host '     手势粒子星球  已启动' -ForegroundColor Yellow
Write-Host "     地址：$url" -ForegroundColor White
Write-Host '     关闭这个窗口 = 停止程序' -ForegroundColor Gray
Write-Host '  ============================================' -ForegroundColor DarkYellow
Write-Host ''

if ($env:PLANET_NO_BROWSER -ne '1') {
  try { Open-Browser $url } catch { Write-Host "  请手动在浏览器打开：$url" -ForegroundColor Yellow }
}

# ---------- 事件循环：非阻塞地处理多个连接 ----------
$clients = New-Object System.Collections.ArrayList
try {
  while ($true) {
    while ($listener.Pending()) {
      $c = $listener.AcceptTcpClient()
      [void]$clients.Add(@{ Client = $c; Since = [DateTime]::UtcNow; Buf = (New-Object System.IO.MemoryStream) })
    }

    $busy = $false
    for ($i = $clients.Count - 1; $i -ge 0; $i--) {
      $entry = $clients[$i]
      $c = $entry.Client
      $done = $false
      try {
        if ($c.Available -gt 0) {
          $busy = $true
          $tmp = New-Object byte[] ($c.Available)
          $n = $c.GetStream().Read($tmp, 0, $tmp.Length)
          $entry.Buf.Write($tmp, 0, $n)
          $text = [System.Text.Encoding]::ASCII.GetString($entry.Buf.ToArray())
          if ($text.Contains("`r`n`r`n")) {
            Invoke-Request $c $text
            $done = $true
          }
        } elseif (([DateTime]::UtcNow - $entry.Since).TotalSeconds -gt 20) {
          $done = $true   # 浏览器预连接但一直没发请求
        }
      } catch {
        $done = $true
      }
      if ($done) {
        try { $c.Close() } catch { }
        $clients.RemoveAt($i)
      }
    }
    if (-not $busy) { Start-Sleep -Milliseconds 8 }
  }
} finally {
  $listener.Stop()
}
