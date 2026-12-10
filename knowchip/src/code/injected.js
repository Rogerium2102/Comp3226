import { purgeTracker, scanTracker, importBins } from "./deletion/deleterInMainWrld";

/**
 * Wrapper function for easy injection into a page. When page is loaded this script will immediately run.
 */
(function () {
    if (window.injectorLoaded) return;
    window.injectorLoaded = true;

    //Local storages to prevent having to do world round calls each check
    let MAINTrackerBin = [];
    let MAINBlacklist = [];

    const cookiePatterns = [
        /session[-_]?id/i,
        /auth[-_]?token/i,
        /jwt/i,
        /bearer\s+[A-Za-z0-9]+\.[A-Za-z0-9\-_=]+\.?[A-Za-z0-9\-_+/=]*/i,
        /^eyJ[A-Za-z0-9-_=]+\.[A-Za-z0-9-_=]+\.?[A-Za-z0-9-_+/=]*/
    ]

    /**
     * Is the pair of key value probably a cookie
     * @param {string} key
     * @param {any} value
     * @return {boolean}
     */
    function isPairProbablyTrackingCookie(key, value) {
        if (typeof value !== 'string') {
            return false;
        }
        const keyMatch = cookiePatterns.some((pattern) => pattern.test(key));
        const isJWT = /^eyJ[A-Za-z0-9-_=]+\.[A-Za-z0-9-_=]+/.test(value);
        const isCookieFormat = keyMatch || (value.includes('=') && value.includes(';'));

        return keyMatch || isJWT || isCookieFormat;
    }

    /**
     * Fires a SUSPICIOUS_COOKIE_DETECTED event when the cookie matches a series of RegEx patterns
     * @param type
     * @param {string} action
     * @param {string} key
     * @param value
     * @returns {Bool} - Whether the data isn't a tracker
     */
    function fireSuspiciousStorageEvent(type, action, key, value) {
        if (scanTracker(MAINTrackerBin, MAINBlacklist, key)) return false; //Prevents tracker from spawning if found in blacklist/bin

        if (isPairProbablyTrackingCookie(key, value)) {
            console.warn(`[] ${type}.${action} detected a potential tracking cookie`);

            window.dispatchEvent(
                new CustomEvent('SUSPICIOUS_COOKIE_DETECTED', {
                    detail: {type, action, key, value, timestamp: Date.now()}
                })
            )
            return false;
        }

        return true;
    }

    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
        const storageType = this === rawLocalStorage ? 'localStorage' : 'sessionStorage';
        if (fireSuspiciousStorageEvent(storageType, 'setItem', key, value)) {
            return originalSetItem.apply(this, arguments);
        }
    }

    /**
     * Creates a storage proxy so all incoming and outgoing items can be scanned
     * @param target
     * @param type
     * @return {*|object|boolean}
     */
    function createStorageProxy(target, type) {
        return new Proxy(target, {
            set(obj, prop, value) {
                const allow = fireSuspiciousStorageEvent(type, 'propertyWrite', prop, value);
                if (allow) obj[prop] = value;
                return allow;
            },
            get(obj, prop) {
                const value = obj[prop];
                if (typeof value !== 'function' && typeof prop === 'string') {
                    fireSuspiciousStorageEvent(type, 'propertyRead', prop, value);
                }
                return typeof value === 'function' ? value.bind(obj) : value;
            }
        });
    }

    const rawLocalStorage = window.localStorage; //Object to bypass proxy filter
    const rawSessionStorage = window.sessionStorage; //Should be used liberally

    const localStorageProxy = createStorageProxy(window.localStorage, 'localStorage');
    const sessionStorageProxy = createStorageProxy(window.sessionStorage, 'sessionStorage');

    Object.defineProperty(window, 'localStorage', {
        get: () => localStorageProxy,
        configurable: true,
        enumerable: true,
    });

    Object.defineProperty(window, 'sessionStorage', {
        get: () => sessionStorageProxy,
        configurable: true,
        enumerable: true,
    });

    /**
     * Scans the entirety of the specified storage space for suspicious cookies
     * @param storage
     * @param type
     * @param {Promise<Boolean>} binsImported
     */
    async function storageScan(storage, type, binsImported) {
        try {
            await binsImported;

            for (let i = 0; i < storage.length; i++) {
                const key = storage.key(i);
                const value = storage.getItem(key);
                if (!fireSuspiciousStorageEvent(type, 'existingScan', key, value)) {
                    const response = purgeTracker(MAINTrackerBin, storage, type === 'sessionStorage', key, true, false); //Deletes a found tracker without storing it
                    if (response) i--; //Decrements back as for loop is amended by deletion
                }
            }

            //Sends event to ISOLATED to update the storage scan value
            window.dispatchEvent(
                new CustomEvent("STORAGE_SCAN_TO_INJECTED", {})
            );
        } catch (error) {
            console.error(`[]: An error occurred during an storage scan
${error.message}`);
        }
    }

    const binsImported = importBins(MAINTrackerBin, MAINBlacklist); //Imports stored extension data

    storageScan(rawLocalStorage, 'localStorage', binsImported); //Passes raw as this function runs a copy of proxy checks
    storageScan(rawSessionStorage, 'sessionStorage', binsImported);

    //Received from tabWorker.js
    //Deletes tracker
    window.addEventListener("DELETE_TRACKER_TO_MAIN", (event) => {
        const { key, strict } = event.detail;
        //Deletes trackers from both storages
        const deletedLocal = purgeTracker(MAINTrackerBin, window.localStorage, false, key, strict, true);
        const deletedSession = purgeTracker(MAINTrackerBin, window.sessionStorage, true, key, strict, true);
        window.dispatchEvent(
            new CustomEvent("DELETION_STATUS_TO_ISOLATED", {
                detail: {
                    datatype: "tracker",
                    success: deletedLocal || deletedSession //Deletion occurred in either
                }
            })
        );
    });

    //Adds data back to storage
    window.addEventListener("ADD_TO_MAIN", async (event) => {
        const { key, value, storeType } = event.detail;

        let success = false; //Bool
        try {
            MAINTrackerBin = MAINTrackerBin.filter(entry => entry.key !== key); //Prevents following set from being blocked

            const storage = storeType ? rawSessionStorage : rawLocalStorage; //Bypasses filters to ensure entry
            originalSetItem.call(storage, key, value); //Bypasses overloaded set operation
            success = storage.getItem(key) !== null; //Success if entry can be found again
        } catch (err) {
            console.error(`Failed to add ${key} : ${value} to ${storeType ? "session" : "local"} storage: `, err);
        }

        //Sends success flag back to recyclingBin.js
        window.dispatchEvent(
            new CustomEvent("ADDITION_STATUS_TO_ISOLATED", {
                detail: { success }
            })
        );
    });

    //Fetches data from a storage
    window.addEventListener("FETCH_FROM_MAIN", async (event) => {
        const { storeType } = event.detail;

        const entries = {};
        try {
            const storage = storeType ? rawSessionStorage : rawLocalStorage; //No need for proxy on fetching
            for (let i = 0; i < storage.length; i++) {
                const key = storage.key(i);
                if (key) entries[key] = storage.getItem(key);
            }
        } catch (err) {
            console.error(`Failed to fetch data from ${storeType ? "session" : "local"} storage: `, err);
        }

        //Sends data back to CookieHandler.js
        window.dispatchEvent(
            new CustomEvent("FETCHED_STORAGE_TO_ISOLATED", {
                detail: { data: entries }
            })
        );
    });
})();

