/* Main forms match immediately. Fallback forms resolve near the viewport only. Which words are mint: vocabulary-model.js. */
(() => {
  "use strict";
  function create(text, toggle, getResolver) {
    const PREF = "deutschReadingHighlightsV1", cache = new Map();
    let visible = true, generation = 0, observer = null, reflexiveObserver = null, active = 0;
    const queue = [];
    try { visible = localStorage.getItem(PREF) !== "0"; } catch (_) {}
    function labelWords() {
      for (const span of text.querySelectorAll(".reading-word")) span.setAttribute("aria-label", `${span.textContent}${visible && span.classList.contains("is-unknown") ? ", marked as unknown" : ""}, tap for translation`);
    }
    function syncVisibility() {
      text.classList.toggle("hide-vocabulary-highlights", !visible);
      const label = visible ? "Hide vocabulary highlights" : "Show vocabulary highlights";
      toggle.setAttribute("aria-pressed",String(visible)); toggle.setAttribute("aria-label",label); toggle.title = label;
      labelWords();
    }
    toggle.addEventListener("click", () => { visible = !visible; try { localStorage.setItem(PREF,visible ? "1" : "0"); } catch (_) {} syncVisibility(); });
    syncVisibility();
    function schedule(job) { queue.push(job); drain(); }
    function drain() {
      while (active < 4 && queue.length) {
        const job = queue.shift(); active++;
        Promise.resolve().then(job).catch(() => {}).finally(() => { active--; drain(); });
      }
    }
    function fallback(word, resolver) {
      const key = String(word).normalize("NFC").trim();
      if (!cache.has(key)) {
        const promise = resolver.resolve(word).then(result => { if (result.error) cache.delete(key); return result; }).catch(error => { cache.delete(key); throw error; });
        cache.set(key,promise);
      }
      return cache.get(key);
    }
    // 22.12.2026: which words are mint — vocabulary-model.js marks (no page); here the spans are lit and looked at near the screen
    async function update(book) {
      const run = ++generation, marks = window.BibliothekVocabularyModel.marks;
      observer?.disconnect(); observer = null; reflexiveObserver?.disconnect(); reflexiveObserver = null; queue.length = 0;
      if (!book) return;
      const records = await window.BibliothekVocabulary.list(book.id);
      const resolver = await getResolver();
      const state = await marks.prepare(records, resolver, book.chapterIndex || 0);
      if (run !== generation) return;
      function apply(span, marked) {
        span.classList.toggle("is-unknown",marked);
        span.setAttribute("aria-label", `${span.textContent}${visible && marked ? ", marked as unknown" : ""}, tap for translation`);
      }
      const words = spans => spans.map(span => ({ word: span.textContent, offset: Number(span.dataset.tokenOffset) }));
      const pending = new Map();
      for (const paragraph of text.querySelectorAll("[data-paragraph]")) {
        const spans = [...paragraph.querySelectorAll(".reading-word")];
        const found = marks.paragraph(state, { index: paragraph.dataset.paragraph, text: paragraph.textContent, words: words(spans) });
        const marked = new Set(found.marked), later = new Set(found.pending);
        for (const span of spans) apply(span, marked.has(Number(span.dataset.tokenOffset)));
        if (later.size) pending.set(paragraph, spans.filter(span => later.has(Number(span.dataset.tokenOffset))));
      }
      // Discover additional reflexive occurrences only near the reading viewport.
      // Checking pronouns once per paragraph replaces a lookup on every word
      // of the entire chapter after each bookmark change.
      if (resolver.matchReflexive && state.verb) {
        reflexiveObserver = new IntersectionObserver(entries => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            reflexiveObserver?.unobserve(entry.target);
            schedule(async () => {
              const paragraph = entry.target, spans = [...paragraph.querySelectorAll(".reading-word")];
              await marks.reflexive(state, { index: paragraph.dataset.paragraph, text: paragraph.textContent, words: words(spans) }, {
                stale: () => run !== generation || !paragraph.isConnected,
                selection: location => window.BibliothekMeaningSelections.get({ bookId: book.id, location }).catch(() => null),
                mark: offset => { for (const span of spans) if (Number(span.dataset.tokenOffset) === offset) apply(span, true); }
              });
            });
          }
        }, {rootMargin:"600px 0px"});
        for (const paragraph of text.querySelectorAll("[data-paragraph]")) if (marks.hasReflexive(state, paragraph.textContent)) reflexiveObserver.observe(paragraph);
      }
      if (!pending.size) return;
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer?.unobserve(entry.target);
          const spans = pending.get(entry.target) || [];
          for (const span of spans) schedule(async () => {
            if (run !== generation) return;
            const result = await fallback(span.textContent,resolver);
            if (run !== generation || !span.isConnected) return;
            if (marks.fallback(state, result)) apply(span,true);
          });
        }
      }, {rootMargin:"600px 0px"});
      for (const paragraph of pending.keys()) observer.observe(paragraph);
    }
    function cancel() { generation++; observer?.disconnect(); observer = null; reflexiveObserver?.disconnect(); reflexiveObserver = null; queue.length = 0; }
    return Object.freeze({update,cancel});
  }
  window.BibliothekHighlights = Object.freeze({create});
})();
