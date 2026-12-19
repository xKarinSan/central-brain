// Sends the cookies of the active tab's site to the Central Brain app (plan 11).
// The app listens on 127.0.0.1 for a few minutes while "Sign in via Chrome" is waiting.

const input = document.getElementById('pairing')
const button = document.getElementById('send')
const result = document.getElementById('result')

const MESSAGES = {
  'wrong-code': 'That code is wrong. Check the code the app shows.',
  expired: 'The code expired. Start again in the app.',
  locked: 'Too many tries. Start again in the app.',
  'wrong-site': 'This tab is a different site from the one the app is waiting for.',
  invalid: 'The app could not read the request.',
  'too-large': 'Too many cookies to send.',
  failed: 'The app could not load the login.'
}

function show(text, kind) {
  result.textContent = text
  result.className = kind || ''
}

/** Second-level labels used under a country code, as in "example.co.uk". */
const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'edu', 'ac', 'or', 'ne'])

/** The site's registered domain (a guess without the public suffix list): "www.reddit.com" -> "reddit.com". */
function siteDomain(host) {
  const labels = host.split('.')
  if (labels.length <= 2 || /^\d+(\.\d+){3}$/.test(host)) return host
  const keep = labels[labels.length - 1].length === 2 && SECOND_LEVEL.has(labels[labels.length - 2]) ? 3 : 2
  return labels.slice(-keep).join('.')
}

/** What to ask Chrome for: the site's domain and all its subdomains, e.g. "https://*.reddit.com/*". */
function permissionPattern(url) {
  const host = siteDomain(url.hostname)
  return host.includes('.') && !/^\d+(\.\d+){3}$/.test(host)
    ? `${url.protocol}//*.${host}/*`
    : `${url.origin}/*`
}

/** "51234-ABCD-EFGH" -> { port: 51234, code: "ABCDEFGH" }, or null. */
function parsePairing(text) {
  const match = /^\s*(\d{2,5})[-\s]?([0-9A-Za-z]{4})[-\s]?([0-9A-Za-z]{4})\s*$/.exec(text)
  if (!match) return null
  const port = Number(match[1])
  if (port < 1024 || port > 65535) return null
  return { port, code: (match[2] + match[3]).toUpperCase() }
}

async function send() {
  const pairing = parsePairing(input.value)
  if (!pairing) return show('Enter the code the app shows, like 51234-ABCD-EFGH.', 'error')

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  let url
  try {
    url = new URL(tab && tab.url)
  } catch {
    return show('Open the site you signed in to in this tab.', 'error')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    return show('Open the site you signed in to in this tab.', 'error')

  // Only this one site, and only when the user presses the button. A login cookie usually belongs
  // to the whole domain (".reddit.com"), and Chrome only lets an extension read it with access to
  // that domain and its subdomains, so "www.reddit.com" alone is not enough.
  const granted = await chrome.permissions.request({ origins: [permissionPattern(url)] })
  if (!granted) return show('Permission to read this site’s cookies was not given.', 'error')

  const found = await chrome.cookies.getAll({ url: url.href })
  const cookies = found.map((c) => ({
    name: c.name,
    value: c.value,
    domain: c.domain,
    hostOnly: c.hostOnly,
    path: c.path,
    secure: c.secure,
    httpOnly: c.httpOnly,
    sameSite: c.sameSite,
    session: c.session,
    expirationDate: c.expirationDate
  }))
  if (cookies.length === 0) return show('No cookies for this site. Sign in first.', 'error')

  let response
  try {
    response = await fetch(`http://127.0.0.1:${pairing.port}/handoff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: pairing.code, url: url.href, cookies })
    })
  } catch {
    return show('Could not reach the app. Is "Sign in via Chrome" still waiting?', 'error')
  }
  const body = await response.json().catch(() => ({}))
  if (response.ok && body.ok) {
    // Names only, never values: enough to see which cookies a site's login needs.
    const list = (names) => (names && names.length ? names.join(', ') : 'none')
    return show(
      `Chrome had ${cookies.length} cookies for this site. The app loaded ${body.count}.\n` +
        `Not kept: ${list(body.dropped)}. Refused: ${list(body.failed)}.\n` +
        `Loaded from: ${cookies.map((c) => c.name).join(', ')}`,
      'ok'
    )
  }
  show(MESSAGES[body.error] || `The app refused the login (${response.status}).`, 'error')
}

// The app copies its code when sign-in starts, so the field is usually filled in already.
navigator.clipboard
  .readText()
  .then((text) => {
    if (parsePairing(text)) input.value = text.trim()
  })
  .catch(() => {})

button.addEventListener('click', () => {
  button.disabled = true
  show('Sending…')
  send()
    .catch((error) => show(String((error && error.message) || error), 'error'))
    .finally(() => {
      button.disabled = false
    })
})
