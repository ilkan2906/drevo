/* Стресс-тест раскладки: реалистичные семьи (поколения, повторные браки, много детей)
   плюс проверка устойчивости на «грязных» данных.
   node test/layout-stress.test.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const load = (rel) => new Function(fs.readFileSync(path.join(root, rel), 'utf8'))();
load('public/js/layout.js');
const { TreeLayout } = globalThis;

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

let seed = 20240612;
const random = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const rand = (n) => Math.floor(random() * n);
const pick = (list) => list[rand(list.length)];

/** Реалистичная семья: поколения, браки внутри поколения, дети в следующем. */
function realisticFamily(maxPeople) {
  const persons = [];
  const make = (gen, parents) => {
    const person = {
      id: 'p' + persons.length,
      first: 'Имя' + persons.length,
      last: 'Фамилия' + rand(6),
      sex: random() < 0.5 ? 'm' : 'f',
      birth: String(1930 + gen * 25 + rand(10)),
      gen: gen,
      parents: parents,
      spouses: []
    };
    persons.push(person);
    return person;
  };
  const link = (a, b) => {
    if (a.spouses.indexOf(b.id) === -1) a.spouses.push(b.id);
    if (b.spouses.indexOf(a.id) === -1) b.spouses.push(a.id);
  };

  for (let i = 0; i < 2 + rand(3); i++) make(0, []);

  for (let gen = 0; gen < 4 && persons.length < maxPeople; gen++) {
    const layer = persons.filter((p) => p.gen === gen);

    for (const person of layer) {
      if (person.spouses.length || random() < 0.4) continue;
      const candidates = layer.filter(
        (other) => other !== person && other.sex !== person.sex && other.spouses.length < 2
      );
      const partner = candidates.length ? pick(candidates) : make(gen, []);
      link(person, partner);
    }

    const couples = [];
    for (const person of layer) {
      for (const spouseId of person.spouses) {
        if (spouseId < person.id) continue;
        couples.push([person.id, spouseId]);
      }
    }

    for (const couple of couples) {
      if (random() < 0.45) continue;
      const count = 1 + rand(3);
      for (let k = 0; k < count && persons.length < maxPeople; k++) {
        make(gen + 1, couple.slice());
      }
    }
  }

  return { persons: persons.map((p) => ({ id: p.id, first: p.first, last: p.last, sex: p.sex, birth: p.birth, parents: p.parents, spouses: p.spouses })) };
}

/** «Грязные» данные: случайные связи без всякой логики (проверяем только устойчивость). */
function wildFamily(size) {
  const persons = [];
  for (let i = 0; i < size; i++) {
    persons.push({
      id: 'w' + i,
      first: 'Ш' + i,
      sex: random() < 0.5 ? 'm' : 'f',
      parents: [],
      spouses: []
    });
  }
  const link = (a, b) => {
    if (!a || !b || a === b) return;
    if (a.spouses.indexOf(b) === -1) a.spouses.push(b);
    if (b.spouses.indexOf(a) === -1) b.spouses.push(a);
  };
  for (const person of persons) {
    const partners = random() < 0.3 ? 2 + rand(2) : random() < 0.7 ? 1 : 0;
    for (let k = 0; k < partners; k++) {
      const candidate = persons[rand(size)];
      if (candidate.spouses.length >= 3) continue;
      link(person, candidate);
    }
  }
  for (const person of persons) {
    if (random() < 0.5) {
      const count = 1 + rand(4);
      for (let k = 0; k < count; k++) {
        const child = persons[rand(size)];
        if (!child || child.id === person.id) continue;
        if (child.parents.length >= 2) continue;
        if (child.parents.indexOf(person.id) === -1) child.parents.push(person.id);
      }
    }
  }
  return { persons };
}

function overlaps(tree) {
  const byRow = new Map();
  for (const node of tree.nodes) {
    const list = byRow.get(node.row) || [];
    list.push(node);
    byRow.set(node.row, list);
  }
  const found = [];
  for (const [row, list] of byRow) {
    list.sort((a, b) => a.x - b.x);
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1];
      const cur = list[i];
      if (cur.x < prev.x + prev.w - 0.5) {
        found.push({ row, a: prev.id, b: cur.id, gap: Math.round(cur.x - (prev.x + prev.w)) });
      }
    }
  }
  return found;
}

function parentsAbove(tree, family) {
  const byId = new Map(tree.nodes.map((n) => [n.id, n]));
  const problems = [];
  for (const person of family.persons) {
    const child = byId.get(person.id);
    if (!child) continue;
    for (const parentId of person.parents || []) {
      const parent = byId.get(parentId);
      if (!parent) continue;
      if (parent.y >= child.y) problems.push({ parent: parentId, child: person.id, py: parent.y, cy: child.y });
    }
  }
  return problems;
}

/* ── Реалистичные семьи ───────────────────────────────────────── */

let overlapCount = 0;
let orderCount = 0;
let worstOverlap = null;
let worstOrder = null;
let maxPeople = 0;

for (let run = 0; run < 40; run++) {
  const family = realisticFamily(10 + rand(40));
  maxPeople = Math.max(maxPeople, family.persons.length);
  const tree = TreeLayout.compute(family);

  const bad = overlaps(tree);
  if (bad.length) {
    overlapCount += bad.length;
    if (!worstOverlap) worstOverlap = { run, sample: bad.slice(0, 2), size: family.persons.length };
  }

  const order = parentsAbove(tree, family);
  if (order.length) {
    orderCount += order.length;
    if (!worstOrder) worstOrder = { run, sample: order.slice(0, 2), size: family.persons.length };
  }

  const nan = tree.nodes.filter((n) => !Number.isFinite(n.x) || !Number.isFinite(n.y));
  if (nan.length) {
    check('нет NaN в координатах (прогон ' + run + ')', false, nan.slice(0, 2));
  }
}

