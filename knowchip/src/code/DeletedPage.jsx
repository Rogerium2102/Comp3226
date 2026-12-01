import { getAllCookies, invalidateCache } from "./Storage/CookieHandler";
import { useState, useEffect, Fragment } from 'react';
import { purgeCookies, purgeCookie} from "./deletion/deleterInExtWrld";
import { getDeleted } from "./deletion/recyclingBin";
// import { purgeCookie, wipeCookie } from "./deletion/cookieDeleter"

export function DeletedPage({ onBack }){
    const [cookies,setCookies] = useState([]);
    const [expandedKey, setExpandedKey] = useState("");
    const [open, setOpen] = useState(false);
    const [selectedDomain, setSelectedDomain] = useState("all");

    const domains = [...new Set(cookies.map((c) => c.domain))].filter(Boolean);

    const filteredCookies = selectedDomain === "all" ? cookies : cookies.filter((c) => c.domain === selectedDomain);
    async function loadDeleted(){
      console.log("reloading cookies")
      const data = await getDeleted()
      setCookies(data || [])
      for(const cookie of cookies){
        if(!domains.includes(cookie.domain)){
          domains.push(cookie.domain)
        }
      }

      console.log(data)
    }
    useEffect (() =>{
      loadDeleted()
    },[])

    console.log(cookies)
    return(
      <div className="container px-2 py-6 mx-auto">
        <button className="bg-gray-200 w-7 h-7 rounded hover:bg-gray-300 cursor-pointer items-center justify-center inline-flex"
              type="button" onClick={() => onBack()}>
                <img src="/back.png" alt={"back"} className="w-6 h-auto block"></img>
        </button>
        <div className="text-center">
          <h1 className="text-lg text-black">Deleted Cookies</h1>
        </div>
          <div className="space-y-2">
              <button type="button" className="bg-green-400 text-white w-7 h-7 cursor-pointer rounded hover:bg-green-500 items-center justify-center inline-flex" 
              onClick={() =>{loadDeleted()}}>
                <img src="/refresh.png" alt={"refresh"} className="w-6 h-auto block"></img>
              </button>
          <div>
          <div className="space-x-2">
            <label htmlFor="domains" className="text-sm font-medium text-gray-700 dark:text-gray-300">
              Domain:
            </label>
            <select 
              id="domains"
              value={selectedDomain}
              onChange={(e) => setSelectedDomain(e.target.value)}
              className="bg-white text-gray-800 border border-gray-300 rounded px-2 py-1 text-sm cursor-pointer shadow-sm"
            >
              <option value="all">All Domains ({domains.length})</option>
              {domains.map((domain) => (
                <option key={domain} value={domain}>
                  {domain}
                </option>
              ))}
            </select>

            
          </div>
          </div>
          <div className="text-center">
            <div className="overflow-x-auto border border-gray-200 rounded-lg shadow-sm">
              <table className="w-full divide-y divide-gray-200 text-sm text-left py-2">

                <thead className="bg-gray-50 font-semibold text-gray-700">
                  <tr>
                    <th className="px-2 py-2 w-20">-</th>
                    <th className="px-2 py-2 w-20">Name</th>
                    <th className="px-2 py-2 w-20">Domain</th>
                    <th className="px-2 py-2 w-24">Flags</th>
                  </tr>
                </thead>
                  <tbody className="divide-y divide-gray-200 bg-white">
                  {filteredCookies.length === 0 ? (
                    <tr onClick={()=> {}}>
                      <td colSpan={6} className="px-2 py-6 text-center text-gray-400 italic">
                        No cookies found.
                      </td>
                    </tr>
                ) : (
                filteredCookies.map((cookie, idx) => {
                const cookieKey = `${cookie.domain}-${cookie.name}-${idx}`;
                const isExpanded = expandedKey === cookieKey

                return (
                  <Fragment key={cookieKey}>
                  <tr onClick={() => setExpandedKey(isExpanded ? null : cookieKey)} className="hover:bg-gray-50 cursor-pointer">
                    <td className="px-2 py-2 truncate">
                      <div> 
                        <button onClick={(e)=> {
                          e.stopPropagation()
                          }}  type="button" className="bg-yellow-400 cursor-pointer image-button rounded hover:bg-yellow-500 w-7 h-7">
                          <img src="/delete.png" alt={"delete"} className="w-50 h-auto"></img>
                        </button>
                     </div>
                   </td>
                   <td className="px-2 py-2 truncate font-medium text-blue-600 max-w-30">
                    {cookie.name}
                   </td>
                   <td className="px-2 py-2 truncate text-gray-600 max-w-30">
                    {cookie.domain}
                   </td>
                    <td className="px-2 py-2 truncate">
                      <div className="flex gap-1">
                          {cookie.httpOnly && (
                            <span className="bg-amber-100 text-amber-800 text-xs px-1.5 py-0.5 rounded font-medium">
                              HttpOnly
                            </span>
                          )}
                          {cookie.secure && (
                            <span className="bg-emerald-100 text-emerald-800 text-xs px-1.5 py-0.5 rounded font-medium">
                              Secure
                            </span>
                          )}
                          {cookie.sameSite && (
                            <span className="bg-purple-100 text-purple-800 text-xs px-1.5 py-0.5 rounded font-medium">
                              {cookie.sameSite}
                            </span>
                          )}
                          {cookie.session && (
                            <span className="bg-blue-100 text-blue-800 text-xs px-1.5 py-0.5 rounded font-medium">
                              Session
                            </span>
                          )}
                          {cookie.hostOnly && (
                            <span className="bg-pink-100 text-pink-800 text-xs px-1.5 py-0.5 rounded font-medium">
                              HostOnly
                            </span>
                          )}
                        </div>
                      </td>
                  </tr>

                  {isExpanded && (
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <td colSpan={4} className="p-3 text-xs">
                      {/* Value Container */}
                      <div className="mb-2">
                        <div className="flex justify-between items-center mb-1 text-gray-500 font-semibold">
                          <span>Full Value:</span>
                          <button
                            onClick={() => navigator.clipboard.writeText(cookie.value)}
                            className="text-blue-500 hover:underline text-[11px]"
                          >
                            Copy
                          </button>
                        </div>
                        <div className="bg-white border border-gray-200 p-2 rounded font-mono text-[11px] text-gray-700 break-all max-h-24 overflow-y-auto">
                          {cookie.value}
                        </div>
                      </div>
                      {/* Metadata Strip */}
                      <div className="flex flex-wrap gap-4 text-gray-600 pt-1 border-t border-gray-200/60">
                        <div>
                          <span className="font-semibold text-gray-700">Name:</span> {cookie.name}
                        </div>
                        <div>
                          <span className="font-semibold text-gray-700">Domain:</span> {cookie.domain}
                        </div>
                        <div>
                          <span className="font-semibold text-gray-700">Path:</span> {cookie.path || "/"}
                        </div>
                        <div>
                          <span className="font-semibold text-gray-700">Expires:</span>{" "}
                          {cookie.expirationDate && !cookie.session
                            ? new Date(cookie.expirationDate * 1000).toLocaleString()
                            : "Session"}
                        </div>
                        <div>
                          <span className="font-semibold text-gray-700">SameSite:</span>{" "}
                          {cookie.sameSite || "None"}
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
                  </Fragment>
                )
               })
            )}
          </tbody>
        </table>
      </div>
            </div>
        </div>
  </div>
    )
}