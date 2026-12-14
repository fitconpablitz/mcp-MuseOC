# mcp-MuseOC

Puente entre OpenCode y Muse para macOS y Windows, con dos cuentas
y modo loop: OpenCode pregunta, Muse decide, OpenCode ejecuta en tu
computadora y reporta. Maximo 4 vueltas por tarea.

## Comandos

- `/muse <pregunta>`: pregunta directa a la cuenta principal, sin
  contexto ni historial.
- `/muse2 <pregunta>`: igual, con la segunda cuenta.
- `/muse-loop <tarea>`: loop completo con la cuenta principal. El
  resumen para ti sale hasta arriba, antes que cualquier paso.
- `/muse2-loop <tarea>`: loop completo con la segunda cuenta.

## Requisitos

- OpenCode (app de escritorio o CLI).
- Node.js y Google Chrome instalados.
- Una cuenta de Muse. La segunda cuenta es opcional.

## Instalacion

La forma corta: clona este repositorio, abre la carpeta en OpenCode
y corre el comando `/instalar-muse`. OpenCode te acompana en todo el
proceso: verifica requisitos, instala, configura y te pide login
cuando toca. Tu solo apruebas y te logueas.

La forma manual, paso a paso:

1. Clona este repositorio y, dentro de el, el puente Muse-Chat-MCP:

   git clone <url-de-este-repo> mcp-MuseOC
   cd mcp-MuseOC
   git clone https://github.com/duclm1x1/Muse-Chat-MCP.git
   cd Muse-Chat-MCP && npm install && cd ..

2. Para la segunda cuenta, duplica el puente sin la sesion:

   cp -R Muse-Chat-MCP Muse-Chat-MCP-2
   rm -rf Muse-Chat-MCP-2/.muse-profile

   En Windows PowerShell:

   Copy-Item Muse-Chat-MCP Muse-Chat-MCP-2 -Recurse
   Remove-Item Muse-Chat-MCP-2\.muse-profile -Recurse -Force -ErrorAction SilentlyContinue

3. Instala comandos y agentes:

   macOS:   bash scripts/install-mac.sh
   Windows: powershell -File scripts\install-windows.ps1

4. Fusiona `config/opencode.mac.json` o `config/opencode.windows.json`
   en tu `~/.config/opencode/opencode.json`, reemplazando TU_USUARIO
   y ajustando la ruta si clonaste en otro lugar.

5. Primer login, una vez por cuenta: deja `MUSE_HEADLESS` en "0",
   reinicia OpenCode, llama a `muse_login` (y `muse-2_muse_login`
   para la segunda cuenta) e inicia sesion en la ventana de Chrome
   que se abra. Despues regresa `MUSE_HEADLESS` a "1" y reinicia
   OpenCode. La ventana solo se abre para login; todo lo demas va
   headless.

## Notas

- `MUSE_SHIM_PORT` va en "0": el shim HTTP no se necesita para
  `muse_chat` y asi muse y muse-2 nunca chocan por puerto.
- La carpeta `.muse-profile` contiene tu sesion iniciada. Nunca la
  subas a GitHub, ni a un repositorio privado. Ya esta en .gitignore.
- El puente solo lleva texto: Muse no ve tu disco. OpenCode lee los
  archivos y le pasa a Muse solo lo necesario, en mensajes cortos.
- Si el perfil queda bloqueado por un Chrome zombi, mata solo el
  proceso de Chrome cuya linea de comando contenga `.muse-profile`,
  borra los archivos `Singleton*` del perfil y reinicia OpenCode.

## Creditos

El puente es Muse-Chat-MCP, proyecto comunitario de duclm1x1. Este
repositorio solo aporta comandos, agentes, configuracion e
instrucciones de instalacion para macOS y Windows.
