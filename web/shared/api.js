// Requests and events for the TV and the phone.
export async function send(path, body, headers = {}) {
  const raw = body instanceof Blob;
  const response = await fetch(path, { method: "POST", headers: { ...(raw ? { "Content-Type": "audio/wav" } : { "Content-Type": "application/json" }), ...headers }, body: raw ? body : JSON.stringify(body ?? {}) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.fehler || "Der Server antwortet nicht."), { status: response.status });
  return data;
}

/** Read the events of the server. The connection comes back automatically after an error. */
export function listen(path, headers, onEvent, onStatus = () => {}) {
  let stopped = false, control;
  (async () => {
    let wait = 500;
    while (!stopped) {
      control = new AbortController();
      let last = Date.now();
      const guard = setInterval(() => { if (Date.now() - last > 40000) control.abort(); }, 5000);
      try {
        const response = await fetch(path, { headers, signal: control.signal, cache: "no-store" });
        if (response.status === 401) { onStatus("weg"); return; }
        if (!response.ok) throw new Error(response.status);
        onStatus("da"); wait = 500;
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          last = Date.now(); buffer += value;
          let end;
          while ((end = buffer.indexOf("\n\n")) >= 0) {
            const line = buffer.slice(0, end); buffer = buffer.slice(end + 2);
            if (line.startsWith("data: ")) onEvent(JSON.parse(line.slice(6)));
          }
        }
      } catch (error) { if (!stopped && error.name !== "AbortError") console.info("no connection:", error.message); }
      clearInterval(guard);
      if (stopped) return;
      onStatus("getrennt");
      await new Promise((r) => setTimeout(r, wait)); wait = Math.min(5000, wait * 1.6);
    }
  })();
  return () => { stopped = true; control?.abort(); };
}

export const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem("rim." + key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem("rim." + key, JSON.stringify(value)); } catch { /* The browser blocks the storage. */ } },
};

/** Make an element. Text always goes in as text and never as HTML. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value; else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== "list") node[key] = value; else if (value !== undefined && value !== null) node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export async function stayAwake() {
  const lock = async () => { try { await navigator.wakeLock?.request("screen"); } catch { /* The device does not permit it. */ } };
  await lock(); document.addEventListener("visibilitychange", () => { if (!document.hidden) lock(); });
}

const PATHS = {
  stern: "M12 1.8l3 6.7 7.2.7-5.5 4.8 1.7 7.2L12 17.4l-6.4 3.8 1.7-7.2L1.8 9.2 9 8.5z",
  funke: "M13.8 1L4.5 13.6h6L8.6 23 19.5 9.6h-6.6z",
  riss: "M10.4 1l2.4 6-3.6 4.3 5 3.3L10.8 23l8.2-9.6-5-2.9L18 5.4zM6 4l1.6 5-3.8 4 3.6 7-1-6.4 3-3.4z",
  lampe: "M12 3a7 7 0 0 0-7 7v6h14v-6a7 7 0 0 0-7-7zM3.5 17.5h17V21h-17z",
};
export const NAMES = { stern: "Stern", funke: "Funke", riss: "Riss", lampe: "Warnlampe" };
export function symbol(kind) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("class", "symbol " + kind); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", NAMES[kind]);
  path.setAttribute("d", PATHS[kind]); svg.append(path); return svg;
}
/** Return the symbols of one die. */
export function faces(die) {
  const bad = die.art === "bedrohung" || die.art === "elite";
  return [...Array(die.haupt).fill(bad ? "riss" : "stern"), ...Array(die.neben).fill(bad ? "lampe" : "funke")];
}
