// Animated background: slow, softly lit folds in the light pink of the hero, with the crimson glow rising from the bottom.
import * as THREE from "three";

const fragmentShader = `
uniform vec2 size;
uniform vec2 pointer;
uniform float time;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6. - 15.) + 10.);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * .65 + noise(p * 2.03 + 7.1) * .25 + noise(p * 4.1 + 3.7) * .1; }

// height of the folds
float fold(vec2 p) {
    vec2 q = vec2(noise(p + time * .05), noise(p + vec2(5.2, 1.3) - time * .04));
    float h = fbm(p * .9 + q * 2.2 + vec2(time * .03, -time * .02));
    vec2 d = p - pointer;
    return h + .1 * exp(-dot(d, d) * 5.);
}

void main() {
    vec2 uv = gl_FragCoord.xy / size;
    vec2 p = (uv - .5) * vec2(size.x / size.y, 1.) * 1.5;
    float h = fold(p), e = .02;
    vec3 n = normalize(vec3(h - fold(p + vec2(e, 0)), h - fold(p + vec2(0, e)), e * 2.4));
    float light = dot(n, normalize(vec3(-.55, .75, .8)));
    float shine = pow(max(dot(n, normalize(vec3(-.3, .45, 1.))), 0.), 18.);

    vec3 base = vec3(1., .867, .875); // #FFDDDF
    vec3 color = mix(vec3(.97, .74, .785), base, smoothstep(.0, .62, light));
    color = mix(color, vec3(1., .95, .945), smoothstep(.72, 1., light) * .6);
    color += shine * .035;

    // ellipse of the design: centre 20% below the bottom edge
    float d = length(vec2((uv.x - .5) / .84, (uv.y + .2) / .62));
    float glow = .7 * max(0., 1. - d);
    color = mix(color, vec3(.871, .063, .318) * (.8 + .3 * light), glow * (.85 + .3 * h));
    color += (hash(gl_FragCoord.xy) - .5) * .012; // hides banding
    gl_FragColor = vec4(color, 1.);
}`;

export function createBackground(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
    const uniforms = { size: { value: new THREE.Vector2(1, 1) }, pointer: { value: new THREE.Vector2(9, 9) }, time: { value: 0 } };
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms, fragmentShader, vertexShader: "void main() { gl_Position = vec4(position.xy, 0., 1.); }" })));
    const camera = new THREE.Camera();
    return {
        resize(w, h) {
            renderer.setPixelRatio(0.6); // everything here is soft, so it can be drawn small
            renderer.setSize(w, h, false);
            renderer.getDrawingBufferSize(uniforms.size.value);
        },
        // x, y: pointer inside the canvas, in pixels
        render(t, dt, x, y, w, h) {
            const { value } = uniforms.pointer;
            value.x = THREE.MathUtils.damp(value.x, ((x / w - 0.5) * 1.5 * w) / h, 3, dt);
            value.y = THREE.MathUtils.damp(value.y, (0.5 - y / h) * 1.5, 3, dt);
            uniforms.time.value = t + 20;
            renderer.render(scene, camera);
        }
    };
}
