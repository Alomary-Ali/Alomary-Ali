#!/usr/bin/env node
/**
 * Generate the profile's statistics SVGs from GitHub's public REST API.
 * No GraphQL access to other repositories is required.
 */
const API = "https://api.github.com";
const USER = process.env.GITHUB_USERNAME || "Alomary-Ali";
const TOKEN = process.env.GITHUB_TOKEN;
const HEADERS = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "Alomary-Ali-profile-statistics",
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
};

const C = {
  bg: "#0B1210",
  panel: "#101B17",
  emerald: "#0F766E",
  emeraldLight: "#78CDB0",
  gold: "#D6B779",
  amber: "#D97706",
  ivory: "#E8EFEA",
  muted: "#91A99B",
  border: "#24443A",
};

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
  })[char]);
}

function compact(value) {
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

async function getJson(url) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: HEADERS,
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) {
        const body = await response.text();
        throw new Error(`GitHub API ${response.status} for ${url}: ${body.slice(0, 350)}`);
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 1200));
    }
  }
  throw lastError;
}

async function mapLimit(items, limit, mapper) {
  const output = new Array(items.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      output[index] = await mapper(items[index], index);
    }
  }));
  return output;
}

async function fetchRepositories() {
  const repositories = [];
  for (let page = 1; page <= 10; page += 1) {
    const batch = await getJson(`${API}/users/${encodeURIComponent(USER)}/repos?type=owner&per_page=100&page=${page}`);
    repositories.push(...batch);
    if (batch.length < 100) break;
  }
  return repositories;
}

function isActivePublicOwnedRepository(repo) {
  return !repo.fork && !repo.private && !repo.archived && !repo.disabled;
}

