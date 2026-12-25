// Load screen: fills the cat with liquid while fonts, Three.js and the 3D scene load, then lifts like a liquid curtain.
const hero = document.querySelector(".hero");
const loader = document.querySelector(".loader");
const counter = loader.querySelector(".count");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
hero.inert = true;

const scene = import("./scene.js"); // resolves after the shaders are compiled and the first frame is drawn
const tasks = [...[400, 600, 700].map(weight => document.fonts.load(`${weight} 1em Inter`)), import("three"), import("./background.js"), scene];
let done = 0;
for (const task of tasks) task.catch(() => {}).then(() => done++);
scene.then(({ enter }) => opened.then(enter), error => console.error(error)); // without 3D the flat icon stays

// slow or broken network: open the page anyway, the download buttons matter most
let late = false;
setTimeout(() => (late = true), 12000);

let open;
const opened = new Promise(resolve => (open = resolve));

let shown = 0, last = performance.now();
requestAnimationFrame(function fill(now) {
    const target = late ? 100 : (done / tasks.length) * 100;
    shown = Math.min(target, shown + (now - last) * 0.09); // never faster than 1.1 s for the whole tank
    last = now;
    loader.style.setProperty("--level", shown / 100);
    counter.textContent = `${Math.round(shown)}%`;
    if (shown < 100) return requestAnimationFrame(fill);
    if (still) return finish();
    loader.classList.add("leaving"); // the cat jumps out
    setTimeout(lift, 200);
});

function reveal() {
    document.body.classList.remove("loading");
    hero.inert = false;
    open();
}
function finish() {
    reveal();
    loader.remove();
}

// Every column of the bottom edge rises at its own pace, which makes the edge look liquid.
function lift() {
    const COLUMNS = 7, RISE = 850, SPREAD = 380;
    const curtains = [...loader.querySelectorAll(".curtain path")].map((path, i) => ({
        path,
        delays: Array.from({ length: COLUMNS + 1 }, () => Math.random() * SPREAD + (1 - i) * 170) // the last path is in front and leaves first
    }));
    const ease = x => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);
    const start = performance.now();
    reveal();
    requestAnimationFrame(function step(now) {
        const time = now - start;
        for (const { path, delays } of curtains) {
            const y = delays.map(delay => 101 - 106 * ease(Math.min(1, Math.max(0, (time - delay) / RISE))));
            let d = `M0 0V${y[0]}`;
            for (let i = 1; i <= COLUMNS; i++) {
                const x = (i / COLUMNS) * 100, middle = x - 50 / COLUMNS;
                d += `C${middle} ${y[i - 1]} ${middle} ${y[i]} ${x} ${y[i]}`;
            }
            path.setAttribute("d", `${d}V0Z`);
        }
        if (time < RISE + SPREAD + 170) requestAnimationFrame(step);
        else loader.remove();
    });
}