console.log('  прогонов: 40, человек в дереве до', maxPeople);
check('реалистичные семьи: нет наложений карточек', overlapCount === 0, worstOverlap);
check('реалистичные семьи: родитель всегда выше ребёнка', orderCount === 0, worstOrder);

/* ── «Грязные» данные ─────────────────────────────────────────── */

let wildOverlaps = 0;
for (let run = 0; run < 30; run++) {
  const family = wildFamily(10 + rand(20));
  const tree = TreeLayout.compute(family);
  wildOverlaps += overlaps(tree).length;
  const nan = tree.nodes.filter((n) => !Number.isFinite(n.x));
  if (nan.length) check('грязные данные: нет NaN (прогон ' + run + ')', false);
}
check('грязные данные: раскладка не падает и не даёт наложений', wildOverlaps === 0, wildOverlaps);

/* ── Отдельные сценарии ───────────────────────────────────────── */

const multipleSpouses = {
  persons: [
    { id: 'a', first: 'Иван', sex: 'm', spouses: ['b', 'c', 'd'] },
    { id: 'b', first: 'Мария', sex: 'f', spouses: ['a'] },
    { id: 'c', first: 'Ольга', sex: 'f', spouses: ['a'] },
    { id: 'd', first: 'Нина', sex: 'f', spouses: ['a'] },
    { id: 'e', first: 'Сын', sex: 'm', parents: ['a', 'b'] },
    { id: 'f', first: 'Дочь', sex: 'f', parents: ['a', 'c'] },
    { id: 'g', first: 'Сын2', sex: 'm', parents: ['a', 'd'] }
  ]
};
const many = TreeLayout.compute(multipleSpouses);
check('три супруга: все карточки на месте', many.nodes.length === 7, many.nodes.length);
check('три супруга: без наложений', overlaps(many).length === 0, overlaps(many));
check(
  'три супруга: все на одном ряду',
  new Set(many.nodes.filter((n) => ['a', 'b', 'c', 'd'].includes(n.id)).map((n) => n.row)).size === 1
);

const manyChildren = {
  persons: [
    { id: 'a', first: 'Отец', sex: 'm', spouses: ['b'] },
    { id: 'b', first: 'Мать', sex: 'f', spouses: ['a'] },
    ...Array.from({ length: 14 }, (_, i) => ({
      id: 'k' + i,
      first: 'Ребёнок' + i,
      sex: i % 2 ? 'f' : 'm',
      parents: ['a', 'b']
    }))
  ]
};
const wide = TreeLayout.compute(manyChildren);
check('14 детей: без наложений', overlaps(wide).length === 0, overlaps(wide));
check('14 детей: ширина выросла', wide.bounds.width > 2400, Math.round(wide.bounds.width));

const deep = { persons: [] };
for (let i = 0; i < 12; i++) {
  deep.persons.push({ id: 'd' + i, first: 'Поколение' + i, parents: i ? ['d' + (i - 1)] : [] });
}
const vertical = TreeLayout.compute(deep);
check('12 поколений: 12 рядов', new Set(vertical.nodes.map((n) => n.row)).size === 12);
check('12 поколений: без наложений', overlaps(vertical).length === 0);

const secondMarriage = {
  persons: [
    { id: 'm', first: 'Муж', sex: 'm', spouses: ['w1', 'w2'] },
    { id: 'w1', first: 'Первая', sex: 'f', spouses: ['m'] },
    { id: 'w2', first: 'Вторая', sex: 'f', spouses: ['m'] },
    { id: 'c1', first: 'Ребёнок1', parents: ['m', 'w1'] },
    { id: 'c2', first: 'Ребёнок2', parents: ['m', 'w2'] }
  ]
};
const remarriage = TreeLayout.compute(secondMarriage);
check('второй брак: без наложений', overlaps(remarriage).length === 0, overlaps(remarriage));
const mNode = remarriage.nodes.find((n) => n.id === 'm');
const w1 = remarriage.nodes.find((n) => n.id === 'w1');
const w2 = remarriage.nodes.find((n) => n.id === 'w2');
check(
  'второй брак: супруги по сторонам от человека',
  (w1.x < mNode.x && w2.x > mNode.x) || (w1.x > mNode.x && w2.x < mNode.x),
  { m: mNode.x, w1: w1.x, w2: w2.x }
);
check(
  'второй брак: дети ниже',
  remarriage.nodes.filter((n) => n.id.startsWith('c')).every((n) => n.y > mNode.y)
);
check('второй брак: дети под своей матерью',
  (() => {
    const c1 = remarriage.nodes.find((n) => n.id === 'c1');
    const c2 = remarriage.nodes.find((n) => n.id === 'c2');
    return Math.abs(c1.x + c1.w / 2 - (w1.x + w1.w / 2)) < 260 &&
      Math.abs(c2.x + c2.w / 2 - (w2.x + w2.w / 2)) < 260;
  })()
);

console.log('\nПроверок пройдено: ' + passed + (failed ? ', провалено: ' + failed : ''));
process.exit(failed ? 1 : 0);
