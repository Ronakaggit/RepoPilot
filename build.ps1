$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$ver=(Get-Content package.json -Raw | ConvertFrom-Json).version
$dest=Join-Path $PSScriptRoot 'dist'
New-Item $dest -ItemType Directory -Force | Out-Null
$exe=Join-Path $dest 'RepoPilot.exe'
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe "/out:$exe" /resource:RepoPilot.html,RepoPilot.html /resource:checks.js,checks.js /resource:ui.js,ui.js Launcher.cs
if($LASTEXITCODE){throw 'Compile failed'}
if((Start-Process $exe -ArgumentList '--self-test' -Wait -PassThru -WindowStyle Hidden).ExitCode){throw 'Resource test failed'}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive=Join-Path $dest "RepoPilot-$ver.vsix"
$zip=[IO.Compression.ZipFile]::Open($archive,[IO.Compression.ZipArchiveMode]::Create)
function Add-EntryText($name,$content){
  $writer=[IO.StreamWriter]::new($zip.CreateEntry($name).Open())
  try{$writer.Write($content)}finally{$writer.Dispose()}
}
try {
  foreach($file in 'extension.js','local.js','checks.js','README.md','LICENSE'){
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $PSScriptRoot $file),"extension/$file") | Out-Null
  }
  Add-EntryText 'extension/package.json' @"
{"name":"repopilot-local-checks","displayName":"RepoPilot","description":"Local project diagnostics with optional setup repairs","publisher":"Ronakaggit","version":"$ver","license":"MIT","engines":{"vscode":"^1.85.0"},"main":"./extension.js","activationEvents":["onCommand:repopilot.scan"],"contributes":{"commands":[{"command":"repopilot.scan","title":"RepoPilot: Scan Project"}]}}
"@
  Add-EntryText 'extension.vsixmanifest' @"
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011"><Metadata><Identity Language="en-US" Id="repopilot-local-checks" Version="$ver" Publisher="Ronakaggit"/><DisplayName>RepoPilot</DisplayName><Description>Local project diagnostics</Description><Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="^1.85.0"/></Properties></Metadata><Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Dependencies/><Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/></Assets></PackageManifest>
"@
  Add-EntryText '[Content_Types].xml' '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="js" ContentType="application/javascript"/><Default Extension="json" ContentType="application/json"/><Default Extension="md" ContentType="text/markdown"/><Default Extension="vsixmanifest" ContentType="text/xml"/><Override PartName="/extension/LICENSE" ContentType="text/plain"/></Types>'
}finally{$zip.Dispose()}
