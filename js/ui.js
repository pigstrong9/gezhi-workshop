/* 格纸工坊 - 轻量 UI 层：Tabs 状态、Modal、Tooltip（无第三方运行时依赖） */
(function () {
  'use strict';
  var GZ = (window.GZ = window.GZ || {});

  /* ---------------- Tooltip ---------------- */
  var tipEl = null;
  var tipTimer = 0;
  var hoverTrigger = null;
  var focusTrigger = null;
  var activeTrigger = null;

  function getTip() {
    if (!tipEl) tipEl = document.getElementById('gzTooltip');
    return tipEl;
  }

  function hideTooltip() {
    clearTimeout(tipTimer);
    tipTimer = 0;
    hoverTrigger = null;
    focusTrigger = null;
    if (activeTrigger) activeTrigger.removeAttribute('aria-describedby');
    activeTrigger = null;
    var el = getTip();
    if (el) el.hidden = true;
  }

  function showTooltip(trigger) {
    var el = getTip();
    var text = trigger && trigger.getAttribute('data-tooltip');
    if (!el || !text) return;
    activeTrigger = trigger;
    el.textContent = text;
    el.hidden = false;
    el.setAttribute('data-placement', 'top');

    var r = trigger.getBoundingClientRect();
    var tw = el.offsetWidth;
    var th = el.offsetHeight;
    var left = r.left + r.width / 2 - tw / 2;
    var top = r.top - th - 8;
    if (top < 8) {
      top = r.bottom + 8;
      el.setAttribute('data-placement', 'bottom');
    }
    left = Math.max(8, Math.min(left, window.innerWidth - tw - 8));
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    trigger.setAttribute('aria-describedby', 'gzTooltip');
  }

  function scheduleTooltip(trigger) {
    if (hoverTrigger === trigger) return;
    hideTooltip();
    hoverTrigger = trigger;
    tipTimer = setTimeout(function () { showTooltip(trigger); }, 320);
  }

  function closestTooltip(node) {
    return node && node.closest ? node.closest('[data-tooltip]') : null;
  }

  function initTooltip() {
    document.addEventListener('mouseover', function (e) {
      var trigger = closestTooltip(e.target);
      if (trigger) scheduleTooltip(trigger);
    });
    document.addEventListener('mouseout', function (e) {
      var trigger = closestTooltip(e.target);
      if (!trigger || trigger !== hoverTrigger) return;
      if (e.relatedTarget && trigger.contains(e.relatedTarget)) return;
      hideTooltip();
    });
    document.addEventListener('focusin', function (e) {
      var trigger = closestTooltip(e.target);
      if (!trigger) return;
      hideTooltip();
      focusTrigger = trigger;
      showTooltip(trigger);
    });
    document.addEventListener('focusout', function (e) {
      var trigger = closestTooltip(e.target);
      if (trigger && trigger === focusTrigger) hideTooltip();
    });
    document.addEventListener('click', hideTooltip, true);
    window.addEventListener('scroll', hideTooltip, true);
    window.addEventListener('resize', hideTooltip);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') hideTooltip();
    });
  }

  /* ---------------- Modal ---------------- */
  var modalResolve = null;

  function getModal() {
    return document.getElementById('gzModal');
  }

  function closeModal(value) {
    var dialog = getModal();
    if (!dialog) return;
    var resolve = modalResolve;
    modalResolve = null;
    if (dialog.open) dialog.close();
    if (resolve) resolve(value);
  }

  function makeModalBody(content) {
    var body = document.createElement('div');
    if (!content) return body;
    if (content.nodeType) {
      body.appendChild(content);
      return body;
    }
    String(content).split('\n').forEach(function (line) {
      var p = document.createElement('p');
      p.textContent = line;
      body.appendChild(p);
    });
    return body;
  }

  function openModal(options) {
    var dialog = getModal();
    var opts = options || {};
    if (!dialog) return Promise.resolve(null);

    if (typeof dialog.showModal !== 'function') {
      if (opts.confirmValue !== undefined) {
        return Promise.resolve(window.confirm(opts.title + '\n\n' + (opts.text || '')) ? opts.confirmValue : null);
      }
      window.alert(opts.title + '\n\n' + (opts.text || ''));
      return Promise.resolve(null);
    }

    if (dialog.open) closeModal(null);

    var titleEl = document.getElementById('gzModalTitle');
    var bodyEl = dialog.querySelector('.modal__body');
    var footerEl = dialog.querySelector('.modal__footer');
    if (titleEl) titleEl.textContent = opts.title || '';
    bodyEl.replaceChildren();
    footerEl.replaceChildren();
    bodyEl.appendChild(makeModalBody(opts.body));

    var actions = opts.actions || [{ label: '关闭', value: null, variant: 'secondary' }];
    actions.forEach(function (action) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'button button--sm ' + (
        action.variant === 'primary' ? 'button--primary' :
        action.variant === 'danger' ? 'button--danger' : 'button--secondary'
      );
      btn.textContent = action.label;
      btn.addEventListener('click', function () { closeModal(action.value); });
      footerEl.appendChild(btn);
    });

    return new Promise(function (resolve) {
      modalResolve = resolve;
      dialog.showModal();
      var first = footerEl.querySelector('.button--primary, .button--danger, .button--secondary') ||
        dialog.querySelector('[data-modal-close]');
      if (first) first.focus();
    });
  }

  function confirmModal(options) {
    var opts = options || {};
    return openModal({
      title: opts.title || '请确认',
      body: opts.body || opts.message || '',
      confirmValue: true,
      actions: [
        { label: opts.cancelLabel || '取消', value: null, variant: 'secondary' },
        { label: opts.confirmLabel || '继续', value: true, variant: opts.danger ? 'danger' : 'primary' }
      ]
    }).then(function (value) { return value === true; });
  }

  function initModal() {
    var dialog = getModal();
    if (!dialog) return;
    dialog.addEventListener('cancel', function (e) {
      e.preventDefault();
      closeModal(null);
    });
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) closeModal(null);
    });
    Array.prototype.forEach.call(dialog.querySelectorAll('[data-modal-close]'), function (btn) {
      btn.addEventListener('click', function () { closeModal(null); });
    });
    dialog.addEventListener('close', function () {
      if (!modalResolve) return;
      var resolve = modalResolve;
      modalResolve = null;
      resolve(null);
    });
  }

  /* ---------------- Tabs ---------------- */
  /* HeroUI Tabs 组件类同时用于桌面模式切换（.gz-mode-tabs）与移动端底部
   * 视图切换（.gz-mobile-tabs），这里统一同步 ARIA 状态与键盘左右键切换。 */
  var TABS_SELECTOR = '.gz-mode-tabs .tabs__tab, .gz-mobile-tabs .tabs__tab';
  var TABS_LISTS = '.gz-mode-tabs, .gz-mobile-tabs';
  function syncTabs() {
    var tabs = document.querySelectorAll(TABS_SELECTOR);
    Array.prototype.forEach.call(tabs, function (tab) {
      var selected = tab.classList.contains('active') || tab.getAttribute('aria-selected') === 'true';
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.setAttribute('data-selected', selected ? 'true' : 'false');
      tab.tabIndex = selected ? 0 : -1;
    });
  }

  function initTabs() {
    Array.prototype.forEach.call(document.querySelectorAll(TABS_LISTS), function (list) {
      list.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        var tabs = Array.prototype.slice.call(list.querySelectorAll('.tabs__tab'));
        var index = tabs.indexOf(document.activeElement);
        if (index < 0) return;
        e.preventDefault();
        var next = tabs[(index + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
        next.focus();
        next.click();
      });
    });
  }

  function init() {
    initTooltip();
    initModal();
    initTabs();
    syncTabs();
  }

  GZ.UI = {
    openModal: openModal,
    closeModal: closeModal,
    confirm: confirmModal,
    syncTabs: syncTabs,
    hideTooltip: hideTooltip
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
