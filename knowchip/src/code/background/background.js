import {insertAutoRejectScript, insertFileInCurrentTab, insertCommsScript} from "./tabWorker.js"
import { store, checkBin, checkBlacklist, enterBlacklist, getBlacklist, getTrackers } from "../deletion/recyclingBin.js";
import { rateLimiter, rateLimiterMaster } from "../deletion/deleterInExtWrld.js";
import "./tracking.js"
import { setBlockThirdParty, getBlockThirdParty} from "./thirdParty.js"
console.log("Cookie rejected\nEverything's fine. Don't worry.");

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function UpdateChromeStorageNumber(key, number, reset = false) {
    let currentTotal = 0;
    if (!reset) {
        const {[key]:currentNumber} = await chrome.storage.local.get(key);
        currentTotal = typeof currentNumber === "number" ? currentNumber : 0;
    }
    await chrome.storage.local.set({
        [key] : currentTotal + number,
    })
}
/**
 * RUNS CODE WHEN THE PAGE UPDATES
 */
chrome.tabs.onUpdated.addListener( async (id, changeInfo, tab) => {
    if (changeInfo.status !== "complete" || !tab?.url?.startsWith("http")) return; //Restricts to only on completed loads

    await insertCommsScript(); //Inserts intermediatory script for communication between MAIN (injected.js) and extension (background.js)
    
    await insertFileInCurrentTab(false, ["injected.js"], "MAIN");
    await delay(3000); //Wait 3 seconds to ensure the page has updated
    const {success, attempts} = await insertAutoRejectScript();
    console.log(success, attempts);
    if (success) {
        await UpdateChromeStorageNumber("bannerDeclined",1);
        console.log("Successfully removed banner!");
    }
    await UpdateChromeStorageNumber("bannerAttempts", attempts);
})

// sets blockingthirdparty to true
chrome.runtime.onInstalled.addListener(async () => {
  resetCounters();
  const { blockThirdParty } = await chrome.storage.local.get("blockThirdParty");
  if (blockThirdParty === undefined) await setBlockThirdParty(true); // only on first install; respects a later "off"
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    switch (message.type) {
        case "REQUEST_DELETION_APPROVAL": //Calls the rate limiter to ensure no deletion overload
            (async () => {
                const passed = await rateLimiter(message.key);
                sendResponse({success: passed});
            })();
            return true;

        case "DELETED_TRACKERS_TO_EXTENSION": //Receives deleted trackers from ISOLATED world (comms.js) and stores them in the recycling bin
            (async () => {
                let failCount = 0;
                for (const t of message.trackers) {
                    if ((await store(t)) < 0) failCount++;
                }
                if (failCount > 0) console.error(`Storing trackers failed ${failCount} times`);

                sendResponse({success: failCount === 0, failCount}); //Right now this isn't read
            })();
            return true; //Keeps channel open for sendResponse

        case "CHECK_TRACKER_TO_EXTENSION": //Receives tracker from ISOLATED world and checks if it is in bin or blacklist
            (async () => {
                if ((await checkBin(message.key)).match) { //Checks if match is found in bin
                    sendResponse({status: 1});
                    return;
                }
                if (await checkBlacklist(message.key)) { //Checks if match is found in blacklist
                    sendResponse({status: 2});
                    return;
                }
                sendResponse({status: 0}); //No match found
            })();
            return true;

        case "GET_DATA_TO_EXTENSION": //Sends bins from EXT world back to isolated
            (async () => {
                sendResponse({data: [await getTrackers(), await getBlacklist()]});
            })();
            return true;
        case "GET_TRACKING_CHAINS": 
            (async () => {
                const key = `chains_${message.tabId}`;
                const data = await chrome.storage.session.get(key);
                sendResponse(data);
            })();
            return true;
        case "SET_BLOCK_THIRD_PARTY":
            if (sender.tab) break;
            (async () => { sendResponse({ success: await setBlockThirdParty(message.block) }); })();
            return true;

        case "GET_BLOCK_THIRD_PARTY":
            if (sender.tab) break;
            (async () => { sendResponse({ block: await getBlockThirdParty() }); })();
            return true;
        case "BLACKLIST_TRACKER_TO_EXTENSION":
            (async () => {
                await enterBlacklist(message.key, false);
                sendResponse({success: true});
            })();
            return true;
        default:
            break;
    }
});

//On start up not guaranteed to run
chrome.runtime.onStartup?.addListener(() => resetCounters());

/**
 * Resets counters on startup and install so values are tied to the user's current viewing session
 */
function resetCounters() {
    chrome.storage.local.set({
        limiterSize: 0, //Resets limiter size
        scansConducted: 0,
        lastScanTime: null,
        bannerDeclined: 0, //Resets number of banners declines
        bannerAttempts: 0,
        deleteBin: [],
        wipeBin: [],
        trackerBin: [],
    });
}

rateLimiterMaster(); //Starts rate limiter