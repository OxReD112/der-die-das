/* Reader-only copy of the Pronomen reference. Exercise code remains independent. */
(() => {
  "use strict";
  const PERSONAL_ROWS=[
    ['ich','mich','mir','mein-'],['du','dich','dir','dein-'],['er','ihn','ihm','sein-'],
    ['sie','sie','ihr','ihr-'],['es','es','ihm','sein-'],['wir','uns','uns','unser-'],
    ['ihr','euch','euch','euer / eur-'],['sie','sie','ihnen','ihr-'],['Sie','Sie','Ihnen','Ihr-']
  ];
  const ENDINGS=[['Nom.','—','—','-e','-e'],['Akk.','-en','—','-e','-e'],['Dat.','-em','-em','-er','-en'],['Gen.','-es','-es','-er','-er']];
  const REFLEXIVE=[['ich','mich','mir'],['du','dich','dir'],['er/sie/es','sich','sich'],['wir','uns','uns'],['ihr','euch','euch'],['sie/Sie','sich','sich']];
  const excluded=item=>item?.wortschatz_excluded === true;
  // (r2 19.12, advisor: English «it» for a thing — er / ihn / ihm / sie / ihr: die Brieftasche … sie «it»; Russian as before)
  const PERSONAL_GLOSSES={
    ich:['я','I'],mich:['меня','me'],mir:['мне','me'],meiner:['меня','me'],
    du:['ты','you'],dich:['тебя','you'],dir:['тебе','you'],deiner:['тебя','you'],
    er:['он','he / it'],ihn:['его','him / it'],ihm:['ему','him / it'],seiner:['его','him / it'],
    sie:['она / они / Вы','she / it / they / you'],es:['оно','it'],
    wir:['мы','we'],uns:['нас / нам','us'],unser:['нас','us'],
    ihr:['вы / ей','you / her / it'],euch:['вас / вам','you'],euer:['вас','you'],
    ihnen:['им / Вам','them / you'],ihrer:['её / их / Вас','her / it / them / you']
  };
  // (Ч4, 17.11.2026) a text of these tables in the popup's language: ru / en as before; a pack language — its line in the "pronouns"
  // section of lang/<code>/reader.json for this pair (resolver/pack-translations.js), otherwise the English one
  // (a pack text missing — the English one is used — is noted in `missed`: summary() then shows the whole summary in English, one
  // language per popup line, as a card)
  let missed=false;
  const P=(lang,pair)=>{ if(lang==='ru')return pair[0];
    if(lang!=='en'&&typeof lang==='string'&&/^[a-z]{2,3}$/.test(lang)){ let own=''; try{own=window.BibliothekPackTranslations?.phrase?.(lang,pair[1],pair[0],'pronouns')||'';}catch(_){} if(own)return own; missed=true; }
    return pair[1]; };
  const packLang=lang=>lang!=='ru'&&lang!=='en'&&typeof lang==='string'&&/^[a-z]{2,3}$/.test(lang);
  function isPronoun(candidate) {return candidate?.item?.type === 'Pronomen' || candidate?.item?.type === 'pronoun';}
  function meanings(item,form,lang,candidate) {
    const key=form.toLowerCase(),ru=lang==='ru',id=Number(item.id?.split('-')[1]);
    // (a pack language: the card's own text of the pack — candidate.packItem, Ч2б — where the card's text is used)
    const own=packLang(lang)&&String(candidate?.packItem?.[lang]?.[`translation_${lang}`]||'').trim();
    if(id>=1&&id<=9){ if(PERSONAL_GLOSSES[key])return P(lang,PERSONAL_GLOSSES[key]); if(!own&&packLang(lang))missed=true; return own||[item.translation_ru,item.translation_en][ru?0:1]; }
    if(id===10)return P(lang,['безличное «это»','impersonal it']);
    if(id>=11&&id<=18){
      const values={11:['мой','my'],12:['твой','your'],13:['его / свой','his / its / own'],14:['её','her / its'],15:['их','their'],16:['наш','our'],17:['ваш','your'],18:['Ваш','your']};
      return P(lang,values[id]);
    }
    if(id===19){
      const reflex={mich:['себя','myself'],mir:['себе','myself'],dich:['себя','yourself'],dir:['себе','yourself'],uns:['себя / себе','ourselves'],euch:['себя / себе','yourselves'],sich:['себя / себе','oneself']};
      return P(lang,reflex[key] || reflex.sich);
    }
    const inflected={jemanden:['кого-то','someone'],jemandem:['кому-то','someone'],niemanden:['никого','nobody'],niemandem:['никому','nobody'],wen:['кого','whom'],wem:['кому','whom'],wessen:['чей / чья / чьё / чьи','whose']};
    if(inflected[key])return P(lang,inflected[key]);
    if(own)return own;
    if(packLang(lang))missed=true;
    return ru?item.translation_ru || item.translation_en:item.translation_en || item.translation_ru;
  }
  function brief(candidates,form,lang) {
    const values=candidates.flatMap(candidate=>String(meanings(candidate.item,form,lang,candidate) || '').split(/\s*(?:;|\/)\s*/)).filter(Boolean);
    return `${P(lang,['Местоимение','Pronoun'])} · ${[...new Set(values)].join(' / ')}`;
  }
  // (Ч4, 17.11.2026) the line of the popup's pronoun summary: the meanings of the candidates for the form (and « + это» after a
  // contracted es: mir’s) — {text, language}. ru / en: exactly brief() without «Местоимение · » (+ the tail), as before. A pack
  // language: its texts when every one of them is there (reader.json "pronouns", the pack's card texts), otherwise the English line.
  function summary(candidates,form,lang,esTail) {
    const line=language=>{ missed=false;
      const values=candidates.flatMap(candidate=>String(meanings(candidate.item,form,language,candidate) || '').split(/\s*(?:;|\/)\s*/)).filter(Boolean);
      const text=[...new Set(values)].join(' / ').replace(/^\s*/u,'')+(esTail?P(language,[' + это',' + it']):'');
      return {text,complete:!missed}; };
    if(packLang(lang)){ const own=line(lang); missed=false; if(own.complete)return {text:own.text,language:lang}; lang='en'; }
    const shown=line(lang); missed=false; return {text:shown.text,language:lang};
  }
  function group(item) {
    if(item.id==='pronoun-010')return 'impersonal';
    if(item.id==='pronoun-019')return 'reflexive';
    if(item.id==='pronoun-037')return 'demonstrative';
    if(item.id==='pronoun-038')return 'relative';
    return 'personal';
  }
  // (Ч6б, 18.11.2026) lang: the reference's language — ru / en as before; a pack language: each text its line of the "pronouns"
  // section of lang/<code>/reader.json, none → the English text with the mark «angielski: » (advisor 18.11), with its own lang;
  // pack: the card's pack texts when they are of the English shown (bibliothek.js packSheet) — its usage note, else as a text without one.
  // 22.12.2026 (the native chat, stage 6 part 5): the reference as data — the blocks of reference-model.js; bibliothek.js draws it.
  // { headword, pos, blocks, pronounReference: kind }; a text — { text, lang }, a cell — parts ([string | { text, mark }])
  function reference(item,lang,clickedWord,pack=null) {
    const ru=lang==='ru',kind=group(item),inPack=packLang(lang);
    const mark=()=>{ try{return window.BibliothekMeaningDisplay?.englishMark?.(lang)||'';}catch(_){return '';} };
    // a text of the reference: [text, its language or null]
    const say=pair=>{ if(!inPack)return [ru?pair[0]:pair[1],null];
      let own='';try{own=window.BibliothekPackTranslations?.phrase?.(lang,pair[1],pair[0],'pronouns')||'';}catch(_){}
      return own?[own,lang]:[mark()+pair[1],'en']; };
    const own=(english,value)=>!inPack?[english,null]:String(value||'').trim()?[value,lang]:english?[mark()+english,'en']:['',null];
    const said=value=>Array.isArray(value)?{text:value[0],lang:value[1]||null}:{text:value,lang:null};
    const titles={personal:['Личные и притяжательные местоимения','Personal and possessive pronouns'],reflexive:['Возвратные местоимения','Reflexive pronouns'],demonstrative:['Указательное местоимение der/die/das','Demonstrative pronoun der/die/das'],relative:['Относительное местоимение der/die/das','Relative pronoun der/die/das'],impersonal:['Безличное es','Impersonal es']};
    // 10.11 (Alena): the part of speech in German, as in the popover and on every other card
    const id=Number(item.id?.split('-')[1]),possessive=id>=11&&id<=18;
    const pos={personal:possessive?'Possessivpronomen':'Personalpronomen',reflexive:'Reflexivpronomen',demonstrative:'Demonstrativpronomen',relative:'Relativpronomen',impersonal:'Pronomen'}[kind];
    const blocks=[{kind:'title',...said(say(titles[kind]))}];
    // 23.11 (Alena): the tapped form lit in the tables, as «war» in a verb's table — by form, not by meaning: every cell
    // with that form (ihr — «вы» and «ей»; sie / Sie — four); a possessive (ihre, seinen) — only its stem in the
    // Possessiv column («ihr-», «sein-»); the table of endings is not lit. Only the look: the cells keep their text.
    const tapped=String(clickedWord||'').normalize('NFC').trim().toLowerCase();
    const possessiveStem=value=>{ const stem=value.replace(/-$/u,''); return possessive&&value.endsWith('-')&&tapped.startsWith(stem)&&tapped.length-stem.length<=3; };
    const isTapped=part=>part.toLowerCase()===tapped||possessiveStem(part.toLowerCase());
    function lit(value) {
      const parts=String(value).split(/(\s*\/\s*)/u);
      if(!tapped||!parts.some(isTapped))return [String(value)];
      return parts.map(part=>isTapped(part)?{text:part,mark:true}:part).filter(part=>part!=='');
    }
    function table(title,columns,rows,mark=true) {
      blocks.push({kind:'table',type:'pronoun',title:title?said(title):null,label:(Array.isArray(title)?title[0]:title) || say(titles[kind])[0],columns,
        rows:rows.map(values=>({head:mark&&!/^(?:Nom|Akk|Dat|Gen)\.?$/u.test(String(values[0]))?lit(values[0]):[String(values[0])],cells:values.slice(1).map(value=>mark?lit(value):[String(value)])}))});
    }
    const detail=value=>blocks.push({kind:'detail',...said(value)});
    const example=(de,translation)=>blocks.push({kind:'example',text:de,lang:'de',translation:{text:translation[0],lang:translation[1]||lang}});
    if(kind==='personal') {
      table('', ['Nom.','Akk.','Dat.','Possessiv'],PERSONAL_ROWS);
      // 10.11 (Alena): the endings only for mein / dein / sein … — for ich, ihm, sie the table was beside the point
      if(possessive){
      detail(say(['Притяжательное местоимение = основа + окончание: sein Auto · seinen Bruder · seiner Schwester · euer → eure, euren','Possessive pronoun = stem + ending: sein Auto · seinen Bruder · seiner Schwester · euer → eure, euren']));
      table(say(['Притяжательные окончания','Possessive endings']),['Kasus','Mask.','Neutr.','Fem.','Plural'],ENDINGS,false);
      }
    } else if(kind==='reflexive') {
      table('', ['Personal','Akkusativ','Dativ'],REFLEXIVE);
      example('Ich wasche mich',say(['Я моюсь.','I wash myself.']));
      example('Ich wasche mir die Hände',say(['Я мою себе руки.','I wash my hands.']));
    } else if(kind==='impersonal') {
      detail(say(['Безличное es служит формальным подлежащим, например в предложениях о погоде. Оно не обозначает конкретный предмет.','Impersonal es acts as a grammatical subject, for example in expressions about the weather. It does not refer to a particular thing.']));
      example('Es regnet',say(['Идёт дождь.','It is raining.']));example('Es ist kalt',say(['Холодно.','It is cold.']));
    } else {
      detail(ru?item.usage_note_ru:own(item.usage_note_en,pack?.[`usage_note_${lang}`]));
      for(const forms of item.forms || [])table('', ['Kasus',...forms.columns],Object.entries(forms.rows).map(([name,values])=>[name,...values]));
      if(kind==='demonstrative')example('Welchen Mantel? — Den dort',say(['Какое пальто? — То, вон там.','Which coat? — That one over there.']));
      else example('Der Mann, dem ich geholfen habe',say(['Мужчина, которому я помог.','The man I helped.']));
    }
    return {headword:{text:clickedWord || item.word,lang:null},pos:{text:pos,lang:null},blocks,pronounReference:kind};
  }
  window.BibliothekPronounReference=Object.freeze({excluded,group,reference,isPronoun,brief,summary,meanings});
})();
