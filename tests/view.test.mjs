import assert from "node:assert/strict";
import { autoCams, floatingKeys, leftCall, maxKbps, needsRewatch, samePresence, tilesFor, validThumb } from "../plugin/talkcatLive/view.ts";

const peer = (sid, uid, seen, screen = true, cam = false) => ({ sid, uid, name: uid, screen, cam, seen });

// two devices: newest wins
assert.deepEqual(tilesFor([peer("a", "1", 1), peer("b", "1", 2)], new Set(["1"]), []).map(t => t.sid), ["b"]);
// not in my voice channel: no tile
assert.deepEqual(tilesFor([peer("a", "1", 1)], new Set(["2"]), []), []);
// cameras: watch newcomers, drop leavers, never touch what the user opened
const cam = { sid: "a", uid: "1", name: "1", kind: "cam" };
assert.deepEqual(autoCams([cam], new Set(), new Set()), { watch: ["a"], unwatch: [] });
assert.deepEqual(autoCams([], new Set(["a", "m"]), new Set(["a"])), { watch: [], unwatch: ["a"] });
// no tile hosting it: floating window shows it
assert.deepEqual(floatingKeys(["screen:a", "cam:b"], new Set(["cam:b"])), ["screen:a"]);
// thumbnail
assert.ok(validThumb("data:image/jpeg;base64,AAAA"));
for (const bad of [undefined, 1, "https://x/y.jpg", "data:image/svg+xml;base64,AAAA", "data:image/jpeg;base64," + "A".repeat(60000)])
    assert.equal(validThumb(bad), false);
// two devices both live: the one that went live last keeps winning, whoever announced last
assert.deepEqual(tilesFor([{ ...peer("a", "1", 1), screenSince: 2 }, { ...peer("b", "1", 9), screenSince: 1 }], new Set(["1"]), []).map(t => t.sid), ["a"]);
// dead watches get another try
assert.equal(needsRewatch({ stream: null, state: "sem resposta" }), true);
assert.equal(needsRewatch({ stream: null, state: "conectando" }), false);
assert.equal(needsRewatch({ stream: {}, state: "ao vivo" }), false);
// cameras never take the screen bitrate
assert.equal(maxKbps("cam", 8000), 1500);
assert.equal(maxKbps("screen", 8000), 8000);
assert.equal(maxKbps("screen", 100), 300);
// leaving the call ends your own live; so does switching channel; joining or never being in one does not
assert.equal(leftCall("a", undefined), true);
assert.equal(leftCall("a", null), true);
assert.equal(leftCall("a", "b"), true);
assert.equal(leftCall("a", "a"), false);
assert.equal(leftCall(undefined, "a"), false);
assert.equal(leftCall(undefined, undefined), false);
// heartbeats that change nothing on screen must not redraw it
{
    const p = peer("a", "1", 1);
    assert.equal(samePresence(p, { ...p, seen: 99, away: true }), true);
    assert.equal(samePresence(undefined, p), false);
    for (const diff of [{ uid: "2" }, { name: "x" }, { screen: false }, { cam: true }]) assert.equal(samePresence(p, { ...p, ...diff }), false);
}
console.log("ok");