function statsSvg(profile, repositories) {
  const owned = repositories.filter(isActivePublicOwnedRepository);
  const stars = owned.reduce((sum, repo) => sum + (repo.stargazers_count || 0), 0);
  const metrics = [
    ["ACTIVE PUBLIC REPOSITORIES", compact(owned.length), C.emeraldLight],
    ["STARS EARNED", compact(stars), C.gold],
    ["FOLLOWERS", compact(profile.followers || 0), C.emeraldLight],
    ["FOLLOWING", compact(profile.following || 0), C.gold],
  ];
  const rows = metrics.map(([label, value, accent], index) => {
    const y = 76 + index * 29;
    return `<g class="metric metric-${index}"><circle cx="30" cy="${y - 4}" r="3.5" fill="${accent}"/><text x="45" y="${y}" class="label">${label}</text><text x="282" y="${y}" class="value" text-anchor="end">${value}</text></g>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="495" height="195" viewBox="0 0 495 195" role="img" aria-labelledby="title desc">
<title id="title">GitHub overview for ${escapeXml(USER)}</title>
<desc id="desc">Public repository, star, follower and following counts from GitHub, refreshed by the daily profile workflow.</desc>
<defs><linearGradient id="edge" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${C.emerald}"/><stop offset="1" stop-color="${C.gold}"/></linearGradient></defs>
<style>
.label{font:600 11px Arial,sans-serif;letter-spacing:.5px;fill:${C.ivory}}.value{font:700 15px Arial,sans-serif;fill:${C.gold}}
.metric{opacity:0;transform:translateY(5px);animation:reveal .65s ease-out forwards}.metric-0{animation-delay:.08s}.metric-1{animation-delay:.18s}.metric-2{animation-delay:.28s}.metric-3{animation-delay:.38s}
.orbit{transform-origin:391px 112px;animation:spin 18s linear infinite}.pulse{transform-origin:391px 112px;animation:pulse 2.2s ease-in-out infinite}
@keyframes reveal{to{opacity:1;transform:translateY(0)}}@keyframes spin{to{transform:rotate(360deg)}}@keyframes pulse{0%,100%{opacity:.55;transform:scale(.85)}50%{opacity:1;transform:scale(1.2)}}
@media(prefers-reduced-motion:reduce){.metric{opacity:1;transform:none;animation:none}.orbit,.pulse{animation:none}}
</style>
<rect x="1" y="1" width="493" height="193" rx="14" fill="${C.bg}" stroke="${C.border}"/>
<path d="M15 2H480" stroke="url(#edge)" stroke-width="2"/>
<text x="24" y="35" fill="${C.gold}" font-family="Arial,sans-serif" font-size="16" font-weight="700">GitHub Overview</text>
<text x="470" y="34" text-anchor="end" fill="${C.muted}" font-family="monospace" font-size="9">PUBLIC DATA SNAPSHOT</text>
${rows}
<circle cx="391" cy="112" r="48" fill="${C.panel}" stroke="${C.border}" stroke-width="1.5"/>
<circle class="orbit" cx="391" cy="112" r="39" fill="none" stroke="${C.emerald}" stroke-width="2" stroke-dasharray="3 6"/>
<path d="M370 128L391 88L412 128M378 113H404" fill="none" stroke="${C.gold}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
<circle class="pulse" cx="391" cy="112" r="4" fill="${C.emeraldLight}"/>
<text x="391" y="174" text-anchor="middle" fill="${C.muted}" font-family="monospace" font-size="8" letter-spacing="1.2">ALOMARY-ALI</text>
</svg>`;
}

async function languagesSvg(repositories) {
  const owned = repositories.filter(isActivePublicOwnedRepository);
  const languageMaps = await mapLimit(owned, 6, async (repo) => getJson(repo.languages_url));
  const totals = new Map();
  for (const languageMap of languageMaps) {
    for (const [language, bytes] of Object.entries(languageMap || {})) {
      totals.set(language, (totals.get(language) || 0) + bytes);
    }
  }
  const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const totalBytes = [...totals.values()].reduce((sum, bytes) => sum + bytes, 0);
  const palette = ["#0F766E", "#D6B779", "#78CDB0", "#D97706", "#8DA99A", "#A78B63"];
  const barX = 24;
  const barY = 65;
  const barWidth = 447;
  const bar = ranked.length
    ? ranked.map(([, bytes], index) => {
        const width = (bytes / totalBytes) * barWidth;
        const x = barX + ranked.slice(0, index).reduce((sum, item) => sum + (item[1] / totalBytes) * barWidth, 0);
        return `<rect class="bar-segment segment-${index}" x="${x.toFixed(2)}" y="${barY}" width="${Math.max(0, width).toFixed(2)}" height="12" fill="${palette[index]}" ${index === 0 ? 'rx="6"' : ""}/>`;
      }).join("")
    : "";
  const legend = ranked.length
    ? ranked.map(([name, bytes], index) => {
        const column = index % 2;
        const row = Math.floor(index / 2);
        const x = 27 + column * 225;
        const y = 105 + row * 27;
        const percent = ((bytes / totalBytes) * 100).toFixed(1);
        return `<g class="language-item language-${index}"><circle cx="${x}" cy="${y - 4}" r="5" fill="${palette[index]}"/><text x="${x + 13}" y="${y}" fill="${C.ivory}" font-family="Arial,sans-serif" font-size="11" font-weight="600">${escapeXml(name)}</text><text x="${x + 198}" y="${y}" fill="${C.muted}" font-family="monospace" font-size="10" text-anchor="end">${percent}%</text></g>`;
      }).join("")
    : `<text x="25" y="112" fill="${C.muted}" font-family="Arial,sans-serif" font-size="12">No language data available yet</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="495" height="195" viewBox="0 0 495 195" role="img" aria-labelledby="title desc">
<title id="title">Most used programming languages</title>
<desc id="desc">Language distribution weighted by bytes across active public, non-fork repositories; archived and private repositories are excluded.</desc>
<style>
.bar-segment{opacity:0;transform-box:fill-box;transform-origin:left center;animation:grow .8s cubic-bezier(.2,.7,.2,1) forwards}
.segment-0{animation-delay:.08s}.segment-1{animation-delay:.16s}.segment-2{animation-delay:.24s}.segment-3{animation-delay:.32s}.segment-4{animation-delay:.4s}.segment-5{animation-delay:.48s}
.language-item{opacity:0;animation:reveal .55s ease-out forwards}.language-0{animation-delay:.2s}.language-1{animation-delay:.28s}.language-2{animation-delay:.36s}.language-3{animation-delay:.44s}.language-4{animation-delay:.52s}.language-5{animation-delay:.6s}
@keyframes grow{from{opacity:0;transform:scaleX(.02)}to{opacity:1;transform:scaleX(1)}}@keyframes reveal{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}
@media(prefers-reduced-motion:reduce){.bar-segment,.language-item{opacity:1;transform:none;animation:none}}
</style>
<rect x="1" y="1" width="493" height="193" rx="14" fill="${C.bg}" stroke="${C.border}"/>
<path d="M14 2H480" stroke="${C.emerald}" stroke-width="2"/>
<text x="24" y="35" fill="${C.gold}" font-family="Arial,sans-serif" font-size="16" font-weight="700">Most Used Languages</text>
<text x="470" y="34" text-anchor="end" fill="${C.muted}" font-family="monospace" font-size="9">PUBLIC REPOS</text>
<rect x="${barX}" y="${barY}" width="${barWidth}" height="12" rx="6" fill="${C.border}"/>
${bar}
${legend}
<text x="24" y="181" fill="${C.muted}" font-family="monospace" font-size="8.5" letter-spacing=".7">BYTES OF CODE · FORKS AND ARCHIVED REPOS EXCLUDED</text>
</svg>`;
}

async function main() {
  const profile = await getJson(`${API}/users/${encodeURIComponent(USER)}`);
  const repositories = await fetchRepositories();
  if (!Array.isArray(repositories)) throw new Error("GitHub repositories response was not an array.");
  const stats = statsSvg(profile, repositories);
  const languages = await languagesSvg(repositories);
  await import("node:fs/promises").then(({ writeFile }) => Promise.all([
    writeFile("profile/stats.svg", stats, "utf8"),
    writeFile("profile/top-langs.svg", languages, "utf8"),
  ]));
  console.log(`Generated profile cards from ${repositories.length} public repositories.`);
}

main().catch((error) => {
  console.error("Profile statistics generation failed:", error);
  process.exitCode = 1;
});
