// Parche de login para Muse-Chat-MCP (mcp-MuseOC).
//
// Problema: con MUSE_HEADLESS=1, muse_login esperaba el inicio de
// sesion en un Chrome invisible y moria por timeout. La unica salida
// era editar opencode.json a mano (headless 0, reiniciar, login,
// headless 1, reiniciar).
//
// Con este parche, muse_login abre ventana solo para el login aunque
// la configuracion siga en headless, devuelve el control de inmediato
// para no chocar con el timeout del cliente MCP, y al llamarlo de
// nuevo tras iniciar sesion cierra la ventana y regresa a headless.
// Ademas, muse_chat falla en segundos con un mensaje claro si no hay
// sesion, en vez de esperar 90 s al compositor.
//
// v2: cada paso del login tiene timeout y registro de etapa en
// stderr con prefijo [muse-login], para que nunca se quede trabado
// sin decir donde. Actualiza una instalacion v1 sin tocar el
// servidor ya parcheado.
//
// Uso:
//   node scripts/apply-login-patch.mjs [--check] [carpetaPuente ...]
// Sin carpetas, busca Muse-Chat-MCP y Muse-Chat-MCP-2 en el
// directorio actual. --check solo verifica, no escribe nada.
// Es idempotente: si el parche ya esta aplicado, no toca el archivo.
// Antes de escribir respalda cada archivo como *.bak-login-patch y
// si alguna ancla no coincide con el codigo instalado, no escribe
// nada en esa carpeta y reporta cual ancla falto.

import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const MARKER = 'mcp-MuseOC login patch v1'
const MARKER_V2 = 'mcp-MuseOC login patch v2'

