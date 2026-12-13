/* Аналитика дерева без DOM: даты, люди, статистика, календарь, проверки.
   Вынесено отдельно, чтобы покрывать тестами (как layout.js). */
(function (global) {
  'use strict';

  /* ── Даты ────────────────────────────────────────────────────── */

  const PRECISION_PREFIX = {
    about: 'ок. ',
    before: 'до ',
    after: 'после '
  };
  const BETWEEN_PREFIX = 'между ';

  function splitPrecision(text) {
    const value = String(text || '').trim();
    if (value.charAt(0) === '(' && value.charAt(value.length - 1) === ')') {
      return { precision: 'free', text: value.slice(1, -1).trim() };
    }
    if (value.toLowerCase().indexOf(BETWEEN_PREFIX.trim()) === 0) {
      const inner = value.slice(BETWEEN_PREFIX.length).trim();
      const parts = inner.split(/\s+и\s+/i);
      return {
        precision: 'between',
        text: String(parts[0] || '').trim(),
        text2: String(parts[1] || '').trim()
      };
    }
    for (const key of Object.keys(PRECISION_PREFIX)) {
      const prefix = PRECISION_PREFIX[key];
      if (value.toLowerCase().indexOf(prefix.trim()) === 0) {
        return { precision: key, text: value.slice(prefix.length).trim() };
      }
    }
    return { precision: 'exact', text: value };
  }

  function joinPrecision(text, precision, text2) {
    const value = String(text || '').trim();
    const second = String(text2 || '').trim();
    if (precision === 'free') return value ? '(' + value + ')' : '';
    if (precision === 'between') {
      if (!value) return '';
      if (!second) return value;
      return 'между ' + value + ' и ' + second;
    }
    if (!value) return '';
    return (PRECISION_PREFIX[precision] || '') + value;
  }

  /** Разбирает «12.03.1901», «1901», «март 1901», «1901-1905», «ок. 1901». */
  function parseDate(value) {
    const { precision, text, text2 } = splitPrecision(value);

    if (precision === 'between') {
      const from = parseDate(text);
      const to = parseDate(text2);
      return {
        raw: String(value || '').trim(),
        precision: 'between',
        year: from.year,
        yearTo: to.year,
        month: from.month,
        day: from.day,
        valid: !!(from.year || to.year)
      };
    }

    if (precision === 'free') {
      const inner = parseDate(text);
      return Object.assign({}, inner, {
        raw: String(value || '').trim(),
        precision: 'free',
        valid: String(text || '').trim() !== ''
      });
    }

    const result = {
      raw: String(value || '').trim(),
      precision: precision,
      year: null,
      yearTo: null,
      month: null,
      day: null,
      valid: false
    };
    if (!text) return result;

    const range = /(\d{3,4})\s*[-—–]\s*(\d{3,4})/.exec(text);
    if (range) {
      result.year = Number(range[1]);
      result.yearTo = Number(range[2]);
      result.valid = true;
      return result;
    }

    const full = /(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{3,4})/.exec(text);
    if (full) {
      result.day = Number(full[1]);
      result.month = Number(full[2]);
      result.year = Number(full[3]);
      if (result.month >= 1 && result.month <= 12 && result.day >= 1 && result.day <= 31) {
        result.valid = true;
        return result;
      }
    }

    const monthOnly = /(\d{1,2})[.\-/](\d{3,4})/.exec(text);
    if (monthOnly) {
      result.month = Number(monthOnly[1]);
      result.year = Number(monthOnly[2]);
      result.valid = result.month >= 1 && result.month <= 12;
      return result;
    }

    const yearOnly = /(\d{3,4})/.exec(text);
    if (yearOnly) {
      result.year = Number(yearOnly[1]);
      result.valid = true;
    }
    return result;
  }

  const yearOf = (value) => {
    const parsed = parseDate(value);
    return parsed.year;
  };

  function yearsText(person) {
    const birth = parseDate(person.birth);
    const death = parseDate(person.death);
    const from = birth.year;
    const to = death.year;
    if (from && to) return from + ' – ' + to;
    if (from) return 'род. ' + (birth.precision === 'about' ? '≈ ' + from : from);
    if (to) return '† ' + to;
    return '';
  }

  function lifespan(person) {
    const birth = parseDate(person.birth);
    const death = parseDate(person.death);
    if (!birth.year) return null;
    if (!death.year) return null;
    return death.year - birth.year;
  }

  function lifeStatus(person) {
    const raw = String((person && person.lifeStatus) || '').trim();
    if (raw === 'alive' || raw === 'dead' || raw === 'unknown') return raw;
    return String((person && person.death) || '').trim() ? 'dead' : 'alive';
  }

  const isAlive = (person) => lifeStatus(person) !== 'dead';

  const LIFE_LABELS = { alive: 'жив(а)', dead: 'умер(ла)', unknown: 'неизвестно' };
  const lifeLabel = (person) => LIFE_LABELS[lifeStatus(person)];

  function ageNow(person, currentYear) {
    const birth = parseDate(person.birth);
    if (!birth.year) return null;
    if (!isAlive(person)) return lifespan(person);
    return (currentYear || new Date().getFullYear()) - birth.year;
  }

  /* ── Имя и родство ───────────────────────────────────────────── */

  const nameOf = (person) =>
    [person && person.first, person && person.last].filter(Boolean).join(' ') || 'Без имени';

  const INITIALS = (person) => {
    const a = String((person && person.first) || '').trim().charAt(0);
    const b = String((person && person.last) || '').trim().charAt(0);
    return (a + b).toUpperCase() || '?';
  };

  function indexPersons(persons) {
    const map = new Map();
    for (const person of persons || []) map.set(person.id, person);
    return map;
  }

  function childrenMap(persons) {
    const map = new Map();
    for (const person of persons || []) map.set(person.id, []);
    for (const person of persons || []) {
      for (const parentId of person.parents || []) {
        const list = map.get(parentId);
        if (list) list.push(person);
      }
    }
    return map;
  }

  function generations(persons) {
    const byId = indexPersons(persons);
    const level = new Map();
    for (const person of persons || []) level.set(person.id, 0);
    for (let iter = 0; iter < 20; iter++) {
      let changed = false;
      for (const person of persons || []) {
        let next = 0;
        for (const parentId of person.parents || []) {
          if (!byId.has(parentId)) continue;
          next = Math.max(next, (level.get(parentId) || 0) + 1);
        }
        if (next > (level.get(person.id) || 0)) {
          level.set(person.id, next);
          changed = true;
        }
      }
      if (!changed) break;
    }
    return level;
  }

  /* ── Люди: поиск, фильтры, сортировка ────────────────────────── */

  const FILTERS = {
    all: () => true,
    alive: (person) => isAlive(person),
    dead: (person) => !isAlive(person),
    nodates: (person) => !parseDate(person.birth).year
  };

  function filterPeople(persons, options) {
    const opts = options || {};
    const query = String(opts.query || '').trim().toLowerCase();
    const words = query ? query.split(/\s+/) : [];
    const children = childrenMap(persons);
    const levels = generations(persons);

    let list = (persons || []).filter((person) => {
      const accepts = FILTERS[opts.filter] || FILTERS.all;
      if (!accepts(person)) return false;
      if (!words.length) return true;
      const haystack = [
        person.first,
        person.last,
        person.maiden,
        person.birth,
        person.death,
        person.birthPlace,
        person.deathPlace,
        person.bio
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return words.every((word) => haystack.indexOf(word) !== -1);
    });

    list = list.map((person) => ({
      person: person,
      name: nameOf(person),
      years: yearsText(person),
      birthYear: parseDate(person.birth).year,
      generation: (levels.get(person.id) || 0) + 1,
      children: (children.get(person.id) || []).length,
      parents: (person.parents || []).length,
      alive: isAlive(person)
    }));

    const sort = opts.sort || 'name';
    list.sort((a, b) => {
      if (sort === 'birth') return (a.birthYear || 9999) - (b.birthYear || 9999) || a.name.localeCompare(b.name, 'ru');
      if (sort === 'birth-desc') return (b.birthYear || 0) - (a.birthYear || 0) || a.name.localeCompare(b.name, 'ru');
      if (sort === 'generation') return a.generation - b.generation || a.name.localeCompare(b.name, 'ru');
      if (sort === 'children') return b.children - a.children || a.name.localeCompare(b.name, 'ru');
      return a.name.localeCompare(b.name, 'ru');
    });

    return list;
  }

  /* ── Статистика ──────────────────────────────────────────────── */

  function topCounts(values, limit) {
    const counts = new Map();
    for (const value of values) {
      const key = String(value || '').trim();
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
      .slice(0, limit || 8)
      .map(([name, count]) => ({ name: name, count: count }));
  }

  function computeStats(persons, currentYear) {
    const list = persons || [];
    const now = currentYear || new Date().getFullYear();
    const levels = generations(list);
    const children = childrenMap(list);

    let men = 0;
    let women = 0;
    let alive = 0;
    let dead = 0;
    let withDates = 0;
    let earliest = null;
    let latest = null;
    let sumLifespan = 0;
    let lifespanCount = 0;
    let oldest = null;
    let maxGeneration = 0;
    let biggestFamily = null;

    for (const person of list) {
      if (person.sex === 'f') women++;
      else men++;
      if (isAlive(person)) alive++;
      else dead++;

      const birth = parseDate(person.birth);
      if (birth.year) {
        withDates++;
        if (earliest === null || birth.year < earliest) earliest = birth.year;
        if (latest === null || birth.year > latest) latest = birth.year;
        const age = isAlive(person) ? now - birth.year : lifespan(person);
        if (age !== null && age >= 0 && age < 130) {
          if (!oldest || age > oldest.age) oldest = { id: person.id, name: nameOf(person), age: age };
        }
      }

      const span = lifespan(person);
      if (span !== null && span >= 0 && span < 130) {
        sumLifespan += span;
        lifespanCount++;
      }

      const generation = (levels.get(person.id) || 0) + 1;
      if (generation > maxGeneration) maxGeneration = generation;

      const kids = (children.get(person.id) || []).length;
      if (!biggestFamily || kids > biggestFamily.children) {
        biggestFamily = { id: person.id, name: nameOf(person), children: kids };
      }
    }

    const surnames = topCounts(list.map((p) => p.last), 10);
    const places = topCounts(
      list.map((p) => String(p.birthPlace || '').split(',')[0]),
      10
    );

    return {
      total: list.length,
      men: men,
      women: women,
      alive: alive,
      dead: dead,
      withDates: withDates,
      withoutDates: list.length - withDates,
      generations: list.length ? maxGeneration : 0,
      earliestBirth: earliest,
      latestBirth: latest,
      averageLifespan: lifespanCount ? Math.round((sumLifespan / lifespanCount) * 10) / 10 : null,
      oldest: oldest,
      biggestFamily: biggestFamily && biggestFamily.children ? biggestFamily : null,
      surnames: surnames,
      places: places
    };
  }

  /* ── Календарь: дни рождения и даты памяти ───────────────────── */

  const MONTHS = [
    'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
  ];

  function buildCalendar(persons, today) {
    const now = today ? new Date(today) : new Date();
    const currentMonth = now.getMonth() + 1;
    const currentDay = now.getDate();
    const currentYear = now.getFullYear();

    const months = MONTHS.map((title, index) => ({ month: index + 1, title: title, items: [] }));

    for (const person of persons || []) {
      const birth = parseDate(person.birth);
      const death = parseDate(person.death);

      if (birth.month) {
        months[birth.month - 1].items.push({
          id: person.id,
          name: nameOf(person),
          day: birth.day || null,
          year: birth.year,
          kind: 'birth',
          age: birth.year && isAlive(person) ? currentYear - birth.year : null,
          dead: !isAlive(person)
        });
      }
      if (death.month) {
        months[death.month - 1].items.push({
          id: person.id,
          name: nameOf(person),
          day: death.day || null,
          year: death.year,
          kind: 'death',
          age: null,
          dead: true
        });
      }
    }

    for (const month of months) {
      month.items.sort(
        (a, b) => (a.day || 99) - (b.day || 99) || a.name.localeCompare(b.name, 'ru')
      );
    }

    const upcoming = [];
    for (const month of months) {
      for (const item of month.items) {
        if (!item.day) continue;
        const distance =
          (month.month - currentMonth) * 31 + (item.day - currentDay);
        if (distance >= 0 && distance <= 30) {
          upcoming.push(Object.assign({ month: month.month, monthTitle: month.title, distance: distance }, item));
        }
      }
    }
    upcoming.sort((a, b) => a.distance - b.distance || a.name.localeCompare(b.name, 'ru'));

    return { months: months, upcoming: upcoming, filled: months.filter((m) => m.items.length).length };
  }

  /* ── Проверка древа ──────────────────────────────────────────── */

  function checkTree(persons) {
    const list = persons || [];
    const byId = indexPersons(list);
    const issues = [];

    const add = (type, severity, message, ids) => issues.push({ type, severity, message, ids });

    for (const person of list) {
      const name = nameOf(person);
      const birth = parseDate(person.birth);
      const death = parseDate(person.death);
      const hasFamily =
        (person.parents || []).length ||
        (person.spouses || []).length ||
        list.some((other) => (other.parents || []).indexOf(person.id) !== -1);

      if (person.sex !== 'm' && person.sex !== 'f') {
        add('no-sex', 'warn', 'Не указан пол: ' + name, [person.id]);
      }
      if (!birth.year && !death.year) {
        add('no-dates', 'warn', 'У человека нет ни одной даты: ' + name, [person.id]);
      }
      if (!hasFamily) {
        add('no-family', 'info', 'Нет связей с родственниками: ' + name, [person.id]);
      }
      if (birth.year && death.year && death.year < birth.year) {
        add('death-before-birth', 'error', 'Дата смерти раньше рождения: ' + name, [person.id]);
      }
      if (birth.year && birth.year > new Date().getFullYear()) {
        add('future-birth', 'warn', 'Дата рождения в будущем: ' + name, [person.id]);
      }
      const span = lifespan(person);
      if (span !== null && span > 110) {
        add('long-life', 'warn', 'Возраст больше 110 лет — проверьте даты: ' + name, [person.id]);
      }

      for (const parentId of person.parents || []) {
        const parent = byId.get(parentId);
        if (!parent) {
          add('broken-link', 'error', 'Связь с несуществующим человеком: ' + name, [person.id]);
          continue;
        }
        const parentBirth = parseDate(parent.birth).year;
        if (birth.year && parentBirth) {
          const diff = birth.year - parentBirth;
          if (diff <= 0) {
            add('parent-younger', 'error', 'Родитель младше ребёнка: ' + nameOf(parent) + ' → ' + name, [
              parent.id,
              person.id
            ]);
          } else if (diff < 12) {
            add('parent-too-young', 'warn', 'Разница с родителем меньше 12 лет: ' + nameOf(parent) + ' → ' + name, [
              parent.id,
              person.id
            ]);
          }
        }
      }

      for (const spouseId of person.spouses || []) {
        if (spouseId === person.id) {
          add('self-spouse', 'error', 'Человек указан супругом самому себе: ' + name, [person.id]);
          continue;
        }
        const spouse = byId.get(spouseId);
        if (!spouse) {
          add('broken-link', 'error', 'Связь с несуществующим супругом: ' + name, [person.id]);
          continue;
        }
        // супруг оказался родителем или ребёнком
        if ((person.parents || []).indexOf(spouseId) !== -1) {
          add('spouse-is-parent', 'error', 'Супруг(а) указан(а) родителем: ' + nameOf(spouse) + ' → ' + name, [
            spouse.id,
            person.id
          ]);
        }
        if ((spouse.parents || []).indexOf(person.id) !== -1) {
          add('spouse-is-child', 'error', 'Супруг(а) указан(а) ребёнком: ' + name + ' → ' + nameOf(spouse), [
            person.id,
            spouse.id
          ]);
        }
      }
    }

    // дубликаты: одинаковые ФИО и совпадающий год рождения
    const seen = new Map();
    for (const person of list) {
      const birth = parseDate(person.birth).year || '';
      const key = nameOf(person).toLowerCase() + '|' + birth;
      const list0 = seen.get(key) || [];
      list0.push(person);
      seen.set(key, list0);
    }
    for (const [, group] of seen) {
      if (group.length > 1) {
        add(
          'duplicate',
          'warn',
          'Похожие записи (' + group.length + '): ' + group.map(nameOf).join(', '),
          group.map((p) => p.id)
        );
      }
    }

    const order = { error: 0, warn: 1, info: 2 };
    issues.sort((a, b) => order[a.severity] - order[b.severity] || a.message.localeCompare(b.message, 'ru'));

    return {
      issues: issues,
      errors: issues.filter((i) => i.severity === 'error').length,
      warnings: issues.filter((i) => i.severity === 'warn').length,
      notes: issues.filter((i) => i.severity === 'info').length
    };
  }

  /* ── Места ───────────────────────────────────────────────────── */

  /** Все места рождения и смерти с числом людей. */
  function places(persons) {
    const map = new Map();
    const add = (name, kind, person) => {
      const key = String(name || '').trim();
      if (!key) return;
      const item = map.get(key) || { name: key, births: 0, deaths: 0, ids: [] };
      if (kind === 'birth') item.births += 1;
      else item.deaths += 1;
      if (item.ids.indexOf(person.id) === -1) item.ids.push(person.id);
      map.set(key, item);
    };
    for (const person of persons || []) {
      add(person.birthPlace, 'birth', person);
      add(person.deathPlace, 'death', person);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.births + b.deaths - (a.births + a.deaths) || a.name.localeCompare(b.name, 'ru')
    );
  }

  /* ── Кем приходится ─────────────────────────────────────────── */

  const TERMS = {
    father: ['папа', 'мама'],
    son: ['сын', 'дочь'],
    brother: ['брат', 'сестра'],
    husband: ['муж', 'жена'],
    grandfather: ['дед', 'бабушка'],
    grandson: ['внук', 'внучка'],
    greatGrandfather: ['прадед', 'прабабушка'],
    greatGrandson: ['правнук', 'правнучка'],
    uncle: ['дядя', 'тётя'],
    nephew: ['племянник', 'племянница'],
    cousin: ['двоюродный брат', 'двоюродная сестра'],
    fatherInLaw: ['тесть', 'тёща'],
    sonInLaw: ['зять', 'невестка'],
    brotherInLaw: ['шурин', 'свояченица']
  };

  function term(key, person) {
    const pair = TERMS[key];
    if (!pair) return '';
    return person && person.sex === 'f' ? pair[1] : pair[0];
  }

  /** Возвращает Map: id → «кем приходится» относительно focusId. */
  function kinshipTerms(persons, focusId) {
    const result = new Map();
    const focus = (persons || []).find((p) => p.id === focusId);
    if (!focus) return result;

    const byId = indexPersons(persons);
    const kids = childrenMap(persons);
    const idsOf = (list) =>
      (list || []).map((item) => (typeof item === 'string' ? item : item && item.id)).filter(Boolean);
    const parentIds = (person) => idsOf(person.parents);
    const spouseIds = (person) => idsOf(person.spouses);
    const children = (id) => kids.get(id) || [];
    const put = (person, key) => {
      if (!person || person.id === focusId || result.has(person.id)) return;
      const value = term(key, person);
      if (value) result.set(person.id, value);
    };

    for (const id of parentIds(focus)) put(byId.get(id), 'father');
    for (const child of children(focus.id)) put(child, 'son');
    for (const id of spouseIds(focus)) put(byId.get(id), 'husband');

    for (const parentId of parentIds(focus)) {
      const parent = byId.get(parentId);
      if (!parent) continue;
      for (const sibling of children(parent.id)) {
        if (sibling.id !== focus.id) put(sibling, 'brother');
      }
    }

    for (const parentId of parentIds(focus)) {
      const parent = byId.get(parentId);
      if (!parent) continue;
      for (const grandId of parentIds(parent)) put(byId.get(grandId), 'grandfather');
    }
    for (const child of children(focus.id)) {
      for (const grandchild of children(child.id)) put(grandchild, 'grandson');
    }

    for (const parentId of parentIds(focus)) {
      const parent = byId.get(parentId);
      if (!parent) continue;
      for (const grandId of parentIds(parent)) {
        const grand = byId.get(grandId);
        if (!grand) continue;
        for (const greatId of parentIds(grand)) put(byId.get(greatId), 'greatGrandfather');
      }
    }
    for (const child of children(focus.id)) {
      for (const grandchild of children(child.id)) {
        for (const great of children(grandchild.id)) put(great, 'greatGrandson');
      }
    }

    for (const parentId of parentIds(focus)) {
      const parent = byId.get(parentId);
      if (!parent) continue;
      for (const grandId of parentIds(parent)) {
        const grand = byId.get(grandId);
        if (!grand) continue;
        for (const uncle of children(grand.id)) {
          if (uncle.id === parent.id) continue;
          put(uncle, 'uncle');
          for (const cousin of children(uncle.id)) put(cousin, 'cousin');
        }
      }
    }
    for (const [id, label] of Array.from(result.entries())) {
      if (label !== TERMS.brother[0] && label !== TERMS.brother[1]) continue;
      for (const nephew of children(id)) put(nephew, 'nephew');
    }

    for (const spouseId of spouseIds(focus)) {
      const spouse = byId.get(spouseId);
      if (!spouse) continue;
      for (const inLaw of parentIds(spouse)) put(byId.get(inLaw), 'fatherInLaw');
      for (const partner of spouseIds(spouse)) put(byId.get(partner), 'brotherInLaw');
    }
    for (const child of children(focus.id)) {
      for (const partner of spouseIds(child)) put(byId.get(partner), 'sonInLaw');
    }

    return result;
  }

  const kinshipLabel = (map, id) => (map && map.get ? map.get(id) || '' : '');

  /* ── SVG-экспорт дерева ─────────────────────────────────────── */

  const escapeXml = (value) =>
    String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  /** Готовый SVG всего дерева: можно сохранить файлом и распечатать в PDF. */
  function treeToSvg(tree, options) {
    const opts = options || {};
    const nodes = (tree && tree.nodes) || [];
    const links = (tree && tree.links) || [];
    const bounds = (tree && tree.bounds) || { width: 0, height: 0 };
    const pad = 24;
    const width = Math.max(1, Math.round(bounds.width + pad * 2));
    const height = Math.max(1, Math.round(bounds.height + pad * 2));
    const title = opts.title || 'Семейное древо';
    const colors = opts.colors || {};
    const male = colors.male || '#3a6ea5';
    const female = colors.female || '#a8446f';
    const neutral = colors.neutral || '#6b7671';
    const ink = colors.ink || '#16211d';
    const muted = colors.muted || '#667471';
    const line = colors.line || '#b9c7c0';
    const surface = colors.surface || '#ffffff';
    const border = colors.border || '#d7e0db';
    const font = "'Segoe UI', system-ui, Arial, sans-serif";

    const parts = [];
    parts.push('<?xml version="1.0" encoding="UTF-8"?>');
    parts.push(
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
        '" viewBox="0 0 ' + width + ' ' + height + '">'
    );
    parts.push('<rect width="100%" height="100%" fill="' + surface + '"/>');
    parts.push(
      '<text x="' + pad + '" y="' + (pad + 10) + '" font-family="' + font + '" font-size="18" ' +
        'font-weight="600" fill="' + ink + '">' + escapeXml(title) + '</text>'
    );
    parts.push('<g transform="translate(' + pad + ',' + (pad + 28) + ')" font-family="' + font + '">');

    for (const link of links) {
      if (link.type === 'spouse-mark') {
        parts.push(
          '<circle cx="' + link.x + '" cy="' + link.y + '" r="3.5" fill="' + surface +
            '" stroke="' + line + '" stroke-width="1.6"/>'
        );
        continue;
      }
      const dash = link.type === 'spouse' ? ' stroke-dasharray="4 4"' : '';
      parts.push('<path d="' + link.d + '" fill="none" stroke="' + line + '" stroke-width="1.8"' + dash + '/>');
    }

    for (const node of nodes) {
      const person = node.person || {};
      const accent = person.sex === 'f' ? female : person.sex === 'u' ? neutral : male;
      parts.push('<g>');
      parts.push(
        '<rect x="' + node.x + '" y="' + node.y + '" width="' + node.w + '" height="' + node.h +
          '" rx="14" fill="' + surface + '" stroke="' + border + '" stroke-width="1"/>'
      );
      parts.push(
        '<rect x="' + node.x + '" y="' + node.y + '" width="4.5" height="' + node.h +
          '" rx="2" fill="' + accent + '"/>'
      );
      parts.push(
        '<circle cx="' + (node.x + 28) + '" cy="' + (node.y + node.h / 2) + '" r="17" fill="' + accent + '/>'
      );
      parts.push(
        '<text x="' + (node.x + 28) + '" y="' + (node.y + node.h / 2 + 4) + '" text-anchor="middle" ' +
          'font-size="11" font-weight="700" fill="#ffffff">' + escapeXml(INITIALS(person)) + '</text>'
      );
      const name =
        [person.last, person.first, person.middle]
          .map((v) => String(v || '').trim())
          .filter(Boolean)
          .join(' ') || nameOf(person);
      const short = name.length > 17 ? name.slice(0, 16) + '…' : name;
      parts.push(
        '<text x="' + (node.x + 54) + '" y="' + (node.y + 32) + '" font-size="13" font-weight="600" fill="' +
          ink + '">' + escapeXml(short) + '</text>'
      );
      parts.push(
        '<text x="' + (node.x + 54) + '" y="' + (node.y + 50) + '" font-size="11.5" fill="' + muted + '">' +
          escapeXml(yearsText(person) || '—') + '</text>'
      );
      if (String(person.death || '').trim()) {
        const candleX = node.x + node.w - 22;
        const candleY = node.y + node.h - 28;
        parts.push(
          '<g><rect x="' + candleX + '" y="' + (candleY + 9) + '" width="7" height="15" rx="2" fill="#d9b382"/>' +
            '<ellipse cx="' + (candleX + 3.5) + '" cy="' + (candleY + 4) + '" rx="3" ry="4.5" fill="#f0a13a"/></g>'
        );
      }
      parts.push('</g>');
    }

    parts.push('</g>');
    parts.push('</svg>');
    return parts.join('');
  }

  /* ── Объединение дублей ─────────────────────────────────────── */

  /**
   * Сливает two записи об одном человеке: связи и данные переходят в keepId.
   * Возвращает новый массив persons (исходный не меняется).
   */
  function mergePersons(persons, keepId, dropId) {
    if (!keepId || !dropId || keepId === dropId) return persons;
    const list = persons.map((p) => Object.assign({}, p));
    const keep = list.find((p) => p.id === keepId);
    const drop = list.find((p) => p.id === dropId);
    if (!keep || !drop) return persons;

    const idsOf = (value) =>
      (value || [])
        .map((item) => (typeof item === 'string' ? item : item && item.id))
        .filter(Boolean);

    const keepParents = idsOf(keep.parents);
    const keepSpouses = idsOf(keep.spouses);

    for (const parentId of idsOf(drop.parents)) {
      if (parentId !== keepId && keepParents.indexOf(parentId) === -1) keepParents.push(parentId);
    }
    for (const spouseId of idsOf(drop.spouses)) {
      if (spouseId !== keepId && keepSpouses.indexOf(spouseId) === -1) keepSpouses.push(spouseId);
    }

    keep.parents = keepParents;
    keep.spouses = keepSpouses;

    // данные: заполняем пустые поля из удаляемой записи
    const fields = ['first', 'last', 'maiden', 'birth', 'birthPlace', 'death', 'deathPlace'];
    for (const field of fields) {
      if (!String(keep[field] || '').trim() && String(drop[field] || '').trim()) keep[field] = drop[field];
    }
    if (drop.bio && drop.bio.trim() && drop.bio.trim() !== String(keep.bio || '').trim()) {
      keep.bio = [String(keep.bio || '').trim(), drop.bio.trim()].filter(Boolean).join('\n\n');
    }
    if (!keep.parentTypes) keep.parentTypes = {};
    Object.assign(keep.parentTypes, drop.parentTypes || {});
    if (!keep.spouseTypes) keep.spouseTypes = {};
    Object.assign(keep.spouseTypes, drop.spouseTypes || {});

    // все ссылки на удаляемого человека ведут теперь на оставшегося
    const replace = (value) =>
      (value || []).map((item) => {
        if (typeof item === 'string') return item === dropId ? keepId : item;
        if (!item || typeof item !== 'object') return item;
        return Object.assign({}, item, { id: item.id === dropId ? keepId : item.id });
      });

    for (const person of list) {
      if (person.id === dropId) continue;
      const parents = replace(person.parents).filter((id, index, all) => {
        const value = typeof id === 'string' ? id : id && id.id;
        return value !== person.id && all.findIndex((other) => (typeof other === 'string' ? other : other && other.id) === value) === index;
      });
      const spouses = replace(person.spouses).filter((id, index, all) => {
        const value = typeof id === 'string' ? id : id && id.id;
        return value !== person.id && all.findIndex((other) => (typeof other === 'string' ? other : other && other.id) === value) === index;
      });
      person.parents = parents;
      person.spouses = spouses;
    }

    return list.filter((person) => person.id !== dropId);
  }


  /* ── Фильтр древа: кровные связи и число поколений ──────────── */

  const parentIdsOf = (person) =>
    (person.parents || [])
      .map((link) => (typeof link === 'string' ? link : link && link.id))
      .filter(Boolean);

  const spouseIdsOf = (person) =>
    (person.spouses || [])
      .map((link) => (typeof link === 'string' ? link : link && link.id))
      .filter(Boolean);

  /**
   * Наборы людей для «Вида древа».
   * mode: all | blood | blood-partners | direct; depth: 1..7 (7 — без ограничений).
   * Возвращает { ids:Set, list:[], counts:{...} }.
   */
  function treeFilterIds(persons, options) {
    const opts = options || {};
    const list = (persons || []).filter((person) => person && person.id);
    const byId = indexPersons(list);
    const mainId = opts.mainId && byId.has(opts.mainId) ? opts.mainId : null;
    const rawDepth = Number(opts.depth);
    const depth = rawDepth >= 1 && rawDepth < 7 ? rawDepth : 7;

    const childrenMap = new Map();
    for (const person of list) {
      for (const parentId of parentIdsOf(person)) {
        if (!byId.has(parentId)) continue;
        const bucket = childrenMap.get(parentId) || [];
        bucket.push(person.id);
        childrenMap.set(parentId, bucket);
      }
    }
    const childrenOf = (id) => childrenMap.get(id) || [];

    // кровные: компоненты связности по связям родитель-ребёнок
    const blood = new Set();
    const visited = new Set();
    for (const person of list) {
      if (visited.has(person.id)) continue;
      const queue = [person.id];
      const component = [];
      visited.add(person.id);
      while (queue.length) {
        const id = queue.shift();
        component.push(id);
        const current = byId.get(id);
        const around = parentIdsOf(current || {}).concat(childrenOf(id));
        for (const next of around) {
          if (!byId.has(next) || visited.has(next)) continue;
          visited.add(next);
          queue.push(next);
        }
      }
      const hasEdge = component.some(
        (id) => parentIdsOf(byId.get(id)).length > 0 || childrenOf(id).length > 0
      );
      if (hasEdge) for (const id of component) blood.add(id);
    }

    // кровные + их партнёры
    const bloodPartners = new Set(blood);
    for (const id of Array.from(blood)) {
      for (const spouseId of spouseIdsOf(byId.get(id) || {})) {
        if (byId.has(spouseId)) bloodPartners.add(spouseId);
      }
    }

    // прямые предки и потомки главной персоны
    const direct = new Set();
    if (mainId) {
      const up = [mainId];
      while (up.length) {
        const id = up.pop();
        for (const parentId of parentIdsOf(byId.get(id) || {})) {
          if (!byId.has(parentId) || direct.has(parentId)) continue;
          direct.add(parentId);
          up.push(parentId);
        }
      }
      const down = [mainId];
      const downSeen = new Set([mainId]);
      while (down.length) {
        const id = down.pop();
        for (const childId of childrenOf(id)) {
          if (downSeen.has(childId)) continue;
          downSeen.add(childId);
          direct.add(childId);
          down.push(childId);
        }
      }
      direct.add(mainId);
    }

    // ограничение «количество поколений» — шаги по любым родственным связям
    let allowed = null;
    if (mainId && depth < 7) {
      allowed = new Set([mainId]);
      let frontier = [mainId];
      for (let step = 0; step < depth; step += 1) {
        const next = [];
        for (const id of frontier) {
          const person = byId.get(id) || {};
          const around = parentIdsOf(person).concat(childrenOf(id), spouseIdsOf(person));
          for (const otherId of around) {
            if (!byId.has(otherId) || allowed.has(otherId)) continue;
            allowed.add(otherId);
            next.push(otherId);
          }
        }
        frontier = next;
      }
    }

    // «прямые предки и потомки» без главной персоны не посчитать — показываем всех
    const mode = opts.mode === 'direct' && !mainId ? 'all' : opts.mode;
    const base =
      mode === 'blood' ? blood : mode === 'blood-partners' ? bloodPartners : mode === 'direct' ? direct : null;

    const list2 = list.filter((person) => {
      if (base && !base.has(person.id)) return false;
      if (allowed && !allowed.has(person.id)) return false;
      return true;
    });

    return {
      ids: new Set(list2.map((person) => person.id)),
      list: list2,
      counts: {
        all: list.length,
        blood: blood.size,
        bloodPartners: bloodPartners.size,
        direct: direct.size
      }
    };
  }


  /* ── Радиальные схемы: веерная и круговая ────────────────────── */

  function radialSvg(tree, options) {
    const opts = options || {};
    const nodes = (tree.nodes || []).slice();
    if (!nodes.length) return '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>';

    const rows = nodes.map((node) => node.row);
    const minRow = Math.min.apply(null, rows);
    const maxX = Math.max.apply(null, nodes.map((node) => node.x + (node.w || 170))) || 1;
    const span = Math.PI * 1.92;
    const ringStep = opts.ringStep || 150;
    const baseRadius = opts.baseRadius || 110;
    const maxRow = Math.max.apply(null, rows);

    const center = baseRadius + (maxRow - minRow) * ringStep + 40;
    const size = center * 2 + 120;

    const place = (node) => {
      const radius = baseRadius + (node.row - minRow) * ringStep;
      const angle = -Math.PI / 2 + ((node.x + (node.w || 170) / 2) / maxX) * span;
      return {
        x: center + Math.cos(angle) * radius,
        y: center + Math.sin(angle) * radius,
        angle: angle,
        radius: radius
      };
    };

    const points = new Map();
    for (const node of nodes) points.set(node.id, place(node));

    const esc = (value) =>
      String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const parts = [];
    parts.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">');
    parts.push('<rect width="' + size + '" height="' + size + '" fill="#ffffff"/>');
    parts.push('<text x="' + center + '" y="34" text-anchor="middle" font-family="system-ui, sans-serif" font-size="20" font-weight="700" fill="#16211d">' + esc(opts.title || 'Семейное древо') + '</text>');
    if (opts.subtitle) {
      parts.push('<text x="' + center + '" y="56" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" fill="#667471">' + esc(opts.subtitle) + '</text>');
    }

    // кольца поколений
    for (let row = minRow; row <= maxRow; row += 1) {
      const radius = baseRadius + (row - minRow) * ringStep;
      parts.push('<circle cx="' + center + '" cy="' + center + '" r="' + radius + '" fill="none" stroke="#e6ece9" stroke-width="1"/>');
    }

    // связи
    for (const link of tree.links || []) {
      if (link.type === 'spouse-mark') continue;
      const ids = link.ids || [];
      const from = points.get(ids[0]);
      const to = points.get(ids[1] || ids[0]);
      if (!from || !to) continue;
      parts.push(
        '<line x1="' + Math.round(from.x) + '" y1="' + Math.round(from.y) + '" x2="' + Math.round(to.x) + '" y2="' + Math.round(to.y) +
        '" stroke="' + (link.relation === 'spouse' ? '#b983c9' : '#9db4a9') + '" stroke-width="1.4"/>'
      );
    }

    // люди
    for (const node of nodes) {
      const point = points.get(node.id);
      const person = node.person || {};
      const male = person.sex !== 'f';
      const initials = String(((person.last || '').slice(0, 1) + (person.first || '').slice(0, 1)) || '?').toUpperCase();
      const name = [person.last, person.first].filter(Boolean).join(' ') || 'Без имени';
      parts.push('<circle cx="' + Math.round(point.x) + '" cy="' + Math.round(point.y) + '" r="22" fill="' + (male ? '#eaf1fb' : '#fbeaf1') + '" stroke="' + (male ? '#3a6ea5' : '#a8446f') + '" stroke-width="1.6"/>');
      parts.push('<text x="' + Math.round(point.x) + '" y="' + Math.round(point.y + 4) + '" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="' + (male ? '#3a6ea5' : '#a8446f') + '">' + esc(initials) + '</text>');
      const degrees = (point.angle * 180) / Math.PI;
      const flip = degrees > 90 && degrees < 270;
      parts.push(
        '<text transform="translate(' + Math.round(point.x) + ',' + Math.round(point.y + 38) + ') rotate(' + (flip ? degrees + 180 : degrees) + ')" ' +
        'text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" fill="#16211d">' + esc(name) + '</text>'
      );
    }

    parts.push('</svg>');
    return parts.join('');
  }


  /* ── Ближайшие даты: дни рождения и годовщины ────────────────── */

  /**
   * События в ближайшие days дней.
   * opts.today — Date для тестов; opts.events — [{kind:'marriage', date, personId, place}].
   */
  function upcoming(persons, opts) {
    const options = opts || {};
    const days = Number(options.days) || 30;
    const today = options.today instanceof Date ? options.today : new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const result = [];

    const push = (kind, person, date, extra) => {
      if (!date || !date.month || !date.day) return;
      for (let yearOffset = 0; yearOffset <= 1; yearOffset += 1) {
        const year = start.getFullYear() + yearOffset;
        const when = new Date(year, date.month - 1, date.day);
        const diff = Math.round((when - start) / 86400000);
        if (diff < 0 || diff > days) continue;
        result.push({
          kind: kind,
          personId: person.id,
          name: [person.first, person.last].filter(Boolean).join(' ') || 'Без имени',
          day: date.day,
          month: date.month,
          year: date.year || null,
          date: when,
          daysLeft: diff,
          age: date.year ? year - date.year : null,
          place: (extra && extra.place) || '',
          title: (extra && extra.title) || ''
        });
        break;
      }
    };

    for (const person of persons || []) {
      const birth = parseDate(person.birth);
      if (birth.year || birth.month) {
        push(isAlive(person) ? 'birthday' : 'memory', person, { month: birth.month, day: birth.day, year: birth.year });
      }
    }

    for (const event of options.events || []) {
      if (event.kind !== 'marriage' && event.kind !== 'wedding') continue;
      const person = (persons || []).find((item) => item.id === event.personId);
      if (!person) continue;
      const parsed = parseDate(event.date);
      push('anniversary', person, { month: parsed.month, day: parsed.day, year: parsed.year }, {
        place: event.place,
        title: 'Годовщина свадьбы'
      });
    }

    return result.sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name, 'ru'));
  }

  /** Текст дайджеста: «12 марта — День рождения Анны (45 лет)». */
  function digestText(items, options) {
    const opts = options || {};
    const months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
    const title = opts.title || 'Семейное древо';
    if (!items || !items.length) {
      return 'В ближайшие дни в семье нет дней рождения и годовщин — «' + title + '».';
    }
    const lines = items.map((item) => {
      const day = item.day + ' ' + months[(item.month || 1) - 1];
      if (item.kind === 'birthday') {
        return day + ' — день рождения: ' + item.name + (item.age && item.age > 0 ? ' (' + item.age + ')' : '');
      }
      if (item.kind === 'anniversary') {
        return day + ' — годовщина свадьбы: ' + item.name;
      }
      return day + ' — день памяти: ' + item.name;
    });
    return 'Ближайшие даты — «' + title + '»:\n\n' + lines.join('\n') + '\n\nХорошего дня!';
  }


  /**
   * Подозрительные связи родитель-ребёнок: родитель родился позже ребёнка
   * или разница меньше 12 лет — вероятно, связь записана наоборот.
   */
  function suspectParents(persons) {
    const byId = indexPersons(persons || []);
    const list = [];
    for (const person of persons || []) {
      const childBirth = parseDate(person.birth).year;
      for (const parentId of person.parents || []) {
        const parent = byId.get(parentId);
        if (!parent) continue;
        const parentBirth = parseDate(parent.birth).year;
        if (!childBirth || !parentBirth) continue;
        const diff = childBirth - parentBirth;
        if (diff <= 0 || diff < 12) {
          list.push({
            childId: person.id,
            parentId: parent.id,
            childName: nameOf(person),
            parentName: nameOf(parent),
            childBirth: childBirth,
            parentBirth: parentBirth,
            reason: diff <= 0 ? 'родитель младше ребёнка' : 'разница меньше 12 лет'
          });
        }
      }
    }
    return list;
  }


  /* ── CSV: разбор и сборка ────────────────────────────────────── */

  /** Разбирает CSV с разделителем ; или , и кавычками. */
  function parseCsv(text) {
    const source = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (!source.trim()) return [];
    const firstLine = source.split('\n')[0];
    const delimiter = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ';' : ',';

    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < source.length; i += 1) {
      const char = source[i];
      if (quoted) {
        if (char === '"' && source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else if (char === '"') {
          quoted = false;
        } else {
          field += char;
        }
      } else if (char === '"') {
        quoted = true;
      } else if (char === delimiter) {
        row.push(field);
        field = '';
      } else if (char === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += char;
      }
    }
    if (field.length || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter((item) => item.some((cell) => String(cell).trim() !== ''));
  }

  /** CSV → [{...}] с русскими или английскими заголовками. */
  function csvToPersons(text) {
    const rows = parseCsv(text);
    if (rows.length < 2) return [];
    const headers = rows[0].map((header) => String(header).trim().toLowerCase());
    const find = (names) => {
      for (const name of names) {
        const index = headers.indexOf(name);
        if (index !== -1) return index;
      }
      return -1;
    };
    const idx = {
      first: find(['имя', 'first']),
      last: find(['фамилия', 'last']),
      middle: find(['отчество', 'middle']),
      maiden: find(['девичья', 'девичья фамилия', 'maiden']),
      sex: find(['пол', 'sex']),
      birth: find(['дата рождения', 'рождение', 'birth']),
      birthPlace: find(['место рождения', 'birthplace']),
      death: find(['дата смерти', 'смерть', 'death']),
      deathPlace: find(['место смерти', 'deathplace']),
      note: find(['примечание', 'note']),
      father: find(['отец', 'father']),
      mother: find(['мать', 'mother'])
    };
    if (idx.first === -1 && idx.last === -1) return [];

    const persons = [];
    for (const row of rows.slice(1)) {
      const value = (index) => (index === -1 ? '' : String(row[index] || '').trim());
      const sexRaw = value(idx.sex).toLowerCase();
      const sex = /^ж|^f/.test(sexRaw) ? 'f' : /не указ|^u/.test(sexRaw) ? 'u' : 'm';
      persons.push({
        id: 'p' + Math.random().toString(36).slice(2, 8) + persons.length,
        first: value(idx.first),
        last: value(idx.last),
        middle: value(idx.middle),
        maiden: value(idx.maiden),
        sex: sex,
        birth: value(idx.birth),
        birthPlace: value(idx.birthPlace),
        death: value(idx.death),
        deathPlace: value(idx.deathPlace),
        note: value(idx.note),
        bio: '',
        parents: [],
        spouses: [],
        fatherName: value(idx.father),
        motherName: value(idx.mother)
      });
    }

    // связываем родителей по имени, если указаны
    const byName = new Map();
    for (const person of persons) {
      const key = [person.last, person.first].filter(Boolean).join(' ').toLowerCase();
      if (key) byName.set(key, person);
    }
    for (const person of persons) {
      for (const name of [person.fatherName, person.motherName]) {
        const key = String(name || '').trim().toLowerCase();
        const parent = key ? byName.get(key) : null;
        if (parent && parent !== person) person.parents.push(parent.id);
      }
      delete person.fatherName;
      delete person.motherName;
    }

    return persons.filter((person) => person.first || person.last);
  }


  /* ── Схемы: бабочка и спираль ────────────────────────────────── */

  const svgEscape = (value) =>
    String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  function schemeSvg(tree, options) {
    const opts = options || {};
    const nodes = (tree.nodes || []).slice();
    if (!nodes.length) return '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>';
    const mainRow = opts.mainRow != null ? opts.mainRow : Math.round(nodes.reduce((sum, n) => sum + n.row, 0) / nodes.length);

    const points = new Map();
    let width;
    let height;

    if (opts.mode === 'spiral') {
      const sorted = nodes.slice().sort((a, b) => a.row - b.row || a.x - b.x);
      const step = 26;
      const turn = 0.62;
      const center = 60 + sorted.length * 13;
      width = height = center * 2 + 120;
      sorted.forEach((node, index) => {
        const radius = 50 + index * step * 0.55;
        const angle = index * turn - Math.PI / 2;
        points.set(node.id, { x: center + Math.cos(angle) * radius, y: center + Math.sin(angle) * radius, angle: angle });
      });
    } else {
      // бабочка: предки слева, потомки справа, по вертикали — порядок в ряду
      const byRow = new Map();
      for (const node of nodes) {
        const list = byRow.get(node.row) || [];
        list.push(node);
        byRow.set(node.row, list);
      }
      const columnWidth = 210;
      const rowHeight = 96;
      const maxSide = Math.max(
        ...Array.from(byRow.values()).map((list) => Math.ceil(list.length / 2))
      ) || 1;
      width = 520 + 2 * columnWidth;
      height = Math.max(320, maxSide * rowHeight * 2 + 120);
      const centerX = width / 2;
      const centerY = height / 2;
      for (const [row, list] of byRow) {
        const dx = row - mainRow;
        list.forEach((node, index) => {
          const offset = (index - (list.length - 1) / 2) * rowHeight;
          points.set(node.id, {
            x: centerX + dx * columnWidth,
            y: centerY + offset,
            angle: dx * 30
          });
        });
      }
    }

    const parts = [];
    parts.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.round(width) + '" height="' + Math.round(height) + '" viewBox="0 0 ' + Math.round(width) + ' ' + Math.round(height) + '">');
    parts.push('<rect width="100%" height="100%" fill="#ffffff"/>');
    parts.push('<text x="' + Math.round(width / 2) + '" y="36" text-anchor="middle" font-family="system-ui, sans-serif" font-size="20" font-weight="700" fill="#16211d">' + svgEscape(opts.title || 'Семейное древо') + '</text>');
    if (opts.subtitle) {
      parts.push('<text x="' + Math.round(width / 2) + '" y="58" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" fill="#667471">' + svgEscape(opts.subtitle) + '</text>');
    }

    for (const link of tree.links || []) {
      if (link.type === 'spouse-mark') continue;
      const ids = link.ids || [];
      const from = points.get(ids[0]);
      const to = points.get(ids[1] || ids[0]);
      if (!from || !to) continue;
      parts.push('<line x1="' + Math.round(from.x) + '" y1="' + Math.round(from.y) + '" x2="' + Math.round(to.x) + '" y2="' + Math.round(to.y) + '" stroke="' + (link.relation === 'spouse' ? '#c58fd4' : '#9db4a9') + '" stroke-width="1.2"/>');
    }

    for (const node of nodes) {
      const point = points.get(node.id);
      const person = node.person || {};
      const male = person.sex !== 'f';
      const initials = String(((person.last || '').slice(0, 1) + (person.first || '').slice(0, 1)) || '?').toUpperCase();
      const name = [person.last, person.first].filter(Boolean).join(' ') || 'Без имени';
      parts.push('<circle cx="' + Math.round(point.x) + '" cy="' + Math.round(point.y) + '" r="18" fill="' + (male ? '#eaf1fb' : '#fbeaf1') + '" stroke="' + (male ? '#3a6ea5' : '#a8446f') + '" stroke-width="1.5"/>');
      parts.push('<text x="' + Math.round(point.x) + '" y="' + Math.round(point.y + 4) + '" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="' + (male ? '#3a6ea5' : '#a8446f') + '">' + svgEscape(initials) + '</text>');
      parts.push('<text x="' + Math.round(point.x) + '" y="' + Math.round(point.y + 32) + '" text-anchor="middle" font-family="system-ui, sans-serif" font-size="10.5" fill="#16211d">' + svgEscape(name) + '</text>');
    }

    parts.push('</svg>');
    return parts.join('');
  }

  global.DrevoInsights = {
    MONTHS: MONTHS,
    parseDate: parseDate,
    splitPrecision: splitPrecision,
    joinPrecision: joinPrecision,
    yearOf: yearOf,
    yearsText: yearsText,
    lifespan: lifespan,
    isAlive: isAlive,
    lifeStatus: lifeStatus,
    lifeLabel: lifeLabel,
    ageNow: ageNow,
    nameOf: nameOf,
    initials: INITIALS,
    generations: generations,
    filterPeople: filterPeople,
    computeStats: computeStats,
    buildCalendar: buildCalendar,
    checkTree: checkTree,
    topCounts: topCounts,
    places: places,
    kinshipTerms: kinshipTerms,
    kinshipLabel: kinshipLabel,
    mergePersons: mergePersons,
    treeToSvg: treeToSvg,
    treeFilterIds: treeFilterIds,
    radialSvg: radialSvg,
    schemeSvg: schemeSvg,
    upcoming: upcoming,
    suspectParents: suspectParents,
    parseCsv: parseCsv,
    csvToPersons: csvToPersons,
    digestText: digestText
  };
})(typeof window !== 'undefined' ? window : globalThis);
