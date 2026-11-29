import {Settings, Cookie, ShieldCheck, Database, UserLock, ChevronRight} from "lucide-react";
import logo from "../assets/CookieLogo.png"
import '../index.css'
import { useState } from 'react'

export function HomePage({ onNavigate, darkMode }) {
    const [activeTab, setActiveTab] = useState('cookies');

    const tabs = [
        {id: 'cookies', label: 'Cookies', icon: Cookie},
        {id: 'storage', label: 'Storage', icon: Database},
        {id: 'privacy', label: 'Privacy', icon: UserLock},
    ]

    return(
        <div className="bg-gray-800 text-gray-100 p-4 font-sans flex flex-col gap-3.5 select-none">
            {/* Header */}
            <header className="flex items-center justify-between w-full">
                <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-gray-500/15 border border-gray-500/30 flex items-center justify-center text-gray-400">
                        <ShieldCheck className="w-4 h-4"/>
                    </div>
                        <h1 className="text-sm font-semibold tracking-tight text-gray-100 leading-none inline-flex items-center">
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
                    className="w-8 h-8 rounded-lg bg-gray-900 hover:bg-gray-800 border border-gray-800 text-gray-300 hover:text-gray-100 inline-flex items-center justify-center cursor-pointer transition">
                    <Settings className="w-4 h-4"/>
                </button>
            </header>
            {/* Scrollable Section Viewport */}
            <main className="flex-1 overflow-y-auto p-4">
                {activeTab === 'cookies' && (
                    <CookiesSection onSwitchTab={setActiveTab} />
                )}
                {activeTab === 'storage' && <StorageSection />}
                {activeTab === 'privacy' && <PrivacySection />}
            </main>

            {/* Tab Bar */}
            <nav
                aria-label="Primary sections"
                className="grid grid-cols-3 border-t border-gray-800/90 bg-gray-900/90 backdrop-blur px-2 py-1.5 shrink-0">
                {tabs.map(({id, label, icon: Icon}) => {
                    const isActive = activeTab === id;
                    return (
                        <button
                            key={id}
                            type="button"
                            onClick={() => setActiveTab(id)}
                            aria-current={isActive ? 'page' : undefined}
                            className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[11px] font-medium cursor-pointer transition ${
                                isActive ? 'bg-gray-500/15 text-gray-400' : 'text-gray-500 hover:text-gray-200 hover:bg-gray-800/50'}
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

function CookiesSection({ onSwitchTab }) {
    return (
        <div className="p-3.5 rounded-xl bg-white border border-gray-200 text-xs text-gray-600">
            <PlaceAltTab
                title="Hello"
                label="Is it me?"
                icon={Cookie}
                badge="Active"
                value={7}
                />
        </div>
    )
}

function StorageSection({ onSwitchTab }) {
    return (
        <div className="p-3.5 rounded-xl bg-white border border-gray-200 text-xs text-gray-600">
            Storage Section
        </div>
    )
}

function PrivacySection({ onSwitchTab }) {
    return (
        <div className="p-3.5 rounded-xl bg-white border border-gray-200 text-xs text-gray-600">
            Privacy Section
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
            <div className="flex items-center justify-between gap-2 w-full">
                <div className="flex items-center gap-2 min-w-0">
                    {Icon && (
                        <div className="w-7 h-7 rounded-lg bg-gray-100 border border-gray-200 flex items-center justify-center text-gray-700 shrink-0">
                            <Icon className="w-3.5 h-3.5" />
                        </div>
                    )}
                    <span className="text-xs font-semibold text-gray-800 truncate">
                        {title}
                    </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                    {badge && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-gray-100 text-gray-600 border border-gray-200">
                            {badge}
                        </span>
                    )}
                    {isClickable && (
                        <ChevronRight className="w-3.5 h-3.5 text-gray-400 group-hover:text-gray-700 transition" />
                    )}
                </div>
            </div>
            {(value !== undefined || label) && (
                <div className="pt-0.5">
                    {value !== undefined && (
                        <p className="text-lg font-bold tabular-nums text-gray-800 leading-tight">
                            {value}
                        </p>
                    )}
                    {label && (
                        <p className="text-[11px] text-gray-500 mt-0.5 truncate">
                            {label}
                        </p>
                    )}
                </div>
            )}
            {children}
        </Wrapper>
    )
}