// Cada reemplazo declara cuantas veces debe aparecer el ancla exacta.
// Si el conteo no coincide, el codigo instalado es otra version y el
// parche se detiene sin escribir, en vez de aplicar a medias.
const DRIVER_PATCHES = [
  {
    name: 'marcador del parche',
    count: 1,
    find: "const HEADLESS = process.env.MUSE_HEADLESS === '1'",
    replace:
      "const HEADLESS = process.env.MUSE_HEADLESS === '1'\n" +
      '// ' + MARKER + ': muse_login abre ventana solo para iniciar\n' +
      '// sesion aunque HEADLESS este activo, y regresa a headless al\n' +
      '// confirmar el login. La configuracion nunca se edita a mano.',
  },
  {
    name: 'estado de modo en el constructor',
    count: 1,
    find: [
      '    this.browser = null',
      '    this.lastError = null',
      '    this._queue = Promise.resolve()',
    ].join('\n'),
    replace: [
      '    this.browser = null',
      '    this.lastError = null',
      '    this._queue = Promise.resolve()',
      '    this.headless = HEADLESS',
      '    this._switchingBrowser = false',
    ].join('\n'),
  },
  {
    name: 'launch acepta modo explicito',
    count: 1,
    find: [
      '  async launch() {',
      '    if (this.isRunning()) return this.page',
    ].join('\n'),
    replace: [
      '  async launch(headlessOverride) {',
      '    if (this.isRunning()) return this.page',
      '    if (headlessOverride !== undefined) this.headless = headlessOverride',
    ].join('\n'),
  },
  {
    name: 'Chrome usa el modo actual, no el fijo',
    count: 1,
    find: '        headless: HEADLESS,',
    replace: '        headless: this.headless,',
  },
  {
    name: 'al cerrar la ventana se regresa al modo configurado',
    count: 1,
    find: [
      "    this.ctx.on('close', () => {",
      '      this.ctx = null',
      '      this.page = null',
      '      this.browser = null',
      '    })',
    ].join('\n'),
    replace: [
      "    this.ctx.on('close', () => {",
      '      this.ctx = null',
      '      this.page = null',
      '      this.browser = null',
      '      if (!this._switchingBrowser) this.headless = HEADLESS',
      '    })',
    ].join('\n'),
  },
  {
    name: 'status reporta modo real y ventana de login',
    count: 2,
    find: 'headless: HEADLESS',
    replace:
      'headless: this.headless, configuredHeadless: HEADLESS, ' +
      'loginWindowOpen: HEADLESS && this.headless === false && this.isRunning()',
  },
  {
    name: 'login abre ventana y regresa a headless',
    count: 1,
    find: [
      '  /** Open the app and, if needed, wait for the user to complete Meta login. */',
      '  async login(timeoutMs = 300000) {',
      '    await this.gotoApp()',
      '    const deadline = Date.now() + timeoutMs',
      '    while (Date.now() < deadline) {',
      '      const auth = await this.checkAuth()',
      '      if (auth.ok) return { loggedIn: true, viewerId: auth.viewerId || null }',
      '      await sleep(2000)',
      '    }',
      "    return { loggedIn: false, hint: 'Complete the Meta sign-in in the opened Chrome window, then call muse_login again or muse_status.' }",
      '  }',
    ].join('\n'),
    replace: [
      '  async _closeBrowser() {',
      '    const browser = this.browser',
      '    const ctx = this.ctx',
      '    this.browser = null',
      '    this.ctx = null',
      '    this.page = null',
      '    if (browser) await browser.close().catch(() => {})',
      '    else if (ctx) await ctx.close().catch(() => {})',
      '  }',
      '',
      '  /** Close the browser and relaunch it in the given mode, same profile. */',
      '  async _restartBrowser(headless) {',
      '    this._switchingBrowser = true',
      '    try {',
      '      await this._closeBrowser()',
      '      await sleep(700)',
      '      this.headless = headless',
      '      await this.launch()',
      '    } finally {',
      '      this._switchingBrowser = false',
      '    }',
      '  }',
      '',
      '  async _finishLogin(auth) {',
      '    const canSwitch = !process.env.MUSE_CDP && !this.browser',
      '    if (HEADLESS && this.headless === false && canSwitch) {',
      '      await this._restartBrowser(true)',
      '      const after = await this.checkAuth()',
      '      return {',
      '        loggedIn: after.ok,',
      '        viewerId: after.viewerId || null,',
      '        headlessRestored: true,',
      '        loginWindowOpen: false,',
      '      }',
      '    }',
      '    return { loggedIn: true, viewerId: auth.viewerId || null, loginWindowOpen: false }',
      '  }',
      '',
      '  /**',
      '   * Open a visible Chrome window for Meta sign-in even when the',
      '   * server is configured headless, then return right away so the',
      '   * MCP client timeout cannot kill the wait. Call muse_login again',
      '   * after signing in: that second call closes the window and',
      '   * restores headless mode. No config file is ever edited.',
      '   */',
      '  async _login(timeoutMs = 300000) {',
      '    await this.gotoApp()',
      '    let auth = await this.checkAuth()',
      '    if (auth.ok) return this._finishLogin(auth)',
      '',
      '    const canOpenWindow = !process.env.MUSE_CDP && !this.browser',
      '    let openedNow = false',
      '    if (HEADLESS && this.headless && canOpenWindow) {',
      '      await this._restartBrowser(false)',
      '      openedNow = true',
      '    } else {',
      '      await this.gotoApp()',
      '    }',
      '',
      '    // Short grace poll only right after opening the window, in',
      '    // case sign-in completes immediately. Never block for minutes.',
      '    const graceMs = openedNow ? Math.min(timeoutMs, 15000) : 0',
      '    const deadline = Date.now() + graceMs',
      '    while (Date.now() < deadline) {',
      '      if (!this.isRunning()) break',
      '      auth = await this.checkAuth()',
      '      if (auth.ok) return this._finishLogin(auth)',
      '      await sleep(1000)',
      '    }',
      '',
      '    if (!this.isRunning()) {',
      '      this.headless = HEADLESS',
      '      return {',
      '        loggedIn: false,',
      '        loginWindowOpen: false,',
      "        hint: 'The login window was closed before sign-in finished. Call muse_login again to reopen it.',",
      '      }',
      '    }',
      '    return {',
      '      loggedIn: false,',
      '      loginWindowOpen: this.headless === false,',
      "      hint: 'Complete the Meta sign-in in the opened Chrome window, then call muse_login again to close it and return to headless mode.',",
      '    }',
      '  }',
      '',
      '  async login(timeoutMs = 300000) {',
      '    return this._serial(() => this._login(timeoutMs))',
      '  }',
    ].join('\n'),
  },
  {
    name: 'chat falla rapido si no hay sesion',
    count: 1,
    find: [
      '  async waitForComposer(timeoutMs = 90000) {',
      '    const p = await this.requirePage()',
    ].join('\n'),
    replace: [
      '  async waitForComposer(timeoutMs = 90000) {',
      '    const p = await this.requirePage()',
      '    const auth = await this.checkAuth()',
      '    if (!auth.ok) {',
      '      let ready = false',
      '      try {',
      "        await p.locator(SELECTORS.editor).first().waitFor({ state: 'visible', timeout: 3000 })",
      '        ready = true',
      '      } catch { /* no composer: almost certainly signed out */ }',
      '      if (!ready) {',
      '        throw new Error(',
      "          'Muse is not logged in (loggedIn=false). Call muse_login, complete the sign-in in the Chrome window that opens, then call muse_login again before retrying.',",
      '        )',
      '      }',
      '    }',
    ].join('\n'),
  },
  {
    name: 'close usa el cierre comun y restaura el modo',
    count: 1,
    find: [
      '  async close() {',
      '    if (this.browser) {',
      '      // CDP-attached: disconnect only, never kill the user\'s browser.',
      '      await this.browser.close().catch(() => {})',
      '      this.browser = null',
      '      this.ctx = null',
      '      this.page = null',
      '      return { ok: true, disconnected: true }',
      '    }',
      '    if (this.ctx) {',
      '      await this.ctx.close().catch(() => {})',
      '      this.ctx = null',
      '      this.page = null',
      '    }',
      '    return { ok: true }',
      '  }',
    ].join('\n'),
    replace: [
      '  async close() {',
      '    const wasAttached = !!this.browser',
      '    // CDP-attached: _closeBrowser disconnects only, never kills',
      "    // the user's browser.",
      '    await this._closeBrowser()',
      '    this.headless = HEADLESS',
      '    return wasAttached ? { ok: true, disconnected: true } : { ok: true }',
      '  }',
    ].join('\n'),
  },
]

