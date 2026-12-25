// The TalkCat icon in 3D, built from primitives (no model file), plus its idle and mouse-following animation.
import * as THREE from "three";

const mat = (color, roughness = 0.65) => new THREE.MeshStandardMaterial({ color, roughness });
const fur = mat(0x221c2b), pink = mat(0xe8697a), cream = mat(0xfff8ef, 0.3), ink = mat(0x0d0a11, 0.15), band = mat(0x3652b8);

export function add(parent, geometry, material, [x = 0, y = 0, z = 0] = [], [sx = 1, sy = 1, sz = 1] = []) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    parent.add(mesh);
    return mesh;
}
export const ball = r => new THREE.SphereGeometry(r, 48, 32);
export const group = (parent, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
};

export const cat = new THREE.Group();

// body, paws, tail
const body = group(cat, 0, -1.45, -0.1);
add(body, ball(0.85), fur, [0, 0, 0], [1.05, 0.95, 0.9]);
for (const s of [-1, 1]) add(body, ball(0.3), fur, [s * 0.42, -0.62, 0.62], [1, 0.75, 1.15]);
const tail = group(body, 0.55, -0.45, -0.3);
const curve = new THREE.CatmullRomCurve3([[0, 0, 0], [0.75, -0.1, 0], [1.2, 0.4, 0.1], [1.05, 1.05, 0.2]].map(p => new THREE.Vector3(...p)));
add(tail, new THREE.TubeGeometry(curve, 40, 0.17, 16), fur);
add(tail, ball(0.17), fur, curve.getPoint(1).toArray());

// head and face
const head = group(cat);
add(head, ball(1), fur, [], [1.3, 1.05, 1.1]);
const ears = [-1, 1].map(s => {
    const ear = group(head, s * 0.92, 0.66, 0.05);
    ear.rotation.z = -s * 0.5;
    add(ear, new THREE.ConeGeometry(0.42, 0.95, 32), fur, [0, 0.35, 0], [1, 1, 0.6]);
    add(ear, new THREE.ConeGeometry(0.24, 0.62, 32), pink, [0, 0.3, 0.2], [1, 1, 0.3]);
    return ear;
});
const eyes = [-1, 1].map(s => {
    const eye = group(head, s * 0.5, 0.02, 0.98);
    add(eye, ball(0.34), cream, [], [1, 1, 0.45]);
    const pupil = group(eye, -s * 0.04, -0.02, 0.12);
    add(pupil, ball(0.18), ink, [], [1, 1, 0.45]);
    add(pupil, ball(0.055), cream, [0.07, 0.07, 0.085]);
    return { eye, pupil, rest: -s * 0.04 };
});
add(head, ball(0.1), pink, [0, -0.3, 1.06], [1.2, 0.75, 0.7]);
for (const s of [-1, 1]) add(head, new THREE.TorusGeometry(0.09, 0.022, 8, 24, Math.PI), cream, [s * 0.09, -0.43, 1.02]).rotation.z = Math.PI;

// wizard hat: a cone with a bent tip, moon and stars painted on a canvas texture
function hatTexture() {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 512;
    const g = c.getContext("2d");
    g.fillStyle = "#4c6fe0";
    g.fillRect(0, 0, 1024, 512);
    g.fillStyle = "#ffd84d";
    const star = (x, y, r) => {
        g.beginPath();
        for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4, d = i % 2 ? r * 0.36 : r;
            g.lineTo(x + Math.sin(a) * d * 1.5, y - Math.cos(a) * d);
        }
        g.fill();
    };
    // u = 0.5 faces the camera
    g.beginPath();
    g.ellipse(490, 290, 75, 52, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#4c6fe0";
    g.beginPath();
    g.ellipse(530, 272, 62, 44, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#ffd84d";
    for (const [x, y, r] of [[590, 200, 34], [420, 400, 28], [610, 390, 20], [250, 330, 30], [790, 300, 30], [80, 410, 22], [930, 420, 22]]) star(x, y, r);
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}
const HAT = 1.9;
const cone = new THREE.CylinderGeometry(0.03, 0.82, HAT, 64, 40, true, -Math.PI, Math.PI * 2);
const pos = cone.attributes.position;
for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / HAT + 0.5;
    pos.setX(i, pos.getX(i) + 0.75 * t ** 3);
    pos.setY(i, pos.getY(i) - 0.28 * t ** 5);
}
cone.computeVertexNormals();
const hat = group(head, 0, 0.82, -0.05);
add(hat, cone, new THREE.MeshStandardMaterial({ map: hatTexture(), roughness: 0.7, side: THREE.DoubleSide }), [0, HAT / 2, 0]);
add(hat, new THREE.CylinderGeometry(1.02, 1.08, 0.12, 64), band, [0, 0, 0]);
add(hat, new THREE.TorusGeometry(0.8, 0.09, 16, 64), band, [0, 0.14, 0]).rotation.x = Math.PI / 2;
hat.rotation.set(0.06, 0, -0.04);

const { damp } = THREE.MathUtils;

// look: where the cat should look, each axis -1..1; j: jump progress, 0..1 while in the air. Returns the jump height 0..1.
export function animateCat(t, dt, look, j) {
    const air = j >= 0 && j < 1 ? Math.sin(Math.PI * j) : 0;
    const breath = Math.sin(t * 2.2);

    cat.position.y = air * 0.45;
    cat.rotation.x = 0.06;
    cat.rotation.y = damp(cat.rotation.y, look.x * 0.22, 4, dt);
    body.scale.y = 1 + breath * 0.025;
    head.position.x = damp(head.position.x, look.x * 0.1, 6, dt);
    head.position.y = breath * 0.04;
    head.rotation.y = damp(head.rotation.y, look.x * 0.55, 7, dt);
    head.rotation.x = damp(head.rotation.x, look.y * 0.38, 7, dt);
    head.rotation.z = Math.sin(t * 0.9) * 0.04 - head.rotation.y * 0.12;
    tail.rotation.z = Math.sin(t * 2) * 0.18;
    ears.forEach((ear, i) => (ear.rotation.x = Math.max(0, Math.sin(t * 1.3 + i * 2.4) - 0.93) * 3));
    const blink = t % 4 > 3.85 ? 0.12 : 1;
    for (const { eye, pupil, rest } of eyes) {
        eye.scale.y = blink;
        pupil.position.x = damp(pupil.position.x, rest + look.x * 0.12, 14, dt);
        pupil.position.y = damp(pupil.position.y, -0.02 - look.y * 0.11, 14, dt);
    }
    hat.position.y = 0.82 + air * 0.25;
    hat.rotation.y = air ? j * Math.PI * 2 : 0;
    return air;
}
