/* GEDCOM 5.5.1: экспорт и импорт без внешних библиотек.
   Покрывает то, что у нас есть: имена, пол, рождение/смерть (дата, место),
   заметки, родителей, супругов и детей. */
(function (global) {
  'use strict';

  const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  const splitName = (person) => {
    const first = String(person.first || '').trim();
    const last = String(person.last || '').trim();
    return { first: first, last: last };
  };

  const nameOf = (person) => [person.first, person.last].filter(Boolean).join(' ') || 'Без имени';

  /** «12.03.1901» → «12 MAR 1901», «ок. 1950» → «ABT 1950», «1901-1905» → «BET 1901 AND 1905». */
  function toGedcomDate(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (raw.charAt(0) === '(' && raw.charAt(raw.length - 1) === ')') {
      return '(' + raw.slice(1, -1).trim() + ')';
    }
    const between = /^между\s+(.+?)\s+и\s+(.+)$/i.exec(raw);
    if (between) {
      const from = toGedcomDate(between[1]);
      const to = toGedcomDate(between[2]);
      if (from && to) return 'BET ' + from + ' AND ' + to;
      if (from) return from;
    }
    const prefix = /^ок\.?\s*/i.test(raw) ? 'ABT ' : /^до\s*/i.test(raw) ? 'BEF ' : /^после\s*/i.test(raw) ? 'AFT ' : '';
    let text = raw.replace(/^(ок\.?|до|после)\s*/i, '').trim();

    const range = /^(\d{3,4})\s*[-—–]\s*(\d{3,4})$/.exec(text);
    if (range) return 'BET ' + range[1] + ' AND ' + range[2];

    const full = /^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{3,4})$/.exec(text);
    if (full) {
      const month = MONTHS[Number(full[2]) - 1];
      if (month) return prefix + Number(full[1]) + ' ' + month + ' ' + full[3];
    }

    const monthOnly = /^(\d{1,2})[.\-/](\d{3,4})$/.exec(text);
    if (monthOnly) {
      const month = MONTHS[Number(monthOnly[1]) - 1];
      if (month) return prefix + month + ' ' + monthOnly[2];
    }

    const year = /^(\d{3,4})$/.exec(text);
    if (year) return prefix + year[1];

    return prefix ? prefix + text : text;
  }

  /** «12 MAR 1901» → «12.03.1901», «ABT 1950» → «ок. 1950». */
  function fromGedcomDate(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (raw.charAt(0) === '(' && raw.charAt(raw.length - 1) === ')') {
      return '(' + raw.slice(1, -1).trim() + ')';
    }
    const upper = raw.toUpperCase();
    let prefix = '';
    let text = raw;
    if (upper.startsWith('ABT ') || upper.startsWith('CAL ') || upper.startsWith('EST ')) {
      prefix = 'ок. ';
      text = raw.slice(4);
    } else if (upper.startsWith('BEF ')) {
      prefix = 'до ';
      text = raw.slice(4);
    } else if (upper.startsWith('AFT ')) {
      prefix = 'после ';
      text = raw.slice(4);
    } else if (upper.startsWith('BET ')) {
      const bet = /^BET\s+(.+?)\s+AND\s+(.+)$/i.exec(raw);
      if (bet) {
        const from = fromGedcomDate(bet[1]);
        const to = fromGedcomDate(bet[2]);
        if (from && to) return 'между ' + from + ' и ' + to;
      }
    }

    const up = text.toUpperCase();
    const full = /^(\d{1,2})\s+([A-Z]{3,})\s+(\d{3,4})/.exec(up);
    if (full) {
      const month = MONTHS.indexOf(full[2]) + 1;
      if (month) {
        return prefix + String(Number(full[1])).padStart(2, '0') + '.' + String(month).padStart(2, '0') + '.' + full[3];
      }
    }

    const monthOnly = /^([A-Z]{3,})\s+(\d{3,4})$/.exec(up);
    if (monthOnly) {
      const month = MONTHS.indexOf(monthOnly[1]) + 1;
      if (month) return prefix + String(month).padStart(2, '0') + '.' + monthOnly[2];
    }

    const year = /(\d{3,4})/.exec(up);
    if (year) return prefix + year[1];
    return prefix ? prefix + text.trim() : text.trim();
  }

  const clean = (value, max) => String(value || '').replace(/\r?\n/g, ' ').trim().slice(0, max || 200);

  /** Экспорт: { persons } → текст GEDCOM 5.5.1 (UTF-8). */
  function toGedcom(family) {
    const persons = ((family && family.persons) || []).filter((p) => p && p.id);
    const index = new Map();
    persons.forEach((person, i) => index.set(person.id, i + 1));

    const childrenOf = new Map(persons.map((p) => [p.id, []]));
    for (const person of persons) {
      for (const raw of person.parents || []) {
        const parentId = typeof raw === 'string' ? raw : raw && raw.id;
        if (childrenOf.has(parentId)) childrenOf.get(parentId).push(person.id);
      }
    }

    const families = [];
    const seen = new Set();
    for (const person of persons) {
      for (const raw of person.spouses || []) {
        const spouseId = typeof raw === 'string' ? raw : raw && raw.id;
        if (!index.has(spouseId) || !index.has(person.id)) continue;
        const key = [person.id, spouseId].sort().join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        const kids = [];
        for (const candidate of persons) {
          const parents = (candidate.parents || []).map((p) => (typeof p === 'string' ? p : p && p.id));
          if (parents.indexOf(person.id) !== -1 && parents.indexOf(spouseId) !== -1) kids.push(candidate.id);
        }
        families.push({ a: person.id, b: spouseId, children: kids });
      }
    }

    // дети без второго родителя — отдельная семья
    for (const person of persons) {
      const parents = (person.parents || []).map((p) => (typeof p === 'string' ? p : p && p.id)).filter((id) => index.has(id));
      if (parents.length !== 1) continue;
      const already = families.some((family) => family.children.indexOf(person.id) !== -1);
      if (!already) families.push({ a: parents[0], b: null, children: [person.id] });
    }

    const famOf = new Map();
    families.forEach((family, i) => {
      const number = i + 1;
      if (family.b) {
        [family.a, family.b].forEach((id) => {
          const list = famOf.get(id) || [];
          list.push(number);
          famOf.set(id, list);
        });
      } else {
        const list = famOf.get(family.a) || [];
        list.push(number);
        famOf.set(family.a, list);
      }
    });

    const lines = [];
    lines.push('0 HEAD');
    lines.push('1 SOUR DREVO');
    lines.push('2 NAME Древо семьи (сайт)');
    lines.push('2 VERS 1.0');
    lines.push('1 GEDC');
    lines.push('2 VERS 5.5.1');
    lines.push('2 FORM LINEAGE-LINKED');
    lines.push('1 CHAR UTF-8');
    lines.push('1 DATE ' + new Date().toISOString().slice(0, 10).replace(/-/g, ' '));

    for (const person of persons) {
      const number = index.get(person.id);
      const name = splitName(person);
      lines.push('0 @I' + number + '@ INDI');
      lines.push('1 NAME ' + clean(name.first, 80) + (name.last ? ' /' + clean(name.last, 80) + '/' : ''));
      if (name.first) lines.push('2 GIVN ' + clean(name.first, 80));
      if (name.last) lines.push('2 SURN ' + clean(name.last, 80));
      if (person.maiden) lines.push('2 _MARNM ' + clean(person.maiden, 80));
      lines.push('1 SEX ' + (person.sex === 'f' ? 'F' : 'M'));

      const birth = toGedcomDate(person.birth);
      const birthPlace = clean(person.birthPlace, 200);
      if (birth || birthPlace) {
        lines.push('1 BIRT');
        if (birth) lines.push('2 DATE ' + birth);
        if (birthPlace) lines.push('2 PLAC ' + birthPlace);
      }

      const residence = clean(person.residence, 200);
      if (residence) {
        lines.push('1 RESI');
        lines.push('2 PLAC ' + residence);
      }

      const death = toGedcomDate(person.death);
      const deathPlace = clean(person.deathPlace, 200);
      if (death || deathPlace) {
        lines.push('1 DEAT');
        if (death) lines.push('2 DATE ' + death);
        if (deathPlace) lines.push('2 PLAC ' + deathPlace);
      }

      const burial = clean(person.burialPlace, 200);
      if (burial) {
        lines.push('1 BURI');
        lines.push('2 PLAC ' + burial);
      }

      if (person.bio) {
        String(person.bio)
          .split(/\n{2,}/)
          .forEach((chunk) => {
            if (chunk.trim()) lines.push('1 NOTE ' + chunk.replace(/\r?\n/g, ' ').trim());
          });
      }

      for (const raw of person.parents || []) {
        const parentId = typeof raw === 'string' ? raw : raw && raw.id;
        const familyNumber = families.findIndex((family) => family.a === parentId || family.b === parentId);
        if (familyNumber === -1) continue;
        const isChild = families[familyNumber].children.indexOf(person.id) !== -1;
        if (isChild) {
          lines.push('1 FAMC @F' + (familyNumber + 1) + '@');
          break;
        }
      }

      const spouseFamilies = new Set();
      for (const raw of person.spouses || []) {
        const spouseId = typeof raw === 'string' ? raw : raw && raw.id;
        families.forEach((family, i) => {
          if (family.a === spouseId || family.b === spouseId) spouseFamilies.add(i);
        });
      }
      for (const i of spouseFamilies) lines.push('1 FAMS @F' + (i + 1) + '@');
    }

    families.forEach((family, i) => {
      lines.push('0 @F' + (i + 1) + '@ FAM');
      const spouses = [family.a, family.b].filter(Boolean);
      const husband = spouses.find((id) => {
        const person = persons.find((p) => p.id === id);
        return person && person.sex !== 'f';
      });
      const wife = spouses.find((id) => id !== husband);
      if (husband) lines.push('1 HUSB @I' + index.get(husband) + '@');
      if (wife) lines.push('1 WIFE @I' + index.get(wife) + '@');
      for (const childId of family.children) lines.push('1 CHIL @I' + index.get(childId) + '@');
    });

    lines.push('0 TRLR');
    return lines.join('\n') + '\n';
  }

  /** Импорт: текст GEDCOM → { persons } в нашем формате. */
  function fromGedcom(text) {
    const source = String(text || '').replace(/\r\n?/g, '\n');
    if (source.indexOf('0 HEAD') === -1) throw new Error('Это не файл GEDCOM');

    const records = [];
    let current = null;
    let lastTag = null;

    for (const line of source.split('\n')) {
      const match = /^\s*(\d+)\s+(?:(@[^@]+@)\s+)?(\w+)(?:\s+(.*))?$/.exec(line);
      if (!match) continue;
      const level = Number(match[1]);
      const pointer = match[2];
      const tag = match[3];
      const value = match[4] || '';

      if (level === 0) {
        current = { pointer: pointer, tag: tag, children: [] };
        records.push(current);
        lastTag = current;
        continue;
      }
      if (!current) continue;

      const node = { level: level, tag: tag, value: value, children: [] };
      let parent = lastTag;
      while (parent && parent.level !== undefined && parent.level >= level) parent = parent.parent;
      if (!parent || parent.level === undefined) parent = current;
      node.parent = parent;
      (parent.children || (parent.children = [])).push(node);
      lastTag = node;
    }

    const find = (node, tag) => (node.children || []).find((child) => child.tag === tag);
    const findAll = (node, tag) => (node.children || []).filter((child) => child.tag === tag);

    const persons = [];
    const personsByRef = new Map();

    for (const record of records) {
      if (record.tag !== 'INDI' || !record.pointer) continue;
      const id = 'g' + record.pointer.replace(/@/g, '').toLowerCase();
      const nameNode = find(record, 'NAME');
      let first = '';
      let last = '';
      if (nameNode) {
        const raw = nameNode.value || '';
        const slash = /^(.*?)\/(.*?)\//.exec(raw);
        if (slash) {
          first = slash[1].trim();
          last = slash[2].trim();
        } else {
          const parts = raw.trim().split(/\s+/);
          last = parts.length > 1 ? parts.pop() : '';
          first = parts.join(' ');
        }
        const givn = find(nameNode, 'GIVN');
        const surn = find(nameNode, 'SURN');
        if (givn && givn.value) first = givn.value.trim();
        if (surn && surn.value) last = surn.value.trim();
      }

      const sexNode = find(record, 'SEX');
      const birth = find(record, 'BIRT');
      const death = find(record, 'DEAT');
      const notes = findAll(record, 'NOTE').map((node) => node.value.trim()).filter(Boolean);
      const resi = find(record, 'RESI');
      const buri = find(record, 'BURI');

      const person = {
        id: id,
        first: first || 'Без имени',
        last: last,
        maiden: '',
        sex: sexNode && /^f/i.test(sexNode.value) ? 'f' : 'm',
        birth: birth && find(birth, 'DATE') ? fromGedcomDate(find(birth, 'DATE').value) : '',
        birthPlace: birth && find(birth, 'PLAC') ? clean(find(birth, 'PLAC').value, 200) : '',
        death: death && find(death, 'DATE') ? fromGedcomDate(find(death, 'DATE').value) : '',
        deathPlace: death && find(death, 'PLAC') ? clean(find(death, 'PLAC').value, 200) : '',
        residence: resi && find(resi, 'PLAC') ? clean(find(resi, 'PLAC').value, 200) : '',
        burialPlace: buri && find(buri, 'PLAC') ? clean(find(buri, 'PLAC').value, 200) : '',
        bio: notes.join('\n\n'),
        parents: [],
        spouses: []
      };
      persons.push(person);
      personsByRef.set(record.pointer, person);
    }

    const families = records.filter((record) => record.tag === 'FAM' && record.pointer);

    for (const family of families) {
      const husband = find(family, 'HUSB');
      const wife = find(family, 'WIFE');
      const partners = [husband, wife]
        .filter(Boolean)
        .map((node) => personsByRef.get(node.value))
        .filter(Boolean);

      if (partners.length === 2) {
        if (partners[0].spouses.indexOf(partners[1].id) === -1) partners[0].spouses.push(partners[1].id);
        if (partners[1].spouses.indexOf(partners[0].id) === -1) partners[1].spouses.push(partners[0].id);
      }

      for (const childNode of findAll(family, 'CHIL')) {
        const child = personsByRef.get(childNode.value);
        if (!child) continue;
        for (const partner of partners) {
          if (child.parents.indexOf(partner.id) === -1) child.parents.push(partner.id);
        }
      }
    }

    if (!persons.length) throw new Error('В файле не найдено ни одного человека');
    return { persons: persons };
  }

  global.DrevoGedcom = { toGedcom: toGedcom, fromGedcom: fromGedcom, toGedcomDate: toGedcomDate, fromGedcomDate: fromGedcomDate };
})(typeof window !== 'undefined' ? window : globalThis);
