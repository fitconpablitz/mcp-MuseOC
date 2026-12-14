# Instala comandos y agentes del loop en la configuracion global de OpenCode.
$dest = Join-Path $env:USERPROFILE ".config\opencode"
New-Item -ItemType Directory -Force -Path "$dest\commands", "$dest\agents" | Out-Null
Copy-Item "commands\*.md" "$dest\commands\"
Copy-Item "agents\*.md" "$dest\agents\"
Write-Host "Comandos y agentes instalados en $dest"
Write-Host "Falta: fusionar config\opencode.windows.json en $dest\opencode.json"
Write-Host "reemplazando TU_USUARIO por tu usuario, y reiniciar OpenCode."
