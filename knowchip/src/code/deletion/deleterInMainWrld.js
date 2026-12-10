
/**
 * Deletes a specific tracker from storages (RUNS IN MAIN AND ISOLATED WORLDS)
 * @param {Array} MAINTrackerBin
 * @param {Object} storageObj - Imported local storage from site
 * @param {Bool} isSessionStorage - Whether the storage is session or local storage
 * @param {string} key - Tracker name to delete
 * @param {boolean} equals - Whether to match the key exactly or partially
 * @param {boolean} bin - Whether to store deleted tracker in bin
 * @returns {boolean} - If any deletions occurred
 */
export function purgeTracker(MAINTrackerBin, storageObj, isSessionStorage, key, equals = false, bin = true) {
    try {
        //Validate storage object
        if (!storageObj || typeof storageObj.removeItem !== 'function') {
            console.error("Invalid storage object passed to purgeTracker");
            return false;
        }

        //Finds trackers in storage
        let searchTrackers = []; //List[Dict]
        if (equals) {
            //Only adds tracker if storage contains it
            const item = storageObj.getItem(key);
            if (item !== null) searchTrackers = [{"key" : key, "value" : item, "storeType" : isSessionStorage}];
        } else {
            for (let i = 0; i < storageObj.length; i++) { //Searches all items in storage
                const k = storageObj.key(i);
                //Adds scanned object if it contains the key
                if (k && k.includes(key)) searchTrackers.push({"key" : k, "value" : storageObj.getItem(k), "storeType" : isSessionStorage});
            }
        }

        //Exits is no found trackers
        if (searchTrackers.length < 1) {
            console.log(`No trackers found ${equals ? "matching" : "containing"} ${key}`);
            return false;
        }

        //Removes object from storage
        for (const t of searchTrackers) {
            storageObj.removeItem(t.key); //RemoveItem is synchronous so no need to await it
        }
        //Fires event to add tracker to bin
        if (bin) {
            //PurgeTracker runs in MAIN world, whereas store needs to run in extension world to access extension storage
            //This passes it to tabWorker.js which is in ISOLATED world
            window.dispatchEvent(
                new CustomEvent("DELETED_TRACKERS_TO_ISOLATED", {
                    detail: { trackers: searchTrackers }
                })
            );

            MAINTrackerBin.push(...searchTrackers); //Adds it to local bin
        }

        return true;
    } catch (err) {
        console.error(`Failed to delete tracker storage value ${equals ? "matching" : "containing"} ${key}:`, err);
        return false;
    }
}

/**
 * //Scans a specific tracker to see if its present in recycling bin (RUNS IN MAIN WORLD)
 * @param {Array} MAINTrackerBin
 * @param {Array} MAINBlacklist
 * @param {string} key - Tracker name to delete
 * @param {Object} storageObj - Imported local storage from site, not required if no deletion required
 * @param {Bool} isSessionStorage - Whether the storage is session or local storage
 * @returns {Promise<boolean>}
 */
export function scanTracker(MAINTrackerBin, MAINBlacklist, key, storageObj = null, isSessionStorage = true) {
    try {
        /*
        const status = await new Promise((callback) => {
            //Receives status of checked tracker name
            const listenerName = "BLACKLIST_STATUS_TO_MAIN";
            window.addEventListener(listenerName, function handler(event){
                if (event.detail?.key === key) {
                    window.removeEventListener(listenerName, handler);
                    callback(Number(event.detail.status));
                }
            });

            //Sends tracker name to recyclingBin.js through tabWorker.js
            window.dispatchEvent(
                new CustomEvent("CHECK_TRACKER_TO_ISOLATED", {
                    detail: { key: key }
                })
            );
        });

        if (storageObj) {
            switch (status) {
                case 0: //No match
                    return false;
                case 1: //Match in recycling bin
                    return purgeTracker(storageObj, isSessionStorage, key, true, false);
                case 2: //Match in blacklist
                    return purgeTracker(storageObj, isSessionStorage, key, true, true); //Places tracker in bin
                default:
                    console.error(`Incorrect status (${status}) return from ${key}`);
                    return false;
            }
        } else {
            if (status < 0) {
                console.error(`Incorrect status (${status}) return from ${key}`);
                return false;
            } else return status !== 0;
        }
        */
        
        let match = false;
        let deleteToBin = false; //Whether the deleted entry should be put into the recycling bin

        match = MAINTrackerBin.some(entry => {
            if (entry.key === key) { //If any entry matches the key
                deleteToBin = false;
                return true;
            }
            return false;
        });

        //Only checks blacklist if match not found
        match = match || MAINBlacklist.some(entry => {
            if (entry[0] === key || (key.includes(entry[0]) && !entry[1])) {
                deleteToBin = true;
                return true;
            }
            return false;
        });

        if (match && storageObj !== null) return purgeTracker(MAINTrackerBin, storageObj, isSessionStorage, key, true, deleteToBin);
        else return match;
        
    } catch (err) {
        console.error(`Failed to scan tracker ${key}:`, err);
        return false;
    }
}

/**
 * Sends request to EXT World to give all blacklisted value keys
 * @param {Array} MAINTrackerBin
 * @param {Array} MAINBlacklist
 * @returns {Promise<Boolean>} - Success flag
 */
export async function importBins(MAINTrackerBin, MAINBlacklist) {
    try {
        const data = await new Promise((callback) => {
            //Receives status of checked tracker name
            const listenerName = "STORAGE_DATA_TO_MAIN";
            window.addEventListener(listenerName, function handler(event){
                window.removeEventListener(listenerName, handler);
                callback(event.detail?.data);
            });

            //Sends tracker name to recyclingBin.js through tabWorker.js
            window.dispatchEvent(
                new CustomEvent("GET_DATA_TO_ISOLATED", {
                    detail: { size: 2 }
                })
            );
        });

        MAINTrackerBin.splice(0, MAINTrackerBin.length, ...data[0]); //Mutates existing reference of rather than shifting it to new data
        MAINBlacklist.splice(0, MAINBlacklist.length, ...data[1]); //If reassignment used here, it'll reassign the parameter and not the storage in injected.js
        return data.length === 2;
    } catch (err) {
        console.error(`Failed to import flagged trackers from extension storage: `, err);
        MAINTrackerBin = MAINTrackerBin || [];
        MAINBlacklist = MAINBlacklist || [];
        return false;
    }
}