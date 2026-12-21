// Suggestion box. Add to a page:  <script src="/feedback/widget.js" defer></script>
// Default: a small "Suggest" button in the bottom right corner. With data-inline, a box where the script tag stands
// (the tag then needs no defer). data-bottom="60" lifts the button above a page's own controls;
// data-pad adds room below the page's end, so that the button can be scrolled clear of the last line;
// data-toolbar="#bar" puts the button at the end of that element, with the box below it;
// data-while="#start" shows the button only while that element is visible (camera apps: the start screen);
// data-count-only only reports the visit (GitHub Pages).
(() => {
  const tag = document.currentScript;
  if (!tag || window.self !== window.top) return;  // not inside other pages' frames
  // On GitHub Pages this file is a copy at the same address (vgroenhuis.github.io/feedback/widget.js), never loaded from
  // CloSer: those pages share a browser origin with the chess admin's GitHub token. Visits are reported there too.
  const outside = location.hostname === "vgroenhuis.github.io";
  const api = outside ? "https://closer.ram.eemcs.utwente.nl/feedback/api/" : new URL("api/", tag.src);
  // The address, with only ?id= and ?e= (which demo or experiment): other parameters can hold keys.
  const here = () => {
    const q = new URLSearchParams(location.search), keep = new URLSearchParams();
    for (const k of ["id", "e"]) if (/^[\w-]{1,40}$/.test(q.get(k) || "")) keep.set(k, q.get(k));
    return (outside ? location.origin : "") + location.pathname + (keep.size ? "?" + keep : "");
  };
  if (outside) navigator.sendBeacon(api + "hit", JSON.stringify({ page: here() }));
  if (tag.hasAttribute("data-count-only")) return;
  const inline = tag.hasAttribute("data-inline");
  const bar = tag.dataset.toolbar && document.querySelector(tag.dataset.toolbar);
  const bottom = parseInt(tag.dataset.bottom, 10) || 12;
  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
    :host { all: initial; }
    :host([hidden]) { display: none; }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    .wrap { color: #1d232b; color-scheme: light dark; }
    .float { position: fixed; right: 12px; bottom: calc(${bottom}px + env(safe-area-inset-bottom)); z-index: 2147483000;
             display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
    .bar { position: static; }
    .bar form { position: fixed; right: 12px; z-index: 2147483000; }
    .bar .toggle { box-shadow: none; padding: 4px 12px; }
    .inline { margin-top: 36px; }
    form { background: #fff; border: 1px solid #c9d0d9; border-radius: 10px; padding: 14px; font-size: 14px; }
    .float form { width: min(330px, calc(100vw - 24px)); max-height: calc(100vh - 90px); overflow: auto;
                  box-shadow: 0 8px 28px rgba(0,0,0,.25); }
    label { display: block; font-weight: 600; margin-bottom: 6px; }
    textarea, input { width: 100%; font: inherit; font-size: 16px; color: inherit; background: transparent;
                      border: 1px solid #c9d0d9; border-radius: 6px; padding: 8px; margin-bottom: 8px; }
    textarea { min-height: 84px; resize: vertical; }
    .hp { position: absolute; left: -5000px; }
    .row { display: flex; gap: 10px; align-items: center; justify-content: space-between; }
    small { color: #5b6673; font-size: 12px; }
    button { font: inherit; font-size: 14px; cursor: pointer; border-radius: 999px; border: 1px solid #0b62c4;
             padding: 7px 14px; background: #0b62c4; color: #fff; }
    .toggle { background: #fff; color: #0b62c4; box-shadow: 0 2px 8px rgba(0,0,0,.2); opacity: .92; }
    [hidden] { display: none !important; }
    @media (prefers-color-scheme: dark) {
      .wrap { color: #e7ebf0; }
      form, .toggle { background: #1c2128; border-color: #3a434e; }
      textarea, input { border-color: #3a434e; }
      small { color: #9aa5b1; }
      .toggle { color: #5aa2ff; border-color: #5aa2ff; }
    }
  </style>
  <div class="wrap ${inline ? "inline" : bar ? "float bar" : "float"}">
    <form ${inline ? "" : "hidden"} novalidate>
      <label for="t">Suggestion or problem?</label>
      <textarea id="t" maxlength="4000" placeholder="What could be better on this page?"></textarea>
      <input id="c" maxlength="200" placeholder="Name or e-mail (optional)" aria-label="Name or e-mail (optional)">
      <input class="hp" id="w" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="row"><small role="status">Only the site's owner reads this.</small><button type="submit">Send</button></div>
    </form>
    ${inline ? "" : '<button type="button" class="toggle" aria-expanded="false">Suggest</button>'}
  </div>`;
  const $ = (s) => root.querySelector(s);
  const form = $("form"), text = $("#t"), note = $("small"), send = $("form button"), toggle = $(".toggle");
  const open = (on) => {
    form.hidden = !on;
    if (on && bar) form.style.top = toggle.getBoundingClientRect().bottom + 8 + "px";
    toggle.setAttribute("aria-expanded", on); toggle.textContent = on ? "Close" : "Suggest"; if (on) text.focus(); };
  toggle?.addEventListener("click", () => open(form.hidden));
  // Typing here must not trigger the page's keyboard shortcuts, clicks or 3D controls.
  for (const type of ["keydown", "keyup", "keypress", "pointerdown", "mousedown", "touchstart", "wheel", "click"])
    host.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  form.addEventListener("keydown", (e) => { if (e.key === "Escape" && toggle) open(false); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (text.value.trim().length < 3) { note.textContent = "Please write a few words."; return; }
    send.disabled = true;
    note.textContent = "Sending…";
    try {
      const res = await fetch(api + "suggest", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.value, contact: $("#c").value, website: $("#w").value, page: here() }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || "Sending failed.");
      text.value = "";
      note.textContent = "Thank you, it was sent.";
    } catch (err) {
      note.textContent = err instanceof TypeError ? "Sending failed: no connection." : err.message;
    }
    send.disabled = false;
  });
  if (inline) tag.after(host); else (bar || document.body).append(host);
  if (tag.hasAttribute("data-pad")) document.body.style.paddingBottom = bottom + 48 + "px";
  if (tag.dataset.while) {
    const check = () => { host.hidden = form.hidden && !document.querySelector(tag.dataset.while)?.checkVisibility(); };
    check();
    setInterval(check, 500);
  }
})();
