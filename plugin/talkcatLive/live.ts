/*
 * TalkcatLive core: encrypted signaling over MQTT + WebRTC P2P streams.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { UserStore } from "@webpack/common";

import { settings } from "./settings";
import { maxKbps, needsRewatch, samePresence, validThumb } from "./view";

export type Kind = "screen" | "cam";
type Native = {
    start(brokers: string[], topic: string): Promise<void>;
    stop(): Promise<void>;
    publish(payloadB64: string): Promise<boolean>;
};

export interface Peer { sid: string; uid: string; name: string; screen: boolean; cam: boolean; seen: number; away?: boolean; screenSince?: number; camSince?: number; }
export interface Watch { key: string; sid: string; kind: Kind; stream: MediaStream | null; state: string; }

const PEER_TTL = 45_000;
const PRESENCE_EVERY = 15_000;
const MAX_SKEW = 5 * 60_000;

export const sid = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
export const peers = new Map<string, Peer>();
export const watches = new Map<string, Watch>();
export const local: Record<Kind, MediaStream | null> = { screen: null, cam: null };
export const thumbs = new Map<string, string>(); // streamer sid -> JPEG data URL
const THUMB_EVERY = 60_000;
let thumbTimer: ReturnType<typeof setInterval> | undefined;
export const transport = { up: 0, total: 0, ready: false, error: "" };

let native: Native;
let key: CryptoKey | null = null;
let topicBytes = new Uint8Array();
let presenceTimer: ReturnType<typeof setInterval> | undefined;
let configureToken = 0;
let shown = true; // any app window on screen
let away = false;
const seen = new Map<string, number>();
const out = new Map<string, { pc: RTCPeerConnection; pending: RTCIceCandidateInit[]; }>(); // streamer side, key kind:viewerSid
const inn = new Map<string, { pc: RTCPeerConnection; pending: RTCIceCandidateInit[]; }>(); // viewer side, key kind:streamerSid

let version = 0;
const listeners = new Set<() => void>();
export const subscribe = (cb: () => void) => (listeners.add(cb), () => void listeners.delete(cb));
export const getVersion = () => version;
const changed = () => { version++; listeners.forEach(l => l()); };
export const refresh = () => changed();

const enc = new TextEncoder();
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, "0")).join("");
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

const me = () => {
    const u = UserStore.getCurrentUser();
    return { uid: u?.id ?? "", name: (u as any)?.globalName || u?.username || "?" };
};

async function derive(password: string, scope: string) {
    const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
        { name: "PBKDF2", hash: "SHA-256", iterations: 200_000, salt: enc.encode("talkcat/v1/" + scope) }, base, 384));
    return {
        key: await crypto.subtle.importKey("raw", bits.slice(0, 32), "AES-GCM", false, ["encrypt", "decrypt"]),
        topic: "talkcat/v1/" + hex(bits.slice(32, 48))
    };
}

async function seal(msg: object) {
    if (!key) return false;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: topicBytes }, key, enc.encode(JSON.stringify(msg))));
    const all = new Uint8Array(12 + ct.length);
    all.set(iv); all.set(ct, 12);
    return native.publish(b64(all));
}

const send = (type: string, data: Record<string, unknown> = {}) =>
    seal({ id: crypto.randomUUID(), ts: Date.now(), from: sid, type, ...data });

export async function configure(n: Native) {
    native = n;
    const token = ++configureToken;
    await native.stop();
    key = null;
    transport.ready = false;
    transport.error = "";
    const { password, guildId, brokers } = settings.store;
    if (!password.trim()) { transport.error = "Defina a senha da sala nas configurações do plugin."; changed(); return; }
    const list = brokers.split(",").map(s => s.trim()).filter(Boolean);
    if (!list.length) { transport.error = "Nenhum broker configurado."; changed(); return; }
    const d = await derive(password.trim(), guildId.trim() || "global");
    if (token !== configureToken) return;
    key = d.key;
    topicBytes = enc.encode(d.topic);
    await native.start(list, d.topic);
    transport.ready = true;
    clearInterval(presenceTimer);
    presenceTimer = setInterval(tick, PRESENCE_EVERY);
    setTimeout(announce, 1500);
    changed();
}

export async function shutdown() {
    configureToken++;
    clearInterval(presenceTimer);
    stopKind("screen");
    stopKind("cam");
    for (const w of [...watches.values()]) unwatch(w.sid, w.kind);
    if (native) await native.stop();
    peers.clear();
    key = null;
    transport.ready = false;
    changed();
}

export function onTransport(up: number, total: number) {
    transport.up = up;
    transport.total = total;
    if (up > 0) setTimeout(announce, 500);
    changed();
}

function announce() {
    const { uid, name } = me();
    send("presence", { uid, name, screen: !!local.screen, cam: !!local.cam, away });
}

export function onShown(value: boolean) {
    shown = value;
    updateAway();
}

// a video in picture-in-picture is still being watched with the app minimized
export function updateAway() {
    const now = !shown && !document.pictureInPictureElement;
    if (now === away) return;
    away = now;
    announce();
}

function tick() {
    announce();
    const now = Date.now();
    let gone = false;
    for (const [s, p] of peers) {
        if (now - p.seen > PEER_TTL) {
            gone = true;
            peers.delete(s);
            thumbs.delete(s);
            closeWatchesOf(s);
        }
    }
    // one lost message must not leave a camera dead for the whole call
    for (const w of [...watches.values()]) if (w.kind === "cam" && needsRewatch(w)) watch(w.sid, w.kind);
    for (const [id, t] of seen) if (now - t > MAX_SKEW * 2) seen.delete(id);
    if (gone) changed();
}

export async function onSignal(payloadB64: string) {
    if (!key) return;
    let msg: any;
    try {
        const all = unb64(payloadB64);
        if (all.length < 29) return;
        const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12), additionalData: topicBytes }, key, all.slice(12));
        msg = JSON.parse(new TextDecoder().decode(pt));
    } catch { return; }
    if (typeof msg?.id !== "string" || typeof msg.from !== "string" || msg.from === sid) return;
    if (Math.abs(Date.now() - Number(msg.ts)) > MAX_SKEW || seen.has(msg.id)) return;
    seen.set(msg.id, Date.now());
    if (msg.to && msg.to !== sid) return;
    try { handle(msg); } catch (e) { console.warn("[TalkcatLive]", e); }
}

function handle(m: any) {
    switch (m.type) {
        case "presence": {
            const prev = peers.get(m.from);
            const next: Peer = { sid: m.from, uid: String(m.uid ?? ""), name: String(m.name ?? "?").slice(0, 64), screen: !!m.screen, cam: !!m.cam, seen: Date.now(), away: !!m.away, screenSince: m.screen ? prev?.screenSince ?? Date.now() : undefined, camSince: m.cam ? prev?.camSince ?? Date.now() : undefined };
            peers.set(m.from, next);
            if (!prev) {
                announce();
                const img = thumbs.get(sid);
                if (img) send("thumb", { img });
            }
            syncPause(m.from);
            if (!m.screen) thumbs.delete(m.from);
            for (const w of [...watches.values()]) {
                if (w.sid === m.from && !m[w.kind === "screen" ? "screen" : "cam"]) unwatch(w.sid, w.kind, false);
            }
            if (!samePresence(prev, next)) changed();
            break;
        }
        case "thumb": {
            if (validThumb(m.img)) { thumbs.set(m.from, m.img); changed(); }
            return;
        }
        case "watch": return serve(m.from, m.kind);
        case "offer": return onOffer(m);
        case "answer": return onAnswer(m);
        case "ice": return onIce(m);
        case "bye": return m.role === "viewer" ? closeOut(m.kind + ":" + m.from, false) : unwatch(m.from, m.kind, false);
        case "reject": {
            const w = watches.get(m.kind + ":" + m.from);
            if (w) { w.state = String(m.reason ?? "recusado"); closeIn(w.key, false); changed(); }
        }
    }
}

const iceServers = (): RTCIceServer[] => {
    const s = settings.store;
    const list: RTCIceServer[] = s.stun.split(",").map(x => x.trim()).filter(Boolean).map(urls => ({ urls }));
    if (s.turnUrl.trim()) list.push({ urls: s.turnUrl.split(",").map(x => x.trim()), username: s.turnUser, credential: s.turnPass });
    return list;
};

// ---- streamer side ----

export async function startKind(kind: Kind) {
    if (local[kind]) return;
    const stream = kind === "screen"
        ? await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 60 }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: true })
        : await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    stream.getVideoTracks()[0]?.addEventListener("ended", () => stopKind(kind));
    local[kind] = stream;
    announce();
    if (kind === "screen") {
        sendThumb();
        thumbTimer = setInterval(sendThumb, THUMB_EVERY);
    }
    changed();
}

// plays the stream only until the first frame: a preview left running costs CPU for the whole live
async function sendThumb() {
    const stream = local.screen;
    if (!stream) return;
    const v = document.createElement("video");
    v.muted = true;
    v.srcObject = stream;
    // a captured window that is minimized may never give a frame
    const timeout = setTimeout(() => { v.srcObject = null; }, 5000);
    try {
        await v.play();
        if (local.screen === stream && v.videoWidth) shareThumb(v);
    } catch { } finally {
        clearTimeout(timeout);
        v.srcObject = null;
    }
}

function shareThumb(v: HTMLVideoElement) {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = Math.round(320 * v.videoHeight / v.videoWidth);
    canvas.getContext("2d")?.drawImage(v, 0, 0, canvas.width, canvas.height);
    const img = canvas.toDataURL("image/jpeg", 0.5);
    thumbs.set(sid, img);
    send("thumb", { img });
    changed();
}

export function stopKind(kind: Kind) {
    const s = local[kind];
    if (!s) return;
    s.getTracks().forEach(t => t.stop());
    local[kind] = null;
    if (kind === "screen") {
        clearInterval(thumbTimer);
        thumbs.delete(sid);
    }
    for (const k of [...out.keys()]) if (k.startsWith(kind + ":")) closeOut(k, true);
    announce();
    changed();
}

async function serve(viewer: string, kind: Kind) {
    const stream = local[kind];
    if (!stream || (kind !== "screen" && kind !== "cam")) return;
    const k = kind + ":" + viewer;
    if (out.has(k)) closeOut(k, false);
    const count = [...out.keys()].filter(x => x.startsWith(kind + ":")).length;
    if (count >= Math.max(1, settings.store.maxViewers)) {
        send("reject", { to: viewer, kind, reason: "Transmissão lotada." });
        return;
    }
    const pc = new RTCPeerConnection({ iceServers: iceServers() });
    out.set(k, { pc, pending: [] });
    pc.onicecandidate = e => e.candidate && send("ice", { to: viewer, kind, role: "streamer", c: e.candidate.toJSON() });
    pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed" || pc.connectionState === "closed") closeOut(k, false);
    };
    stream.getTracks().forEach(t => pc.addTrack(t, stream));
    for (const tr of pc.getTransceivers()) {
        if (tr.sender.track?.kind !== "video") continue;
        preferCodec(tr);
        tuneSender(tr.sender, kind);
    }
    await pc.setLocalDescription(await pc.createOffer());
    send("offer", { to: viewer, kind, sdp: pc.localDescription!.sdp });
    changed();
}

const CODEC_ORDER: Record<string, string[]> = {
    auto: ["video/h264", "video/vp9", "video/vp8"],
    h264: ["video/h264"],
    vp9: ["video/vp9"],
    av1: ["video/av1"],
    vp8: ["video/vp8"]
};

function preferCodec(tr: RTCRtpTransceiver) {
    const caps = RTCRtpSender.getCapabilities("video")?.codecs;
    if (!caps) return;
    const order = CODEC_ORDER[settings.store.codec] ?? CODEC_ORDER.auto;
    const rank = (c: RTCRtpCodec) => {
        const i = order.indexOf(c.mimeType.toLowerCase());
        return i === -1 ? order.length : i;
    };
    try { tr.setCodecPreferences([...caps].sort((a, b) => rank(a) - rank(b))); } catch { }
}

function tuneSender(sender: RTCRtpSender, kind: Kind) {
    const p = sender.getParameters();
    p.encodings = p.encodings?.length ? p.encodings : [{}];
    const enc = p.encodings[0] as any;
    enc.maxBitrate = maxKbps(kind, settings.store.bitrateKbps) * 1000;
    enc.scaleResolutionDownBy = 1;
    enc.networkPriority = "high";
    enc.priority = "high";
    (p as any).degradationPreference = settings.store.priority === "fps" ? "maintain-framerate" : "maintain-resolution";
    if (sender.track) (sender.track as any).contentHint = settings.store.priority === "fps" ? "motion" : "detail";
    sender.setParameters(p).catch(() => { });
}

// Chromium reads these per-codec hints from the remote description: start high so the bandwidth estimator doesn't crawl up from ~300 kbps
function withBitrateHints(sdp: string, max: number) {
    const hint = `x-google-min-bitrate=${Math.round(max * 0.3)};x-google-start-bitrate=${Math.round(max * 0.7)};x-google-max-bitrate=${max}`;
    const lines = sdp.split("\r\n");
    const out: string[] = [];
    let video = false;
    const pts = new Set<string>();
    for (const l of lines) {
        if (l.startsWith("m=")) video = l.startsWith("m=video");
        const m = video && /^a=rtpmap:(\d+) (H264|VP8|VP9|AV1)\//i.exec(l);
        if (m) pts.add(m[1]);
    }
    const done = new Set<string>();
    video = false;
    for (const l of lines) {
        if (l.startsWith("m=")) video = l.startsWith("m=video");
        const f = video && /^a=fmtp:(\d+) (.*)$/.exec(l);
        if (f && pts.has(f[1])) {
            out.push(`${l};${hint}`);
            done.add(f[1]);
            continue;
        }
        out.push(l);
        const r = video && /^a=rtpmap:(\d+) /.exec(l);
        if (r && pts.has(r[1]) && !lines.some(x => x.startsWith(`a=fmtp:${r[1]} `))) out.push(`a=fmtp:${r[1]} ${hint}`);
    }
    return out.join("\r\n");
}

async function onAnswer(m: any) {
    const c = out.get(m.kind + ":" + m.from);
    if (!c) return;
    await c.pc.setRemoteDescription({ type: "answer", sdp: withBitrateHints(String(m.sdp), maxKbps(m.kind, settings.store.bitrateKbps)) });
    for (const x of c.pending.splice(0)) await c.pc.addIceCandidate(x).catch(() => { });
    syncPause(m.from);
}

// Stops encoding and sending video to a viewer whose app is minimized; audio goes on.
// Runs again on every presence, so a lost message or failed attempt heals itself.
function syncPause(viewer: string) {
    const active = !peers.get(viewer)?.away;
    for (const [k, c] of out) {
        if (!k.endsWith(":" + viewer)) continue;
        for (const s of c.pc.getSenders()) {
            const p = s.getParameters();
            if (s.track?.kind !== "video" || !p.encodings?.length || p.encodings[0].active === active) continue;
            p.encodings[0].active = active;
            // the viewer may have come back while this was being applied
            s.setParameters(p).then(() => syncPause(viewer), () => { });
        }
    }
}

function closeOut(k: string, notify = true) {
    const c = out.get(k);
    if (!c) return;
    out.delete(k);
    c.pc.close();
    if (notify) {
        const [kind, viewer] = k.split(":");
        send("bye", { to: viewer, kind, role: "streamer" });
    }
    changed();
}

export const viewerCount = (kind: Kind) => [...out.keys()].filter(k => k.startsWith(kind + ":")).length;

// ---- viewer side ----

export function watch(streamer: string, kind: Kind) {
    const k = kind + ":" + streamer;
    const old = watches.get(k);
    if (old && !needsRewatch(old)) return;
    if (old) closeIn(k, false, false);
    const attempt: Watch = { key: k, sid: streamer, kind, stream: null, state: "conectando" };
    watches.set(k, attempt);
    send("watch", { to: streamer, kind });
    setTimeout(() => {
        const w = watches.get(k);
        if (w === attempt && !w.stream && w.state === "conectando") { w.state = "sem resposta"; changed(); }
    }, 20_000);
    changed();
}

async function onOffer(m: any) {
    const k = m.kind + ":" + m.from;
    const w = watches.get(k);
    if (!w) return;
    closeIn(k, false, false);
    const pc = new RTCPeerConnection({ iceServers: iceServers() });
    const c = { pc, pending: [] as RTCIceCandidateInit[] };
    inn.set(k, c);
    pc.onicecandidate = e => e.candidate && send("ice", { to: m.from, kind: m.kind, role: "viewer", c: e.candidate.toJSON() });
    pc.ontrack = e => { w.stream = e.streams[0] ?? new MediaStream([e.track]); w.state = "ao vivo"; changed(); };
    pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed") { w.state = "falhou"; closeIn(k, false); changed(); }
    };
    await pc.setRemoteDescription({ type: "offer", sdp: String(m.sdp) });
    for (const x of c.pending.splice(0)) await pc.addIceCandidate(x).catch(() => { });
    await pc.setLocalDescription(await pc.createAnswer());
    send("answer", { to: m.from, kind: m.kind, sdp: pc.localDescription!.sdp });
}

async function onIce(m: any) {
    const c = m.role === "streamer" ? inn.get(m.kind + ":" + m.from) : out.get(m.kind + ":" + m.from);
    if (!c || !m.c) return;
    if (!c.pc.remoteDescription) c.pending.push(m.c);
    else await c.pc.addIceCandidate(m.c).catch(() => { });
}

function closeIn(k: string, notify = true, drop = true) {
    const c = inn.get(k);
    if (c) { inn.delete(k); c.pc.close(); }
    const w = watches.get(k);
    if (w && drop) {
        w.stream = null;
        if (notify) send("bye", { to: w.sid, kind: w.kind, role: "viewer" });
        if (notify || w.state === "ao vivo") watches.delete(k);
    }
}

const lastIn = new Map<string, { bytes: number; t: number; }>();

export async function viewerStats(key: string) {
    const c = inn.get(key);
    if (!c) return "";
    let txt = "";
    (await c.pc.getStats()).forEach(s => {
        if (s.type !== "inbound-rtp" || s.kind !== "video") return;
        const prev = lastIn.get(key);
        const now = performance.now();
        const mbps = prev ? ` · ${(((s.bytesReceived - prev.bytes) * 8) / ((now - prev.t) / 1000) / 1e6).toFixed(1)} Mbps` : "";
        lastIn.set(key, { bytes: s.bytesReceived, t: now });
        txt = `${s.frameWidth}×${s.frameHeight} · ${Math.round(s.framesPerSecond || 0)} fps${mbps}`;
    });
    return txt;
}

export function unwatch(streamer: string, kind: Kind, notify = true) {
    closeIn(kind + ":" + streamer, notify);
    watches.delete(kind + ":" + streamer);
    changed();
}

function closeWatchesOf(s: string) {
    for (const w of [...watches.values()]) if (w.sid === s) unwatch(w.sid, w.kind, false);
    for (const k of [...out.keys()]) if (k.endsWith(":" + s)) closeOut(k, false);
}
