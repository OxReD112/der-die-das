"""English dictionary (dictionary-de-json): data from the full Kaikki EN export that the Lector dataset lacks
(split plan, step 2 — Alena 21.12.2026, claude/DATA_KAIKKI_DERIVATIONS_2026-12-21_RU.md).

1. Feminine forms (decision 21.12, variant B: one place for the link): the Lector dataset already has inflection rows
   [ärztin, arzt, "feminine"] (4 923 of the 5 440 pairs the export gives); the missing pairs are added as rows of the same kind
   [feminine form, masculine noun, "feminine"] (Parfümeur → Parfümeurin). Pairs: `forms` of a masculine Kaikki noun with the tag
   «feminine», and Kaikki nouns glossed «female / feminine equivalent of X». The masculine noun must have a record with senses.
   The row goes to the record of the feminine form (created as an inflection-only record if there is none).
2. Whole words missing in the dictionary: Kaikki nouns and verbs of ONE word (no space, no dot) with at least one sense that is not a
   form / alternative form, whose lower-case key has no record with senses. Record in the Lector layout:
   entries [key, null, ipa, etymology, noun {"g"} or null, aux]; senses [id, key, pos, gloss (last gloss of the sense), sort_order,
   gender]; inflections [form, lemma, tags] from the Kaikki `forms` (one-word forms; table / template / auxiliary rows and the lemma
   itself left out; first row of a form wins; tags in source order). Inflection rows go ONLY to keys that have no record yet, so no
   existing word gets a new reading (counted in the report). Sense ids from 90 000 001.
   A new key of a noun form also gets the form line the Lector records have (advisor 21.12: der Ebenholzbäume, des Bühnenbildes):
   entries [form, null, null, null]; senses [id, form, "noun", "<cases> <number> of <Lemma>", sort_order], one line per number, cases
   in the order nominative/accusative/dative/genitive («nominative/accusative/genitive plural of Ebenholzbaum»), from the rows of the
   declension table that carry a case and a number (definite / rare / uncommon dropped). Without such rows the head row
   («genitive» -> «genitive singular of», «plural» -> «plural of»). A noun declined like an adjective (rows of a strong / weak / mixed
   declension: Untote) gives no line at all: the case of its forms depends on the article. Sense ids of form lines from 95 000 001.
   «agent noun of», «nominalization of» are not taken over as a feature (decision 21.12).
The added keys and rows are listed in kaikki-supplement-keys.json; a new run first takes them out, so the step can be rebuilt from the
export. Same input -> same bytes. Glosses go through clean_glosses.clean (service lines dropped, wiki markup out).
  python3 "deutsch-home/open data/tools/add_kaikki_supplement.py" --dump kaikki.org-dictionary-German.jsonl.zip   (release External-dic)
"""
import argparse, collections, hashlib, io, json, pathlib, zipfile

from clean_glosses import clean   # service lines / wiki markup (advisor 21.12): a sense with nothing left is not taken

ROOT = pathlib.Path(__file__).resolve().parents[3]
DICT = ROOT / 'deutsch-home/open data/dictionary-de-json'
KEYS = DICT / 'kaikki-supplement-keys.json'
VERSION = '2.5.0'
OFFSET = 90000000
FORM_OFFSET = 95000000
CASES = ('nominative', 'accusative', 'dative', 'genitive')
ADJ_DECL = {'strong', 'weak', 'mixed'}
SKIP = {'table-tags', 'inflection-template', 'auxiliary', 'class', 'romanization', 'multiword-construction'}
GENDER = {'masculine': 'm', 'feminine': 'f', 'neuter': 'n'}
enc = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':')).encode()


def fnv(s):
    h = 2166136261
    for b in s.encode('utf-8'): h = ((h ^ b) * 16777619) & 0xffffffff
    return h


WORD_SENSE = ('female equivalent of', 'feminine equivalent of', 'male equivalent of', 'agent noun of', 'nominalization of', 'gerund of',
              'diminutive of')   # own words that Kaikki tags «form-of»: taken as words (the gloss as is), not as a feature


