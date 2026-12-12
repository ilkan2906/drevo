/* Проверка геометрии раскладки: node test/layout.test.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const load = (rel) => new Function(fs.readFileSync(path.join(root, rel), 'utf8'))();
load('public/js/demo-data.js');
load('public/js/layout.js');

const { DEMO_FAMILY, TreeLayout } = globalThis;

let failed = 0;
const check = (name, cond, extra) => {
  if (cond) {
    console.log('  ok   ' + name);
  } else {
    failed++;
    console.log('  FAIL ' + name + (extra ? ' -> ' + extra : ''));
  }
};

console.log('Демо-данные:', DEMO_FAMILY.persons.length, 'человек');

const byId = new Map(DEMO_FAMILY.persons.map((p) => [p.id, p]));
let brokenParents = 0;
let asymmetricSpouses = 0;
for (const p of DEMO_FAMILY.persons) {
  for (const pid of p.parents || []) if (!byId.has(pid)) brokenParents++;
  for (const s of p.spouses || []) {
    const spouse = byId.get(s);
    if (!spouse || !(spouse.spouses || []).includes(p.id)) asymmetricSpouses++;
  }
}
check('все родители существуют', brokenParents === 0, brokenParents);
check('супруги ссылаются друг на друга', asymmetricSpouses === 0, asymmetricSpouses);

const tree = TreeLayout.compute(DEMO_FAMILY);
console.log(
  'Карточек:', tree.nodes.length, 'линий:', tree.links.length,
  'размер:', Math.round(tree.bounds.width) + 'x' + Math.round(tree.bounds.height)
);

check('на каждого человека есть карточка', tree.nodes.length === DEMO_FAMILY.persons.length);
check('id карточек уникальны', new Set(tree.nodes.map((n) => n.id)).size === tree.nodes.length);
check('координаты без NaN', tree.nodes.every((n) => [n.x, n.y, n.w, n.h].every(Number.isFinite)));

const rows = new Map();
for (const n of tree.nodes) {
  const list = rows.get(n.row) || [];
  list.push(n);
  rows.set(n.row, list);
}
const overlaps = [];
for (const [row, list] of rows) {
  list.sort((a, b) => a.x - b.x);
  for (let i = 1; i < list.length; i++) {
    if (list[i].x < list[i - 1].x + list[i - 1].w - 0.5) {
      overlaps.push('ряд ' + row + ': ' + list[i - 1].id + ' и ' + list[i].id);
    }
  }
}
check('нет наложений карточек', overlaps.length === 0, overlaps.join('; '));
check(
  'все карточки внутри bounds',
  tree.nodes.every(
    (n) => n.x >= -0.5 && n.x + n.w <= tree.bounds.width + 0.5 && n.y >= 0 && n.y + n.h <= tree.bounds.height + 0.5
  )
);

const nodeById = new Map(tree.nodes.map((n) => [n.id, n]));
const childLinks = tree.links.filter((l) => l.type === 'child');
check('есть связи родитель-ребёнок', childLinks.length > 0);
check(
  'родитель всегда выше ребёнка',
  childLinks.every((l) => {
    const parents = l.ids.slice(0, -1).map((id) => nodeById.get(id));
    const child = nodeById.get(l.ids[l.ids.length - 1]);
    return parents.every((p) => p && child && p.y < child.y);
  })
);

const linkedChildren = new Set(childLinks.map((l) => l.ids[l.ids.length - 1]));
const missing = DEMO_FAMILY.persons
  .filter((p) => (p.parents || []).length && !linkedChildren.has(p.id))
  .map((p) => p.id);
check('у всех детей есть линия от родителей', missing.length === 0, missing.join(', '));
check('поколений не меньше 5', rows.size >= 5, rows.size);

const weird = {
  persons: [
    { id: 'a', first: 'А', parents: ['b'], spouses: ['b'] },
    { id: 'b', first: 'Б', parents: ['a'], spouses: ['a'] },
    { id: 'c', first: 'В', parents: ['нет-такого'], spouses: [] }
  ]
};
let crashed = false;
try {
  const t = TreeLayout.compute(weird);
  crashed = !t.nodes.every((n) => Number.isFinite(n.x));
} catch (e) {
  crashed = true;
}
check('цикл/битые ссылки не ломают раскладку', !crashed);

const empty = TreeLayout.compute({ persons: [] });
check('пустое дерево считается', empty.nodes.length === 0 && empty.links.length === 0);


/* перестройка древа от выбранной персоны */
const rerootFamily = {
  persons: [
    { id: 'g', first: 'Дед', parents: [], spouses: ['gm'] },
    { id: 'gm', first: 'Баба', sex: 'f', parents: [], spouses: ['g'] },
    { id: 'f', first: 'Отец', parents: ['g'], spouses: ['m'] },
    { id: 'm', first: 'Мать', sex: 'f', parents: [], spouses: ['f'] },
    { id: 'me', first: 'Я', parents: ['f', 'm'] },
    { id: 'bro', first: 'Брат', parents: ['f', 'm'] },
    { id: 'uncle', first: 'Дядя', parents: ['g'] }
  ]
};
const plain = TreeLayout.compute(rerootFamily);
const rooted = TreeLayout.compute(rerootFamily, { rootId: 'bro' });
const xOf = (tree, id) => tree.nodes.find((n) => n.id === id).x;
const rowOf = (tree, id) => tree.nodes.find((n) => n.id === id).row;
check('перестройка ставит ветку персоны первой', xOf(rooted, 'bro') < xOf(rooted, 'uncle'), xOf(rooted, 'bro') + ' / ' + xOf(rooted, 'uncle'));
check('перестройка не меняет ряды', ['g', 'f', 'me', 'bro'].every((id) => rowOf(plain, id) === rowOf(rooted, id)));
check('перестройка не теряет людей', rooted.nodes.length === plain.nodes.length);
let rootHits = 0;
for (let i = 0; i < rooted.nodes.length; i += 1) {
  for (let j = i + 1; j < rooted.nodes.length; j += 1) {
    const a = rooted.nodes[i];
    const b = rooted.nodes[j];
    if (Math.abs(a.x - b.x) < 170 && Math.abs(a.y - b.y) < 200) rootHits += 1;
  }
}
check('перестройка без наложений', rootHits === 0, rootHits);

console.log(failed ? `\nПровалено: ${failed}` : '\nВсе проверки пройдены');
process.exit(failed ? 1 : 0);
