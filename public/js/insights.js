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

  function splitPrecision(text) {
    const value = String(text || '').trim();
    for (const key of Object.keys(PRECISION_PREFIX)) {
      const prefix = PRECISION_PREFIX[key];
      if (value.toLowerCase().indexOf(prefix.trim()) === 0) {
        return { precision: key, text: value.slice(prefix.length).trim() };
      }
    }
    return { precision: 'exact', text: value };
  }

  function joinPrecision(text, precision) {
    const value = String(text || '').trim();
    if (!value) return '';
    return (PRECISION_PREFIX[precision] || '') + value;
  }

  /** Разбирает «12.03.1901», «1901», «март 1901», «1901-1905», «ок. 1901». */
  function parseDate(value) {
    const { precision, text } = splitPrecision(value);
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

  const isAlive = (person) => !String(person.death || '').trim();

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

  global.DrevoInsights = {
    MONTHS: MONTHS,
    parseDate: parseDate,
    splitPrecision: splitPrecision,
    joinPrecision: joinPrecision,
    yearOf: yearOf,
    yearsText: yearsText,
    lifespan: lifespan,
    isAlive: isAlive,
    ageNow: ageNow,
    nameOf: nameOf,
    initials: INITIALS,
    generations: generations,
    filterPeople: filterPeople,
    computeStats: computeStats,
    buildCalendar: buildCalendar,
    checkTree: checkTree,
    topCounts: topCounts
  };
})(typeof window !== 'undefined' ? window : globalThis);
