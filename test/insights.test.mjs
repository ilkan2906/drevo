/* Тесты аналитики древа: даты, люди, статистика, календарь, проверки.
   node test/insights.test.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const load = (rel) => new Function(fs.readFileSync(path.join(root, rel), 'utf8'))();
load('public/js/demo-data.js');
load('public/js/layout.js');
load('public/js/insights.js');

const { DEMO_FAMILY, DrevoInsights: I } = globalThis;

let failed = 0;
let passed = 0;
const check = (name, cond, extra) => {
  if (cond) {
    passed++;
    console.log('  ok   ' + name);
  } else {
    failed++;
    const shown = typeof extra === 'object' ? JSON.stringify(extra) : extra;
    console.log('  FAIL ' + name + (shown !== undefined ? ' -> ' + shown : ''));
  }
};

/* ── Даты ────────────────────────────────────────────────────── */

const d1 = I.parseDate('12.03.1901');
check('дата дд.мм.гггг разобрана', d1.valid && d1.day === 12 && d1.month === 3 && d1.year === 1901, d1);

const d2 = I.parseDate('1901');
check('только год разобран', d2.year === 1901 && d2.month === null, d2);

const d3 = I.parseDate('ок. 1898');
check('приблизительная дата распознана', d3.precision === 'about' && d3.year === 1898, d3);

const d4 = I.parseDate('1901-1905');
check('диапазон лет разобран', d4.year === 1901 && d4.yearTo === 1905, d4);

const d5 = I.parseDate('03.05.1930');
check('годы из демо-данных читаются', d5.year === 1930, d5);

check('пустая дата не ломается', I.parseDate('').valid === false && I.parseDate(null).year === null);
check('мусор в дате не даёт NaN', Number.isNaN(I.parseDate('не знаю').year) === false);

check('точность сохраняется и читается', I.joinPrecision('1901', 'about') === 'ок. 1901', I.joinPrecision('1901', 'about'));
check(
  'точность «около» переживает запись-чтение',
  I.splitPrecision(I.joinPrecision('12.03.1901', 'about')).precision === 'about'
);

check('надпись с годами рождения и смерти', I.yearsText({ birth: '14.03.1898', death: '02.11.1962' }) === '1898 – 1962');
check('надпись только с рождением', I.yearsText({ birth: '1987' }) === 'род. 1987');
check('надпись только со смертью', I.yearsText({ death: '1962' }) === '† 1962');
check('нет дат — пусто', I.yearsText({}) === '');

check('возраст жизни считается', I.lifespan({ birth: '1900', death: '1975' }) === 75);
check('живой считается по пустой дате смерти', I.isAlive({ death: '' }) === true && I.isAlive({ death: '1999' }) === false);

/* ── Люди ────────────────────────────────────────────────────── */

const all = I.filterPeople(DEMO_FAMILY.persons, {});
check('список людей содержит всех', all.length === DEMO_FAMILY.persons.length, all.length);
check('поиск по фамилии', I.filterPeople(DEMO_FAMILY.persons, { query: 'смирнов' }).length > 0);
check('поиск по году', I.filterPeople(DEMO_FAMILY.persons, { query: '1955' }).length === 1, I.filterPeople(DEMO_FAMILY.persons, { query: '1955' }).length);
check('поиск без совпадений', I.filterPeople(DEMO_FAMILY.persons, { query: 'абракадабра' }).length === 0);

const alive = I.filterPeople(DEMO_FAMILY.persons, { filter: 'alive' });
const dead = I.filterPeople(DEMO_FAMILY.persons, { filter: 'dead' });
check('фильтр «живые» + «умершие» = все', alive.length + dead.length === DEMO_FAMILY.persons.length, [alive.length, dead.length]);
check('в демо есть и живые, и умершие', alive.length > 0 && dead.length > 0);

const byName = I.filterPeople(DEMO_FAMILY.persons, { sort: 'name' });
check('сортировка по имени по алфавиту',
  byName[0].name.localeCompare(byName[byName.length - 1].name, 'ru') < 0,
  [byName[0].name, byName[byName.length - 1].name]);