def lemma_sense(s):
    if not s.get('glosses') or clean(s['glosses'][-1]) is None: return False
    if s['glosses'][-1].startswith(WORD_SENSE) or s['glosses'][0].startswith(WORD_SENSE): return True
    return not s.get('form_of') and not s.get('alt_of') and 'form-of' not in s.get('tags', []) and 'alt-of' not in s.get('tags', [])


def read_dump(path):
    z = zipfile.ZipFile(path); name = [n for n in z.namelist() if n.endswith('.jsonl')][0]
    fem = collections.defaultdict(list); lemmas = {}
    for line in io.TextIOWrapper(z.open(name), encoding='utf-8'):
        if '"lang_code": "de"' not in line: continue
        d = json.loads(line)
        if d.get('lang_code') != 'de' or d.get('pos') not in ('noun', 'verb'): continue
        w, pos, senses = d['word'], d['pos'], d.get('senses', [])
        if pos == 'noun':
            if 'masculine' in {t for s in senses for t in s.get('tags', [])} | set(d.get('tags', [])):
                for f in d.get('forms', []):
                    if 'feminine' in f.get('tags', []) and f.get('form') and ' ' not in f['form']: fem[w].append(f['form'])
            for s in senses:
                for g in s.get('glosses', []):
                    for pre in ('female equivalent of ', 'feminine equivalent of '):
                        if g.startswith(pre):
                            for fo in s.get('form_of', []) or []:
                                if fo.get('word'): fem[fo['word']].append(w)
        if ' ' in w or '.' in w or not any(lemma_sense(s) for s in senses): continue
        if (w, pos) not in lemmas: lemmas[(w, pos)] = d          # first entry of a word + part of speech
    fem = {m: list(dict.fromkeys(v)) for m, v in fem.items()}
    return fem, lemmas, name


def form_lines(d):
    """form key -> the form lines of a Kaikki noun d (see the docstring, 2)."""
    table, head = collections.defaultdict(lambda: collections.defaultdict(set)), collections.defaultdict(set)
    if any(set(f.get('tags', [])) & ADJ_DECL for f in d.get('forms', [])): return {}     # declined like an adjective: no line at all
    for f in d.get('forms', []):
        form, t = f.get('form'), set(f.get('tags', []))
        if not form or ' ' in form or t & SKIP or t & ADJ_DECL: continue
        num = t & {'singular', 'plural'}; case = t & set(CASES)
        if len(num) == 1 and case: table[form.lower()][num.pop()] |= case
        elif not num and t & {'genitive'} == t - {'rare', 'uncommon'} and case: head[form.lower()].add(('singular', 'genitive'))
        elif num == {'plural'} and not case: head[form.lower()].add(('plural', None))
    out = {}
    for k in sorted(set(table) | set(head)):
        if k in table:
            out[k] = [f"{'/'.join(c for c in CASES if c in table[k][n])} {n} of {d['word']}" for n in ('singular', 'plural') if n in table[k]]
        else:
            out[k] = [f"genitive singular of {d['word']}" if n == 'singular' else f"plural of {d['word']}" for n, _ in sorted(head[k], reverse=True)]
    return out


