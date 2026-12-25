// Floating objects modelled in clay: soft matte material, thumb dents and slightly uneven shapes.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

import { add, ball, group } from "./cat.js";

// Height map with thumb dents, fingerprint ridges and fine grain. It tiles, since each mark is drawn on all sides.
function clayBump() {
    const size = 512;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d");
    g.fillStyle = "#808080";
    g.fillRect(0, 0, size, size);
    const tiled = (x, y, draw) => {
        for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
            g.save();
            g.translate(x + dx, y + dy);
            draw();
            g.restore();
        }
    };
    for (let i = 0; i < 70; i++) {
        const r = 25 + Math.random() * 60, shade = Math.random() < 0.6 ? 0 : 255;
        tiled(Math.random() * size, Math.random() * size, () => {
            const dent = g.createRadialGradient(0, 0, 0, 0, 0, r);
            dent.addColorStop(0, `rgba(${shade},${shade},${shade},.2)`);
            dent.addColorStop(1, `rgba(${shade},${shade},${shade},0)`);
            g.fillStyle = dent;
            g.fillRect(-r, -r, r * 2, r * 2);
        });
    }
    g.lineWidth = 1.5;
    for (let i = 0; i < 7; i++) {
        const angle = Math.random() * Math.PI;
        tiled(Math.random() * size, Math.random() * size, () => {
            g.rotate(angle);
            for (let r = 5; r < 42; r += 5) {
                g.strokeStyle = `rgba(0,0,0,${0.16 * (1 - r / 46)})`;
                g.beginPath();
                g.ellipse(0, 0, r * 0.7, r, 0, 0, Math.PI * 2);
                g.stroke();
            }
        });
    }
    const pixels = g.getImageData(0, 0, size, size);
    for (let i = 0; i < pixels.data.length; i += 4) {
        const n = (Math.random() - 0.5) * 12;
        for (let k = 0; k < 3; k++) pixels.data[i + k] += n;
    }
    g.putImageData(pixels, 0, 0);
    const texture = new THREE.CanvasTexture(c);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    return texture;
}

// Uneven, hand-made silhouette, and front-projected UVs so the dents have the same size on every part.
function knead(geometry) {
    const p = geometry.attributes.position;
    const uv = new Float32Array(p.count * 2);
    const seed = Math.random() * 10;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        uv[i * 2] = x * 0.45 + z * 0.3 + seed;
        uv[i * 2 + 1] = y * 0.45 + z * 0.3 + seed;
        p.setXYZ(i, x + Math.sin(y * 4 + seed) * 0.018, y + Math.sin(x * 3.4 + seed) * 0.022, z + Math.sin((x + y) * 3 + seed) * 0.015);
    }
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    return geometry;
}

const box = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 10, r);
const slab = (shape, depth, bevel) => {
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 10, curveSegments: 48 });
    geometry.translate(0, 0, -depth / 2);
    return toCreasedNormals(geometry, 1);
};
const polygon = points => new THREE.Shape(points.map(p => new THREE.Vector2(...p)));