// v2: la v1 se podia quedar trabada sin abrir ventana y sin decir
// donde (cerrar el Chrome headless, relanzarlo o revisar la sesion
// no tenian timeout). La v2 pone timeout y registro de etapa en
// cada paso, lanza directo con ventana si el navegador no esta
// corriendo en vez de abrir headless para cerrarlo, y ya no mete
// el login en la cola serial de chat. Estos reemplazos se aplican
// sobre la v1 ya instalada, o justo despues de la v1 en una
// instalacion limpia, asi el resultado final siempre es v2.
const UPGRADE_PATCHES = [
  {
    name: 'marcador v2',
    count: 1,
    find: 'mcp-MuseOC login patch v1',
    replace: 'mcp-MuseOC login patch v2',
  },
  {
    name: 'bandera de login en curso',
    count: 1,
    find: [
      '    this.headless = HEADLESS',
      '    this._switchingBrowser = false',
    ].join('\n'),
    replace: [
      '    this.headless = HEADLESS',
      '    this._switchingBrowser = false',
      '    this._loginInProgress = false',
    ].join('\n'),
  },
  {
    name: 'checkAuth con timeout',
    count: 1,
    find: [
      '  /** Cookie-based auth probe performed from inside the page origin. */',
      '  async checkAuth() {',
      '    const p = await this.requirePage()',
      '    try {',
      '      const r = await p.evaluate(async () => {',
      '        try {',
      "          const res = await fetch('/api/auth/check', {",
      "            method: 'POST',",
      "            headers: { 'content-type': 'application/json' },",
      "            body: '{}',",
      "            credentials: 'same-origin',",
      '          })',
      '          const j = await res.json().catch(() => null)',
      '          return { status: res.status, ok: !!(j && j.ok), viewerId: (j && j.viewer_id) || null }',
      '        } catch (e) {',
      '          return { status: 0, ok: false, error: String(e) }',
      '        }',
      '      })',
      '      return r',
      '    } catch (e) {',
      '      return { status: 0, ok: false, error: String(e) }',
      '    }',
      '  }',
    ].join('\n'),
    replace: [
      '  /** Cookie-based auth probe performed from inside the page origin. */',
      '  async checkAuth() {',
      '    const p = await this.requirePage()',
      '    try {',
      '      const probe = p.evaluate(async () => {',
      '        const controller = new AbortController()',
      '        const timer = setTimeout(() => controller.abort(), 5000)',
      '        try {',
      "          const res = await fetch('/api/auth/check', {",
      "            method: 'POST',",
      "            headers: { 'content-type': 'application/json' },",
      "            body: '{}',",
      "            credentials: 'same-origin',",
      '            signal: controller.signal,',
      '          })',
      '          const j = await res.json().catch(() => null)',
      '          return { status: res.status, ok: !!(j && j.ok), viewerId: (j && j.viewer_id) || null }',
      '        } catch (e) {',
      '          return { status: 0, ok: false, error: String(e) }',
      '        } finally {',
      '          clearTimeout(timer)',
      '        }',
      '      })',
      '      const timeout = sleep(7000).then(() => ({',
      "        status: 0, ok: false, error: 'auth check timed out after 7000ms',",
      '      }))',
      '      return await Promise.race([probe, timeout])',
      '    } catch (e) {',
      '      return { status: 0, ok: false, error: String(e) }',
      '    }',
      '  }',
    ].join('\n'),
  },
  {
    name: 'gotoApp con timeout configurable',
    count: 1,
    find: [
      '  async gotoApp() {',
      '    const p = await this.requirePage()',
      "    if (!p.url().startsWith('https://muse.ai')) {",
      "      await p.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: LAUNCH_TIMEOUT })",
      '    }',
      '    return p',
      '  }',
    ].join('\n'),
    replace: [
      '  async gotoApp(timeoutMs = LAUNCH_TIMEOUT) {',
      '    const p = await this.requirePage()',
      "    if (!p.url().startsWith('https://muse.ai')) {",
      "      await p.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: timeoutMs })",
      '    }',
      '    return p',
      '  }',
    ].join('\n'),
  },
  {
    name: 'ayudantes de timeout y registro de etapa',
    count: 1,
    find: '  async _closeBrowser() {',
    replace: [
      '  _logLogin(stage, extra) {',
      "    console.error('[muse-login]', stage, extra || '')",
      '  }',
      '',
      '  async _withTimeout(promise, ms, label) {',
      '    let timer = null',
      '    try {',
      '      return await Promise.race([',
      '        promise,',
      '        new Promise((_, reject) => {',
      '          timer = setTimeout(',
      "            () => reject(new Error(label + ' timed out after ' + ms + 'ms')),",
      '            ms,',
      '          )',
      '        }),',
      '      ])',
      '    } finally {',
      '      if (timer) clearTimeout(timer)',
      '    }',
      '  }',
      '',
      '  async _closeBrowser() {',
    ].join('\n'),
  },
  {
    name: 'cierre de navegador con timeout',
    count: 1,
    find: [
      '  async _closeBrowser() {',
      '    const browser = this.browser',
      '    const ctx = this.ctx',
      '    this.browser = null',
      '    this.ctx = null',
      '    this.page = null',
      '    if (browser) await browser.close().catch(() => {})',
      '    else if (ctx) await ctx.close().catch(() => {})',
      '  }',
    ].join('\n'),
    replace: [
      '  async _closeBrowser() {',
      '    const browser = this.browser',
      '    const ctx = this.ctx',
      '    this.browser = null',
      '    this.ctx = null',
      '    this.page = null',
      '    if (!browser && !ctx) return',
      "    this._logLogin('closing-browser')",
      '    const closing = browser ? browser.close() : ctx.close()',
      '    await this._withTimeout(',
      '      Promise.resolve(closing).catch(() => {}),',
      '      8000,',
      "      'closing browser',",
      '    ).catch((e) => this._logLogin(\'close-timeout\', e.message))',
      "    this._logLogin('browser-closed')",
      '  }',
    ].join('\n'),
  },
  {
    name: 'relanzamiento con timeout y reintento por candado',
    count: 1,
    find: [
      '  /** Close the browser and relaunch it in the given mode, same profile. */',
      '  async _restartBrowser(headless) {',
      '    this._switchingBrowser = true',
      '    try {',
      '      await this._closeBrowser()',
      '      await sleep(700)',
      '      this.headless = headless',
      '      await this.launch()',
      '    } finally {',
      '      this._switchingBrowser = false',
      '    }',
      '  }',
    ].join('\n'),
    replace: [
      '  /** Close the browser and relaunch it in the given mode, same profile. */',
      '  async _restartBrowser(headless) {',
      '    this._switchingBrowser = true',
      '    try {',
      '      await this._closeBrowser()',
      '      await sleep(1000)',
      '      this.headless = headless',
      "      this._logLogin('launching-browser', 'headless=' + headless)",
      '      try {',
      "        await this._withTimeout(this.launch(), 30000, 'launching browser')",
      '      } catch (e) {',
      '        const msg = String((e && e.message) || e)',
      '        if (!/singleton|lock|profile|already running|browser is already/i.test(msg)) throw e',
      "        this._logLogin('launch-locked-retry', msg)",
      '        await sleep(2500)',
      "        await this._withTimeout(this.launch(), 30000, 'launching browser (retry)')",
      '      }',
      "      this._logLogin('browser-launched', 'headless=' + headless)",
      '    } finally {',
      '      this._switchingBrowser = false',
      '    }',
      '  }',
    ].join('\n'),
  },
  {
    name: 'fin de login sin colgarse al regresar a headless',
    count: 1,
    find: [
      '  async _finishLogin(auth) {',
      '    const canSwitch = !process.env.MUSE_CDP && !this.browser',
      '    if (HEADLESS && this.headless === false && canSwitch) {',
      '      await this._restartBrowser(true)',
      '      const after = await this.checkAuth()',
      '      return {',
      '        loggedIn: after.ok,',
      '        viewerId: after.viewerId || null,',
      '        headlessRestored: true,',
      '        loginWindowOpen: false,',
      '      }',
      '    }',
      '    return { loggedIn: true, viewerId: auth.viewerId || null, loginWindowOpen: false }',
      '  }',
    ].join('\n'),
    replace: [
      '  async _finishLogin(auth) {',
      '    const canSwitch = !process.env.MUSE_CDP && !this.browser',
      '    if (HEADLESS && this.headless === false && canSwitch) {',
      '      try {',
      '        await this._restartBrowser(true)',
      '      } catch (e) {',
      "        this._logLogin('restore-headless-failed', e.message)",
      '        return {',
      '          loggedIn: true,',
      '          viewerId: auth.viewerId || null,',
      '          headlessRestored: false,',
      '          loginWindowOpen: this.isRunning() && this.headless === false,',
      '          warning: String((e && e.message) || e),',
      '        }',
      '      }',
      '      const after = await this.checkAuth()',
      '      return {',
      '        loggedIn: after.ok,',
      '        viewerId: after.viewerId || null,',
      '        headlessRestored: true,',
      '        loginWindowOpen: false,',
      '      }',
      '    }',
      '    return { loggedIn: true, viewerId: auth.viewerId || null, loginWindowOpen: false }',
      '  }',
    ].join('\n'),
  },
  {
    name: 'login v2 con etapas, timeouts y sin cola serial',
    count: 1,
    find: [
      '  async _login(timeoutMs = 300000) {',
      '    await this.gotoApp()',
      '    let auth = await this.checkAuth()',
      '    if (auth.ok) return this._finishLogin(auth)',
      '',
      '    const canOpenWindow = !process.env.MUSE_CDP && !this.browser',
      '    let openedNow = false',
      '    if (HEADLESS && this.headless && canOpenWindow) {',
      '      await this._restartBrowser(false)',
      '      openedNow = true',
      '    } else {',
      '      await this.gotoApp()',
      '    }',
      '',
      '    // Short grace poll only right after opening the window, in',
      '    // case sign-in completes immediately. Never block for minutes.',
      '    const graceMs = openedNow ? Math.min(timeoutMs, 15000) : 0',
      '    const deadline = Date.now() + graceMs',
      '    while (Date.now() < deadline) {',
      '      if (!this.isRunning()) break',
      '      auth = await this.checkAuth()',
      '      if (auth.ok) return this._finishLogin(auth)',
      '      await sleep(1000)',
      '    }',
      '',
      '    if (!this.isRunning()) {',
      '      this.headless = HEADLESS',
      '      return {',
      '        loggedIn: false,',
      '        loginWindowOpen: false,',
      "        hint: 'The login window was closed before sign-in finished. Call muse_login again to reopen it.',",
      '      }',
      '    }',
      '    return {',
      '      loggedIn: false,',
      '      loginWindowOpen: this.headless === false,',
      "      hint: 'Complete the Meta sign-in in the opened Chrome window, then call muse_login again to close it and return to headless mode.',",
      '    }',
      '  }',
      '',
      '  async login(timeoutMs = 300000) {',
      '    return this._serial(() => this._login(timeoutMs))',
      '  }',
    ].join('\n'),
    replace: [
      '  async _loginOnce(timeoutMs = 300000) {',
      '    const canOpenWindow = !process.env.MUSE_CDP && !this.browser',
      "    this._logLogin('start', 'running=' + this.isRunning() + ' headless=' + this.headless)",
      '    let openedNow = false',
      '    try {',
      '      if (!this.isRunning()) {',
      '        // Fresh start: launch straight into the login window',
      '        // instead of opening headless just to close it again.',
      '        if (HEADLESS && canOpenWindow) {',
      '          this.headless = false',
      "          this._logLogin('launching-login-window')",
      "          await this._withTimeout(this.launch(), 30000, 'launching login window')",
      '          openedNow = true',
      '        } else {',
      '          await this.gotoApp(20000)',
      '        }',
      '      } else {',
      '        const auth = await this.checkAuth()',
      "        this._logLogin('auth-checked', 'ok=' + auth.ok)",
      '        if (auth.ok) return this._finishLogin(auth)',
      '        if (HEADLESS && this.headless && canOpenWindow) {',
      '          await this._restartBrowser(false)',
      '          openedNow = true',
      '        } else {',
      '          await this.gotoApp(20000).catch((e) =>',
      "            this._logLogin('goto-failed', e.message),",
      '          )',
      '        }',
      '      }',
      '    } catch (e) {',
      "      this._logLogin('open-window-failed', e.message)",
      '      if (this.isRunning() && this.headless === false) {',
      '        return {',
      '          loggedIn: false,',
      '          loginWindowOpen: true,',
      '          warning: String((e && e.message) || e),',
      "          hint: 'The login window is open even though loading reported an error. Complete the Meta sign-in there, then call muse_login again.',",
      '        }',
      '      }',
      '      return {',
      '        loggedIn: false,',
      '        loginWindowOpen: false,',
      '        error: String((e && e.message) || e),',
      "        hint: 'Could not open the login window. Call muse_status and report its result plus this error; the profile may be locked by another Chrome or bridge process.',",
      '      }',
      '    }',
      '',
      '    // Short grace poll only right after opening the window, in',
      '    // case sign-in completes immediately. Never block for minutes.',
      '    const graceMs = openedNow ? Math.min(timeoutMs, 5000) : 0',
      '    const deadline = Date.now() + graceMs',
      '    while (Date.now() < deadline) {',
      '      if (!this.isRunning()) break',
      '      const auth = await this.checkAuth()',
      '      if (auth.ok) return this._finishLogin(auth)',
      '      await sleep(1000)',
      '    }',
      '',
      '    if (!this.isRunning()) {',
      '      this.headless = HEADLESS',
      '      return {',
      '        loggedIn: false,',
      '        loginWindowOpen: false,',
      "        hint: 'The login window was closed before sign-in finished. Call muse_login again to reopen it.',",
      '      }',
      '    }',
      "    this._logLogin('window-open', 'waiting for user sign-in')",
      '    return {',
      '      loggedIn: false,',
      '      loginWindowOpen: this.headless === false,',
      "      hint: 'Complete the Meta sign-in in the opened Chrome window, then call muse_login again to close it and return to headless mode.',",
      '    }',
      '  }',
      '',
      '  async login(timeoutMs = 300000) {',
      '    if (this._loginInProgress) {',
      '      return {',
      '        loggedIn: false,',
      '        loginWindowOpen: this.isRunning() && this.headless === false,',
      "        hint: 'A muse_login call is already in progress. Wait for it to return, then call muse_login again after signing in.',",
      '      }',
      '    }',
      '    this._loginInProgress = true',
      '    try {',
      '      return await this._loginOnce(timeoutMs)',
      '    } finally {',
      '      this._loginInProgress = false',
      '    }',
      '  }',
    ].join('\n'),
  },
]

