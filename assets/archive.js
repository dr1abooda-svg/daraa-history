"use strict";

const catalog = window.archiveCatalog;
const qs = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => [...root.querySelectorAll(selector)];
const digits = new Intl.NumberFormat("ar-SY-u-nu-arab");
const savedKey = "daraa-archive-saved";
const localPath = /^([a-z0-9-]+\.html)(#[a-z0-9-]+)?$/;
const normalized = value => String(value ?? "")
  .normalize("NFKC").toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g,"")
  .replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي")
  .replace(/[’‘']/g,"").replace(/â/g,"a")
  .replace(/[^\p{L}\p{N}]+/gu," ").trim();
const literal = value => String(value).normalize("NFC").trim().toLowerCase();
const withoutDefiniteArticle = word => word.replace(/^ال(?=\p{Script=Arabic}{3,}$)/u,"");

function updateStatus(message, status = qs("[data-status]")) {
  if (status) status.textContent = message;
}
function element(tag, value = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}
function resultCard(record) {
  const card = element("article","","card");
  const title = element("h3");
  const link = element("a",record.title);
  link.href = record.path;
  title.append(link);
  card.append(element("span",record.type,"kicker"),title,element("p",record.desc));
  return card;
}
function parameters() {
  return new URLSearchParams(location.search);
}
function setQuery(entries) {
  const next = parameters();
  for (const [key,value] of Object.entries(entries)) {
    if (value) next.set(key,value);
    else next.delete(key);
  }
  const query = next.toString();
  history.replaceState(null,"",location.pathname+(query?"?"+query:"")+location.hash);
}
function filterValues(filters) {
  return Object.fromEntries(Object.entries(filters).map(([key,input])=>[key,input.value]));
}
function applyValues(filters) {
  const state = parameters();
  for (const [key,input] of Object.entries(filters)) input.value = state.get(key)||"";
}

function searchArchive() {
  const form = qs("#search-form");
  if (!form) return;
  const results = qs("#results");
  const status = qs("#search-status");
  const input = qs("#query");
  const filters = Object.fromEntries(all("#search-filters select").map(select=>[select.id.slice(7),select]));
  input.value = parameters().get("q")||"";
  applyValues(filters);
  qs("#search-filters").hidden = false;

  function render() {
    const query = normalized(input.value);
    const words = query.split(" ").filter(Boolean);
    const active = filterValues(filters);
    setQuery({q:input.value.trim(),...active});
    const matches = catalog.search.filter(record => Object.entries(active).every(([key,value])=>!value||String(record[key])===value))
      .map(record => {
        const title = normalized(record.title);
        const aliases = (record.aliases||[]).map(normalized);
        const text = normalized([record.desc,record.text,...aliases].filter(Boolean).join(" "));
        if (!query) return [record,1];
        if (literal(record.title) === literal(input.value)) return [record,6];
        if (title === query) return [record,5];
        if (aliases.includes(query)) return [record,4];
        if (title.includes(query)) return [record,3];
        if (text.includes(query)) return [record,2];
        if (words.every(word=>title.includes(word)||text.includes(word))) return [record,1];
        const terms = new Set((title+" "+text).split(" ").map(withoutDefiniteArticle));
        return [record,words.every(word=>title.includes(word)||text.includes(word)||terms.has(withoutDefiniteArticle(word)))?0.5:0];
      }).filter(([,score])=>score>0).sort((a,b)=>b[1]-a[1]);
    results.replaceChildren(...matches.slice(0,120).map(([record])=>resultCard(record)));
    updateStatus(matches.length
      ? (matches.length > 120 ? "تظهر أول ١٢٠ نتيجة من " : "النتائج ") + digits.format(matches.length)
      : "ما من نتيجة بهذه العبارة والمرشّحات. جرّب رسمًا آخر للاسم أو وسّع البحث.",status);
  }
  form.addEventListener("submit",event=>{ event.preventDefault(); render(); });
  for (const select of Object.values(filters)) select.addEventListener("change",render);
  render();
}

function exposeFallback(text,status) {
  const box = element("textarea");
  box.value = text;
  box.rows = 4;
  box.readOnly = true;
  box.setAttribute("aria-label","نصّ الاستشهاد");
  status.replaceChildren(document.createTextNode("تعذّر النسخ التلقائي. حدّد النصّ وانسخه من هنا."),box);
  box.focus();
  box.select();
}
async function copyText(text,status,output) {
  try {
    await navigator.clipboard.writeText(text);
    updateStatus("نُسخ النصّ.",status);
  } catch {
    if (!output) { if (status) exposeFallback(text,status); return; }
    output.focus();
    output.select();
    updateStatus("تعذّر النسخ التلقائي. حدّد نصّ المسوّدة وانسخه من هنا.",status);
  }
}
for (const button of all("[data-copy]")) button.addEventListener("click",() => {
  const url = new URL(location.href);
  url.hash = button.dataset.fragment || "";
  url.search = "";
  copyText(button.dataset.copy+"\n"+url.href,qs("[data-status]"));
});

function readSaved() {
  try {
    const value = JSON.parse(localStorage.getItem(savedKey)||"[]");
    return Array.isArray(value)?value.filter(path=>catalog.search.some(r=>r.type==="دراسة"&&r.path===path)):[];
  } catch {
    return [];
  }
}
function setSaved(records,status) {
  try {
    localStorage.setItem(savedKey,JSON.stringify(records));
    return true;
  } catch {
    updateStatus("تعذّر الحفظ في هذا المتصفّح.",status);
    return false;
  }
}
function savedArchive() {
  const button = qs("[data-save]");
  if (button) {
    const paint = () => {
      const saved = readSaved().includes(button.dataset.save);
      button.setAttribute("aria-pressed",String(saved));
      button.textContent = saved ? "أزل من المحفوظات" : "احفظ الدراسة";
    };
    paint();
    button.addEventListener("click",() => {
      const list = new Set(readSaved());
      const path = button.dataset.save;
      if (list.has(path)) list.delete(path);
      else list.add(path);
      if (setSaved([...list],qs("[data-status]"))) paint();
    });
  }
  const list = qs("#saved-list");
  if (!list) return;
  const status = qs("#saved-status");
  const clear = qs("#clear-saved");
  const paint = () => {
    const items = readSaved().flatMap(path=>catalog.search.find(r=>r.path===path)||[]);
    list.replaceChildren(...items.map(resultCard));
    clear.disabled = items.length===0;
    updateStatus(items.length?"الدراسات المحفوظة "+digits.format(items.length):"لا توجد دراسة محفوظة في هذا المتصفّح.",status);
  };
  clear.addEventListener("click",() => { if (setSaved([],status)) paint(); });
  paint();
}

function glossaryFilter() {
  const input = qs("#term-query");
  if (!input) return;
  qs("#glossary-filter").hidden = false;
  input.addEventListener("input",() => {
    const query = normalized(input.value);
    const terms = all("[data-term]");
    let visible = 0;
    for (const term of terms) {
      term.hidden = !normalized(term.textContent).includes(query);
      if (!term.hidden) visible++;
    }
    for (const parent of all(".glossary-group")) parent.hidden = !qs("[data-term]:not([hidden])",parent);
    updateStatus(query?(visible?"المداخل المطابقة "+digits.format(visible):"ما من مدخل يطابق العبارة."):"",qs("#term-status"));
  });
}

function atlas() {
  const root = qs("#atlas-filters");
  if (!root) return;
  const filters = Object.fromEntries(all("input,select",root).map(field=>[field.id.slice(4),field]));
  applyValues(filters);
  root.hidden = false;
  const mapNode = qs("#map");
  const status = qs("#atlas-status");
  const coordinates = catalog.places.filter(place=>Array.isArray(place.point));
  let map, pins;
  if (window.L && coordinates.length) {
    const center = coordinates.find(place=>place.id==="city") ?? coordinates[0];
    mapNode.hidden = false;
    map = L.map(mapNode,{minZoom:7,maxZoom:17,scrollWheelZoom:false,attributionControl:false,zoomControl:false}).setView(center.point,12);
    L.control.attribution({prefix:""}).addAttribution('<a href="https://www.openstreetmap.org/copyright">مساهمو OpenStreetMap</a> | <a href="https://www.geonames.org">GeoNames</a>').addTo(map);
    L.control.zoom({zoomInTitle:"كبّر الخريطة",zoomOutTitle:"صغّر الخريطة"}).addTo(map);
    L.control.scale({imperial:false}).addTo(map);
    const lineStyles = {
      road:{label:"الطرق",color:"#5f5b4b",weight:2.3,opacity:.66},
      rail:{label:"مسارات السكك المرسومة",color:"#17334e",weight:3.2,dashArray:"5 4"},
      water:{label:"المياه",color:"#26798a",weight:2.8}
    };
    const layers = {};
    const sourceLayers = new Map();
    const previousLayers = parameters().get("layers");
    for (const [type,style] of Object.entries(lineStyles)) {
      const lines = (window.daraaAtlasLines || []).filter(way=>way.type===type);
      layers[style.label] = L.layerGroup(lines.map(line=>L.polyline(line.points,
        {color:style.color,weight:style.weight,opacity:style.opacity??.85,dashArray:style.dashArray,interactive:false})));
      sourceLayers.set(type,layers[style.label]);
      if (previousLayers===null || previousLayers.split(",").includes(type)) layers[style.label].addTo(map);
    }
    L.control.layers({},layers,{collapsed:false,position:"topright"}).addTo(map);
    map.on("overlayadd overlayremove",() => {
      const active = [...sourceLayers].filter(([,layer])=>map.hasLayer(layer)).map(([type])=>type);
      setQuery({layers:active.length===sourceLayers.size?"":active.join(",")||"none"});
    });
    pins = L.layerGroup().addTo(map);
    map.on("moveend",() => {
      const center = map.getCenter();
      setQuery({lat:center.lat.toFixed(5),lon:center.lng.toFixed(5),zoom:String(map.getZoom())});
    });
    const state = parameters();
    const zoom = Number(state.get("zoom"));
    const lat = Number(state.get("lat"));
    const lon = Number(state.get("lon"));
    if (zoom>=7 && zoom<=17 && Math.abs(lat-32.619)<1 && Math.abs(lon-36.1)<1) map.setView([lat,lon],zoom);
    else if (filters.place.value) {
      const point = coordinates.find(p=>p.id===filters.place.value);
      if (point) map.setView(point.point,12);
    }
    filters.place.addEventListener("change",() => {
      const point = coordinates.find(p=>p.id===filters.place.value);
      if (point) map.panTo(point.point);
    });
  }

  function render() {
    const active = filterValues(filters);
    const first = active.from===""?-Infinity:Number(active.from);
    const last = active.to===""?Infinity:Number(active.to);
    const places = catalog.places.filter(p=>(!active.place||p.id===active.place)&&(!active.layer||p.layer===active.layer));
    const visible = new Set(places.map(p=>p.id));
    const eventIds = new Set(catalog.events.filter(e=>visible.has(e.place)&&(!active.period||active.period===e.period)&&e.end>=first&&e.start<=last).map(e=>e.id));
    for (const card of all("[data-place]")) card.hidden = !visible.has(card.dataset.place);
    for (const card of all("[data-event]")) card.hidden = !eventIds.has(card.dataset.event);
    setQuery(filterValues(filters));
    const points = places.filter(p=>Array.isArray(p.point));
    updateStatus(last<first?"تسبق نهاية المدى بدايته. عدّل التاريخين."
      :digits.format(places.length)+" من المواضع، و"+digits.format(eventIds.size)+" من الأحداث."+(!points.length?" تُقرأ المواضع المختارة في الدليل النصّي.":""),status);
    if (!pins) return;
    pins.clearLayers();
    for (const p of points) {
      const popup = element("div");
      const link = element("a",p.title);
      link.href = "place-"+p.id+".html";
      popup.append(link,element("p",p.note));
      L.circleMarker(p.point,{radius:8,fillColor:"#a77836",fillOpacity:.9,color:"#172839",weight:2})
        .bindTooltip(p.title,{permanent:true,direction:"top",className:"atlas-label"}).bindPopup(popup).addTo(pins);
    }
  }
  for (const field of Object.values(filters)) field.addEventListener("change",render);
  render();
}

function draftForm() {
  const form = qs("#draft-form");
  if (!form) return;
  const origin = parameters().get("from") || "";
  const match = origin.match(localPath);
  const source = match && catalog.search.find(r=>r.path===match[1]&&["دراسة","مصدر","مسألة تحقيق"].includes(r.type));
  const fragment = source?.type==="دراسة"&&/^#section-[1-9]\d*$/.test(match[2]||"")?match[2]:"";
  const preview = qs("#draft-preview");
  const output = qs("#draft-text");
  const status = qs("[data-status]");
  form.hidden = false;
  if (source) {
    const link = element("a",source.title);
    link.href = source.path+fragment;
    qs("#draft-reference").append("المادّة ",link);
  }
  form.addEventListener("submit",event => {
    event.preventDefault();
    const fields = new FormData(form);
    const type = qs("#draft-type").selectedOptions[0].textContent;
    const back = source ? new URL(source.path+fragment,location.href).href : "غير معيّنة";
    output.value = [
      "مسوّدة إلى أرشيف درعا", "الإصدار "+catalog.version, "المادّة "+back, "النوع "+type,
      "العنوان "+fields.get("title").trim(), "", fields.get("text").trim(),
      ...[["موضع الشاهد","locator"],["رابط الشاهد","url"],["المكان والتاريخ","when"],["وصف المرفق أو شروط الاستعمال","rights"]]
        .filter(([,key])=>fields.get(key).trim()).map(([label,key])=>label+" "+fields.get(key).trim())
    ].join("\n");
    preview.hidden = false;
    output.focus();
    updateStatus("المسوّدة جاهزة للنسخ أو التنزيل.",status);
  });
  qs("#copy-draft").addEventListener("click",()=>copyText(output.value,status,output));
  qs("#download-draft").addEventListener("click",() => {
    const file = new Blob([output.value],{type:"text/plain;charset=utf-8"});
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = "مسوّدة-أرشيف-درعا.txt";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  qs("#clear-draft").addEventListener("click",() => {
    form.reset();
    output.value = "";
    preview.hidden = true;
    qs("#draft-type").focus();
    updateStatus("مُسحت المسوّدة.",status);
  });
}
searchArchive();
savedArchive();
glossaryFilter();
atlas();
draftForm();
