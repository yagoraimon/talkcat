import assert from "node:assert/strict";

import { assetUrls, detectOS } from "../site/platform.js";

assert.equal(detectOS("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "windows");
assert.equal(detectOS("Mozilla/5.0 (X11; Linux x86_64)"), "linux");
assert.equal(detectOS("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"), "mac");
assert.equal(detectOS("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5), "mobile");
assert.equal(detectOS("Mozilla/5.0 (Linux; Android 14; Pixel)"), "mobile");
assert.equal(detectOS("something else"), null);

const assets = ["TalkCat-Setup-1.8.0.exe", "TalkCat-Mac-1.8.0.dmg", "TalkCat-Linux-1.8.0.AppImage", "TalkCat-Linux-1.8.0.deb"].map(name => ({ name, browser_download_url: `u/${name}` }));
assert.deepEqual(assetUrls(assets), {
    windows: "u/TalkCat-Setup-1.8.0.exe",
    mac: "u/TalkCat-Mac-1.8.0.dmg",
    appimage: "u/TalkCat-Linux-1.8.0.AppImage",
    deb: "u/TalkCat-Linux-1.8.0.deb"
});
assert.deepEqual(assetUrls([]), {});
console.log("platform ok");