const SERVER_PATCHES = [
  {
    name: 'descripcion de MUSE_HEADLESS',
    count: 1,
    find: ' *   MUSE_HEADLESS=1    run headless (login must be done beforehand)',
    replace:
      ' *   MUSE_HEADLESS=1    run headless (muse_login still opens a\n' +
      ' *                      window for sign-in, then returns to headless)',
  },
  {
    name: 'descripcion de muse_login',
    count: 1,
    find:
      "      description: 'Open muse.ai in the dedicated Chrome window and wait for Meta sign-in to complete. Use when muse_status reports loggedIn=false.',",
    replace:
      "      description: 'Open a visible Chrome window for Meta sign-in, even when the server runs headless, and return immediately. After signing in, call muse_login again to close the window and return to headless mode. Use when muse_status reports loggedIn=false.',",
  },
  {
    name: 'descripcion de timeout_sec de login',
    count: 1,
    find:
      "        timeout_sec: z.number().int().positive().max(900).optional().describe('How long to wait for login (default 300).'),",
    replace:
      "        timeout_sec: z.number().int().positive().max(900).optional().describe('Grace seconds to wait for an immediate sign-in after opening the window, capped at 15 (default 300).'),",
  },
]

function countOccurrences(text, needle) {
  return text.split(needle).length - 1
}

