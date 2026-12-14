// ==UserScript==
// @name         AI FACT LAB Enhancer
// @namespace    https://community.aifactlab.jp/afle/
// @version      1.0.0
// @description  コミュニティ拡張設定 ｜ ダークモード補完と返信の並べ替え（非公式ユーザースクリプト）
// @author       kyon-dev
// @homepageURL  https://github.com/kyon-dev/ai-fact-lab-enhancer
// @supportURL   https://github.com/kyon-dev/ai-fact-lab-enhancer/issues
// @updateURL    https://raw.githubusercontent.com/kyon-dev/ai-fact-lab-enhancer/main/ai-fact-lab-enhancer.user.js
// @downloadURL  https://raw.githubusercontent.com/kyon-dev/ai-fact-lab-enhancer/main/ai-fact-lab-enhancer.user.js
// @match        https://community.aifactlab.jp/*
// @noframes
// @run-at       document-start
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// ==/UserScript==

(() => {
  'use strict';
  const instance = Symbol.for('afle.app.v1');
  if (document[instance]) return;
  document[instance] = true;
  const version = '1.0.0';
  const menuName = 'AI FACT LAB Enhancer の設定';
  const storageKey = 'afle.settings.v1';
  const defaults = Object.freeze({ version: 1, darkEnabled: true, sortEnabled: false, sort: 'new' });
  const modes = new Set(['top', 'hot', 'new', 'old']);

  // 保存対象は4フィールドのみ。新しい形式を旧版で上書きしない。
  function normalize(data) {
    if (data?.version != null && data.version !== 1) throw new Error('settings version');
    return {
      version: 1,
      darkEnabled: typeof data?.darkEnabled === 'boolean' ? data.darkEnabled : defaults.darkEnabled,
      sortEnabled: typeof data?.sortEnabled === 'boolean' ? data.sortEnabled : defaults.sortEnabled,
      sort: modes.has(data?.sort) ? data.sort : defaults.sort
    };
  }
  function read() { return normalize(GM_getValue(storageKey, null)); }
  function write(patch) {
    const next = normalize({ ...read(), ...patch });
    GM_setValue(storageKey, next);
    const saved = GM_getValue(storageKey, null);
    if (!Object.keys(next).every(k => saved?.[k] === next[k])) throw new Error('save');
    return next;
  }

  // PHASE 03-A
  function darkModule(onScheme) {
    const key = Symbol.for('afle.dark.v1');
    const flag = 'data-afle-dark';
    // 直接アクセスとSPAの共通条件。トピックや他の区画には適用しない。
    const home = 'html[' + flag + '] body.navigation-topics:has(#main-outlet > section.afl-landing)';
    const landing = home + ' #main-outlet > section.afl-landing';
    const css = `
      ${home} {
        --afle-mid: var(--primary-medium);
        --afle-high: var(--primary-high);
        background-color: var(--secondary);
        color: var(--primary);
      }
      /* 子要素で黒に固定される前の値をbodyから継承する */
      ${home} :is(#main-outlet, .list-controls, .welcome-banner, .topic-list) {
        --afl-ui-surface: var(--secondary);
        --afl-ui-ink: var(--primary);
        --afl-ui-link: var(--d-link-color, var(--tertiary));
        --primary-medium: var(--afle-mid);
        --primary-high: var(--afle-high);
        color: var(--primary);
      }
      ${landing} {
        --afl-ink: var(--primary);
        --afl-link: var(--d-link-color, var(--tertiary));
        --afl-line: var(--afle-mid);
        background-color: var(--secondary);
        color: var(--primary);
      }
      ${landing} :is(.afl-directory-heading, .afl-card-label) {
        color: var(--primary);
      }
      ${landing} :is(a.afl-card, a.afl-guide-button) {
        background-color: var(--primary-low);
        color: var(--afl-link);
        border-color: var(--afl-line);
      }
      ${landing} :is(a.afl-card, a.afl-guide-button):is(:hover, :focus-visible) {
        border-color: var(--afl-link);
      }
    `;

    function createDarkMode() {
      let controller, style, head, body;
      const startup = new MutationObserver(attach);
      // 初期ロード時に全プラグインのCSSごとに再計算しない。
      const paletteLink = 'link[href*="color_definitions"]';
      const paletteNode = 'style, ' + paletteLink;
      const watchHead = new MutationObserver(records => {
        // head内のスタイル変更のみ。タイトルやメタ情報の変更は無視。
        const relevant = records.some(r =>
          r.target.matches?.(paletteNode) ||
          [...r.addedNodes, ...r.removedNodes].some(n => n.matches?.(paletteNode))
        );
        if (relevant) sync();
      });
      const watchRoute = new MutationObserver(sync);
      function sync() {
        const root = document.documentElement;
        if (!controller || !root) return;
        const onHome = /^\/(?:latest\/?)?$/.test(location.pathname);
        const dark = onHome && getComputedStyle(root).getPropertyValue('--scheme-type').trim() === 'dark';
        root.toggleAttribute(flag, dark);
        onScheme();
      }
      function attach() {
        startup.disconnect();
        const root = document.documentElement;
        if (!controller) return;
        if (!root) {
          startup.observe(document, { childList: true });
          return;
        }
        if (document.head && !head) {
          watchRoute.observe(root, { attributes: true, attributeFilter: ['class', 'data-theme', 'data-color-scheme'] });
          head = document.head;
          style = GM_addStyle(css);
          watchHead.observe(head, { childList: true, subtree: true, attributes: true,
            attributeFilter: ['href', 'media', 'disabled', 'rel'] });
          head.addEventListener('load', e => {
            if (e.target.matches?.(paletteLink)) sync();
          }, { capture: true, signal: controller.signal });
          sync();
        }
        if (document.body && !body) {
          body = document.body;
          // Navigation APIがない環境でもDiscourseのページ種別変更に追従。
          watchRoute.observe(body, { attributes: true, attributeFilter: ['class'] });
          sync();
        }
        if (!head || !body) startup.observe(root, { childList: true });
      }
      function enable() {
        if (controller || document[key]) return;
        controller = new AbortController();
        document[key] = true;
        const opts = { signal: controller.signal };
        window.addEventListener('pageshow', sync, opts);
        window.addEventListener('popstate', sync, opts);
        window.navigation?.addEventListener('currententrychange', sync, opts);
        document.addEventListener('DOMContentLoaded', sync, opts);
        matchMedia('(prefers-color-scheme: dark)').addEventListener('change', sync, opts);
        attach();
      }
      function disable() {
        if (!controller) return;
        controller.abort();
        startup.disconnect();
        watchHead.disconnect();
        watchRoute.disconnect();
        document.documentElement?.removeAttribute(flag);
        style?.remove();
        controller = style = head = body = null;
        delete document[key];
      }
      return { enable, disable };
    }
    return createDarkMode();
  }

  // PHASE 03-B
  function sortModule(options) {
    const key = Symbol.for('afle.default-sort.v1');
    const selector = '.topic-list a.title.raw-topic-link[href]';

    function candidate(anchor, mode) {
      if (!modes.has(mode) || anchor.hasAttribute('download')) return null;
      const target = anchor.getAttribute('target') || document.querySelector('base[target]')?.target;
      if (target && target.toLowerCase() !== '_self') return null;
      const raw = anchor.getAttribute('href');
      // 空の ? や #、返信番号付き、短縮形、数値だけのslugも保護する。
      if (!raw || /[?#]/.test(raw)) return null;
      let url;
      try { url = new URL(raw, document.baseURI); } catch { return null; }
      if (url.origin !== location.origin || url.username || url.password || url.search || url.hash) return null;
      if (!/^\/t\/(?!\d+\/)[^/]+\/[1-9]\d*\/?$/.test(url.pathname)) return null;
      url.searchParams.set('sort', mode);
      // 相対表記を維持して、サイト側の内部リンク判定に合わせる。
      return { raw, href: raw.trim() + url.search };
    }

    function createDefaultSort(options) {
      const pending = new Map();
      let controller;
      function restore(anchor) {
        const item = pending.get(anchor);
        if (!item) return;
        clearTimeout(item.timer);
        pending.delete(anchor);
        // SPA側で別のリンクに更新されていたら、変更を上書きしない。
        if (anchor.getAttribute('href') === item.href) anchor.setAttribute('href', item.raw);
      }
      function restoreAll() {
        for (const anchor of pending.keys()) restore(anchor);
      }
      function onClick(event) {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey ||
            event.ctrlKey || event.altKey || event.shiftKey) return;
        // 通常一覧に限定。トピック内・通知・私信・プロフィールなどは対象外。
        if (!/^\/(?:latest\/?|categories\/?|(?:new|unread|top|hot)\/?|c\/.+|tag\/.+)?$/.test(location.pathname)) return;
        const anchor = event.target?.closest?.(selector);
        if (!anchor || pending.has(anchor) ||
            anchor.closest('header, aside, [role="dialog"], .user-menu, .notifications, .private-message, .archetype-private_message')) return;
        const item = candidate(anchor, options.sort);
        if (!item) return;
        // ページ側の既定動作を利用。Enterによるclickもここを通る。
        anchor.setAttribute('href', item.href);
        pending.set(anchor, item);
        item.timer = setTimeout(() => restore(anchor), 0);
      }
      function enable() {
        if (controller || document[key]) return;
        controller = new AbortController();
        document[key] = true;
        const { signal } = controller;
        document.addEventListener('click', onClick, { capture: true, signal });
        window.addEventListener('pagehide', restoreAll, { signal });
      }
      function disable() {
        if (!controller) return;
        controller.abort();
        controller = null;
        restoreAll();
        delete document[key];
      }
      return { enable, disable };
    }
    return createDefaultSort(options);
  }

  // 一覧リンクの処理とは独立。設定画面での選択・ONが保存されたときだけ呼ぶ。
  function createLiveSort() {
    const labels = {
      top: ['人気', 'top'], hot: ['ホット', 'hot'],
      new: ['新規', 'new'], old: ['old', '古い順', 'old（古い順）']
    };
    const menuSelector = '.nested-sort-selector-content';
    const control = 'button.nested-sort-selector__trigger';
    const later = '設定は保存済みです。現在の表示は変更せず、次回の一覧から適用します。';
    const uncertain = '設定は保存済みですが、現在の返信順を確認できませんでした。';
    let pending, active, timer, internal, cancelCheck;
    function modeOf(button) {
      const text = button?.textContent.trim().toLowerCase();
      return Object.keys(labels).find(key => labels[key].includes(text));
    }
    function safePath() {
      if (!/^\/t\/(?!\d+\/)[^/]+\/[1-9]\d*\/?$/.test(location.pathname) || location.hash) return false;
      return !location.search || /^\?sort=(top|hot|new|old)$/.test(location.search);
    }
    // 返信と編集は別扱い。本文・選択範囲・添付データを読まずに状態だけを判定する。
    function replyState() {
      const box = document.querySelector('#reply-control.open.composer-action-reply.hide-preview:not(.closed)');
      const visible = node => !!node?.getClientRects().length;
      if (!visible(box)) return { reason: '返信欄の種類・表示状態' };
      const shown = css => Array.from(box.querySelectorAll(css)).filter(visible);
      const title = box.querySelector('.reply-to .composer-action-title .action-title');
      const label = title?.querySelector('.composer-actions-trigger .d-button-label');
      // 固定ラベル以外の文字列、返信先の名前や本文は読まない。
      if (label?.textContent.trim() !== 'トピック' ||
          box.querySelector('.reply-to a, .reply-to .avatar') ||
          Array.from(title.children).some(el => !el.matches('.composer-actions-trigger') && visible(el)))
        return { reason: '返信先の判定' };
      const editors = shown('.ProseMirror.d-editor-input[contenteditable="true"]');
      if (editors.length !== 1 || shown('textarea').length)
        return { reason: '入力方式の判定' };
      // 非表示の補助欄や待機中のアップローダーと、進行中の処理を区別する。
      if (box.querySelector('.uploading, .upload-progress:not([hidden]), [aria-busy="true"]') ||
          shown('progress, .in-progress, .uppy-Dashboard').length ||
          !box.querySelector('button.upload:enabled:not([aria-disabled="true"])'))
        return { reason: '添付・処理中の判定' };
      const editor = editors[0];
      if (!editor.children.length || Array.from(editor.children).some(el => el.tagName !== 'P') ||
          editor.querySelector(':not(p):not(br)'))
        return { reason: '装飾・添付の判定' };
      return { editor };
    }
    function plainReply() {
      return replyState().editor || null;
    }
    function protection() {
      if (!/^\/t\//.test(location.pathname)) return '';
      if (document.querySelector('.composer-action-edit, .topic-post.editing, .nested-post.editing, .nested-view [contenteditable="true"]'))
        return '投稿の編集中は、編集内容を保護するため次に一覧から開く際に適用します。';
      if (document.querySelector('#reply-control:not(.closed), #reply-control textarea, #reply-control [contenteditable="true"], .composer-open')) {
        const { reason } = replyState();
        if (reason) return '入力内容を保護するため次に一覧から開く際に適用します。（' + reason + '）';
      }
      return '';
    }
    function topic() {
      if (!safePath() || !document.body?.classList?.contains('archetype-regular')) return null;
      if (protection() || document.querySelector('.archetype-private_message, .private-message-topic')) return null;
      const view = document.querySelector('#main-outlet .nested-view');
      const trigger = view?.querySelector(control);
      if (!trigger || trigger.disabled || !modeOf(trigger) || !trigger.getClientRects().length) return null;
      return trigger;
    }
    function available() {
      const t = topic();
      return !!t && (active?.trigger === t || t.getAttribute('aria-expanded') === 'false');
    }
    function nativeClick(el) {
      internal = el;
      try { el.click(); } finally { internal = null; }
    }
    function unchanged(job) {
      return !job.stop && job.path === location.pathname && topic() === job.trigger &&
        plainReply() === job.editor;
    }
    // 明示操作の間だけ、対象ノードの変化を期限付きで待つ。常時監視・再クリックは行わない。
    function until(job, target, probe, limit, subtree = true) {
      return new Promise(resolve => {
        const observer = new MutationObserver(inspect);
        const timeout = setTimeout(() => finish(null), limit);
        function finish(value) {
          observer.disconnect();
          clearTimeout(timeout);
          job.cancel = null;
          resolve(value);
        }
        function inspect() {
          if (job.stop) return finish(null);
          const result = probe();
          if (result) finish(result);
        }
        job.cancel = () => finish(null);
        observer.observe(target, { childList: true, subtree, characterData: subtree,
          attributes: true, attributeFilter: ['aria-expanded', 'class'] });
        inspect();
      });
    }
    function roots() {
      // 仮想化された画面では描画中の親番号のみ確認。個別の識別情報は保存しない。
      return Array.from(document.querySelectorAll('.nested-view__roots > .nested-post > .nested-post__main > article.nested-post__article'),
        e => Number(e.getAttribute('data-post-number'))).filter(n => n > 0);
    }
    function confirmed(job) {
      const list = roots();
      if (!list.length || !unchanged(job) || location.search !== '?sort=' + job.mode ||
          modeOf(job.trigger) !== job.mode || job.trigger.getAttribute('aria-expanded') !== 'false') return false;
      if (job.mode === 'new' || job.mode === 'old') {
        const sign = job.mode === 'new' ? -1 : 1;
        if (!list.every((v,i) => !i || (v - list[i-1]) * sign > 0)) return false;
      }
      return true;
    }
    async function run(job) {
      const trigger = job.trigger;
      let portal = document.querySelector('#d-menu-portals');
      if (!unchanged(job) || trigger.getAttribute('aria-expanded') !== 'false') return later;
      if (portal?.querySelector(menuSelector)) {
        // 直前の選択に伴う退場アニメーションが終わるのを待つ。
        const ready = await until(job, portal, () => !portal.querySelector(menuSelector), 400);
        if (!ready || pending || !unchanged(job) || trigger.getAttribute('aria-expanded') !== 'false') return later;
      }
      if (modeOf(trigger) === job.mode && (!location.search || location.search === '?sort=' + job.mode))
        return '現在も同じ並べ替え順です。';
      const listeners = new AbortController();
      const opts = { capture: true, signal: listeners.signal };
      const before = window.scrollY;
      const focused = panel?.focused();
      let moved = false;
      function gesture(e) {
        if (!e.isTrusted) return;
        moved = true;
        if (e.target?.closest?.(control + ', ' + menuSelector)) { job.manual = true; stop(); }
      }
      for (const name of ['pointerdown', 'keydown', 'touchstart', 'wheel'])
        window.addEventListener(name, gesture, opts);
      const prior = roots().join(',');
      try {
        nativeClick(trigger);
        portal ??= document.querySelector('#d-menu-portals');
        if (!portal) {
          const main = document.querySelector('#main');
          if (main) portal = await until(job, main, () => document.querySelector('#d-menu-portals'), 400, false);
        }
        if (!portal || job.stop) return later;
        const menu = await until(job, portal, () => {
          const m = portal.querySelector(menuSelector);
          return m?.querySelectorAll('li.dropdown-menu__item button').length === 4 && m;
        }, 650);
        if (!menu || !unchanged(job) || pending || trigger.getAttribute('aria-expanded') !== 'true') return later;
        const buttons = Array.from(menu.querySelectorAll('li.dropdown-menu__item button'));
        const option = buttons.find(b => modeOf(b) === job.mode);
        if (!option || option.disabled || new Set(buttons.map(modeOf).filter(Boolean)).size !== 4) return later;
        const view = trigger.closest('.nested-view');
        if (!view) return later;
        job.sent = true;
        nativeClick(option);
        // 描画とURLの更新時点が前後するため、短い猶予の後に照合する。
        await new Promise(done => setTimeout(done, 120));
        if (job.stop) return uncertain;
        const ok = await until(job, view, () => confirmed(job), 1450);
        if (!ok && !confirmed(job)) return uncertain;
        return prior === roots().join(',')
          ? 'URLと選択表示を確認しました。表示中の親返信は同じ順です。'
          : 'サイトの並べ替えを切り替えました。';
      } finally {
        listeners.abort();
        if (!job.stop && unchanged(job)) {
          if (!job.sent && trigger.getAttribute('aria-expanded') === 'true') nativeClick(trigger);
          if (!moved) {
            panel?.restoreFocus(focused);
            if (window.scrollY !== before) window.scrollTo({ top: before, behavior: 'instant' });
          }
        }
      }
    }
    async function drain() {
      if (active || !pending) return;
      const job = active = pending;
      pending = null;
      let outcome;
      try { outcome = await run(job); }
      catch { outcome = uncertain; }
      active = null;
      if (pending) timer = setTimeout(drain, 0);
      else if (!job.stop && job.path === location.pathname) panel?.feedback(outcome);
    }
    function stop() {
      cancelCheck?.();
      pending = null;
      clearTimeout(timer);
      if (active && !active.stop) {
        active.stop = true;
        active.cancel?.();
        if (!active.sent && active.trigger.getAttribute('aria-expanded') === 'true' &&
            !active.manual && topic() === active.trigger) nativeClick(active.trigger);
      }
      panel?.feedback('');
    }
    // 保存後、返信欄と対象トピックが同一のときに限り描画の落ち着きを一度待つ。
    // 入力、手動の並べ替え、別の選択、遷移で取り消す。クリックの再試行はしない。
    function request(mode, checked = false) {
      cancelCheck?.();
      const trigger = topic();
      if (!trigger || !available()) {
        stop();
        if (!/^\/t\//.test(location.pathname)) return;
        const reason = protection();
        const box = document.querySelector('#reply-control.open.composer-action-reply.hide-preview:not(.closed)');
        const editor = box?.querySelector('.ProseMirror.d-editor-input[contenteditable="true"]');
        if (!checked && !active && reason && safePath() &&
            box?.querySelector('.reply-to .composer-action-title .action-title')?.querySelector('.composer-actions-trigger .d-button-label')?.textContent.trim() === 'トピック' && editor?.isConnected &&
            !document.querySelector('.composer-action-edit, .topic-post.editing, .nested-post.editing, .nested-view [contenteditable="true"]') &&
            !box.querySelector('.reply-to a, .reply-to .avatar, .uploading, .upload-progress, [aria-busy="true"]') &&
            !editor.querySelector(':not(p):not(br)')) {
          const path = location.pathname, search = location.search;
          const group = new AbortController();
          const finish = () => {
            clearTimeout(wait);
            group.abort();
            cancelCheck = null;
          };
          const wait = setTimeout(() => {
            finish();
            if (path !== location.pathname || search !== location.search || !safePath() ||
                !box.isConnected || !editor.isConnected || !box.contains(editor)) return;
            if (plainReply() === editor) request(mode, true);
            else panel?.feedback(protection() ? '' : later);
          }, 180);
          cancelCheck = finish;
          for (const event of ['pointerdown', 'keydown', 'beforeinput', 'compositionstart', 'drop', 'paste', 'pagehide'])
            window.addEventListener(event, finish, { capture: true, signal: group.signal });
        }
        panel?.feedback(reason ? '' : later);
        return;
      }
      pending = { mode, trigger, editor: plainReply(), path: location.pathname };
      panel?.feedback('現在のトピックに反映中…');
      clearTimeout(timer);
      timer = setTimeout(drain, 0);
    }
    return {
      request, stop, available, protection,
      ownClick: event => !!internal && event.target === internal,
      ownRoute: () => !!active?.sent && !active.stop && active.path === location.pathname &&
        location.search === '?sort=' + active.mode && !location.hash
    };
  }


  // 起動時は設定と機能だけを準備。設定パネルは初めて開くまで作らない。
  let ui, panel, message = '自動保存', failed = false;
  const state = {};
  const dark = darkModule(() => panel?.updateHint());
  const sorting = sortModule(state);
  const live = createLiveSort();
  function apply(next, explicitChange = false) {
    const before = { ...state };
    if (before.sortEnabled && (!next.sortEnabled || before.sort !== next.sort) && !explicitChange) live.stop();
    Object.assign(state, next);
    if (before.darkEnabled !== next.darkEnabled) next.darkEnabled ? dark.enable() : dark.disable();
    if (before.sortEnabled !== next.sortEnabled) next.sortEnabled ? sorting.enable() : sorting.disable();
  }
  function refresh() {
    let next;
    try {
      next = read();
      if (failed || (state.version && Object.keys(next).some(k => state[k] !== next[k]))) message = '自動保存';
      failed = false;
    } catch {
      failed = true;
      message = '設定を読み込めません。バージョンと権限をご確認ください。';
      next = state.version ? state : defaults;
    }
    apply(next);
    panel?.render();
  }
  function change(patch) {
    let saved;
    try {
      saved = write(patch);
    } catch {
      failed = true;
      message = '保存を確認できません。設定を開き直してください。';
      live.stop();
      panel?.render();
      return;
    }
    failed = false;
    message = '保存しました';
    // 保存済みの明示操作だけが即時反映を開始する。起動・フォーカス復帰・リセットは対象外。
    const immediate = saved.sortEnabled && (patch.sortEnabled === true || modes.has(patch.sort));
    apply(saved, immediate);
    panel?.render();
    if (immediate) live.request(saved.sort);
    else if (patch.sortEnabled === false) live.stop();
  }
  refresh();
  window.addEventListener('focus', refresh);
  window.addEventListener('pageshow', refresh);
  function startUI() {
    if (!ui) ui = createUI();
    return ui;
  }
  function openFromMenu() {
    if (document.body) startUI().open(null);
    else document.addEventListener('DOMContentLoaded', openFromMenu, { once: true });
  }
  try { GM_registerMenuCommand(menuName, openFromMenu); }
  catch { /* メニュー非対応でもサイト内の入口は残す */ }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startUI, { once: true });
  else startUI();

  // DOMはテキストと固定のSVGパスだけで生成する。
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    node.append(...children);
    return node;
  }
  function icon(name, size = 18) {
    const paths = {
      gear: 'M10 2H14L14.6 4.4 15.7 4.9 17.9 3.6 20.4 6.1 19.1 8.3 19.6 9.4 22 10V14L19.6 14.6 19.1 15.7 20.4 17.9 17.9 20.4 15.7 19.1 14.6 19.6 14 22H10L9.4 19.6 8.3 19.1 6.1 20.4 3.6 17.9 4.9 15.7 4.4 14.6 2 14V10L4.4 9.4 4.9 8.3 3.6 6.1 6.1 3.6 8.3 4.9 9.4 4.4Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z',
      top: 'M12 21 3.6 13C-2 7.2 5 0 10.5 5.5L12 7l1.5-1.5C19 0 26 7.2 20.4 13Z',
      hot: 'M12 22C2 22 2 11 8 7c0 3 1 4 2 4C14 8 11 3 12 2c9 5 13 20 0 20Zm0 0c-4 0-4-5 0-8 4 3 4 8 0 8Z',
      new: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM12 6v6l4 2',
      old: 'M3 5v5h5M3 10a9 9 0 1 1 1.5 7M12 7v5l-3 2',
      close: 'M6 6l12 12M6 18 18 6',
      sliders: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0Zm6 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z'
    };
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    const attrs = { viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
      stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round',
      'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' };
    for (const [k,v] of Object.entries(attrs)) svg.setAttribute(k, v);
    path.setAttribute('d', paths[name]);
    svg.append(path);
    return svg;
  }

  // 歯車の有無で幅が振動しないよう、配置済みならその幅も空きに戻して判定。
  function fits(width, gap, unit) {
    return width >= 480 && unit > 0 && gap >= unit + 12;
  }
  function createUI() {
    const gear = el('button', { type: 'button', class: 'btn no-text icon btn-flat',
      title: menuName, 'aria-label': menuName, 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, icon('gear', 22));
    gear.firstElementChild.setAttribute('class', 'fa d-icon svg-icon svg-string');
    gear.firstElementChild.style.cssText = 'fill:none;stroke:currentColor;width:1em;height:1em';
    const slot = el('li', { id: 'afle-gear' }, gear);
    // 標準ボタンはcontent-box。100%にpaddingと枠が加わらないよう歯車だけ内寸を補正。
    slot.style.cssText = 'display:flex;align-items:center;justify-content:center;flex:0 0 auto';
    gear.style.cssText = 'box-sizing:border-box;width:100%;height:100%;min-width:0;display:flex;align-items:center;justify-content:center';
    const prefs = el('button', { type: 'button', class: 'btn btn-flat', id: 'afle-prefs',
      'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, icon('sliders'), 'Enhancer 拡張設定');
    prefs.style.cssText = 'display:inline-flex;align-items:center;gap:.5em;margin-block:.5em;max-width:100%';
    function open(source) {
      if (source && panel?.isOpenFrom(source)) return panel.close();
      refresh();
      panel ??= createPanel();
      panel.open(source);
    }
    gear.addEventListener('click', () => open(gear));
    prefs.addEventListener('click', () => open(prefs));
    let frame = 0, observed = [];
    const queue = () => { if (!frame) frame = requestAnimationFrame(mount); };
    const resize = new ResizeObserver(queue);
    const structure = new MutationObserver(queue);
    function mount() {
      frame = 0;
      structure.disconnect();
      const header = document.querySelector('header.d-header');
      const list = header?.querySelector('ul.d-header-icons');
      const profile = list?.querySelector(':scope > li.current-user');
      const title = header?.querySelector('.title');
      const tools = header?.querySelector('.panel');
      const content = header?.querySelector('.contents');
      // ヘッダーの内部と祖先の直下を監視。投稿本文は監視しない。
      const shell = document.querySelector('#main .discourse-root') || document.querySelector('#main') || document.body;
      const wrap = header?.parentElement || shell.querySelector('.d-header-wrap');
      if (wrap) structure.observe(wrap, { childList: true, subtree: true });
      for (let e = wrap?.parentElement || shell; e; e = e.parentElement) {
        structure.observe(e, { childList: true });
        if (e === document.body) break;
      }
      // スクロール後の可変タイトル欄も、既存のResizeObserverで追跡する。
      const extra = content?.querySelector(':scope > .extra-info-wrapper');
      const link = extra?.querySelector('.topic-link');
      const targets = [content, title, tools, profile, extra, link].filter(Boolean);
      if (targets.length !== observed.length || targets.some((e,i) => e !== observed[i])) {
        resize.disconnect();
        targets.forEach(e => resize.observe(e));
        observed = targets;
      }
      let show = false;
      if (profile && title && tools && content) {
        const profileBox = profile.getBoundingClientRect();
        const unit = profileBox.width;
        const taken = slot.parentElement === list ? slot.getBoundingClientRect().width : 0;
        let end = title.getBoundingClientRect().right;
        for (const child of content.children) {
          if (child === tools) break;
          const rect = child.getBoundingClientRect();
          if (rect.width && !child.contains(title)) end = Math.max(end, rect.right);
        }
        let gap = tools.getBoundingClientRect().left - end + taken;
        // 標準の伸縮・省略が有効なタイトルだけ、ボタン4個分を残して余力に算入。
        // 追加済みの歯車幅は上のtakenで一度だけ戻す。既存のタイトルCSSは変更しない。
        if (extra && link && innerWidth >= 480 && gap < unit + 12) {
          const area = getComputedStyle(extra);
          const text = getComputedStyle(link);
          if (Number(area.flexGrow) > 0 && area.flexBasis === '0px' &&
              area.overflowX === 'hidden' && text.textOverflow === 'ellipsis' &&
              text.overflowX === 'hidden' && text.whiteSpace === 'nowrap') {
            const width = Math.min(extra.getBoundingClientRect().width, link.getBoundingClientRect().width);
            gap += Math.max(0, width - 4 * unit);
          }
        }
        show = fits(innerWidth, gap, unit);
        if (show) {
          slot.style.width = unit + 'px';
          slot.style.height = profileBox.height + 'px';
          if (slot.nextElementSibling !== profile) list.insertBefore(slot, profile);
        }
      }
      if (!show) slot.remove();

      // 本人の個人設定だけ。横スクロール式のタブ列にも標準フォームにも入れない。
      const outlet = document.querySelector('#main-outlet');
      if (outlet) structure.observe(outlet, { childList: true });
      const sub = outlet?.querySelector('.viewing-self .new-user-content-wrapper > .user-navigation-secondary');
      const section = sub?.parentElement.querySelector(':scope > section.user-preferences');
      if (sub && section && !sub.closest('form') && !section.closest('form') && sub.querySelector('.user-nav__preferences-interface')) {
        if (sub.nextElementSibling !== prefs) sub.after(prefs);
        for (let e = sub.parentElement; e && e !== outlet; e = e.parentElement)
          structure.observe(e, { childList: true });
      } else {
        prefs.remove();
        if (outlet && /\/preferences(?:\/|$)/.test(location.pathname))
          structure.observe(outlet, { childList: true, subtree: true });
      }
      panel?.place();
    }
    // ルート直下の再構築とページ種別の切り替えも拾う。
    const pageClass = new MutationObserver(queue);
    pageClass.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', queue);
    window.addEventListener('pageshow', queue);
    function route(event) {
      if (event.type === 'popstate' || !live.ownRoute()) {
        live.stop();
        panel?.close(false);
      }
      queue();
    }
    window.navigation?.addEventListener('currententrychange', route);
    window.addEventListener('popstate', route);
    window.addEventListener('pagehide', () => {
      live.stop();
      panel?.close(false);
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      structure.disconnect();
      resize.disconnect();
      observed = [];
      pageClass.disconnect();
    });
    window.addEventListener('pageshow', () => {
      pageClass.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    });
    mount();
    return { open };
  }
  // ポップオーバーのスタイルをShadow DOM内に閉じ込める。
  function panelStyle() {
    return `
      :host {
        all: initial; position: fixed; z-index: 2147483600; display: block;
        width: min(360px, calc(100vw - 24px)); font-family: inherit;
        font-size: 15px; line-height: 1.55; text-align: left;
        --ink: var(--primary, CanvasText); --paper: var(--secondary, Canvas);
        --accent: var(--tertiary, LinkText);
        --muted: color-mix(in srgb, var(--ink) 78%, var(--paper));
        --rule: color-mix(in srgb, var(--ink) 19%, var(--paper));
        --tint: color-mix(in srgb, var(--accent) 11%, var(--paper));
        color: var(--ink); overflow-wrap:anywhere;
      }
      :host([hidden]), [hidden] { display:none !important }
      *, *::before { box-sizing:border-box }
      .box { background:var(--paper); border:1px solid var(--rule); border-radius:12px;
        box-shadow:0 6px 24px rgb(0 0 0 / .17); max-height:var(--limit,85vh);
        overflow:auto; overscroll-behavior:contain; padding:0 }
      .row, label { display:flex; align-items:center; gap:10px }
      .between { justify-content:space-between }
      .bar, section, footer, .question { padding:15px 18px }
      section, footer { border-top:1px solid var(--rule) }
      .bar { position:sticky; top:0; background:var(--paper); z-index:1 }
      strong { font-weight:650; font-size:1.02em }
      small, p, footer { color:var(--muted); font-size:13px }
      small { display:block }
      p { margin:5px 0 0 }
      .hint { margin-top:9px }
      svg { display:block; flex:none }
      button { color:inherit; background:transparent; font:inherit; padding:0; border:0; cursor:pointer }
      button:focus-visible, label:has(input:focus-visible) { outline:2px solid var(--accent); outline-offset:2px }
      .x { display:grid; place-items:center; border-radius:6px; width:32px; height:32px; flex:none }
      .x:hover, label:hover { background:var(--tint) }
      .toggle { width:42px; height:24px; border-radius:24px; flex:none; background:var(--muted); padding:3px }
      .toggle::before { content:""; display:block; width:18px; height:18px; border-radius:50%; background:var(--paper) }
      .toggle[aria-checked=true] { background:var(--accent) }
      .toggle[aria-checked=true]::before { margin-left:auto }
      .choices { display:grid; gap:5px; margin-top:12px }
      label { cursor:pointer; border:1px solid transparent; border-radius:7px; padding:8px 11px; font-size:14px }
      label:has(:checked) { border-color:var(--accent); background:var(--tint); font-weight:600 }
      label:has(:checked) svg { color:var(--accent) }
      input { margin:0 0 0 auto; width:16px; height:16px; accent-color:var(--accent); flex:none }
      .link { color:var(--ink); text-decoration:underline; text-underline-offset:3px }
      footer .row { flex-wrap:wrap; gap:6px }
      footer .row + .row { margin-top:9px }
      .error { color:var(--ink); border-left:3px solid var(--accent); padding-left:8px; font-weight:600 }
      .actions { justify-content:flex-end; margin-top:18px; flex-wrap:wrap }
      .actions button { padding:7px 12px; border:1px solid var(--rule); border-radius:6px }
      .actions .confirm { background:var(--ink); color:var(--paper) }
      @media (max-width:340px) { .bar,section,footer { padding:12px } }
      @media (forced-colors:active) { .toggle { border:1px solid ButtonText } .toggle::before { background:ButtonText } }
    `;
  }

  function createPanel() {
    const host = el('div', { id: 'afle-settings', hidden: '' });
    const shadow = host.attachShadow({ mode: 'open' });
    const box = el('div', { class: 'box' });
    const main = el('div', { role: 'dialog', 'aria-labelledby': 'heading' });
    const question = el('div', { class: 'question', role: 'alertdialog', 'aria-labelledby': 'confirm-text', hidden: '' });
    const row = (...items) => el('div', { class: 'row between' }, ...items);
    function button(text, fn, attrs = {}) {
      const result = el('button', { type: 'button', ...attrs }, text);
      result.addEventListener('click', fn);
      return result;
    }
    const x = button(icon('close', 20), () => close(), { class: 'x', 'aria-label': '閉じる' });
    const title = el('div', { class: 'row' }, icon('sliders', 21),
      el('div', {}, el('strong', { id: 'heading' }, 'AI FACT LAB Enhancer'),
        el('small', {}, 'コミュニティ拡張設定')));
    main.append(el('div', { class: 'bar row between' }, title, x));
    function toggle(key, name, description) {
      const control = button('', () => change({ [key]: !state[key] }),
        { class: 'toggle', role: 'switch', 'aria-label': name, 'aria-describedby': key });
      const section = el('section', {}, row(el('strong', {}, name), control), el('p', { id: key }, description));
      main.append(section);
      return { control, section };
    }
    const a = toggle('darkEnabled', 'ダークモード補完', 'ダークモードで白く残る部分を修正します。');
    const hint = el('p', { class: 'hint' }, 'サイトをダークモードにすると適用されます。');
    a.section.append(hint);
    const b = toggle('sortEnabled', '返信の並べ替え', 'トピックを開いたときの並べ替え順を指定します。');
    const choices = el('div', { class: 'choices', role: 'radiogroup', 'aria-label': '返信の並べ替え順' });
    const radios = [];
    for (const [value, text] of Object.entries({ top: '人気', hot: 'ホット', new: '新規', old: 'Old（古い順）' })) {
      const input = el('input', { type: 'radio', name: 'afle-order', value });
      // サイト標準で別の順にした後は、選択済みのラジオの再クリックも明示操作とする。
      input.addEventListener('click', () => {
        if (state.sortEnabled && state.sort === value && (live.available() || live.protection())) change({ sort: value });
      });
      input.addEventListener('change', () => { if (input.checked) change({ sort: value }); });
      choices.append(el('label', {}, icon(value), text, input));
      radios.push(input);
    }
    const note = el('p', { class: 'hint' });
    const result = el('p', { class: 'hint', role: 'status', 'aria-live': 'polite', hidden: '' });
    function feedback(text) {
      result.hidden = !text;
      result.textContent = text;
      if (session) updateNote();
    }
    function updateNote() {
      note.textContent = !state.sortEnabled ? 'サイト標準の並べ替え順を使用します。'
        : live.protection() || (live.available() ? '閲覧中のトピックにも即時反映されます。'
        : '次に一覧からトピックを開く際に適用されます。');
    }
    b.section.append(choices, note, result);
    const status = el('span', { role: 'status', 'aria-live': 'polite' });
    const reset = button('設定をリセット', () => confirmMode(true), { class: 'link' });
    main.append(el('footer', {}, row(status, el('span', {}, 'v' + version)),
      row(reset, el('span', {}, '非公式ユーザースクリプト'))));
    const cancel = button('キャンセル', () => confirmMode(false));
    const confirm = button('リセット', () => { change(defaults); confirmMode(false); }, { class: 'confirm' });
    question.append(el('strong', { id: 'confirm-text' }, 'すべての設定を初期状態に戻しますか？'),
      el('div', { class: 'row actions' }, cancel, confirm));
    box.append(main, question);
    shadow.append(el('style', {}, panelStyle()), box);
    document.body.append(host);

    let source, previous, session;
    function updateHint() {
      if (!session) return;
      hint.hidden = !state.darkEnabled ||
        getComputedStyle(document.documentElement).getPropertyValue('--scheme-type').trim() !== 'light';
    }
    function render() {
      a.control.setAttribute('aria-checked', String(state.darkEnabled));
      b.control.setAttribute('aria-checked', String(state.sortEnabled));
      choices.hidden = !state.sortEnabled;
      updateNote();
      for (const input of radios) input.checked = input.value === state.sort;
      status.textContent = (failed ? '' : '✓ ') + message;
      status.className = failed ? 'error' : '';
      updateHint();
    }
    function place() {
      if (!session) return;
      if (source && !source.isConnected) return close(false);
      const rect = source?.getBoundingClientRect();
      const anchored = source?.parentElement?.id === 'afle-gear' && innerHeight - rect.bottom > 250;
      const top = anchored ? rect.bottom + 8 : 12;
      host.style.setProperty('--limit', Math.max(1, innerHeight - top - 12) + 'px');
      const width = host.offsetWidth;
      const left = anchored ? rect.right - width : (innerWidth - width) / 2;
      host.style.left = Math.max(12, Math.min(left, innerWidth - width - 12)) + 'px';
      host.style.top = (anchored ? top : Math.max(12, (innerHeight - host.offsetHeight) / 2)) + 'px';
    }
    function confirmMode(show) {
      main.hidden = show;
      question.hidden = !show;
      place();
      (show ? cancel : reset).focus();
    }
    function close(restore = true) {
      if (!session) return;
      size.disconnect();
      session.abort();
      session = null;
      host.hidden = true;
      source?.setAttribute('aria-expanded', 'false');
      if (restore && previous?.isConnected) previous.focus?.({ preventScroll: true });
      source = previous = null;
    }
    function keyboard(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (main.hidden) confirmMode(false);
        else close();
      } else if (e.key === 'Tab') {
        const first = main.hidden ? cancel : x;
        const last = main.hidden ? confirm : reset;
        if (shadow.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    }
    function open(from) {
      if (session) close();
      source = from;
      previous = from || document.activeElement;
      source?.setAttribute('aria-expanded', 'true');
      session = new AbortController();
      const opts = { signal: session.signal, capture: true };
      document.addEventListener('click', e => {
        if (live.ownClick(e)) return;
        const path = e.composedPath();
        // 外部リンクや入力欄をクリックしたときは相手のフォーカスを奪わない。
        if (!path.includes(host) && !path.includes(source)) close(document.activeElement === host);
      }, opts);
      document.addEventListener('keydown', keyboard, opts);
      window.addEventListener('scroll', place, opts);
      host.hidden = main.hidden = false;
      question.hidden = true;
      size.observe(box);
      feedback('');
      box.scrollTop = 0;
      render();
      place();
      x.focus({ preventScroll: true });
    }
    const size = new ResizeObserver(place);
    return {
      open, close, render, place, updateHint, feedback,
      focused: () => shadow.activeElement,
      restoreFocus: item => { if (session && !main.hidden && item?.isConnected) item.focus({ preventScroll: true }); },
      isOpenFrom: e => !!session && source === e
    };
  }
})();
