// Draws assets/stats.svg from GitHub's own API. Run daily by .github/workflows/stats.yml.
import { writeFileSync } from 'node:fs';

const login = 'balaji-mallepalli';
// Notebook files count their saved output as code, which would drown out everything else.
const skip = new Set(['Jupyter Notebook']);

const query = `query($login: String!) {
  user(login: $login) {
    contributionsCollection { contributionCalendar {
      totalContributions weeks { contributionDays { date contributionCount } }
    } }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      nodes { languages(first: 20) { edges { size node { name color } } } }
    }
  }
}`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'User-Agent': 'profile-stats' },
  body: JSON.stringify({ query, variables: { login } }),
  signal: AbortSignal.timeout(30000),
});
const json = await res.json();
if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? json));
const { contributionsCollection, repositories } = json.data.user;

const calendar = contributionsCollection.contributionCalendar;
const days = calendar.weeks.flatMap((w) => w.contributionDays);
let run = 0;
let longest = 0;
for (const d of days) {
  run = d.contributionCount > 0 ? run + 1 : 0;
  longest = Math.max(longest, run);
}
const figures = [
  [calendar.totalContributions, 'contributions in a year'],
  [days.filter((d) => d.contributionCount > 0).length, 'active days'],
  [longest, 'days in longest streak'],
  [repositories.totalCount, 'public projects'],
];

const sizes = new Map();
for (const repo of repositories.nodes)
  for (const { size, node } of repo.languages.edges)
    if (!skip.has(node.name)) {
      const seen = sizes.get(node.name) ?? { size: 0, color: node.color ?? '#80848c' };
      sizes.set(node.name, { ...seen, size: seen.size + size });
    }
const top = [...sizes].sort((a, b) => b[1].size - a[1].size).slice(0, 6);
const sum = top.reduce((n, [, l]) => n + l.size, 0);

const W = 1280, M = 64, inner = W - 2 * M;
let x = M;
const bar = top.map(([, l]) => {
  const w = (l.size / sum) * inner;
  const r = `<rect x="${x.toFixed(1)}" y="196" width="${w.toFixed(1)}" height="12" fill="${l.color}"/>`;
  x += w;
  return r;
}).join('');
const legend = top.map(([name, l], i) => {
  const lx = M + (i * inner) / 6;
  return `<circle cx="${lx + 7}" cy="246" r="7" fill="${l.color}"/><text x="${lx + 24}" y="253" class="l">${name} ${((l.size / sum) * 100).toFixed(0)}%</text>`;
}).join('');
const nums = figures.map(([n, label], i) => {
  const fx = M + (i * inner) / 4;
  return `<text x="${fx}" y="104" class="n">${n.toLocaleString('en-US')}</text><text x="${fx}" y="142" class="l">${label}</text>`;
}).join('');

writeFileSync('assets/stats.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 300" role="img" aria-label="GitHub stats: ${figures.map((f) => f.join(' ')).join(', ')}">
<style>text{font-family:-apple-system,"Segoe UI",Helvetica,Arial,sans-serif}.n{font-size:60px;font-weight:800;font-style:italic;fill:#ecedef}.l{font-size:21px;fill:#a3a6ad}</style>
<rect width="${W}" height="300" fill="#0b0c0e"/>
${nums}
<clipPath id="c"><rect x="${M}" y="196" width="${inner}" height="12" rx="6"/></clipPath><g clip-path="url(#c)">${bar}</g>
${legend}
</svg>
`);
console.log(figures.map((f) => f.join(' ')).join(' | '), '||', top.map(([n]) => n).join(', '));
