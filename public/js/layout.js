/* Раскладка семейного дерева без библиотек.
   Вход: { persons: [{ id, parents: [id], spouses: [id|{id}] }] }
   Выход: { nodes, links, units, bounds }

   Как устроено:
   1) супруги объединяются в «семьи» (юнит); при 3+ партнёрах центральный человек
      стоит посередине, жёны/мужья — по сторонам;
   2) родительские связи юнитов образуют лес: у семьи один основной родитель;
      циклы (встречаются в реальных данных) разрываются;
   3) ряд (поколение) каждой семьи берётся из этого леса: ребёнок ровно на ряд ниже
      родителя — поэтому две семьи физически не могут оказаться в одной точке;
   4) ширина поддерева считается снизу вверх, координаты — сверху вниз,
      родительская пара центрируется над блоком детей;
   5) линии: супруги — прямая с кольцом, дети — «шина» под парой. */
(function (global) {
  'use strict';

  const NODE_W = 180;
  const NODE_H = 214;
  const SPOUSE_GAP = 26;
  const CHILD_GAP = 32;
  const ROW_GAP = 112;
  const ROOT_GAP = 90;
  const PAD_TOP = 76;

  const yearOf = (value) => {
    if (!value) return null;
    const m = String(value).match(/(\d{4})/);
    return m ? parseInt(m[1], 10) : null;
  };

  const displayName = (p) => [p && p.first, p && p.last].filter(Boolean).join(' ') || 'Без имени';

  const spouseIds = (person) =>
    (person.spouses || [])
      .map((s) => (typeof s === 'string' ? s : s && s.id))
      .filter(Boolean);

  function compute(family, options) {
    const opts = options || {};
    const persons = ((family && family.persons) || []).filter((p) => p && p.id);
    const byId = new Map();
    for (const p of persons) if (!byId.has(p.id)) byId.set(p.id, p);

    /* ── 1. Взаимные супруги ─────────────────────────────────── */
    const spouses = new Map();
    for (const id of byId.keys()) spouses.set(id, new Set());
    for (const person of byId.values()) {
      for (const sid of spouseIds(person)) {
        if (!byId.has(sid) || sid === person.id) continue;
        spouses.get(person.id).add(sid);
        spouses.get(sid).add(person.id);
      }
    }

    /* ── 2. Семьи ─────────────────────────────────────────────── */
    const unitOf = new Map();
    const units = [];

    for (const person of byId.values()) {
      if (unitOf.has(person.id)) continue;

      const members = [person];
      for (const sid of spouses.get(person.id)) {
        if (unitOf.has(sid)) continue;
        members.push(byId.get(sid));
      }

      // при 3+ партнёрах человек с наибольшим числом связей встаёт в середину
      if (members.length > 2) {
        let hubIndex = 0;
        let hubScore = -1;
        members.forEach((member, index) => {
          const score = spouses.get(member.id).size;
          if (score > hubScore) {
            hubScore = score;
            hubIndex = index;
          }
        });
        const hub = members.splice(hubIndex, 1)[0];
        members.splice(Math.floor(members.length / 2), 0, hub);
      }

      const unit = {
        id: 'u' + (units.length + 1),
        members: members,
        row: 0,
        children: [],
        parentId: null,
        childId: null,
        centerX: 0,
        left: 0,
        width: 0
      };
      units.push(unit);
      for (const member of members) unitOf.set(member.id, unit);
    }

    /* ── 3. Оценка «старшинства» для порядка корней ──────────── */
    const level = new Map();
    for (const id of byId.keys()) level.set(id, 0);
    for (let iter = 0; iter < 20; iter++) {
      let changed = false;
      for (const person of byId.values()) {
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
    const unitRank = (unit) =>
      unit.members.reduce((min, m) => Math.min(min, level.get(m.id) || 0), Infinity);
    const unitBirth = (unit) =>
      unit.members.reduce((min, m) => {
        const y = yearOf(m.birth);
        return y === null ? min : Math.min(min, y);
      }, Infinity);

    /* ── 4. Родители семей: один основной родитель на семью ──── */
    const candidateParents = new Map(); // childUnitId -> [{ unit, childId }]
    for (const unit of units) {
      for (const member of unit.members) {
        for (const person of byId.values()) {
          if (!(person.parents || []).includes(member.id)) continue;
          const childUnit = unitOf.get(person.id);
          if (!childUnit || childUnit === unit) continue;
          const list = candidateParents.get(childUnit.id) || [];
          if (!list.some((item) => item.unit === unit)) list.push({ unit: unit, childId: person.id });
          candidateParents.set(childUnit.id, list);
        }
      }
    }

    const parentOf = new Map();
    for (const unit of units) {
      const list = (candidateParents.get(unit.id) || []).slice();
      if (!list.length) continue;
      list.sort((a, b) => {
        // сначала полная пара (двое родителей), затем более старшее поколение
        const coupleDiff = b.unit.members.length - a.unit.members.length;
        if (coupleDiff) return coupleDiff;
        const rankDiff = unitRank(a.unit) - unitRank(b.unit);
        if (rankDiff) return rankDiff;
        const birthA = unitBirth(a.unit);
        const birthB = unitBirth(b.unit);
        if (birthA !== birthB) return birthA - birthB;
        return String(a.childId).localeCompare(String(b.childId));
      });
      const winner = list[0];
      parentOf.set(unit.id, winner.unit);
      unit.childId = winner.childId;
    }

    // разрыв циклов: поднимаемся вверх, если вернулись к себе — связь убираем
    for (const unit of units) {
      let current = parentOf.get(unit.id);
      let steps = 0;
      while (current && steps <= units.length + 1) {
        if (current === unit) {
          parentOf.delete(unit.id);
          unit.childId = null;
          break;
        }
        current = parentOf.get(current.id);
        steps++;
      }
    }

    for (const unit of units) {
      const parent = parentOf.get(unit.id);
      unit.parentId = parent ? parent.id : null;
      if (parent) parent.children.push(unit);
    }

    /* ── 4b. Перестройка от персоны: близкие к ней ветки — первыми ──── */
    let rootUnit = null;
    let distToRoot = null;
    if (opts.rootId) {
      rootUnit =
        units.find((unit) => unit.members.some((m) => String(m.id) === String(opts.rootId))) ||
        null;
    }
    if (rootUnit) {
      const unitByIdTmp = new Map(units.map((unit) => [unit.id, unit]));
      distToRoot = new Map([[rootUnit.id, 0]]);
      const queue = [rootUnit];
      while (queue.length) {
        const current = queue.shift();
        const around = [];
        const parent = current.parentId ? unitByIdTmp.get(current.parentId) : null;
        if (parent) around.push(parent);
        for (const child of current.children) around.push(child);
        for (const next of around) {
          if (distToRoot.has(next.id)) continue;
          distToRoot.set(next.id, distToRoot.get(current.id) + 1);
          queue.push(next);
        }
      }
    }
    const nearRoot = (unit) =>
      distToRoot && distToRoot.has(unit.id) ? distToRoot.get(unit.id) : 10000;

    /* ── 5. Ряды: ребёнок ровно на ряд ниже всех своих родителей ─────── */
    const sortedChildren = (unit) =>
      unit.children.slice().sort((a, b) => {
        if (distToRoot) {
          const nearA = nearRoot(a);
          const nearB = nearRoot(b);
          if (nearA !== nearB) return nearA - nearB;
        }
        const ya = byId.get(a.childId);
        const yb = byId.get(b.childId);
        const birthA = ya ? yearOf(ya.birth) : null;
        const birthB = yb ? yearOf(yb.birth) : null;
        if (birthA !== null && birthB !== null && birthA !== birthB) return birthA - birthB;
        return displayName(ya).localeCompare(displayName(yb), 'ru');
      });
    for (const unit of units) unit.children = sortedChildren(unit);

    const roots = units
      .filter((unit) => !unit.parentId)
      .sort(
        (a, b) =>
          (distToRoot ? nearRoot(a) - nearRoot(b) : 0) ||
          unitRank(a) - unitRank(b) ||
          unitBirth(a) - unitBirth(b) ||
          displayName(a.members[0]).localeCompare(displayName(b.members[0]), 'ru')
      );

    // все родительские связи (не только основные): чтобы ни один родитель
    // не оказался ниже ребёнка — включая случай, когда родителей двое и они не в браке
    const parentLinks = [];
    const unitById = new Map(units.map((unit) => [unit.id, unit]));
    for (const [childUnitId, list] of candidateParents) {
      const childUnit = unitById.get(childUnitId);
      if (!childUnit) continue;
      for (const item of list) parentLinks.push({ parent: item.unit, child: childUnit });
    }

    const downBy = new Map();
    for (const link of parentLinks) {
      const list = downBy.get(link.parent.id) || [];
      list.push(link.child);
      downBy.set(link.parent.id, list);
    }
    function reachesDown(from, target, seen) {
      if (from === target) return true;
      const visited = seen || new Set();
      if (visited.has(from.id)) return false;
      visited.add(from.id);
      for (const child of downBy.get(from.id) || []) {
        if (reachesDown(child, target, visited)) return true;
      }
      return false;
    }

    const parentsOf = new Map();

    // основной родитель (несущая линия) всегда идёт в расчёт ряда —
    // иначе семья ребёнка может оказаться на одном ряду с родителем
    for (const unit of units) {
      if (!unit.parentId) continue;
      const parent = unitById.get(unit.parentId);
      if (parent) parentsOf.set(unit.id, [parent]);
    }

    for (const link of parentLinks) {
      if (link.parent === link.child) continue;
      const existing = parentsOf.get(link.child.id) || [];
      if (existing.some((unit) => unit.id === link.parent.id)) continue;
      if (reachesDown(link.child, link.parent)) continue; // запись замыкает цикл
      existing.push(link.parent);
      parentsOf.set(link.child.id, existing);
    }

    // самый длинный путь от корней по всем связям (граф без циклов)
    for (const unit of units) unit.row = 0;
    let changed = true;
    let guard = 0;
    while (changed && guard++ <= units.length + 1) {
      changed = false;
      for (const unit of units) {
        let row = 0;
        for (const parent of parentsOf.get(unit.id) || []) {
          row = Math.max(row, parent.row + 1);
        }
        if (row > unit.row) {
          unit.row = row;
          changed = true;
        }
      }
    }

    /* ── 6. Ширина поддерева (снизу вверх) ───────────────────── */
    const ownWidth = (unit) =>
      unit.members.length * NODE_W + (unit.members.length - 1) * SPOUSE_GAP;

    const widths = new Map();
    function subtreeWidth(unit, stack) {
      if (widths.has(unit.id)) return widths.get(unit.id);
      stack = stack || new Set();
      if (stack.has(unit.id)) return ownWidth(unit);
      stack.add(unit.id);
      let childrenWidth = 0;
      if (unit.children.length) {
        childrenWidth =
          unit.children.reduce((sum, child) => sum + subtreeWidth(child, stack), 0) +
          CHILD_GAP * (unit.children.length - 1);
      }
      stack.delete(unit.id);
      const width = Math.max(ownWidth(unit), childrenWidth);
      widths.set(unit.id, width);
      return width;
    }
    for (const unit of units) subtreeWidth(unit, new Set());

    /* ── 7. Координаты (сверху вниз) ──────────────────────────── */
    const placed = new Set();
    function place(unit, left) {
      if (placed.has(unit.id)) return;
      placed.add(unit.id);
      const width = widths.get(unit.id);
      unit.left = left;
      unit.width = width;
      if (unit.children.length) {
        const total =
          unit.children.reduce((sum, child) => sum + widths.get(child.id), 0) +
          CHILD_GAP * (unit.children.length - 1);
        let x = left + (width - total) / 2;
        for (const child of unit.children) {
          place(child, x);
          x += widths.get(child.id) + CHILD_GAP;
        }
      }
      unit.centerX = left + width / 2;
    }

    let cursor = 0;
    for (const root of roots) {
      place(root, cursor);
      cursor += widths.get(root.id) + ROOT_GAP;
    }
    for (const unit of units) {
      if (placed.has(unit.id)) continue;
      place(unit, cursor);
      cursor += widths.get(unit.id) + ROOT_GAP;
    }

    const rowY = (row) => PAD_TOP + row * (NODE_H + ROW_GAP);

    /* ── 8. Карточки ──────────────────────────────────────────── */
    const nodes = [];
    const nodeById = new Map();
    for (const unit of units) {
      let x = unit.centerX - ownWidth(unit) / 2;
      for (const member of unit.members) {
        const dx = Number(member.offsetX) || 0;
        const dy = Number(member.offsetY) || 0;
        const node = {
          id: member.id,
          person: member,
          x: x + dx,
          y: rowY(unit.row) + dy,
          w: NODE_W,
          h: NODE_H,
          row: unit.row,
          unitId: unit.id
        };
        nodes.push(node);
        nodeById.set(member.id, node);
        x += NODE_W + SPOUSE_GAP;
      }
    }

    // ручные сдвиги карточек могут увести их в минус — нормализуем ось
    let minX = 0;
    let minY = 0;
    for (const node of nodes) {
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, node.y);
    }
    if (minX < 0 || minY < 0) {
      const shiftX = -minX + (minX < 0 ? 24 : 0);
      const shiftY = -minY + (minY < 0 ? 24 : 0);
      for (const node of nodes) {
        node.x += shiftX;
        node.y += shiftY;
      }
    }

    /* ── 9. Связи ─────────────────────────────────────────────── */
    const links = [];
    const round = (n) => Math.round(n * 100) / 100;

    for (const unit of units) {
      for (let i = 0; i + 1 < unit.members.length; i++) {
        const a = nodeById.get(unit.members[i].id);
        const b = nodeById.get(unit.members[i + 1].id);
        const y = a.y + NODE_H / 2;
        const typeA = (unit.members[i].spouseTypes || {})[b.id];
        const typeB = (unit.members[i + 1].spouseTypes || {})[a.id];
        const spouseType = typeA || typeB || null;
        links.push({
          type: 'spouse',
          kind: 'spouse',
          relation: spouseType,
          ids: [a.id, b.id],
          d: `M ${a.x + NODE_W} ${y} H ${b.x}`
        });
        links.push({
          type: 'spouse-mark',
          kind: 'spouse',
          relation: spouseType,
          ids: [a.id, b.id],
          x: (a.x + NODE_W + b.x) / 2,
          y: y
        });
      }
    }

    for (const unit of units) {
      if (!unit.children.length) continue;
      const parentNodes = unit.members.map((m) => nodeById.get(m.id)).filter(Boolean);
      if (!parentNodes.length) continue;
      const px = parentNodes.reduce((sum, node) => sum + node.x + NODE_W / 2, 0) / parentNodes.length;
      const y0 = parentNodes.reduce((max, node) => Math.max(max, node.y + NODE_H), 0);
      const busY = y0 + ROW_GAP / 2;
      const ids = unit.members.map((m) => m.id);
      for (const child of unit.children) {
        const childNode = nodeById.get(child.childId);
        if (!childNode) continue;
        const childPerson = byId.get(child.childId) || {};
        const types = childPerson.parentTypes || {};
        let relation = null;
        for (const member of unit.members) {
          const type = types[member.id];
          if (type === 'adoptive' || type === 'foster') {
            relation = type;
            break;
          }
        }
        const cx = childNode.x + NODE_W / 2;
        const cy = childNode.y;
        const r = Math.min(14, Math.abs(cx - px) / 2 || 0);
        let d;
        if (Math.abs(cx - px) < 1) {
          d = `M ${round(px)} ${y0} V ${cy}`;
        } else {
          const dir = cx > px ? 1 : -1;
          d =
            `M ${round(px)} ${y0} V ${round(busY - r)} ` +
            `Q ${round(px)} ${round(busY)} ${round(px + dir * r)} ${round(busY)} ` +
            `H ${round(cx - dir * r)} ` +
            `Q ${round(cx)} ${round(busY)} ${round(cx)} ${round(busY + r)} ` +
            `V ${cy}`;
        }
        links.push({ type: 'child', kind: 'child', relation: relation, ids: ids.concat([child.childId]), parentUnit: unit.id, d: d });
      }
    }

    /* ── 10. Границы ──────────────────────────────────────────── */
    let maxX = 0;
    let maxY = 0;
    for (const node of nodes) {
      maxX = Math.max(maxX, node.x + node.w);
      maxY = Math.max(maxY, node.y + node.h);
    }

    return {
      nodes: nodes,
      links: links,
      units: units.map((unit) => ({
        id: unit.id,
        row: unit.row,
        memberIds: unit.members.map((m) => m.id),
        centerX: round(unit.centerX),
        children: unit.children.map((child) => child.id)
      })),
      bounds: { x: 0, y: 0, width: maxX + 40, height: maxY + PAD_TOP }
    };
  }

  global.TreeLayout = {
    compute: compute,
    NODE_W: NODE_W,
    NODE_H: NODE_H,
    ROW_GAP: ROW_GAP,
    PAD_TOP: PAD_TOP
  };
})(typeof window !== 'undefined' ? window : globalThis);
