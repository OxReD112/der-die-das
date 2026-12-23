/* Validate every existing explicit cloze; --complete also requires the remaining entries. */
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), vm = require('node:vm');
const root = path.resolve(__dirname, '../../..');
const auditDir = path.join(root, 'Documentation/QA');
// (advisor 13.12) The review chain over Documentation/QA/Woerterbuch_* runs only where that folder exists (the Mac);
// without it the checks of the current data below still run, and the skip is printed, never reported as passed.
const hasAudits = fs.existsSync(auditDir);
const CURRENT_FILES = ['german-conjunctions.json','german-adverbs.json','german-adjective-adverbs.json','german-pronouns.json','german-nouns.json','german-verbs.json','german-adjectives.json'];
let audits = [], audit = null, migration = null, nounBatches = [], c1 = null, currentCounts = null;
const replaced = new Set(), historical = new Map();
if (hasAudits) {
audits = fs.readdirSync(auditDir).filter(name => /^Woerterbuch_Cloze_Batch_\d+\.json$/.test(name)).sort().map(name => JSON.parse(fs.readFileSync(path.join(auditDir, name), 'utf8')));
assert(audits.length, 'No batch audits');
audit = audits[0];
const migrationPath=path.join(auditDir,'Woerterbuch_ADJ_ADV_2026-10-07.json');
migration=fs.existsSync(migrationPath)?JSON.parse(fs.readFileSync(migrationPath,'utf8')):null;
for(const id of migration?.replaced_ids || [])replaced.add(id);
if(migration)for(const file of ['german-adjectives.json','german-adverbs.json']){
 const original=JSON.parse(fs.readFileSync(path.join(root,'adj vs adv/card-preparation/before/deutsch-home/worterbuch',file),'utf8'));
 assert.equal(original.length,audit.counts[file]);for(const item of original)historical.set(item.id,item);
}
// Later noun batches extend the historical baseline without rewriting old audits.
nounBatches = fs.readdirSync(auditDir).filter(name => /^Woerterbuch_Nouns_Batch_\d+\.json$/.test(name)).sort()
  .map(name => JSON.parse(fs.readFileSync(path.join(auditDir, name), 'utf8')));
currentCounts = {...(migration?.counts || audit.counts)};
for (const batch of nounBatches) {
  assert.equal(batch.previous_count, currentCounts[batch.file], `Noun batch ${batch.batch}: broken count chain`);
  assert.equal(batch.count, batch.previous_count + batch.records.length);
  const review = JSON.parse(fs.readFileSync(path.join(auditDir, batch.independent_review), 'utf8'));
  assert.equal(review.status, "accepted", `Noun batch ${batch.batch}: independent review not accepted`);
  assert.equal(review.open_findings_count, 0, `Noun batch ${batch.batch}: unresolved findings`);
  assert.deepEqual([...review.reviewed_ids].sort(), [...batch.ids].sort(), `Noun batch ${batch.batch}: incomplete independent review`);
  currentCounts[batch.file] = batch.count;
}
// C1 (15 Oct 2026): 78 adjective/adverb words moved between the three files; its audit
// continues the count chain and replaces the reviewed state of the cards it changed.
const c1Path=path.join(auditDir,'Woerterbuch_ADJ_ADV_C1_2026-10-15.json');
c1=fs.existsSync(c1Path)?JSON.parse(fs.readFileSync(c1Path,'utf8')):null;
if(c1){
 for(const [file,count] of Object.entries(c1.counts_after))currentCounts[file]=count;
 for(const [id,row] of Object.entries(c1.before_records)){replaced.add(id);historical.set(id,row);}
}
// the fixed list used without Documentation/QA must stay the list the audits cover
assert.deepEqual(Object.keys(currentCounts).sort(), [...CURRENT_FILES].sort(), 'audited file list differs from CURRENT_FILES');
}
const window = {};
const context = vm.createContext({window});
vm.runInContext(fs.readFileSync(path.join(root, 'deutsch-home/wortschatz/collection.js'), 'utf8'), context);
let total = 0, marked = 0, missing = 0, excluded = 0;
const expectedExcluded = new Set([...Array.from({length:19}, (_,i) => `pronoun-${String(i+1).padStart(3,"0")}`), "pronoun-037", "pronoun-038"]);
const seen = new Set(), records = new Map();
for (const file of hasAudits ? Object.keys(currentCounts) : CURRENT_FILES) {
  const entries = JSON.parse(fs.readFileSync(path.join(root, 'deutsch-home/worterbuch', file), 'utf8'));
  // Files may grow after their audit (e.g. conjunctions 033/034, 11 Oct 2026); every entry below is still validated.
  if (hasAudits) assert(entries.length >= currentCounts[file], `${file}: entries removed; review baseline`);
  for (const item of entries) {
    total++;
    assert(!seen.has(item.id), `Duplicate ID ${item.id}`); seen.add(item.id); records.set(item.id, item);
    assert.equal(item.wortschatz_excluded === true, expectedExcluded.has(item.id), `${item.id}: unexpected exclusion policy`);
    if (item.wortschatz_excluded === true) {
      assert(!Object.hasOwn(item, 'example_cloze'), `${item.id}: excluded entry unexpectedly annotated`);
      excluded++; continue;
    }
    if (!Object.hasOwn(item, 'example_cloze')) { missing++; continue; }
    const label = `${item.id} (${item.word || item.infinitive})`;
    assert.equal(typeof item.example_cloze, 'string', label);
    const parts = [...item.example_cloze.matchAll(/\{\{c1::([^{}]+)\}\}/g)];
    assert(parts.length, `${label}: no valid answer`);
    for (const [,answer] of parts) {
      assert.equal(answer, answer.trim(), `${label}: surrounding spaces`);
      assert(/[\p{L}\p{N}]/u.test(answer), `${label}: punctuation-only answer`);
      assert(!answer.includes('::'), `${label}: unexpected marker/hint`);
    }
    const revealed = item.example_cloze.replace(/\{\{c1::([^{}]+)\}\}/g, '$1');
    assert(!/[{}]/.test(revealed), `${label}: malformed marker`);
    assert.equal(revealed, item.example_de, `${label}: original sentence changed`);
    for (const lang of ['ru', 'en']) {
      const result = window.WortschatzCollection.normalize({sentence:item.example_cloze, translation:item[`translation_${lang}`], sentenceTranslation:item[`example_${lang}`]});
      assert(result.card, `${label}/${lang}: ${result.reason}`);
      assert.equal(result.card.revealed, item.example_de);
      assert.equal(result.card.target, parts.map(p => p[1]).join(' / '));
      assert.equal(result.card.blank, item.example_cloze.replace(/\{\{c1::([^{}]+)\}\}/g, '_____'));
    }
    marked++;
    for(const extra of item.additional_examples || []) {
      assert.equal(extra.example_cloze.replace(/\{\{c1::([^{}]+)\}\}/g,'$1'),extra.example_de,`${item.id}: additional cloze mismatch`);
      const result=window.WortschatzCollection.normalize({sentence:extra.example_cloze,translation:item.translation_en,sentenceTranslation:extra.example_en});
      assert(result.card,`${item.id}: additional ${result.reason}`);
    }
  }
}
const reviewed = new Set(), approvedCurrent = new Set();
if (hasAudits) {
// A card moved to another file keeps its old ID in alias_ids (umso: adverb-187 -> conjunction-055, 19 Oct 2026);
// its reviewed cloze is checked on the card that carries the alias.
const aliased = new Map();
for (const item of records.values()) for (const old of item.alias_ids || []) { assert(!records.has(old), `${item.id}: alias ${old} still exists`); aliased.set(old, item); }
// Approved meaning patches of existing cards (WN patches, 20 Oct 2026): the audit file holds the
// reviewed new examples; the old audits stay unchanged and are compared with these records instead.
const patchFiles=fs.readdirSync(auditDir).filter(n=>/^Woerterbuch_Card_Patches_\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
const patched=new Map();
for(const n of patchFiles){const pa=JSON.parse(fs.readFileSync(path.join(auditDir,n),'utf8'));
 const review=JSON.parse(fs.readFileSync(path.join(auditDir,pa.independent_review),'utf8'));
 assert.equal(review.verdict,'accepted',`${n}: independent review not accepted`);
 for(const [id,row] of Object.entries(pa.after_records))patched.set(id,row);}
// (G70 step 2, 24 Oct 2026: a patch also replaces the reviewed state of a card in the cloze batches — verb-084, batch 016.)
for (const batch of audits) {
assert.equal(batch.total, audit.total);
assert.deepEqual(batch.counts, audit.counts);
assert.deepEqual(batch.ids, batch.records.map(row => row.id));
for (const row of batch.records) {
  assert(!reviewed.has(row.id), `ID reviewed in multiple batches: ${row.id}`);
  reviewed.add(row.id);
  const item = replaced.has(row.id) ? historical.get(row.id) : (records.get(row.id) || aliased.get(row.id));
  assert(item, `Missing reviewed ID ${row.id}`);
  const expected = !replaced.has(row.id) && patched.get(item.id) || row;
  assert.equal(item.example_cloze, expected.example_cloze);
  assert.equal(item.example_de, expected.example_de);
}
}
for(const id of reviewed)if(!replaced.has(id))approvedCurrent.add(aliased.has(id)?aliased.get(id).id:id);
if(migration)for(const r0 of migration.records){
 const row=patched.get(r0.id)||r0;
 const item=records.get(row.id);assert(item,`Missing migrated ${row.id}`);
 assert.equal(item.example_de,row.example_de);assert.equal(item.example_cloze,row.example_cloze);
 assert.deepEqual(item.additional_examples,row.additional_examples);
 assert(!approvedCurrent.has(row.id),`Duplicate migrated approval ${row.id}`);approvedCurrent.add(row.id);
}
if(c1)for(const r0 of c1.records){
 const row=patched.get(r0.id)||r0;
 const item=records.get(row.id);assert(item,`Missing C1 ${row.id}`);
 assert.equal(item.example_de,row.example_de);assert.equal(item.example_cloze,row.example_cloze);
 assert.deepEqual(item.additional_examples,row.additional_examples);
 assert(!approvedCurrent.has(row.id),`Duplicate C1 approval ${row.id}`);approvedCurrent.add(row.id);
}
// (tests chat 26.11) an approved card patch replaces the reviewed state of a noun batch card too, as for the other audits (WN 198)
for (const batch of nounBatches) for (const r0 of batch.records) {
 const row=patched.get(r0.id)||r0;
 // (WN 398, advisor 23.12) a card merged into another — its id now an alias (noun-1848 → noun-685): found by the alias as in the
 // cloze batches above; its reviewed example was the removed duplicate's, the card it joined keeps its own review
 if (!records.has(row.id) && aliased.has(row.id)) continue;
 const item=records.get(row.id); assert(item, `Missing noun batch entry ${row.id}`);
 assert.equal(item.example_de,row.example_de); assert.equal(item.example_cloze,row.example_cloze);
 assert(!approvedCurrent.has(row.id), `Duplicate noun batch approval ${row.id}`); approvedCurrent.add(row.id);
}
}
// (WN 246 v2, advisor 28.11) the prepositions are in the Wortschatz too: german-prepositions.json is in no cloze audit, so every card
// is checked here — not excluded, a cloze that gives back example_de, a Wortschatz card in RU and EN.
const prepositions = JSON.parse(fs.readFileSync(path.join(root, 'deutsch-home/worterbuch/german-prepositions.json'), 'utf8'));
assert(prepositions.length, 'german-prepositions.json: no cards');
for (const item of prepositions) {
  const label = `${item.id} (${item.word})`;
  assert(!Object.hasOwn(item, 'wortschatz_excluded'), `${label}: wortschatz_excluded is set — a preposition is in the Wortschatz`);
  assert.equal(typeof item.example_cloze, 'string', `${label}: no example_cloze`);
  const parts = [...item.example_cloze.matchAll(/\{\{c1::([^{}]+)\}\}/g)];
  assert(parts.length, `${label}: no valid answer`);
  assert.equal(item.example_cloze.replace(/\{\{c1::([^{}]+)\}\}/g, '$1'), item.example_de, `${label}: the cloze does not give back example_de`);
  for (const lang of ['ru', 'en']) {
    const result = window.WortschatzCollection.normalize({sentence:item.example_cloze, translation:item[`translation_${lang}`], sentenceTranslation:item[`example_${lang}`]});
    assert(result.card, `${label}/${lang}: ${result.reason}`);
    assert.equal(result.card.revealed, item.example_de, `${label}/${lang}`);
    assert.equal(result.card.target, parts.map(p => p[1]).join(' / '), `${label}/${lang}`);
  }
}
if (hasAudits) assert(total >= Object.values(currentCounts).reduce((a,b)=>a+b,0), 'entries removed since the audits');
assert.equal(excluded, expectedExcluded.size);
if (hasAudits) {
// Since 11 Oct 2026 entries without an independent batch review are reported, not failed (296 at that date: adjective-109…399, adverb-223…225, conjunction-032…034).
const unaudited=[...records.values()].filter(i=>Object.hasOwn(i,"example_cloze")&&i.wortschatz_excluded!==true&&!approvedCurrent.has(i.id)).map(i=>i.id);
assert.equal(marked, approvedCurrent.size + unaudited.length);
if(unaudited.length)console.log(`NOTE: ${unaudited.length} validated clozes have no independent batch review: ${unaudited.slice(0,3).join(", ")}${unaudited.length>3?" …":""}`);
} else console.log('audit chain: skipped (no Documentation/QA) — нужен Мак');
if (process.argv.includes('--complete')) assert.equal(missing, 0, `${missing} entries await annotation`);
console.log(`PASS: ${total} entries scanned; ${marked} clozes validated in RU/EN; ${prepositions.length} prepositions; ${excluded} excluded; ${missing} pending. ` + (hasAudits ? `Reviewed batches: ${audits.length}, ${reviewed.size} IDs.` : 'Reviewed batches: not checked (audit chain skipped).'));
