/* Setting Deadline Bar — storefront runtime
 * 纯前端计时，不请求任何接口
 */
(function () {
  "use strict";

  if (window.__sdbBooted) return;
  window.__sdbBooted = true;

  var BAR_ID = "settingdeadlinebar-top-bar";
  var START_KEY = "settingdeadlinebar_cd_start";

  /* 可能成为全屏遮罩/抽屉的浮层候选（类名或 id 含这些关键字） */
  var OVERLAY_SELECTOR = [
    "dialog[open]",
    '[aria-modal="true"]',
    '[role="dialog"]',
    "cart-drawer",
    '[class*="drawer" i]',
    '[id*="drawer" i]',
    '[class*="modal" i]',
    '[id*="modal" i]',
    '[class*="overlay" i]',
    '[id*="overlay" i]',
    '[class*="popup" i]',
    '[id*="popup" i]',
    '[class*="backdrop" i]',
    '[id*="backdrop" i]',
    '[class*="lightbox" i]',
    '[id*="lightbox" i]'
  ].join(",");

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function boot() {
    var bar = document.getElementById(BAR_ID);
    if (!bar) return;

    var msgKey = bar.dataset.msgKey || "default";
    var storageKey = "settingdeadlinebar_dismissed_" + msgKey;
    var dismissible = bar.dataset.dismissible === "true";

    if (dismissible) {
      try {
        if (window.sessionStorage.getItem(storageKey) === "1") return;
      } catch (e) {}
    }

    if (document.body && bar.parentNode !== document.body) {
      document.body.insertBefore(bar, document.body.firstChild);
    }

    bar.style.display = "block";

    initOverlayGuard(bar);

    var closeBtn = bar.querySelector("[data-close]");
    if (closeBtn) {
      closeBtn.addEventListener("click", function () {
        bar.style.display = "none";
        try {
          window.sessionStorage.setItem(storageKey, "1");
        } catch (e) {}
      });
    }

    var timer = bar.querySelector("[data-countdown]");
    if (timer) initCountdown(bar, timer);
  }

  /* 吸顶栏与浮层的层级协调：
   * 吸顶栏 z-index 较高（避免被主题粘性头部盖住），
   * 当购物车抽屉/弹层等全屏浮层打开时，临时让出层级回到普通文档流，
   * 浮层关闭后自动恢复吸顶。
   */
  function initOverlayGuard(bar) {
    if (!bar || bar.dataset.sticky !== "true") return;

    var scheduled = false;

    function overlayOpen() {
      var vw = window.innerWidth || document.documentElement.clientWidth;
      var vh = window.innerHeight || document.documentElement.clientHeight;
      var nodes;
      try {
        nodes = document.querySelectorAll(OVERLAY_SELECTOR);
      } catch (e) {
        nodes = [];
      }

      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (el === bar || bar.contains(el)) continue;

        var cs = window.getComputedStyle(el);
        if (cs.position !== "fixed" && cs.position !== "absolute") continue;
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        if (cs.pointerEvents === "none" || parseFloat(cs.opacity) === 0) continue;

        var r = el.getBoundingClientRect();
        // 必须是几乎铺满视口的浮层/遮罩
        if (r.width < vw * 0.9 || r.height < vh * 0.9) continue;
        if (r.top > 2 || r.left > 2 || r.bottom < vh - 2 || r.right < vw - 2) continue;
        return true;
      }

      // 兜底：主题用 overflow:hidden 锁滚动表示有浮层打开
      var body = document.body;
      var root = document.documentElement;
      if (body && (body.classList.contains("overflow-hidden") || root.classList.contains("overflow-hidden"))) {
        return true;
      }
      if (body && body.style.overflow === "hidden") return true;

      return false;
    }

    function update() {
      scheduled = false;
      bar.classList.toggle("is-behind", overlayOpen());
    }

    function schedule() {
      if (scheduled) return;
      scheduled = true;
      window.setTimeout(update, 80);
    }

    update();

    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    document.addEventListener("click", schedule, true);
    document.addEventListener("keydown", schedule, true);
    document.addEventListener("shopify:section:load", schedule);
    document.addEventListener("cart:updated", schedule);

    if (window.MutationObserver) {
      var mo = new MutationObserver(schedule);
      mo.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "style", "open", "hidden", "aria-hidden"]
      });
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class", "style"]
      });
    }

    window.setInterval(schedule, 700);
  }

  function initCountdown(bar, el) {
    var mode = el.dataset.mode;
    var minutes = parseInt(el.dataset.minutes, 10) || 15;
    var reset = el.dataset.reset === "true";
    var expiredAction = el.dataset.expiredAction || "hide";

    function resolveEnd() {
      if (mode === "evergreen") {
        var start = parseInt(window.localStorage.getItem(START_KEY) || "", 10);
        if (!start || isNaN(start)) {
          start = Date.now();
          try {
            window.localStorage.setItem(START_KEY, String(start));
          } catch (e) {}
        }
        var end = start + minutes * 60000;
        if (Date.now() >= end && reset) {
          start = Date.now();
          try {
            window.localStorage.setItem(START_KEY, String(start));
          } catch (e) {}
          end = start + minutes * 60000;
        }
        return end;
      }

      var t = new Date(el.dataset.endsAt).getTime();
      return isNaN(t) ? null : t;
    }

    function setUnit(unit, value) {
      var node = el.querySelector('[data-unit="' + unit + '"]');
      if (node) node.textContent = pad(value);
    }

    function finish() {
      if (expiredAction === "show") {
        var clock = el.querySelector("[data-clock]");
        var expired = el.querySelector("[data-expired]");
        if (clock) clock.hidden = true;
        if (expired) expired.hidden = false;
        bar.classList.remove("is-urgent");
      } else {
        bar.style.display = "none";
      }
    }

    function render() {
      var end = resolveEnd();
      if (end === null) {
        bar.style.display = "none";
        return false;
      }

      var left = end - Date.now();
      if (left <= 0) {
        finish();
        return false;
      }

      var total = Math.floor(left / 1000);
      var d = Math.floor(total / 86400);
      var h = Math.floor((total % 86400) / 3600);
      var m = Math.floor((total % 3600) / 60);
      var s = total % 60;

      var dayCell = el.querySelector('[data-cell="d"]');
      if (dayCell) dayCell.hidden = d === 0;

      setUnit("d", d);
      setUnit("h", h);
      setUnit("m", m);
      setUnit("s", s);

      if (left <= 60000) {
        bar.classList.add("is-urgent");
      } else {
        bar.classList.remove("is-urgent");
      }

      return true;
    }

    if (render()) {
      var tick = window.setInterval(function () {
        if (!render()) window.clearInterval(tick);
      }, 1000);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
