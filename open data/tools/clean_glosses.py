"""Service lines and wiki-markup remnants in glosses of the external dictionaries (advisor 21.12.2026,
Documentation/QA/EN_Junk_Glosses_2026-12-21/README.md).

Rule (one for the English and the Russian dictionary):
  1. A gloss that is only a service line («please add the meanings :3») is dropped. Service text inside a gloss
     («Такое сокращение неоднозначно. Пожалуйста, используйте шаблон {{мат}} или {{матем.}}.») is taken out, the rest stays.
  2. Wiki-markup remnants are taken out, the text stays:
     - a template {{name|…}} (also with one brace missing): {{gloss|of a flag}} -> «(of a flag)»; a language parameter is left out
       ({{хим.|de} -> «хим.», {{|de}} -> nothing); other templates -> their name and parameters;
     - a stray «|de}}» and a single brace without its pair (a pair stays: «bracket, parenthesis, {}, [], ()»);
     - in a gloss with «[[» or «]]» every square bracket («[упитанность]]» -> «упитанность»); single [ ] in other glosses stay
       (they can be the source's own brackets).
     A gloss with no letter left is dropped (as in 1).
The English dictionary: a dropped gloss drops its sense row. The Russian dictionary: the sense keeps its place with no gloss and
display_status «no-gloss» (as the converter does for an empty gloss); G17 labels of a changed gloss are found again
(Documentation/QA/Russian_Dictionary_Labels_2026-10-22/parse_ru.py), gloss[cut:] stays the translation.
Every change is listed in <dictionary>/gloss-cleanup.json (before and after) and kept there on a new run; the run changes nothing more
on a dictionary already cleaned (same input -> same bytes).
  python3 "deutsch-home/open data/tools/clean_glosses.py" en | ru
"""
import collections, gzip, hashlib, json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[3]
DICTS = {'en': ROOT / 'deutsch-home/open data/dictionary-de-json', 'ru': ROOT / 'deutsch-home/open data/dictionary-de-ru-json'}
LOG = 'gloss-cleanup.json'
ADDED = '2026-12-21'
enc = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':')).encode()

SERVICE = [re.compile(r'please add (?:the )?(?:meanings?|definitions?|translations?)\b', re.I),
           re.compile(r'(?:Такое сокращение неоднозначно\.\s*)?Пожалуйста,\s*используйте шаблон\s*(?:\{\{[^{}]*\}\}(?:\s*или\s*)?)+\.?')]
LANG = re.compile(r'^[a-z]{2,3}$')
TEMPLATE = re.compile(r'\{\{([^{}]*)\}{0,2}')
STRAY_LANG = re.compile(r'\|[a-z]{2,3}\}+')
LETTER = re.compile(r'[^\W\d_]')


def _template(m):
    name, *args = m.group(1).split('|')
    args = [a.strip() for a in args if a.strip() and not LANG.match(a.strip())]
    name = name.strip()
    if name == 'gloss': return '(' + ', '.join(args) + ')' if args else ''
    return ' '.join([name] + args) if name else ', '.join(args)


def _unpaired_braces(s):
    """A single { or } without its pair is a remnant; a pair stays («bracket, parenthesis, {}, [], ()»)."""
    if '{' not in s and '}' not in s: return s
    open_, drop = [], set()
    for i, ch in enumerate(s):
        if ch == '{': open_.append(i)
        elif ch == '}':
            if open_: open_.pop()
            else: drop.add(i)
    drop |= set(open_)
    return ''.join(ch for i, ch in enumerate(s) if i not in drop)


def clean(g):
    """-> the gloss without service text and markup (unchanged if there is none), or None if nothing of the meaning is left."""
    s = g
    for p in SERVICE: s = p.sub(' ', s)
    if '{{' in s or '}}' in s or STRAY_LANG.search(s):
        s = TEMPLATE.sub(_template, s)
        s = STRAY_LANG.sub('', s)
    s = _unpaired_braces(s)
    if '[[' in g or ']]' in g: s = s.replace('[', '').replace(']', '')
    if s == g: return g
    s = re.sub(r'\s+', ' ', s).strip()
    s = re.sub(r'\s+([,;.])', r'\1', s)
    return s if LETTER.search(s) else None


def _parts(d):
    man = json.loads((d / 'manifest.json').read_bytes())
    return man, [json.loads((d / i['path']).read_bytes()) for i in man['partitions']]


