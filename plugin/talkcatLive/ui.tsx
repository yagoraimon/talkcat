/*
 * TalkcatLive: what we draw inside Discord's voice list and call grid.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { NavigationRouter, React, SelectedChannelStore, UserStore, VoiceStateStore } from "@webpack/common";

import * as live from "./live";
import { autoCams, leftCall, Tile, tilesFor } from "./view";

export const useLive = () => React.useSyncExternalStore(live.subscribe, live.getVersion);

export const hosted = new Map<string, number>(); // watch key -> videos mounted inside Discord
export const auto = new Set<string>(); // streamer sids of cameras we opened by ourselves
export const statsText = new Map<string, string>();

const myId = () => UserStore.getCurrentUser()?.id ?? "";
const screenPeer = (userId: string) => [...live.peers.values()].filter(p => p.uid === userId && p.screen).sort((a, b) => (b.screenSince ?? b.seen) - (a.screenSince ?? a.seen))[0];

export function useIsStreaming(userId: string) {
    useLive();
    return userId === myId() ? !!live.local.screen : !!screenPeer(userId);
}

export function watchFromList(userId: string, channel: { id: string; guild_id?: string; }) {
    const p = screenPeer(userId);
    if (!p) return false;
    live.watch(p.sid, "screen");
    if (SelectedChannelStore.getVoiceChannelId() === channel.id)
        NavigationRouter.transitionTo(`/channels/${channel.guild_id ?? "@me"}/${channel.id}`);
    return true;
}

const badge: React.CSSProperties = { padding: "0 6px", borderRadius: 4, fontSize: 12, fontWeight: 700, lineHeight: "18px", color: "#fff", background: "var(--status-danger)" };
const pill: React.CSSProperties = { padding: "2px 8px", borderRadius: 4, fontSize: 13, color: "#fff", background: "#000b" };
const button: React.CSSProperties = { border: 0, borderRadius: 8, padding: "8px 16px", cursor: "pointer", color: "#fff", fontWeight: 600, background: "#000c" };
const fill: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%" };

export function VoicePopout({ Original, ...props }: any) {
    useLive();
    const p = screenPeer(props.user.id);
    if (!p) return <Original {...props} />;
    const thumb = live.thumbs.get(p.sid);
    return (
        <div ref={props.setPopoutRef} style={{ width: 300, padding: 12, borderRadius: 8, background: "var(--background-surface-higher, #2b2d31)", border: "1px solid #ffffff1a", boxShadow: "0 8px 24px #0006" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8, color: "var(--text-default, #fff)", fontWeight: 600 }}>
                <span style={badge}>AO VIVO</span>{p.name}
            </div>
            <div style={{ aspectRatio: "16/9", borderRadius: 8, overflow: "hidden", background: "#111" }}>
                {thumb && <img src={thumb} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
            </div>
            <button style={{ ...button, width: "100%", marginTop: 8, background: "var(--brand-500, #5865f2)" }} onClick={() => { props.onAction?.(); watchFromList(props.user.id, props.channel); }}>
                Assistir transmissão
            </button>
        </div>
    );
}

export function LiveVideo({ watchKey, muted, volume = 1, fit = "contain" }: { watchKey: string; muted?: boolean; volume?: number; fit?: "contain" | "cover"; }) {
    useLive();
    const ref = React.useRef<HTMLVideoElement>(null);
    const stream = watchKey.startsWith("local:")
        ? live.local[watchKey.slice(6) as live.Kind]
        : live.watches.get(watchKey)?.stream ?? null;

    React.useEffect(() => {
        hosted.set(watchKey, (hosted.get(watchKey) ?? 0) + 1);
        live.refresh();
        return () => {
            const n = hosted.get(watchKey)! - 1;
            n ? hosted.set(watchKey, n) : hosted.delete(watchKey);
            live.refresh();
        };
    }, [watchKey]);

    React.useEffect(() => {
        const v = ref.current;
        if (v && v.srcObject !== stream) v.srcObject = stream;
    }, [stream]);
    React.useEffect(() => { if (ref.current) ref.current.volume = volume; }, [volume]);

    return <video ref={ref} autoPlay playsInline muted={muted} style={{ ...fill, objectFit: fit, display: stream ? "block" : "none" }} />;
}

function ScreenTile({ tile, width }: { tile: Tile; width: number; }) {
    useLive();
    const [hover, setHover] = React.useState(false);
    const [volume, setVolume] = React.useState(1);
    const [, tick] = React.useReducer((n: number) => n + 1, 0);
    const box = React.useRef<HTMLDivElement>(null);
    const mine = tile.sid === "local";
    const key = mine ? "local:screen" : "screen:" + tile.sid;
    const watch = live.watches.get(key);
    const playing = mine || !!watch?.stream;
    React.useEffect(() => {
        if (mine || !playing) return; // only the stats text needs it
        const t = setInterval(tick, 2000);
        return () => clearInterval(t);
    }, [mine, playing]);

    const full = () => void box.current?.requestFullscreen?.();
    const start = () => { live.unwatch(tile.sid, "screen"); live.watch(tile.sid, "screen"); };
    const thumb = live.thumbs.get(mine ? live.sid : tile.sid);
    const waiting = watch && !watch.stream ? watch.state : "";
    const stats = playing && !mine ? statsText.get(key) : "";

    return (
        <div ref={box} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onDoubleClick={playing ? full : undefined}
            style={{ position: "relative", width, aspectRatio: "16/9", borderRadius: 8, overflow: "hidden", background: "#111" }}>
            {!playing && thumb && <img src={thumb} alt="" style={{ ...fill, objectFit: "cover", filter: "brightness(0.4)" }} />}
            {(mine || watch) && <LiveVideo watchKey={key} muted={mine} volume={volume} />}
            {!playing && (
                <div style={{ ...fill, display: "flex", flexDirection: "column", gap: 8, alignItems: "center", justifyContent: "center", color: "#fff" }}>
                    {waiting && <span style={pill}>{waiting}</span>}
                    {waiting !== "conectando" && <button style={button} onClick={start}>Assistir transmissão</button>}
                </div>
            )}
            <div style={{ position: "absolute", top: 8, right: 8, display: "flex", gap: 6, alignItems: "center" }}>
                {stats && <span style={pill}>{stats}</span>}
                <span style={badge}>AO VIVO</span>
            </div>
            <div style={{ position: "absolute", left: 8, bottom: 8, right: 8, display: "flex", gap: 8, alignItems: "center" }}>
                <span style={pill}>{tile.name}{mine ? ` · ${live.viewerCount("screen")} assistindo` : ""}</span>
                <span style={{ flex: 1 }} />
                {playing && hover && !mine && (
                    <>
                        <input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={volume} onChange={e => setVolume(Number(e.currentTarget.value))} style={{ width: 90 }} />
                        <button style={{ ...pill, border: 0, cursor: "pointer" }} onClick={() => live.unwatch(tile.sid, "screen")}>Parar de assistir</button>
                    </>
                )}
                {playing && hover && <button aria-label="Tela cheia" style={{ ...pill, border: 0, cursor: "pointer" }} onClick={full}>⛶</button>}
            </div>
        </div>
    );
}

// Called from the call grid's render: tiles[i] belongs to participants[i]; extra tiles go at the end
export function addCallTiles(tiles: (((width: number) => React.ReactNode) & { tileKey?: string; })[], participants: any[], channel: { id: string; }) {
    useLive();
    if (SelectedChannelStore.getVoiceChannelId() !== channel.id) return;
    const me = UserStore.getCurrentUser();
    const self: Tile[] = (["screen", "cam"] as const)
        .filter(k => live.local[k])
        .map(kind => ({ sid: "local", uid: me.id, name: (me as any).globalName || me.username, kind }));
    const list = tilesFor(live.peers.values(), new Set(participants.map(p => p.user?.id)), self);

    participants.forEach((p, i) => {
        const cam = p.type === 2 && list.find(t => t.kind === "cam" && t.uid === p.user.id);
        const original = tiles[i];
        if (!cam || !original) return;
        const key = cam.sid === "local" ? "local:cam" : "cam:" + cam.sid;
        if (cam.sid !== "local" && !live.watches.get(key)?.stream) return;
        tiles[i] = width => (
            <div style={{ position: "relative", width }}>
                {original(width)}
                <div style={{ ...fill, pointerEvents: "none", borderRadius: 8, overflow: "hidden" }}>
                    <LiveVideo watchKey={key} muted fit="cover" />
                    <span style={{ ...pill, position: "absolute", left: 8, bottom: 8 }}>{cam.name}</span>
                </div>
            </div>
        );
    });
    for (const t of list) {
        if (t.kind !== "screen") continue;
        const extra = (width: number) => <ScreenTile key={t.sid} tile={t} width={width} />;
        // keyed by stream, not position, so joins and leaves don't remount it (fullscreen, volume)
        tiles.push(Object.assign(extra, { tileKey: "talkcat-" + t.sid }));
    }
}

function syncCams() {
    const channel = SelectedChannelStore.getVoiceChannelId();
    const members = new Set(channel ? Object.keys(VoiceStateStore.getVoiceStatesForChannel(channel) ?? {}) : []);
    const watching = new Set([...live.watches.values()].filter(w => w.kind === "cam").map(w => w.sid));
    const diff = autoCams(tilesFor(live.peers.values(), members, []), watching, auto);
    for (const s of diff.unwatch) { auto.delete(s); live.unwatch(s, "cam"); }
    for (const s of diff.watch) { auto.add(s); live.watch(s, "cam"); }
}

export function startCamSync() {
    let joined = SelectedChannelStore.getVoiceChannelId();
    // like native Discord: hanging up or switching channel ends your own camera and screen
    const onLeave = () => {
        const now = SelectedChannelStore.getVoiceChannelId();
        const left = leftCall(joined, now);
        joined = now;
        if (!left) return;
        live.stopKind("screen");
        live.stopKind("cam");
    };
    SelectedChannelStore.addChangeListener(onLeave);
    const stop = live.subscribe(syncCams);
    VoiceStateStore.addChangeListener(syncCams);
    SelectedChannelStore.addChangeListener(syncCams);
    return () => {
        stop();
        SelectedChannelStore.removeChangeListener(onLeave);
        VoiceStateStore.removeChangeListener(syncCams);
        SelectedChannelStore.removeChangeListener(syncCams);
        auto.clear();
    };
}
