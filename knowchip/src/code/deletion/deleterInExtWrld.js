import {store, getURL, cleanCookie, enterBlacklist} from './recyclingBin.js';

/**
 * Deletes all cookies passed to it
 * @param {chrome.cookies.Cookie[]} cookies - List of cookie objects to be deleted
 * @returns {Promise<Bool>} - Success flag
 */
export async function purgeCookies(cookies) {
    return batchHandle(cookies, false);
}

/**
 * Wipes all cookies passed to it
 * @param {chrome.cookies.Cookie[]} cookies - List of cookie objects to be wiped
 * @returns {Promise<Bool>} - Success flag
 */
export async function wipeCookies(cookies) {
    return batchHandle(cookies, true);
}

/**
 * Applies wiping or purging operation on a list of cookies
 * @param {chrome.cookies.Cookie[]} cookies
 * @param {Bool} isWiping - Operation being applied
 * @returns {Promise<Bool>} - Success flag
 */
async function batchHandle(cookies, isWiping) {
    const opMsg = isWiping ? "wiping" : "deleting";
    const opFunc = isWiping ? wipeCookie : purgeCookie;
    try {
        //Runs all wipes in parallel & pauses until they are completed
        const results = await Promise.allSettled(cookies.map(cookie => opFunc(cookie))); //Dict
        const totalNum = results.length; //int //Stores all results (avoids duplicating array twice)
        const failNum = results.filter(r => r.status === "rejected" || r.value === false).length; //int //Number of failed deletions

        const msg = `Cookie ${opMsg} completed on ${totalNum} entries with ${totalNum-failNum} successes and ${failNum} failures.`;
        failNum === 0 ? console.log(msg) : console.warn(msg);

        return failNum === 0;
    } catch (err) {
        console.error(`${opMsg} cookies failed: `, err);
        return false;
    }
}

/**
 * Deletes a specific cookie from the browser
 * @param {chrome.cookies.Cookie} cookie
 * @returns {Promise<Bool>}
 */
export async function purgeCookie(cookie) {
    try {
        if (!await rateLimiter([cookie.name, cookie.domain])) return false; //Rate limited

        //Constructs separate cookie, prevents sending out unnecessary user details
        const cookieDetails = {
            name: cookie.name,
            url: getURL(cookie)
        };

        //Optional Params to ensure cookie is correct
        if (cookie.storeId)         cookieDetails.storeId = cookie.storeId;
        if (cookie.partitionKey)    cookieDetails.partitionKey = cookie.partitionKey;
        if (cookie.firstPartyDomain)cookieDetails.firstPartyDomain = cookie.firstPartyDomain;
    
        const result = await chrome.cookies.remove(cookieDetails); //{name, url, storeId}

        if (result) {
            console.log(`Successfully deleted cookie: ${result.name}`);
            await store(cookie, false); //Stores deleted cookie in recycling bin
            await registerCookieDeletion();
            return true;
        } else {
            console.warn(`Failed to delete cookie ${cookie.name}`);
            return false;
        }
    } catch (err) {
        console.error(`Failed to delete cookie ${cookie?.name}:`, err);
        return false;
    }
}

/**
 * Wipes the value of a cookie to prevent it from tracking a user
 * @param {chrome.cookies.Cookie} cookie
 * @returns {Promise<Bool>}
 */
export async function wipeCookie(cookie) {
    try {
        if (!await rateLimiter([cookie.name, cookie.domain])) return false;

        let cookieDetails = {...cookie}; //Creates shallow copy of cookie for editing
        getURL(cookieDetails);
        cookieDetails.value = "1"; //Wipes tracking value with truthy value

        cleanCookie(cookieDetails)

        const result = await chrome.cookies.set(cookieDetails); //Returns dict of created cookie

        if (result) {
            console.log(`Successfully neutralized cookie: ${result.name}`);
            await store(cookie, true); //Stores wiped cookie in recycling bin
            await registerCookieDeletion();
            return true;
        } else {
            console.warn(`Failed to wipe cookie ${cookieDetails.name}`);
            return false;
        }
    } catch (err) {
        console.error(`Failed to wipe cookie ${cookie?.name}:`, err);
        return false;
    }
}

let deletedCookieNum = -1;
/**
 * Increments counter in storage to update UI
 */
