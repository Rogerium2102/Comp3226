import { getAllCookies, invalidateCache } from "../Storage/CookieHandler.js";

// tabId, { site, thirdParties i.e the set of domains contacted,
//  chains:Map(requestId, domains),
//  leaks (cookie values found in request url), 
// sent (name of cookies sent in request headers)}
const tabState = new Map();
let valueMap = new Map(); // mapt cookie value to the cookie
let rebuildTimer;
const list = m.get(c.value) ?? [];
const timers = new Map();
const FILTER = { urls: ["<all_urls>"] }; //make listener work for every url

export function getRootDomain(input){
    try {
    // Prepend protocol if missing so new URL() parses bare hostnames
    const normalised = /^https?:\/\//i.test(input.trim())
      ? input.trim()
      : `https://${input.trim()}`;

    const { hostname } = new URL(normalised);

    // Return localhost or IPv4 addresses not changed
    if (hostname === 'localhost' || /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname)) {
      return hostname;
    }

    //splits the parts of the url
    const parts = hostname.toLowerCase().split('.');
    if (parts.length <= 2) return hostname;

    // Account for common multi-part TLDs
    const multiPartTlds = new Set([
      'co.uk', 'org.uk', 'gov.uk', 'ac.uk',
      'com.au', 'net.au', 'co.jp', 'co.nz', 'com.br'
    ]);

    // bridges the seperated suffixes
    const lastTwo = parts.slice(-2).join('.');
    return multiPartTlds.has(lastTwo)
      ? parts.slice(-3).join('.')
      : lastTwo;
  } catch {
    return null;
  }
}

function getState(tabId, url) {
  let s = tabState.get(tabId); // looks for existing tab
  if (!s) {
    s = { site: getRootDomain(url), thirdParties: new Set(), chains: new Map(), leaks: [], sent: [] };
    tabState.set(tabId, s);
  } // if it doesnt exist the it creates a blank record
  return s;
}

async function rebuildValueMap(){
    const m = new Map(); 
    for (const c of await getAllCookies()){
        if (!c.value || c.value.length < 8) continue; // skiping empty and short values
        const list = m.get(c.value) ?? []; // if null create empty list
        list.push({ name: c.name, domain: c.domain});
        m.set(c.value, list); // set cookie value to map to name and domain
    }
    valueMap = m;
}

rebuildValueMap()

function scheduleFlush(tabId) {
  clearTimeout(timers.get(tabId));
  timers.set(tabId, setTimeout(() => {
    const s = tabState.get(tabId);
    if (!s) return; // if the tabs state was deleted closed or no longer the tab then dont do anything
    chrome.storage.session.set({ [`chains_${tabId}`]: {
      site: s.site,
      thirdParties: [...s.thirdParties],
      chains: [...s.chains.values()],
      leaks: s.leaks.slice(-200), // cap size of cookies tracked
      sent: s.sent.slice(-200),
    }});
  }, 500));
}

chrome.cookies.onChanged.addListener(() => { // whenever a cookie gets added
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(async() => {
        await invalidateCache();
        rebuildValueMap();
        // invalidate cache to get correct current cookies
    }, 500)
})

chrome.webRequest.onBeforeRequest.addListener((d) => {
    if(d.tabId < 0) return; // a request not from a main tab ignored
    if(d.type === "main_frame"){
        tabState.delete(d.tabId);
        getState(d.tabId, d.url)
        return;
    } // new page so refresh the tabstate for the current one

    const s = getState(d.tabId, d.initiator ?? d.documentUrl ?? d.url); // tries to get the origin of the request
    const target = getRootDomain(d.url);
    if(!target || target === s.site) return; // ignoring the first party or if it cannot be parsed
    s.thirdParties.add(target); // adds domain to the set
    s.chains.set(d.requestId, [s.site, target]); // start of the chain

    for (const [param, value] of new URL(d.url).searchParams){//looping over query params
        const hits = valueMap.get(value); 
        if(hits){
            s.leaks.push({ requestId: d.requestId, target, param, cookies: hits});
        }
        // if its a cookie value thats known then its recorded
    }
    scheduleFlush(d.tabId) // queues a write to the session storage
}, FILTER)

chrome.webRequest.onBeforeRedirect.addListener((d) => {
    //looks up the chain for this request
  const s = tabState.get(d.tabId);
  const chain = s?.chains.get(d.requestId);
  if (!chain) return;
  
  const next = getRootDomain(d.redirectUrl);
  if (next && chain.at(-1) !== next) chain.push(next); // append if its different form the last domain of the chain
  scheduleFlush(d.tabId);
}, FILTER);

chrome.webRequest.onBeforeSendHeaders.addListener((d) => {
  const s = tabState.get(d.tabId);
  if (!s) return;

  const target = getRootDomain(d.url);
  if (!target || target === s.site) return; // same as before

  const header = d.requestHeaders?.find(h => h.name.toLowerCase() === "cookie")?.value; // FIND THE COOKIE HEADER
  if (!header) return;
  const names = header.split(";").map(p => p.trim().split("=")[0]); //discards the value but keeps the names
  s.sent.push({ target, names });
  // writes which cookie names went to a domain
  scheduleFlush(d.tabId);
}, FILTER, ["requestHeaders", "extraHeaders"] );// more headers needed to see cookie headers

chrome.tabs.onRemoved.addListener((id) => {
  tabState.delete(id);
  chrome.storage.session.remove(`chains_${id}`);
  //removes the stored tab data
});