function planFile(path, patches, doneMarker) {
  const original = readFileSync(path, 'utf8')
  if (doneMarker && original.includes(doneMarker)) {
    return { path, state: 'already', original }
  }
  let next = original
  const problems = []
  for (const patch of patches) {
    const found = countOccurrences(next, patch.find)
    if (found !== patch.count) {
      problems.push(
        'ancla "' + patch.name + '": esperaba ' + patch.count + ', encontre ' + found,
      )
      continue
    }
    next = next.split(patch.find).join(patch.replace)
  }
  // El marcador va en el driver; en el servidor la senal de parche
  // aplicado es la descripcion nueva de muse_login.
  if (problems.length) return { path, state: 'mismatch', original, problems }
  return { path, state: 'ready', original, next }
}

function syntaxOk(path) {
  const r = spawnSync(process.execPath, ['--check', path], { encoding: 'utf8' })
  return r.status === 0 ? null : (r.stderr || r.stdout || 'node --check fallo').trim()
}

function applyToBridge(dir, checkOnly) {
  const driverPath = join(dir, 'muse-driver.mjs')
  const serverPath = join(dir, 'muse-server.mjs')
  for (const p of [driverPath, serverPath]) {
    if (!existsSync(p)) {
      console.error('FALTA ' + p + ' (esa carpeta no es el puente Muse-Chat-MCP)')
      return false
    }
  }

  const driverText = readFileSync(driverPath, 'utf8')
  const driverPatches = driverText.includes(MARKER)
    ? UPGRADE_PATCHES
    : [...DRIVER_PATCHES, ...UPGRADE_PATCHES]
  const driver = planFile(driverPath, driverPatches, MARKER_V2)
  // El servidor no lleva el marcador; si el driver ya esta parcheado
  // y el servidor ya trae la descripcion nueva, todo esta aplicado.
  const serverText = readFileSync(serverPath, 'utf8')
  const serverDone = serverText.includes('return to headless mode. Use when muse_status')
  const server = serverDone
    ? { path: serverPath, state: 'already', original: serverText }
    : planFile(serverPath, SERVER_PATCHES)

  let ok = true
  for (const plan of [driver, server]) {
    if (plan.state === 'already') {
      console.log('YA APLICADO  ' + plan.path)
    } else if (plan.state === 'mismatch') {
      ok = false
      console.error('NO COINCIDE  ' + plan.path)
      for (const problem of plan.problems) console.error('  - ' + problem)
      console.error('  No se escribio nada. El puente instalado es otra version;')
      console.error('  reporta estas anclas antes de editar a mano.')
    } else {
      console.log('LISTO PARA PARCHEAR  ' + plan.path)
    }
  }
  if (!ok || checkOnly) return ok

  const written = []
  for (const plan of [driver, server]) {
    if (plan.state !== 'ready') continue
    let backup = plan.path + '.bak-login-patch'
    if (existsSync(backup)) backup = backup + '-' + Date.now()
    copyFileSync(plan.path, backup)
    plan.backup = backup
    const tmp = plan.path + '.tmp-login-patch'
    writeFileSync(tmp, plan.next)
    renameSync(tmp, plan.path)
    written.push(plan)
  }

  for (const plan of written) {
    const error = syntaxOk(plan.path)
    if (error) {
      console.error('SINTAXIS INVALIDA en ' + plan.path + ', restaurando respaldo.')
      console.error(error)
      for (const p of written) copyFileSync(p.backup, p.path)
      return false
    }
  }
  console.log('OK  ' + dir + ' (respaldo en *.bak-login-patch)')
  return true
}