def new_record(ds, ids):
    """One record for one lower-case key: the Kaikki nouns and verbs of that word (Essen / essen), senses in that order."""
    key = ds[0]['word'].lower(); entry = [key, None, None, None]; senses = []; infl, seen = [], set()
    for d in ds:
        pos = d['pos']
        tags = set(d.get('tags', [])) | {t for s in d['senses'] for t in s.get('tags', [])}
        g = ''.join(v for k, v in GENDER.items() if k in tags) or None
        entry[2] = entry[2] or next((x['ipa'] for x in d.get('sounds', []) if x.get('ipa')), None)
        entry[3] = entry[3] or d.get('etymology_text')
        aux = next((f['form'] for f in d.get('forms', []) if 'auxiliary' in f.get('tags', []) and f.get('form') in ('haben', 'sein')), None)
        if pos == 'noun' and g:
            while len(entry) < 5: entry.append(None)
            entry[4] = {'g': g}
        if pos == 'verb' and aux:
            while len(entry) < 6: entry.append(None)
            entry[5] = aux
        for s in d['senses']:
            if not s.get('glosses') or clean(s['glosses'][-1]) is None: continue
            row = [next(ids), key, pos, clean(s['glosses'][-1]), len(senses)]
            if pos == 'noun' and g: row.append(g)
            senses.append(row)
        for f in d.get('forms', []):
            form, t = f.get('form'), f.get('tags', [])
            if not form or not t or set(t) & SKIP or ' ' in form or form == d['word']: continue
            k = form.lower()
            if k in seen or k == key: continue
            seen.add(k); infl.append([k, key, ','.join(t)])
    notes = {}
    for d in ds:
        if d['pos'] == 'noun':
            for k, lines in form_lines(d).items(): notes.setdefault(k, lines)
    return key, {'entries': [entry], 'senses': senses}, infl, notes


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--dump', required=True); ap.add_argument('--out', default=str(DICT))
    a = ap.parse_args(); out = pathlib.Path(a.out)
    man = json.loads((DICT / 'manifest.json').read_bytes()); n = man['partition_count']
    prev = json.loads(KEYS.read_bytes()) if KEYS.exists() else {'keys': [], 'filled': [], 'feminine_rows': []}
    old_keys, old_filled = set(prev['keys']), set(prev['filled'])
    old_fem = {tuple(r) for r in prev.get('feminine_rows', [])}
    parts = []
    for info in man['partitions']:
        d = json.loads((DICT / info['path']).read_bytes())
        for k in [k for k in d['records'] if k in old_keys]: del d['records'][k]          # earlier run out
        for k in [k for k in d['records'] if k in old_filled]: d['records'][k] = {'inflections': d['records'][k].get('inflections', [])}
        for t in d['records'].values():          # the column «feminine» of the first draft (a51c3babf), if present
            for e in t.get('entries', []):
                if len(e) > 6 and isinstance(e[6], list):
                    del e[6:]
                    while len(e) > 4 and e[-1] is None: e.pop()
        for k in list(d['records']):
            t = d['records'][k]
            if old_fem and t.get('inflections'):
                t['inflections'] = [r for r in t['inflections'] if tuple(r) not in old_fem]
                if not t['inflections']:
                    del t['inflections']
                    if not t: del d['records'][k]
        parts.append(d)
    rec = lambda k: parts[fnv(k) & (n - 1)]['records'].get(k)
    fem, lemmas, member = read_dump(a.dump)
    st = collections.Counter(); report = collections.defaultdict(list)
    # 2. missing words
    ids = iter(range(OFFSET + 1, FORM_OFFSET)); form_ids = iter(range(FORM_OFFSET + 1, OFFSET + 10_000_000)); added = []; filled = []
    bykey = collections.defaultdict(list); run_forms = set()
    for (w, pos), d in sorted(lemmas.items(), key=lambda x: (x[0][0].lower(), x[0][1], x[0][0])): bykey[w.lower()].append(d)
    for key, ds in sorted(bykey.items()):
        r = rec(key)
        if r and r.get('senses') and key not in run_forms: continue     # a form line of this run does not make the word known
        k, record, infl, notes = new_record(ds, ids)
        noun_keys = {f['form'].lower() for d in ds if d['pos'] == 'noun' for f in d.get('forms', []) if f.get('form')}
        if r:                                                          # inflection-only record: keep its inflections
            lines = [s for s in r.get('senses', []) if key in run_forms]   # and the form lines of this run, after the word's senses
            record = {**r, **record}; filled.append(k)
            if lines: record['senses'] += [[s[0], s[1], s[2], s[3], len(record['senses']) + i] for i, s in enumerate(lines)]
        else: added.append((k, 'word'))
        parts[fnv(k) & (n - 1)]['records'][k] = record
        for d in ds: st['new words: ' + d['pos']] += 1
        for row in infl:
            if rec(row[0]) is not None: st['inflection rows skipped: key exists'] += 1; report['skipped_rows'].append(row); continue
            form = {'inflections': [row]}
            if notes.get(row[0]):
                form = {'entries': [[row[0], None, None, None]], 'senses': [[next(form_ids), row[0], 'noun', line, i] for i, line in enumerate(notes[row[0]])], **form}
                st['noun forms with a form line'] += 1; st['form lines'] += len(form['senses'])
                st['form lines with a case'] += sum(1 for line in notes[row[0]] if not line.startswith('plural of'))
            elif row[0] in noun_keys: st['noun forms without a form line'] += 1; report['noun forms without a form line'].append(row)
            parts[fnv(row[0]) & (n - 1)]['records'][row[0]] = form; added.append((row[0], 'form')); run_forms.add(row[0]); st['inflection rows added (new keys)'] += 1
    st['new keys: words'] = sum(1 for _, p in added if p == 'word') + len(filled); st['inflection-only records that got senses'] = len(filled)
    # 1. feminine forms as inflection rows (variant B)
    fem_rows = []
    for masc, forms in sorted(fem.items()):
        m = masc.lower(); r = rec(m)
        if not (r and r.get('senses')): st['feminine: masculine word not in the dictionary'] += 1; continue
        for f in forms:
            k = f.lower(); row = [k, m, 'feminine']; t = rec(k)
            if t and row in t.get('inflections', []): st['feminine: pair already there'] += 1; continue
            if t is None: parts[fnv(k) & (n - 1)]['records'][k] = t = {}
            t.setdefault('inflections', []).append(row); fem_rows.append(row); st['feminine: rows added'] += 1
            st['feminine: rows added, form has a record with senses'] += bool(t.get('senses'))
    keys = sorted({k for k, _ in added})
    (out / 'parts').mkdir(parents=True, exist_ok=True); files = []; changed = 0
    for info, d in zip(man['partitions'], parts):
        b = enc(d); old = (DICT / info['path']).read_bytes()
        if b != old or out != DICT: (out / info['path']).write_bytes(b)
        changed += b != old
        files.append({**info, 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest()})
    st['parts changed'] = changed
    man['converter_version'] = VERSION
    E = man['enrichment']
    man['kaikki_supplement'] = {'added': '2026-12-21', 'source': 'en_2026_10', 'dump_member': member, 'keys_file': KEYS.name,
        'sense_id_from': OFFSET + 1, 'words': {p: st['new words: ' + p] for p in ('noun', 'verb')}, 'feminine_rows': st['feminine: rows added'],
        'rule': 'one-word Kaikki nouns and verbs with a lemma sense whose lower-case key had no record with senses; inflection rows only on keys without a record; a new key of a noun form also gets the Lector form line «<cases> <number> of <Lemma>» from the declension table (sense ids from 95 000 001)',
        'report': 'Documentation/QA/Kaikki_Supplement_2026-12-21/README.md'}
    man['partitions'] = files
    (out / 'manifest.json').write_bytes(enc(man))
    (out / KEYS.name).write_bytes(enc({'about': 'added by tools/add_kaikki_supplement.py and taken out again by a new run: keys = new records; filled = inflection-only records that got entries and senses', 'keys': keys, 'filled': sorted(filled), 'feminine_rows': sorted(fem_rows)}) + b'\n')
    notice = (DICT / 'NOTICE.md').read_text(encoding='utf-8').split('\nKaikki supplement (converter 2.')[0]
    (out / 'NOTICE.md').write_text(notice + '\nKaikki supplement (converter 2.5.0, 2026-12-21): inflection rows [feminine form, masculine noun, "feminine"] missing in the Lector dataset and '
        f'{st["new keys: words"]} one-word nouns and verbs missing in the Lector dataset, with their forms, from the Kaikki.org export of English '
        'Wiktionary (release External-dic); new keys of noun forms with the form line «<cases> <number> of <Lemma>». Glosses without service lines and wiki markup (tools/clean_glosses.py).\n', encoding='utf-8')
    json.dump({'stats': dict(sorted(st.items())), 'skipped_rows': report['skipped_rows'][:2000], 'noun forms without a form line': report['noun forms without a form line']}, open(ROOT / 'Documentation/QA/Kaikki_Supplement_2026-12-21/report.json', 'w'),
              ensure_ascii=False, indent=1)
    print(json.dumps(dict(sorted(st.items())), ensure_ascii=False))


if __name__ == '__main__':
    main()
