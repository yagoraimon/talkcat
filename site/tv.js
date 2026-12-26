// Tube of the analog TV: draws the frame and the displacement map that bends the page like curved glass.
// Both use the same curve, so the edge of the picture always ends under the frame.
const map = document.querySelector("#tube feImage");
const bend = document.querySelector("#tube feDisplacementMap");
const bezel = document.querySelector(".bezel");
const canvas = document.createElement("canvas");
const g = canvas.getContext("2d");
const SIZE = 256;
canvas.width = canvas.height = SIZE;

function draw() {
    const w = innerWidth, h = innerHeight, short = Math.min(w, h);
    const bulge = short * 0.05; // how far the corners move in, in pixels
    const kx = bulge / (w / 2), ky = bulge / (h / 2);

    // x, y go from -1 to 1. Near the edges, the pixel shown at (x, y) comes from (x * (1 + kx * y²), y * (1 + ky * x²)).
    // The middle stays flat: the filter moves whole pixels, which would break small text.
    const pixels = g.createImageData(SIZE, SIZE);
    for (let i = 0; i < SIZE * SIZE; i++) {
        const x = (((i % SIZE) + 0.5) / SIZE) * 2 - 1, y = ((Math.floor(i / SIZE) + 0.5) / SIZE) * 2 - 1;
        const t = Math.max(0, (Math.max(Math.abs(x), Math.abs(y)) - 0.55) / 0.45), near = 127.5 * t * t * (3 - 2 * t);
        pixels.data.set([127.5 + near * x * y * y, 127.5 + near * y * x * x, 0, 255], i * 4);
    }
    g.putImageData(pixels, 0, 0);
    map.setAttribute("href", canvas.toDataURL());
    map.setAttribute("width", w);
    map.setAttribute("height", h);
    bend.setAttribute("scale", bulge * 2);

    // edge of the picture: a rounded rectangle seen through the same curve
    const inset = Math.max(7, short * 0.018), corner = 14;
    let edge = "";
    for (let i = 0; i < 240; i++) {
        const a = (i / 240) * Math.PI * 2;
        const c = Math.cos(a), s = Math.sin(a), r = (Math.abs(c) ** corner + Math.abs(s) ** corner) ** (-1 / corner);
        const sx = c * r * (1 - inset / (w / 2)), sy = s * r * (1 - inset / (h / 2));
        let x = sx, y = sy;
        for (let n = 0; n < 6; n++) [x, y] = [sx / (1 + kx * y * y), sy / (1 + ky * x * x)];
        edge += `${i ? "L" : "M"}${((x + 1) * w / 2).toFixed(1)} ${((y + 1) * h / 2).toFixed(1)}`;
    }
    bezel.setAttribute("viewBox", `0 0 ${w} ${h}`);
    bezel.querySelector(".case").setAttribute("d", `M-9 -9H${w + 9}V${h + 9}H-9Z${edge}Z`);
    for (const line of bezel.querySelectorAll(".edge")) line.setAttribute("d", `${edge}Z`);
}
draw();
addEventListener("resize", draw);

const now = new Date();
const two = n => String(n).padStart(2, "0");
document.querySelector(".osd .date").textContent = `${two(now.getHours())}:${two(now.getMinutes())}\n${two(now.getDate())}.${two(now.getMonth() + 1)}.${now.getFullYear()}`;
