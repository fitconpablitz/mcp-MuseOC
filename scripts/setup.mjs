// Instalador multiplataforma del puente Muse-OpenCode.
// Uso: node scripts/setup.mjs   (desde la raiz del repositorio)
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir, platform } from "node:os";
import { join, resolve } from "node:path";

const repo = resolve(process.cwd());
const esWindows = platform() === "win32";
const home = homedir();
const configDir = join(home, ".config", "opencode");

function correr(cmd, cwd) {
  console.log("> " + cmd);
  execSync(cmd, { cwd: cwd || repo, stdio: "inherit" });
}

// 1. Requisitos
try {
  correr("node --version");
  correr("git --version");
} catch {
  console.error("Falta Node.js o Git. Instalalos y vuelve a correr el instalador.");
  process.exit(1);
}

// 2. Clonar el puente si no existe
const puente = join(repo, "Muse-Chat-MCP");
if (!existsSync(join(puente, "muse-server.mjs"))) {
  correr("git clone https://github.com/duclm1x1/Muse-Chat-MCP.git");
}
correr("npm install", puente);

// 3. Duplicar para la segunda cuenta, sin sesion
const puente2 = join(repo, "Muse-Chat-MCP-2");
if (!existsSync(join(puente2, "muse-server.mjs"))) {
  cpSync(puente, puente2, { recursive: true });
  rmSync(join(puente2, ".muse-profile"), { recursive: true, force: true });
  console.log("Puente duplicado para muse-2, sin sesion.");
}

// 3b. Parche de login: muse_login abre ventana solo para iniciar
// sesion aunque la configuracion quede en headless, y regresa a
// headless al confirmar. Sin esto, cada login obliga a editar
// MUSE_HEADLESS a mano en opencode.json y reiniciar dos veces.
// Es idempotente y no escribe nada si el puente es otra version.
correr(
  "node " +
    JSON.stringify(join(repo, "scripts", "apply-login-patch.mjs")) +
    " " +
    JSON.stringify(puente) +
    " " +
    JSON.stringify(puente2),
);

// 4. Copiar comandos y agentes a la configuracion global
mkdirSync(join(configDir, "commands"), { recursive: true });
mkdirSync(join(configDir, "agents"), { recursive: true });
cpSync(join(repo, "commands"), join(configDir, "commands"), { recursive: true });
cpSync(join(repo, "agents"), join(configDir, "agents"), { recursive: true });
console.log("Comandos y agentes instalados en " + configDir);

// 5. Fusionar configuracion MCP con rutas de esta maquina
const configPath = join(configDir, "opencode.json");
let config = {};
if (existsSync(configPath)) {
  copyFileSync(configPath, configPath + ".bak");
  config = JSON.parse(readFileSync(configPath, "utf8"));
  console.log("Respaldo creado: opencode.json.bak");
}
config.mcp = config.mcp || {};
const entrada = (carpeta) => ({
  type: "local",
  command: ["node", join(repo, carpeta, "muse-server.mjs")],
  environment: { MUSE_HEADLESS: "1", MUSE_SHIM_PORT: "0" },
  enabled: true,
});
config.mcp["muse"] = entrada("Muse-Chat-MCP");
config.mcp["muse-2"] = entrada("Muse-Chat-MCP-2");
writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n");
console.log("Configuracion MCP fusionada en " + configPath);

console.log("");
console.log("Instalacion base lista en " + (esWindows ? "Windows" : "macOS") + ".");
console.log("Falta el login, una vez por cuenta. La configuracion se");
console.log('queda en MUSE_HEADLESS="1", no la edites:');
console.log("1. Reinicia OpenCode por completo y llama a muse_login.");
console.log("2. Se abre una ventana de Chrome: inicia sesion ahi.");
console.log("3. Llama a muse_login otra vez. Cierra la ventana, regresa");
console.log("   a headless y confirma loggedIn=true.");
console.log("Repite con muse-2_muse_login si quieres la segunda cuenta.");
