/*
 * TalkcatLive: P2P screen/camera lives for a private group, inside Discord.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { addMemberListDecorator, removeMemberListDecorator } from "@api/MemberListDecorators";
import definePlugin, { PluginNative } from "@utils/types";
import { React, SelectedChannelStore, showToast } from "@webpack/common";

import * as live from "./live";
import { settings } from "./settings";
import { addCallTiles, auto, hosted, startCamSync, statsText, useIsStreaming, useLive, VoicePopout, watchFromList } from "./ui";
import { floatingKeys } from "./view";

const Native = VencordNative.pluginHelpers.TalkcatLive as PluginNative<typeof import("./native")>;
const native = {
    start: (b: string[], t: string) => Native.start(b, t),
    stop: () => Native.stop(),
    publish: (p: string) => Native.publish(p)
};

async function toggle(kind: live.Kind) {
    try {
        if (live.local[kind]) return live.stopKind(kind);
        const channel = SelectedChannelStore.getVoiceChannelId();
        if (!channel) return showToast({ text: "Entre em uma chamada para transmitir.", variant: "critical" });
        await live.startKind(kind);
        // the screen picker can stay open while the call ends
        if (SelectedChannelStore.getVoiceChannelId() !== channel) live.stopKind(kind);
    } catch (e: any) {
        showToast({ text: `Não foi possível transmitir: ${e?.message ?? e}`, variant: "critical" });
    }
}

function statusLine() {
    if (live.transport.error) return live.transport.error;
    if (!live.transport.ready) return "Conectando…";
    return `Sala: ${live.transport.up}/${live.transport.total} brokers · ${live.peers.size} online`;
}

// ---- floating dock: always-visible entry point, independent of Discord's chat bar ----
let dock: { btn: HTMLButtonElement; panel: HTMLDivElement; } | null = null;
let dockOpen = false;

function mkBtn(text: string, onClick: () => void, danger = false) {
    const b = document.createElement("button");
    b.textContent = text;
    b.style.cssText = `display:block;width:100%;text-align:left;margin:2px 0;padding:6px 8px;border:0;border-radius:4px;cursor:pointer;color:#fff;font:13px sans-serif;background:${danger ? "#da373c" : "#4e5058"}`;
    b.onclick = onClick;
    return b;
}

function updateDock() {
    if (!dock) return;
    const active = !!(live.local.screen || live.local.cam);
    const streaming = [...live.peers.values()].filter(p => p.screen || p.cam).length;
    dock.btn.textContent = `${active ? "● " : ""}TalkCat · ${live.peers.size} online${streaming ? ` · ${streaming} ao vivo` : ""}`;
    dock.btn.style.background = active ? "#da373c" : streaming ? "#248046" : "#1e1f22";
    dock.panel.style.display = dockOpen ? "block" : "none";
    if (!dockOpen) return;

    const status = document.createElement("div");
    status.textContent = statusLine();
    status.style.cssText = "color:#b5bac1;font:12px sans-serif;padding:2px 4px 6px";
    const rows: HTMLElement[] = [
        status,
        mkBtn(live.local.screen ? `Parar tela (${live.viewerCount("screen")} vendo)` : "Transmitir tela", () => toggle("screen"), !!live.local.screen),
        mkBtn(live.local.cam ? `Parar câmera (${live.viewerCount("cam")} vendo)` : "Ligar câmera", () => toggle("cam"), !!live.local.cam)
    ];
    const items = [...live.peers.values()].flatMap(p => (["screen", "cam"] as const)
        .filter(k => p[k])
        .map(k => mkBtn(`▶ Assistir ${p.name} (${k === "screen" ? "tela" : "câmera"})`, () => live.watch(p.sid, k))));
    const sep = document.createElement("div");
    sep.style.cssText = "height:1px;background:#3f4147;margin:6px 0";
    rows.push(sep);
    if (items.length) rows.push(...items);
    else {
        const none = document.createElement("div");
        none.textContent = "Ninguém transmitindo agora";
        none.style.cssText = "color:#b5bac1;font:12px sans-serif;padding:2px 4px";
        rows.push(none);
    }
    dock.panel.replaceChildren(...rows);
}

function buildDock() {
    const btn = document.createElement("button");
    btn.style.cssText = "border:0;border-radius:16px;padding:6px 12px;color:#fff;cursor:pointer;font:600 12px sans-serif;box-shadow:0 2px 10px #0008";
    btn.onclick = () => { dockOpen = !dockOpen; updateDock(); };
    const panel = document.createElement("div");
    panel.style.cssText = "display:none;min-width:260px;background:#2b2d31;border:1px solid #3f4147;border-radius:8px;padding:8px;box-shadow:0 4px 20px #0008";
    dock = { btn, panel };
    root!.append(panel, btn);
}

const badgeStyle: React.CSSProperties = {
    marginLeft: 6, padding: "0 6px", borderRadius: 4, fontSize: 10, fontWeight: 700,
    background: "var(--status-danger)", color: "#fff", cursor: "pointer", border: 0, height: 16
};

function Decorator({ user }: { user: { id: string; }; }) {
    useLive();
    const found = [...live.peers.values()].filter(p => p.uid === user.id);
    const buttons = found.flatMap(p => (["screen", "cam"] as const)
        .filter(k => p[k])
        .map(k => (
            <button key={p.sid + k} style={badgeStyle} title="Assistir (TalkcatLive)" onClick={() => live.watch(p.sid, k)}>
                {k === "screen" ? "AO VIVO" : "CÂMERA"}
            </button>
        )));
    return buttons.length ? <>{buttons}</> : null;
}

// ---- viewer overlay (plain DOM, outside Discord's React tree) ----
let root: HTMLDivElement | null = null;
const cards = new Map<string, { el: HTMLDivElement; video: HTMLVideoElement; label: HTMLSpanElement; close: HTMLButtonElement; }>();
let unsub: (() => void) | null = null;

let stopCamSync: (() => void) | undefined;
let statsTimer: ReturnType<typeof setInterval> | undefined;

interface Entry { key: string; stream: MediaStream | null; text: string; muted: boolean; close: () => void; }

function entries(): Entry[] {
    const list: Entry[] = [];
    for (const kind of ["screen", "cam"] as const) {
        const s = live.local[kind];
        if (!s) continue;
        list.push({
            key: "local:" + kind, stream: s, muted: true,
            text: `Você · ${kind === "screen" ? "tela" : "câmera"} · ${live.viewerCount(kind)} vendo`,
            close: () => live.stopKind(kind)
        });
    }
    for (const w of live.watches.values()) {
        const p = live.peers.get(w.sid);
        list.push({
            key: w.key, stream: w.stream, muted: false,
            text: `${p?.name ?? "?"} · ${w.kind === "screen" ? "tela" : "câmera"} · ${w.state}${statsText.get(w.key) ? " · " + statsText.get(w.key) : ""}`,
            close: () => live.unwatch(w.sid, w.kind)
        });
    }
    // whatever already plays inside Discord (or was opened on its own) stays out of the floating window
    const shown = new Set(floatingKeys(list.map(e => e.key), new Set([...hosted.keys(), ...[...auto].map(s => "cam:" + s)])));
    return list.filter(e => shown.has(e.key));
}

function renderOverlay() {
    if (!root) return;
    const list = entries();
    const keys = new Set(list.map(e => e.key));
    for (const [k, c] of cards) {
        if (!keys.has(k)) { c.video.srcObject = null; c.el.remove(); cards.delete(k); }
    }
    updateDock();
    for (const e of list) {
        let c = cards.get(e.key);
        if (!c) {
            const el = document.createElement("div");
            el.style.cssText = "background:#111;border:1px solid #333;border-radius:8px;overflow:hidden;width:480px;max-width:90vw;resize:horizontal;box-shadow:0 4px 20px #0008";
            const bar = document.createElement("div");
            bar.style.cssText = "display:flex;align-items:center;gap:8px;padding:4px 8px;color:#fff;font:12px sans-serif;background:#1e1f22";
            const label = document.createElement("span");
            label.style.flex = "1";
            const fs = document.createElement("button");
            fs.textContent = "⛶";
            fs.title = "Tela cheia";
            const close = document.createElement("button");
            close.textContent = "✕";
            close.title = "Fechar / parar";
            for (const b of [fs, close]) b.style.cssText = "background:none;border:0;color:#fff;cursor:pointer;font-size:14px";
            const video = document.createElement("video");
            video.autoplay = true;
            video.controls = true;
            video.playsInline = true;
            video.muted = e.muted;
            video.style.cssText = "width:100%;display:block;background:#000;aspect-ratio:16/9";
            fs.onclick = () => video.requestFullscreen?.();
            bar.append(label, fs, close);
            el.append(bar, video);
            root.insertBefore(el, dock?.panel ?? null);
            c = { el, video, label, close };
            cards.set(e.key, c);
        }
        c.close.onclick = e.close;
        c.label.textContent = e.text;
        if (c.video.srcObject !== e.stream) c.video.srcObject = e.stream;
    }
}

export default definePlugin({
    name: "TalkcatLive",
    description: "Lives de tela e câmera P2P (WebRTC) para um grupo fechado, com sinalização cifrada por senha.",
    authors: [{ name: "talkcat", id: 0n }],
    settings,
    enabledByDefault: true,
    dependencies: ["MemberListDecoratorsAPI"],

    patches: [
        // "Share your screen" button: the function that opens Discord's go-live picker. Ours replaces it.
        {
            find: "soundshareEnabled:!0})",
            replacement: {
                match: /(?<=\)\{)(?=if\(\i\.isPlatformEmbedded\))/,
                replace: "if($self.openGoLive())return;"
            }
        },
        // Any other entry point that starts a Discord stream (game activity buttons etc.)
        {
            find: 'type:"STREAM_START",streamType:',
            replacement: {
                match: /(\(\i,\i,(\i)\)\{)(?=\i\.\i\.dispatch\(\{type:"STREAM_START")/,
                replace: "$1if($self.onDiscordStreamStart($2))return;"
            }
        },
        // Voice panel screen button: re-render on our state, always clickable, shown as pressed while live
        {
            find: 'location:"RTCConnection"}).videoEnabled',
            replacement: [
                // Regions where Discord flags video as blocked show "denied" icons on both buttons; always show the normal ones
                {
                    match: /!\i\.\i\.useConfig\(\{location:"RTCConnection"\}\)\.videoEnabled/g,
                    replace: "false"
                },
                {
                    match: /function (\i)\((\i)\)\{(let \i,\{channel:\i,canGoLive:\i,enableActivities:\i,disabled:\i\}=\2)/,
                    replace: "function $1($2){$self.useLiveRerender();$3"
                },
                {
                    match: /null==(\i)\?\i\?(\i):\i\.\i:\(\)=>/,
                    replace: "null==$1?$2:()=>"
                },
                {
                    match: /"aria-pressed":null!=(\i),(?=onClick:\i=>\{\(0,\i\.\i\)\(\i,\i\.\i\.STREAM,null==\1\))/,
                    replace: '"aria-pressed":null!=$1||$self.isLive(),'
                },
                {
                    match: /\[(\i\.\i)\]:null!=(\i),(?=\[\i\.\i\]:!\i\|\|\i\}\),\.\.\.)/,
                    replace: "[$1]:null!=$2||$self.isLive(),"
                }
            ]
        },
        // Call view control bar: Discord drops the screen button where video is flagged as blocked
        {
            find: 'location:"CenterControlTray"',
            replacement: [
                {
                    match: /if\(!(\(0,\i\.\i\)\(\[\i\.\i\],\(\)=>\i\.\i\.supports\(\i\.\i\.VIDEO\)\))\)return null;/,
                    replace: "if(!$self.useCallScreenButton($1))return null;"
                },
                {
                    match: /buttonRef:\i,onClick:null!=\i\?\i:\i(?=\})/,
                    replace: "$&,...$self.screenButtonProps()"
                }
            ]
        },
        // Voice channel list: Discord's own "AO VIVO" badge for our streams
        {
            find: 'location:"ConnectedVoiceUser"',
            replacement: {
                match: /(\{\.\.\.(\i),nick:.{0,600}?)isStreaming:(null!=\i&&\i\.channelId===\i\.id),/,
                replace: "$1isStreaming:$self.useIsStreaming($2.user.id)||($3),"
            }
        },
        // Hover card and double click on a user in the voice channel list
        {
            find: /onWatchStream:\i\?\i:void 0,setPopoutRef/,
            replacement: [
                {
                    match: /\(0,(\i)\.jsx\)\((\i\.\i),\{(?=channel:\i,user:\i,onAction:\i,onWatchStream:)/,
                    replace: "(0,$1.jsx)($self.VoicePopout,{Original:$2,"
                },
                {
                    match: /(?<=function \i\(\)\{)(?=if\(!\i\|\|!\(0,\i\.\i\)\((\i),.{0,80}?ownerId:(\i)\.id,)/,
                    replace: "if($self.watchFromList($2.id,$1))return;"
                }
            ]
        },
        // Call grid: our screen tiles and camera videos
        {
            find: /CHANNEL_CALL_VIDEO_GRID_VIEW,properties:/,
            replacement: [
                {
                    match: /(\i)=(\i)\.map\((\i)=>\i=>\(0,\i\.jsx\)\(\i\.\i,\{participant:\3,channel:(\i),.{0,200}?\);(?=\(0,\i\.\i\)\(\{type:)/,
                    replace: "$&$self.addCallTiles($1,$2,$4);"
                },
                {
                    match: /keyExtractor:(\i),(?=paddingTop:64,paddingBottom:64,children:(\i)\})/,
                    replace: "keyExtractor:i=>$2[i]?.tileKey??$1(i),"
                }
            ]
        },
        // Camera button: drive it with our camera state
        {
            find: /\{enabled:\i,cameraUnavailable:\i,videoBlocked:\i=!1,onChange:\i,onCameraUnavailable:/,
            replacement: {
                match: /function (\i)\((\i)\)\{(let \i,\i=\(0,\i\.\i\)\(\2\),\{enabled:)/,
                replace: "function $1($2){$2=$self.useCameraButton($2);$3"
            }
        }
    ],

    useLiveRerender: useLive,
    useIsStreaming,
    watchFromList,
    addCallTiles,
    VoicePopout,

    isLive() {
        return !!live.local.screen;
    },

    inRoom() {
        return !!settings.store.password.trim();
    },

    useCallScreenButton(discordSupportsVideo: boolean) {
        useLive();
        return discordSupportsVideo || this.inRoom();
    },

    screenButtonProps() {
        if (!this.inRoom()) return {};
        return {
            disabled: false,
            hasPermission: true,
            videoBlocked: false,
            streamActive: !!live.local.screen,
            onPopoutClick: null,
            renderNUXHighlight: false,
            onClick: () => toggle("screen")
        };
    },

    // returns true when we handled the click (our live), false to let Discord do its own thing
    openGoLive() {
        if (!this.inRoom()) return false;
        toggle("screen");
        return true;
    },

    onDiscordStreamStart(_opts: unknown) {
        return this.openGoLive();
    },

    useCameraButton(props: any) {
        useLive();
        if (props.join || !this.inRoom()) return props;
        return {
            ...props,
            enabled: !!live.local.cam,
            cameraUnavailable: false,
            videoBlocked: false,
            hasPermission: true,
            channelLimitReached: false,
            onChange: () => toggle("cam")
        };
    },

    start() {
        root = document.createElement("div");
        root.style.cssText = "position:fixed;right:16px;bottom:88px;z-index:9999;display:flex;flex-direction:column;gap:8px;align-items:flex-end";
        document.body.append(root);
        unsub = live.subscribe(renderOverlay);
        buildDock();
        renderOverlay();
        statsTimer = setInterval(async () => {
            for (const k of [...statsText.keys()]) if (!live.watches.has(k)) statsText.delete(k);
            const playing = [...live.watches.values()].filter(w => w.stream);
            if (!playing.length) return;
            for (const w of playing) statsText.set(w.key, await live.viewerStats(w.key).catch(() => ""));
            renderOverlay();
        }, 2000);
        addMemberListDecorator("TalkcatLive", props => <Decorator user={props.user} />, "guilds");
        stopCamSync = startCamSync();
        document.addEventListener("enterpictureinpicture", live.updateAway);
        document.addEventListener("leavepictureinpicture", live.updateAway);
        this.reconfigure();
    },

    stop() {
        removeMemberListDecorator("TalkcatLive");
        unsub?.();
        stopCamSync?.();
        document.removeEventListener("enterpictureinpicture", live.updateAway);
        document.removeEventListener("leavepictureinpicture", live.updateAway);
        clearInterval(statsTimer);
        live.shutdown();
        root?.remove();
        root = null;
        dock = null;
        cards.clear();
    },

    reconfigure() {
        live.configure(native).catch(e => console.error("[TalkcatLive]", e));
    },

    live,
    onSignal: live.onSignal,
    onShown: live.onShown,
    onTransport: live.onTransport
});
