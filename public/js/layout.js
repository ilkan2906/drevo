/* Р Р°СЃРєР»Р°РґРєР° СЃРµРјРµР№РЅРѕРіРѕ РґРµСЂРµРІР° Р±РµР· РІРЅРµС€РЅРёС… Р±РёР±Р»РёРѕС‚РµРє.
   Р’С…РѕРґ: { persons: [{ id, parents: [id], spouses: [id|{id}] }] }
   Р’С‹С…РѕРґ: { nodes, links, bounds }

   РђР»РіРѕСЂРёС‚Рј:
   1) РєР°Р¶РґРѕРјСѓ С‡РµР»РѕРІРµРєСѓ вЂ” РїРѕРєРѕР»РµРЅРёРµ (РјР°РєСЃ. РїРѕРєРѕР»РµРЅРёРµ СЂРѕРґРёС‚РµР»РµР№ + 1);
   2) Р»СЋРґРё РѕР±СЉРµРґРёРЅСЏСЋС‚СЃСЏ РІ В«СЃРµРјСЊРёВ» (РїР°СЂР°/РѕРґРёРЅРѕРєРёР№) вЂ” РµРґРёРЅРёС†Р° СЂР°СЃРєР»Р°РґРєРё;
   3) Сѓ РєР°Р¶РґРѕР№ СЃРµРјСЊРё СЃС‚СЂРѕРёС‚СЃСЏ РїРѕРґРґРµСЂРµРІРѕ РїРѕС‚РѕРјРєРѕРІ;
   4) С€РёСЂРёРЅР° РїРѕРґРґРµСЂРµРІР° СЃС‡РёС‚Р°РµС‚СЃСЏ СЃРЅРёР·Сѓ РІРІРµСЂС…, РєРѕРѕСЂРґРёРЅР°С‚С‹ вЂ” СЃРІРµСЂС…Сѓ РІРЅРёР·,
      СЂРѕРґРёС‚РµР»СЊСЃРєР°СЏ РїР°СЂР° С†РµРЅС‚СЂРёСЂСѓРµС‚СЃСЏ РЅР°Рґ Р±Р»РѕРєРѕРј РґРµС‚РµР№;
   5) СЃРІСЏР·Рё СЂРёСЃСѓСЋС‚СЃСЏ РєР°Рє РїСѓС‚Рё: СЃСѓРїСЂСѓРіРё вЂ” РїСЂСЏРјР°СЏ, РґРµС‚Рё вЂ” В«С€РёРЅР°В» РїРѕРґ РїР°СЂРѕР№. */
