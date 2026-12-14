# Guia de instalacion para OpenCode

Si el usuario acaba de clonar este repositorio y quiere instalar el
puente Muse-OpenCode, acompanalo paso a paso. No des por hecho que
sabe de terminal: tu ejecutas, el solo aprueba y hace login.

## Flujo

1. Detecta el sistema operativo y verifica requisitos: Node.js,
   Google Chrome y OpenCode. Si falta Node o Chrome, dilo claro y
   para hasta que el usuario los instale.
2. Ejecuta el instalador desde la raiz del repositorio:

   node scripts/setup.mjs

   El script clona el puente Muse-Chat-MCP, instala dependencias,
   duplica el puente para la segunda cuenta sin la sesion, copia
   comandos y agentes a la configuracion global de OpenCode y fusiona
   la configuracion MCP con las rutas correctas de esta maquina,
   respaldando antes el opencode.json existente.
3. Reporta que hizo el script y que falta: el login.
4. Login, una vez por cuenta: deja MUSE_HEADLESS en "0" en la
   entrada muse de ~/.config/opencode/opencode.json, pide al usuario
   reiniciar OpenCode por completo y luego llama a muse_login.
   El usuario inicia sesion en la ventana de Chrome que se abra.
   Repite con muse-2 y muse-2_muse_login si quiere segunda cuenta.
5. Regresa MUSE_HEADLESS a "1" en ambas entradas y pide reiniciar
   OpenCode otra vez. La ventana solo se abre para login; todo lo
   demas va headless.
6. Verifica: llama a muse_status y a muse_chat con una pregunta
   simple. Confirma que contesta sin abrir ventana. Si algo falla,
   reporta el error exacto.

## Reglas

- Nunca subas .muse-profile a GitHub: contiene la sesion iniciada.
- No borres configuracion existente del usuario: el script respalda
  y fusiona, tu no sobrescribas opencode.json a mano.
- Si el perfil de Chrome queda bloqueado por un proceso zombi, mata
  solo el Chrome cuya linea de comando contenga .muse-profile,
  borra los Singleton* del perfil y reintenta.
