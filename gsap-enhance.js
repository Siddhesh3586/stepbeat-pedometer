/* StepBeat GSAP — race-start personality: bib card drops in like a
   starter's stamp, panels slide in from alternating lanes.
   No-op without GSAP / with reduced motion. Never hides content. */
(function () {
  if (!window.gsap || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var gsap = window.gsap;
  if (window.ScrollTrigger) gsap.registerPlugin(window.ScrollTrigger);

  gsap.from(".track h1", { x: -46, opacity: 0, duration: 0.85, ease: "power4.out" });
  gsap.from(".lede", { x: -30, opacity: 0, duration: 0.8, delay: 0.12, ease: "power3.out" });
  gsap.from("#bibCard", { y: -34, rotation: -1.6, opacity: 0, duration: 0.9, delay: 0.18, ease: "back.out(1.5)" });
  gsap.from(".controls .btn", { y: 22, opacity: 0, duration: 0.6, delay: 0.4, stagger: 0.09, ease: "power3.out" });

  document.querySelectorAll(".reveal").forEach(function (el, i) {
    gsap.from(el, {
      x: i % 2 === 0 ? -38 : 38, opacity: 0, duration: 0.75, ease: "power3.out",
      scrollTrigger: window.ScrollTrigger ? { trigger: el, start: "top 88%" } : undefined
    });
  });
})();
