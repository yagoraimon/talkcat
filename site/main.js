import { assetUrls, detectOS } from "./platform.js";

const os = detectOS(navigator.userAgent, navigator.maxTouchPoints);
const key = os === "linux" ? "appimage" : os;
const primary = document.getElementById("primary");
const match = document.querySelector(`[data-asset="${key}"]`);

if (match) {
    match.classList.add("match");
    primary.querySelector("span").textContent = `Baixar para ${{ windows: "Windows", mac: "macOS", linux: "Linux" }[os]}`;
}
if (os === "mobile") document.getElementById("hint").textContent = "O TalkCat é para computador. Abra esta página no seu PC.";

// Direct links to the latest release; if the request fails the buttons keep pointing to the releases page.
fetch("https://api.github.com/repos/yagoraimon/talkcat/releases/latest")
    .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
    .then(release => {
        const urls = assetUrls(release.assets);
        for (const [name, url] of Object.entries(urls)) document.querySelector(`[data-asset="${name}"]`).href = url;
        if (urls[key]) primary.href = urls[key];
    })
    .catch(() => {});
