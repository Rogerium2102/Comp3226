import { useEffect, useState } from "react";


const W = 660, H = 420, CX = W / 2, CY = H / 2; 
//w is width
// h is height
//cx, cy are centre points

function buildGraph(data) {
  const { site, chains, leaks, sent } = data;
  const depth = new Map([[site, 0]]);   // domain -> hops from the site
  const edges = new Map();              // "a>b" -> {from, to, count}

  for (const chain of chains) {
    chain.forEach((domain, i) => { // loop over every domain
      if (!depth.has(domain) || depth.get(domain) > i) depth.set(domain, i); // records the depth of the chain
      if (i === 0) return; // the site itself
      const key = `${chain[i - 1]}>${domain}`; //building the edges node1>node2
      const e = edges.get(key) ?? { from: chain[i - 1], to: domain, count: 0 };
      e.count++;// adding 1 to the edge count so more requests along it
      edges.set(key, e); 
    });
  }

  const leakSet = new Set(leaks.map((l) => l.target)); // takes the domain from each leak
  const sentSet = new Set(sent.map((s) => s.target)); // same for sent to see domains that received cookie heaeders

  // group domains by depth, then spread each group around an ellipse
  const byDepth = {};
  for (const [domain, d] of depth) (byDepth[d] ??= []).push(domain); // groups by depth and if the depth doesnt exist use a new liste

  const nodes = new Map();
  const byKind = { leak: [], cookie: [], third: []};
  for (const domain of depth.keys()){
    if(domain === site) continue;
    let kind
    if(leakSet.has(domain)){
      kind = "leak"
    }
    else if(sentSet.has(domain)){
      kind = "cookie"
    }
    else{
      kind = "third"
    }
    byKind[kind].push(domain);
  }
  nodes.set(site, { id: site, x: CX, y: CY, kind: "site" });
  for (const [kind, list] of Object.entries(byKind)) { // loops over each group
    const { rx, ry } = RINGS[kind];
    list.forEach((id, i) => { // loops over the domains within the depth group
      const angle = (i / list.length) * Math.PI * 2 - Math.PI / 2;
      const zigzag = i % 2 ? 1.15 : 1; // move odd nodes away 
      nodes.set(id, {
        id,
        x: CX + rx * zigzag * Math.cos(angle), // adding horizontal and vertical radiues 
        y: CY + ry * zigzag * Math.sin(angle),
        kind: kind,
      });
    });
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()], leakSet };
}

const COLORS = { site: "#3b82f6", third: "#22c55e" , cookie: "#f59e0b", leak: "#ef4444" };
const RINGS = {
  leak: { rx: 100, ry: 50},
  cookie: {rx: 175, ry:100},
  third: {rx:250, ry:150},
};
export function TrackerGraph({ onBack }) {
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(null);

  async function load() {
    if (typeof chrome === "undefined" || !chrome.tabs) return; // checking that chrome is working 
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) return;
    const key = `chains_${tab.id}`; // matches the indexing from tracking.js
    const res = await chrome.storage.session.get(key);
    setData(res[key] ?? { site: null, thirdParties: [], chains: [], leaks: [], sent: [] }); // set nothing in case of undefined or null
  }

  useEffect(() => {
    load();
    if (typeof chrome === "undefined" || !chrome.storage) return;
    const onChange = (changes, area) => {
      if (area === "session" && Object.keys(changes).some((k) => k.startsWith("chains_"))) load();
    }; // called whenever any storage changes reloading if the change was in session storage and
    //  changed key starts with chains i.e one of the stored items for the tracking visual
    chrome.storage.onChanged.addListener(onChange); // lstener
    return () => chrome.storage.onChanged.removeListener(onChange); // remove listener when changin page
  }, []);
  
  const graph = data?.site ? buildGraph(data) : null; // if it doesnt have a site then theres not identifier
  const pos = Object.fromEntries(graph?.nodes.map((n) => [n.id, n]) ?? []);
  const cookiesSentTo = (id) => {
  const cookies = [];
  for (const { target, names } of data.sent) {
    if (target === id) {
      cookies.push(...names);
    }
  }
  return cookies;
};
  const leaksTo = (id) => data.leaks.filter((l) => l.target === id);

  return (
    <div className="container px-2 py-6 mx-auto">
      <button className="bg-gray-200 w-7 h-7 rounded hover:bg-gray-300 cursor-pointer items-center justify-center inline-flex"
        type="button" onClick={() => {}}>
        <img src="/info.png" alt="info" className="w-6 h-auto block" />
      </button>
      <h1 className="text-lg text-black text-center">Tracker Graph{data?.site ? `: ${data.site}` : ""}</h1>

      {!graph || graph.nodes.length < 2 ? (
        <p className="text-center text-gray-600 italic py-10">
          No third-party requests recorded for this tab yet. Reload the page and reopen.
        </p>
      ) : (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full border border-gray-200 rounded-lg bg-white">
            {graph.edges.map((e) => {
              const a = pos[e.from], b = pos[e.to];
              if (!a || !b) return null;
              return (
                <line key={`${e.from}>${e.to}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                  stroke={graph.leakSet.has(e.to) ? "#ef4444" : "#d1d5db"}
                  // drawing lines on the graph from nodes
                  strokeWidth={Math.min(1 + e.count * 0.5, 5)} />
                  // capped at 5
              );
            })}
            {graph.nodes.map((n) => (
              <g key={n.id} onClick={() => setSelected(n.id)} className="cursor-pointer">
                <circle cx={n.x} cy={n.y} r={n.kind === "site" ? 14 : 9}
                  fill={COLORS[n.kind]} stroke={selected === n.id ? "#111827" : "white"} strokeWidth="2" />
                <text x={n.x} y={n.y + (n.kind === "site" ? 28 : 22)} textAnchor="middle"
                  fontSize="10" fill="#374151">{n.id}</text>
              </g>
            ))}
          </svg>

          <div className="flex gap-3 justify-center text-[11px] text-gray-600 py-2">
            {[["site", "This site"], ["third", "Third party"], ["cookie", "Received cookies"], ["leak", "Cookie value leaked"]].map(([k, label]) => (
              <span key={k} className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: COLORS[k] }} />{label}
              </span>
            ))}
          </div>

          {/* details panel for the clicked node  */}
          {selected && selected !== data.site && (
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-xs text-gray-700 space-y-1 overflow-y-auto h-30">
              <div className="font-semibold">{selected}</div>
              <div>Cookies sent: {cookiesSentTo(selected).join(", ") || "none"}</div>
              {leaksTo(selected).map((l, i) => (
                <div key={i} className="text-red-600">
                  {l.cookies.map((c, j) => (
                    <div key={j} className="mb-1">
                      <div>
                        <span className="font-semibold">{selected}</span>
                        {" <- "}
                        <span className="font-semibold">{c.domain}</span>
                      </div>
                      <div className="text-[11px] text-red-400 pl-3">
                        cookie {c.name} sent in the parameters {l.param}=
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}