// Pure helpers: which system the visitor uses and which release file serves it.
const SUFFIX = { windows: ".exe", mac: ".dmg", appimage: ".AppImage", deb: ".deb" };

export function detectOS(userAgent, touchPoints = 0) {
    if (/Android|iPhone|iPad|iPod/.test(userAgent)) return "mobile";
    if (/Macintosh/.test(userAgent)) return touchPoints > 1 ? "mobile" : "mac"; // iPadOS poses as a Mac
    if (/Windows/.test(userAgent)) return "windows";
    if (/Linux|X11/.test(userAgent)) return "linux";
    return null;
}

export function assetUrls(assets) {
    const urls = {};
    for (const [key, suffix] of Object.entries(SUFFIX)) {
        const asset = assets.find(a => a.name.endsWith(suffix));
        if (asset) urls[key] = asset.browser_download_url;
    }
    return urls;
}