const byBirth = I.filterPeople(DEMO_FAMILY.persons, { sort: 'birth' });
check('сортировка по году рождения возрастает',
  byBirth[0].birthYear <= byBirth[byBirth.length - 1].birthYear,
  [byBirth[0].birthYear, byBirth[byBirth.length - 1].birthYear]);

const noDates = I.filterPeople(DEMO_FAMILY.persons, { filter: 'nodates' });
check('фильтр «без дат» пуст в демо', noDates.length === 0, noDates.length);

check('поколения посчитаны (5)',
  Math.max(...I.generations(DEMO_FAMILY.persons).values()) + 1 === 5,
  Math.max(...I.generations(DEMO_FAMILY.persons).values()) + 1);

check('у людей есть номер поколения', all.every((row) => row.generation >= 1));

/* ── Статистика ──────────────────────────────────────────────── */

const stats = I.computeStats(DEMO_FAMILY.persons, 2026);
check('всего людей', stats.total === 20, stats.total);
check('мужчины + женщины = всего', stats.men + stats.women === stats.total, [stats.men, stats.women]);
check('живые + умершие = всего', stats.alive + stats.dead === stats.total, [stats.alive, stats.dead]);
check('поколений 5', stats.generations === 5, stats.generations);
check('самый ранний год — 1898', stats.earliestBirth === 1898, stats.earliestBirth);
check('самый поздний год — 2015', stats.latestBirth === 2015, stats.latestBirth);
check('средняя продолжительность жизни посчитана', stats.averageLifespan > 30 && stats.averageLifespan < 110, stats.averageLifespan);
check('топ фамилий начинается со Смирнов', stats.surnames[0].name === 'Смирнов' || stats.surnames[0].name === 'Смирнова', stats.surnames[0]);
check('фамилии отсортированы по частоте', stats.surnames.every((s, i) => i === 0 || stats.surnames[i - 1].count >= s.count));
check('места рождения собраны', stats.places.length > 0 && stats.places[0].name.length > 0, stats.places[0]);
check('самый старый человек определён', !!stats.oldest && stats.oldest.age > 0, stats.oldest);
check('без дат никого', stats.withoutDates === 0, stats.withoutDates);

const emptyStats = I.computeStats([]);
check('статистика пустого древа без ошибок',
  emptyStats.total === 0 && emptyStats.generations === 0 && emptyStats.averageLifespan === null,
  emptyStats);

/* ── Места ───────────────────────────────────────────────────── */

const places = I.places(DEMO_FAMILY.persons);
check('места собраны по рождениям и смертям', places.length > 3, places.length);
check('первое место — Москва', places[0].name === 'Москва', places[0]);
check('счётчики рождения и смерти заполнены', places[0].births > 0 && places[0].deaths > 0, places[0]);
check('места отсортированы по числу упоминаний',
  places.every((p, i) => i === 0 || places[i - 1].births + places[i - 1].deaths >= p.births + p.deaths));
check('пустые места не попадают', I.places([{ id: 'x', first: 'A' }]).length === 0);

/* ── Кем приходится ─────────────────────────────────────────── */

const kin = I.kinshipTerms(DEMO_FAMILY.persons, 'p13'); // Алексей
check('отец определён', kin.get('p7') === 'папа', kin.get('p7'));
check('мать определена', kin.get('p8') === 'мама', kin.get('p8'));
check('сын/дочь определяются', kin.get('p19') === 'дочь', kin.get('p19'));
check('жена определена', kin.get('p14') === 'жена', kin.get('p14'));
check('сестра определена', kin.get('p15') === 'сестра', kin.get('p15'));
check('дед определён', kin.get('p3') === 'дед', kin.get('p3'));
check('бабушка определена', kin.get('p4') === 'бабушка', kin.get('p4'));
check('прадед определён', kin.get('p1') === 'прадед', kin.get('p1'));
check('тётя определена (сестра отца)', kin.get('p9') === 'тётя', kin.get('p9'));
check('двоюродные брат и сестра', kin.get('p16') === 'двоюродный брат' && kin.get('p17') === 'двоюродная сестра', [kin.get('p16'), kin.get('p17')]);
check('сам себе не родня', !kin.has('p13'));
check('чужие не попадают в родню', kin.get('p20') === undefined || kin.get('p20') === 'двоюродный брат', kin.get('p20'));