const args = process.argv.slice(2)
const checkOnly = args.includes('--check')
let dirs = args.filter((a) => a !== '--check').map((a) => resolve(a))
if (!dirs.length) {
  dirs = ['Muse-Chat-MCP', 'Muse-Chat-MCP-2']
    .map((d) => resolve(d))
    .filter((d) => existsSync(join(d, 'muse-driver.mjs')))
}
if (!dirs.length) {
  console.error('No encontre Muse-Chat-MCP ni Muse-Chat-MCP-2 en ' + process.cwd())
  console.error('Uso: node scripts/apply-login-patch.mjs [--check] [carpetaPuente ...]')
  process.exit(2)
}

let allOk = true
for (const dir of dirs) {
  if (!applyToBridge(dir, checkOnly)) allOk = false
}
if (allOk && !checkOnly) {
  console.log('')
  console.log('Siguiente paso: reinicia OpenCode por completo para que el MCP')
  console.log('cargue el codigo nuevo. La configuracion se queda en')
  console.log('MUSE_HEADLESS="1"; llama a muse_login y se abrira la ventana')
  console.log('de login. Al terminar de iniciar sesion, llama a muse_login')
  console.log('otra vez para cerrarla y regresar a headless.')
}
process.exit(allOk ? 0 : 1)
