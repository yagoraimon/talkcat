/*
 * TalkcatLive: signaling transport (MQTT 3.1.1, QoS 0) for P2P lives.
 * The broker only sees AES-GCM ciphertext; video never goes through it.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { app, BrowserWindow, IpcMainInvokeEvent, WebContents } from "electron";
import { connect as netConnect, Socket } from "net";
import { connect as tlsConnect } from "tls";

const KEEPALIVE_S = 30;
const MAX_PACKET = 128 * 1024;

interface Link {
    url: string;
    sock: Socket | null;
    connected: boolean;
    buf: Buffer;
    retry: NodeJS.Timeout | null;
    ping: NodeJS.Timeout | null;
    delay: number;
}

let links: Link[] = [];
let topic = "";
let sender: WebContents | null = null;
let stopped = true;
let tracking = false;
let shown: boolean | null = null;

function str(s: string) {
    const b = Buffer.from(s, "utf8");
    const l = Buffer.alloc(2);
    l.writeUInt16BE(b.length);
    return Buffer.concat([l, b]);
}

function varint(n: number) {
    const out: number[] = [];
    do {
        let d = n % 128;
        n = Math.floor(n / 128);
        if (n > 0) d |= 128;
        out.push(d);
    } while (n > 0);
    return Buffer.from(out);
}

const packet = (header: number, body: Buffer) => Buffer.concat([Buffer.from([header]), varint(body.length), body]);

function parseBroker(url: string) {
    const m = /^(mqtts?):\/\/([^/:\s]+)(?::(\d+))?\/?$/i.exec(url.trim());
    if (!m) return null;
    const tls = m[1].toLowerCase() === "mqtts";
    return { tls, host: m[2], port: m[3] ? Number(m[3]) : tls ? 8883 : 1883 };
}

function notify() {
    const n = links.filter(l => l.connected).length;
    run(`Vencord.Plugins.plugins.TalkcatLive.onTransport(${n},${links.length})`);
}

function run(js: string) {
    if (!sender || sender.isDestroyed()) return;
    sender.executeJavaScript(js, true).catch(() => { });
}

// The page can't tell by itself: with backgroundThrottling off, document.visibilityState stays "visible" while minimized
function reportShown() {
    const now = BrowserWindow.getAllWindows().some(w => w.isVisible() && !w.isMinimized());
    if (now === shown) return;
    shown = now;
    run(`Vencord.Plugins.plugins.TalkcatLive.onShown(${now})`);
}

function trackWindow(w: BrowserWindow) {
    for (const e of ["minimize", "restore", "hide", "show", "focus", "closed"]) w.on(e as "show", () => setImmediate(reportShown));
}

function trackWindows() {
    if (!tracking) {
        tracking = true;
        BrowserWindow.getAllWindows().forEach(trackWindow);
        app.on("browser-window-created", (_, w) => trackWindow(w));
    }
    shown = null;
    reportShown();
}

function teardown(l: Link) {
    if (l.ping) clearInterval(l.ping);
    l.ping = null;
    l.connected = false;
    l.sock?.removeAllListeners();
    l.sock?.destroy();
    l.sock = null;
}

function scheduleRetry(l: Link) {
    if (stopped || l.retry) return;
    l.retry = setTimeout(() => {
        l.retry = null;
        open(l);
    }, l.delay);
    l.delay = Math.min(l.delay * 2, 60_000);
}

function handle(l: Link, type: number, body: Buffer) {
    if (type === 2) { // CONNACK
        if (body[1] !== 0) return l.sock?.destroy(new Error("connack " + body[1]));
        l.connected = true;
        l.delay = 2000;
        const id = Buffer.from([0, 1]);
        l.sock?.write(packet(0x82, Buffer.concat([id, str(topic), Buffer.from([0])])));
        l.ping = setInterval(() => l.sock?.write(Buffer.from([0xC0, 0])), KEEPALIVE_S * 500);
        notify();
    } else if (type === 3) { // PUBLISH (QoS 0 only is subscribed)
        const tl = body.readUInt16BE(0);
        const t = body.subarray(2, 2 + tl).toString("utf8");
        if (t !== topic) return;
        const payload = body.subarray(2 + tl).toString("base64");
        run(`Vencord.Plugins.plugins.TalkcatLive.onSignal(${JSON.stringify(payload)})`);
    }
}

function feed(l: Link, chunk: Buffer) {
    l.buf = Buffer.concat([l.buf, chunk]);
    for (; ;) {
        if (l.buf.length < 2) return;
        let len = 0, mul = 1, i = 1, b: number;
        do {
            if (i >= l.buf.length) return;
            b = l.buf[i++];
            len += (b & 127) * mul;
            mul *= 128;
            if (mul > 128 ** 4) return l.sock?.destroy(new Error("bad length"));
        } while (b & 128);
        if (len > MAX_PACKET) return l.sock?.destroy(new Error("too large"));
        if (l.buf.length < i + len) return;
        const type = l.buf[0] >> 4;
        const body = l.buf.subarray(i, i + len);
        l.buf = l.buf.subarray(i + len);
        handle(l, type, body);
    }
}

function open(l: Link) {
    const br = parseBroker(l.url);
    if (!br) return;
    teardown(l);
    const sock = br.tls
        ? tlsConnect({ host: br.host, port: br.port, servername: br.host })
        : netConnect({ host: br.host, port: br.port });
    l.sock = sock;
    l.buf = Buffer.alloc(0);
    sock.setNoDelay(true);
    sock.setTimeout(20_000, () => sock.destroy(new Error("timeout")));
    sock.once(br.tls ? "secureConnect" : "connect", () => {
        const clientId = "tc-" + Math.random().toString(16).slice(2, 12);
        const vh = Buffer.concat([str("MQTT"), Buffer.from([4, 2, 0, KEEPALIVE_S])]);
        sock.write(packet(0x10, Buffer.concat([vh, str(clientId)])));
    });
    sock.on("data", (d: Buffer) => feed(l, d));
    sock.on("error", () => { });
    sock.on("close", () => {
        const was = l.connected;
        teardown(l);
        if (was) notify();
        scheduleRetry(l);
    });
}

export function start(event: IpcMainInvokeEvent, brokers: string[], t: string) {
    stop();
    sender = event.sender;
    topic = t;
    stopped = false;
    links = brokers.filter(u => parseBroker(u)).map(url => ({ url, sock: null, connected: false, buf: Buffer.alloc(0), retry: null, ping: null, delay: 2000 }));
    links.forEach(open);
    notify();
    trackWindows();
}

export function stop() {
    stopped = true;
    for (const l of links) {
        if (l.retry) clearTimeout(l.retry);
        l.retry = null;
        try { if (l.connected) l.sock?.write(Buffer.from([0xE0, 0])); } catch { }
        teardown(l);
    }
    links = [];
}

// payload is base64 ciphertext produced by the renderer
export function publish(_: IpcMainInvokeEvent, payloadB64: string) {
    const payload = Buffer.from(payloadB64, "base64");
    if (payload.length > MAX_PACKET - 512) return false;
    const pkt = packet(0x30, Buffer.concat([str(topic), payload]));
    let sent = false;
    for (const l of links) if (l.connected) { l.sock?.write(pkt); sent = true; }
    return sent;
}