def run_en(d, parts, log):
    st = collections.Counter()
    for p in parts:
        for key, t in p['records'].items():
            ss = t.get('senses')
            if not ss: continue
            keep = []
            for i, row in enumerate(ss):
                g = row[3]
                c = clean(g) if isinstance(g, str) else g
                if c == g: keep.append(row); continue
                if c is None:
                    log.append({'key': key, 'id': row[0], 'index': i, 'before': g, 'after': None, 'row': row}); st['senses dropped'] += 1
                    continue
                log.append({'key': key, 'id': row[0], 'index': i, 'before': g, 'after': c}); st['glosses cleaned'] += 1
                row = list(row); row[3] = c; keep.append(row)
            if len(keep) != len(ss):
                if keep: t['senses'] = keep
                else: del t['senses']; st['records left without senses'] += 1
            elif any(a is not b for a, b in zip(keep, ss)): t['senses'] = keep
    return st


def run_ru(d, parts, log):
    sys.path.insert(0, str(ROOT / 'Documentation/QA/Russian_Dictionary_Labels_2026-10-22'))
    from parse_ru import parse
    st = collections.Counter()
    for p in parts:
        for word, rs in p['records'].items():
            for r in rs:
                for s in r['senses']:
                    gl = s['data'].get('glosses') or []
                    new = []; changed = []
                    for gi, g in enumerate(gl):
                        c = clean(g) if isinstance(g, str) else g
                        if c != g: changed.append(gi); log.append({'word': word, 'record_id': r['record_id'], 'sense_index': s['sense_index'],
                                                                     'gloss_index': gi, 'before': g, 'after': c, 'display_status': s['display_status']})
                        if c is not None: new.append(c)
                    if not changed: continue
                    st['glosses dropped' if len(new) < len(gl) else 'glosses cleaned'] += len(changed)
                    s['data']['glosses'] = new
                    if not new and s['display_status'] == 'translation': s['display_status'] = 'no-gloss'; st['senses now no-gloss'] += 1
                    labs = [[gi, *parse(g)] for gi, g in enumerate(new) if parse(g)] if s['display_status'] == 'translation' else []
                    if labs == s.get('labels', []): continue
                    st['labels found again'] += 1; log[-1]['labels_before'] = s.get('labels')
                    items = [(k, v) for k, v in s.items() if k != 'labels']; s.clear()
                    for k, v in items:
                        s[k] = v
                        if k == 'data' and labs: s['labels'] = labs          # the converter's place: right after data
    return st


def main(lang):
    d = DICTS[lang]; man, parts = _parts(d)
    old_log = json.loads((d / LOG).read_bytes())['changes'] if (d / LOG).exists() else []
    log = []
    st = (run_en if lang == 'en' else run_ru)(d, parts, log)
    log = old_log + log
    files = []; changed = 0
    for info, p in zip(man['partitions'], parts):
        b = enc(p); path = d / info['path']; old = path.read_bytes()
        if b != old: path.write_bytes(b); changed += 1
        f = {**info, 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest()}
        if 'gzip_6_bytes' in info: f['gzip_6_bytes'] = len(gzip.compress(b, compresslevel=6, mtime=0))
        files.append(f)
    if lang == 'ru' and st['senses now no-gloss']:   # display_counts: the counts of the converter, moved by the senses that lost their gloss
        dc = man['display_counts']; dc['translation'] -= st['senses now no-gloss']; dc['no-gloss'] += st['senses now no-gloss']
    count = lambda k: sum(1 for e in log if (e['after'] is None) == k)
    man['gloss_cleanup'] = {'added': ADDED, 'script': 'deutsch-home/open data/tools/clean_glosses.py', 'log': LOG,
        'rule': 'a gloss that is only a service line is dropped; service text inside a gloss is taken out; wiki-markup remnants '
                '({{…|…}}, stray braces, square brackets in a gloss with [[ or ]]) are taken out, the text stays',
        'cleaned': count(False), 'dropped': count(True), 'report': 'Documentation/QA/Gloss_Cleanup_2026-12-21/README.md'}
    man['partitions'] = files
    (d / 'manifest.json').write_bytes(enc(man))
    (d / LOG).write_bytes(enc({'about': 'glosses changed by tools/clean_glosses.py (before -> after; after null = dropped)', 'changes': log}) + b'\n')
    notice = (d / 'NOTICE.md').read_text(encoding='utf-8').split('\nGloss cleanup (')[0]
    (d / 'NOTICE.md').write_text(notice + f'\nGloss cleanup ({ADDED}): service lines and wiki-markup remnants taken out of {count(False)} glosses, '
                                 f'{count(True)} glosses that were only a service line or markup dropped; every change with its source text in {LOG}.\n', encoding='utf-8')
    print(lang, dict(st), 'parts changed', changed, 'log', len(log))


if __name__ == '__main__':
    main(sys.argv[1])
