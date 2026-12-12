/* GEDCOM и объединение дублей: node test/gedcom.test.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const load = (rel) => new Function(fs.readFileSync(path.join(root, rel), 'utf8'))();
load('public/js/demo-data.js');
load('public/js/gedcom.js');
load('public/js/insights.js');

const { DEMO_FAMILY, DrevoGedcom: G, DrevoInsights: I } = globalThis;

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

/* ── Даты ─────────────────────────────────────────────────────── */

check('дата дд.мм.гггг → GEDCOM', G.toGedcomDate('12.03.1901') === '12 MAR 1901', G.toGedcomDate('12.03.1901'));
check('только год → GEDCOM', G.toGedcomDate('1901') === '1901');
check('«ок.» → ABT', G.toGedcomDate('ок. 1898') === 'ABT 1898', G.toGedcomDate('ок. 1898'));
check('«до» → BEF', G.toGedcomDate('до 1917') === 'BEF 1917');
check('«после» → AFT', G.toGedcomDate('после 1945') === 'AFT 1945');
check('диапазон → BET ... AND', G.toGedcomDate('1901-1905') === 'BET 1901 AND 1905', G.toGedcomDate('1901-1905'));

check('GEDCOM → дд.мм.гггг', G.fromGedcomDate('12 MAR 1901') === '12.03.1901', G.fromGedcomDate('12 MAR 1901'));
check('ABT → ок.', G.fromGedcomDate('ABT 1898') === 'ок. 1898');
check('BEF → до', G.fromGedcomDate('BEF 1917') === 'до 1917');
check('BET → интервал', G.fromGedcomDate('BET 1901 AND 1905') === 'между 1901 и 1905', G.fromGedcomDate('BET 1901 AND 1905'));
check('старый диапазон 1901-1905 по-прежнему читается', I.parseDate('1901-1905').yearTo === 1905);
check('пустая дата', G.toGedcomDate('') === '' && G.fromGedcomDate('') === '');

/* ── Экспорт ──────────────────────────────────────────────────── */

const ged = G.toGedcom(DEMO_FAMILY);
check('есть заголовок GEDCOM', ged.startsWith('0 HEAD') && ged.indexOf('5.5.1') !== -1);
check('есть завершение', ged.trim().endsWith('0 TRLR'));
check('по записи на каждого человека', (ged.match(/^0 @I\d+@ INDI$/gm) || []).length === DEMO_FAMILY.persons.length, (ged.match(/^0 @I\d+@ INDI$/gm) || []).length);
check('записи семей есть', (ged.match(/^0 @F\d+@ FAM$/gm) || []).length >= 7, (ged.match(/^0 @F\d+@ FAM$/gm) || []).length);
check('пол записан', /\n1 SEX [MF]\n/.test(ged));
check('место рождения записано', ged.indexOf('2 PLAC Москва') !== -1);
check('заметка записана', ged.indexOf('1 NOTE ') !== -1);
check('родитель-ребёнок связаны (FAMC/FAMS)', ged.indexOf('1 FAMC @F') !== -1 && ged.indexOf('1 FAMS @F') !== -1);

/* ── Импорт и круговой тест ────────────────────────────────────── */

const back = G.fromGedcom(ged);
check('импорт вернул всех людей', back.persons.length === DEMO_FAMILY.persons.length, back.persons.length);

const byName = (list, name) => list.find((p) => (p.first + ' ' + p.last).trim() === name);
const petr = byName(back.persons, 'Пётр Смирнов');
check('имя разобрано', !!petr, back.persons.slice(0, 3).map((p) => p.first + ' ' + p.last));
check('дата рождения разобрана', petr && petr.birth === '14.03.1898', petr && petr.birth);
check('место рождения разобрано', petr && petr.birthPlace === 'с. Верхнее, Тверская губ.', petr && petr.birthPlace);
check('пол разобран', petr && petr.sex === 'm');

const anna = byName(back.persons, 'Анна Смирнова');
check('женский пол разобран', anna && anna.sex === 'f', anna && anna.sex);

const ivan = byName(back.persons, 'Иван Смирнов');
check('родители восстановлены', ivan && ivan.parents.length === 2, ivan && ivan.parents);
check('супруги восстановлены', petr && petr.spouses.length === 1, petr && petr.spouses);

const kids = back.persons.filter((p) => (p.parents || []).length > 0);
check('дети получили родителей', kids.length === 12, kids.length);

const notes = back.persons.filter((p) => p.bio && p.bio.length > 10);
check('заметки перенесены', notes.length >= 5, notes.length);

const datesOk = back.persons.filter((p) => p.birth && /^\d{2}\.\d{2}\.\d{4}$/.test(p.birth)).length;
check('большинство дат в прежнем формате', datesOk >= 10, datesOk);

/* ── Устойчивость ─────────────────────────────────────────────── */

let error = null;
try {
  G.fromGedcom('hello world');
} catch (e) {
  error = e.message;
}
check('не-GEDCOM файл отклонён', !!error, error);

let emptyError = null;
try {
  G.fromGedcom('0 HEAD\n0 TRLR\n');
} catch (e) {
  emptyError = e.message;
}
check('пустой GEDCOM отклонён', !!emptyError, emptyError);

const minimal = G.fromGedcom('0 HEAD\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME Иван /Петров/\n1 SEX M\n0 TRLR\n');
check('минимальный файл читается', minimal.persons.length === 1 && minimal.persons[0].last === 'Петров', minimal.persons[0]);

/* ── Объединение дублей ───────────────────────────────────────── */

const persons = [
  { id: 'a', first: 'Иван', last: 'Петров', birth: '', bio: '', parents: [], spouses: ['c'] },
  { id: 'b', first: 'Иван', last: 'Петров', birth: '1900', bio: 'Вторая запись', parents: ['d'], spouses: [] },
  { id: 'c', first: 'Мария', last: 'Петрова', sex: 'f', parents: [], spouses: ['a'] },
  { id: 'd', first: 'Отец', last: 'Петров', parents: [], spouses: [] },
  { id: 'e', first: 'Сын', last: 'Петров', parents: ['a'], spouses: [] }
];

const merged = I.mergePersons(persons, 'a', 'b');
check('после слияния на одного меньше', merged.length === persons.length - 1, merged.length);
const keep = merged.find((p) => p.id === 'a');
check('данные перенесены', keep.birth === '1900' && keep.bio.indexOf('Вторая запись') !== -1, keep);
check('родители объединены', keep.parents.indexOf('d') !== -1, keep.parents);
check('супруги сохранены', keep.spouses.indexOf('c') !== -1, keep.spouses);
check('у отца остался сын-ссылка', merged.find((p) => p.id === 'e').parents.indexOf('a') !== -1);
check('у супруги ссылка переписана', merged.find((p) => p.id === 'c').spouses.indexOf('a') !== -1);
check('удаляемого нет в списке', !merged.some((p) => p.id === 'b'));
check('исходные данные не изменены', persons.length === 5 && persons[0].birth === '', persons[0].birth);
check('слияние себя с собой ничего не ломает', I.mergePersons(persons, 'a', 'a') === persons);
check('слияние с несуществующим ничего не ломает', I.mergePersons(persons, 'a', 'zzz') === persons);

console.log('\nПроверок пройдено: ' + passed + (failed ? ', провалено: ' + failed : ''));
process.exit(failed ? 1 : 0);
