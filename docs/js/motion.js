(function (global) {
  "use strict";

  var root = global.HuaiEcoHydro = global.HuaiEcoHydro || {};
  var gsap = global.gsap || null;
  var reduceMotion = false;

  if (gsap && typeof gsap.matchMedia === "function") {
    var mm = gsap.matchMedia();
    mm.add(
      {
        reduce: "(prefers-reduced-motion: reduce)"
      },
      function (context) {
        reduceMotion = Boolean(context && context.conditions && context.conditions.reduce);
      }
    );
  } else if (global.matchMedia) {
    reduceMotion = global.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function hasGsap() {
    return Boolean(gsap && !reduceMotion);
  }

  /**
   * Animate the 3D globe intro header and optional active picker card.
   */
  function playGlobeEntrance() {
    var banner = document.querySelector(".globe-banner");
    var picker = document.querySelector(".globe-picker.is-active");
    if (!hasGsap()) {
      if (banner) {
        banner.style.opacity = "1";
        banner.style.visibility = "visible";
      }
      return null;
    }

    var tl = gsap.timeline({ defaults: { duration: 0.65, ease: "power3.out" } });
    tl.addLabel("banner", 0);
    if (banner) {
      tl.fromTo(
        banner,
        { y: 16, autoAlpha: 0 },
        { y: 0, autoAlpha: 1, clearProps: "transform" },
        "banner"
      );
    }
    if (picker) {
      tl.addLabel("picker", 0.14);
      tl.fromTo(
        picker,
        { x: 24, autoAlpha: 0 },
        { x: 0, autoAlpha: 1, clearProps: "transform" },
        "picker"
      );
    }
    return tl;
  }

  /**
   * Reveal the globe picker panel smoothly when entering pick phase.
   */
  function playGlobePicker(pickerEl) {
    if (!pickerEl) return null;
    pickerEl.classList.add("is-active");
    if (!hasGsap()) {
      pickerEl.style.opacity = "1";
      pickerEl.style.visibility = "visible";
      return null;
    }
    return gsap.fromTo(
      pickerEl,
      { x: 24, autoAlpha: 0 },
      { x: 0, autoAlpha: 1, duration: 0.55, ease: "power3.out", overwrite: "auto", clearProps: "transform" }
    );
  }

  /**
   * Choreographed reveal of the main workbench: topbar -> overview ribbon -> cards.
   */
  function playWorkbenchReveal() {
    if (!hasGsap()) return null;

    var tl = gsap.timeline({ defaults: { duration: 0.52, ease: "power3.out" } });
    tl.addLabel("header", 0)
      .addLabel("ribbon", 0.08)
      .addLabel("panels", 0.18);

    var topbar = document.querySelector(".topbar");
    var ribbonItems = document.querySelectorAll(".overview-ribbon .ribbon-item");
    var cards = document.querySelectorAll(".workbench .card");

    if (topbar) {
      tl.fromTo(
        topbar,
        { y: -12, autoAlpha: 0 },
        { y: 0, autoAlpha: 1, clearProps: "transform,opacity,visibility" },
        "header"
      );
    }
    if (ribbonItems.length) {
      tl.fromTo(
        ribbonItems,
        { y: 12, autoAlpha: 0 },
        { y: 0, autoAlpha: 1, stagger: 0.05, clearProps: "transform,opacity,visibility" },
        "ribbon"
      );
    }
    if (cards.length) {
      tl.fromTo(
        cards,
        { y: 16, autoAlpha: 0 },
        { y: 0, autoAlpha: 1, stagger: 0.07, clearProps: "transform,opacity,visibility" },
        "panels"
      );
    }
    return tl;
  }

  /**
   * GPU-accelerated 60fps tooltip follower using gsap.quickTo on x/y transforms.
   */
  function createTooltipFollower(el) {
    if (!el) {
      return { show: function () {}, hide: function () {} };
    }

    var visible = false;
    var xTo = hasGsap() ? gsap.quickTo(el, "x", { duration: 0.14, ease: "power3.out" }) : null;
    var yTo = hasGsap() ? gsap.quickTo(el, "y", { duration: 0.14, ease: "power3.out" }) : null;

    function show(x, y) {
      if (!hasGsap()) {
        el.style.transform = "translate3d(" + Math.round(x) + "px," + Math.round(y) + "px,0)";
        el.style.opacity = "1";
        el.style.visibility = "visible";
        visible = true;
        return;
      }
      if (!visible) {
        gsap.set(el, { x: x, y: y });
        gsap.to(el, { autoAlpha: 1, duration: 0.15, ease: "power2.out", overwrite: "auto" });
        visible = true;
      } else {
        xTo(x);
        yTo(y);
      }
    }

    function hide() {
      if (!visible) return;
      visible = false;
      if (!hasGsap()) {
        el.style.opacity = "0";
        el.style.visibility = "hidden";
        return;
      }
      gsap.to(el, { autoAlpha: 0, duration: 0.14, ease: "power2.in", overwrite: "auto" });
    }

    return { show: show, hide: hide };
  }

  /**
   * Smooth numeric roll-up transition for KPI readouts.
   */
  function tweenNumber(el, targetVal, formatter) {
    if (!el) return;
    var fmt = typeof formatter === "function" ? formatter : function (v) { return String(v); };

    if (!Number.isFinite(targetVal)) {
      if (el._numTween) {
        el._numTween.kill();
        el._numTween = null;
      }
      el._motionNum = undefined;
      el.textContent = fmt(targetVal);
      return;
    }

    if (!hasGsap()) {
      el._motionNum = targetVal;
      el.textContent = fmt(targetVal);
      return;
    }

    var startVal = Number.isFinite(el._motionNum) ? el._motionNum : targetVal * 0.78;
    if (el._numTween) el._numTween.kill();

    var proxy = { val: startVal };
    el._numTween = gsap.to(proxy, {
      val: targetVal,
      duration: 0.42,
      ease: "power2.out",
      overwrite: "auto",
      onUpdate: function () {
        el._motionNum = proxy.val;
        el.textContent = fmt(proxy.val);
      },
      onComplete: function () {
        el._motionNum = targetVal;
        el.textContent = fmt(targetVal);
        el._numTween = null;
      }
    });
  }

  /**
   * Subtle tactile feedback pulse on interactive card or pill updates.
   */
  function pulseElement(el) {
    if (!el || !hasGsap()) return null;
    return gsap.fromTo(
      el,
      { scale: 0.985 },
      { scale: 1, duration: 0.28, ease: "power2.out", overwrite: "auto", clearProps: "transform" }
    );
  }

  /**
   * Coordinated modal open transition.
   */
  function openModal(backdropEl) {
    if (!backdropEl) return null;
    backdropEl.classList.add("is-open");
    var card = backdropEl.querySelector(".modal-card");
    if (!hasGsap()) {
      backdropEl.style.opacity = "1";
      backdropEl.style.visibility = "visible";
      if (card) {
        card.style.opacity = "1";
        card.style.visibility = "visible";
      }
      return null;
    }

    var tl = gsap.timeline();
    tl.fromTo(
      backdropEl,
      { autoAlpha: 0 },
      { autoAlpha: 1, duration: 0.2, ease: "power2.out", overwrite: "auto" },
      0
    );
    if (card) {
      tl.fromTo(
        card,
        { y: 18, scale: 0.97, autoAlpha: 0 },
        { y: 0, scale: 1, autoAlpha: 1, duration: 0.32, ease: "power3.out", overwrite: "auto", clearProps: "transform" },
        0.04
      );
    }
    return tl;
  }

  /**
   * Coordinated modal close transition.
   */
  function closeModal(backdropEl) {
    if (!backdropEl || !backdropEl.classList.contains("is-open")) return null;
    var card = backdropEl.querySelector(".modal-card");
    if (!hasGsap()) {
      backdropEl.classList.remove("is-open");
      return null;
    }

    var tl = gsap.timeline({
      onComplete: function () {
        backdropEl.classList.remove("is-open");
        gsap.set(backdropEl, { clearProps: "opacity,visibility" });
        if (card) gsap.set(card, { clearProps: "transform,opacity,visibility" });
      }
    });
    if (card) {
      tl.to(card, { y: 10, scale: 0.98, autoAlpha: 0, duration: 0.18, ease: "power2.in", overwrite: "auto" }, 0);
    }
    tl.to(backdropEl, { autoAlpha: 0, duration: 0.2, ease: "power2.in", overwrite: "auto" }, 0.02);
    return tl;
  }

  /**
   * Animated toast notification with clean overwrite and auto-dismiss.
   */
  var toastHideTween = null;
  function showToast(toastEl, msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;

    if (!hasGsap()) {
      toastEl.style.opacity = "1";
      toastEl.style.visibility = "visible";
      toastEl.style.transform = "translate3d(0,0,0)";
      clearTimeout(toastEl._timer);
      toastEl._timer = setTimeout(function () {
        toastEl.style.opacity = "0";
        toastEl.style.visibility = "hidden";
      }, 2800);
      return;
    }

    if (toastHideTween) {
      toastHideTween.kill();
      toastHideTween = null;
    }
    gsap.fromTo(
      toastEl,
      { y: 14, autoAlpha: 0 },
      { y: 0, autoAlpha: 1, duration: 0.28, ease: "power3.out", overwrite: true }
    );
    toastHideTween = gsap.to(toastEl, {
      y: 8,
      autoAlpha: 0,
      delay: 2.65,
      duration: 0.24,
      ease: "power2.in",
      onComplete: function () {
        toastHideTween = null;
      }
    });
  }

  root.Motion = {
    playGlobeEntrance: playGlobeEntrance,
    playGlobePicker: playGlobePicker,
    playWorkbenchReveal: playWorkbenchReveal,
    createTooltipFollower: createTooltipFollower,
    tweenNumber: tweenNumber,
    pulseElement: pulseElement,
    openModal: openModal,
    closeModal: closeModal,
    showToast: showToast
  };
})(typeof window !== "undefined" ? window : globalThis);
