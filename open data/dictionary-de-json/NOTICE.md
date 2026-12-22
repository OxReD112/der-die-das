# German–English dictionary data

Wiktionary contributors → Kaikki.org extraction → Lector SQLite dataset.

Licensed under CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/

The source dataset was extracted from Wiktionary via Kaikki.org and packaged as a lookup database by Lector.

The original SQLite dataset was converted into partitioned JSON files for application lookup. Dictionary content was preserved, except: 2026-10-25 — 170,856 Wiktionary template rows (types inflection-template and table-tags: a template or table label as the form, every word using it as the lemma) were removed from the inflections table; no other content was changed (manifest.json, cleaning_history).

https://en.wiktionary.org/
https://kaikki.org/dictionary/German/
https://lector.dev/free/german-dictionary/
https://github.com/heuwels/lector/releases/tag/dict-de-2026-06-25

Enrichment (converter 2.0.0, 2026-10-22): noun gender, noun declension and sense usage labels added from the Kaikki.org extraction of English Wiktionary (kaikki.org German, export 2026-10-03 (enwiktionary dump 2026-09-02)), with Russian Wiktionary (Kaikki.org) as a fallback source of gender. Same licence (CC BY-SA 4.0).
https://ru.wiktionary.org/

Reflexive marks (converter 2.1.0, 2026-10-27): senses.reflexive from English Wiktionary sense tags (Kaikki.org).

Kaikki fields (converter 2.2.0, 2026-10-31): entries.aux, senses.transitivity, senses.reading, senses.topics from English Wiktionary (Kaikki.org).

Kaikki supplement (converter 2.5.0, 2026-12-21): inflection rows [feminine form, masculine noun, "feminine"] missing in the Lector dataset and 1204 one-word nouns and verbs missing in the Lector dataset, with their forms, from the Kaikki.org export of English Wiktionary (release External-dic); new keys of noun forms with the form line «<cases> <number> of <Lemma>». Glosses without service lines and wiki markup (tools/clean_glosses.py).

Gloss cleanup (2026-12-21): service lines and wiki-markup remnants taken out of 1 glosses, 0 glosses that were only a service line or markup dropped; every change with its source text in gloss-cleanup.json.
