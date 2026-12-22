/* Bibliothek · drawing the reference (22.12.2026, design chat): the blocks of BibliothekReferenceModel.card() as elements —
   the classes and attributes the page, its CSS and its tests know. The only drawing of «Словарная справка» and of the pronoun
   reference: bibliothek.js draws with it, tests/browser/pronoun-reference-qa.cjs too. What the page adds on top (the word read
   aloud, «＋ Zum Wortschatz») comes in as hooks. The app draws the same blocks natively.

   API (window.BibliothekReferenceView):
     draw(root, card, { list, speak, add })
       list  — Meine Wörter's second screen (the word has no id="sheet-word")
       speak — head => …: the word is read aloud on a tap (not for the pronoun reference); leave it out when there is no voice
       add   — () => …: the click of «＋ Zum Wortschatz» (drawn only when card.add) */
(function (root) {
  "use strict";
  const node = (tag, cls, text = null, lang = null) => {
    const el = document.createElement(tag);
    if (cls !== null) el.className = cls;
    if (text !== null) el.textContent = text;
    if (lang) el.lang = lang;
    return el;
  };
  function drawParts(element, parts) {
    element.replaceChildren(...parts.map(part => typeof part === "string" ? document.createTextNode(part)
      : part.mark ? Object.assign(document.createElement("mark"), {className:"dictionary-form-match", textContent:part.text})
      : part.bold ? Object.assign(document.createElement("strong"), {textContent:part.text})
      : Object.assign(document.createElement("span"), {textContent:part.text, lang:part.lang})));
  }
  // a table of forms (Wörterbuch card) or of the pronoun reference (its own cell classes and scroll box)
  function drawTable(block) {
    const pronoun = block.type === "pronoun", cellCls = pronoun ? "" : null;
    const section = node("section", block.type === "verbForms" ? "dictionary-verb-forms" : "dictionary-pronoun-forms");
    if (block.title) section.append(pronoun ? node("h3", "", block.title.text, block.title.lang) : node("h3", null, block.title));
    const scroll = pronoun ? node("div", "pronoun-reference-scroll") : document.createElement("div");
    if (!pronoun) scroll.style.overflowX = "auto";
    scroll.tabIndex = 0; scroll.setAttribute("role", "region"); scroll.setAttribute("aria-label", block.label);
    const table = node("table", "dictionary-table"), thead = document.createElement("thead"), header = document.createElement("tr");
    block.columns.forEach(label => { const cell = node("th", cellCls); cell.scope = "col"; cell.textContent = label; header.append(cell); });
    thead.append(header);
    const tbody = document.createElement("tbody");
    for (const {head, cells} of block.rows) {
      const row = document.createElement("tr"), heading = node("th", cellCls);
      heading.scope = "row"; drawParts(heading, head); row.append(heading);
      for (const parts of cells) { const cell = node("td", cellCls); drawParts(cell, parts); row.append(cell); }
      tbody.append(row);
    }
    table.append(thead, tbody); scroll.append(table); section.append(scroll);
    return section;
  }
  function draw(target, card, { list = false, speak = null, add = null } = {}) {
    if (card.lang) target.lang = card.lang; else target.removeAttribute("lang");
    const pronoun = !!card.pronounReference;
    if (pronoun) target.dataset.pronounReference = card.pronounReference;
    if (card.headword) {
      const head = node("h2", "dictionary-headword");
      if (pronoun || !list) head.id = "sheet-word";
      head.textContent = card.headword.text; if (card.headword.lang) head.lang = card.headword.lang;
      target.append(head);
      // 09.11 (Alena): the word of «Словарная справка» is read aloud on a tap; not the pronoun reference
      if (!pronoun && speak) { head.classList.add("can-speak"); head.addEventListener("click", () => speak(head)); }
    }
    if (card.pos && (pronoun || card.pos.text)) target.append(node("p", "dictionary-pos", card.pos.text, card.pos.lang));
    for (const block of card.blocks) {
      if (block.kind === "title") target.append(node("h3", "pronoun-reference-title", block.text, block.lang));
      else if (block.kind === "translation") target.append(node("p", "dictionary-translation", block.text, block.lang));
      else if (block.kind === "label") target.append(node("p", "dictionary-label", block.text));
      else if (block.kind === "detail" || block.kind === "pattern") {
        const line = node("p", block.perfect ? "dictionary-detail dictionary-perfect" : "dictionary-detail");
        if (block.parts) drawParts(line, block.parts); else { line.textContent = block.text; if (block.lang) line.lang = block.lang; }
        target.append(line);
      } else if (block.kind === "example") {
        const example = node("p", "dictionary-example", block.text);
        example.append(node("span", "dictionary-example-translation", block.translation.text, block.translation.lang));
        if (block.lang) example.lang = block.lang;
        target.append(example);
      } else if (block.kind === "table") target.append(drawTable(block));
    }
    if (card.add) {
      const button = document.createElement("button"); button.className = "dictionary-add"; button.type = "button"; button.textContent = "＋ Zum Wortschatz"; // German, as in Wörterbuch (user 27.10.2026)
      if (card.lang) button.lang = "de";
      if (add) button.addEventListener("click", add);
      target.append(button);
    }
  }
  root.BibliothekReferenceView = { draw };
})(typeof window !== "undefined" ? window : globalThis);
