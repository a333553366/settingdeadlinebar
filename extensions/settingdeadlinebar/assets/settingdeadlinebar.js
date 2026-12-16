/* Setting Deadline Bar — storefront runtime
 * 纯前端计时，不请求任何接口
 */
(function () {
  "use strict";

  if (window.__sdbBooted) return;
  window.__sdbBooted = true;

  var BAR_ID = "settingdeadlinebar-top-bar";
  var START_KEY = "settingdeadlinebar_cd_start";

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