/* ── SVG-экспорт ─────────────────────────────────────────────── */

const tree = globalThis.TreeLayout.compute(DEMO_FAMILY);
const svg = I.treeToSvg(tree, { title: 'Смирновы' });
check('SVG содержит XML-заголовок', svg.startsWith('<?xml'));
check('SVG закрыт', svg.trim().endsWith('</svg>'));
check('в SVG есть все карточки', (svg.match(/rx="14"/g) || []).length === tree.nodes.length, (svg.match(/rx="14"/g) || []).length);
check('в SVG есть все линии', (svg.match(/<path/g) || []).length > 0);
check('в SVG есть имена', svg.indexOf('Алексей') !== -1);
check('имена экранируются', svg.indexOf('&lt;') === -1 && I.treeToSvg({ nodes: [{ id: 'x', x: 0, y: 0, w: 188, h: 76, person: { first: '<b>', last: '&Ко' } }], links: [], bounds: { width: 200, height: 100 } }).indexOf('&lt;b&gt;') !== -1);
check('пустое дерево даёт валидный SVG', I.treeToSvg({ nodes: [], links: [], bounds: { width: 0, height: 0 } }).indexOf('<svg') !== -1);

/* ── Календарь ───────────────────────────────────────────────── */

const cal = I.buildCalendar(DEMO_FAMILY.persons, '2026-03-01');
check('12 месяцев', cal.months.length === 12);
check('март содержит события', cal.months[2].items.length > 0, cal.months[2].items.length);
check('внутри месяца сортировка по дням',
  cal.months[2].items.every((item, i) => i === 0 || (item.day || 99) >= (cal.months[2].items[i - 1].day || 99)));
check('дни рождения помечены kind=birth',
  cal.months.flatMap((m) => m.items).filter((i) => i.kind === 'birth').length > 0);
check('ближайшие 30 дней — не больше 30 дней вперёд',
  cal.upcoming.every((item) => item.distance >= 0 && item.distance <= 30));
check('ближайшие отсортированы по близости',
  cal.upcoming.every((item, i) => i === 0 || cal.upcoming[i - 1].distance <= item.distance));

const calNoDates = I.buildCalendar([{ id: 'x', first: 'Без', last: 'Дат' }], '2026-03-01');
check('календарь без дат пуст', calNoDates.upcoming.length === 0);

/* ── Проверка древа ──────────────────────────────────────────── */

const clean = I.checkTree(DEMO_FAMILY.persons);
check('в демо-данных нет ошибок', clean.errors === 0, clean.issues.filter((i) => i.severity === 'error'));

const broken = I.checkTree([
  { id: 'a', first: 'Отец', last: 'Тест', birth: '1980', death: '1970', parents: [], spouses: ['a'] },
  { id: 'b', first: 'Сын', last: 'Тест', birth: '1975', parents: ['a'] },
  { id: 'c', first: '', last: '' }
]);
const types = broken.issues.map((i) => i.type);
check('найдено «смерть раньше рождения»', types.indexOf('death-before-birth') !== -1, types);
check('найдено «родитель младше ребёнка»', types.indexOf('parent-younger') !== -1, types);
check('найдена самосвязь супруга', types.indexOf('self-spouse') !== -1, types);
check('найден человек без дат', types.indexOf('no-dates') !== -1, types);
check('найден человек без связей', types.indexOf('no-family') !== -1, types);
check('ошибки идут раньше предупреждений', broken.issues[0].severity === 'error', broken.issues[0].severity);
check('счётчики заполнены', broken.errors > 0 && broken.warnings > 0, [broken.errors, broken.warnings]);

const duplicates = I.checkTree([
  { id: 'a', first: 'Иван', last: 'Петров', birth: '1900' },
  { id: 'b', first: 'Иван', last: 'Петров', birth: '1900' }
]);
check('дубликаты найдены', duplicates.issues.some((i) => i.type === 'duplicate'), duplicates.issues.map((i) => i.type));