(function (global) {
  'use strict';

  const NODE_W = 188;
  const NODE_H = 76;
  const SPOUSE_GAP = 28;
  const CHILD_GAP = 34;
  const ROW_GAP = 96;
  const ROOT_GAP = 90;
  const PAD_TOP = 48;

  const yearOf = (value) => {
    if (!value) return null;
    const m = String(value).match(/(\d{4})/);
    return m ? parseInt(m[1], 10) : null;
  };

  const displayName = (p) =>
    [p.first, p.last].filter(Boolean).join(' ') || 'Р‘РµР· РёРјРµРЅРё';

  function compute(family) {
    const persons = (family && family.persons) || [];
    const byId = new Map();
    for (const p of persons) byId.set(p.id, p);

    // в”Ђв”Ђ 1. РџРѕРєРѕР»РµРЅРёСЏ в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
    const level = new Map();
    for (const p of persons) level.set(p.id, 0);
    for (let iter = 0; iter < 16; iter++) {
      let changed = false;
      for (const p of persons) {
        let l = 0;
        for (const pid of p.parents || []) {
          if (!byId.has(pid)) continue;
          l = Math.max(l, level.get(pid) + 1);
        }
        if (l > level.get(p.id)) {
          level.set(p.id, l);
          changed = true;
        }
      }
      if (!changed) break;
    }

    // в”Ђв”Ђ 2. РЎРµРјСЊРё (РµРґРёРЅРёС†С‹ СЂР°СЃРєР»Р°РґРєРё) в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
    const unitOf = new Map();
    const units = [];
    for (const p of persons) {
      if (unitOf.has(p.id)) continue;
      const unit = {
        id: 'u' + (units.length + 1),
        members: [p],
        children: [],
        parentUnit: null,
        childId: null,
        row: 0,
        centerX: 0,
        left: 0
      };
      unitOf.set(p.id, unit);
      units.push(unit);
      for (const raw of p.spouses || []) {
        const sid = typeof raw === 'string' ? raw : raw && raw.id;
        const spouse = byId.get(sid);
        if (!spouse || unitOf.has(sid)) continue;
        unitOf.set(sid, unit);
        unit.members.push(spouse);
      }
    }
    for (const u of units) {
      u.row = u.members.reduce((max, m) => Math.max(max, level.get(m.id) || 0), 0);
    }

    // в”Ђв”Ђ 3. РџРѕРґРґРµСЂРµРІСЊСЏ РїРѕС‚РѕРјРєРѕРІ в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
    const candidates = new Map(); // id СЃРµРјСЊРё СЂРµР±С‘РЅРєР° -> [{ unit, childId }]
    for (const u of units) {
      for (const member of u.members) {
        for (const p of persons) {
          if (!(p.parents || []).includes(member.id)) continue;
          const childUnit = unitOf.get(p.id);
          if (!childUnit || childUnit === u) continue;
          const list = candidates.get(childUnit.id) || [];
          list.push({ unit: u, childId: p.id });
          candidates.set(childUnit.id, list);
        }
      }
    }
    for (const [childUnitId, list] of candidates) {
      // РіР»Р°РІРЅС‹Р№ СЂРѕРґРёС‚РµР»СЊ вЂ” С‚РѕС‚, РєС‚Рѕ РІС‹С€Рµ РІ РґРµСЂРµРІРµ (РёРЅР°С‡Рµ РѕРґРЅР° СЃРµРјСЊСЏ РїРѕРїР°РґС‘С‚ РІ РґРІРµ РІРµС‚РєРё)
      list.sort((a, b) => {
        if (a.unit.row !== b.unit.row) return a.unit.row - b.unit.row;
        return String(a.childId).localeCompare(String(b.childId));
      });
      const winner = list[0];
      const childUnit = units.find((u) => u.id === childUnitId);
      if (!childUnit || childUnit.parentUnit) continue;
      childUnit.parentUnit = winner.unit;
      childUnit.childId = winner.childId;
      winner.unit.children.push(childUnit);
    }
    for (const u of units) {
      u.children.sort((a, b) => {
        const pa = byId.get(a.childId) || {};
        const pb = byId.get(b.childId) || {};
        const ya = yearOf(pa.birth);
        const yb = yearOf(pb.birth);
        if (ya !== null && yb !== null && ya !== yb) return ya - yb;
        return displayName(pa).localeCompare(displayName(pb), 'ru');
      });
    }

    // в”Ђв”Ђ 4. РЁРёСЂРёРЅР° РїРѕРґРґРµСЂРµРІР° (СЃРЅРёР·Сѓ РІРІРµСЂС…) в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
    const ownWidth = (u) => u.members.length * NODE_W + (u.members.length - 1) * SPOUSE_GAP;
    const widths = new Map();
    function subtreeWidth(u, stack) {
      if (widths.has(u.id)) return widths.get(u.id);
      stack = stack || new Set();
      if (stack.has(u.id)) return ownWidth(u);
      stack.add(u.id);
      let childrenWidth = 0;
      if (u.children.length) {
        childrenWidth =
          u.children.reduce((sum, c) => sum + subtreeWidth(c, stack), 0) +
          CHILD_GAP * (u.children.length - 1);
      }
      stack.delete(u.id);
      const w = Math.max(ownWidth(u), childrenWidth);
      widths.set(u.id, w);
      return w;
    }
    for (const u of units) subtreeWidth(u, new Set());

    // в”Ђв”Ђ 5. РљРѕРѕСЂРґРёРЅР°С‚С‹ (СЃРІРµСЂС…Сѓ РІРЅРёР·) в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
    const placed = new Set();
    function place(u, left) {
      if (placed.has(u.id)) return;
      placed.add(u.id);
      const width = widths.get(u.id);
      u.left = left;
      if (u.children.length) {
        const total =
          u.children.reduce((sum, c) => sum + widths.get(c.id), 0) +
          CHILD_GAP * (u.children.length - 1);
        let x = left + (width - total) / 2;
        for (const c of u.children) {
          place(c, x);
          x += widths.get(c.id) + CHILD_GAP;
        }
      }
      u.centerX = left + width / 2;
    }

    const roots = units
      .filter((u) => !u.parentUnit)
      .sort((a, b) => a.row - b.row || a.left - b.left);
    let cursor = 0;
    for (const r of roots) {
      place(r, cursor);
      cursor += widths.get(r.id) + ROOT_GAP;
    }
    for (const u of units) {
      if (placed.has(u.id)) continue; // СЃС‚СЂР°С…РѕРІРєР° РѕС‚ С†РёРєР»РѕРІ РІ РґР°РЅРЅС‹С…
      place(u, cursor);
      cursor += widths.get(u.id) + ROOT_GAP;
    }

    const rowY = (row) => PAD_TOP + row * (NODE_H + ROW_GAP);

    // в”Ђв”Ђ 6. РљР°СЂС‚РѕС‡РєРё Р»СЋРґРµР№ в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
    const nodes = [];
    const nodeById = new Map();
    for (const u of units) {
      let x = u.centerX - ownWidth(u) / 2;
      for (const m of u.members) {
        const node = {
          id: m.id,
          person: m,
          x: x,
          y: rowY(u.row),
          w: NODE_W,
          h: NODE_H,
          row: u.row,
          unitId: u.id
        };
        nodes.push(node);
        nodeById.set(m.id, node);
        x += NODE_W + SPOUSE_GAP;
      }
    }

    // в”Ђв”Ђ 7. РЎРІСЏР·Рё в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
    const links = [];
    for (const u of units) {
      for (let i = 0; i + 1 < u.members.length; i++) {
        const a = nodeById.get(u.members[i].id);
        const b = nodeById.get(u.members[i + 1].id);
        const y = a.y + NODE_H / 2;
        links.push({
          type: 'spouse',
          kind: 'spouse',
          ids: [a.id, b.id],
          d: `M ${a.x + NODE_W} ${y} H ${b.x}`
        });
        links.push({
          type: 'spouse-mark',
          kind: 'spouse',
          ids: [a.id, b.id],
          x: (a.x + NODE_W + b.x) / 2,
          y: y
        });
      }
    }

    const round = (n) => Math.round(n * 100) / 100;
    for (const u of units) {
      if (!u.children.length) continue;
      const px = u.centerX;
      const y0 = rowY(u.row) + NODE_H;
      const busY = y0 + ROW_GAP / 2;
      const ids = u.members.map((m) => m.id);
      for (const c of u.children) {
        const childNode = nodeById.get(c.childId);
        if (!childNode) continue;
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
        links.push({
          type: 'child',
          kind: 'child',
          ids: ids.concat([c.childId]),
          parentUnit: u.id,
          d: d
        });
      }
    }

    // в”Ђв”Ђ 8. Р“СЂР°РЅРёС†С‹ в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
    let maxX = 0;
    let maxY = 0;
    for (const n of nodes) {
      maxX = Math.max(maxX, n.x + n.w);
      maxY = Math.max(maxY, n.y + n.h);
    }

    return {
      nodes: nodes,
      links: links,
      units: units.map((u) => ({
        id: u.id,
        row: u.row,
        memberIds: u.members.map((m) => m.id),
        centerX: u.centerX,
        children: u.children.map((c) => c.id)
      })),
      bounds: {
        x: 0,
        y: 0,
        width: maxX + 40,
        height: maxY + PAD_TOP
      }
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
