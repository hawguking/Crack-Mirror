// ==UserScript==
// @name         크랙 미러 · Crack Mirror
// @namespace    local.crack.mirror
// @version      1.1.1
// @homepageURL  https://github.com/hawguking/Crack-Mirror
// @supportURL   https://github.com/hawguking/Crack-Mirror/issues
// @updateURL    https://raw.githubusercontent.com/hawguking/Crack-Mirror/main/Crack-Mirror.user.js
// @downloadURL  https://raw.githubusercontent.com/hawguking/Crack-Mirror/main/Crack-Mirror.user.js
// @description  Android용 Firefox에서 크랙의 라이트·다크 테마, 스토리 소설형·채팅형과 캐릭터 채팅에 맞춰 모바일 화면을 정리합니다.
// @match        https://crack.wrtn.ai/*
// @run-at       document-start
// @noframes
// @grant        none
// ==/UserScript==

(() => {
  'use strict';
  if (window !== window.top || location.origin !== 'https://crack.wrtn.ai' ||
      !/Android/i.test(navigator.userAgent)) return;

  // 화면이 내비게이션 바 뒤까지 확장되는 경우에만 사용하는 예비 높이 (CSS px).
  // 갤럭시 3버튼 기준. 조정이 필요하면 이 숫자만 변경합니다.
  const NAV_BAR_PX = 52;
  const GAP = 6;
  const doc = document;
  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  // 설치 정보를 먼저 읽는 Firefox를 위해 body가 생기기 전에는 저장된 테마만 확인한다.
  function readTheme() {
    let selected = doc.body?.dataset.theme;
    if (!selected) {
      try { selected = doc.cookie.match(/(?:^|;\s*)crack-user-theme=(light|dark|system)(?:;|$)/)?.[1]; } catch {}
    }
    if (selected === 'light' || selected === 'dark') return selected;
    return systemDark.matches ? 'dark' : 'light';
  }
  let theme = readTheme(), themeColor = theme === 'dark' ? '#0a0a0a' : '#ffffff';
  const vv = window.visualViewport;
  const edit = '.__chat_input_textarea,textarea,[contenteditable="true"],[role="textbox"]';
  const actions = 'button[aria-label="상황 추가"],button[aria-label*="단축어"],button[aria-label*="메시지 보내기"],button[aria-label="전송"],#summary-editor-btn,[data-testid="chat-input-actions"],[data-testid="composer-toolbar"]';
  const skip = 'header,nav,dialog,[role="dialog"],[hidden],[inert],[aria-hidden="true"],[data-message-group-id],#crack-wiki-check,#c4-userscript,.crack-ext-ai-overlay,#summary-editor-modal-overlay';
  const messages = '[data-message-group-id],[data-testid="chat-messages"],[role="log"]';
  const visible = el => el && el.isConnected && el.getClientRects().length &&
    getComputedStyle(el).visibility !== 'hidden' && !el.closest(skip);

  // 현재 문서의 전체화면 상태와 홈 화면 앱 실행 방식은 서로 독립적이다.
  const appWindow=matchMedia('(display-mode: standalone), (display-mode: minimal-ui)');
  const normalTab=matchMedia('(display-mode: browser)');
  const immersive=matchMedia('(display-mode: fullscreen)');
  const fullElement=()=>doc.fullscreenElement||doc.webkitFullscreenElement||null;
  const pageFull=()=>{
    const el=fullElement();
    return !!el&&(el===doc.documentElement||el===doc.body||el.id==='__next');
  };
  const wideActive=()=>appWindow.matches||pageFull()||(!fullElement()&&immersive.matches);
  function navSpace(ime,visibleBottom){
    if(ime)return 0;
    const safe=probe?.isConnected?parseFloat(getComputedStyle(probe).paddingBottom)||0:0;
    if(safe>0)return safe;
    // Firefox 일반 탭은 안드로이드 바를 이미 제외한다. 개인정보 보호 설정에 따라
    // screen.height가 innerHeight와 같아도 물리 화면 전체를 뜻하지 않는다.
    if(normalTab.matches&&!appWindow.matches&&!immersive.matches&&/Firefox\//i.test(navigator.userAgent))return 0;
    const gap=screen.height-visibleBottom;
    return screen.height&&gap>=-2&&gap<NAV_BAR_PX-4?NAV_BAR_PX:0;
  }
  // 설치 색상은 전체화면 상태와 별개다. 이전 설치 정보의 색상도 다시 정규화한다.
  const CACHE_KEY = 'crack-dark-bars.manifest.1';
  let head, sourceURL = '', original, custom, blobURL = '', manifestText = '';
  let blocked = false, generation = 0;
  const limitedURL = (path, base, sameOrigin = false) => {
    if (typeof path !== 'string' || !path.trim()) return '';
    try {
      const url = new URL(path, base);
      if (url.protocol !== 'https:' || url.username || url.password ||
          (sameOrigin && url.origin !== location.origin)) return '';
      return url.href;
    } catch { return ''; }
  };
  function installSpec(m, base) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
    if (!m.name && !m.short_name) return null;
    // blob: 문서를 기준으로 상대 링크를 해석하지 않도록 절대 주소로 변환합니다.
    const start = limitedURL(m.start_url || '/', base, true);
    if (!start) return null;
    const startURL = new URL(start);
    const scope = limitedURL(m.scope, base, true) || new URL('.', startURL).href;
    if (!startURL.pathname.startsWith(new URL(scope).pathname)) return null;
    const copy = {
      name: String(m.name || m.short_name),
      short_name: String(m.short_name || m.name),
      start_url: start, scope,
      display: 'standalone', theme_color: themeColor, background_color: themeColor
    };
    const id = limitedURL(m.id, location.origin + '/', true);
    if (id) copy.id = id;
    for (const key of ['lang','dir','orientation','description']) {
      if (typeof m[key] === 'string') copy[key] = m[key];
    }
    if (Array.isArray(m.icons)) {
      copy.icons = m.icons.map(icon => {
        if (!icon || typeof icon.src !== 'string') return null;
        const src = /^data:image\//i.test(icon.src) ? icon.src : limitedURL(icon.src, base);
        if (!src) return null;
        const clean = {src};
        for (const key of ['type','sizes','purpose']) {
          if (typeof icon[key] === 'string') clean[key] = icon[key];
        }
        return clean;
      }).filter(Boolean);
      if (m.icons.length && !copy.icons.length) return null;
    }
    return copy;
  }

  function dropCopy() {
    custom?.remove();
    custom = null;
    if (blobURL) URL.revokeObjectURL(blobURL);
    blobURL = manifestText = '';
  }
  function publish(spec) {
    if (!spec || !original || !head || blocked || original.parentNode !== head) return;
    const text = JSON.stringify(spec);
    if (!custom || manifestText !== text) {
      let url;
      try { url = URL.createObjectURL(new Blob([text], {type:'application/manifest+json'})); }
      catch { return; } // 브라우저가 로컬 URL을 만들 수 없으면 원본 링크를 유지한다.
      dropCopy();
      blobURL = url;
      manifestText = text;
      custom = doc.createElement('link');
      custom.rel = 'manifest';
      custom.href = url;
      custom.dataset.crackBars = theme;
    }
    if (head.querySelector('link[rel~="manifest" i]') !== custom) head.insertBefore(custom, original);
  }
  // 브라우저가 로컬 설치 정보를 허용하지 않으면 사이트의 원본 링크를 사용합니다.
  doc.addEventListener('securitypolicyviolation', e => {
    if (custom && e.effectiveDirective === 'manifest-src' && e.disposition !== 'report' &&
        (e.blockedURI === 'blob' || e.blockedURI?.startsWith('blob:'))) {
      blocked = true;
      dropCopy();
    }
  });
  // Firefox는 첫 문서 로드 때 설치 정보를 읽는다. 원본도 standalone이지만
  // 설치 색상과 아이콘을 함께 유지하고 현재 크랙 테마만 반영한다.
  function initialCrackSpec(address) {
    const url = new URL(address);
    if (url.origin !== location.origin || url.pathname !== '/favicon/site.webmanifest') return null;
    // 최초 실행에서 네트워크 응답이 늦어도 공식 아이콘과 시작 주소를 바로 제공한다.
    return installSpec({
      name:'Crack', short_name:'Crack', start_url:'/', scope:'/',
      icons:['192x192','512x512'].map(sizes=>({
        src:'/favicon/web-app-manifest-'+sizes+'.png', sizes, type:'image/png', purpose:'maskable'
      }))
    }, address);
  }
  function syncManifest() {
    if (blocked || !head) return;
    const link = head.querySelector('link[rel~="manifest" i][href]:not([data-crack-bars])');
    const address = link && limitedURL(link.getAttribute('href'), doc.baseURI);
    if (!address) {
      if (sourceURL) { generation++; sourceURL = ''; original = null; dropCopy(); }
      return;
    }
    original = link;
    if (sourceURL === address) {
      if (custom && head.querySelector('link[rel~="manifest" i]') !== custom && link.parentNode === head)
        head.insertBefore(custom, link);
      return;
    }
    sourceURL = address;
    const seq = ++generation;
    dropCopy();
    let spec;
    try {
      const cache = JSON.parse(localStorage.getItem(CACHE_KEY));
      if (cache?.url === address) spec = installSpec(cache.spec,address);
    } catch { /* 저장소 차단 시에도 첫 설치 색상과 아이콘을 제공한다. */ }
    const initial = initialCrackSpec(address);
    if (initial && (!spec?.icons?.length || spec.start_url !== initial.start_url || spec.scope !== initial.scope)) {
      spec = initial;
    }
    if (spec) publish(spec);

    // 원본에 변경이 있으면 다음 실행에 반영한다. Firefox가 읽고 있는 URL은 도중에 폐기하지 않는다.
    fetch(address, {mode:'cors', credentials:'omit', referrerPolicy:'no-referrer'})
      .then(async res => {
        if (!res.ok || seq !== generation || blocked) return;
        const raw = await res.json();
        if (seq !== generation || blocked) return;
        const next = installSpec(raw,res.url || address);
        if (!next || (initial && !next.icons?.length)) return;
        if (!custom) publish(next);
        try {
          const data = JSON.stringify({url:address,spec:next});
          if (data.length < 65536 && localStorage.getItem(CACHE_KEY) !== data) localStorage.setItem(CACHE_KEY,data);
        } catch { /* 사본은 현재 문서에서만 사용한다. */ }
      }).catch(() => { /* 오프라인에서는 이전 사본 또는 원본 유지 */ });
  }

  function applyHead() {
    if (!head || head !== doc.head) return;
    const tags = head.querySelectorAll('meta[name="theme-color" i]');
    if (!tags.length) {
      const tag = doc.createElement('meta');
      tag.name = 'theme-color';
      tag.content = themeColor;
      head.append(tag);
    } else {
      for (const tag of tags) if (tag.content !== themeColor) tag.content = themeColor;
    }
    syncManifest();
  }
  const headWatch = new MutationObserver(applyHead);
  function trackHead() {
    if (doc.head && head !== doc.head) {
      headWatch.disconnect();
      head = doc.head;
      headWatch.observe(head,{childList:true,subtree:true,attributes:true,attributeFilter:['content','name','href','rel']});
    }
    applyHead();
  }

  // 사이트가 지정한 테마가 우선이다. 시스템 모드에서만 기기 설정을 따른다.
  let themeBody;
  const themeWatch = new MutationObserver(syncTheme);
  function syncTheme() {
    if (!doc.documentElement) return;
    if (themeBody !== doc.body) {
      themeWatch.disconnect();
      themeBody = doc.body;
      if (themeBody) themeWatch.observe(themeBody,{attributes:true,attributeFilter:['data-theme']});
    }
    const next = readTheme();
    if (doc.documentElement.dataset.cmTheme !== next) doc.documentElement.dataset.cmTheme = next;
    if (next === theme) return;
    theme = next;
    themeColor = next === 'dark' ? '#0a0a0a' : '#ffffff';
    if (custom && manifestText) {
      const spec = JSON.parse(manifestText);
      spec.theme_color = spec.background_color = themeColor;
      publish(spec);
    }
    applyHead();
  }
  systemDark.addEventListener('change',syncTheme);
  window.addEventListener('pageshow',syncTheme);

  function chatInput() {
    const preferred = doc.querySelectorAll('.__chat_input_textarea');
    for (const el of preferred) if (visible(el)) return el;
    let best = null, score = -1;
    for (const el of doc.querySelectorAll(edit)) {
      if (!visible(el)) continue;
      const hint = ['placeholder','data-placeholder','aria-label','class'].map(k => el.getAttribute(k) || '').join(' ');
      if (/검색|search|메모|유저노트|프롬프트|설명|제목|수정할|번역/i.test(hint)) continue;
      const identifiable = /메시지|채팅|대화|말을 입력|message|chat[-_ ]?input|chat[-_ ]?box/i.test(hint);
      let near = false;
      for (let p = el.parentElement, i = 0; p && p !== doc.body && i < 6; i++, p = p.parentElement) {
        if (p.querySelector(messages)) break;
        if (p.querySelector(actions)) { near = true; break; }
      }
      if (!identifiable && !near) continue;
      const rank = (near ? 5 : 0) + (identifiable ? 5 : 0) + (el === doc.activeElement ? 2 : 0) +
        (el.getBoundingClientRect().bottom >= innerHeight * 0.5 ? 1 : 0);
      if (rank > score) { score = rank; best = el; }
    }
    return best;
  }

  // 입력칸, 단축어와 보내기 버튼이 함께 든 하단 영역을 찾습니다.
  // 대화 목록이나 화면 전체를 포함한 상위 요소는 옮기지 않습니다.
  function findDock(field) {
    const fieldBox = field.getBoundingClientRect();
    let best = null, form = null;
    for (let el = field.parentElement, i = 0; el && el !== doc.body && i < 12; i++, el = el.parentElement) {
      if (el.matches('main,article,[role="main"],#root,#__next') || el.querySelector(messages)) break;
      const box = el.getBoundingClientRect();
      if (!box.height || !box.width) continue;
      if (box.height > Math.max(fieldBox.height + 158, Math.min(390, innerHeight * 0.48))) break;
      const anchored = /^(fixed|sticky|absolute)$/.test(getComputedStyle(el).position);
      if (el.matches('form,footer,[data-testid*="composer"],[data-testid="chat-input"]')) form = el;
      if (el.querySelector(actions) || el.querySelector('button[type="submit"]') || el === form || anchored) best = el;
      if (anchored && best) break;
    }
    return best || form || field;
  }

  function historyFor(panel) {
    for (let branch = panel; branch && branch.parentElement && branch !== doc.body; branch = branch.parentElement) {
      const group = branch.parentElement;
      const message = group.querySelector(messages);
      if (!message || panel.contains(message)) continue;
      for (let el = message; el && el !== group; el = el.parentElement) {
        if (/^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowY) && el.clientHeight > 60) return el;
      }
      break;
    }
    return null;
  }

  // 채팅창을 바꾸면 이전 요소의 인라인 스타일과 우선순위를 복구합니다.
  function property(el, key) {
    const style = el.style;
    const old = style.getPropertyValue(key), priority = style.getPropertyPriority(key);
    let ours;
    return {
      set(value) {
        if (value === ours && style.getPropertyValue(key) === ours) return;
        style.setProperty(key, value, 'important');
        ours = style.getPropertyValue(key);
      },
      reset() {
        if (ours !== undefined && style.getPropertyValue(key) === ours) {
          if (old) style.setProperty(key, old, priority);
          else style.removeProperty(key);
        }
        ours = undefined;
      }
    };
  }

  // 기존 가로 중앙 정렬과 transform을 그대로 유지합니다.
  function translation(el) {
    const base = getComputedStyle(el).translate;
    const parts = base && base !== 'none' ? base.split(/\s+(?![^()]*\))/) : [];
    const [x = '0px', y = '0px', z = ''] = parts;
    return px => (x + ' calc(' + y + ' - ' + px + 'px) ' + z).trim();
  }

  let field, dock, shift, translateBy, history, pad, padBase = 0, lift = 0, probe;
  let frame = 0, peak = 0, lastWidth = 0, rescan = true;
  const resize = new ResizeObserver(() => schedule());
  const watch = new MutationObserver(records => {
    if (!dock?.isConnected || !field?.isConnected) return schedule(true);
    for (const record of records) {
      if (record.type === 'attributes') {
        if (record.target === field || record.target.contains(field) || record.target.matches(edit)) {
          schedule(true); return;
        }
        continue;
      }
      if (dock.contains(record.target) && record.target !== field && !field.contains(record.target)) {
        schedule(true); return;
      }
      for (const n of record.addedNodes) {
        if (n.nodeType === 1 && (n.matches(edit) || n.querySelector(edit) || (!history && (n.matches(messages) || n.querySelector(messages))))) {
          schedule(true); return;
        }
      }
      if (history && !history.isConnected) return schedule(true);
    }
  });

  // 화면이 작아지기 직전 마지막 메시지를 보던 경우에만 하단을 유지합니다.
  let anchor, anchorUntil = 0;
  function atBottom(el) {
    return getComputedStyle(el).flexDirection === 'column-reverse' ? Math.abs(el.scrollTop) < 4 :
      el.scrollHeight - el.scrollTop - el.clientHeight < 4;
  }
  function rememberEnd(el) {
    if (el && atBottom(el)) {
      anchor = el;
      anchorUntil = performance.now() + 850;
    }
  }
  function pinned() {
    return history && history === anchor && performance.now() < anchorUntil;
  }
  function releaseAnchor() { anchor = null; }
  for (const event of ['touchmove','wheel','pointerdown','keydown']) {
    window.addEventListener(event, releaseAnchor, {capture:true, passive:true});
  }
  function pinEnd() {
    if (!history?.isConnected || atBottom(history)) return;
    history.scrollTop = getComputedStyle(history).flexDirection === 'column-reverse' ? 0 : history.scrollHeight;
  }
  function spaceForLastMessage(px) {
    if (!history || !pad) return;
    const atEnd = atBottom(history) || pinned();
    if (px > 0) pad.set((padBase + px) + 'px');
    else pad.reset();
    if (atEnd) pinEnd();
  }
  function unbind() {
    resize.disconnect();
    shift?.reset();
    spaceForLastMessage(0);
    field = dock = shift = history = pad = null;
    lift = 0;
  }
  function bind() {
    const next = chatInput();
    const panel = next && findDock(next);
    const list = panel && historyFor(panel);
    if (field === next && panel === dock && list === history) return;
    unbind();
    if (!panel) return;
    field = next;
    dock = panel;
    history = list;
    shift = property(dock, 'translate');
    translateBy = translation(dock);
    resize.observe(dock);
    if (dock !== field) resize.observe(field);
    if (history) {
      padBase = parseFloat(getComputedStyle(history).paddingBottom) || 0;
      pad = property(history, 'padding-bottom');
    }
  }

  // 키보드가 레이아웃 자체를 줄인 경우와 화면만 가리는 경우를 따로 처리합니다.
  function update() {
    frame = 0;
    if (paused || doc.hidden || !doc.body) return;
    if (rescan || !dock?.isConnected) { rescan = false; bind(); }
    if (Math.abs(innerWidth - lastWidth) > 80) { peak = 0; lastWidth = innerWidth; }
    const scale = vv?.scale || 1;
    if (Math.abs(scale - 1) > 0.05) return;
    const layout = innerHeight;
    const vHeight = vv?.height || layout;
    const visibleEnd = Math.min(layout, (vv?.offsetTop || 0) + vHeight);
    peak = Math.max(peak, layout, vHeight);
    if (!dock) return;

    const keyRect = navigator.virtualKeyboard?.boundingRect;
    const typing = doc.activeElement === field || field.contains(doc.activeElement);
    const keyboard = keyRect?.height > 0 || layout - vHeight > 105 ||
      (typing && peak - vHeight > 105);
    const edge = Math.min(visibleEnd, keyRect?.height > 0 ? keyRect.top : Infinity);
    // 3버튼 바가 이미 창 밖에 있을 때는 52px을 다시 빼지 않습니다.
    const reserve = navSpace(keyboard, edge);
    const target = edge - GAP - reserve;
    // 이전 이동량을 더해 원래 위치를 계산하므로 반복 실행해도 밀려 올라가지 않습니다.
    const rect = dock.getBoundingClientRect();
    const want = Math.max(0, Math.ceil(rect.bottom + lift - target));
    mirror.edge(target,keyboard);
    if (want === lift) { if (pinned()) pinEnd(); return; }
    lift = want;
    if (lift) shift.set(translateBy(lift));
    else shift.reset();
    spaceForLastMessage(lift);
    mirror.position();
  }
  function schedule(recheck = false) {
    if (paused || doc.hidden || !doc.body) return;
    if (recheck === true) rescan = true;
    if (!frame) frame = requestAnimationFrame(update);
  }
  let timeouts = [], paused = false, body;
  function clearTimers() {
    for (const t of timeouts) clearTimeout(t);
    timeouts = [];
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }
  function settle() {
    if (paused || doc.hidden) return;
    clearTimers();
    schedule(true);
    // One UI 복귀 애니메이션과 키보드 크기 변경이 끝난 뒤에도 한 번 더 측정합니다.
    timeouts = [90,310,680].map(ms => setTimeout(() => schedule(true), ms));
  }
  function suspend() {
    paused = true;
    clearTimers();
    releaseAnchor();
  }
  function resume() {
    if (doc.hidden || !doc.documentElement) return;
    paused = false;
    trackHead();
    if (!doc.body) return;
    if (body !== doc.body) {
      watch.disconnect();
      unbind();
      body = doc.body;
      watch.observe(body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','aria-hidden','inert','placeholder']});
    }
    if (!probe?.isConnected) {
      probe = doc.createElement('span');
      probe.setAttribute('aria-hidden','true');
      probe.style.cssText = 'all:initial!important;position:fixed!important;top:0!important;left:0!important;width:0!important;height:0!important;visibility:hidden!important;pointer-events:none!important;padding-bottom:env(safe-area-inset-bottom,0px)!important;';
      body.append(probe);
    }
    settle();
  }

  const mirror = (() => {
    const CSS = String.raw`/* 웹 페이지의 다른 모달, 사용자 확장, 작품 안의 HTML에는 테마 규칙을 적용하지 않는다. */
html[data-cm-theme=dark] {
  --cm-bg:#0a0a0a;--cm-fg:#fafafa;--cm-scheme:dark;--cm-soft:#101010;
  --cm-cell:#171717;--cm-alt:#202020;--cm-active:#fff;--cm-inactive:#808080;
  --cm-dim:#aaa;--cm-label:#ddd;--cm-icon:#c6c6c6;--cm-sub:#bbb;
  --cm-border:#333;--cm-line:#303030;--cm-tab:#161616;--cm-model:#0b0b0c;
  --cm-pressed:#292929;--cm-handle:#535353;--cm-head-bg:#0a0a0afc;--cm-shadow:#0003;
  --cm-chip-bg:#362302;--cm-chip-ink:#ffc241;--cm-bot:#191919;--cm-mine:#707070;
  --cm-narration:#929292;--cm-jump:#232325;--cm-fade:#0a0a0a00;
}
html[data-cm-theme=light] {
  --cm-bg:#fff;--cm-fg:#1a1918;--cm-scheme:light;--cm-soft:#f7f7f5;
  --cm-cell:#fff;--cm-alt:#f4f4f4;--cm-active:#191918;--cm-inactive:#969696;
  --cm-dim:#646464;--cm-label:#242424;--cm-icon:#555;--cm-sub:#595959;
  --cm-border:#e4e4e4;--cm-line:#e9e9e9;--cm-tab:#fff;--cm-model:#fff;
  --cm-pressed:#ededed;--cm-handle:#c1c1c1;--cm-head-bg:#fffffffC;--cm-shadow:#00000006;
  --cm-chip-bg:#fff5dc;--cm-chip-ink:#925400;--cm-bot:#f4f4f4;--cm-mine:#707070;
  --cm-narration:#656565;--cm-jump:#f8f8f8;--cm-fade:#ffffff00;
}
[data-cm-root], [data-cm-panel], [data-cm-list], [data-cm-layer] {
  --bg_screen:var(--cm-bg);--bg_screen2:var(--cm-soft);--bg_elevated_primary:var(--cm-cell);--bg_elevated_secondary:var(--cm-alt);
  --cm-brand:#ff473a;
  --cm-base:max(env(safe-area-inset-bottom,0px),var(--cm-inset,0px));
  background-color:var(--cm-bg)!important;color:var(--cm-fg);color-scheme:var(--cm-scheme);
}
[data-cm-root] {min-height:0!important;min-width:0!important}
[data-cm-root] :is(#story-home-scroll,#kuji-scroll,#my-page),[data-cm-cardwrap] {scrollbar-gutter:auto!important;scrollbar-width:none}
[data-cm-ui] {font-family:inherit;font-weight:500;box-sizing:border-box;line-height:1.35;letter-spacing:-.025em;-webkit-tap-highlight-color:transparent}
[data-cm-ui] :is(a,button),button[data-cm-ui],a[data-cm-ui] {background:none;display:inline-flex;border:none;align-items:center;justify-content:center;cursor:pointer;color:inherit;text-decoration:none;min-width:0;flex-shrink:0;padding:0}
[data-cm-ui] :is(a,button):active, button[data-cm-ui]:active{opacity:.63}
[data-cm-ui] svg {display:block;flex:none;pointer-events:none}
[data-cm-ui] :focus-visible,[data-cm-ui]:focus-visible{outline:2px solid #5fafff;outline-offset:-2px}
[data-cm-ui=nav] {height:calc(62px + var(--cm-base));padding:2px 6px var(--cm-base);flex:0 0 auto;display:flex;align-items:stretch;position:relative;z-index:8;width:100%;background:var(--cm-bg)}
[data-cm-ui=nav]>:is(a,button) {flex:1;min-height:45px;flex-direction:column;gap:4px;font-size:11px;color:var(--cm-inactive);font-weight:600}
[data-cm-ui=nav]>[aria-current=page] {color:var(--cm-active)}
[data-cm-ui=nav]>[aria-current=page] svg {stroke-width:2.35}
[data-cm-screen] {min-height:0!important;min-width:0!important;flex:1 1 0%!important}
[data-cm-root=home] [data-cm-global],[data-cm-root=characters] [data-cm-global] {height:54px!important;visibility:visible!important;position:relative;z-index:20}
[data-cm-global] > * {background:var(--cm-bg)!important}
[data-cm-mast] {background:var(--cm-bg)!important;display:flex!important;align-items:center!important;gap:0!important;padding:0 9px 0 16px!important}
[data-cm-mast] > [data-cm-muted],[data-cm-muted] {display:none!important}
[data-cm-ui=top] {display:flex;align-items:center;gap:11px;flex:1;min-width:0;min-height:50px;justify-content:flex-start}
[data-cm-ui=top]>a,[data-cm-ui=top]>button {font-size:clamp(16px,4.9vw,21px);font-weight:720;color:var(--cm-inactive);min-height:44px}
[data-cm-ui=top]>[aria-current=page] {color:var(--cm-fg)}
[data-cm-ui=top]>[data-cm-icon] {height:44px;width:34px;color:var(--cm-icon)}
[data-cm-ui=top]>[data-cm-icon=cracker] {color:#ffae16;margin-left:auto}
[data-cm-ui=top]>[data-cm-icon=bell]{margin-left:-8px}
/* 검색창과 최근 검색어도 같은 열에 있다. 돋보기 자체만 줄인다. */
[data-cm-mast] > :last-child:not([data-cm-ui]) > button:first-of-type {width:35px!important}
[data-cm-searchbar] {z-index:3!important;pointer-events:auto!important}
[data-cm-searchbar] > button:first-child {flex:none;touch-action:manipulation}
[data-cm-ui=top].cm-right {padding:0 15px;gap:14px;flex:none;height:56px}
[data-cm-ui=top]>.cm-gear {margin-left:auto;color:var(--cm-fg);width:36px}
[data-cm-ui=top]>.cm-gear.cm-caption{font-size:13px;font-weight:500;color:var(--cm-dim)}
[data-cm-root] [data-cm-grid] {display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:21px 8px!important}
[data-cm-root] [data-cm-grid=kuji] {grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px!important}
[data-cm-root] #kuji-scroll>div {padding-inline:15px!important}
[data-cm-root] :is(#story-home-scroll,#kuji-scroll) [data-cm-grid]>* {min-width:0!important}
[data-cm-root] [data-cm-grid=home] img:not([class*=size-])[class*=object-cover] {border-radius:10px}
[data-cm-root] [data-cm-grid=home] .line-clamp-2{font-size:14px;line-height:1.35}
[data-cm-root] [data-cm-grid=kuji] [class~="h-44"]{height:auto;aspect-ratio:1/1.03}
[data-cm-root=my] #my-page :is(.bg-sidebar,.bg-popover) {background-color:var(--cm-bg)!important}
[data-cm-root=my] #my-page .rounded-lg.bg-background{background-color:var(--cm-alt)!important;border-radius:13px}
[data-cm-ui=works] {display:flex;align-items:center;width:100%;padding:0 16px;gap:12px;min-height:50px;font-size:15px;font-weight:500}
[data-cm-ui=works] svg:last-child{margin-left:auto;color:var(--cm-dim)}
[data-cm-ui=works] svg:first-child {color:var(--cm-dim)}
@media(max-width:365px){[data-cm-ui=top]{gap:7px}[data-cm-ui=top]>[data-cm-icon]{width:29px}[data-cm-mast]{padding-left:10px!important}[data-cm-ui=top]>[data-cm-icon=bell]{display:none}}
/* 왼쪽 메뉴는 본래의 목록을 그대로 사용한다. */
[data-cm-pop] {position:fixed!important;inset:0!important;width:100%!important;height:100%!important;transform:none!important;min-width:0!important;z-index:var(--cm-pop-z,60)!important}
[data-cm-list] {position:absolute!important;inset:0!important;display:flex!important;flex-direction:column!important;transform:none!important;width:100%!important;height:100%!important;min-width:0!important;max-width:none!important;max-height:none!important;border:0!important;border-radius:0!important;padding:0!important;animation:none!important;overflow:hidden!important}
[data-cm-list][data-state=closed]{display:none!important}
[data-cm-list] .bg-sidebar {background:var(--cm-bg)!important;min-height:0!important;flex:1 1 0%!important}
[data-cm-list] [class~="group/chat-list-item"] {min-height:66px;padding-block:8px!important;gap:12px}
[data-cm-list] .overflow-y-auto.scrollbar {padding-inline:14px!important;scrollbar-width:none}
[data-cm-list] :is([role=tablist],[role=tab]) {min-height:46px}
[data-cm-list] [role=tab][data-state=active]{color:var(--cm-active);border-bottom:1.5px solid var(--cm-fg)}
[data-cm-list] [class~="group/chat-list-item"] .text-ellipsis:first-child {font-size:15px}
[data-cm-list] .chat-update-date-label{display:inline-flex!important;font-size:11px}
[data-cm-list] [class~="max-w-[240px]"]{max-width:none!important}
[data-cm-list] [data-cm-ui=nav]{position:relative;z-index:2}
/* 대화방의 두 헤더 중 서비스 공통 헤더만 감춘다. */
[data-cm-room] {--cm-time:300ms;--cm-head:56px;isolation:isolate}
[data-cm-header] {transform:translate3d(0,0,0)!important;transition:transform var(--cm-time) ease-in-out!important;opacity:1!important;visibility:visible!important;pointer-events:auto}
[data-cm-header] > [data-cm-title]{visibility:visible!important;opacity:1!important;transform:none!important}
[data-cm-title] {height:var(--cm-head)!important;gap:6px!important;border:0!important;padding:0 12px 0 5px!important;background:var(--cm-head-bg)!important;align-items:center;display:flex}
[data-cm-title] > :not([data-cm-ui]):nth-child(2){min-width:0;margin-right:auto}
[data-cm-title] > :last-child{flex:none!important;gap:10px!important}
[data-cm-title] [aria-label="메시지 검색"]{min-width:36px;min-height:40px}
[data-cm-header] > .mt-12{margin-top:var(--cm-head)!important}
[data-cm-slide] {transition:transform var(--cm-time) ease-in-out!important}
[data-cm-room][data-cm-fold] [data-cm-header] {transform:translate3d(0,-58px,0)!important}
[data-cm-room][data-cm-open] [data-cm-header] {transform:translate3d(-100%,0,0)!important;pointer-events:none!important}
[data-cm-room][data-cm-open] [data-cm-slide] {transform:translate3d(-100%,0,0)!important;pointer-events:none}
/* 크랙은 덮개의 opacity 전환이 끝날 때 쌓임 순서를 되돌린다.
   색만 지우고 opacity 전환을 살린다. 전환이 취소되어도 본문 터치를 가로채지 않는다. */
[data-cm-room] [data-cm-shade],
[data-cm-room] .bg-bg_dimmed.transition-opacity:has(+ [data-cm-panel]) {
  background-color:transparent!important;pointer-events:none!important
}
[data-cm-ui=back] {width:36px;height:44px;border-radius:8px!important;color:var(--cm-label)!important}
[data-cm-menu] {display:inline-flex!important;align-items:center;justify-content:center;min-width:40px;min-height:40px;position:relative;color:var(--cm-icon)}
[data-cm-menu]>svg {display:none}
[data-cm-menu]:after{content:"";width:18px;height:1.5px;background:currentColor;border-radius:1px;box-shadow:0 -6px currentColor,0 6px currentColor}
[data-cm-panel] {width:100%!important;max-width:none!important;position:absolute!important;top:0!important;right:0!important;height:100%!important;border:0!important;transform:translate3d(100%,0,0)!important;translate:none!important;transition:transform var(--cm-time) ease-in-out,visibility 0s var(--cm-time)!important;z-index:12!important;visibility:hidden;pointer-events:none}
[data-cm-room][data-cm-open] [data-cm-panel] {transform:translate3d(0,0,0)!important;visibility:visible;transition-delay:0s!important;pointer-events:auto}
[data-cm-panel] > :first-child {width:100%!important;height:100%!important;max-width:none!important;min-height:0;padding:0!important;display:flex!important;flex-direction:column;overflow:hidden!important}
[data-cm-ui=panelhead] {display:flex;justify-content:space-between;align-items:center;flex:none;height:52px;padding:0 16px 0 5px;background:var(--cm-bg)}
[data-cm-ui=panelhead]>a {font-size:13px;line-height:32px;color:var(--cm-chip-ink);background:var(--cm-chip-bg);border-radius:6px;gap:6px;padding:0 10px}
[data-cm-group] {width:100%;min-height:0;overflow-y:auto!important;overscroll-behavior:contain;scrollbar-width:none;flex:1 1 auto;padding:14px 8px calc(34px + var(--cm-base))!important}
[data-cm-row] {min-height:48px!important;width:100%;padding-block:10px!important;font-size:15px}
[data-cm-row] > svg:first-child {color:var(--cm-dim)}
[data-cm-row] [role=switch][data-state=checked]{background:#ff5749!important}
[data-cm-row] [role=switch][data-state=checked]>span {background:var(--cm-bg)}
[data-cm-scroll]{scrollbar-width:none;overscroll-behavior-y:contain;scroll-padding-top:58px}
[data-cm-room=story] .stick-to-bottom > div > div > div.px-5 {padding-inline:16px!important}
[data-cm-room=character] .stick-to-bottom > div > div > div.px-5 {padding-inline:20px!important}
[data-cm-room=character] [data-cm-title] {border-bottom:1px solid var(--cm-line)!important}
[data-cm-room=story] [data-cm-scroll] :is(
 .break-all[class~="rounded-[4px_20px_20px_20px]"],
 .break-all[class~="rounded-[20px_20px_4px_20px]"],
 .break-all[class~="rounded-[0px_10px_10px_10px]"],
 .flex-col-reverse.gap-0 .break-all.px-5,
 .p-4.bg-surface_tertiary:has([data-cm-fit=bubble])) {
  padding-inline:12px!important;min-width:0;box-sizing:border-box;
}
[data-cm-room] [data-cm-jump] > button {
  background-color:var(--cm-jump)!important;border:1px solid var(--cm-line);
  color:var(--cm-dim);border-radius:50%;min-width:36px;min-height:36px
}
html[data-cm-theme=light] [data-cm-ui=nav] {
  background:#ffffffef;box-shadow:0 -9px 18px 4px #ffffffde
}
html[data-cm-theme=light] [data-cm-compose] [data-cm-modelbtn] {border:1px solid var(--cm-border)!important}
[data-cm-compose] :is(.crack-input,textarea,.__chat_input_textarea) {color:var(--cm-fg)}
[data-cm-compose] textarea::placeholder {color:var(--cm-dim);opacity:1}
[data-cm-ui=top] > a[aria-current=page]:not([data-cm-icon]) {color:var(--cm-fg)}
/* Crack UI Plus 2.6.5의 줄바꿈 규칙. 채팅 로그에만 항상 적용한다.
   문단 사이의 들여쓰기는 접고 실제 문장 안의 개행과 연속 공백은 남긴다. */
[data-cm-room] [data-cm-scroll] div.break-all {word-break:keep-all!important}
[data-cm-room] [data-cm-scroll] :is([class*="wrtn-markdown"],.markdown-body),
[data-cm-room] [data-cm-scroll] :is([class*="wrtn-markdown"],.markdown-body) * {
  max-width:100%!important;text-align:left!important;
  word-break:keep-all!important;overflow-wrap:break-word!important
}
[data-cm-room] [data-cm-scroll] :is([class*="wrtn-markdown"],.markdown-body),
[data-cm-room] [data-cm-scroll] :is([class*="wrtn-markdown"],.markdown-body) :is(ul,ol,li,blockquote) {
  white-space:normal!important
}
[data-cm-room] [data-cm-scroll] :is([class*="wrtn-markdown"],.markdown-body) :is(p,em,strong,span,a) {
  white-space:pre-wrap!important
}

/* 소설형만 그림을 본문 밖으로 확장한다. 말풍선에 지정된 배경색은 유지한다. */
[data-cm-room] [data-cm-scroll] [data-cm-photo][data-cm-fit=full] {
  --cm-overhang:calc((100% - var(--cm-photo-width,100vw)) / 2);
  width:var(--cm-photo-width,100vw)!important;max-width:none!important;box-sizing:border-box!important;
  margin-left:calc(var(--cm-overhang) + var(--cm-offset,0px))!important;
  margin-right:calc(var(--cm-overhang) - var(--cm-offset,0px))!important;
  padding-inline:0!important;border-radius:0!important
}
[data-cm-room] [data-cm-scroll] :is(.wrtn-markdown,.markdown-body,p,a,blockquote):has([data-cm-fit=full]) {
  overflow:visible!important
}
[data-cm-room] [data-cm-scroll] [data-cm-fit=bubble] {--cm-radius:12px}
[data-cm-room] [data-cm-scroll] [data-cm-fit=character] {--cm-radius:20px}
[data-cm-room] [data-cm-scroll] :is([data-cm-fit=bubble],[data-cm-fit=character]),
[data-cm-room] [data-cm-scroll] [data-cm-photo] img[data-cm-art],
[data-cm-room] [data-cm-scroll] [data-cm-photo=character] > button {
  width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;
  margin-inline:0!important;border-radius:var(--cm-radius,0px)!important
}
[data-cm-room] [data-cm-scroll] img[data-cm-art] {
  height:auto!important;border-radius:var(--cm-radius,0px)!important;object-fit:contain!important;vertical-align:top
}
[data-cm-room] [data-cm-scroll] [data-cm-fit]:is(button,[data-cm-photo=character]) {overflow:hidden!important}
[data-cm-room] [data-cm-scroll] [data-cm-fit=bubble][data-cm-photo=markdown].pt-5 {padding-top:0!important}
[data-cm-compose] {background:var(--cm-cell)!important;border-radius:14px!important;border:1px solid var(--cm-border)!important;box-shadow:0 2px 12px var(--cm-shadow)}
[data-cm-compose] :is(.__chat_input_textarea,textarea){background:transparent!important;caret-color:#ff5749}
[data-cm-compose] [data-cm-actions] {gap:6px;min-width:0}
[data-cm-actions]>div{gap:6px;min-width:0}
[data-cm-room] [data-cm-tools] {padding:6px 9px 10px!important}
[data-cm-compose] [data-cm-modelbtn] {max-width:100%;min-width:0;border-radius:22px!important;background:var(--cm-model)!important}
[data-cm-compact] [data-cm-actions]{display:flex!important;flex-wrap:wrap;row-gap:7px}
[data-cm-compact] [data-cm-actions]>div:last-child{margin-left:auto}
[data-cm-jump] {bottom:var(--cm-arrow,145px)!important;right:14px!important;z-index:5!important}
[data-cm-compose=character] {border-radius:24px!important}
[data-cm-charbar] {background:transparent!important;padding-left:12px!important;padding-right:12px!important;width:100%!important}
[data-cm-inline] {
  display:grid!important;grid-template-columns:auto minmax(0,1fr) auto;
  align-items:center;min-height:46px;padding:7px!important;gap:5px
}
[data-cm-inline] [data-cm-tools],[data-cm-inline] [data-cm-actions]{display:contents!important}
[data-cm-inline] [data-cm-inputcell]{
  grid-column:2;grid-row:1;min-width:0!important;width:100%;max-width:100%;
  padding:3px!important;line-height:1.45;font-size:15px
}
[data-cm-inline] textarea[data-cm-inputcell]:placeholder-shown{height:28px!important;min-height:0!important}
[data-cm-inline] [data-cm-actions] > :first-child {grid-column:1;grid-row:1}
[data-cm-inline] [data-cm-actions] > :last-child {grid-column:3;grid-row:1;gap:6px}
[data-cm-inline] [data-cm-actions] > :last-child > [data-orientation=vertical]{display:none!important}
[data-cm-inline] [data-cm-actions] [data-cm-modelbtn]:has(:is(svg,img)){
  min-width:28px!important;width:28px!important;height:28px!important;padding:0!important;
  border-radius:50%!important;position:relative;justify-content:center
}
[data-cm-inline] [data-cm-modelbtn]:has(:is(svg,img)) .truncate {
  position:absolute!important;overflow:hidden!important;clip-path:inset(50%)!important;width:1px!important;height:1px!important
}
[data-cm-inline] [data-cm-send]{width:28px;height:28px;flex-shrink:0}
[data-cm-charbar] [data-cm-charpad]{padding-bottom:10px!important}
[data-cm-charbar] [data-cm-charpad] > .pt-4 {padding-top:6px}
[data-cm-room=character] [data-cm-charbar]::before {
  content:"";position:absolute;inset:-24px 0 0;pointer-events:none;
  background:linear-gradient(var(--cm-fade),var(--cm-bg) 65%);z-index:-1
}
[data-cm-room=character] [data-message-group-id] .rounded-2xl.bg-secondary {background-color:var(--cm-bot)!important}
[data-cm-room=character] [data-cm-send]:not(:disabled):not([style*="background"]) {background-color:var(--cm-brand);color:var(--cm-tab)}

/* 채팅방 설정의 시트만 확장한다. 저장·닫기·취소와 스위치는 원래 요소를 사용한다. */
[data-cm-layer=preference] {
  box-sizing:border-box!important;min-height:0!important;min-width:0!important;margin:0!important;
  max-width:100vw!important;animation-fill-mode:both!important;overflow-x:hidden!important;
  scroll-padding-top:56px;scroll-padding-bottom:16px
}
[data-cm-layer=preference][hidden],dialog[data-cm-layer=preference]:not([open]) {display:none!important}
[data-cm-layer=preference][data-state=closed] {pointer-events:none!important}
[data-cm-layer=preference] [data-cm-heading] {box-sizing:border-box;min-height:56px!important;padding-inline:50px!important}
[data-cm-layer=preference] [data-cm-heading] h2 {min-width:0;overflow-wrap:anywhere}
[data-cm-layer=preference] [data-cm-close],
[data-cm-ui=prefback] {position:absolute!important;left:6px!important;top:6px!important;z-index:2;width:42px;height:42px}
[data-cm-ui=prefhead] {position:relative;flex:none;display:flex;align-items:center;justify-content:center;
  font-size:16px;font-weight:650;min-height:56px;padding:8px 48px;text-align:center}
[data-cm-layer=preference] [data-cm-prefbody] {
  flex:1 1 auto!important;min-height:0!important;max-height:none!important;height:auto!important;
  overflow-y:auto;overscroll-behavior-y:contain;scrollbar-width:none
}
[data-cm-pref=guide] [class~="h-[435px]"] {height:auto!important;flex:1 1 0%!important;min-height:100px!important}
[data-cm-pref=guide] [class~="h-[435px]"] > .overflow-y-scroll {height:100%!important;min-height:0!important;overscroll-behavior:contain}
[data-cm-pref=note] [data-cm-notebox] {display:flex;flex-direction:column;flex:1 1 auto!important;min-height:0;overflow-y:auto}
[data-cm-pref=note] [data-cm-notebox] > [data-cm-notecell] {display:flex;flex:1 0 auto!important;flex-direction:column}
[data-cm-pref=note] [data-cm-notecell] > textarea {
  flex:1 0 auto!important;min-height:clamp(105px,25dvh,200px)!important;
  max-height:none!important;height:auto!important;overflow-y:auto!important;overscroll-behavior:contain
}
[data-cm-pref=note] > :last-child:not([data-cm-ui]) {flex-shrink:0}
[data-cm-pref=style] > .overflow-y-auto {flex:1 1 0%!important;min-height:90px!important;overscroll-behavior:contain}
[data-cm-pref=style] > .overflow-y-auto:only-of-type {flex-basis:auto!important}

/* 설정 항목의 바깥 여백과 내부 터치 범위가 겹치지 않게 한다. */
[data-cm-group] .h-4.box-content:has(> [data-cm-row]) {height:auto!important;min-height:52px;padding-block:0!important}
[data-cm-group] .h-4.box-content > [data-cm-row]{height:auto!important;min-height:52px!important;box-sizing:border-box}
[data-cm-group] [data-cm-ui=tools] {width:100%;display:flex;flex-direction:column}
[data-cm-ui=tools] > button[data-cm-extension] {
 width:100%;padding:10px;min-height:52px;display:flex;gap:8px;color:var(--text_primary,var(--cm-fg));
 align-items:center;justify-content:flex-start;text-align:left;font:inherit;font-size:14px;line-height:1.35;font-weight:500
}
[data-cm-ui=tools] button[data-cm-extension] > svg{color:var(--icon_secondary,var(--cm-dim))}
[data-cm-ui=tools] button[data-cm-extension] > svg:first-child{width:24px;height:24px}
[data-cm-ui=toolstate]{margin-left:auto;font-size:11px;color:var(--text_secondary,var(--cm-dim))}
[data-cm-panel]:has([data-cm-ui=tools] [data-cm-extension=wiki]) #crack-wiki-index-menu{display:none!important}
[data-cm-panel] [data-cm-hotkey][data-cm-mountpoint]{display:block!important;position:absolute!important;padding:0!important;margin:0!important;box-sizing:border-box;width:1px!important;height:1px!important;min-height:0!important;overflow:hidden!important;clip-path:inset(50%);pointer-events:none!important}
[data-cm-panel] [data-cm-hotkey][data-cm-mountpoint] > * {display:none!important}
[data-cm-toolpanel]{--width:100vw!important}
[data-cm-ui=toolpage]{position:fixed;z-index:2147483644;inset:0;background:var(--cm-paper,var(--cm-cell));color:var(--cm-ink,var(--cm-fg));overscroll-behavior:none;touch-action:none}
[data-cm-ui=toolpage] button[data-cm-ui=toolback]{display:flex;justify-content:flex-start;width:100%;height:6vh;height:6dvh;gap:6px;padding-inline:12px;font-size:14px;line-height:1.15;color:inherit}
@media(min-width:621px){[data-cm-ui=toolpage] button[data-cm-ui=toolback]{display:none}}
[data-cm-ui=toolpage][data-cm-extension=c4] button[data-cm-ui=toolback]{display:none}

@keyframes cmi {from{transform:translateX(100%)}to{transform:translateX(0)}}
@keyframes cmo {from{transform:translateX(0)}to{transform:translateX(100%)}}
@keyframes cmb {from{transform:translateY(100%)}to{transform:translateY(0)}}
@keyframes cmc {from{transform:translateY(0)}to{transform:translateY(100%)}}
[data-cm-layer] {display:flex!important;flex-direction:column;position:fixed!important;top:0!important;left:0!important;right:0!important;bottom:auto!important;width:100%!important;max-width:none!important;height:var(--cm-view,100dvh)!important;max-height:none!important;translate:none!important;transform:none;border:0!important;padding-bottom:var(--cm-base)!important;overscroll-behavior:contain;border-radius:0!important;gap:0!important;overflow-y:auto!important;animation:cmi 300ms ease-in-out!important}
[data-cm-layer][data-state=closed]{animation:cmo 300ms ease-in-out both!important}
[data-cm-layer]:not([data-cm-layer=models]) {transform:none;transition:none!important}
[data-cm-layer]:not([data-cm-layer=models]) [data-vaul-handle] {display:none}
[data-cm-layer] [data-cm-heading]{min-height:55px;padding:10px 16px!important;display:flex!important;align-items:center!important;justify-content:center!important;position:relative!important;flex-shrink:0;gap:10px}
[data-cm-layer] [data-cm-heading]>:is(h1,h2,h3,[role=heading]){font-size:16px!important;font-weight:650;line-height:1.4}
[data-cm-close] {position:absolute!important;top:6px!important;left:6px!important;right:auto!important;width:42px!important;height:42px!important;display:grid!important;place-items:center}
[data-cm-close]>svg{display:none}
[data-cm-close]:before{content:"";width:10px;height:10px;transform:rotate(45deg);border-left:1.7px solid var(--cm-label);border-bottom:1.7px solid var(--cm-label)}
[data-cm-layer] [data-cm-flex]{display:flex!important;flex:1 1 0%!important;min-height:0!important;height:auto!important;flex-direction:column}
[data-cm-layer] [data-cm-tall]{height:auto!important;min-height:0!important;flex:1 1 0%!important}
[data-cm-layer] [role=tablist] {display:flex;align-items:center;gap:9px;overflow-x:auto;background:transparent;padding:5px 16px;scrollbar-width:none}
[data-cm-layer] [role=tab]{flex:none;min-height:36px;border-radius:24px;padding:0 13px;color:var(--cm-sub);background:var(--cm-alt)}
[data-cm-layer] [role=tab][data-state=active]{background:var(--cm-fg);color:var(--cm-tab)}
[data-cm-layer] :is([aria-label="대화 프로필 검색"],[placeholder="이름이나 정보로 검색"]){font-size:15px}
[data-cm-layer=memory] [data-state] > button[aria-controls][aria-expanded]{min-height:57px}
[data-cm-layer=models] {top:auto!important;bottom:0!important;min-height:0!important;max-height:var(--cm-sheet,80dvh)!important;height:var(--cm-sheet,80dvh)!important;padding:0 0 var(--cm-base)!important;border-radius:17px 17px 0 0!important;background:var(--cm-cell)!important;animation:cmb 250ms cubic-bezier(.16,1,.3,1)!important;overflow:hidden!important}
[data-cm-layer=models][data-state=closed] {animation:cmc 230ms ease-in both!important}
[data-cm-layer=models] [data-cm-scrollmodel] {height:auto!important;max-height:none!important;flex:1 1 auto!important;min-height:0;overflow-y:auto!important;overscroll-behavior:contain;scrollbar-width:none;padding-inline:0!important}
[data-cm-layer=models] [data-cm-options]{gap:0!important;padding:0!important;width:100%!important}
[data-cm-layer=models] [data-cm-option] {min-height:80px!important;background:transparent!important;position:relative;width:100%;padding:14px 22px!important;border-radius:0!important;border-bottom:1px solid var(--cm-line)!important;white-space:normal}
[data-cm-layer=models] [data-cm-option]:active {background:var(--cm-pressed)!important}
[data-cm-layer=models] [data-cm-option] .block.break-keep{margin-top:4px;font-size:12px}
[data-cm-layer=models] [data-cm-option][aria-current=true]>svg:last-child{color:#ff493c!important;fill:#ff493c!important;width:18px;height:18px}
[data-cm-ui=grip]{height:30px;flex:none;width:100%;display:grid!important;place-items:center;touch-action:none;cursor:grab}
[data-cm-ui=grip]:before{content:"";width:32px;height:4px;border-radius:6px;background:var(--cm-handle)}
[data-cm-layer=models][data-cm-drag] {animation:none!important;transition:none!important;transform:translateY(var(--cm-drag,0px))!important}
@media (prefers-reduced-motion:reduce) {
 [data-cm-room] {--cm-time:0ms}
 [data-cm-layer],[data-cm-layer][data-state=closed]{animation-duration:1ms!important;transition-duration:0s!important}
}
[data-cm-pop]{z-index:1301!important}
[data-cm-pop=sheet]{z-index:1500!important;pointer-events:none!important}
[data-cm-pop=sheet]>[data-cm-layer]{pointer-events:auto}
[data-cm-kujitabs]{gap:12px;min-height:54px;flex-wrap:wrap}
[data-cm-kujitabs] a {font-size:18px;font-weight:680;padding:4px 1px}
[data-cm-kujitabs] a[aria-current=page]{color:var(--cm-active)}
[data-cm-root=kuji] #kuji-scroll{padding-top:2px}
[data-cm-room=character] [data-message-group-id] [class~="rounded-[0px_20px_20px_20px]"]{background:var(--cm-bot)!important;border-radius:0 20px 20px!important}
[data-cm-room=character] [data-message-group-id] :is([class~="rounded-[20px_20px_0_20px]"],[class~="rounded-[20px_20px_0px_20px]"]) {
  background:var(--cm-mine)!important;color:#fff;--text_primary:#fff;--text_secondary:#f7f7f7;--text_tertiary:#f3f3f3;
  border-radius:20px 20px 0 20px!important
}
[data-cm-room=character] [data-message-group-id] [data-search-ignore] .truncate{font-size:13px;color:var(--cm-dim)}
[data-cm-layer] [data-cm-heading] > div:has(> h2) {align-items:center!important}
[data-cm-layer] [data-cm-heading] h2 {text-align:center!important;font-size:16px!important;font-weight:650!important}
[data-cm-layer] [data-cm-choices] {overflow-x:auto;scrollbar-width:none;gap:8px;padding:4px 16px 13px}
[data-cm-choices] > button{min-height:35px;border-radius:24px!important;white-space:nowrap;flex-shrink:0;margin-left:0!important}
[data-cm-handle]{height:30px;flex:none;touch-action:none;margin:2px 0 0!important;align-items:center}
[data-cm-handle] > div{width:32px!important;height:4px!important;background-color:var(--cm-handle)!important}
[data-cm-layer=models] [data-cm-scrollmodel] > .flex.flex-col:has(> [data-cm-option]){flex:0 0 auto!important}
[data-cm-root] [data-cm-grid=home] > * {max-width:100%}
[data-cm-menu]>svg + span{pointer-events:none}
[data-cm-compose=character] textarea {resize:none}
[data-cm-starting] {font-size:0!important}
[data-cm-starting]::before {content:"시작 설정";font-size:14px}
[data-cm-startrow] {height:auto!important;padding:2px 8px!important}
[data-cm-startrow] > button {min-height:46px;font-size:15px;text-align:left;justify-content:space-between}
[data-cm-startrow] > button::after {content:"›";font-size:20px;color:var(--cm-dim)}
[data-cm-layer=start] {overflow-y:auto!important}
[data-cm-layer=start] [data-cm-tall]{min-height:160px!important;overflow-y:auto!important}


/* 앱 하단 탭은 즉시 전환한다. 채팅방 설정의 오른쪽 패널은 그대로 둔다. */
@media (max-width:767px){
  html[data-cm-transfer]::after {
    content:"";position:fixed;inset:0;z-index:1299;background:var(--cm-bg);pointer-events:auto;
  }
  html[data-cm-transfer=chat] :is([style*="--lnb-top-offset"],.bg-sidebar[class*="slide-in-from-left"],[role=dialog].bg-sidebar):not([data-cm-list]){
    visibility:hidden!important;
  }
  html[data-cm-transfer=chat] :is([style*="--lnb-top-offset"],.bg-sidebar[class*="slide-in-from-left"],[role=dialog].bg-sidebar),
  [data-cm-list],[data-cm-pop=""]{
    animation:none!important;transition:none!important;transform:none!important;translate:none!important;
  }
}

[data-cm-root=detail] [data-cm-detailbar],
[data-cm-panel] [data-cm-hotkey],
[data-cm-title] [data-cm-chevron] {display:none!important}

/* 탭 바의 높이와 안전 영역은 기존 레이아웃에서 결정한다. */
[data-cm-ui=nav] {padding-inline:0;box-shadow:none;background:var(--cm-bg)}
[data-cm-ui=nav] > :is(a,button) {gap:3px;font-size:10px;line-height:13px;font-weight:600;letter-spacing:0}
[data-cm-ui=nav] > :is(a,button):not([aria-current=page]) {color:var(--cm-inactive)}
[data-cm-ui=nav] > [data-cm-icon] svg {width:24px;height:24px}
/* path() 미지원 환경에서는 기존 선 아이콘을 유지한다. */
@supports (d:path("M0 0H1")) {
  [data-cm-ui=nav] > [data-cm-icon] svg path {fill:currentColor;fill-rule:evenodd;stroke:none}
  [data-cm-ui=nav] > [data-cm-icon=home] path {d:path("M1 11 11 1.7Q12 .8 13 1.7L23 11V13H20.5V21Q20.5 22 19.5 22H14.5V15H9.5V22H4.5Q3.5 22 3.5 21V13H1Z")}
  [data-cm-ui=nav] > [data-cm-icon=chat] path {d:path("M3 2H21Q22 2 22 3V18Q22 19 21 19H9L4 23V19H3Q2 19 2 18V3Q2 2 3 2ZM6 7H18V8.7H6ZM6 11H14V12.7H6Z")}
  [data-cm-ui=nav] > [data-cm-icon=kuji] path {d:path("M1.2 10.8 10.8 1.2Q12 0 13.2 1.2L22.8 10.8Q24 12 22.8 13.2L13.2 22.8Q12 24 10.8 22.8L1.2 13.2Q0 12 1.2 10.8ZM12 7Q13 11 17 12Q13 13 12 17Q11 13 7 12Q11 11 12 7Z")}
}
/* 홈 장르 탭은 웹의 밝은 직사각형 배경을 없애고 배너와의 간격을 줄인다. */
:is([data-cm-root=home],[data-cm-root=characters]) [data-cm-screen] .px-5.py-0:has(.sticky.bg-surface_ivory) {padding-inline:16px!important}
:is([data-cm-root=home],[data-cm-root=characters]) [data-cm-screen] .px-5.py-0 .sticky.bg-surface_ivory {
  background-color:var(--cm-bg)!important;padding-block:4px 8px!important
}
:is([data-cm-root=home],[data-cm-root=characters]) [data-cm-screen] .px-5.py-0 .sticky.bg-surface_ivory button {
  height:36px;font-size:14px
}
:is([data-cm-root=home],[data-cm-root=characters]) [id$="home-scroll"] .flex.flex-col.grow.gap-6 > .px-5 {padding-inline:16px!important;min-width:0}
:is([data-cm-root=home],[data-cm-root=characters]) [id$="home-scroll"] .px-5 :is(.typo-text-lg_leading-none_semibold,.typo-text-lg_leading-none_bold,h2:not([class*=line-clamp])):not(.text-white) {
  min-width:0;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:17px;line-height:1.3;letter-spacing:-.025em
}
:is([data-cm-root=home],[data-cm-root=characters]) [id$="home-scroll"] :is([data-cm-grid=home],a[href*="/detail/"],a[href*="/characters/"],a[href*="/stories/"]) :is(.line-clamp-2,.typo-text-base_leading-paragraph_semibold):not(.text-white) {
  font-size:14px!important;line-height:1.38!important;letter-spacing:-.02em
}
/* 사이드 패널의 보관함 생성 버튼에 한정한다. */
[data-cm-list] .absolute.bottom-3.right-3.z-docked.rounded-full:has(button[aria-label="보관함 만들기"]) {bottom:16px;right:20px}
[data-cm-list] .absolute.rounded-full > button[aria-label="보관함 만들기"] {
  width:48px;height:48px;border-radius:50%;background:var(--cm-brand)!important;color:rgb(255 255 255)!important
}
[data-cm-list] .absolute.rounded-full > button[aria-label="보관함 만들기"] svg {filter:brightness(0) invert(1)}
[data-cm-list] .absolute.rounded-full > button[aria-label="보관함 만들기"]:active {opacity:.76}
[data-cm-list] [class~="group/chat-list-item"] .text-ellipsis:first-child {font-size:14px}
[data-cm-list] [class~="group/chat-list-item"] .text-ellipsis:not(:first-child) {font-size:12px}
/* 프로필과 수익 카드만 분리한다. 다른 팝업과 활동 행은 제외한다. */
[data-cm-root=my] #my-page .py-4.bg-sidebar {padding-top:4px!important;padding-bottom:0!important}
[data-cm-root=my] #my-page .px-4 > .rounded-lg.bg-popover:is(.overflow-hidden,[href="/creator/dashboard"]) {
  background-color:var(--cm-cell)!important;border-radius:12px;margin-bottom:8px
}
[data-cm-root=my] #my-page .bg-popover.px-4.pt-4:has(.bg-surface_soul_blue_tertiary) {padding-top:0!important}
[data-cm-root=my] #my-page a[data-cm-ui=works] {
  display:flex;align-items:center;justify-content:flex-start;box-sizing:border-box;width:100%;min-height:52px;gap:8px;
  padding:0 20px!important;font-size:14px;line-height:1.2;letter-spacing:normal;font-weight:500
}
[data-cm-root=my] #my-page a[data-cm-ui=works] > svg:first-child {width:24px;height:24px}
[data-cm-root=my] #my-page a[data-cm-ui=works] > svg:last-child {width:16px;height:16px;margin-left:auto}


/* 시스템 표시줄과 가상 키보드는 페이지 밖에 그대로 둔다. */
[data-cm-root][data-cm-wide] {height:var(--cm-live,100%)!important;max-height:100%;align-self:flex-start}
[data-cm-root][data-cm-wide][data-cm-foldtop] [data-cm-global]:not(:has(:focus-visible)) {margin-top:-54px!important;visibility:hidden!important}
[data-cm-root][data-cm-wide] [data-cm-global] {transition:margin-top 180ms ease-out,visibility 180ms!important}
[data-cm-ui=top]:has(> [data-cm-ui=wide]) {gap:0}
[data-cm-ui=top]:has(> [data-cm-ui=wide]) > a:not([data-cm-icon]) {white-space:nowrap}
[data-cm-ui=top]:has(> [data-cm-ui=wide]) > a:not([data-cm-icon])+a:not([data-cm-icon]) {margin-left:11px}
[data-cm-ui=top]:has(> [data-cm-ui=wide]) > [data-cm-icon=cracker] {margin-left:auto}
[data-cm-ui=top]:has(> [data-cm-ui=wide]) > [data-cm-icon=bell] {margin-left:0}
[data-cm-ui=panelhead] > a[data-cm-icon=cracker] {margin-left:auto}
[data-cm-ui=panelhead] {gap:6px;padding-right:9px}
[data-cm-ui] > button[data-cm-ui=wide] {height:44px;width:36px;color:var(--cm-icon);border-radius:12px;touch-action:manipulation}
[data-cm-ui] > button[data-cm-ui=wide][aria-pressed=true] {color:var(--cm-fg)}
[data-cm-ui] > button[data-cm-ui=wide]:active {background:var(--cm-pressed)}
body > [data-cm-ui=viewnote] {position:fixed;top:calc(60px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);background:var(--cm-alt);color:var(--cm-fg);border:1px solid var(--cm-border);border-radius:14px;max-width:340px;width:min(340px,calc(100% - 32px));box-shadow:0 4px 18px #0004;font-size:13px;line-height:1.52;text-align:center;padding:10px 14px;z-index:2000;pointer-events:none;word-break:keep-all}
@media(max-width:365px){
 [data-cm-ui=top]:has(> [data-cm-ui=wide]) > [data-cm-icon=bell] {display:inline-flex}
 [data-cm-ui=top]:has(> [data-cm-ui=wide]) > :is([data-cm-icon],[data-cm-ui=wide]) {width:31px}
 [data-cm-mast] > :last-child:not([data-cm-ui]) > button:first-of-type {width:31px!important}
}
@media(max-width:330px){
 [data-cm-ui=top]:has(> [data-cm-ui=wide]) > a:not([data-cm-icon])+a:not([data-cm-icon]) {margin-left:6px}
 [data-cm-mast]{padding-inline:8px 3px!important}
}
@media(prefers-reduced-motion:reduce){
 [data-cm-root][data-cm-wide] [data-cm-global] {transition:none!important}
}
/* 일부 방은 제목과 화살표를 한 텍스트로 내보낸다. */
[data-cm-title] button[data-cm-plainname] {font-size:0!important;min-width:0;overflow:hidden}
[data-cm-title] button[data-cm-plainname]::before {content:attr(data-cm-plainname);display:block;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;font-size:15px;line-height:22px}
[data-cm-room=story] [class~="pb-[calc(12px+var(--safe-bottom,0px))]"]:has([data-cm-compose=story]) {--safe-bottom:0px}
/* 크래커 금액과 홈의 잔액 단추에 같은 채움색을 쓴다. */
[data-cm-ui=panelhead] a[data-cm-icon=cracker] svg {width:16px;height:16px}
@supports (d:path("M0 0H1")){
 [data-cm-ui] a[data-cm-icon=cracker] path {fill:currentColor;fill-rule:evenodd;stroke:none;d:path("M4 2Q6 1 8 2Q10 1 12 2Q14 1 16 2Q18 1 20 2Q23 3 22 6Q23 8 22 10Q23 12 22 14Q23 16 22 18Q23 21 20 22Q18 23 16 22Q14 23 12 22Q10 23 8 22Q6 23 4 22Q1 21 2 18Q1 16 2 14Q1 12 2 10Q1 8 2 6Q1 3 4 2ZM7 5L8.6 6.7 7 8.4 5.4 6.7ZM17 5L18.6 6.7 17 8.4 15.4 6.7ZM12 10L14 12 12 14 10 12ZM7 15.6L8.6 17.3 7 19 5.4 17.3ZM17 15.6L18.6 17.3 17 19 15.4 17.3Z")}
}
`;
    const key = '__crackMirror1';
    const H = window.history;
    const $ = (q,p=doc) => p?.querySelector(q);
    const all = (q,p=doc) => p ? Array.from(p.querySelectorAll(q)) : [];
    const tag = (el,name,v='') => {
      if (!el) return;
      const k='data-cm-'+name;
      if (v===false) {if(el.hasAttribute(k))el.removeAttribute(k)}
      else if(el.getAttribute(k)!==String(v))el.setAttribute(k,String(v));
    };
    const css = (el,name,value) => {
      if(el && el.style.getPropertyValue(name)!==value) el.style.setProperty(name,value);
    };
    const paths = {
      back:'M15 4l-8 8 8 8', next:'M9 4l8 8-8 8', home:'M2 11L12 2l10 9h-3v10h-5v-7h-4v7H5V11Z',
      chat:'M3 4h18v13H10l-6 5v-5H3ZM7 9h10M7 12h6',
      kuji:'M2 12l10-10 10 10-10 10ZM8 12h8m-4-4v8',
      my:'M17 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM3 21a9 6 0 0 1 18 0Z',
      cracker:'M5 3h14l2 2v14l-2 2H5l-2-2V5ZM8 7v1m8-1v1m-4 4v1m-4 3v1m8-1v1',
      bell:'M4 17h16l-2-4V9a6 6 0 1 0-12 0v4ZM10 20q2 3 4 0M12 2v1',
      book:'M3 4h7l2 1 2-1h7v16h-7l-2 1-2-1H3ZM12 5v16',
      gear:'M10 2h4l.6 2.6 2.1.9L19 4l2.3 3-1.5 2 .6 2 2.1 1-.7 3.8-2.3.2-1.5 2 .7 2.2L15 22l-1.6-2h-2.8L9 22l-3.7-1.8L6 18l-1.5-2-2.3-.2L1.5 12l2.1-1 .6-2-1.5-2L5 4l2.3 1.5 2.1-.9ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z'
    };
    function icon(n,size=21){
      const ns='http://www.w3.org/2000/svg',s=doc.createElementNS(ns,'svg'),p=doc.createElementNS(ns,'path');
      for(const [k,v] of Object.entries({width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true}))s.setAttribute(k,v);
      p.setAttribute('d',paths[n]);s.append(p);return s;
    }
    const node=(kind,name)=>{const e=doc.createElement(kind);if(name)tag(e,'ui',name);return e};
    function action(label,run,path='',symbol='',caption='',name=''){
      const el=node(path?'a':'button',name);
      if(path)el.href=path;else el.type='button';
      el.setAttribute('aria-label',label);
      if(symbol){el.append(icon(symbol));tag(el,'icon',symbol)}
      if(caption)el.append(caption);
      el.addEventListener('click',e=>{
        if(path&&(e.metaKey||e.shiftKey||e.ctrlKey||e.altKey))return;
        e.preventDefault();e.stopPropagation();run();
      });
      return el;
    }
    paths.expand='M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5';
    paths.shrink='M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5';
    let noteTimer,homeScroll,homeY=0,travel=0;
    function showMode(message){
      if(!doc.body)return;
      let n=$('body > [data-cm-ui=viewnote]');
      if(!n){n=node('div','viewnote');n.setAttribute('role','status');doc.body.append(n)}
      n.textContent=message;
      clearTimeout(noteTimer);noteTimer=setTimeout(()=>n.remove(),3500);
    }
    function paintWide(b){
      const on=pageFull(),value=String(on);
      if(b.getAttribute('aria-pressed')===value)return;
      b.setAttribute('aria-pressed',value);
      b.setAttribute('aria-label',on?'전체화면 끄기':'전체화면 켜기');
      b.title=on?'전체화면 끄기':'전체화면 켜기';
      b.replaceChildren(icon(on?'shrink':'expand',22));
    }
    function viewButton(){
      const b=action('전체화면',toggleWide,'','','','wide');
      paintWide(b);return b;
    }
    // UI Plus, 브라우저 뒤로 가기 등으로 바뀐 상태를 읽기만 한다.
    // 전체화면 진입과 종료는 미러 버튼을 직접 눌렀을 때만 호출한다.
    let switching=false;
    function syncWide(){
      for(const b of all('button[data-cm-ui=wide]'))paintWide(b);
      if(!wideActive())tag(root,'foldtop',false);
      after();settle();
    }
    async function toggleWide(){
      if(switching)return;
      const el=doc.documentElement;
      const active=fullElement();
      if(active&&!pageFull())return;
      switching=true;
      try{
        if(active){
          const exit=doc.exitFullscreen||doc.webkitExitFullscreen||doc.webkitCancelFullScreen;
          if(!exit)throw new Error();
          await exit.call(doc);
        }else{
          // 터치 이벤트의 사용자 활성화가 유효한 동안 즉시 요청한다.
          const enter=el.requestFullscreen||el.webkitRequestFullscreen||el.webkitRequestFullScreen;
          if(!enter||doc.fullscreenEnabled===false)throw new Error();
          if(enter===el.requestFullscreen)await enter.call(el,{navigationUI:'hide'});
          else await enter.call(el);
        }
      }catch{
        showMode(active?'전체화면을 닫지 못했습니다. 뒤로 가기를 눌러 주세요.':
          'Firefox가 전체화면을 허용하지 않았습니다. 크랙 탭에서 버튼을 다시 눌러 주세요.');
      }finally{
        switching=false;syncWide();
      }
    }
    function homeReading(){
      if(!homeScroll||!root||!wideActive()||list||homeSearch||layers.size||doc.hidden)return;
      const y=Math.max(0,homeScroll.scrollTop),d=y-homeY;homeY=y;
      if(y<=2){tag(root,'foldtop',false);travel=0;return}
      if(!d)return;
      travel=Math.sign(travel)===Math.sign(d)?travel+d:d;
      if(travel>=57||travel<=-16){
        tag(root,'foldtop',travel>0?'':false);travel=0;
      }
    }
    function followHome(el){
      if(el===homeScroll)return;
      homeScroll?.removeEventListener('scroll',homeReading);
      homeScroll=el;homeY=el?.scrollTop||0;travel=0;
      tag(root,'foldtop',false);
      homeScroll?.addEventListener('scroll',homeReading,{passive:true});
    }
    function fitView(){
      if(!root||screenName==='detail')return;
      const on=wideActive();
      tag(root,'wide',on?'':false);
      followHome(on&&['home','characters'].includes(screenName)?$('[id$="home-scroll"]',main):null);
      if(!on||Math.abs((vv?.scale||1)-1)>.05||keyboard||movingKey()||!vv||vv.height<1){
        root.style.removeProperty('--cm-live');return;
      }
      const height=Math.min(innerHeight,vv.height+vv.offsetTop);
      css(root,'--cm-live',Math.round(height)+'px');
    }
    for(const type of ['fullscreenchange','webkitfullscreenchange'])doc.addEventListener(type,syncWide);
    for(const type of ['pageshow','focus'])window.addEventListener(type,syncWide);
    doc.addEventListener('visibilitychange',()=>{if(!doc.hidden)syncWide()});
    for(const media of [normalTab,appWindow,immersive])media.addEventListener('change',syncWide);
    const branch=(root,el)=>{if(!el || !root || el===root||!root.contains(el))return null;while(el.parentElement!==root)el=el.parentElement;return el};
    const cleanPath=()=>location.pathname.replace(/\/+$/,'')||'/';
    // 작품 페이지에서는 웹 전체 로고 줄만 감춘다. 작품 자체의 버튼과 뒤로가기 기록은 유지한다.
    const isWorkDetail=p=>/^\/(?:detail\/[^/]+|(?:characters|stories)\/[^/]+\/detail)$/.test(p);
    function syncWorkDetail(){
      const host=main.previousElementSibling;
      if(!host||host.matches(A))return;
      const q='.grid.grid-cols-3.items-center,[data-testid="site-header"]';
      const mast=host.matches(q)?host:$(q,host);
      if(!mast||!$('a[href="/"],a[aria-label="크랙 홈"]',mast))return;
      mark(host,'detailbar');
    }
    function syncRoomDetails(title,group){
      // 제목 단추와 검색·메뉴·뒤로가기 기능을 유지하고 제목 바로 뒤의 장식만 가린다.
      const label=$(':scope > button:not([data-cm-ui]) > span.line-clamp-1.text-ellipsis, :scope > [data-testid="chat-title"] > span',title);
      const arrow=label?.nextElementSibling;
      if(arrow&&!arrow.nextElementSibling&&
        (arrow.matches('svg,[data-icon="chevron-right"]')||/^[〉›❯＞>]$/.test(arrow.textContent.trim())))mark(arrow,'chevron');
      // 구형의 단일 텍스트 단추도 처리하되 원래 버튼·React 텍스트는 수정하지 않는다.
      const flat=$(':scope > button:not([data-cm-ui]):first-of-type, :scope > [data-cm-ui=back] + button:not([data-cm-ui])',title);
      if(flat){
        const raw=flat.childElementCount?'':flat.textContent.trim();
        const m=raw.match(/^(.+?)\s+[〉›❯＞]$/);
        if(m)mark(flat,'plainname',m[1]);
        else tag(flat,'plainname',false);
      }
      if(!group)return;
      // 실제 설정 행은 16px 높이의 클릭 요소와 위아래 패딩이 있는 바깥 래퍼로 나뉜다.
      for(const el of all('button,[role=button],a[href]',group)){
        if(el.closest(A+','+outside))continue;
        const label=el.getAttribute('aria-label')||el.textContent;
        if(!/^키보드\s*단축키$/.test(label.trim()))continue;
        const parent=el.parentElement;
        const wrap=parent!==group&&parent.childElementCount===1&&
          parent.matches('.h-4.box-content,[class~="py-[18px]"],[data-testid="chat-setting-row"]');
        mark(wrap?parent:el,'hotkey');
      }
    }
    const pageType=(p=cleanPath())=>isWorkDetail(p)?'detail':({'/':'home','/characters':'characters','/my-page':'my','/kuji':'kuji','/kuji/storage':'kuji','/kuji/epic':'kuji'}[p]||
      (/^\/stories\/[^/]+\/episodes(?:\/[^/]+)?$/.test(p)?'story':/^\/characters\/[^/]+\/chats(?:\/[^/]+)?$/.test(p)?'character':''));
    const asCharacter=()=>['characters','character'].includes(screenName);
    const motionOK=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;
    const M='button:is([aria-label="사이드 패널 열기"],[aria-label="사이드 패널 닫기"])';
    const A='[data-cm-ui]';
    const outside='#crack-longterm-ooc-inserter-panel,#crack-wiki-index-menu,#c4-userscript,#crack-wiki-check,#summary-editor-modal-overlay,.crack-ext-ai-overlay,[data-message-group-id],[data-search-message-id]';
    const panels='[role="dialog"],[data-vaul-drawer],[data-radix-popper-content-wrapper]';
    const pageOverlays='[role="alertdialog"],[role="dialog"],[role="menu"],[data-vaul-drawer]';
    const uiFlags = [];
    let main,root,globalBar,menu,screenName='',lastPath='',list,room,chatHead,side,sideBtn,scroller,bar,arrow;
    let frameId=0,soon=0,scanAfter=0,observer,style,queuedList=0,lastWrite=0;
    let keyboard=false,lastMode='home',backLock=0;
    const tabs=new Map(), layers=new Map(), backs=[], closePending=new WeakSet();
    let stackTick=0,lastTouch=null;
    function mark(el,name,v=''){
      if(!el)return;
      if(!el.hasAttribute('data-cm-'+name)){
        if(uiFlags.length>=180)for(let i=uiFlags.length-1;i>=0;i--)if(!uiFlags[i][0].isConnected)uiFlags.splice(i,1);
        uiFlags.push([el,name]);
      }
      tag(el,name,v);
    }
    const appMode=k=>k==='characters'?'characters':'home';
    function pathTo(p){
      const area=main?.parentElement?.parentElement;
      const target=area&&all('a[href="'+p+'"]',area).find(a=>!a.closest(A)&&!a.closest('main')&&!a.hasAttribute('download'));
      if(target)target.click();else location.assign(p);
    }
    function keepTab(){
      if(!screenName||!main)return;
      const scroll=$('#story-home-scroll,#my-page,#kuji-scroll,[id*="home-scroll"],.overflow-y-auto.scrollbar',main);
      if(scroll)tabs.set(location.pathname+location.search,scroll.scrollTop);
    }
    function restoreTab(){
      const url=location.pathname+location.search,y=tabs.get(url);
      if(!y)return;
      const start=performance.now(),touch=lastWrite;
      const check=()=>{
        if(url!==location.pathname+location.search||start+1250<performance.now()||touch!==lastWrite)return;
        const sc=$('#story-home-scroll,#my-page,#kuji-scroll,[id*="home-scroll"],.overflow-y-auto.scrollbar',main);
        if(sc&&sc.scrollHeight>sc.clientHeight+y-2){if(sc.scrollTop<2)sc.scrollTop=y}
        else setTimeout(check,140);
      };
      setTimeout(check,80);
    }
    // 채팅 목록은 웹의 홈 메뉴 안에 있다. 실제 목적지가 뜰 때까지 중간 홈만 가린다.
    const listIntent='crack-mirror.next-tab.1';
    const nativeList='[style*="--lnb-top-offset"],.bg-sidebar[class*="slide-in-from-left"],[role=dialog].bg-sidebar';
    let transit=null,deadline=0,retry=0;
    function finishTransit(){
      if(!transit)return;
      clearTimeout(deadline);clearTimeout(retry);retry=0;
      if(transit.chat)try{sessionStorage.removeItem(listIntent)}catch{}
      transit=null;queuedList=0;leavingRoom=false;
      tag(doc.documentElement,'transfer',false);
    }
    function coverHome(){
      if(!transit)return;
      if(!doc.documentElement){
        const wait=new MutationObserver(()=>{if(doc.documentElement){wait.disconnect();coverHome()}});
        wait.observe(doc,{childList:true});
        return;
      }
      if(!style?.isConnected){
        style=node('style');style.id='crack-mirror-layout';style.textContent=CSS;
        (doc.head||doc.documentElement).append(style);
      }
      tag(doc.documentElement,'transfer',transit.chat?'chat':'page');
    }
    function beginTransit(p,chat=false){
      finishTransit();
      transit={p,chat,nextTry:0};
      if(chat)try{sessionStorage.setItem(listIntent,JSON.stringify([p,Date.now()]))}catch{}
      coverHome();
      // 사이트가 응답하지 않거나 메뉴 구조가 달라져도 화면을 계속 가리지 않는다.
      deadline=setTimeout(finishTransit,chat?6000:4000);
    }
    // 닫힌 채 남은 포털이나 데스크톱 메뉴가 모바일 메뉴 열기를 막지 않도록 한다.
    function listHost(){
      return all(nativeList).find(e=>
        !e.closest('[data-state="closed"],[hidden],[aria-hidden="true"]')&&e.getClientRects().length&&
        e.querySelector('a[href="/characters"]')&&e.querySelector('a[href="/my-page"]')&&
        e.querySelector('[class~="md:hidden"]'));
    }
    function readIntent(){
      if(!transit?.chat||transit.p!==cleanPath()||list||!shown)return;
      const now=performance.now();
      queuedList=now+1000;
      // 메뉴가 렌더링된 뒤에도 React가 버튼에 이벤트를 연결하는 데 시간이 걸릴 수 있다.
      if(now>=transit.nextTry&&menu?.isConnected&&!menu.disabled&&
        menu.getAttribute('aria-expanded')!=='true'&&!listHost()){
        transit.nextTry=now+480;
        recordTouch('list');menu.click();
      }
      if(!retry)retry=setTimeout(()=>{retry=0;request()},165);
    }
    function listOnNext(k){
      const p=k==='characters'?'/characters':'/';
      beginTransit(p,true);
      if(p===cleanPath()){readIntent();request();return}
      keepTab();pathTo(p);
    }
    function checkTabs(){
      if(!transit||transit.p!==cleanPath())return;
      if(transit.chat){
        if(list?.isConnected)finishTransit();
        return;
      }
      if(routeChat()?room:!$('#story-home-scroll,[id*="home-scroll"]',main))finishTransit();
    }
    // 새 문서의 첫 페인트 전에도 보호한다. 뒤로 가기 캐시에는 임시 표시를 남기지 않는다.
    try{
      const [p,t]=JSON.parse(sessionStorage.getItem(listIntent)||'[]');
      if(p===cleanPath()&&['/','/characters'].includes(p)&&innerWidth<768&&Date.now()>=t&&Date.now()-t<12000)
        beginTransit(p,true);
    }catch{}
    window.addEventListener('pageshow',e=>{if(e.persisted){leavingRoom=false;finishTransit()}});
    window.addEventListener('resize',()=>{if(innerWidth>=768)finishTransit()});
    function navigate(k,p,fromList=false){
      if(k==='list'){
        if(!list)listOnNext(lastMode);
        return;
      }
      keepTab();
      if((k==='my'||k==='kuji')&&p!==cleanPath()||list&&fromList&&k==='type')beginTransit(p);
      const run=()=>{
        if(fromList && k==='type'){listOnNext(p==='/characters'?'characters':'home');return}
        if(p===cleanPath()){const sc=$('#story-home-scroll,#kuji-scroll,#my-page',main);if(sc)sc.scrollTop=0;return}
        pathTo(p);
      };
      if(list)closeAndThen(list,run);else run();
    }
    function nav(current){
      const n=node('nav','nav');
      n.setAttribute('aria-label','크랙 하단 메뉴');
      for(const [k,label,img,p] of [['home','홈','home',lastMode==='characters'?'/characters':'/'],['list','채팅','chat',''],['kuji','쿠지','kuji','/kuji'],['my','MY','my','/my-page']]){
        const el=action(label,()=>navigate(k,p),p,img,label);
        if(current===k)el.setAttribute('aria-current','page');
        n.append(el);
      }
      return n;
    }
    function topNav(k,asList=false){
      const n=node('div','top');
      if(asList||k==='my'||k==='kuji')n.className='cm-right';
      const entries=k==='kuji'?[['쿠지판','/kuji'],['보관함','/kuji/storage'],['에픽 교환','/kuji/epic']]:
        k==='my'?[['MY','/my-page']]:[['스토리','/'],['캐릭터','/characters']];
      for(const [label,p] of entries){
        const current=asList?p===(asCharacter()?'/characters':'/'):cleanPath()===p;
        const el=action(label,()=>{if(!current)navigate('type',p,asList)},p,'',label);
        if(current)el.setAttribute('aria-current','page');
        n.append(el);
      }
      if(asList||k==='my'){
        const url=asList?'/setting/chat':'/setting';
        const b=action('설정',()=>navigate('settings',url),url,asList?'':'gear',asList?'설정':'');
        b.className='cm-gear'+(asList?' cm-caption':'');n.append(b);
      }else if(k!=='kuji'){
        for(const [text,url,ico] of [['크래커','/cracker','cracker'],['알림센터','/notifications','bell']])
          n.append(action(text,()=>navigate(ico,url),url,ico));
        n.querySelector('[data-cm-icon=cracker]').after(viewButton());
      }
      return n;
    }
    // 웹이 자체 이동 기록을 만들지 않은 경우에만 같은 주소에 한 단계 표시한다.
    const stateId=()=>H.state?.[key]||'';
    const nonce=Date.now().toString(36)+'-';
    const top=()=>backs[backs.length-1];
    function recordTouch(kind){
      lastTouch={kind,url:location.href,len:H.length,state:stateId(),before:H.state,at:performance.now()};
    }
    function protect(item,reason){
      if(!item||backs.some(x=>x.item===item)||backLock)return;
      const s=H.state;
      if(s!=null && (typeof s!=='object'||Array.isArray(s)))return;
      if(reason && (!lastTouch||lastTouch.kind!==reason||performance.now()-lastTouch.at>3000||
        lastTouch.url!==location.href||lastTouch.len!==H.length||lastTouch.state!==stateId()||
        lastTouch.before?.key!==s?.key))return;
      if(reason)lastTouch=null;
      const id=nonce+(++stackTick);
      const rec={item,url:location.href,id,prev:stateId(),release:null};
      try{H.pushState({...s,[key]:id},'',rec.url);backs.push(rec);lastSeen=id;return rec}catch{}
    }
    const isOpen=item=>!!item?.isConnected && (item===toolView?.page?true:item===side?item.closest('[data-cm-open]')!=null:
      item.getAttribute('data-state')!=='closed'&&(item===homeSearch||item===list||layers.has(item)));
    function prune(){
      if(backLock)return;
      const r=top();if(!r||isOpen(r.item))return;
      if(stateId()!==r.id||r.url!==location.href||r.navigating){backs.pop();r.release?.();return}
      backLock=setTimeout(()=>{
        backLock=0;
        if(top()===r){backs.pop();r.release?.()}
        request();
      },700);
      H.back();
    }
    function foreignDialog(){
      return all(pageOverlays).some(o=>o.isConnected&&o.getAttribute('data-state')!=='closed'&&o.getAttribute('aria-hidden')!=='true'&&
        !o.closest('[data-cm-layer],[data-cm-list]')&&!o.contains(list)&&!o.closest('[data-message-group-id]')&&o.getClientRects().length);
    }
    function escapeKey(host){
      const at=(host?.contains(doc.activeElement)?doc.activeElement:host)||doc;
      at.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true,composed:true}));
    }
    function dismiss(el){
      if(!el?.isConnected||closePending.has(el))return;
      if(el===toolView?.page){closeTool();return}
      if(el===homeSearch){
        closeHomeSearch(el);
      }else if(el===side){
        if(sideBtn?.getAttribute('aria-label')==='사이드 패널 닫기')sideBtn.click();
      }else if(el===list){
        const c=$('button[aria-label="메뉴 닫기"]');
        if(c)c.click();else escapeKey(el);
      }else if(layers.has(el)){
        const c=$('[data-cm-close],button[aria-label="닫기"]',el);
        if(c)c.click();else escapeKey(el);
      }
      request();
    }
    function closeAndThen(el,fn){
      const r=top();
      if(r&&r.item===el&&stateId()===r.id){
        r.release=fn;dismiss(el);
        setTimeout(()=>{if(r.release && top()===r && isOpen(el)){r.release=null}},850);
      }else {dismiss(el);setTimeout(fn,50)}
    }
    // 모바일 홈의 돋보기는 주소를 바꾸지 않고 입력줄과 추천 목록을 따로 연다.
    // 같은 헤더의 숨겨진 PC 입력란이나 대화방 검색에는 개입하지 않는다.
    const searchLauncher='[data-cm-mast] > :last-child:not([data-cm-ui]) > button:first-of-type';
    const homePath=p=>p==='/'||p==='/characters';
    let homeSearch=null,searchEntry=null,fromResults=false;
    function closeHomeSearch(row){
      if(!row?.isConnected||closePending.has(row))return;
      const button=$(':scope > button:first-child',row);
      if(!button)return;
      closePending.add(row);
      // 사이트의 닫기 버튼을 통해 검색 모드와 다음 번 추천 목록까지 함께 초기화한다.
      button.click();
      setTimeout(()=>closePending.delete(row),300);
    }
    function syncHomeSearch(){
      const slot=$(searchLauncher,root)?.parentElement;
      const field=$('input[placeholder*="검색어를 입력"]',slot);
      const row=branch(slot,field);
      const next=row&&$(':scope > button:first-child',row)?row:null;
      if(homeSearch!==next){
        tag(homeSearch,'searchbar',false);
        homeSearch=next;
      }
      if(!homeSearch)return;
      tag(homeSearch,'searchbar');tag(root,'foldtop',false);
      // 결과와 홈이 같은 헤더를 재사용할 때 추천 목록 없이 검색줄만 남을 수 있다.
      if(fromResults){closeHomeSearch(homeSearch);return}
      if(lastTouch?.kind==='homeSearch'){
        const rec=protect(homeSearch,'homeSearch');
        if(rec)searchEntry={id:rec.id,url:rec.url};
      }
    }
    // 방마다 한 단계만 추가한다. 설정과 도구는 기존 기록을 그 위에 쌓는다.
    const roomKey='__cmRoomBack1';
    let roomEntry=null,leavingRoom=false;
    // Firefox 첫 문서에서 pageshow 전에 추가한 기록은 기기 뒤로 가기에서 빠질 수 있다.
    let shown=doc.readyState==='complete';
    function allowBack(){if(!shown){shown=true;request()}}

    window.addEventListener('pageshow',()=>setTimeout(allowBack,125),{once:true});
    window.addEventListener('pointerdown',allowBack,{capture:true,once:true,passive:true});
    // 느린 외부 리소스 때문에 목록까지 기다리는 시간을 제한한다.
    setTimeout(allowBack,1100);
    function armRoomBack(){
      if(!shown)return;
      const url=location.href,s=H.state;
      if(leavingRoom||roomEntry?.url===url||top()||backLock||opened||toolView||layers.size)return;
      if(s!=null&&(typeof s!=='object'||Array.isArray(s)))return;
      if(foreignDialog())return;
      try{
        if(s?.[roomKey]!==url)H.pushState({...s,[roomKey]:url},'',url);
        roomEntry={url,prevKey:s?.key};
      }catch{}
    }
    function returnToList(){
      if(leavingRoom||!routeChat()||lastPath!==cleanPath())return;
      const from=location.href,p=asCharacter()?'/characters':'/';
      beginTransit(p,true);leavingRoom=true;
      // 방 주소를 대체해 목록을 닫은 뒤 같은 방이 다시 열리지 않게 한다.
      const fallback=()=>{
        if(leavingRoom&&from===location.href&&transit?.chat)location.replace(p);
      };
      // Firefox가 popstate의 기록 이동을 마친 다음에만 현재 주소를 교체한다.
      setTimeout(()=>{
        if(!leavingRoom||from!==location.href||!transit?.chat)return;
        try{
          const router=window.next?.router;
          if(typeof router?.replace!=='function'){fallback();return}
          const task=router.replace(p);
          Promise.resolve(task).then(ok=>{if(ok===false)fallback();else request()},fallback);
          setTimeout(fallback,2600);
        }catch{fallback()}
      },40);
    }
    function roomBack(){
      if(leavingRoom)return;
      const entry=roomEntry;
      if(!entry||entry.url!==location.href||H.state?.[roomKey]!==entry.url||top()){
        returnToList();return;
      }
      // 상단 화살표와 기기 뒤로 가기가 같은 기록을 사용한다.
      H.back();
      setTimeout(()=>{if(roomEntry===entry&&location.href===entry.url)returnToList()},700);
    }
    window.addEventListener('popstate',e=>{
      const path=cleanPath(),r=top();
      if(lastPath==='/search'&&homePath(path))fromResults=true;
      // 검색 결과가 추가되면 홈과 결과 사이에 검색창 전용 기록이 남는다.
      // Next가 replaceState로 표시를 지우기 전에 그 한 단계만 건너뛴다.
      // 실제 홈 기록의 popstate는 그대로 전달해 라우터가 화면을 복원한다.
      if(searchEntry&&e.state?.[key]===searchEntry.id&&location.href===searchEntry.url){
        // 결과가 렌더링되기 전에 바로 돌아온 경우에는 아직 이전 검색 기록이 맨 위에 있다.
        if(lastPath==='/search'||(r?.id===searchEntry.id&&!backLock)){
          e.stopImmediatePropagation();
          if(r?.id===searchEntry.id)backs.pop();
          fromResults=true;
          searchEntry.skipped=true;
          H.back();return;
        }
        if(searchEntry.skipped&&lastPath===path){
          e.stopImmediatePropagation();
          H.forward();return;
        }
      }
      if(!r&&roomEntry&&routeChat()&&!backLock&&!leavingRoom&&innerWidth<768){
        const entry=roomEntry;
        if(location.href===entry.url&&!e.state?.[roomKey]&&e.state?.key===entry.prevKey){
          roomEntry=null;
          if(!opened&&!toolView&&!layers.size&&!foreignDialog()){
            e.stopImmediatePropagation();returnToList();return;
          }
        }else if(cleanPath()===(asCharacter()?'/characters':'/')){
          // 브라우저가 중간 기록을 건너뛰면 원래 라우터가 이동을 마치도록 둔다.
          beginTransit(cleanPath(),true);
        }
      }
      if(!r||r.url!==location.href||r.prev!==(e.state?.[key]||'')){request();return}
      // 같은 URL의 자체 표시가 제거되었을 때만 Next의 실제 페이지 이동을 막는다.
      if(!backLock&&lastSeen!==r.id){request();return}
      e.stopImmediatePropagation();
      backs.pop();clearTimeout(backLock);backLock=0;lastSeen=stateId();
      if(r.id===searchEntry?.id)searchEntry=null;
      if(isOpen(r.item)){
        if(!foreignDialog())dismiss(r.item);
        setTimeout(()=>{if(isOpen(r.item)&&location.href===r.url&&!backLock)protect(r.item);request()},390);
      }
      if(r.release)setTimeout(r.release,1);
      setTimeout(prune,0);request();
    },true);
    let lastSeen=stateId();
    // 네이티브 상단바, 사이드바와 목록이 살아 있을 때에만 변경한다.
    function loadPage(next,k,p){
      tag(homeSearch,'searchbar',false);homeSearch=null;
      if(root){
        for(const [el,n] of uiFlags.splice(0))tag(el,n,false);
        for(const el of all('[data-cm-ui]',root))el.remove();
        followHome(null);tag(root,'wide',false);tag(root,'foldtop',false);
        root.style.removeProperty('--cm-live');
        root.style.removeProperty('--cm-inset');
      }
      if(list)removeList();
      if(room)clearRoom();
      for(const e of [...layers.keys()])releaseLayer(e);
      if(p!==lastPath){roomEntry=null;leavingRoom=false;backs.length=0;clearTimeout(backLock);backLock=0;lastTouch=null}
      screenName=k;lastPath=p;main=next;root=next?.parentElement;
      globalBar=menu=null;queuedList=0;
      if(!root||!k){keyboard=false;return}
      if(!['story','character'].includes(k))keyboard=false;
      mark(root,'root',k);
      if(k==='detail')return;
      if(['home','characters','story','character'].includes(k))lastMode=asCharacter()?'characters':'home';
      if(!['story','character'].includes(k)){
        mark(main,'screen');
        if(!$(':scope > [data-cm-ui=nav]',root))root.append(nav(appMode(k)===k?'home':k));
        restoreTab();
      }
      inset();
    }
    function chrome(){
      const g=main.previousElementSibling;
      if(!g||g===main||g.matches(A))return;
      const mast=$('.grid.grid-cols-3.items-center,[data-testid="site-header"]',g);
      if(!mast||!$('a[href="/"]',mast))return;
      globalBar=g;
      menu=$(':scope > .size-10 button, :scope > div:first-child button,button[aria-label="메뉴 열기"]',mast);
      if(['story','character'].includes(screenName)){
        if(room&&sideBtn)mark(g,'muted');
        return;
      }
      if(!menu)return;
      mark(g,'global');
      if(screenName==='kuji' && $('nav a[href="/kuji/storage"]',main)){
        const row=$('nav a[href="/kuji/storage"]',main).closest('nav');
        if($('a[href="/kuji/epic"]',row)){
          $(':scope > [data-cm-ui=top]',g)?.remove();
          mark(g,'muted');mark(row,'kujitabs');return;
        }
      }
      if(screenName==='kuji'||screenName==='my'){
        if(!$(':scope > [data-cm-ui=top]',g))g.append(topNav(screenName));
        mark(branch(g,mast),'muted');
        if(screenName==='kuji'){
          const group=$('#kuji-scroll [role=tablist]',main);
          if(group&&/쿠지판/.test(group.textContent)&&/보관함/.test(group.textContent))mark(group,'muted');
        }
        return;
      }
      mark(mast,'mast');
      if(!$(':scope > [data-cm-ui=top]',mast)){
        const logo=branch(mast,$('a[href="/"]',mast)),launch=branch(mast,menu);
        if(logo&&launch&&logo!==launch){
          mark(logo,'muted');mark(launch,'muted');
          mast.insertBefore(topNav(screenName),logo);
        }
      }
    }
    function homeContent(){
      if(screenName==='my'){
        const box=$('#my-page',main);
        if(!box||$('[data-cm-ui=works],a[href="/my"]',box))return;
        const title=all('span,p,h2,h3,div',box).find(n=>!n.childElementCount&&n.textContent.trim()==='활동');
        if(title&&!title.closest('a,button')){
          const work=action('내 작품',()=>navigate('works','/my'),'/my','book','내 작품','works');
          work.append(icon('next',17));title.after(work);
        }
        return;
      }
      if(!['home','characters','kuji'].includes(screenName))return;
      const kuji=screenName==='kuji';
      const q=kuji?'#kuji-scroll .grid.grid-cols-2':'.grid.gap-x-2.gap-y-10,.grid.grid-cols-3,.grid[class*="grid-cols-3"]';
      for(const box of all(q,main)){
        if(box.closest('nav,[role=tablist],'+panels)||box.hasAttribute('data-cm-grid'))continue;
        if(!kuji&&!$('a[href*="/detail/"],a[href*="/characters/"],a[href*="/stories/"],img[class*="object-cover"]',box))continue;
        mark(box,'grid',kuji?'kuji':'home');
      }
    }
    function removeList(){
      if(!list)return;
      if(list.isConnected){
        all(':scope > [data-cm-ui]',list).forEach(n=>n.remove());
        tag(list,'list',false);
        tag($('[data-cm-listitems]',list),'listitems',false);
        tag($('[data-cm-muted]',list),'muted',false);
      }
      tag(list.closest('[data-cm-pop]'),'pop',false);list=null;
    }
    function sidebar(){
      if(list&&(!list.isConnected||list.dataset.state==='closed'))removeList();
      if(list||queuedList<performance.now())return;
      const host=listHost();
      if(!host)return;
      const links=$('a[href="/characters"]',host)?.parentElement;
      const block=links?.closest('[class~="md:hidden"]');
      const groups=$('.sticky.min-h-full,.sticky.top-0,[role=tablist]',host);
      if(!block||block===host||!groups||block.contains(groups))return;
      list=host;queuedList=0;
      tag(block,'muted');tag(groups,'listitems');
      const pop=host.closest('[data-radix-popper-content-wrapper]');
      if(pop&&pop!==host)tag(pop,'pop');
      tag(host,'list');
      host.prepend(topNav(screenName,true));host.append(nav('list'));
      protect(host,'list');
      const sc=$('.overflow-y-auto.scrollbar',list);
      if(sc){
        const id='rooms-'+screenName;
        const restore=()=>{if(list===host&&sc.isConnected&&sc.scrollTop<2)sc.scrollTop=tabs.get(id)||0};
        setTimeout(restore,60);setTimeout(restore,400);
        sc.addEventListener('scroll',()=>{if(list===host)tabs.set(id,sc.scrollTop)},{passive:true});
      }
    }
    let reading=0,acc=0,prevY=0,opened=false,folded=false;
    let resizeInput;
    const routeChat=()=>screenName==='story'||screenName==='character';
    const movingKey=()=>keyboard||!!(bar&&bar.contains(doc.activeElement)&&doc.activeElement.matches(edit));
    function fold(hide){
      if(!room)return;
      folded=hide;tag(room,'fold',hide?'':false);
    }
    function trackScroll(){
      if(!scroller)return;
      const y=scroller.scrollTop,d=y-prevY;prevY=y;
      const end=scroller.scrollHeight-scroller.clientHeight;
      if(end<2||y<=1||y>=end-1){fold(false);acc=0;return}
      if(performance.now()>reading||!d||movingKey()||opened||layers.size||doc.hidden)return;
      if(Math.abs(d)>Math.max(scroller.clientHeight,400)){acc=0;return}
      acc=Math.sign(acc)===Math.sign(d)?acc+d:d;
      if(Math.abs(acc)>=57){fold(acc>0);acc=0}
    }
    // 보조 스크립트의 버튼은 원래 자리에 둔다. 채팅방 설정은 해당 방에서
    // 실행 중인 도구의 실제 열기/닫기 버튼만 호출한다.
    const plugDefs={
      wiki:{label:'Crack Wiki Index',source:'crack-wiki-index-menu',host:'crack-wiki-check',symbol:'book'},
      c4:{label:'arChiving Cabinet',source:'c4-save-sidebar-menu',host:'c4-userscript'}
    };
    let toolView=null;
    const getSource=k=>doc.getElementById(plugDefs[k].source);
    const getToolHost=k=>doc.getElementById(plugDefs[k].host);
    function toolVisible(k){
      const control=getSource(k);
      if(control)return control.getAttribute('aria-expanded')==='true';
      const aside=k==='wiki'&&getToolHost(k)?.shadowRoot?.querySelector('aside');
      return !!aside&&!aside.hidden;
    }
    function syncToolColors(){
      if(!toolView)return;
      const {page,host}=toolView;
      const palette=getComputedStyle(host);
      css(page,'--cm-paper',palette.getPropertyValue('--paper').trim()||'#171717');
      css(page,'--cm-ink',palette.getPropertyValue('--ink').trim()||'#eee');
    }
    function unlinkTool(){
      if(!toolView)return;
      const {page,launcher,host,observer,styles}=toolView;
      toolView=null;observer.disconnect();
      tag(host,'toolpanel',false);
      styles?.remove();page.remove();
      if(opened&&launcher?.isConnected)launcher.focus({preventScroll:true});
      request();
    }
    function closeTool(){
      if(!toolView)return;
      const {kind,host}=toolView;
      if(toolVisible(kind)){
        if(kind==='c4')host.shadowRoot?.getElementById('dismiss')?.click();
        else if(getSource(kind))getSource(kind).click();
        else if(kind==='wiki')host.shadowRoot?.getElementById('close')?.click();
      }
      if(!toolVisible(kind))unlinkTool();
    }
    function attachTool(kind,launcher){
      const host=getToolHost(kind);
      if(!opened||!side?.isConnected||toolView||!host||!toolVisible(kind))return;
      const page=node('div','toolpage');
      tag(page,'extension',kind);
      const back=action('채팅방 설정으로 돌아가기',closeTool,'','back','채팅방 설정','toolback');
      page.append(back);
      // Wiki Index의 모바일 패널은 94dvh이다.
      // 남는 6dvh에 돌아가기 줄을 붙여 원래 패널과 합쳐 한 화면으로 만든다.
      if(kind==='c4')page.style.zIndex='2147483599';
      const observer=new MutationObserver(()=>{
        if(toolView?.page!==page)return;
        if(!toolVisible(kind)){unlinkTool();return}
        syncToolColors();
      });
      tag(host,'toolpanel',kind);
      observer.observe(host,{attributes:true,attributeFilter:['style','data-tone']});
      const source=getSource(kind);
      if(source)observer.observe(source,{attributes:true,attributeFilter:['aria-expanded']});
      const aside=kind==='wiki'&&host.shadowRoot?.querySelector('aside');
      if(aside)observer.observe(aside,{attributes:true,attributeFilter:['hidden']});
      let styles;
      if(kind==='c4'&&host.shadowRoot){
        styles=doc.createElement('style');
        styles.textContent=':host([data-cm-toolpanel]) #backdrop .dialog{width:100%!important;max-width:none!important;height:100%!important;max-height:100%!important;border-radius:0!important;margin:0!important}';
        host.shadowRoot.append(styles);
      }
      toolView={page,kind,launcher,host,observer,styles};
      syncToolColors();
      doc.body.append(page);protect(page,'extension');request();
    }
    function openTool(kind,b){
      if(!opened||toolView||!getToolHost(kind))return;
      const target=getSource(kind);
      recordTouch('extension');
      if(!toolVisible(kind)){
        if(target)target.click();
        else if(kind==='wiki')window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyL',key:'L',altKey:true,shiftKey:true,cancelable:true}));
      }
      attachTool(kind,b);
    }
    function updateToolRows(group){
      if(toolView&&(!opened||!toolView.host.isConnected||!toolVisible(toolView.kind)))unlinkTool();
      if(!group||!opened)return;
      const findRow=pattern=>all('button,[role=button],.cursor-pointer',group).find(n=>
        !n.closest(A+','+outside)&&pattern.test((n.textContent||'').replace(/\s/g,'')));
      const target=findRow(/^요약메모리/)||findRow(/^유저노트/)||findRow(/^대화프로필/);
      const row=target?.closest('[class~="px-2.5"],[data-testid="chat-setting-row"]')||target;
      const parent=row&&row!==group&&group.contains(row)?row.parentElement:group;
      const c4=getToolHost('c4');
      // C4는 숨긴 단축키의 바깥 여백을 설치 위치로 찾는다. 원래 단축키 자체는 표시하지 않는다.
      const shell=$('[data-cm-hotkey][class~="px-2.5"]',group);
      if(shell?.firstElementChild)tag(shell,'mountpoint',c4?'':false);
      const enabled=[];
      if(screenName==='story'&&getToolHost('wiki')&&
        (getSource('wiki')||/^\/stories\/[a-f0-9]{24}\/episodes(?:\/[^/]+)?$/i.test(cleanPath())))enabled.push('wiki');
      let box=$('[data-cm-ui=tools]',group);
      if(!enabled.length){box?.remove();return}
      if(!box){box=node('div','tools');box.setAttribute('role','group');box.setAttribute('aria-label','크랙 확장 프로그램')}
      if(parent!==box.parentElement||row?.parentElement===parent&&row.nextElementSibling!==box){
        if(row&&row.parentElement===parent)row.after(box);else parent.append(box);
      }
      const signature=enabled.join('-');
      if(box.dataset.order!==signature){
        box.dataset.order=signature;
        box.replaceChildren(...enabled.map(kind=>{
          const def=plugDefs[kind];
          const b=action(def.label,()=>openTool(kind,b),'',def.symbol,def.label);
          tag(b,'extension',kind);b.setAttribute('aria-haspopup','dialog');
          b.setAttribute('aria-controls',def.host);
          b.append(node('span','toolstate'),icon('next',16));
          return b;
        }));
      }
      for(const b of box.children){
        const k=b.dataset.cmExtension,src=getSource(k);
        const next=$('[data-badge]',src)?.textContent||'';
        const label=$('[data-cm-ui=toolstate]',b);
        if(label.textContent!==next)label.textContent=next;
        const expanded=String(toolVisible(k));
        if(b.getAttribute('aria-expanded')!==expanded)b.setAttribute('aria-expanded',expanded);
      }
    }
    // 그림 파일을 바꾸거나 복제하지 않는다. 원래 확대 버튼과 이미지 선택 메뉴도 유지한다.
    let stopPhotos;
    function photoFrame(img){
      if(img.closest('header,nav,aside,figure[role=group],table,pre,code,[role=dialog],[role=menu],[contenteditable=true],.wrtn-markdown-blocked-image,.wrtn-markdown-blocked-link,[hidden],[data-cm-ui]'))return;
      const parent=img.parentElement;
      if(!parent)return;
      // 크랙이 마크다운의 이미지에 붙이는 전용 블록. 응답 작성 중에는 메시지 ID가 없을 수 있다.
      if(parent.matches('span.w-full.block')&&img.matches('img.cursor-pointer.block:is(.w-full,.max-w-full)'))return [parent,'markdown'];
      if(parent.matches('button.w-full.relative.rounded-xl')&&
        (img.style.aspectRatio||img.classList.contains('rounded-xl')))return [parent,'story'];
      const btn=parent.parentElement;
      if(parent.matches('div.relative')&&btn?.matches('button.rounded-2xl.relative.overflow-hidden')&&
        btn.parentElement?.matches('.w-full.overflow-hidden.flex-col')&&img.style.aspectRatio)return [btn.parentElement,'character'];
      // 링크로 감싼 그림 및 구 버전의 단독 마크다운 그림. 아바타, 스티커, 썸네일은 제외한다.
      if(img.closest('.wrtn-markdown,.markdown-body')&&parent.matches('p,a,.wrtn-markdown,.markdown-body')&&
        !img.closest('button,[role=button],.rounded-full,[data-search-ignore]')&&
        !img.matches('[width],[height],.object-cover,[class*="size-"],[class*="w-"]:not(.w-full,.max-w-full)')&&
        (!img.style.width||img.style.width==='100%')&&!img.style.height&&
        (img.classList.contains('w-full')||parent.childElementCount===1&&!parent.textContent.trim()))return [img,'single'];
    }
    function watchPhotos(view){
      // 스토리는 방을 다시 열지 않고도 소설형과 채팅형 사이를 전환할 수 있다.
      const character=asCharacter();
      const bubble=[
        '.break-all[class*="rounded-[4px_20px_"]','.break-all[class*="rounded-[20px_20px_4px_"]',
        '.break-all[class*="rounded-[0px_10px_"]','.p-4.bg-surface_tertiary',
        '.flex-col-reverse.w-full.gap-0'
      ].join(',');
      const layout=frame=>character?'character':frame.closest(bubble)?'bubble':'full';
      const pictures=new Map(), rows=new Map(), pending=new Set();
      let raf=0;
      // 단일 화면에서 여러 그림을 정렬할 때 레이아웃 읽기와 쓰기를 분리한다.
      function fit(){
        raf=0;
        if(!view.isConnected||!view.clientWidth)return;
        const left=view.getBoundingClientRect().left+view.clientLeft-view.scrollLeft;
        const edits=[];
        for(const frame of pending){
          if(!frame.isConnected)continue;
          const box=frame.getBoundingClientRect();
          if(!box.width)continue;
          const old=parseFloat(frame.style.getPropertyValue('--cm-offset'))||0;
          const dx=left-box.left;
          if(Math.abs(dx)>.05)edits.push([frame,old+dx]);
        }
        pending.clear();
        for(const [frame,x] of edits)css(frame,'--cm-offset',x+'px');
      }
      function queue(frame){
        if(frame.dataset.cmFit!=='full')return;
        pending.add(frame);
        if(!raf)raf=requestAnimationFrame(fit);
      }
      function sizeView(){
        if(!view.clientWidth)return;
        css(view,'--cm-photo-width',view.clientWidth+'px');
        for(const {frame} of pictures.values())queue(frame);
      }
      const sizes=new ResizeObserver(changes=>{
        for(const {target} of changes){
          if(target===view)sizeView();
          else rows.get(target)?.forEach(queue);
        }
      });
      function remove(img){
        const p=pictures.get(img);if(!p)return;
        const {frame,row}=p;
        pictures.delete(img);pending.delete(frame);
        tag(img,'art',false);tag(frame,'photo',false);tag(frame,'fit',false);frame.style.removeProperty('--cm-offset');
        const frames=rows.get(row);frames.delete(frame);
        if(!frames.size){rows.delete(row);if(row!==view)sizes.unobserve(row)}
      }
      function add(img){
        if(!view.contains(img))return;
        const candidate=photoFrame(img),prev=pictures.get(img);
        // 인라인 링크에는 크기 변경 알림이 오지 않는다. 링크를 감싼 문단을 관찰한다.
        let row=candidate?.[0]?.parentElement;
        while(row?.matches('a,em,strong,span:not(.block)')&&row.parentElement)row=row.parentElement;
        const fitMode=candidate&&layout(candidate[0]);
        if(prev&&prev.frame===candidate?.[0]&&prev.row===row&&prev.kind===candidate[1]&&prev.fitMode===fitMode){
          queue(prev.frame);return;
        }
        if(prev)remove(img);
        if(!candidate||!row)return;
        const [frame,kind]=candidate;
        tag(frame,'photo',kind);tag(frame,'fit',fitMode);tag(img,'art');
        pictures.set(img,{frame,row,kind,fitMode});
        if(!rows.has(row)){rows.set(row,new Set());sizes.observe(row)}
        rows.get(row).add(frame);queue(frame);
      }
      function visit(node,fn){
        if(node.nodeType!==1)return;
        if(node.localName==='img')fn(node);
        else node.querySelectorAll('img').forEach(fn);
      }
      // 스트리밍 텍스트와 채팅 스크롤에는 반응하지 않는다. 새로 들어온 부분만 확인한다.
      const updates=new MutationObserver(changes=>{
        for(const change of changes){
          if(change.type==='attributes'){
            const t=change.target;
            if(t.localName==='img')add(t);
            else if(!character&&change.attributeName==='class'&&
              /flex-col-reverse|break-all|bg-surface_tertiary|rounded-xl|^w-full pt-5 block/.test((change.oldValue||'')+' '+t.className)){
              visit(t,add);
            }
            continue;
          }
          for(const node of change.removedNodes)visit(node,remove);
          for(const node of change.addedNodes)visit(node,add);
        }
      });
      const loaded=e=>{if(e.target.localName==='img')add(e.target)};
      sizeView();sizes.observe(view);visit(view,add);
      view.addEventListener('load',loaded,true);
      updates.observe(view,{childList:true,subtree:true,attributes:true,attributeOldValue:true,attributeFilter:['src','srcset','class']});
      return ()=>{
        updates.disconnect();sizes.disconnect();cancelAnimationFrame(raf);
        view.removeEventListener('load',loaded,true);
        for(const img of pictures.keys())remove(img);
        view.style.removeProperty('--cm-photo-width');
      };
    }
    function clearRoom(){
      stopPhotos?.();stopPhotos=null;
      unlinkTool();
      if(!room)return;
      scroller?.removeEventListener('scroll',trackScroll);
      if(resizeInput)resizeInput.disconnect();
      for(const n of all(A,room))n.remove();
      for(const [e,n] of uiFlags.filter(v=>room.contains(v[0])||v[0]===globalBar))tag(e,n,false);
      for(const n of ['open','key','fold'])tag(room,n,false);
      if(bar){tag(bar,'inline',false);tag(bar,'compact',false)}
      if(arrow)arrow.style.removeProperty('--cm-arrow');
      tag(scroller,'scroll',false);
      opened=folded=false;reading=acc=0;
      room=side=sideBtn=chatHead=scroller=arrow=bar=null;
    }
    function fixRoom(){
      const toggle=$(M,main);
      if(!toggle){if(room)clearRoom();return}
      const title=toggle.closest('.justify-between,[data-testid="chat-header"],header')||
        toggle.closest('[data-chat-room-header]')?.firstElementChild;
      const shell=toggle.closest('.isolate.h-full.overflow-hidden,[data-testid="chat-room"]')||main;
      const header=toggle.closest('[data-chat-room-header]')||title;
      if(!title||!header||!shell.contains(title)||title===shell)return;
      if(room&&(room!==shell||chatHead!==header||sideBtn!==toggle||!side?.isConnected))clearRoom();
      const settings=$('[class~="w-[260px]"].right-0.overflow-hidden,[data-testid="chat-settings-panel"]',shell);
      if(!settings||!settings.firstElementChild||settings.contains(toggle))return;
      if(!room){
        room=shell;side=settings;chatHead=header;sideBtn=toggle;
        mark(room,'room',screenName);mark(header,'header');mark(title,'title');mark(toggle,'menu');
        const lane=side.parentElement;
        if(lane.firstElementChild!==side&&!lane.firstElementChild.contains(toggle)&&
          !lane.firstElementChild.matches('.bg-bg_dimmed.transition-opacity'))mark(lane.firstElementChild,'slide');
        mark(side,'panel');
      }
      // 스토리·캐릭터의 오른쪽 설정 패널 바로 앞에 있는 전용 덮개만 대상으로 한다.
      const dim=side.previousElementSibling;
      if(dim?.matches('.bg-bg_dimmed.transition-opacity,[data-testid="chat-settings-backdrop"]'))mark(dim,'shade');
      if(!$(':scope > [data-cm-ui=back]',title)){
        title.prepend(action('채팅 목록으로',roomBack,'','back','','back'));
      }
      const body=side.firstElementChild;
      if(!$(':scope > [data-cm-ui=panelhead]',body)){
        const panelhead=node('div','panelhead');
        panelhead.append(action('채팅방 설정 닫기',()=>dismiss(side),'','back','','back'));
        const credit=action('크래커',()=>closeAndThen(side,()=>pathTo('/cracker')),'/cracker','cracker','크래커');
        panelhead.append(credit,viewButton());body.prepend(panelhead);
      }
      const group=$('.overflow-y-auto.scrollbar,[data-testid="chat-settings-list"]',body);
      syncRoomDetails(title,group);
      // 현재 방의 설정에서 웹이 이미 표시한 잔액만 읽고 값은 보관하지 않는다.
      if(group && toggle.getAttribute('aria-label')==='사이드 패널 닫기'){
        const balance=all('span,p',group).find(n=>n.textContent.trim()==='나의 크래커')?.nextElementSibling;
        const text=balance?.textContent?.trim().replace(/개$/,'').trim()||'';
        const badge=$('[data-cm-ui=panelhead] a',body);
        const valid=/^(?:[0-9]{1,3}(?:,[0-9]{3})*|[0-9]{1,12})$/.test(text);
        if(badge && badge.lastChild?.nodeType===3){
          const v=valid?text:'크래커';
          if(badge.lastChild.data!==v)badge.lastChild.data=v;
        }
        const first=$('button.ring-offset-sidebar.h-4',group);
        if(first?.parentElement?.previousElementSibling?.textContent.trim().replace(/\s/g,'')==='시작설정'){
          mark(first.parentElement,'startrow');
          mark(first.parentElement.previousElementSibling,'starting');
        }
      }
      if(group){
        mark(group,'group');
        if(!group.hasAttribute('data-cm-rows')||toggle.getAttribute('aria-label')==='사이드 패널 닫기'&&!opened){
          mark(group,'rows');
          for(const el of all('button,[role=button],.cursor-pointer',group)){
            if(el.closest(A+','+outside)||el.id&&/(^c4|wiki|remember|summary-editor)/i.test(el.id))continue;
            if(/^(플레이 가이드|대화 프로필|유저 ?노트|답변 길이 및 생각 조절|문체 변경|요약 메모리|미디어 자동 재생|상황 이미지 보기|글꼴|위키 대화 활용|유저 사칭 방지|기본 설정)/.test(el.textContent.trim()))mark(el,'row');
          }
        }
      }
      // 닫기 동작과 애니메이션 클래스의 변경 시점이 다르면 실제 메뉴 단추의 상태를 따른다.
      const open=toggle.getAttribute('aria-label')==='사이드 패널 닫기';
      if(open!==opened){
        opened=open;fold(false);reading=acc=0;tag(shell,'open',open?'':false);
        if(open)protect(settings,'settings');
      }
      updateToolRows(group);
      const page=$('.stick-to-bottom > div,[data-testid="chat-messages"]',shell)||history;
      if(page&&page!==scroller&&shell.contains(page)){
        scroller?.removeEventListener('scroll',trackScroll);tag(scroller,'scroll',false);
        stopPhotos?.();stopPhotos=watchPhotos(page);
        scroller=page;prevY=page.scrollTop;acc=reading=0;
        tag(page,'scroll');page.addEventListener('scroll',trackScroll,{passive:true});
      }
      const jump=$('[class~="bottom-[145px]"].absolute,[data-testid="scroll-to-bottom-group"]',shell);
      if(jump!==arrow){tag(arrow,'jump',false);arrow=jump;mark(arrow,'jump')}
      decorateInput();
    }
    function decorateInput(){
      const input=field?.isConnected&&room.contains(field)?field:$('.__chat_input_textarea,textarea[placeholder*="메시지 보내기"]',room);
      if(!input||input.closest(outside))return;
      const wrap=input.closest('.bg-bg-input-30,[data-testid="composer"],[data-testid="chat-input"]');
      if(!wrap||wrap.querySelector(messages))return;
      if(wrap!==bar){
        resizeInput?.disconnect();
        bar=wrap;mark(bar,'compose',screenName);
        resizeInput=new ResizeObserver(()=>{fitControls();position();schedule()});resizeInput.observe(bar);
      }
      const star=$('button[aria-label="상황 추가"]',bar);
      const tools=branch(bar,star||$('button[aria-label*="단축어"],button[aria-label*="추천 답변"],button[aria-label="편집 취소"],[data-testid="chat-input-actions"]',bar));
      const cell=branch(bar,input);
      const row=$('.flex.items-center.justify-between',tools)||tools?.firstElementChild;
      if(!row||tools===cell||!cell){tag(bar,'inline',false);return}
      mark(row,'actions');mark(tools,'tools');mark(cell,'inputcell');
      const rowBtns=all('button',row.lastElementChild);
      const modelBtn=rowBtns.find(n=>/채팅 모델 선택/.test(n.textContent)||n.getAttribute('aria-label')==='채팅 모델 선택'||
        (n.matches('.w-max,[aria-haspopup="dialog"],[role=combobox]') && $('.truncate',n) && (n.querySelector('img,svg')||/챗|채팅/.test(n.textContent))));
      if(modelBtn)mark(modelBtn,'modelbtn');
      if(asCharacter()){
        const outer=wrap.closest('.absolute.bottom-0.left-0');
        if(outer){
          mark(outer,'charbar');
          const pad=wrap.closest('[class~="max-w-[768px]"].pb-4');
          if(pad&&pad!==bar){mark(pad,'charpad');if(star)mark(star,'star')}
        }
        const send=rowBtns.find(b=>/^(메시지 보내기|전송|편집 완료)$/.test(b.getAttribute('aria-label')))||rowBtns.at(-1);
        if(send&&send!==modelBtn&&send.parentElement===row.lastElementChild&&!send.hasAttribute('aria-haspopup')&&
           (/^(메시지 보내기|전송|편집 완료)$/.test(send.getAttribute('aria-label'))||!send.id&&!send.textContent.trim()))mark(send,'send');
      }
      fitControls();
      position();
    }
    function fitControls(){
      if(!bar?.isConnected)return;
      const row=$('[data-cm-actions]',bar);if(!row||row.children.length!==2){tag(bar,'inline',false);return}
      const left=row.firstElementChild,right=row.lastElementChild;
      const w=bar.clientWidth;
      if(!w)return;
      const canInline=asCharacter()&&bar.children.length===2&&w>=290&&
        !!$('[data-cm-inputcell]',bar)&&!!bar.closest('[data-cm-charpad]')&&
        all('button',left).length<=3&&all('button',right).length<=2&&
        !$('button[aria-label="편집 취소"]',bar)&&!$('#summary-editor-btn,[id*="remember" i]',bar);
      tag(bar,'inline',canInline?'':false);
      let crowded=false;
      if(canInline&&$('[data-cm-inputcell]',bar).getBoundingClientRect().width<96)tag(bar,'inline',false);
      if(!bar.hasAttribute('data-cm-inline')){
        const required=all('button',row).reduce((sum,b)=>sum+(b.getClientRects().length?(b.hasAttribute('data-cm-modelbtn')?104:Math.max(b.offsetWidth,28))+6:0),0);
        crowded=required>w-22;
      }
      tag(bar,'compact',crowded?'':false);
    }
    function position(){
      if(!arrow?.isConnected||!bar?.isConnected||!arrow.offsetParent)return;
      const parent=arrow.offsetParent.getBoundingClientRect(),box=bar.getBoundingClientRect();
      if(!parent.height||!box.height)return;
      const n=Math.max(12,Math.min(parent.height-46,Math.round(parent.bottom-box.top+12)));
      css(arrow,'--cm-arrow',n+'px');
    }
    function edge(t,kb){
      const changed=keyboard!==!!kb;keyboard=!!kb;
      if(room){
        tag(room,'key',kb?'':false);
        if(kb){reading=acc=0;fold(false)}
        if(changed)request();
        position();
      }
    }
    function inset(){
      if(!root)return;
      fitView();
      const reserve=navSpace(keyboard,Math.min(innerHeight,(vv?.offsetTop||0)+(vv?.height||innerHeight)));
      css(root,'--cm-inset',reserve+'px');
      if(list)css(list,'--cm-inset',reserve+'px');
      const h=Math.round(Math.min(innerHeight,vv?.height||innerHeight));
      for(const [el,type] of layers){
        css(el,'--cm-inset',reserve+'px');
        css(el,'--cm-view',h+'px');
        if(type==='models')css(el,'--cm-sheet',Math.round(h*.8)+'px');
      }
    }
    function grip(el){
      if($('[data-vaul-handle],[data-cm-ui=grip]',el))return;
      const original=$(':scope > .flex.justify-center > .h-1.w-10.rounded-full',el);
      if(original){tag(original.parentElement,'handle');return}
      // Vaul이 이미 제스처를 처리하면 자체 드래그를 덧붙이지 않는다.
      const native=el.hasAttribute('data-vaul-drawer');
      let start,dy=0,time=0,suppress=0;
      const h=action('모델 목록 닫기',()=>{if(performance.now()>suppress)dismiss(el)},'','','','grip');
      el.prepend(h);
      if(native)return;
      const restore=()=>{
        tag(el,'drag',false);el.style.removeProperty('--cm-drag');
        if(motionOK()&&dy>0)el.animate([{transform:'translateY('+dy+'px)'},{transform:'none'}],{duration:170,easing:'ease-out'});
      };
      h.onpointerdown=e=>{start=e.clientY;dy=0;time=performance.now();h.setPointerCapture(e.pointerId)};
      h.onpointermove=e=>{
        if(start===undefined)return;
        dy=Math.max(0,e.clientY-start);
        if(dy>3){tag(el,'drag');css(el,'--cm-drag',dy+'px')}
      };
      h.onpointerup=e=>{
        if(start===undefined)return;
        start=undefined;
        if(dy<=3)return;
        suppress=performance.now()+400;
        if(dy>Math.min(95,el.offsetHeight*.18)||dy>25&&dy/(performance.now()-time)>.55){
          dismiss(el);setTimeout(()=>{if(el.isConnected)restore()},240);
        }else restore();
      };
      h.onpointercancel=()=>{start=undefined;restore()};
    }
    // 실제 사이드바에서 누른 항목과 그 직후 새로 열린 창을 연결한다.
    const sheetTargets='[role="dialog"],dialog[open],[aria-modal="true"],[data-vaul-drawer],[data-testid="model-sheet"],[data-radix-popper-content-wrapper] > [data-state="open"]';
    const prefLabels=new Map([['플레이가이드','guide'],['유저노트','note'],['답변길이및생각조절','length'],['문체변경','style'],['글꼴','font']]);
    const plainLabel=value=>(value||'').replace(/\s+/g,'');
    const notPref=/^(?:업데이트|새버전|버전정보|버전업데이트|v\.?\d|키보드단축키|크래커|나의크래커|로그인|회원가입|충전|결제|삭제|신고|차단|Crack|C4|RE[-_]?Member|리멤버|위키인덱스|arChiving)/i;
    const prefDetails=new WeakMap();
    let pendingPref=null;
    function prefOrigin(el,b){
      const trigger=el.closest('[data-cm-startrow],[data-cm-row],[role=button],button,.cursor-pointer')||b||el;
      if(!side?.contains(trigger)||trigger.closest(A+', [data-cm-extension], [data-cm-layer], [role=switch], input, a[href]')||
        trigger.querySelector('[role=switch],input[type=checkbox]')||trigger.matches(':disabled,[aria-disabled=true]'))return;
      const label=(trigger.textContent.trim()||trigger.getAttribute('aria-label')||'').trim();
      const name=plainLabel(label);
      if(!name||notPref.test(name)||/^(?:c4-|crack-wiki|summary-editor|remember-|crack-re-)/i.test(trigger.id))return;
      // 업데이트 정보 행은 글자 없이 현재 버전 번호나 아이콘만 표시될 수도 있다.
      for(let row=trigger;row&&row!==side&&!row.hasAttribute('data-cm-group');row=row.parentElement){
        if(/^업데이트정보/.test(plainLabel(row.previousElementSibling?.textContent)))return;
      }
      if(name.startsWith('대화프로필'))return recordTouch('profiles');
      if(name.startsWith('요약메모리'))return recordTouch('memory');
      if(el.closest('[data-cm-startrow]')||name==='시작설정'||name==='기본설정')return recordTouch('start');
      const kind=Array.from(prefLabels).find(([text])=>name.startsWith(text))?.[1];
      if(!kind&&(!trigger.matches('button,[role=button],.cursor-pointer,[data-cm-row]')||label.length>65))return;
      const seen=new WeakSet(all(sheetTargets).filter(x=>!x.hidden&&x.dataset.state!=='closed'&&x.getClientRects().length));
      recordTouch('preference');
      pendingPref={trigger,seen,kind,label,stamp:lastTouch};
    }
    function newPreference(el,title){
      const p=pendingPref;
      if(!p||lastTouch!==p.stamp||performance.now()-p.stamp.at>2500||location.href!==p.stamp.url||
        p.seen.has(el)||el.hidden||el.closest('[data-cm-extension],[role=alertdialog],[role=menu],[role=listbox],[aria-hidden=true]')||
        !el.getClientRects().length)return false;
      const name=plainLabel(title||el.getAttribute('aria-label'));
      if(notPref.test(name)||/^(?:계속하시겠|정말|구매|수정하시겠|나가시겠)/.test(name))return false;
      const kind=prefLabels.get(name);
      if(!kind&&!el.matches('dialog,[role=dialog],[aria-modal=true],[data-vaul-drawer]'))return false;
      if(!kind&&!p.kind&&!title&&!$('button[aria-label="닫기"]',el))return false;
      prefDetails.set(el,{kind:kind||p.kind||'other',label:p.label});
      pendingPref=null;
      return true;
    }
    function setupPreference(el){
      const info=prefDetails.get(el);if(!info)return;
      tag(el,'pref',info.kind);
      const title=$('h2,[role=heading],h1,h3',el);
      const group=title?.closest('[class~="group/dialogHeader"],[data-alignment],header')||title?.parentElement;
      const row=group&&group!==el&&el.contains(group)&&!group.querySelector('textarea,.overflow-y-auto')?group:null;
      const closeSelector='button[aria-label="닫기"],button[aria-label="Close" i],button[data-testid="close-dialog"]';
      const close=$(closeSelector,row)||$(closeSelector,el);
      if(row)tag(row,'heading');
      if(close)tag(close,'close');
      // 원래 닫기 단추의 미저장 확인 절차를 보존한다. 닫기 단추가 없을 때만 Escape를 보낸다.
      let head=$(':scope>[data-cm-ui=prefhead]',el);
      if(!title&&!head){head=node('div','prefhead');head.append(info.label);el.prepend(head)}
      if(title&&head){head.remove();head=null}
      const fallback=$('[data-cm-ui=prefback]',el);
      if(close&&fallback)fallback.remove();
      if(!close&&!fallback)(row||head||el).prepend(action('설정으로 돌아가기',()=>{
        if(typeof el.requestClose==='function'&&el.matches('dialog[open]'))el.requestClose();
        else escapeKey(el);
      },'','back','','prefback'));
      if(info.kind==='note'){
        const input=$('textarea',el),cell=input?.parentElement,box=cell?.parentElement;
        if(box&&box!==el&&el.contains(box)&&!box.contains(title)){
          tag(cell,'notecell');tag(box,'notebox');
        }
      }else if(info.kind!=='style'&&info.kind!=='other'){
        const body=$(':scope>.overflow-y-auto,:scope>.overflow-y-scroll,:scope>.overflow-auto',el);
        if(body)tag(body,'prefbody');
      }
    }
    function releaseLayer(el){
      if(prefDetails.has(el)){
        prefDetails.delete(el);tag(el,'pref',false);
        for(const n of ['prefbody','notecell','notebox'])for(const x of all('[data-cm-'+n+']',el))tag(x,n,false);
        for(const x of all('[data-cm-ui=prefhead],[data-cm-ui=prefback]',el))x.remove();
      }
      layers.delete(el);
      tag(el,'layer',false);
      for(const p of ['view','sheet','inset'])el.style.removeProperty('--cm-'+p);
      for(const n of ['close','heading','option','options','scrollmodel','tall','flex','choices','handle']){
        for(const x of all('[data-cm-'+n+']',el))tag(x,n,false);
      }
      $(':scope>[data-cm-ui=grip]',el)?.remove();
      const pop=el.closest('[data-cm-pop]');if(pop)tag(pop,'pop',false);
    }
    function initSheet(el,kind){
      if(!layers.has(el)){
        layers.set(el,kind);
        const pop=el.closest('[data-radix-popper-content-wrapper]');
        if(pop&&pop!==el)tag(pop,'pop','sheet');
        tag(el,'layer',kind);
        if(kind==='models')grip(el);
        protect(el,kind);
      }
      if(kind==='models'){
        const opts=all('button[aria-current]',el);
        for(const opt of opts){
          tag(opt,'option');
          if(opt.parentElement!==el&&opt.parentElement.children.length>1)tag(opt.parentElement,'options');
        }
        let scroll=opts[0]?.closest('.overflow-y-auto,.overflow-y-scroll,.overflow-auto,[data-testid="models-list"]');
        if(!scroll||!el.contains(scroll))scroll=opts[0]?.parentElement;
        if(scroll&&scroll!==el){
          tag(scroll,'scrollmodel');
          for(let box=scroll.parentElement;box&&box!==el;box=box.parentElement)tag(box,'flex');
        }
        return;
      }
      if(kind==='preference'){setupPreference(el);return}
      const heading=$('h2,[role=heading],h1,h3',el);
      const group=heading?.closest('[class~="group/dialogHeader"],[data-alignment]')||heading?.parentElement;
      const closer=(group&&group!==el?$('button[aria-label="닫기"],button.absolute.right-6',group):null)||$('button[aria-label="닫기"]',el);
      if(closer){
        tag(closer,'close');
        if(group&&group!==el)tag(group,'heading');
      }
      if(kind==='start'){
        const content=$('.overflow-y-auto,.overflow-y-scroll',el);
        if(content&&content!==el)tag(content,'tall');
      }
      if(kind==='memory'){
        const choices=all('.flex.space-x-2.px-6',el).find(n=>/단기 기억/.test(n.textContent)&&/관계도/.test(n.textContent));
        if(choices)tag(choices,'choices');
      }
      if(kind==='profiles'){
        const tall=$('[class~="h-[454px]"],[data-testid="profile-list"]',el);
        if(tall){
          tag(tall,'tall');
          for(let x=tall.parentElement;x&&x!==el;x=x.parentElement)tag(x,'flex');
        }
      }
    }
    function reconcileLayers(){
      for(const el of [...layers.keys()]){
        if(!el.isConnected||el.hidden||el.matches('dialog:not([open])')){releaseLayer(el);continue}
        if(el.getAttribute('data-state')==='closed'){
          if(!closePending.has(el)){
            closePending.add(el);
            setTimeout(()=>{closePending.delete(el);if(el.dataset.state==='closed')releaseLayer(el);request()},340);
          }
        }
      }
      if(!room)return;
      for(const el of all(sheetTargets)){
        if(el===list||el===side||el.dataset.state==='closed'||el.closest(outside)||el.querySelector('[role=dialog]'))continue;
        const title=$('h2,[role=heading],h1,h3',el)?.textContent?.trim();
        const profile=$('input[aria-label="대화 프로필 검색"],input[placeholder="이름이나 정보로 검색"]',el);
        const opts=all('button[aria-current]',el);
        let kind=layers.get(el);
        if(!kind){
          if(newPreference(el,title))kind='preference';
          else if(title==='채팅 모델 선택'||opts.length>0 && (opts.some(n=>n.matches('.select-none.text-left')||/챗|모델|Gemini|Opus/i.test(n.textContent))||
             el.matches('[data-testid="model-sheet"]')))kind='models';
          else if(profile||title==='대화 프로필')kind='profiles';
          else if(opened && title==='시작 설정')kind='start';
          else if(title==='요약 메모리'&&(/장기\s*기억|단기\s*기억|관계도|채팅 요약과 기억/.test(el.textContent)))kind='memory';
        }
        if(kind)initSheet(el,kind);
      }
    }
    function scan(){
      frameId=0;
      if(!doc.body||doc.hidden)return;
      const p=cleanPath(),k=innerWidth>=768?'':pageType(p);
      if(p!==lastPath)fromResults=lastPath==='/search'&&homePath(p);
      const next=$('#__next main.relative.flex-1,#__next main,body > main,main[data-testid="crack-main"]');
      // 렌더링 도중 잠깐 나타나는 로딩 화면에는 별도의 탐색 구조를 만들지 않는다.
      if(!next||!k){
        if(root)loadPage(null,'',p);
        if(backs.length)prune();
        lastPath=p;
        return;
      }
      if(next!==main||p!==lastPath||k!==screenName){
        loadPage(next,k,p);
      }
      if(k==='detail'){syncWorkDetail();return}
      if(routeChat())fixRoom();
      else if(!$(':scope > [data-cm-ui=nav]',root))root.append(nav(appMode(k)===k?'home':k));
      chrome();
      if(homePath(p))syncHomeSearch();
      if(!routeChat())homeContent();
      readIntent();sidebar();checkTabs();reconcileLayers();inset();lastSeen=stateId();
      if(routeChat()&&room)armRoomBack();
      prune();
    }
    function request(){
      if(!frameId&&!doc.hidden)frameId=requestAnimationFrame(scan);
    }
    function after(){
      request();clearTimeout(soon);
      soon=setTimeout(()=>{soon=0;request();schedule(true)},310);
    }
    function touched(e){
      const el=e.target;
      if(e.type==='pointerdown')pendingPref=null;
      const c4=el.closest?.('#c4-save-sidebar-menu');
      if(c4&&opened&&side?.contains(c4)){
        if(e.type==='click'){recordTouch('extension');requestAnimationFrame(()=>attachTool('c4',c4))}
        return;
      }
      if(!el?.closest||el.closest(A))return;
      if(e.type==='pointerdown')lastWrite=performance.now();
      if(!main||el.closest(outside))return;
      const b=el.closest('button,[role=button],a');
      if(e.type==='click'&&homePath(cleanPath())&&b?.matches(searchLauncher)){
        fromResults=false;recordTouch('homeSearch');
      }
      if(el.closest(M))recordTouch('settings');
      else if(b&&(b.hasAttribute('data-cm-modelbtn')||bar?.contains(b)&&/채팅 모델 선택/.test(b.textContent)))recordTouch('models');
      else if(side?.contains(el))prefOrigin(el,b);
      if(e.type!=='click')return;
      if(!routeChat()&&b)keepTab();
      if(el.closest('[data-cm-list]')&&el.closest('a[href*="/episodes/"],a[href*="/chats/"]')){
        const a=el.closest('a[href]');
        if(a&&a.origin===location.origin&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&!a.target){
          const p=a.pathname.replace(/\/+$/,'');
          if(['story','character'].includes(pageType(p)))beginTransit(p);
          const r=top();if(r&&r.item===list)r.navigating=true;
        }
      }
      after();
    }
    function changing(log){
      if(!screenName && cleanPath()===lastPath && (!pageType()||innerWidth>=768))return;
      if(!main?.isConnected||cleanPath()!==lastPath){request();return}
      if(!screenName)return;
      for(const r of log){
        const el=r.target;
        if(el.nodeType!==1||el.closest(A))continue;
        if(r.type==='attributes'){
          if(el===sideBtn||el===side||el.matches('[role=dialog],[data-vaul-drawer],'+M)||layers.has(el)||el===list){request();return}
          continue;
        }
        if(el.closest('[data-message-group-id],.ProseMirror,[data-streaming-message]'))continue;
        if(r.addedNodes.length===1&&!r.removedNodes.length&&r.addedNodes[0].nodeType===3)continue;
        if(!routeChat()&&main.contains(el)&&el.closest('#story-home-scroll,#kuji-scroll')&&performance.now()<scanAfter){
          if(!soon)soon=setTimeout(()=>{soon=0;request()},230);
          continue;
        }
        scanAfter=performance.now()+180;request();return;
      }
    }
    function init(){
      if(!doc.documentElement)return;
      if(!style?.isConnected){
        style=node('style');style.id='crack-mirror-layout';style.textContent=CSS;
        (doc.head||doc.documentElement).append(style);
      }
      if(!observer){
        observer=new MutationObserver(changing);
        observer.observe(doc.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-label','data-state']});
      }
      after();
    }
    for(const event of ['wheel','touchmove','pointerdown','keydown']){
      doc.addEventListener(event,e=>{
        if(!scroller||!(scroller===e.target||scroller.contains(e.target)))return;
        if(e.type!=='pointerdown')lastWrite=performance.now();
        reading=performance.now()+1050;
      },{capture:true,passive:true});
    }
    doc.addEventListener('pointerdown',touched,true);
    doc.addEventListener('click',touched,true);
    doc.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&toolView){request();return}
      if(e.key==='Escape'&&opened&&!layers.size&&!foreignDialog()&&!e.defaultPrevented&&!movingKey()){
        e.stopPropagation();e.preventDefault();dismiss(side);
      }
    },true);
    doc.addEventListener('visibilitychange',()=>{if(!doc.hidden)init()});
    for(const event of ['pageshow','resize','orientationchange','hashchange','focus'])window.addEventListener(event,after);
    vv?.addEventListener('resize',after);
    // 지난 페이지에서 사용한 DOM을 타이머로 계속 탐색하지 않는다.
    if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init,{once:true});
    else queueMicrotask(init);
    return {edge,position};

  })();

  // 일반 탭과 독립 실행 앱에서 화면 복귀 시 위치만 다시 측정한다.
  // 화면 크기 보정과 채팅방의 뒤로 가기 처리는 독립적이다.
  doc.addEventListener('focusin', () => { rememberEnd(history); settle(); }, true);
  doc.addEventListener('focusout', settle, true);
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) suspend(); else resume(); });
  doc.addEventListener('resume', resume);
  doc.addEventListener('freeze', suspend);
  window.addEventListener('focus', resume);
  window.addEventListener('pageshow', resume);
  window.addEventListener('pagehide', suspend);
  window.addEventListener('resize', settle);
  window.addEventListener('orientationchange', () => { peak = 0; settle(); });
  vv?.addEventListener('resize', () => schedule());
  vv?.addEventListener('scroll', () => schedule());
  navigator.virtualKeyboard?.addEventListener('geometrychange', settle);
  const ready = new MutationObserver(start);
  function start() {
    if (!doc.documentElement) return;
    ready.disconnect();
    syncTheme();
    trackHead();
    new MutationObserver(() => {
      if (themeBody !== doc.body) syncTheme();
      if (head !== doc.head) trackHead();
      if (doc.body && (doc.body !== body || !probe?.isConnected)) resume();
    }).observe(doc.documentElement, {childList:true});
    resume();
  }
  if (doc.documentElement) start();
  else ready.observe(doc, {childList:true});
})();
