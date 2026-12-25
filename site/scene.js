// Places the 3D cat and clay objects over the transparent ".spot" elements, so the CSS decides the layout.
import * as THREE from "three";

import { createBackground } from "./background.js";
import { animateCat, cat } from "./cat.js";
import { createClay } from "./clay.js";

const hero = document.querySelector(".hero");
const canvas = document.getElementById("scene");
const catSpot = document.getElementById("cat");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
const background = createBackground(document.getElementById("background"));

// One world unit is one CSS pixel at z = 0, with the origin in the centre of the hero.
const FOV = 30;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV);
scene.add(new THREE.HemisphereLight(0xfff8ef, 0x7a4a6a, 1.6));
const lights = [[0xffffff, 1.7, 3, 4, 6], [0x7f9bff, 3, -5, 2, -3], [0xff8c94, 2, 5, -1, -3]].map(([color, power, ...from]) => {
    const light = new THREE.DirectionalLight(color, power);
    light.position.set(...from);
    scene.add(light);
    return light;
});
const [key] = lights;
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.radius = 4;
key.shadow.intensity = 0.55;

// soft contact shadow under the cat
function contactShadow() {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    const spot = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    spot.addColorStop(0, "rgba(60,8,30,.75)");
    spot.addColorStop(0.5, "rgba(60,8,30,.35)");
    spot.addColorStop(1, "rgba(60,8,30,0)");
    g.fillStyle = spot;
    g.fillRect(0, 0, 128, 128);
    const material = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.42), material);
    mesh.position.set(0.02, -2.5, -0.9);
    return mesh;
}
const catRoot = new THREE.Group();
const shadow = contactShadow();
catRoot.add(cat, shadow);
scene.add(catRoot);

const clay = createClay(renderer);
const floats = [...document.querySelectorAll("[data-piece]")].map((el, i) => {
    const { object, width } = clay[el.dataset.piece];
    const tilt = Number(el.dataset.tilt);
    scene.add(object);
    return { el, object, width, tilt, phase: i * 1.7, drag: { x: 0, y: 0 }, home: { x: 0, y: 0, size: 0 }, spin: 0, squish: 0, hover: false };
});
scene.traverse(o => {
    if (o.isMesh && o !== shadow) o.castShadow = o.receiveShadow = true;
});

let width = 0, height = 0;
const catHome = { x: 0, y: 0, unit: 1 };
function layout() {
    const area = hero.getBoundingClientRect();
    if (!area.width || !area.height) return;
    if (area.width !== width || area.height !== height) {
        ({ width, height } = area);
        renderer.setSize(width, height, false);
        background.resize(width, height);
        const distance = height / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
        camera.position.z = distance;
        camera.aspect = width / height;
        camera.near = distance / 4;
        camera.far = distance * 2;
        camera.updateProjectionMatrix();
        const reach = Math.hypot(width, height) / 2;
        for (const light of lights) light.position.setLength(reach * 2);
        Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: reach / 2, far: reach * 4 });
        key.shadow.camera.updateProjectionMatrix();
        key.shadow.normalBias = reach / 700;
    }
    const centre = el => {
        const r = el.getBoundingClientRect();
        return { x: r.left - area.left + r.width / 2 - width / 2, y: height / 2 - (r.top - area.top + r.height / 2), w: r.width, h: r.height };
    };
    const c = centre(catSpot);
    const unit = c.h / 4.82; // the cat is 4.82 units tall, with its origin left of the box centre
    catRoot.scale.setScalar(unit);
    catRoot.position.set(c.x - c.w * 0.067, c.y - unit * 0.03, 0);
    Object.assign(catHome, { x: catRoot.position.x, y: catRoot.position.y, unit });
    for (const f of floats) {
        const r = centre(f.el);
        f.home = { x: r.x - f.drag.x, y: r.y + f.drag.y, size: r.w / f.width };
    }
}

const pointer = { x: 0, y: 0, at: -Infinity }; // hero coordinates, origin in the centre and y up
const clock = new THREE.Timer();
addEventListener("pointermove", e => {
    const area = hero.getBoundingClientRect();
    pointer.x = e.clientX - area.left - width / 2;
    pointer.y = height / 2 - (e.clientY - area.top);
    pointer.at = clock.getElapsed();
});

let jumpAt = -10;
catSpot.addEventListener("click", () => (jumpAt = clock.getElapsed()));

