/*
 * TalkcatLive: pure display decisions (no Discord imports, tested with Node).
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { Kind, Peer } from "./live";

export interface Tile { sid: string; uid: string; name: string; kind: Kind; }

export function tilesFor(peers: Iterable<Peer>, members: Set<string>, self: Tile[]): Tile[] {
    const newest = new Map<string, Peer>();
    // by when each went live, not by last heartbeat: two devices of one person must not take turns
    const since = (p: Peer, kind: Kind) => (kind === "screen" ? p.screenSince : p.camSince) ?? p.seen;
    for (const p of peers) {
        if (!members.has(p.uid)) continue;
        for (const kind of ["screen", "cam"] as const) {
            const k = kind + ":" + p.uid;
            const best = newest.get(k);
            if (p[kind] && !(best && since(best, kind) >= since(p, kind))) newest.set(k, p);
        }
    }
    return [...self, ...[...newest].map(([k, p]) => ({ sid: p.sid, uid: p.uid, name: p.name, kind: k.split(":")[0] as Kind }))];
}

// watching/auto hold streamer sids of camera watches; "local" is our own tile
export function autoCams(tiles: Tile[], watching: Set<string>, auto: Set<string>) {
    const cams = new Set(tiles.filter(t => t.kind === "cam" && t.sid !== "local").map(t => t.sid));
    return {
        watch: [...cams].filter(s => !watching.has(s)),
        unwatch: [...auto].filter(s => !cams.has(s))
    };
}

export const floatingKeys = (watchKeys: string[], hosted: Set<string>) => watchKeys.filter(k => !hosted.has(k));

export const needsRewatch = (w: { stream: unknown; state: string; }) => !w.stream && w.state !== "conectando";

export const maxKbps = (kind: Kind, configured: number) => Math.max(300, kind === "cam" ? Math.min(1500, configured) : configured);

export const leftCall = (before: string | null | undefined, now: string | null | undefined) => !!before && before !== now;

export const samePresence = (a: Peer | undefined, b: Peer) =>
    !!a && a.uid === b.uid && a.name === b.name && a.screen === b.screen && a.cam === b.cam;

export const validThumb = (v: unknown): v is string =>
    typeof v === "string" && v.length <= 60_000 && v.startsWith("data:image/jpeg;base64,");