async function registerCookieDeletion() {
    if (!deletedCookieNum || deletedCookieNum < 0) {
        const result = await chrome.storage.local.get(["thirdCookieRemoved"]);
        deletedCookieNum = result?.thirdCookieRemoved ?? 0;
    }
    deletedCookieNum++;
    await chrome.storage.local.set({["thirdCookieRemoved"] : deletedCookieNum});
}

/**
 * Deletes a specific tracker (HAS TO RUN IN EXTENSION WORLD)
 * @param {string} key - Tracker name to delete
 * @param {Bool} equals - Whether deleted trackers should be equal to or containing the input name
 * @param {Bool} blacklist - Whether deleted trackers should be inserted into the recycling bin
 * @returns {Promise<Bool>} - Success flag
 */
export async function requestTrackerDeletion(key, equals = true, blacklist = true) {
    try {
        if (!await rateLimiter(key)) return false;

        const success = await messageIsolated("REQUEST_DELETION_TO_ISOLATED", true, {
            datatype: "tracker",
            key: key,
            strict: equals
        });

        if (success && blacklist) await enterBlacklist(key, equals);

        return success; 
    } catch (err) {
        console.error(`Failed to delete tracker ${key}:`, err);
        return false;
    }
}

/**
 * Passes a message to ISOLATED world
 * Has to be received by tabWorker.js and passed to MAIN
 * HAS TO RUN IN EXTENSION WORLD
 * @param {string} code - Message code to identify message by tabWorker.js
 * @param {Boolean} onlyStatus - Whether only the status value should be returned
 * @param {Dict} content - Message content that is directly passed through
 * @returns {Promise<Bool|Dict>} - Success flag on OnlyStatus or the whole response otherwise
 */
export async function messageIsolated(code, onlyStatus = true, content = {}) {
    try {
        //Fetches tab
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id || !tab.url?.startsWith('http')) { //Validates tab fetch
            console.error("TabWorker not found");
            return false;
        }

        //Sends response through tabWorker -> deleterInMainWrld
        const payload = { ...content, type: code}; //Shallow copy of content with code added, prevents permanent mutation of content
        const response = await chrome.tabs.sendMessage(tab.id, payload);

        return onlyStatus ? Boolean(response?.success) : //Boolean(undefined) = false
                            response;
    } catch (err) {
        console.log(`Failed to send ${code} with content: ${content}, to tabWorker.js: `, err);
        return false;
    }
}


//These local variables lie, they are not synced across background.js and popup.js so need to be backed up to storage for accurate values
//Probably fine to hold specific keys locally as background would be deleting different trackers to popup anyway
let holder = new Map(); //Map{key : quantity} //Holds deleted keys and times deleted to check for repeated deletions, using Map for faster amending
let limitCalmer = null; //Interval to calm the rate limiter down to decrement values to prevent valid deletions from being forbidden
const limitNum = 10; //Max limit until blocking repeated deletions
const calmRate = 1000; //ms between

let limiterLoaded = false;
let limiterPromise = fetchLimiterStatus(); //Promise<Bool>
let rateLimiterOn = true;

//let localLimitedSize = 0; //Locally stored number of rate limited keys

/**
 * Inputs a deletion and checks if it can be approved or needs to be denied
 * @param {List | string} deletedObj - Unique identifying data input as either as a string or as a list of unique fields
 * @returns {Bool} - Success flag
 */
export async function rateLimiter(deletedObj) {
    if (!limiterLoaded) {
        if (!limiterPromise) limiterPromise = fetchLimiterStatus(); //Retries fetch
        await limiterPromise;
    }

    if (!rateLimiterOn) return true; //Skips rate limiter if not on
    if (!holder) holder = new Map();


    const key = typeof deletedObj === "string" ? deletedObj : deletedObj.join('-'); //Packs input data into unique string key

    const recentDeletions = holder.get(key) ?? 0; //If value not found with key, defaults to 0 occurances
    if (recentDeletions === limitNum) {
        holder.set(key, recentDeletions + 10); //Enforces wait until deletion retry
        updateStorageCount(1);

        return false;

    } else if (recentDeletions > limitNum) {
        //Printing anything here could overwhelm browser
        //console.warn(`Automatic deletion of tracker ${key} has been rate limited`);
        return false;
        
    } else {
        holder.set(key, recentDeletions + 1);
        return true;
    }
}

/**
 * Handles rate limiter by decrementing entries and printing statuses
 * Needs to be called in background.js to establish listeners
 * Creates a continous polling interval
 */