for (const f of floats) {
    let from;
    f.el.addEventListener("pointerenter", () => (f.hover = true));
    f.el.addEventListener("pointerleave", () => (f.hover = false));
    f.el.addEventListener("pointerdown", e => {
        from = { x: e.clientX - f.drag.x, y: e.clientY - f.drag.y };
        f.squish = 1;
        if (!still) f.spin += Math.PI * 2;
        f.el.setPointerCapture(e.pointerId);
    });
    f.el.addEventListener("pointermove", e => {
        if (!from) return;
        f.drag = { x: e.clientX - from.x, y: e.clientY - from.y };
        f.el.style.translate = `${f.drag.x}px ${f.drag.y}px`;
    });
    f.el.addEventListener("lostpointercapture", () => (from = null));
}

const { clamp, damp } = THREE.MathUtils;
const look = { x: 0, y: 0 };
const FALL = 0.55; // seconds
let enteredAt;
const spring = x => (x <= 0 ? 0 : 1 - Math.exp(-6 * x) * Math.cos(11 * x));

// the cat falls from above the window and squashes when it lands
function dropCat(since) {
    const { y, unit } = catHome;
    const k = clamp(since / FALL, 0, 1);
    const above = (1 - k * k) * (height / 2 + unit * 4);
    const squash = 0.2 * (since > FALL ? Math.exp(-5 * (since - FALL)) * Math.cos(15 * (since - FALL)) : 0);
    catRoot.scale.set(unit * (1 + squash), unit * (1 - squash), unit);
    catRoot.position.y = y + above - squash * 2.4 * unit; // the feet stay on the floor
    shadow.position.y = -2.5 - above / unit;
    return k;
}
function frame(now) {
    clock.update(now);
    const dt = Math.min(clock.getDelta(), 0.1);
    const elapsed = clock.getElapsed();
    const t = still ? 0 : elapsed;
    enteredAt ??= still ? -100 : elapsed;
    const since = elapsed - enteredAt;

    // follow the mouse; after a few seconds without it, look around
    if (elapsed - pointer.at < 5) {
        look.x = clamp((pointer.x - catHome.x) / (width * 0.4), -1, 1);
        look.y = clamp((catHome.y - pointer.y) / (height * 0.45), -1, 1);
    } else {
        look.x = Math.sin(t * 0.5) * Math.sin(t * 0.23) * 0.8;
        look.y = Math.sin(t * 0.37) * 0.25;
    }
    const air = animateCat(t, dt, look, (elapsed - jumpAt) / 0.8);
    const landed = dropCat(since - 1.1);
    shadow.scale.setScalar((1 - air * 0.3) * (0.4 + landed * 0.6));
    shadow.material.opacity = (1 - air * 0.5) * landed ** 3;

    const px = clamp(pointer.x / (width / 2), -1, 1), py = clamp(pointer.y / (height / 2), -1, 1);
    floats.forEach((f, i) => {
        const { object, home, drag, phase } = f;
        const near = 10 + i * 5;
        object.position.x = damp(object.position.x, home.x + drag.x + px * near, 12, dt);
        object.position.y = damp(object.position.y, home.y - drag.y + py * near + Math.sin(t * 1.1 + phase) * home.size * 0.14, 12, dt);
        f.squish = damp(f.squish, 0, 5, dt);
        f.spin = damp(f.spin, 0, 3, dt);
        const wobble = Math.sin(f.squish * 12) * f.squish * 0.18;
        const size = home.size * (1 + (f.hover ? 0.1 : 0));
        f.size = damp(f.size ?? size, size, 10, dt);
        const pop = f.size * spring(since - 1.7 - i * 0.14);
        object.visible = pop > 0;
        object.scale.set(pop * (1 + wobble), pop * (1 - wobble), pop);
        object.rotation.set(-0.12 + Math.sin(t * 0.8 + phase) * 0.14 - py * 0.25, -Math.sign(home.x) * 0.35 + Math.sin(t * 0.6 + phase) * 0.2 + px * 0.3 + f.spin, f.tilt + Math.sin(t * 0.9 + phase) * 0.07);
    });

    background.render(t, dt, pointer.x + width / 2, height / 2 - pointer.y, width, height);
    renderer.render(scene, camera);
}

layout();
for (const f of floats) f.object.position.set(f.home.x, f.home.y, 0);
new ResizeObserver(layout).observe(hero);
document.fonts.ready.then(layout);
hero.classList.add("ready"); // hides the flat icon

// draw once behind the load screen, so the shaders are compiled before the entrance
await renderer.compileAsync(scene, camera);
background.render(0, 0, 0, 0, width, height);
renderer.render(scene, camera);

export const enter = () => renderer.setAnimationLoop(frame);
