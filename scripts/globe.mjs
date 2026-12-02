// Builds assets/skills-globe.svg: skill icons on a slowly spinning 3D sphere.
// GitHub strips scripts from README images, so the motion is pure SMIL with the
// 3D projection precomputed per frame. Icons are inlined from skillicons.dev
// because an <img> SVG can't load external files.
//   node scripts/globe.mjs
import { writeFileSync } from "node:fs";

const ICONS = [
  "py", "swift", "kotlin", "ts", "js", "cpp", "c", "dart", "html", "css",
  "nextjs", "react", "nodejs", "tailwind", "flutter", "androidstudio", "apple",
  "supabase", "vercel", "raspberrypi", "arduino", "linux", "unity", "opencv",
  "git", "github", "vscode",
];
const SIZE = 460, CX = SIZE / 2, CY = SIZE / 2, R = 168;
const ICON = 46;          // icon size at the front of the sphere
const PERIOD = 36;        // seconds per revolution
const FRAMES = 120;
const TILT = (-16 * Math.PI) / 180;

// Fetch each icon and turn it into a <symbol>, prefixing internal ids so
// gradients from different icons don't collide.
const symbols = [];
for (const id of ICONS) {
  const svg = await (await fetch(`https://skillicons.dev/icons?i=${id}`)).text();
  const m = svg.match(/<svg[^>]*viewBox="([^"]+)"[^>]*>([\s\S]*)<\/svg>\s*$/);
  if (!m) throw new Error(`Unexpected SVG for ${id}`);
  const body = m[2]
    .replace(/\bid="([^"]+)"/g, `id="${id}-$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${id}-$1)`)
    .replace(/(xlink:)?href="#([^"]+)"/g, `$1href="#${id}-$2"`);
  symbols.push(`<symbol id="i-${id}" viewBox="${m[1]}">${body}</symbol>`);
}

// Even spread over the sphere (Fibonacci lattice).
const pts = ICONS.map((_, i) => {
  const y = 1 - (2 * (i + 0.5)) / ICONS.length;
  const r = Math.sqrt(1 - y * y);
  const th = Math.PI * (3 - Math.sqrt(5)) * i;
  return [Math.cos(th) * r, y, Math.sin(th) * r];
});

const f1 = (n) => (Math.round(n * 10) / 10).toString();
const f3 = (n) => (Math.round(n * 1000) / 1000).toString();

function track([x0, y0, z0]) {
  const pos = [], scale = [], front = [], back = [];
  for (let k = 0; k <= FRAMES; k++) {
    const a = (2 * Math.PI * k) / FRAMES;
    const x = x0 * Math.cos(a) + z0 * Math.sin(a);
    const z1 = -x0 * Math.sin(a) + z0 * Math.cos(a);
    const y = y0 * Math.cos(TILT) - z1 * Math.sin(TILT);
    const z = y0 * Math.sin(TILT) + z1 * Math.cos(TILT);
    const depth = (z + 1) / 2;                      // 0 back .. 1 front
    const s = 0.55 + 0.45 * depth;
    pos.push(`${f1(CX + x * R)},${f1(CY + y * R)}`);
    scale.push(f3(s));
    const op = 0.18 + 0.82 * depth ** 1.4;
    front.push(f3(z > 0 ? op : 0));
    back.push(f3(z > 0 ? 0 : op));
  }
  return { pos: pos.join(";"), scale: scale.join(";"), front: front.join(";"), back: back.join(";") };
}

const anim = (attr, values, extra = "") =>
  `<animate${extra} attributeName="${attr}" dur="${PERIOD}s" repeatCount="indefinite" values="${values}"/>`;

function icon(id, t, which) {
  return `<g><animateTransform attributeName="transform" type="translate" dur="${PERIOD}s" repeatCount="indefinite" values="${t.pos}"/>` +
    `<g><animateTransform attributeName="transform" type="scale" dur="${PERIOD}s" repeatCount="indefinite" values="${t.scale}"/>` +
    `<use href="#i-${id}" x="${-ICON / 2}" y="${-ICON / 2}" width="${ICON}" height="${ICON}" opacity="0">${anim("opacity", t[which])}</use></g></g>`;
}

// Back hemisphere first, then the front, so front icons always sit on top.
const tracks = pts.map(track);
const backLayer = ICONS.map((id, i) => icon(id, tracks[i], "back")).join("\n");
const frontLayer = ICONS.map((id, i) => icon(id, tracks[i], "front")).join("\n");

// Wireframe: a fixed outline and latitude rings, plus meridians whose width
// follows the spin.
const sinT = Math.sin(TILT), cosT = Math.cos(TILT);
const lats = [-0.66, -0.33, 0, 0.33, 0.66].map((lat) => {
  const rr = R * Math.sqrt(1 - lat * lat);
  return `<ellipse cx="${CX}" cy="${f1(CY + lat * R * cosT)}" rx="${f1(rr)}" ry="${f1(Math.abs(rr * sinT))}"/>`;
}).join("");
const meridians = [0, 1, 2, 3].map((m) => {
  const vals = [];
  for (let k = 0; k <= FRAMES; k++) vals.push(f1(Math.abs(R * Math.cos((2 * Math.PI * k) / FRAMES + (m * Math.PI) / 4))));
  return `<ellipse cx="${CX}" cy="${CY}" rx="${R}" ry="${R}">${anim("rx", vals.join(";"))}</ellipse>`;
}).join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
<title>Tech stack: ${ICONS.join(", ")}</title>
<defs>
<radialGradient id="glow" cx="50%" cy="45%" r="50%"><stop offset="0" stop-color="#58a6ff" stop-opacity="0.16"/><stop offset="0.75" stop-color="#1f6feb" stop-opacity="0.05"/><stop offset="1" stop-color="#1f6feb" stop-opacity="0"/></radialGradient>
${symbols.join("\n")}
</defs>
<circle cx="${CX}" cy="${CY}" r="${R + 34}" fill="url(#glow)"/>
<g fill="none" stroke="#8b949e" stroke-opacity="0.22" stroke-width="1">
<circle cx="${CX}" cy="${CY}" r="${R}"/>${lats}${meridians}
</g>
${backLayer}
${frontLayer}
</svg>
`;
writeFileSync("assets/skills-globe.svg", svg);
console.log(`assets/skills-globe.svg ${(svg.length / 1024).toFixed(0)} KB, ${ICONS.length} icons`);
