# German words with Polish translations

Built from two Wiktionaries, both via Wiktextract / Kaikki.org:

1. **Polish Wiktionary (Wikisłownik)** contributors — German entries. Source: https://kaikki.org/plwiktionary/język niemiecki/index.html — file `kaikki.org-dictionary-językniemiecki.jsonl`, 49 466 805 bytes, sha256 5a07147399e00003bf1fdcb66de979864a7d1c99c049ad43b93fda8b9211a534; kept unchanged in the GitHub release External-dic (`kaikki.org-dictionary-plwiktionary-German.jsonl.zip`). The main source.
2. **German Wiktionary (de.wiktionary)** contributors — Polish entries of the translation tables («Übersetzungen») of German entries. Source: https://kaikki.org/dewiktionary/rawdata.html — file `dewiktionary-raw-all-languages_dump-2026-12-01.jsonl.gz` (extraction of 1.12.2026), 313 595 539 bytes, sha256 1d176ad7247c339481d9b2926b7105bd285820c8de21f927e4be4eb2ff4288f2. Used only for a word and part of speech without a translation in the Polish Wiktionary (since version 1024-4).

Text data of both: CC BY-SA 4.0 — https://creativecommons.org/licenses/by-sa/4.0/
Wiktionary articles: `source_url` in each exported record, and `source` (de.wiktionary) in each record of the second source (article history credits contributors).
Wikimedia reuse terms: https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use#7._Licensing_of_Content

**What was changed.** The two sources were combined into one translation projection in partitioned JSON (same layout as the Russian dictionary in `open data/dictionary-de-ru-json`), built by `deutsch-home/lang/tools/convert_kaikki_dictionary.py`; one record never mixes the two sources. The original files are the complete sources.
- Polish Wiktionary: selected source fields (glosses, id, tags, raw_tags, form_of, examples) are kept byte for byte; omitted fields are listed in manifest.json. Added by the conversion (texts unchanged): display status of each sense (translation / form description / reference «zob.»); style, region and subject labels as codes, taken from the source's separate tag fields (`labels`); proper-name kind (`name_like`); reflexive use and case (`reflexive`); separable / inseparable reading and transitivity of verbs from the entry's marks; German syntax lines (`syntax`); a cleaned display text (`shown`) where Kaikki left gaps or a label at the start of a gloss; the part of speech aligned with the English dictionary's inventory (original kept in `source_pos`).
- German Wiktionary: the Polish translations of each numbered sense are reformatted into one sense (synonyms joined with «, »); the German definition of the sense and its number are kept with it (`definition_de`, `sense_number`); uncertain translations are left out. The display text (`shown`) leaves out German notes in brackets, variants in spaced brackets («nienormalny ( nienormalnie )»), German literal translations in quotes, unmatched brackets and HTML spaces.

The data is used only to show translations of words already resolved by the app; it never changes how a word is resolved. No audio is redistributed.

The combined dictionary is distributed under the same license, CC BY-SA 4.0. Preserve attribution, license links and modification notices when redistributing.
