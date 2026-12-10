import { getDomain } from "tldts";
import { getAllCookies, invalidateCache } from "../Storage/CookieHandler.js";
import { purgeCookies, purgeCookie, wipeCookie } from "../deletion/deleterInExtWrld.js";
import { checkBin } from "../deletion/recyclingBin.js";
import { ready, isPurgeable } from "./tracking.js";
const sweepAlarm = "third-party-sweep";

chrome.alarms.get(sweepAlarm).then((alarm) => {
  if (!alarm) chrome.alarms.create(sweepAlarm, { periodInMinutes: 10 });
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== sweepAlarm) return;
  const { blockThirdParty } = await chrome.storage.local.get("blockThirdParty");
  if (!blockThirdParty) return; // respect on/off switch
  console.log("[third-party] scheduled sweep running");
  await sweepThirdPartyCookies();
});

function domainOf(c){
  return getDomain(c.domain.replace(/^\./,""))
}


async function addThirdPartyRemoved(amount) {
  if (!amount) return;
  const { thirdCookieRemoved } = await chrome.storage.local.get("thirdCookieRemoved");
  await chrome.storage.local.set({
    thirdCookieRemoved: (typeof thirdCookieRemoved === "number" ? thirdCookieRemoved : 0) + amount,
  });
}

chrome.cookies.onChanged.addListener(async ({ cookie, removed }) => {
  if (removed) return; // ignores our own deletions
  
  const {match, func} = await checkBin(cookie);
  if (match) {
    if (func === wipeCookie && cookie.value === '1') return; //Wiped cookies don't need to be rewiped
    if (await func(cookie, false)) return; //If deletion/wiping successful, bypass rest of checks
  }

  const { blockThirdParty } = await chrome.storage.local.get("blockThirdParty");
  if (!blockThirdParty) return;
  await ready; //to  get the sets of visited and known third party loaded
  const d = domainOf(cookie);
  if (d && isPurgeable(d)) { // if the domain of the cookie satisfies ispurgeable purge it
    const ok = await purgeCookie(cookie);
    if(ok) await addThirdPartyRemoved(1);
    console.log(`[third-party] ${ok ? "deleted" : "NOT deleted"}: "${cookie.name}" from ${cookie.domain}`);
  }
});

export async function sweepThirdPartyCookies() {
  await ready;
  await invalidateCache(); // gets all current saved cookies
  const targets = (await getAllCookies()).filter((c) => {
    const d = domainOf(c);
    return d && isPurgeable(d); // if not purgeable then filter them out 
  });
  const deleted = await purgeCookies(targets)
  if(deleted) await addThirdPartyRemoved(targets.length)
  return deleted
}

export async function setBlockThirdParty(block) {
  await chrome.storage.local.set({ blockThirdParty: block });
  if (block) await sweepThirdPartyCookies();

  const { levelOfControl } = await chrome.privacy.websites.thirdPartyCookiesAllowed.get({});
  if (levelOfControl !== "controllable_by_this_extension" &&
      levelOfControl !== "controlled_by_this_extension") return false;
  await chrome.privacy.websites.thirdPartyCookiesAllowed.set({ value: !block });
  return true;
}


export async function getBlockThirdParty() {
  const { value } = await chrome.privacy.websites.thirdPartyCookiesAllowed.get({});
  return !value;
}

