$listener = New-Object System.Net.HttpListener
$prefix = "http://localhost:8000/"
$listener.Prefixes.Add($prefix)
$listener.Start()
Write-Output "Serving $PWD at $prefix"

function Get-ContentType($path) {
  switch ([System.IO.Path]::GetExtension($path).ToLower()) {
    '.html' { 'text/html' }
    '.htm'  { 'text/html' }
    '.css'  { 'text/css' }
    '.js'   { 'application/javascript' }
    '.json' { 'application/json' }
    '.png'  { 'image/png' }
    '.jpg' { 'image/jpeg' }
    '.jpeg' { 'image/jpeg' }
    '.svg' { 'image/svg+xml' }
    default { 'application/octet-stream' }
  }
}

while ($listener.IsListening) {
  try {
    $context = $listener.GetContext()
    $request = $context.Request
    $local = $request.Url.LocalPath.TrimStart('/')
    if ([string]::IsNullOrEmpty($local)) { $local = 'index.html' }
    $file = Join-Path $PWD $local
    if (Test-Path $file) {
      $bytes = [System.IO.File]::ReadAllBytes($file)
      $context.Response.ContentType = Get-ContentType $file
      $context.Response.ContentLength64 = $bytes.Length
      $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $context.Response.StatusCode = 404
      $msg = "Not Found"
      $b = [System.Text.Encoding]::UTF8.GetBytes($msg)
      $context.Response.OutputStream.Write($b,0,$b.Length)
    }
    $context.Response.OutputStream.Close()
  } catch {
    Write-Output "Server error: $_"
  }
}

$listener.Stop()
Write-Output "Server stopped."