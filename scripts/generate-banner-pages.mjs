#!/usr/bin/env node
/**
 * generate-banner-pages.mjs
 * -----------------------------------------
 * Generates two banner-timing pages:
 *   /next-banner/   — current + next banner info, countdown, simulator links
 *   /countdown/     — current event-wish window and the official duration
 *
 * Data source: scripts/banner-schedule.json (update manually when banners change)
 *
 * Both pages use external JS for countdown timers (CSP-safe: script-src 'self').
 *
 * Run:  node scripts/generate-banner-pages.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DATA_FILE = join(ROOT, 'scripts', 'banner-schedule.json')
const CANONICAL_BASE = 'https://genshinwishsimulator.app'
const ADSENSE_CLIENT = (process.env.ADSENSE_CLIENT || '').trim()
const GA_ID = 'G-HGMKQ47FZK'

const schedule = JSON.parse(readFileSync(DATA_FILE, 'utf8'))
const current = schedule.phases[0]
const next = schedule.phases[1]

// Load banner history for the history table
const HISTORY_FILE = join(ROOT, 'scripts', 'banner-history.json')
let bannerHistory = { versions: [] }
try { bannerHistory = JSON.parse(readFileSync(HISTORY_FILE, 'utf8')) } catch {}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function formatDate(iso) {
  return new Date(iso).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC')
}

function isOfficial(phase) {
  return Boolean(phase && phase.durationText)
}

function jsonEscape(value) {
  return JSON.stringify(String(value)).slice(1, -1)
}

function wishHeading(wish) {
  return wish.name || wish.kind
}

function wishCard(wish) {
  const bits = []
  if (wish.kind && wish.name && wish.kind !== wish.name) bits.push(`<p>${esc(wish.kind)}</p>`)
  if (wish.featured) bits.push(`<p>${esc(wish.featured)}</p>`)
  const stars = (wish.fourStars || []).filter((name) => name && name !== 'TBA')
  if (stars.length) bits.push(`<p>4★ rate-up: ${stars.map(esc).join(', ')}</p>`)
  if (wish.note) bits.push(`<p>${esc(wish.note)}.</p>`)
  return `<div class="banner-card current">
    <span class="tag tag-now">NOW</span>
    <h2>${esc(wishHeading(wish))}</h2>
    ${bits.join('\n    ')}
  </div>`
}

function wishParagraph(wish) {
  const bits = []
  if (wish.kind && wish.name && wish.kind !== wish.name) bits.push(esc(wish.kind))
  if (wish.featured) bits.push(esc(wish.featured))
  const stars = (wish.fourStars || []).filter((name) => name && name !== 'TBA')
  if (stars.length) bits.push(`4★ rate-up: ${stars.map(esc).join(', ')}`)
  if (wish.note) bits.push(esc(wish.note))
  return `<p><strong>${esc(wishHeading(wish))}</strong> — ${bits.join('. ')}.</p>`
}

function previousParagraph(phase) {
  const prev = phase.previous
  if (!prev?.durationText) return ''
  return `<p>The previous phase was Version ${esc(prev.version)} ${esc(prev.label)} (${esc(prev.durationText)}): ${esc(prev.summary)}.</p>`
}

function noticeParagraph(info) {
  if (!info?.url || !info?.title) return ''
  return `<p>Duration and lineup follow the official HoYoLAB notice <a href="${esc(info.url)}">${esc(info.title)}</a>.</p>`
}

// Most recent confirmed (non-TBA) banner from history — used for factual
// "next banner after X" phrasing when the current phase is unannounced.
const lastConfirmed = bannerHistory.versions
  .flatMap(v => v.phases.map(p => ({ ...p, version: v.version })))
  .filter(p => p.character && p.character !== 'TBA' && new Date(p.end) < new Date())
  .sort((a, b) => new Date(b.end) - new Date(a.end))[0]

// ──────────────────────────────────────────────
// /next-banner/
// ──────────────────────────────────────────────
function generateNextBanner() {
  const OUT_DIR = join(ROOT, 'public', 'next-banner')
  mkdirSync(OUT_DIR, { recursive: true })

  const official = isOfficial(current)
  let titleFull
  let h1Html
  let introHtml
  let countdownBlock
  let bannerGridHtml
  let afterGridHtml
  let whenEndsTitleHtml
  let whenEndsBodyHtml
  let pullOrSaveTitleHtml
  let faqNextAnswer
  let metaDesc
  let ogDesc
  let articleDescription

  if (official) {
    const phaseLabel = `Version ${current.version} ${current.label}`
    const launched = schedule.versionLaunched ? ` (launched ${schedule.versionLaunched})` : ''
    const subtitle = schedule.versionSubtitle ? ` of ${schedule.versionSubtitle}` : ''
    titleFull = `Genshin Next Banner: Current ${phaseLabel}`
    h1Html = `<h1>Genshin Next Banner — Current ${esc(phaseLabel)}</h1>`
    introHtml = `<p>${esc(phaseLabel)}${esc(subtitle)}${esc(launched)} is the current Genshin Impact event-wish window. The official Event Wish Duration, written the same way for all four wishes, is <strong>${esc(current.durationText)}</strong>.</p>
${previousParagraph(current)}
${noticeParagraph(schedule.officialNotice)}`
    countdownBlock = `<div class="countdown-label">${esc(phaseLabel)} is the current event-wish window</div>
<div class="countdown duration" id="countdown">${esc(current.durationText)}</div>
<div class="countdown-label">Official Event Wish Duration, quoted as written. The notice does not label a timezone on this line, so this page does not convert it to UTC.</div>`
    bannerGridHtml = (current.wishes || []).map(wishCard).join('\n  ')
    afterGridHtml = `<p><a class="sim-cta" href="/">Try the wish simulator →</a></p>
  <div class="banner-card next-phase">
    <span class="tag tag-next">NEXT</span>
    <h2>Next phase — not yet officially announced</h2>
    <p>${esc(current.upcoming?.summary || 'The next phase has not yet been officially announced.')}</p>
    <a class="sim-cta" href="/countdown/">See full countdown →</a>
  </div>`
    whenEndsTitleHtml = `When does the ${esc(phaseLabel)} banner end?`
    whenEndsBodyHtml = `<p>The official Event Wish Duration is <strong>${esc(current.durationText)}</strong>. Harmonious Abundance, Ya-hoho! Compendium, Epitome Invocation, and the Chronicled Wish Names Forged Beneath Blazing Skies all use that duration. The notice does not label a timezone on the duration line, so this page quotes it as written and does not convert it to UTC. The same duration is quoted on the <a href="/countdown/">countdown page</a>.</p>`
    pullOrSaveTitleHtml = `Should you pull in ${esc(phaseLabel)} or save?`
    faqNextAnswer = current.upcoming?.summary || 'The next phase has not yet been officially announced.'
    metaDesc = `${phaseLabel} is the current Genshin Impact event-wish window: ${current.durationText}. Zibai, Linnea, Epitome Invocation, and Chronicled Wish are running. The next phase is not announced.`
    ogDesc = `${phaseLabel} event wishes run ${current.durationText}. The next phase is not officially announced.`
    articleDescription = `${phaseLabel} is the current Genshin Impact event-wish window. Official duration: ${current.durationText}. The next phase has not yet been officially announced.`
  } else {
  const curChar = current.character
  const nxtChar = current.next
  const isCurTBA = curChar.name === 'TBA' || curChar.name === undefined
  const isNxtTBA = nxtChar.character === 'TBA' || nxtChar.character === undefined
  const now = new Date()
  const endUtc = new Date(current.endUtc)
  const isBannerEnded = now > endUtc
  const isBannerNotStarted = now < new Date(current.startUtc)

  // Determine page state
  let pageState = 'active' // 'active' | 'ended' | 'not-started'
  if (isBannerEnded) pageState = 'ended'
  else if (isBannerNotStarted) pageState = 'not-started'

  // Title: named character when known; otherwise "after <last confirmed>" + version
  titleFull = isCurTBA
    ? (lastConfirmed
      ? `Genshin Next Banner After ${lastConfirmed.character}: Countdown & Prediction`
      : `Genshin Next Banner ${current.version}: Countdown & Prediction`)
    : `Genshin Next Banner: ${curChar.name} + Countdown & Prediction`

  // Helper for conditional text
  const charOrTBA = (val) => (val === 'TBA' || val === undefined ? 'To be announced' : val)
  // Build stat row only if not TBA
  const statRowHtml = isCurTBA ? '' : `
    <div class="stat-row">
      <span><b>${esc(curChar.element)}</b> Element</span>
      <span><b>${esc(curChar.weapon)}</b> Weapon</span>
      <span><b>${esc(curChar.role)}</b> Role</span>
    </div>`

  // Build 4-star display, filter out TBA
  const fourStars = (current.fourStars || []).filter(s => s !== 'TBA' && s !== undefined)
  const fourStarsHtml = fourStars.length > 0
    ? `<p>4★ rate-up: ${fourStars.map(esc).join(', ')}</p>`
    : '<p>4★ rate-up: To be announced</p>'

  // H1 display
  h1Html = isCurTBA
    ? (lastConfirmed
      ? `<h1>Genshin Next Banner After ${esc(lastConfirmed.character)} — Version ${esc(current.version)} ${esc(current.label)}</h1>`
      : `<h1>Genshin Next Banner — Version ${esc(current.version)}</h1>`)
    : `<h1>Genshin Next Banner: <span class="star">${'★'.repeat(curChar.rarity || 5)}</span> ${esc(curChar.name)}</h1>`

  // Intro paragraph
  introHtml = isCurTBA
    ? `<p>Genshin Impact Version ${esc(current.version)} ${esc(current.label)} runs until <strong>${formatDate(current.endUtc)}</strong>. The featured character for this phase is not yet confirmed in our schedule${lastConfirmed ? ` — the most recent confirmed banner was <strong>${esc(lastConfirmed.character)}</strong> (${esc(lastConfirmed.element)}, ended ${esc(lastConfirmed.end)})` : ''}. Live countdown, next-phase start date and full banner history below.</p>`
    : `<p>The current Genshin Impact banner features <strong>${esc(curChar.name)}</strong> — a ${curChar.rarity}-star <strong>${esc(curChar.element)}</strong> ${esc(curChar.weapon)} user (${esc(curChar.role)}). Banner ends <strong>${formatDate(current.endUtc)}</strong>. Countdown and next-phase prediction below.</p>`

  // Countdown card
  const countdownLabelHtml = pageState === 'ended'
    ? '<div class="countdown-label">This banner has ended</div>'
    : '<div class="countdown-label">Current banner ends in</div>'

  // Current banner card
  const currentCardHtml = isCurTBA
    ? `<div class="banner-card current">
    <span class="tag tag-now">NOW</span>
    <h2>Version ${esc(current.version)} ${esc(current.label)} — Details Pending</h2>
    ${fourStarsHtml}
    <p>Ends ${formatDate(current.endUtc)}. Featured 5★ to be confirmed. <a href="/characters/">Browse all character simulators</a> or try the <a href="/">wish simulator</a> while you wait.</p>
    <a class="sim-cta" href="/">Try the wish simulator →</a>
  </div>`
    : `<div class="banner-card current">
    <span class="tag tag-now">NOW</span>
    <h2>${esc(curChar.name)} <span class="star">${'★'.repeat(curChar.rarity || 5)}</span></h2>
    ${statRowHtml}
    ${fourStarsHtml}
    <p>Phase: ${esc(current.label)} · Version ${esc(current.version)}</p>
    <a class="sim-cta" href="/">Try the wish simulator →</a>
  </div>`

  // Next phase card
  const nextCardHtml = isNxtTBA
    ? `<div class="banner-card next-phase">
    <span class="tag tag-next">NEXT</span>
    <h2>Version ${esc(next.version)} ${esc(next.label)} — To be announced</h2>
    <p>Next phase character to be announced. Expected start: ${formatDate(next.startUtc)}</p>
    <a class="sim-cta" href="/countdown/">See full countdown →</a>
  </div>`
    : `<div class="banner-card next-phase">
    <span class="tag tag-next">NEXT</span>
    ${nxtChar.speculated ? '<span class="tag tag-spec">SPECULATION</span>' : ''}
    <h2>${esc(nxtChar.character)} <span class="star">${'★'.repeat(nxtChar.rarity || 5)}</span></h2>
    <div class="stat-row">
      <span><b>${esc(nxtChar.element)}</b> Element</span>
      <span><b>${esc(nxtChar.weapon)}</b> Weapon</span>
      <span><b>${esc(nxtChar.role)}</b> Role</span>
    </div>
    <p>Expected start: ${formatDate(next.startUtc)}</p>
    <a class="sim-cta" href="/countdown/">See full countdown →</a>
  </div>`

  countdownBlock = `${countdownLabelHtml}
<div class="countdown" id="countdown" data-end="${current.endUtc}">—</div>
<div class="tz-row" id="tzRow"></div>`
  bannerGridHtml = `${currentCardHtml}
  ${nextCardHtml}`
  afterGridHtml = ''

  // "When does X banner end?" section
  whenEndsTitleHtml = isCurTBA ? 'When does the current banner end?' : `When does the ${esc(curChar.name)} banner end?`
  whenEndsBodyHtml = isCurTBA
    ? `<p>The current Version ${esc(current.version)} ${esc(current.label)} banner ends <strong>${formatDate(current.endUtc)}</strong>. After it ends, Version ${esc(next.version)} ${esc(next.label)} begins on ${formatDate(next.startUtc)}. Track the exact moment on the <a href="/countdown/">countdown page</a>.</p>`
    : `<p>The current character event banner featuring ${esc(curChar.name)} runs from ${formatDate(current.startUtc)} to <strong>${formatDate(current.endUtc)}</strong>. That gives you roughly ${Math.round((endUtc - new Date(current.startUtc)) / 86400000)} days. After this phase ends, the next phase (${next.label}) begins immediately with ${charOrTBA(nxtChar.character)}.</p>`

  // "Should you pull for X or save for Y?" section
  pullOrSaveTitleHtml = isCurTBA && isNxtTBA
    ? 'Planning your pulls'
    : isCurTBA
    ? `Should you save for ${charOrTBA(nxtChar.character)}?`
    : isNxtTBA
    ? `Should you pull for ${esc(curChar.name)} or save?`
    : `Should you pull for ${esc(curChar.name)} or save for ${esc(nxtChar.character)}?`

  // FAQ answer for "When is the next Genshin banner?"
  faqNextAnswer = isNxtTBA
    ? `The next phase (Version ${next.version} ${next.label}) begins ${formatDate(next.startUtc)}. Character details to be announced.`
    : `The next phase begins ${formatDate(next.startUtc)} with ${nxtChar.character}. Check the next banner page for live countdown and updates.`

  metaDesc = isCurTBA
    ? `When does the current Genshin Impact banner end? Version ${current.version} ${current.label} runs until ${formatDate(current.endUtc)}${lastConfirmed ? `, after ${lastConfirmed.character}'s banner` : ''}. Live countdown, next banner prediction and wish simulator.`
    : `When does the current Genshin Impact banner end? ${curChar.name} is up now until ${formatDate(current.endUtc)}. See the countdown, next banner prediction, and jump into the wish simulator.`
  ogDesc = `Current banner ends ${formatDate(current.endUtc)}. See the next Genshin banner prediction, countdown timer, and wish simulator.`
  articleDescription = isCurTBA
    ? `Genshin Impact Version ${current.version} next banner${lastConfirmed ? ' after ' + lastConfirmed.character : ''}: end date, live countdown and next-phase predictions.`
    : `Current Genshin banner featuring ${curChar.name} ends ${formatDate(current.endUtc)}. Includes countdown, next phase speculation, and wish simulator.`
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titleFull}</title>
<meta name="description" content="${esc(metaDesc)}">
<link rel="canonical" href="${CANONICAL_BASE}/next-banner/">
<meta name="robots" content="index,follow">
<meta name="adsense-client" content="${ADSENSE_CLIENT}">
<meta name="ga-measurement" content="${GA_ID}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<meta property="og:type" content="article">
<meta property="og:title" content="${titleFull}">
<meta property="og:description" content="${esc(ogDesc)}">
<meta property="og:url" content="${CANONICAL_BASE}/next-banner/">
<meta property="og:image" content="${CANONICAL_BASE}/og-card.svg">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${titleFull}">
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Article",
  "headline": "${titleFull}",
  "description": "${jsonEscape(articleDescription)}",
  "url": "${CANONICAL_BASE}/next-banner/",
  "author": { "@type": "Organization", "name": "Astral Wish Lab" },
  "datePublished": "${schedule.updated}",
  "dateModified": "${schedule.updated}"
}
</script>
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "mainEntity": [
    { "@type": "Question", "name": "How long does a Genshin banner last?",
      "acceptedAnswer": { "@type": "Answer", "text": "Each phase lasts about 3 weeks (21 days). A version typically has two phases, so a version lasts about 6 weeks." } },
    { "@type": "Question", "name": "Does pity reset between banners?",
      "acceptedAnswer": { "@type": "Answer", "text": "No. Pity carries over between all character event banners. If you are at 70 pity now, you stay at 70 pity when the next banner starts." } },
    { "@type": "Question", "name": "When is the next Genshin banner?",
      "acceptedAnswer": { "@type": "Answer", "text": "${jsonEscape(faqNextAnswer)}" } }
  ]
}
</script>
<style>
:root{--bg:#0a0f1e;--card:#131a2f;--line:#26304f;--text:#e8ecf7;--dim:#9aa4c4;--accent:#e8a0bf;--gold:#ffd166;--cyan:#83e4df}
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,'Segoe UI',Roboto,sans-serif;background:var(--bg);color:var(--text);line-height:1.65}
.wrap{max-width:820px;margin:0 auto;padding:28px 20px}
a{color:#ffd6e8}
h1{font-size:1.85rem;line-height:1.25;margin:0 0 8px}
h2{font-size:1.35rem;margin:0 0 10px;color:var(--cyan)}
.star{color:var(--gold);letter-spacing:2px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px;margin:18px 0}
.card h2{margin-top:0}
.countdown{font:700 clamp(28px,5vw,48px) ui-monospace,monospace;color:var(--gold);text-align:center;padding:20px 0;letter-spacing:2px}
.countdown.duration{font-size:clamp(16px,3.4vw,28px);letter-spacing:0;line-height:1.35}
.countdown-label{text-align:center;color:var(--dim);font-size:13px;margin-bottom:8px}
.tz-row{display:flex;gap:12px;flex-wrap:wrap;justify-content:center;margin:10px 0}
.tz-chip{padding:6px 14px;border:1px solid var(--line);border-radius:20px;font-size:12px;color:var(--dim);background:transparent}
.tz-chip.active{border-color:var(--cyan);color:var(--cyan)}
.banner-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}
@media(max-width:600px){.banner-grid{grid-template-columns:1fr}}
.banner-card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px}
.banner-card.current{border-color:var(--accent)}
.banner-card.next-phase{border-color:var(--cyan);border-style:dashed}
.tag{display:inline-block;padding:3px 10px;border-radius:4px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.06em}
.tag-now{background:var(--accent);color:#1a2035}
.tag-next{background:transparent;border:1px solid var(--cyan);color:var(--cyan)}
.tag-spec{background:transparent;border:1px solid var(--dim);color:var(--dim);font-size:10px}
.sim-cta{display:inline-block;margin-top:14px;padding:10px 20px;background:var(--accent);color:#1a2035;font-weight:700;border-radius:8px;text-decoration:none}
.sim-cta:hover{opacity:.9}
.stat-row{display:flex;gap:20px;flex-wrap:wrap;margin:10px 0}
.stat-row span{font-size:13px;color:var(--dim)}
.stat-row b{color:var(--text)}
.faq-list{list-style:none;padding:0}
.faq-list li{border-top:1px solid var(--line);padding:14px 0}
.faq-list h3{margin:0 0 6px;font-size:1rem;color:var(--text)}
.faq-list p{margin:0;color:var(--dim);font-size:14px;line-height:1.6}
footer{margin-top:34px;color:var(--dim);font-size:.85rem}
.ad-slot{margin-top:18px;min-height:0}.ad-slot:empty{display:none}
</style>
</head>
<body>
<div class="wrap">
<p><a href="/">← Back to Astral Wish Lab — Genshin Wish Simulator</a></p>

${h1Html}
${introHtml}

<div class="card">
${countdownBlock}
</div>

<div class="banner-grid">
  ${bannerGridHtml}
</div>
${afterGridHtml}

<div class="card">
<h2>${whenEndsTitleHtml}</h2>
${whenEndsBodyHtml}
<p>Both pity and the 50/50 guarantee carry over between phases and versions, so pulls spent now still count toward future banners.</p>
</div>

<div class="card">
<h2>${pullOrSaveTitleHtml}</h2>
<p>Use the <a href="/">wish simulator</a> to rehearse your pulls and see how your pity state affects the odds. If you're at soft pity (pull 74+), your next 5★ is likely imminent — check the <a href="/guides/pity-system/">soft pity math</a> for exact probabilities. For budgeting across multiple banners, the <a href="/guides/primogem-planning/">primogem planning guide</a> breaks down F2P, Welkin, and BP income per patch.</p>
</div>

<div class="card">
<h2>Genshin banner history: all character event banners by version</h2>
<p>Below is a record of every character event banner since version 6.3. Each version has two phases, each lasting approximately 3 weeks. Use this table to look up past banners, check rerun patterns, and plan ahead for future reruns.</p>
<div style="overflow-x:auto">
<table style="width:100%;border-collapse:collapse;font-size:13px;margin:14px 0">
<thead><tr><th style="text-align:left;padding:8px 10px;border-bottom:2px solid var(--line);color:var(--cyan)">Version</th><th style="text-align:left;padding:8px 10px;border-bottom:2px solid var(--line);color:var(--cyan)">Phase</th><th style="text-align:left;padding:8px 10px;border-bottom:2px solid var(--line);color:var(--cyan)">Character</th><th style="text-align:left;padding:8px 10px;border-bottom:2px solid var(--line);color:var(--cyan)">Element</th><th style="text-align:left;padding:8px 10px;border-bottom:2px solid var(--line);color:var(--cyan)">Dates</th></tr></thead>
<tbody>
${bannerHistory.versions.map(v => v.phases.map(p => `<tr><td style="padding:6px 10px;border-bottom:1px solid var(--line)">${esc(v.version)}</td><td style="padding:6px 10px;border-bottom:1px solid var(--line)">${esc(p.label)}</td><td style="padding:6px 10px;border-bottom:1px solid var(--line);color:var(--text)"><strong>${esc(p.wish ? `${p.character} — ${p.wish}` : p.character)}</strong></td><td style="padding:6px 10px;border-bottom:1px solid var(--line)">${esc(p.element)}</td><td style="padding:6px 10px;border-bottom:1px solid var(--line);color:var(--dim)">${esc(p.start)} → ${esc(p.end)}</td></tr>`).join('\n')).join('\n')}
</tbody>
</table>
</div>
<p>This history covers ${bannerHistory.versions.length} versions (${bannerHistory.versions[bannerHistory.versions.length - 1]?.version || 'N/A'}–${bannerHistory.versions[0]?.version || 'N/A'}). The current phase's weapon banner and 4-star rate-ups are listed above from the official notice.</p>
</div>

<div class="card">
<h2>Frequently asked questions</h2>
<ul class="faq-list">
<li><h3>How long does a Genshin banner last?</h3><p>Each phase lasts about 3 weeks (21 days). A version typically has two phases, so a version lasts about 6 weeks.</p></li>
<li><h3>Does pity reset between banners?</h3><p>No. Pity carries over between all character event banners. If you're at 70 pity now, you stay at 70 pity when the next banner starts. See the <a href="/guides/pity-system/">full pity breakdown</a>.</p></li>
<li><h3>When is the next Genshin banner?</h3><p>${esc(faqNextAnswer)}</p></li>
</ul>
</div>

<div class="ad-slot" aria-hidden="true"></div>
<footer>
<p><a href="/">Wish Simulator</a> · <a href="/guides/pity-system/">Pity Calculator</a> · <a href="/next-banner/">Next Banner</a> · <a href="/characters/">All Characters</a></p>
<p>Astral Wish Lab is an unofficial fan tool and is not affiliated with or endorsed by HoYoverse. Banner data is updated manually and may not reflect the latest official announcements. <a href="/privacy/">Privacy</a></p>
</footer>
</div>
<script src="/next-banner/countdown.js" defer></script>
<script src="/ads.js" defer></script>
<script src="/ga.js" defer></script>
</body>
</html>`

  const countdownJs = official
    ? `// The official duration is quoted as written and is not converted into a UTC countdown.
(function () {
  var el = document.getElementById('countdown');
  if (!el || !el.getAttribute('data-end')) return;
})();
`
    : `// Countdown timer for banner pages
(function () {
  var el = document.getElementById('countdown');
  if (!el) return;
  var endAttr = el.getAttribute('data-end');
  if (!endAttr) return;
  var end = new Date(endAttr).getTime();
  var tzRow = document.getElementById('tzRow');
  var zones = [
    { label: 'UTC', tz: 'UTC' },
    { label: 'NA', tz: 'America/New_York' },
    { label: 'EU', tz: 'Europe/Berlin' },
    { label: 'Asia', tz: 'Asia/Shanghai' }
  ];
  if (tzRow) {
    zones.forEach(function (z) {
      var chip = document.createElement('span');
      chip.className = 'tz-chip';
      chip.textContent = z.label;
      chip.setAttribute('data-tz', z.tz);
      tzRow.appendChild(chip);
    });
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function tick() {
    var now = Date.now();
    var diff = end - now;
    if (diff <= 0) {
      el.textContent = 'Awaiting update';
      var label = document.querySelector('.countdown-label');
      if (label) label.textContent = 'This banner has ended. Data will be updated soon.';
      return;
    }
    var d = Math.floor(diff / 86400000);
    var h = Math.floor((diff % 86400000) / 3600000);
    var m = Math.floor((diff % 3600000) / 60000);
    var s = Math.floor((diff % 60000) / 1000);
    el.textContent = d + 'd ' + pad(h) + 'h ' + pad(m) + 'm ' + pad(s) + 's';
    if (tzRow) {
      var chips = tzRow.querySelectorAll('.tz-chip');
      var endDate = new Date(end);
      chips.forEach(function (chip) {
        var tz = chip.getAttribute('data-tz');
        try {
          var opts = { timeZone: tz, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false };
          chip.textContent = chip.textContent.split(' · ')[0] + ' · Ends ' + new Intl.DateTimeFormat('en', opts).format(endDate);
        } catch (e) {}
      });
    }
  }
  tick();
  setInterval(tick, 1000);
})();
`

  writeFileSync(join(OUT_DIR, 'index.html'), html)
  writeFileSync(join(OUT_DIR, 'countdown.js'), countdownJs)
  console.log('Generated /next-banner/ at ' + OUT_DIR)
}

// ──────────────────────────────────────────────
// /countdown/
// ──────────────────────────────────────────────
function generateOfficialCountdown() {
  const OUT_DIR = join(ROOT, 'public', 'countdown')
  mkdirSync(OUT_DIR, { recursive: true })

  const phaseLabel = `Version ${current.version} ${current.label}`
  const pageTitle = `Genshin Banner Countdown — Current ${phaseLabel}`
  const metaDescription = `${phaseLabel} is the current Genshin Impact event-wish window. Official duration: ${current.durationText}. The next phase is not officially announced.`
  const subtitle = schedule.versionSubtitle ? ` of ${schedule.versionSubtitle}` : ''
  const launched = schedule.versionLaunched ? ` (launched ${schedule.versionLaunched})` : ''
  const wishHtml = (current.wishes || []).map(wishParagraph).join('\n')

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(pageTitle)}</title>
<meta name="description" content="${esc(metaDescription)}">
<link rel="canonical" href="${CANONICAL_BASE}/countdown/">
<meta name="robots" content="index,follow">
<meta name="adsense-client" content="${ADSENSE_CLIENT}">
<meta name="ga-measurement" content="${GA_ID}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<meta property="og:type" content="article">
<meta property="og:title" content="${esc(pageTitle)}">
<meta property="og:description" content="${esc(metaDescription)}">
<meta property="og:url" content="${CANONICAL_BASE}/countdown/">
<meta property="og:image" content="${CANONICAL_BASE}/og-card.svg">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(pageTitle)}">
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Article",
  "headline": "${jsonEscape(pageTitle)}",
  "description": "${jsonEscape(metaDescription)}",
  "url": "${CANONICAL_BASE}/countdown/",
  "author": { "@type": "Organization", "name": "Astral Wish Lab" },
  "datePublished": "${schedule.updated}",
  "dateModified": "${schedule.updated}"
}
</script>
<style>
:root{--bg:#0a0f1e;--card:#131a2f;--line:#26304f;--text:#e8ecf7;--dim:#9aa4c4;--accent:#e8a0bf;--gold:#ffd166;--cyan:#83e4df}
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,'Segoe UI',Roboto,sans-serif;background:var(--bg);color:var(--text);line-height:1.65}
.wrap{max-width:720px;margin:0 auto;padding:28px 20px}
a{color:#ffd6e8}
h1{font-size:1.6rem;line-height:1.25;margin:0 0 8px}
h2{font-size:1.2rem;margin:0 0 10px;color:var(--cyan)}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px;margin:18px 0}
.countdown-main{font:700 clamp(18px,4vw,32px) ui-monospace,monospace;color:var(--gold);text-align:center;padding:22px 0;letter-spacing:0;line-height:1.35}
.countdown-label{text-align:center;color:var(--dim);font-size:14px;margin-bottom:6px}
.countdown-sub{text-align:center;color:var(--dim);font-size:13px;margin-top:8px}
.sim-cta{display:block;text-align:center;margin-top:18px;padding:14px 24px;background:var(--accent);color:#1a2035;font-weight:700;border-radius:8px;text-decoration:none;font-size:15px}
.sim-cta:hover{opacity:.9}
footer{margin-top:34px;color:var(--dim);font-size:.85rem}
.ad-slot{margin-top:18px;min-height:0}.ad-slot:empty{display:none}
</style>
</head>
<body>
<div class="wrap">
<p><a href="/">← Back to Astral Wish Lab — Genshin Wish Simulator</a></p>

<h1>Genshin Banner Countdown — Current ${esc(phaseLabel)}</h1>
<p>${esc(phaseLabel)}${esc(subtitle)}${esc(launched)} is the current event-wish window. The official Event Wish Duration is <strong>${esc(current.durationText)}</strong>.</p>
${previousParagraph(current)}

<div class="card">
<div class="countdown-label">Official Event Wish Duration</div>
<div class="countdown-main" id="countdown">${esc(current.durationText)}</div>
<div class="countdown-sub">Quoted as written. The official notice does not label a timezone on this line, so this page does not convert it to UTC.</div>
</div>

<div class="card">
<h2>Current ${esc(phaseLabel)} wishes</h2>
${wishHtml}
${noticeParagraph(schedule.officialNotice)}
</div>

<div class="card">
<h2>What about the next phase?</h2>
<p>${esc(current.upcoming?.summary || 'The next phase has not yet been officially announced.')} Pity and the 50/50 guarantee carry over between character event wishes. Use the <a href="/">wish simulator</a> to rehearse pulls, or see the lineup on the <a href="/next-banner/">next banner page</a>.</p>
<p>For the full probability breakdown, see the <a href="/guides/pity-system/">soft pity calculator</a>. To budget your primogems, check the <a href="/guides/primogem-planning/">primogem planning guide</a>.</p>
<a class="sim-cta" href="/">Open the wish simulator →</a>
</div>

<div class="ad-slot" aria-hidden="true"></div>
<footer>
<p><a href="/">Wish Simulator</a> · <a href="/guides/pity-system/">Pity Calculator</a> · <a href="/next-banner/">Next Banner</a> · <a href="/characters/">All Characters</a></p>
<p>Astral Wish Lab is an unofficial fan tool and is not affiliated with or endorsed by HoYoverse. <a href="/privacy/">Privacy</a></p>
</footer>
</div>
<script src="/countdown/countdown.js" defer></script>
<script src="/ads.js" defer></script>
<script src="/ga.js" defer></script>
</body>
</html>`

  const countdownJs = `// The official duration is quoted as written and is not converted into a UTC countdown.
(function () {
  var el = document.getElementById('countdown');
  if (!el || !el.getAttribute('data-end')) return;
})();
`

  writeFileSync(join(OUT_DIR, 'index.html'), html)
  writeFileSync(join(OUT_DIR, 'countdown.js'), countdownJs)
  console.log('Generated /countdown/ at ' + OUT_DIR)
}

function generateCountdown() {
  if (isOfficial(current)) {
    generateOfficialCountdown()
    return
  }

  const OUT_DIR = join(ROOT, 'public', 'countdown')
  mkdirSync(OUT_DIR, { recursive: true })

  const curChar = current.character || { name: 'TBA', rarity: 5 }
  const isCurTBA = curChar.name === 'TBA' || curChar.name === undefined
  const bannerLabel = isCurTBA ? `Version ${current.version} ${current.label}` : curChar.name
  const titleName = isCurTBA ? `Version ${current.version}` : curChar.name

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Genshin Banner Countdown — ${esc(titleName)} Timer + All Server Times</title>
<meta name="description" content="Live Genshin banner countdown: when the ${esc(bannerLabel)} banner ends on NA, EU and Asia servers${isCurTBA && lastConfirmed ? ` — the phase after ${esc(lastConfirmed.character)}` : ''}. Multi-timezone timer.">
<link rel="canonical" href="${CANONICAL_BASE}/countdown/">
<meta name="robots" content="index,follow">
<meta name="adsense-client" content="${ADSENSE_CLIENT}">
<meta name="ga-measurement" content="${GA_ID}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<meta property="og:type" content="article">
<meta property="og:title" content="Genshin Banner Countdown — ${esc(titleName)} Live Timer">
<meta property="og:description" content="Live countdown to the end of the ${esc(bannerLabel)} banner. All server times included.">
<meta property="og:url" content="${CANONICAL_BASE}/countdown/">
<meta property="og:image" content="${CANONICAL_BASE}/og-card.svg">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Genshin Banner Countdown — Live Timer">
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Article",
  "headline": "Genshin Banner Countdown: ${esc(titleName)} Live Timer with All Server Times",
  "description": "Live countdown timer for the current Genshin Impact banner. Multi-timezone display covering NA, EU, Asia servers.",
  "url": "${CANONICAL_BASE}/countdown/",
  "author": { "@type": "Organization", "name": "Astral Wish Lab" },
  "datePublished": "${schedule.updated}",
  "dateModified": "${schedule.updated}"
}
</script>
<style>
:root{--bg:#0a0f1e;--card:#131a2f;--line:#26304f;--text:#e8ecf7;--dim:#9aa4c4;--accent:#e8a0bf;--gold:#ffd166;--cyan:#83e4df}
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,'Segoe UI',Roboto,sans-serif;background:var(--bg);color:var(--text);line-height:1.65}
.wrap{max-width:720px;margin:0 auto;padding:28px 20px}
a{color:#ffd6e8}
h1{font-size:1.6rem;line-height:1.25;margin:0 0 8px}
h2{font-size:1.2rem;margin:0 0 10px;color:var(--cyan)}
.star{color:var(--gold);letter-spacing:2px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px;margin:18px 0}
.countdown-main{font:700 clamp(36px,8vw,72px) ui-monospace,monospace;color:var(--gold);text-align:center;padding:30px 0;letter-spacing:3px;text-shadow:0 0 40px rgba(255,209,102,.3)}
.countdown-label{text-align:center;color:var(--dim);font-size:14px;margin-bottom:6px}
.countdown-sub{text-align:center;color:var(--dim);font-size:13px;margin-top:8px}
.tz-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin:16px 0}
.tz-card{padding:14px;border:1px solid var(--line);border-radius:10px;text-align:center}
.tz-card .tz-name{font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--dim);margin-bottom:6px}
.tz-card .tz-time{font:600 18px ui-monospace,monospace;color:var(--cyan)}
.tz-card .tz-date{font-size:12px;color:var(--dim);margin-top:4px}
.progress-bar{height:6px;background:var(--line);border-radius:3px;margin:20px 0;overflow:hidden}
.progress-fill{height:100%;background:linear-gradient(90deg,var(--cyan),var(--gold));border-radius:3px;transition:width 1s linear}
.sim-cta{display:block;text-align:center;margin-top:18px;padding:14px 24px;background:var(--accent);color:#1a2035;font-weight:700;border-radius:8px;text-decoration:none;font-size:15px}
.sim-cta:hover{opacity:.9}
footer{margin-top:34px;color:var(--dim);font-size:.85rem}
.ad-slot{margin-top:18px;min-height:0}.ad-slot:empty{display:none}
</style>
</head>
<body>
<div class="wrap">
<p><a href="/">← Back to Astral Wish Lab — Genshin Wish Simulator</a></p>

<h1>Genshin Banner Countdown — ${esc(titleName)} <span class="star">${'★'.repeat(curChar.rarity || 5)}</span></h1>
<p>Live timer for the <strong>${esc(bannerLabel)}</strong> character event banner. All times update every second.</p>
${isCurTBA && lastConfirmed ? `<p>This phase follows <strong>${esc(lastConfirmed.character)}</strong>'s banner (ended ${esc(lastConfirmed.end)}). Pity and the 50/50 guarantee carry over, so pulls spent on the ${esc(lastConfirmed.character)} banner still count here.</p>` : ''}

<div class="card">
<div class="countdown-label">${isCurTBA ? 'Current banner' : esc(curChar.name) + ' banner'} ends in</div>
<div class="countdown-main" id="countdown" data-end="${current.endUtc}" data-start="${current.startUtc}">—</div>
<div class="progress-bar"><div class="progress-fill" id="progressBar"></div></div>
<div class="countdown-sub" id="countdownSub"></div>
</div>

<div class="card">
<h2>End time in all servers</h2>
<div class="tz-grid" id="tzGrid"></div>
</div>

<div class="card">
<h2>What happens when this banner ends?</h2>
<p>When the ${esc(bannerLabel)} banner ends, the next phase begins immediately. Your pity and 50/50 guarantee carry over — they never reset between banners. Use the <a href="/">wish simulator</a> to plan your pulls for the next phase, or check the <a href="/next-banner/">next banner page</a> for what comes after.</p>
<p>For the full probability breakdown, see the <a href="/guides/pity-system/">soft pity calculator</a>. To budget your primogems across upcoming banners, check the <a href="/guides/primogem-planning/">primogem planning guide</a>.</p>
<a class="sim-cta" href="/">Open the wish simulator →</a>
</div>

<div class="ad-slot" aria-hidden="true"></div>
<footer>
<p><a href="/">Wish Simulator</a> · <a href="/guides/pity-system/">Pity Calculator</a> · <a href="/next-banner/">Next Banner</a> · <a href="/characters/">All Characters</a></p>
<p>Astral Wish Lab is an unofficial fan tool and is not affiliated with or endorsed by HoYoverse. <a href="/privacy/">Privacy</a></p>
</footer>
</div>
<script src="/countdown/countdown.js" defer></script>
<script src="/ads.js" defer></script>
<script src="/ga.js" defer></script>
</body>
</html>`

  const countdownJs = `// Countdown timer for /countdown/ page
(function () {
  var el = document.getElementById('countdown');
  var bar = document.getElementById('progressBar');
  var sub = document.getElementById('countdownSub');
  var grid = document.getElementById('tzGrid');
  if (!el) return;
  var end = new Date(el.getAttribute('data-end')).getTime();
  var start = new Date(el.getAttribute('data-start')).getTime();
  var zones = [
    { name: 'North America', tz: 'America/New_York' },
    { name: 'Europe', tz: 'Europe/Berlin' },
    { name: 'Asia (CN)', tz: 'Asia/Shanghai' },
    { name: 'UTC', tz: 'UTC' }
  ];
  if (grid) {
    zones.forEach(function (z) {
      var card = document.createElement('div');
      card.className = 'tz-card';
      card.innerHTML = '<div class="tz-name">' + z.name + '</div><div class="tz-time" data-tz="' + z.tz + '">—</div><div class="tz-date" data-tz="' + z.tz + '"></div>';
      grid.appendChild(card);
    });
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function tick() {
    var now = Date.now();
    var diff = end - now;
    if (diff <= 0) { el.textContent = 'Banner has ended'; if (bar) bar.style.width = '100%'; return; }
    var d = Math.floor(diff / 86400000);
    var h = Math.floor((diff % 86400000) / 3600000);
    var m = Math.floor((diff % 3600000) / 60000);
    var s = Math.floor((diff % 60000) / 1000);
    el.textContent = d + 'd ' + pad(h) + 'h ' + pad(m) + 'm ' + pad(s) + 's';
    if (bar) {
      var total = end - start;
      var elapsed = now - start;
      bar.style.width = Math.min(100, Math.max(0, (elapsed / total) * 100)).toFixed(2) + '%';
    }
    if (sub) {
      var endDate = new Date(end);
      sub.textContent = 'Ends ' + endDate.toUTCString().replace('GMT', 'UTC');
    }
    if (grid) {
      var endDate = new Date(end);
      var timeEls = grid.querySelectorAll('.tz-time');
      var dateEls = grid.querySelectorAll('.tz-date');
      timeEls.forEach(function (te) {
        var tz = te.getAttribute('data-tz');
        try {
          te.textContent = new Intl.DateTimeFormat('en', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(endDate);
        } catch (e) {}
      });
      dateEls.forEach(function (de) {
        var tz = de.getAttribute('data-tz');
        try {
          de.textContent = new Intl.DateTimeFormat('en', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(endDate);
        } catch (e) {}
      });
    }
  }
  tick();
  setInterval(tick, 1000);
})();
`

  writeFileSync(join(OUT_DIR, 'index.html'), html)
  writeFileSync(join(OUT_DIR, 'countdown.js'), countdownJs)
  console.log('Generated /countdown/ at ' + OUT_DIR)
}

// ──────────────────────────────────────────────
// Update sitemap
// ──────────────────────────────────────────────
function updateSitemap() {
  const sitemapPath = join(ROOT, 'public', 'sitemap.xml')
  let sitemap = readFileSync(sitemapPath, 'utf8')

  const newEntries = [
    { loc: 'next-banner/', lastmod: schedule.updated, priority: '0.9' },
    { loc: 'countdown/', lastmod: schedule.updated, priority: '0.9' },
  ]

  newEntries.forEach((entry) => {
    const pattern = `<loc>%VITE_SITE_URL%${entry.loc}</loc>`
    if (sitemap.includes(pattern)) {
      const blockRe = new RegExp(`(<loc>%VITE_SITE_URL%${entry.loc}</loc>\\s*<lastmod>)[^<]*(</lastmod>)`)
      sitemap = sitemap.replace(blockRe, `$1${entry.lastmod}$2`)
      return
    }
    const urlBlock = `  <url>\n    <loc>%VITE_SITE_URL%${entry.loc}</loc>\n    <lastmod>${entry.lastmod}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
    // Insert before closing </urlset>
    sitemap = sitemap.replace('</urlset>', urlBlock + '\n</urlset>')
  })

  writeFileSync(sitemapPath, sitemap, 'utf8')
  console.log('Sitemap updated with /next-banner/ and /countdown/')
}

generateNextBanner()
generateCountdown()
updateSitemap()
