// A small stand-in for the parts of puppeteer that the browser checks use, talking to Chrome directly over its
// DevTools protocol with Node's own WebSocket (Node 22+). Nothing to install: it needs only a Chrome on the machine
// (CHROME, else google-chrome). Use it by setting PUPPETEER to this file's path.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

class Conn {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.wait = new Map(); this.subs = new Map();
    ws.addEventListener('message', ev => {
      const m = JSON.parse(ev.data);
      if (m.id && this.wait.has(m.id)) {
        const [ok, no] = this.wait.get(m.id); this.wait.delete(m.id);
        return m.error ? no(new Error(m.error.message)) : ok(m.result);
      }
      for (const f of this.subs.get(`${m.sessionId || ''}|${m.method}`) || []) f(m.params);
    });
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((ok, no) => this.wait.set(id, [ok, no]));
  }
  on(sessionId, method, f) {
    const k = `${sessionId || ''}|${method}`;
    this.subs.set(k, [...(this.subs.get(k) || []), f]);
    return () => this.subs.set(k, this.subs.get(k).filter(g => g !== f));
  }
}

class Page {
  constructor(c, sid, tid) { this.c = c; this.sid = sid; this.tid = tid; }
  send(m, p) { return this.c.send(m, p, this.sid); }
  async setViewport({ width, height, deviceScaleFactor = 1, isMobile = false, hasTouch = false }) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: isMobile });
    await this.send('Emulation.setTouchEmulationEnabled', { enabled: hasTouch });
  }
  emulateMediaFeatures(features) { return this.send('Emulation.setEmulatedMedia', { features }); }
  on(ev, f) {
    if (ev === 'pageerror') this.c.on(this.sid, 'Runtime.exceptionThrown', p => f({ message: p.exceptionDetails.exception?.description || p.exceptionDetails.text }));
    if (ev === 'console') this.c.on(this.sid, 'Runtime.consoleAPICalled', p => f({ type: () => p.type, text: () => p.args.map(a => a.value ?? a.description ?? '').join(' ') }));
    if (ev === 'request') this.c.on(this.sid, 'Fetch.requestPaused', p => f({
      url: () => p.request.url,
      method: () => p.request.method,
      continue: () => this.send('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {}),
      abort: () => this.send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'Aborted' }).catch(() => {}),
      respond: ({ status = 200, headers = {}, contentType, body = '' }) => this.send('Fetch.fulfillRequest', {
        requestId: p.requestId, responseCode: status,
        responseHeaders: Object.entries({ ...headers, ...(contentType ? { 'Content-Type': contentType } : {}) }).map(([name, value]) => ({ name, value: String(value) })),
        body: Buffer.from(body).toString('base64'),
      }).catch(() => {}),
    }));
  }
  setRequestInterception(on) { return on ? this.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] }) : this.send('Fetch.disable'); }
  async goto(url, { timeout = 30000 } = {}) {
    let done; const loaded = new Promise(r => { done = r; });
    const off = this.c.on(this.sid, 'Page.loadEventFired', () => done());
    try {
      const r = await this.send('Page.navigate', { url });
      if (r.errorText) throw new Error(`${url}: ${r.errorText}`);
      if (r.loaderId) await Promise.race([loaded, new Promise((_, no) => setTimeout(() => no(new Error(`${url}: load timed out`)), timeout))]);
    } finally { off(); }
  }
  async evaluate(fn, ...args) {
    const r = await this.send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }
  async waitForSelector(sel, { timeout = 30000 } = {}) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (await this.evaluate(s => !!document.querySelector(s), sel)) return;
      await new Promise(r => setTimeout(r, 100));
    }
    throw new Error(`waiting for ${sel} timed out`);
  }
  async screenshot({ path: file, fullPage = false }) {
    const r = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: fullPage });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  }
  select(sel, value) {
    return this.evaluate((s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, sel, value);
  }
  // A real mouse click at the element's centre, as puppeteer does
  async click(sel) {
    const b = await this.evaluate(s => { const e = document.querySelector(s); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await this.send('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
  }
  close() { return this.c.send('Target.closeTarget', { targetId: this.tid }).catch(() => {}); }
}

async function launch({ args = [] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-'));
  const proc = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--mute-audio', ...args, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((ok, no) => {
    let buf = '';
    proc.stderr.on('data', d => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) ok(m[1]); });
    proc.on('exit', code => no(new Error(`Chrome exited (${code}): ${buf.slice(-400)}`)));
    setTimeout(() => no(new Error('Chrome did not start')), 20000);
  });
  const ws = new WebSocket(url);
  await new Promise((ok, no) => { ws.addEventListener('open', ok); ws.addEventListener('error', no); });
  const c = new Conn(ws);
  return {
    async newPage() {
      const { targetId } = await c.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await c.send('Target.attachToTarget', { targetId, flatten: true });
      const p = new Page(c, sessionId, targetId);
      await p.send('Page.enable'); await p.send('Runtime.enable');
      return p;
    },
    async close() {
      await c.send('Browser.close').catch(() => {});
      ws.close();
      // Wait for Chrome to exit before removing its profile: removing it while Chrome is still writing fails with ENOTEMPTY
      const gone = proc.exitCode !== null ? Promise.resolve() : new Promise(ok => proc.once('exit', ok));
      proc.kill();
      await Promise.race([gone, new Promise(ok => setTimeout(ok, 5000))]);
      try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* a leftover temp profile is harmless */ }
    },
  };
}

export default { launch };