const noSex = I.checkTree([{ id: 's', first: 'Безымянный', sex: '', birth: '1950' }]);
check('не указан пол — найдено', noSex.issues.some((i) => i.type === 'no-sex'), noSex.issues.map((i) => i.type));
check('пол m/f не считается проблемой',
  !I.checkTree([{ id: 'm1', first: 'Иван', last: 'П', sex: 'm' }]).issues.some((i) => i.type === 'no-sex'));

const svgDead = I.treeToSvg({
  nodes: [
    { id: 'x', x: 0, y: 0, w: 188, h: 76, person: { first: 'Умерший', last: 'Тестов', death: '1962' } },
    { id: 'y', x: 0, y: 200, w: 188, h: 76, person: { first: 'Живой', last: 'Тестов' } }
  ],
  links: [],
  bounds: { width: 200, height: 300 }
});
check('в SVG есть свеча только у умершего', (svgDead.match(/#f0a13a/g) || []).length === 1, (svgDead.match(/#f0a13a/g) || []).length);

const future = I.checkTree([{ id: 'f', first: 'Будущий', birth: '2999' }]);
check('дата из будущего замечена', future.issues.some((i) => i.type === 'future-birth'));

const longLife = I.checkTree([{ id: 'l', first: 'Долгий', birth: '1800', death: '1950' }]);
check('слишком большой возраст замечен', longLife.issues.some((i) => i.type === 'long-life'));


/* ── фильтр древа: кровные и поколения ───────────────────────── */
const viewFamily = [
  { id: 'a', first: 'Дед', parents: [], spouses: [] },
  { id: 'b', first: 'Отец', parents: ['a'], spouses: ['c'] },
  { id: 'c', first: 'Мать', parents: [], spouses: ['b'] },
  { id: 'd', first: 'Я', parents: ['b', 'c'], spouses: ['e'] },
  { id: 'e', first: 'Жена', parents: [], spouses: ['d'] },
  { id: 'f', first: 'Сын', parents: ['d', 'e'], spouses: [] },
  { id: 's', first: 'Брат', parents: ['b', 'c'], spouses: [] },
  { id: 'x', first: 'Чужой', parents: [], spouses: [] }
];
const viewAll = I.treeFilterIds(viewFamily, { mode: 'all', depth: 7 });
const viewBlood = I.treeFilterIds(viewFamily, { mode: 'blood', depth: 7 });
const viewPartners = I.treeFilterIds(viewFamily, { mode: 'blood-partners', depth: 7 });
const viewDirect = I.treeFilterIds(viewFamily, { mode: 'direct', depth: 7, mainId: 'd' });
const viewDepth = I.treeFilterIds(viewFamily, { mode: 'all', depth: 1, mainId: 'd' });

check('все персоны попадают в режим «все»', viewAll.ids.size === 8, viewAll.ids.size);
check('чужой человек без связей не кровный', !viewBlood.ids.has('x'), Array.from(viewBlood.ids).join(','));
check('кровные считаются по родителям и детям', ['a', 'b', 'c', 'd', 'e', 'f', 's'].every((id) => viewBlood.ids.has(id)), Array.from(viewBlood.ids).join(','));
check('режим «с партнёрами» не меньше кровных', viewPartners.ids.size >= viewBlood.ids.size);
check('прямые предки и потомки без брата', viewDirect.ids.has('a') && viewDirect.ids.has('f') && !viewDirect.ids.has('s'), Array.from(viewDirect.ids).join(','));
check('главная персона входит в прямых', viewDirect.ids.has('d'));
check('поколения ограничивают выборку', viewDepth.ids.size < viewAll.ids.size && viewDepth.ids.has('d') && !viewDepth.ids.has('a'), Array.from(viewDepth.ids).join(','));
check('без главной персоны «прямые» показывают всех', I.treeFilterIds(viewFamily, { mode: 'direct', depth: 7 }).ids.size === 8);

console.log('');

/* ── статус жив / умер / неизвестно ──────────────────────────── */
check('по умолчанию без даты смерти — жив', I.lifeStatus({ id: 'a' }) === 'alive');
check('дата смерти делает статус «умер»', I.lifeStatus({ id: 'b', death: '01.01.1990' }) === 'dead');
check('явный статус «неизвестно» главнее даты', I.lifeStatus({ id: 'c', lifeStatus: 'unknown', death: '01.01.1990' }) === 'unknown');
check('«неизвестно» не считается умершим', I.isAlive({ id: 'c', lifeStatus: 'unknown' }) === true);
check('подписи статуса', I.lifeLabel({ id: 'a' }) === 'жив(а)' && I.lifeLabel({ id: 'd', lifeStatus: 'dead' }) === 'умер(ла)' && I.lifeLabel({ id: 'e', lifeStatus: 'unknown' }) === 'неизвестно');

console.log('');

/* ── ближайшие даты и дайджест ───────────────────────────────── */
const today = new Date(2026, 2, 1); // 1 марта 2026
const upcomingPersons = [
  { id: 'a', first: 'Анна', last: 'Иванова', birth: '12.03.1985' },
  { id: 'b', first: 'Борис', last: 'Петров', birth: '20.03.1950', death: '01.01.2000' },
  { id: 'c', first: 'Вера', last: 'Сидорова', birth: '01.05.1990' },
  { id: 'd', first: 'Глеб', last: 'Бездаты' }
];
const near = I.upcoming(upcomingPersons, { days: 30, today: today });
check('ближайшие даты найдены', near.length === 2, JSON.stringify(near.map((x) => x.name)));
check('день рождения с возрастом', near.some((x) => x.kind === 'birthday' && x.name.indexOf('Анна') !== -1 && x.age === 41));
check('умерший — день памяти', near.some((x) => x.kind === 'memory' && x.name.indexOf('Борис') !== -1));
check('далёкая дата не попала', !near.some((x) => x.name.indexOf('Вера') !== -1));
check('человек без даты не попал', !near.some((x) => x.name.indexOf('Глеб') !== -1));
check('сортировка по близости', near[0].daysLeft <= near[1].daysLeft);

const anniversary = I.upcoming(upcomingPersons, {
  days: 30,
  today: today,
  events: [{ kind: 'marriage', date: '15.03.2010', personId: 'a', place: 'Казань' }]
});
check('годовщина свадьбы в списке', anniversary.some((x) => x.kind === 'anniversary'));

const digest = I.digestText(near, { title: 'Ивановы' });
check('дайджест содержит дату и имя', digest.indexOf('12 марта') !== -1 && digest.indexOf('Анна') !== -1);
check('пустой дайджест без ошибок', I.digestText([]).length > 10);


/* подозрительные (перевёрнутые) связи */
const inverted = I.suspectParents([
  { id: 'p', first: 'Отец', birth: '1990', parents: [] },
  { id: 'c', first: 'Сын', birth: '1960', parents: ['p'] }
]);
check('перевёрнутая связь найдена', inverted.length === 1 && inverted[0].reason.indexOf('младше') !== -1);
const normal = I.suspectParents([
  { id: 'p', first: 'Отец', birth: '1960', parents: [] },
  { id: 'c', first: 'Сын', birth: '1990', parents: ['p'] }
]);
check('нормальная связь не подозрительна', normal.length === 0);


/* CSV */
const csvText = 'Фамилия;Имя;Отчество;Пол;Дата рождения;Отец;Мать\nИванов;Пётр;Сергеевич;М;12.03.1960;Иванов Сергей;Иванова Анна\nИванов;Сергей;;М;01.01.1935;;\nИванова;Анна;Ивановна;Ж;05.05.1938;;';
const csvRows = I.parseCsv(csvText);
check('CSV разобран по строкам', csvRows.length === 4, csvRows.length);
const csvPersons = I.csvToPersons(csvText);
check('CSV → люди', csvPersons.length === 3, csvPersons.length);
check('пол из CSV', csvPersons[0].sex === 'm' && csvPersons[2].sex === 'f');
check('родители из CSV связаны по имени', csvPersons[0].parents.length === 2, csvPersons[0].parents.length);
check('кавычки в CSV', I.parseCsv('a;"b;c";d')[0][1] === 'b;c');

console.log('\nПроверок пройдено: ' + passed + (failed ? ', провалено: ' + failed : ''));
process.exit(failed ? 1 : 0);