export function createClay(renderer) {
    const bumpMap = clayBump();
    const envMap = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    const clay = color => new THREE.MeshPhysicalMaterial({ color, roughness: 0.72, bumpMap, bumpScale: 14, envMap, envMapIntensity: 0.22, sheen: 0.3, sheenRoughness: 0.5, sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.5) });
    const red = clay(0xd01238), cream = clay(0xf2e2cf), blue = clay(0x3f60d6), deep = clay(0x3652b8), ink = clay(0x1f1828), pink = clay(0xf0616f), yellow = clay(0xf2b01e);
    const part = (parent, geometry, material, at, scale) => add(parent, knead(geometry), material, at, scale);

    function live() {
        const g = new THREE.Group();
        part(g, box(3.3, 1.25, 0.5, 0.25), red);
        // letters are little rolled clay ropes
        const rope = (x, [x1, y1, x2, y2]) => {
            const length = Math.hypot(x2 - x1, y2 - y1);
            part(g, new THREE.CapsuleGeometry(0.075, length, 8, 16), cream, [x + (x1 + x2) / 2, (y1 + y2) / 2, 0.28]).rotation.z = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2;
        };
        const letters = {
            A: x => [[-0.18, -0.25, 0, 0.25], [0.18, -0.25, 0, 0.25], [-0.1, -0.08, 0.1, -0.08]].forEach(s => rope(x, s)),
            V: x => [[-0.18, 0.25, 0, -0.25], [0.18, 0.25, 0, -0.25]].forEach(s => rope(x, s)),
            I: x => rope(x, [0, -0.25, 0, 0.25]),
            O: x => part(g, new THREE.TorusGeometry(0.21, 0.075, 16, 40), cream, [x, 0, 0.28], [1, 1.2, 1])
        };
        for (const [letter, x] of [["A", -1.2], ["O", -0.68], ["V", 0.02], ["I", 0.4], ["V", 0.78], ["O", 1.25]]) letters[letter](x);
        return { object: g, width: 3.3 };
    }

    function camera() {
        const g = new THREE.Group();
        part(g, box(1.55, 1.15, 0.8, 0.32), blue, [-0.3, 0, 0]);
        part(g, slab(polygon([[0, -0.16], [0.4, -0.38], [0.4, 0.38], [0, 0.16]]), 0.3, 0.13), deep, [0.68, 0, 0]);
        part(g, new THREE.TorusGeometry(0.29, 0.1, 20, 48), cream, [-0.42, -0.04, 0.4]);
        part(g, ball(0.25), ink, [-0.42, -0.04, 0.36], [1, 1, 0.6]);
        part(g, ball(0.06), cream, [-0.33, 0.06, 0.5]);
        part(g, ball(0.09), red, [0.2, 0.3, 0.38]);
        return { object: g, width: 2.3 };
    }

    function screen() {
        const g = new THREE.Group();
        part(g, box(2.1, 1.45, 0.42, 0.21), ink, [0, 0.18, 0]);
        part(g, box(1.72, 1.07, 0.16, 0.08), pink, [0, 0.18, 0.19]);
        part(g, slab(polygon([[-0.16, -0.22], [0.24, 0], [-0.16, 0.22]]), 0.08, 0.08), cream, [0, 0.18, 0.33]);
        part(g, box(0.32, 0.4, 0.26, 0.1), ink, [0, -0.62, -0.02]);
        part(g, box(1.05, 0.2, 0.55, 0.1), ink, [0, -0.84, 0.05]);
        return { object: g, width: 2.1 };
    }

    function moon() {
        const g = new THREE.Group();
        // a clay rope bent into a crescent, thick in the middle and rounded to a point at the ends
        const bend = new THREE.Curve();
        bend.getPoint = (u, target = new THREE.Vector3()) => {
            const a = THREE.MathUtils.degToRad(60 + 240 * u);
            return target.set(Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0);
        };
        const rings = 72, sides = 32;
        const crescent = new THREE.TubeGeometry(bend, rings, 0.42, sides);
        const p = crescent.attributes.position, middle = new THREE.Vector3();
        for (let i = 0; i < p.count; i++) {
            const u = Math.floor(i / (sides + 1)) / rings, thick = Math.sin(Math.PI * u) ** 0.75;
            bend.getPoint(u, middle);
            p.setXYZ(i, middle.x + (p.getX(i) - middle.x) * thick, middle.y + (p.getY(i) - middle.y) * thick, p.getZ(i) * thick * 0.85);
        }
        crescent.computeVertexNormals();
        part(g, crescent, yellow, [0.2, 0, 0]).rotation.z = -0.5;
        return { object: g, width: 2.3 };
    }

    return { live: live(), camera: camera(), screen: screen(), moon: moon() };
}
