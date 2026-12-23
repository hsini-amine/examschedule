/* Petite bibliothèque de graphiques SVG interactifs (aucune dépendance). */
const Charts = (() => {
  const NS = "http://www.w3.org/2000/svg";
  const tip = () => document.getElementById("tooltip");
  const fmt = (v) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("fr-FR") : (+v.toFixed(2)).toLocaleString("fr-FR"));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function showTip(evt, title, rows) {
    const t = tip();
    t.innerHTML = `<div class="tt-title">${esc(title)}</div>` +
      rows.map((r) => `<div class="tt-row">${r.color ? `<i style="background:${r.color}"></i>` : ""}${esc(r.name)}<b>${esc(r.value)}</b></div>`).join("");
    t.classList.add("show");
    const pad = 14, w = t.offsetWidth, h = t.offsetHeight;
    let x = evt.clientX + pad, y = evt.clientY + pad;
    if (x + w > window.innerWidth - 8) x = evt.clientX - w - pad;
    if (y + h > window.innerHeight - 8) y = evt.clientY - h - pad;
    t.style.left = x + "px"; t.style.top = y + "px";
  }
  const hideTip = () => tip().classList.remove("show");

  function niceTicks(max, n = 5) {
    if (max <= 0) return [0, 1];
    const raw = max / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
    const out = [];
    for (let v = 0; v <= max + step * 0.001; v += step) out.push(+v.toFixed(6));
    if (out[out.length - 1] < max) out.push(+(out[out.length - 1] + step).toFixed(6));
    return out;
  }
  const logT = (v) => Math.log10(Math.max(v, 0) + 1);
  function logTicks(max) {
    const out = [0];
    for (let p = 1; p <= Math.ceil(Math.log10(max + 1)); p++) out.push(Math.pow(10, p));
    return out;
  }
  const shortNum = (v) => (v >= 1e6 ? v / 1e6 + "M" : v >= 1000 ? v / 1000 + "k" : String(v));

  // Rendu réactif : le graphique est redessiné à la largeur réelle du conteneur.
  function mount(el, draw) {
    el.classList.add("chart");
    const render = () => {
      const w = Math.max(el.clientWidth, 240);
      el.innerHTML = "";
      el.appendChild(draw(w));
    };
    render();
    if (el._ro) el._ro.disconnect();
    let last = el.clientWidth;
    el._ro = new ResizeObserver(() => { if (Math.abs(el.clientWidth - last) > 4) { last = el.clientWidth; render(); } });
    el._ro.observe(el);
  }

  function svg(w, h) {
    const s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", `0 0 ${w} ${h}`);
    s.setAttribute("width", w); s.setAttribute("height", h);
    return s;
  }
  function node(parent, tag, attrs = {}, text) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    parent.appendChild(n);
    return n;
  }

  function legendHTML(series, line = false) {
    return `<div class="chart-legend">${series.map((s) => `<span><i class="${line ? "line" : ""}" style="background:${s.color}"></i>${esc(s.name)}</span>`).join("")}</div>`;
  }

  /* Barres verticales groupées ou empilées */
  function bar(el, o) {
    const H = o.height || 260;
    const wrap = document.createElement("div");
    if (o.legend !== false && o.series.length > 1) wrap.insertAdjacentHTML("beforeend", legendHTML(o.series));
    const holder = document.createElement("div");
    wrap.appendChild(holder);
    el.innerHTML = ""; el.appendChild(wrap);
    mount(holder, (W) => {
      const m = { t: 10, r: 8, b: o.rotate ? 56 : 30, l: 46 };
      const s = svg(W, H);
      const iw = W - m.l - m.r, ih = H - m.t - m.b;
      const cats = o.categories;
      const totals = cats.map((_, i) => o.stacked ? o.series.reduce((a, se) => a + se.values[i], 0) : Math.max(...o.series.map((se) => se.values[i])));
      const maxV = Math.max(...totals, o.minMax || 0);
      const ticks = o.logY ? logTicks(maxV) : niceTicks(maxV, 4);
      const top = o.logY ? logT(ticks[ticks.length - 1]) : ticks[ticks.length - 1];
      const y = (v) => m.t + ih - (o.logY ? logT(v) : v) / top * ih;
      ticks.forEach((t) => {
        node(s, "line", { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), class: "grid-line" });
        node(s, "text", { x: m.l - 8, y: y(t) + 4, "text-anchor": "end" }, o.yFormat ? o.yFormat(t) : shortNum(t));
      });
      const bw = iw / cats.length;
      const inner = Math.min(bw * 0.7, o.maxBar || 56);
      cats.forEach((c, i) => {
        const cx = m.l + bw * i + bw / 2;
        let acc = 0;
        const n = o.stacked ? 1 : o.series.length;
        const sw = inner / n;
        o.series.forEach((se, k) => {
          const v = se.values[i];
          const x = o.stacked ? cx - inner / 2 : cx - inner / 2 + k * sw;
          const y0 = o.stacked ? y(acc) : y(0), y1 = o.stacked ? y(acc + v) : y(v);
          const hgt = Math.max(y0 - y1, v > 0 ? 1.5 : 0);
          const r = node(s, "rect", { x: x + (n > 1 ? 1 : 0), y: y0 - hgt, width: Math.max(sw - (n > 1 ? 2 : 0), 1), height: hgt,
            rx: Math.min(4, sw / 3), fill: o.colors ? o.colors[i] : se.color, class: "bar-rect" });
          r.style.transformOrigin = `0 ${y0}px`;
          r.animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], { duration: 500, easing: "cubic-bezier(.2,.7,.2,1)", delay: i * 25 });
          r.addEventListener("mousemove", (e) => showTip(e, (o.tipTitle || ((c) => c))(c, i),
            o.series.map((ss) => ({ name: ss.name, value: (o.tipFormat || fmt)(ss.values[i]), color: ss.color }))));
          r.addEventListener("mouseleave", hideTip);
          if (o.valueLabels) node(s, "text", { x: x + sw / 2, y: y0 - hgt - 5, "text-anchor": "middle",
            style: "font-size:10.5px;font-weight:600;fill:var(--text-2)" }, shortNum(Math.round(v)));
          acc += v;
        });
        const lbl = node(s, "text", { x: cx, y: H - m.b + 18, "text-anchor": o.rotate ? "end" : "middle" }, c);
        if (o.rotate) lbl.setAttribute("transform", `rotate(-30 ${cx} ${H - m.b + 18})`);
      });
      node(s, "line", { x1: m.l, x2: W - m.r, y1: y(0), y2: y(0), class: "axis" });
      return s;
    });
  }

  /* Barres horizontales (catégories longues) */
  function hbar(el, o) {
    const rowH = o.rowH || 34;
    const wrap = document.createElement("div");
    if (o.series.length > 1) wrap.insertAdjacentHTML("beforeend", legendHTML(o.series));
    const holder = document.createElement("div");
    wrap.appendChild(holder);
    el.innerHTML = ""; el.appendChild(wrap);
    mount(holder, (W) => {
      const H = o.categories.length * rowH + 26;
      const m = { t: 4, r: 40, b: 22, l: o.labelW || 170 };
      const s = svg(W, H);
      const iw = W - m.l - m.r;
      const maxV = Math.max(...o.series.flatMap((se) => se.values), 1);
      const ticks = niceTicks(maxV, 4);
      const top = ticks[ticks.length - 1];
      const x = (v) => m.l + (v / top) * iw;
      ticks.forEach((t) => {
        node(s, "line", { x1: x(t), x2: x(t), y1: m.t, y2: H - m.b, class: "grid-line" });
        node(s, "text", { x: x(t), y: H - 6, "text-anchor": "middle" }, shortNum(t));
      });
      const n = o.series.length, bh = Math.min((rowH - 10) / n, 14);
      o.categories.forEach((c, i) => {
        const cy = m.t + i * rowH + rowH / 2;
        node(s, "text", { x: m.l - 10, y: cy + 4, "text-anchor": "end", style: "fill:var(--text-2);font-size:12px" }, c);
        o.series.forEach((se, k) => {
          const v = se.values[i];
          const yy = cy - (n * bh) / 2 + k * bh;
          const r = node(s, "rect", { x: m.l, y: yy + 1, width: Math.max(x(v) - m.l, v > 0 ? 2 : 0), height: bh - 2, rx: 3, fill: se.color, class: "bar-rect" });
          r.animate([{ width: 0 }, { width: Math.max(x(v) - m.l, 0) }], { duration: 500, easing: "ease-out" });
          r.addEventListener("mousemove", (e) => showTip(e, c, o.series.map((ss) => ({ name: ss.name, value: fmt(ss.values[i]), color: ss.color }))));
          r.addEventListener("mouseleave", hideTip);
          if (o.valueLabels) node(s, "text", { x: x(v) + 5, y: yy + bh - 3, style: "font-size:10.5px;fill:var(--text-2)" }, fmt(v));
        });
      });
      node(s, "line", { x1: m.l, x2: m.l, y1: m.t, y2: H - m.b, class: "axis" });
      return s;
    });
  }

  /* Courbes avec repère au survol */
  function line(el, o) {
    const H = o.height || 280;
    const wrap = document.createElement("div");
    const shown = o.series.filter((s) => !s.hideLegend);
    if (o.legend !== false) wrap.insertAdjacentHTML("beforeend", legendHTML(shown, true));
    const holder = document.createElement("div");
    wrap.appendChild(holder);
    el.innerHTML = ""; el.appendChild(wrap);
    mount(holder, (W) => {
      const m = { t: 10, r: 14, b: 34, l: 52 };
      const s = svg(W, H);
      const iw = W - m.l - m.r, ih = H - m.t - m.b;
      const n = Math.max(...o.series.map((se) => se.values.length));
      const maxV = Math.max(...o.series.flatMap((se) => se.values), 1);
      const ticks = o.logY ? logTicks(maxV) : niceTicks(maxV, 4);
      const top = o.logY ? logT(ticks[ticks.length - 1]) : ticks[ticks.length - 1];
      const x = (i) => m.l + (n <= 1 ? 0 : (i / (n - 1)) * iw);
      const y = (v) => m.t + ih - (o.logY ? logT(v) : v) / top * ih;
      ticks.forEach((t) => {
        node(s, "line", { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), class: "grid-line" });
        node(s, "text", { x: m.l - 8, y: y(t) + 4, "text-anchor": "end" }, shortNum(t));
      });
      niceTicks(n - 1, Math.max(2, Math.floor(iw / 90))).filter((t) => t <= n - 1).forEach((t) => {
        node(s, "text", { x: x(t), y: H - m.b + 18, "text-anchor": "middle" }, t);
      });
      if (o.xLabel) node(s, "text", { x: W - m.r, y: H - 2, "text-anchor": "end", style: "font-size:11px" }, o.xLabel);
      node(s, "line", { x1: m.l, x2: W - m.r, y1: y(0), y2: y(0), class: "axis" });
      if (o.markers) o.markers.forEach((mk) => {
        if (mk.x == null) return;
        node(s, "line", { x1: x(mk.x), x2: x(mk.x), y1: m.t, y2: m.t + ih, stroke: mk.color, "stroke-dasharray": "4 4", "stroke-width": 1.2 });
        node(s, "text", { x: x(mk.x) + 6, y: m.t + 12, style: `fill:${mk.color};font-size:11px;font-weight:600` }, mk.label);
      });
      o.series.forEach((se) => {
        if (se.area) {
          const d = se.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("") + `L${x(se.values.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;
          node(s, "path", { d, fill: se.color, opacity: 0.08 });
        }
        const d = se.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
        const p = node(s, "path", { d, fill: "none", stroke: se.color, "stroke-width": se.width || 2, opacity: se.opacity ?? 1,
          "stroke-dasharray": se.dash || "", "stroke-linejoin": "round", "stroke-linecap": "round" });
        if (!se.dash) {
          const L = 6000;
          p.style.strokeDasharray = L; p.style.strokeDashoffset = L;
          p.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], { duration: 900, easing: "ease-out", fill: "forwards" });
          setTimeout(() => { p.style.strokeDasharray = ""; }, 950);
        }
      });
      // Survol
      const guide = node(s, "line", { y1: m.t, y2: m.t + ih, stroke: "#b8c0d4", "stroke-width": 1, opacity: 0 });
      const dots = shown.map((se) => node(s, "circle", { r: 4, fill: "#fff", stroke: se.color, "stroke-width": 2, opacity: 0 }));
      const hit = node(s, "rect", { x: m.l, y: m.t, width: iw, height: ih, fill: "transparent" });
      hit.addEventListener("mousemove", (e) => {
        const rect = s.getBoundingClientRect();
        const px = (e.clientX - rect.left) * (W / rect.width);
        const i = Math.max(0, Math.min(n - 1, Math.round(((px - m.l) / iw) * (n - 1))));
        guide.setAttribute("x1", x(i)); guide.setAttribute("x2", x(i)); guide.setAttribute("opacity", 1);
        shown.forEach((se, k) => {
          const v = se.values[Math.min(i, se.values.length - 1)];
          dots[k].setAttribute("cx", x(i)); dots[k].setAttribute("cy", y(v)); dots[k].setAttribute("opacity", i < se.values.length ? 1 : 0);
        });
        showTip(e, `${o.xName || "Génération"} ${i}`, shown.filter((se) => i < se.values.length).map((se) => ({ name: se.name, value: fmt(se.values[i]), color: se.color })));
      });
      hit.addEventListener("mouseleave", () => { hideTip(); guide.setAttribute("opacity", 0); dots.forEach((d) => d.setAttribute("opacity", 0)); });
      return s;
    });
  }

  /* Carte de chaleur */
  function heatmap(el, o) {
    mount(el, (W) => {
      const m = { t: o.colGroups ? 34 : 18, r: 4, b: 4, l: o.labelW || 60 };
      const rows = o.rows.length, cols = o.cols.length;
      const cw = (W - m.l - m.r) / cols, ch = o.cellH || 30;
      const H = m.t + rows * ch + m.b;
      const s = svg(W, H);
      if (o.colGroups) {
        const span = cols / o.colGroups.length;
        o.colGroups.forEach((g, k) => {
          node(s, "text", { x: m.l + (k + 0.5) * span * cw, y: 12, "text-anchor": "middle", style: "font-weight:600;fill:var(--text-2)" }, g);
          if (k) node(s, "line", { x1: m.l + k * span * cw, x2: m.l + k * span * cw, y1: 2, y2: H, stroke: "#c9cfdd", "stroke-width": 1.2 });
        });
      }
      o.cols.forEach((c, j) => node(s, "text", { x: m.l + (j + 0.5) * cw, y: m.t - 6, "text-anchor": "middle", style: "font-size:10px" }, c));
      o.rows.forEach((r, i) => {
        node(s, "text", { x: m.l - 8, y: m.t + i * ch + ch / 2 + 4, "text-anchor": "end", style: "fill:var(--text-2)" }, r);
        o.cols.forEach((c, j) => {
          const v = o.values[i][j];
          const fill = o.color(v);
          const rc = node(s, "rect", { x: m.l + j * cw + 1.5, y: m.t + i * ch + 1.5, width: cw - 3, height: ch - 3, rx: 4, fill });
          if (v) node(s, "text", { x: m.l + (j + 0.5) * cw, y: m.t + i * ch + ch / 2 + 4, "text-anchor": "middle",
            style: `font-weight:600;font-size:11.5px;fill:${o.textColor ? o.textColor(v) : "#fff"};pointer-events:none` }, v);
          rc.addEventListener("mousemove", (e) => showTip(e, `${r} · ${o.colTitle ? o.colTitle(j) : c}`, [{ name: o.valueName || "Examens", value: v }]));
          rc.addEventListener("mouseleave", hideTip);
        });
      });
      return s;
    });
  }

  /* Anneau de score */
  function ring(el, value, color) {
    const R = 60, C = 2 * Math.PI * R;
    el.innerHTML = `<svg viewBox="0 0 140 140" width="140" height="140"><circle cx="70" cy="70" r="${R}" fill="none" stroke="#edf0f6" stroke-width="12"/>
      <circle cx="70" cy="70" r="${R}" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round"
      stroke-dasharray="${C}" stroke-dashoffset="${C}" transform="rotate(-90 70 70)" style="transition:stroke-dashoffset 1s cubic-bezier(.2,.7,.2,1)"/></svg>`;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.querySelectorAll("circle")[1].setAttribute("stroke-dashoffset", C * (1 - value));
    }));
  }

  return { bar, hbar, line, heatmap, ring, fmt, hideTip };
})();
