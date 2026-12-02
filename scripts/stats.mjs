// Generates the profile's stats and language cards (light + dark SVGs) from the
// GitHub GraphQL API. No dependencies; runs in GitHub Actions daily.
//   GH_TOKEN=... GH_USER=tadiPro250 node scripts/stats.mjs
import { writeFileSync, mkdirSync } from "node:fs";

const USER = process.env.GH_USER || "tadiPro250";
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (!TOKEN) throw new Error("Set GH_TOKEN");

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${TOKEN}`, "User-Agent": "profile-stats" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

const data = await gql(
  `query($login: String!) {
    user(login: $login) {
      followers { totalCount }
      repositoriesContributedTo(contributionTypes: [COMMIT, PULL_REQUEST, ISSUE]) { totalCount }
      pullRequests { totalCount }
      issues { totalCount }
      repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
        totalCount
        nodes {
          stargazerCount
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges { size node { name color } }
          }
        }
      }
      contributionsCollection {
        totalCommitContributions
        restrictedContributionsCount
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount } }
        }
      }
    }
  }`,
  { login: USER }
);

const u = data.user;
const cc = u.contributionsCollection;
const repos = u.repositories.nodes;
const days = cc.contributionCalendar.weeks.flatMap((w) => w.contributionDays);

// Streaks over the last year. Today not counting yet doesn't break the streak.
let longest = 0, run = 0;
for (const d of days) { run = d.contributionCount > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
let current = 0;
for (let i = days.length - 1; i >= 0; i--) {
  if (days[i].contributionCount > 0) current++;
  else if (i === days.length - 1) continue;
  else break;
}

const stats = [
  ["Contributions (last year)", cc.contributionCalendar.totalContributions],
  ["Commits (last year)", cc.totalCommitContributions + cc.restrictedContributionsCount],
  ["Current streak", `${current} day${current === 1 ? "" : "s"}`],
  ["Longest streak", `${longest} day${longest === 1 ? "" : "s"}`],
  ["Public repos", u.repositories.totalCount],
  ["Followers", u.followers.totalCount],
  ["Pull requests", u.pullRequests.totalCount],
  ["Contributed to", u.repositoriesContributedTo.totalCount],
];

const langs = {};
for (const r of repos)
  for (const e of r.languages.edges) {
    const l = (langs[e.node.name] ||= { size: 0, color: e.node.color || "#888" });
    l.size += e.size;
  }
const SKIP = new Set(["Shell", "Perl", "CMake", "Objective-C", "MDX"]); // glue, not skills
const ranked = Object.entries(langs).filter(([n]) => !SKIP.has(n)).sort((a, b) => b[1].size - a[1].size);
const top = ranked.slice(0, 8);
const total = top.reduce((s, [, l]) => s + l.size, 0);

const THEMES = {
  dark: { bg: "#0d1117", border: "#30363d", title: "#58a6ff", text: "#c9d1d9", muted: "#8b949e", track: "#21262d" },
  light: { bg: "#ffffff", border: "#d0d7de", title: "#0969da", text: "#1f2328", muted: "#656d76", track: "#eaeef2" },
};
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const FONT = `font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"`;
const W = 440, H = 200;

function frame(t, title, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" ${FONT}>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="10" fill="${t.bg}" stroke="${t.border}"/>
<text x="22" y="34" font-size="16" font-weight="600" fill="${t.title}">${esc(title)}</text>
${body}
</svg>
`;
}

function statsCard(t) {
  const rows = stats.map(([k, v], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 22 + col * 210, y = 66 + row * 36;
    return `<text x="${x}" y="${y}" font-size="11" fill="${t.muted}">${esc(k)}</text>
<text x="${x}" y="${y + 17}" font-size="15" font-weight="600" fill="${t.text}">${esc(v)}</text>`;
  });
  return frame(t, "GitHub stats", rows.join("\n"));
}

function langCard(t) {
  let x = 22;
  const barW = W - 44;
  const segs = top.map(([, l]) => {
    const w = (l.size / total) * barW;
    const s = `<rect x="${x.toFixed(2)}" y="50" width="${Math.max(w, 1).toFixed(2)}" height="10" fill="${l.color}"/>`;
    x += w;
    return s;
  });
  const legend = top.map(([n, l], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const lx = 22 + col * 210, ly = 92 + row * 26;
    const pct = ((l.size / total) * 100).toFixed(1);
    return `<circle cx="${lx + 5}" cy="${ly - 4}" r="5" fill="${l.color}"/>
<text x="${lx + 16}" y="${ly}" font-size="12" fill="${t.text}">${esc(n)} <tspan fill="${t.muted}">${pct}%</tspan></text>`;
  });
  return frame(t, "Most used languages",
    `<clipPath id="c"><rect x="22" y="50" width="${barW}" height="10" rx="5"/></clipPath>
<rect x="22" y="50" width="${barW}" height="10" rx="5" fill="${t.track}"/>
<g clip-path="url(#c)">${segs.join("")}</g>
${legend.join("\n")}`);
}

mkdirSync("assets", { recursive: true });
for (const [name, t] of Object.entries(THEMES)) {
  writeFileSync(`assets/stats-${name}.svg`, statsCard(t));
  writeFileSync(`assets/languages-${name}.svg`, langCard(t));
}
console.log(Object.fromEntries(stats), top.map(([n]) => n));
