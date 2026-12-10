import {
    Settings,
    Cookie,
    ShieldCheck,
    Database,
    UserLock,
    ChevronRight,
    Trash2,
    MapPin,
    Search,
    Clock,
    ShieldX,
    Sigma,
    Timer,
} from "lucide-react";
import logo from "../assets/CookieLogo.png"
import '../index.css'
import {useEffect, useState} from 'react'
import { TrackerGraph } from "./TrackerGraph";
import { getStorageFromMain } from "./Storage/SessionHandler";

export function HomePage({ onNavigate, darkMode }) {
    const [activeTab, setActiveTab] = useState('cookies');

    const tabs = [
        {id: 'cookies', label: 'Cookies', icon: Cookie, Component: CookiesSection},
        {id: 'storage', label: 'Storage', icon: Database, Component: StorageSection},
        {id: 'privacy', label: 'Privacy', icon: UserLock, Component: PrivacySection},
    ]

    return(
        <div className="bg-gray-50 text-gray-200 p-4 font-sans flex flex-col gap-3.5 select-none">
            {/* Header */}
            <header className="flex items-center justify-between w-full">
                <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-gray-500/15 border border-gray-500/30 flex items-center justify-center text-gray-600">
                        <ShieldCheck className="w-4 h-4"/>
                    </div>
                        <h1 className="text-sm font-semibold tracking-tight text-gray-800 leading-none inline-flex items-center">
                            <span>KN</span>
                            <img
                                src={logo}
                                alt="o"
                                className="w-3.5 h-3.5 mx-[0.5px] inline-block object-contain"
                            />
                            <span>WCHIP</span>
                        </h1>
                </div>
                <button
                    type="button"
                    title="Settings"
                    aria-label="Settings"
                    onClick={() => onNavigate('settings')}
                    className="w-8 h-8 rounded-lg bg-gray-200 hover:bg-gray-300 border border-gray-300 text-gray-700 hover:text-gray-900 inline-flex items-center justify-center cursor-pointer transition">
                    <Settings className="w-4 h-4"/>
                </button>

            </header>
            {/* Scrollable Section Viewport */}
            <main className="flex-1 overflow-y-auto p-4 grid">
                {tabs.map(({ id, Component}) => {
                    const isActive = activeTab === id;
                    return (
                        <div
                            key={id}
                            aria-hidden={!isActive}
                            className={`col-start-1 row-start-1 ${
                                isActive ? 'visible' : 'invisible pointer-events-none'
                            }`}>
                            <Component onSwitchTab={setActiveTab} onNavigate={onNavigate} />
                        </div>
                    )
                })}
            </main>

            {/* Tab Bar */}
            <nav
                aria-label="Primary sections"
                className="grid grid-cols-3 border-t border-gray-300/90 bg-gray-200 backdrop-blur px-2 py-1.5 shrink-0">
                {tabs.map(({id, label, icon: Icon}) => {
                    const isActive = activeTab === id;
                    return (
                        <button
                            key={id}
                            type="button"
                            onClick={() => setActiveTab(id)}
                            aria-current={isActive ? 'page' : undefined}
                            className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[11px] font-medium cursor-pointer transition ${
                                isActive 
                                    ? 'bg-white text-gray-900 shadow-xs' 
                                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-300/60'}
                                `}>
                            <Icon className={`w-4 h-4 ${isActive ? 'text-gray-400' : ''}`} />
                            <span>{label}</span>
                        </button>
                    );
                })}
            </nav>
        </div>
    );
}

function CookiesSection({ onSwitchTab, onNavigate }) {
    const [stats] = useChromeStorage({
        deleteBin: [],
        wipeBin: [],
        knownThirdParties: [],
        limiterSize: 0,
        blacklist: []
    });
    const cookiesFound = (stats?.deleteBin?.length ?? 0) + (stats?.wipeBin?.length ?? 0);
    const thirdParty = stats?.knownThirdParties?.length ?? 0;
    const names = stats.blacklist.map(([name, etc]) => name);
    return (
        <div className="min-w-0">
            <div className="grid grid-cols-2 gap-2.5 w-full">
                {/* Left */}
                <div className="min-w-0 flex flex-col gap-2">
                    <PlaceAltTab
                        title="Cookies Removed"
                        icon={Cookie}
                        value={cookiesFound}
                        label="Number of cookies currently in revival bins"
                        />
                    <PlaceAltTab
                        title="Third-Party Domains"
                        icon={MapPin}
                        value={thirdParty}
                        label="Number of unvisited third-parties contacted"
                        />
                    <PlaceAltTab
                        title="Rate Limited Count"
                        icon={Timer}
                        value={stats.limiterSize}
                        label="Number of rate limited cookies"
                    />
                </div>
                {/* Right */}
                <div className="min-w-0">
                    <DisplayList
                        items={names}
                        onSelect={(item, index) => {}}
                        onRemove={(item, index) => {
                            const updatedList = removeFromList(stats.blacklist, index)
                            setChromeStorage('blacklist', updatedList)
                        }}
                        title="Black List"
                        />
                </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 w-full">
                <div className="flex flex-col items-center gap-2 mt-2.5">
                    <span
                        className="text-gray-800"
                    >Detailed report:</span>
                    <button
                        className="w-8 h-8 rounded-lg bg-gray-200 hover:bg-gray-300 border border-gray-300 text-gray-700 hover:text-gray-900 inline-flex items-center justify-center cursor-pointer transition"
                        onClick={() => {onNavigate('cookies')}}
                        >
                        <Cookie/>
                    </button>
                </div>
                <div className="flex flex-col items-center gap-2 mt-2.5">
                    <span
                        className="text-gray-800"
                    >Deleted Cookies:</span>
                    <button
                        className="w-8 h-8 rounded-lg bg-gray-200 hover:bg-gray-300 border border-gray-300 text-gray-700 hover:text-gray-900 inline-flex items-center justify-center cursor-pointer transition"
                        onClick={() => {onNavigate('deleted')}}
                        >
                        <Trash2/>
                    </button>
                </div>
            </div>
        </div>
    )
}

function StorageSection({ onSwitchTab, onNavigate }) {
    const [stats] = useChromeStorage({
        scansConducted: 0,
        trackerBin: [],
        lastScanTime: null,
    });
    const trackersFound = stats?.trackerBin?.length ?? 0;
    //Date is stored as a number in milliseconds
    const lastScanMinNum = typeof stats.lastScanTime !== "number" ? -1 : Math.max(
        0, //Handles edge cases
        Math.floor((Date.now() - stats.lastScanTime) / 60000) //Calculates different and converts to min
    );
    const lastScanMin = lastScanMinNum < 0 ? '-' : (lastScanMinNum > 999 ? "999+" : lastScanMinNum); //Formats response by inserting placeholder and limit cap
    
    const [tabStorageList, setTabStorageList] = useState([]);
    useEffect(() => {
        let finished = false;
        getStorageFromMain().then((entries) => {
            if (!finished) setTabStorageList(entries.map(([key]) => key));
        });
        return () => { finished = true; }; //Prevents further writes
    }, [stats.scansConducted]); //Refreshes after a scan completed
    return (
        <div className="min-w-0">
            <div className="grid grid-cols-2 gap-2.5 w-full">
                {/* Left */}
                <div className="min-w-0 flex flex-col gap-2">
                    <PlaceAltTab
                        title="Storage Scans"
                        icon={Search}
                        value={stats.scansConducted}
                        label="Number of scans"
                    />
                    <PlaceAltTab
                        title="Trackers Found"
                        icon={MapPin}
                        value={trackersFound}
                        label="Number of trackers found in browser storage"
                    />
                    <PlaceAltTab
                        title="Time Since Last Scan"
                        icon={Clock}
                        value={lastScanMin}
                        label="Time since last scan (min)"
                    />
                </div>
                {/* Right */}
                <div className="min-w-0">
                    <DisplayList
                        items={tabStorageList}
                        onSelect={(item, index) => {}}
                        title="Current tab storage"
                        />
                </div>
            </div>
        </div>
    )
}

function PrivacySection({ onSwitchTab }) {
    const [stats] = useChromeStorage({
        bannerDeclined: 0,
        bannerAttempts: 0,
    });
    return (
        <div className="grid grid-cols-2 gap-2.5 w-full">
            {/* Left */}
            <div className="min-w-0 flex flex-col gap-2">
                <PlaceAltTab
                    title="Banners declined"
                    icon={ShieldX}
                    value={stats.bannerDeclined}
                    label="Number of privacy banners automatically declined"
                />
                <PlaceAltTab
                    title="Banner attempts"
                    icon={Sigma}
                    value={stats.bannerAttempts}
                    label="Number of attempts at removing banners"
                />
        
            </div>
            <TrackerGraph></TrackerGraph>
            <div className="min-w-0">
            </div>
        </div>
    )
}


function PlaceAltTab({
    title,
    label,
    value,
    icon: Icon,
    badge,
    onClick,
    children,
})
{
    const isClickable = typeof onClick === 'function'
    const Wrapper = isClickable ? "button" : "div"
    return (
        <Wrapper
            type={isClickable ? "button" : undefined}
            onClick={onClick}
            className={`w-full p-3.5 rounded-xl bg-white border border-gray-200 text-left flex flex-col gap-2 transition ${
            isClickable ? "hover:bg-gray-50 cursor-pointer group" : ""
        }`}>
            <div className="flex items-center justify-between gap-2 w-full ml-auto">
                <div className="flex items-center gap-2 min-w-0">
                    {Icon && (
                        <div className="w-7 h-7 rounded-lg bg-gray-100 border border-gray-200 flex items-center justify-center text-gray-700 shrink-0">
                            <Icon className="w-3.5 h-3.5" />
                        </div>
                    )}
                    <span className="text-xs font-semibold text-gray-800">
                        {title}
                    </span>
                </div>
                {(label || value !== undefined || badge) && (
                    <div className="flex items-baseline justify-end gap-2 mt-1 min-w-0">
                        {label && (
                            <span className="text-[11px] text-gray-500">
                                {label}
                            </span>
                        )}

                        {value !== undefined && (
                            <span className="text-2xl font-bold tabular-nums text-gray-800 leading-none shrink-0">
                                {value}
                            </span>
                        )}

                        {badge && (
                            <span className="self-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-gray-100 text-gray-600 border border-gray-200 shrink-0">
                                {badge}
                            </span>
                        )}
                    </div>
                )}
            </div>
            {isClickable && (
                <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-gray-700 shrink-0 transition" />
            )}
            {children}
        </Wrapper>
    )
}

function DisplayList({
    items = [],
    emptyMessage = "No items found.",
    onRemove,
    onSelect,
    maxHeight = "max-h-56",
    title,
}) {
    const hasItems = items && items.length > 0;
    if (!hasItems) {
        return (
            <div className="w-full p-4 rounded-xl bg-white border border-gray-200 text-center">
                {title && (
                <h3 className="text-xs font-semibold text-gray-800 truncate">
                    {title}
                </h3>
                )}
                <p className="text-xs text-gray-500">
                    {emptyMessage}
                </p>
            </div>
        );
    }
    return (
        <div className="w-full rounded-xl bg-white border border-gray-200">
        {title && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-gray-50 border-b border-gray-200">
                <h3 className="text-xs font-semibold text-gray-800 truncate">
                    {title}
                </h3>
            </div>
        )}
        {hasItems && (
            <ul className={`w-full rounded-xl bg-white border border-gray-200 divide-y divide-gray-200 overflow-y-auto ${maxHeight}`}>
                {items.map((item, index) => {
                    const isClickable = typeof onSelect === 'function';
                    return (
                        <li
                            key={`${item}-${index}`}
                            className={`flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs transition
                            ${isClickable ? "hover:bg-gray-50 cursor-pointer" : ""}`}
                            onClick={isClickable ? () => onSelect(item, index) : undefined}
                            >
                            <span className="font-mono text-gray-800 truncate" title={item}>
                                {item}
                            </span>

                            {typeof onRemove === 'function' && (
                                <button
                                    type="button"
                                    title="Remove item"
                                    aria-label={`Remove ${item}`}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onRemove(item, index);
                                    }}
                                    className="p-1 rounded-md text-gray-400 hover:text-rose-500 hover:bg-gray-100 shrink-0 cursor-pointer transition"
                                    >
                                    <Trash2 className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </li>
                    )
                })}
            </ul>
        )}

    </div>
    );
}

function removeFromList(list, indexToRemove) {
    return list.filter((_, index) => index !== indexToRemove);
}

function useChromeStorage(defaults, session = false) {
    const [values, setValues] = useState(defaults);
    useEffect(() => {
        if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
        if (session) {
            chrome.storage.session.get(defaults).then((data) => {
                setValues((prev) => ({...prev, ...data }));
            });
        } else {
            chrome.storage.local.get(defaults).then((data) => {
                setValues((prev) => ({...prev, ...data}));
            });
        }

        const keys = Object.keys(defaults);
        const handleChange = (changes, areaName) => {
            if (areaName !== 'local') return;

            const updated = {};
            let hasUpdates = false;

            for (const key of keys) {
                if (key in changes) {
                    updated[key] = changes[key].newValue ?? defaults[key];
                    hasUpdates = true;
                }
            }
            if (hasUpdates) {
                setValues((prev) => ({...prev, ...updated}));
            }
        }

        chrome.storage.onChanged.addListener(handleChange);
        return () => chrome.storage.onChanged.removeListener(handleChange);
    }, []);

    return [values, setValues];
}

function setChromeStorage(keys, values, session = false) {
    if (typeof chrome === 'undefined' || !chrome.storage?.local) return;

    if (session) {
        chrome.storage.session.set({
            [keys]: values,
        });
    } else {
        chrome.storage.local.set({
            [keys]: values,
        });
    }
}