export function rateLimiterMaster() {
    fetchLimiterStatus(); //Refreshes rate limiter value

    if (!holder) holder = new Map();
    if (limitCalmer !== null) return; //Don't create duplicate intervals
    
    limitCalmer = setInterval(() => {
        for (const [key, val] of holder) {
            if (val < 2) holder.delete(key); //Cleans empty keys
            else         holder.set(key, val - 1);
        }
    }, calmRate);
}

/**
 * Returns all currently rate limited keys
 * @param {Bool} getItems - Whether to return the keys or just the number of keys
 * @returns {Number|List[String]}
 */
export function checkRateLimiter(getItems = false) {
    if (!holder) return getItems ? [] : 0;

    if (getItems) {
        const limited = [];
        for (const [key, val] of holder) {
            if (val >= limitNum) limited.push(key);
        }
        return limited;
    } else {
        let limited = 0; //Prevents having to create a list of keys just to count them
        for (const [key, val] of holder) {
            if (val >= limitNum) limited++;
        }
        return limited;
    }
}


/**
 * Returns the number of currently rate limited keys
 * Used to demonstrate that number of rate limited keys is stored
 * @return {Promise<number>}
 */
export async function rateLimiterCount() {
    /*
    if (!holder) return 0;
    let count = 0;

    for (const [key, val] of holder) {
        if (val >= limitNum) count++;
    }
    return count;
    */
    try {
        const result = await chrome.storage.local.get(["limiterSize"]);
        return result?.limiterSize ?? 0;
    } catch (err) {
        console.error(`Issue with fetching stored limiter count: `, err);
        return 0;
    }
}

/**
 * Toggles rate limiter depending on what it is currently
 * If calling this from the UI, just pass with no params
 * @param {Boolean} - Whether the next value will be newVal or to invert
 * @param {Boolean} - Override value to be applied
 * @param {Boolean} - User changes should be stored, extension updates shouldn't be
 * @returns {Boolean} - Success flag
 */
export async function toggleLimiter(override = false, newVal = true, storeChanges = true) {
    try {
        if (override) rateLimiterOn = newVal;
        else {
            const storedVal = await fetchLimiterStatus();
            if (storedVal === null) return false;
            rateLimiterOn = !storedVal; //Inverted current toggle value
        }
        if (storeChanges) await chrome.storage.local.set({ "limiterStatus" : rateLimiterOn });
        return true;
    } catch (err) {
        console.error(`Toggling rate limiter failed: `, err);
        return false;
    }
}

/**
 * Fetches stored toggle value
 * @returns {Promise<Boolean|null>} - Toggle val or null if failed
 */
export async function fetchLimiterStatus() {
    try {
        const result = await chrome.storage.local.get(["limiterStatus"]); //Fetches field {limiterStatus:toggle}
        rateLimiterOn = result?.limiterStatus ?? true; //Defaults to true
        limiterLoaded = true;

        return rateLimiterOn;
    } catch (err) {
        console.error(`Fetching stored rate limiter failed: `, err);
        return null;
    } finally {
        limiterPromise = null;
    }
}

/**
 * Gets whether the rate limiter is on or off
 * @returns {Boolean}
 */
export function getLimiterStatus() {
    return rateLimiterOn;
}

/**
 * Pushes value to storage
 * Could have concurrency issues but its unlikely for user and automated process to run at the same time
 * @param {Number} add - Number to add to existing value
 */
async function updateStorageCount(add) {
    try {
        const result = await chrome.storage.local.get(["limiterSize"]);
        const num = (result?.limiterSize ?? 0) + add;
        await chrome.storage.local.set({ "limiterSize" : num });
    } catch (err) {
        console.error(`Issue with updating the rate limited count in storage: `, err);
    }
}


//Detects changes in extension storage
//Here due as it can be run by background and popup
chrome.storage.onChanged.addListener((changes, area) => {
    //Detects changes to rate limiter value
    if (area !== "local") return;
    if (changes.limiterStatus) {
        rateLimiterOn = changes.limiterStatus.newValue ?? true;
        limiterLoaded = true;
        //toggleLimiter(true, newVal, false); //Override with fetched value and don't push it to the storage
    }
    /*
    if (changes.limiterSize) {
        localLimitedSize = changes.limiterSize.newValue ?? localLimitedSize;
    }
    */
});