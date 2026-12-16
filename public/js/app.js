/* Логика приложения: дерево, карточки, роли, синхронизация с сервером.
   Два режима:
     local  — файл открыт с диска или сервер недоступен: данные в localStorage;
     remote — вход в аккаунт, роли приходят с сервера, правки сохраняются в D1. */
(function () {
  'use strict';

  const STORE_KEY = 'drevo.prototype.v1';
  const THEME_KEY = 'drevo.theme';
  const LAST_TREE_KEY = 'drevo.lastTree';
  const MAX_HISTORY = 40;
  const MIN_SCALE = 0.18;
  const MAX_SCALE = 2.2;

  const ROLE_LABELS = {
    owner: 'Владелец',
    editor: 'Редактор',
    viewer: 'Только просмотр'
  };

  const $ = (sel) => document.querySelector(sel);

  const els = {
    canvas: $('#canvas'),
    world: $('#world'),
    links: $('#links'),
    nodes: $('#nodes'),
    panel: $('#panel'),
    panelBody: $('#panelBody'),
    panelTitle: $('#panelTitle'),
    search: $('#search'),
    searchResults: $('#searchResults'),
    roleSelect: $('#roleSelect'),
    roleBox: $('#roleBox'),
    roleBadge: $('#roleBadge'),
    stats: $('#stats'),
    title: $('#treeTitle'),
    modal: $('#modal'),
    form: $('#personForm'),
    dialogTitle: $('#dialogTitle'),
    linkHint: $('#linkHint'),
    formError: $('#formError'),
    importFile: $('#importFile'),
    toast: $('#toast'),

    treeSwitcher: $('#treeSwitcher'),
    treeSelect: $('#treeSelect'),
    saveStatus: $('#saveStatus'),
    btnShare: $('#btnShare'),
    btnAccount: $('#btnAccount'),
    accountMenu: $('#accountMenu'),
    accountAvatar: $('#accountAvatar'),
    accountName: $('#accountName'),
    accountEmail: $('#accountEmail'),

    shareModal: $('#shareModal'),
    membersList: $('#membersList'),
    shareHint: $('#shareHint'),
    inviteEmail: $('#inviteEmail'),
  btnInviteEmail: $('#btnInviteEmail'),
  btnCopyPrivate: $('#btnCopyPrivate'),
  btnMailInvite: $('#btnMailInvite'),
  btnCopyPublic: $('#btnCopyPublic'),
  publicLink: $('#publicLink'),
  publicUrl: $('#publicUrl'),
  shareTabs: $('#shareTabs'),
  shareNote: $('#shareNote'),
    inviteRole: $('#inviteRole'),
    inviteLink: $('#inviteLink'),
    inviteUrl: $('#inviteUrl'),

    authScreen: $('#authScreen'),
    authForm: $('#authForm'),
    authTitle: $('#authTitle'),
    authSub: $('#authSub'),
    authError: $('#authError'),
    authSubmit: $('#authSubmit'),
    authSwitch: $('#authSwitch'),
    authSwitchText: $('#authSwitchText'),
    authForgot: $('#authForgot'),
  authResend: $('#authResend'),
  authCodeBlock: $('#authCodeBlock'),
  authCode: $('#authCode'),
  authCodeSubmit: $('#authCodeSubmit'),
  authCodeHint: $('#authCodeHint'),
    nameField: $('#nameField'),
    inviteBanner: $('#inviteBanner'),

    recoveryModal: $('#recoveryModal'),
    recoveryForm: $('#recoveryForm'),
    recoveryError: $('#recoveryError'),
    gedFile: $('#gedFile'),

    emptyState: $('#emptyState'),

    rail: $('#rail'),
    viewPanel: $('#viewPanel'),
    viewTitle: $('#viewTitle'),
    viewBody: $('#viewBody'),

    treeFilters: $('#treeFilters'),
    treeSurname: $('#treeSurname'),
    treeBranch: $('#treeBranch'),
  treeRootChip: $('#treeRootChip'),
  kinModal: $('#kinModal'),
  kinAvatar: $('#kinAvatar'),
  kinName: $('#kinName'),
  kinSearch: $('#kinSearch'),
  kinQuery: $('#kinQuery'),
  kinList: $('#kinList'),
  kinHint: $('#kinHint'),
  kinChosen: $('#kinChosen'),
  kinChosenHint: $('#kinChosenHint'),
  kinRoles: $('#kinRoles'),
  viewPop: $('#viewPop'),
  viewModes: $('#viewModes'),
  depthRange: $('#depthRange'),
  btnTreeView: $('#btnTreeView'),
  btnViewApply: $('#btnViewApply'),
  btnViewRemember: $('#btnViewRemember'),
  viewDepthBadge: $('#viewDepthBadge'),
  viewCountLabel: $('#viewCountLabel'),
  editorEvents: $('#editorEvents'),
  editorStories: $('#editorStories'),
  editorSources: $('#editorSources'),
  sourceTitle: $('#sourceTitle'),
  sourceUrl: $('#sourceUrl'),
  sourceAdd: $('#sourceAdd'),
  editorAddEvent: $('#editorAddEvent'),
  editorAddStory: $('#editorAddStory'),
  editorParents: $('#editorParents'),
  editorFamily: $('#editorFamily'),
  editorInitials: $('#editorInitials'),
  editorAge: $('#editorAge'),
  editorProgressValue: $('#editorProgressValue'),
  editorProgressBar: $('#editorProgressBar'),
  editorBioJump: $('#editorBioJump'),
  btnCancelTop: $('#btnCancelTop'),
  btnCancel: $('#btnCancel'),
  btnFormEdit: $('#btnFormEdit'),
  btnFormSubmit: $('#btnFormSubmit'),
  exportModal: $('#exportModal'),
  exportTabs: $('#exportTabs'),
  exportList: $('#exportList'),
  relationsModal: $('#relationsModal'),
  relationsList: $('#relationsList'),
  geoModal: $('#geoModal'),
  geoQuery: $('#geoQuery'),
  geoSearchBtn: $('#geoSearchBtn'),
  geoPick: $('#geoPick'),
  geoResults: $('#geoResults'),
  geoMap: $('#geoMap'),
  accountModal: $('#accountModal'),
  mailModal: $('#mailModal'),
  mailProvider: $('#mailProvider'),
  mailService: $('#mailService'),
  mailTemplate: $('#mailTemplate'),
  mailPublic: $('#mailPublic'),
  mailResendKey: $('#mailResendKey'),
  mailFrom: $('#mailFrom'),
  mailDigest: $('#mailDigest'),
  mailPreview: $('#mailPreview'),
  mailRecipients: $('#mailRecipients'),
  backupModal: $('#backupModal'),
  backupList: $('#backupList'),
  bioText: $('#bioText'),
  bioCount: $('#bioCount'),
  bioTitle: $('#bioTitle'),
  bioToolbar: $('#bioToolbar'),
    treeReset: $('#treeReset'),
      treeCount: $('#treeCount'),

    storyModal: $('#storyModal'),
    storyForm: $('#storyForm'),
    storyTitle: $('#storyTitle'),
    storyError: $('#storyError'),
    storyDelete: $('#storyDelete'),

    eventModal: $('#eventModal'),
    eventForm: $('#eventForm'),
    eventTitle: $('#eventTitle'),
    eventHint: $('#eventHint'),
    eventError: $('#eventError'),
    privacyLiving: $('#privacyLiving'),
    btnShareTree: $('#btnShareTree'),
  btnCopyInvite: $('#btnCopyInvite'),
    settingsModal: $('#settingsModal'),
    cardMenu: $('#cardMenu'),
    tip: $('#tip'),
    publicCard: $('#publicCard')
  };

  const state = {
    swReloaded: false,
    mode: 'local',
    role: 'editor',
    family: null,
    selectedId: null,
    view: { x: 0, y: 0, k: 1 },
    tree: null,
    ctx: null,
    history: [],

    user: null,
    trees: [],
    members: [],
    treeId: null,
    version: 1,

    authTab: 'login',
    inviteToken: null,
    invite: null,

    section: 'tree',
    people: { query: '', filter: 'all', sort: 'name' },
    treeFilter: { status: 'all', surname: '', branchId: null, mode: 'all', depth: 7 },
    rootId: null,
    checkFilter: 'all',
    selfId: null,
    stories: [],
    storiesLoaded: false,
    storyEdit: null,
    events: [],
    comments: [],
    history: [],
    extrasLoaded: false,
    eventEdit: null,
    hideLiving: false,
    drag: null,
    suppressClick: false,
    menuPersonId: null,
    settings: {
      candle: true,
      age: true,
      kin: false,
      note: false,
      progress: true,
      last: true,
      first: true,
      middle: true,
      dates: true
    }
  };

  /* ── Утилиты ─────────────────────────────────────────────────── */

  const clone = (obj) => JSON.parse(JSON.stringify(obj));
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const unique = (list) => Array.from(new Set(list.filter(Boolean)));

  const attr = (value) =>
    String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const I = window.DrevoInsights;

  const yearOf = (value) => I.yearOf(value);

  const nameOf = (p) => I.nameOf(p);

  const initialsOf = (p) => I.initials(p);

  const initialsFromName = (value) =>
    String(value || '')
      .trim()
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || '?';

  const yearsOf = (p) => I.yearsText(p);

  function plural(n, one, few, many) {
    const mod10 = Math.abs(n) % 10;
    const mod100 = Math.abs(n) % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  }

  const ageOf = (p) => {
    const age = I.ageNow(p);
    if (age === null) return '';
    return age + ' ' + plural(age, 'год', 'года', 'лет') + (I.isAlive(p) ? ' (сейчас)' : '');
  };

  const personById = (id) => state.family.persons.find((p) => p.id === id) || null;

  const spouseIdsOf = (p) =>
    (p.spouses || []).map((s) => (typeof s === 'string' ? s : s && s.id)).filter(Boolean);

  const childrenOf = (id) => state.family.persons.filter((p) => (p.parents || []).includes(id));

  const siblingsOf = (p) => {
    const parents = p.parents || [];
    if (!parents.length) return [];
    return state.family.persons.filter(
      (other) => other.id !== p.id && (other.parents || []).some((id) => parents.includes(id))
    );
  };

  const nodeOf = (id) => (state.tree ? state.tree.nodes.find((n) => n.id === id) : null);

  const canEdit = () => state.role === 'owner' || state.role === 'editor';

  function toast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('is-visible');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => els.toast.classList.remove('is-visible'), 3200);
  }

  /* ── Сохранение (local и remote) ─────────────────────────────── */

  function save() {
    if (state.mode === 'local') {
      saveLocal();
      return;
    }
    if (state.offline && state.treeId) {
      saveDraft(state.treeId);
      setSaveStatus('Сохранено локально · нет сети', 'pending');
      return;
    }
    scheduleRemoteSave();
  }

  function saveLocal() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ family: state.family, role: state.role }));
    } catch (e) {
      /* приватный режим или переполнение — для демо не критично */
    }
  }

  function loadLocal() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || !data.family || !Array.isArray(data.family.persons)) return null;
      return data;
    } catch (e) {
      return null;
    }
  }

  function pushHistory() {
    state.history.push(JSON.stringify(state.family));
    if (state.history.length > MAX_HISTORY) state.history.shift();
  }

  function undo() {
    if (!canEdit()) {
      toast('Режим «Только просмотр»: изменения недоступны');
      return;
    }
    const snapshot = state.history.pop();
    if (!snapshot) {
      toast('Отменять нечего');
      return;
    }
    state.family = JSON.parse(snapshot);
    if (state.selectedId && !personById(state.selectedId)) state.selectedId = null;
    save();
    render();
    toast('Действие отменено');
  }

  /* ── Режим и роль ────────────────────────────────────────────── */

  function applyMode() {
    const remote = state.mode === 'remote';
    els.treeSwitcher.hidden = !remote;
    els.roleBox.hidden = remote;
    els.roleBadge.hidden = !remote;
    els.btnShare.hidden = !remote;
    els.btnAccount.hidden = !remote;
    els.saveStatus.hidden = !remote;
    els.title.classList.toggle('brand__title--link', remote && state.role === 'owner');
    document.body.classList.toggle('is-remote', remote);
    applyRole();
  }

  function applyRole() {
    const editable = canEdit();
    document.body.classList.toggle('is-viewer', !editable);
    els.roleSelect.value = state.role === 'viewer' ? 'viewer' : 'editor';
    els.roleBadge.textContent = ROLE_LABELS[state.role] || 'Редактор';
    els.roleBadge.dataset.role = state.role;
    els.title.classList.toggle('brand__title--link', state.mode === 'remote' && state.role === 'owner');
    // импорт и «пример семьи» меняют данные — зрителю они не нужны
    document.getElementById('btnImport').hidden = !editable;
    document.getElementById('btnReset').hidden = !editable;
    updateEmptyState();
    if (state.selectedId) renderPanel();
  }

  function updateEmptyState() {
    const empty = state.family && state.family.persons.length === 0;
    els.emptyState.hidden = !empty;
    if (!empty) return;
    const canAdd = canEdit();
    els.emptyState.querySelector('.empty-state__text').textContent = canAdd
      ? 'Добавьте первого человека — себя или самого старшего родственника.'
      : 'Древо пока пустое. Владелец ещё не добавил людей — зайдите позже.';
    document.getElementById('btnEmptyAdd').hidden = !canAdd;
    document.getElementById('btnEmptyDemo').hidden = !canAdd;
  }

  function roleLabel(role) {
    return ROLE_LABELS[role] || role;
  }

  /* ── Рендер ──────────────────────────────────────────────────── */


  /* ── Раскладка в Web Worker для больших деревьев ─────────────── */

  let layoutWorker = null;
  let layoutWorkerSeq = 0;
  const layoutWaiting = new Map();

  function ensureLayoutWorker() {
    if (layoutWorker || typeof Worker === 'undefined') return layoutWorker;
    try {
      layoutWorker = new Worker(new URL('js/layout.worker.js', location.href).href.split('?')[0] + '?v=20261213j');
      layoutWorker.onmessage = (event) => {
        const message = event.data || {};
        const resolve = layoutWaiting.get(message.id);
        if (!resolve) return;
        layoutWaiting.delete(message.id);
        resolve(message.tree || null);
      };
      layoutWorker.onerror = () => {
        layoutWorker = null;
        for (const resolve of layoutWaiting.values()) resolve(null);
        layoutWaiting.clear();
      };
    } catch (e) {
      layoutWorker = null;
    }
    return layoutWorker;
  }

  function computeTreeAsync(persons, options) {
    const worker = ensureLayoutWorker();
    if (!worker) return Promise.resolve(null);
    const id = ++layoutWorkerSeq;
    return new Promise((resolve) => {
      layoutWaiting.set(id, resolve);
      setTimeout(() => {
        if (layoutWaiting.has(id)) {
          layoutWaiting.delete(id);
          resolve(null);
        }
      }, 4000);
      worker.postMessage({ id: id, persons: persons, options: options || {} });
    });
  }

  function render(options) {
    options = options || {};
    const personsForTree = visiblePersons();
    state.tree = TreeLayout.compute({ persons: personsForTree }, { rootId: state.rootId });
    // на больших деревьях пересчитываем раскладку в фоне и обновляем картинку
    if (personsForTree.length > 150) {
      computeTreeAsync(personsForTree, { rootId: state.rootId }).then((asyncTree) => {
        if (!asyncTree || !state.tree || asyncTree.nodes.length !== state.tree.nodes.length) return;
        state.tree = asyncTree;
        renderLinks();
        renderNodes();
        applySelectionStyles();
      });
    }
    const bounds = state.tree.bounds;

    els.world.style.width = bounds.width + 'px';
    els.world.style.height = bounds.height + 'px';
    els.nodes.style.width = bounds.width + 'px';
    els.nodes.style.height = bounds.height + 'px';
    els.links.setAttribute('width', bounds.width);
    els.links.setAttribute('height', bounds.height);
    els.links.setAttribute('viewBox', '0 0 ' + bounds.width + ' ' + bounds.height);

    els.title.textContent = state.family.title || 'Семейное древо';
    document.title = (state.family.title || 'Семейное древо') + ' — Древо семьи';

    renderLinks();
    renderNodes();
    updateStats();
    updateTreeFilters();
    applySelectionStyles();
    updateEmptyState();

    if (state.selectedId) renderPanel();
    if (state.section && state.section !== 'tree') renderSection();
    if (options.fit) fitView(false);
  }

  function renderLinks() {
    const selected = state.selectedId;
    const parts = [];
    for (const link of state.tree.links) {
      const active = selected && link.ids.indexOf(selected) !== -1;
      const relationClass = link.relation ? ' link--' + link.relation : '';
      if (link.type === 'spouse-mark') {
        parts.push(
          '<circle class="link__ring' + (active ? ' is-active' : '') + relationClass + '" cx="' + link.x +
          '" cy="' + link.y + '" r="3.6"/>'
        );
        continue;
      }
      const cls =
        'link' + (link.type === 'spouse' ? ' link--spouse' : '') + relationClass + (active ? ' is-active' : '');
      parts.push('<path class="' + cls + '" d="' + link.d + '"/>');
    }
    els.links.innerHTML = parts.join('');
  }

  function renderNodes() {
    const parts = [];
    const hideDates = !canEdit() && state.hideLiving;
    const settings = state.settings;
    const kin = settings.kin && state.selfId ? I.kinshipTerms(state.family.persons, state.selfId) : null;

    const hiddenNow = hiddenByCollapse();
    for (const node of state.tree.nodes) {
      const p = node.person;
      const cls = 'node' + (p.sex === 'f' ? ' node--f' : p.sex === 'u' ? ' node--u' : '');
      let hiddenCount = 0;
      if (state.collapsed && state.collapsed.has(p.id)) {
        hiddenCount = descendantsOf(p.id).filter((id) => hiddenNow.has(id)).length;
      }

      const nameParts = [];
      if (settings.last && String(p.last || '').trim()) nameParts.push(p.last.trim());
      if (settings.first && String(p.first || '').trim()) nameParts.push(p.first.trim());
      if (settings.middle && middleOf(p)) nameParts.push(middleOf(p));
      const nameHtml = (nameParts.length ? nameParts : [nameOf(p)])
        .map((part) => attr(part))
        .join('<br>');

      const birth = I.parseDate(p.birth);
      const death = I.parseDate(p.death);
      const age = settings.age && !hideDates ? I.ageNow(p) : null;
      let dateLine = '';
      if (settings.dates && !hideDates) {
        if (birth.year) dateLine = shortDate(p.birth);
        else if (death.year) dateLine = '† ' + shortDate(p.death);
      }

      const candle =
        settings.candle && !I.isAlive(p)
          ? '<span class="node__candle" title="умер(ла)" data-tip="Человек умер">🕯</span>'
          : '';
      const kinLabel = kin && p.id !== state.selfId ? kin.get(p.id) || '' : '';
      const progress = settings.progress ? completeness(p) : null;
      const tip = [
        nameOf(p),
        yearsOf(p),
        p.birthPlace ? 'родился(ась): ' + p.birthPlace : '',
        settings.note && p.bio ? p.bio.slice(0, 160) : ''
      ]
        .filter(Boolean)
        .join('\n');

      parts.push(
        '<div class="' + cls + '" data-id="' + attr(p.id) + '" tabindex="0" role="button"' +
          ' aria-label="' + attr(nameOf(p)) + '" data-tip="' + attr(tip) + '"' +
          ' style="left:' + node.x + 'px;top:' + node.y + 'px;width:' + node.w + 'px;height:' + node.h + 'px">' +
          '<div class="card">' +
            '<span class="card__avatar">' + attr(initialsOf(p)) + '</span>' +
            candle +
            '<button type="button" class="card__menu" data-menu="' + attr(p.id) +
              '" aria-label="Действия" data-tip="Действия с человеком">⋮</button>' +
            (age !== null && age >= 0
              ? '<span class="card__age">' + age + ' ' + plural(age, 'год', 'года', 'лет') + '</span>'
              : '') +
            '<p class="card__name">' + nameHtml + '</p>' +
            (dateLine ? '<p class="card__date"><span class="star">★</span> ' + attr(dateLine) + '</p>' : '') +
            (kinLabel ? '<p class="card__kin">' + attr(kinLabel) + '</p>' : '') +
            (progress !== null
              ? '<span class="card__progress" data-tip="Прогресс заполнения ' + progress + '%"><i style="width:' +
                progress + '%"></i></span>'
              : '') +
          '</div>' +
          '<div class="card__actions">' +
            (childrenOf(p.id).length
          ? '<button type="button" data-act="collapse" data-tip="Свернуть или раскрыть ветку">🧹</button>'
          : '') +
        (hiddenCount > 0 ? '<span class="card__hidden">' + hiddenCount + '</span>' : '') +
        '<button type="button" data-act="relatives" data-tip="Добавить родственника">＋</button>' +
            (canEdit()
              ? '<button type="button" data-act="edit" data-tip="Редактировать карточку">✎</button>'
              : '') +
            (canEdit() && state.mode === 'remote'
              ? '<button type="button" data-act="event" data-tip="Добавить событие">⚡</button>'
              : '') +
            '<button type="button" data-act="branch" data-tip="Показать только эту ветку">⌘</button>' +
          '</div>' +
        '</div>'
      );
    }
    els.nodes.innerHTML = parts.join('');
  }

  /** «07 июн 1983» — короткая дата для карточки. */
  function shortDate(value) {
    const parsed = I.parseDate(value);
    if (parsed.precision === 'between' && parsed.year && parsed.yearTo) {
      return parsed.year + '–' + parsed.yearTo;
    }
    if (parsed.precision === 'free') return String(parsed.raw || '').replace(/^\(|\)$/g, '');
    if (!parsed.year) return String(value || '');
    const months = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    if (parsed.day && parsed.month) {
      return String(parsed.day).padStart(2, '0') + ' ' + months[parsed.month - 1] + ' ' + parsed.year;
    }
    if (parsed.month) return months[parsed.month - 1] + ' ' + parsed.year;
    return String(parsed.year);
  }

  /** Отчество из карточки. */
  function middleOf(person) {
    return String((person && person.middle) || '').trim();
  }

  /** Полное имя: Фамилия Имя Отчество. */
  function fullNameOf(person) {
    if (!person) return '';
    const parts = [person.last, person.first, person.middle].map((v) => String(v || '').trim()).filter(Boolean);
    return parts.length ? parts.join(' ') : nameOf(person);
  }

  /** Насколько заполнена карточка: 0–100. */
  function completeness(person) {
    const checks = [
      !!String(person.first || '').trim(),
      !!String(person.last || '').trim(),
      person.sex === 'm' || person.sex === 'f',
      !!I.parseDate(person.birth).year,
      !!String(person.birthPlace || '').trim(),
      !I.isAlive(person) || !!String(person.death || '').trim(),
      !!String(person.bio || '').trim(),
      (person.parents || []).length > 0,
      (person.spouses || []).length > 0 || childrenOf(person.id).length > 0
    ];
    const filled = checks.filter(Boolean).length;
    return Math.round((filled / checks.length) * 100);
  }

  function relatedIds(id) {
    const p = personById(id);
    const set = new Set();
    if (!p) return set;
    (p.parents || []).forEach((x) => set.add(x));
    spouseIdsOf(p).forEach((x) => set.add(x));
    childrenOf(id).forEach((c) => set.add(c.id));
    // братья и сёстры: общий родитель
    for (const parentId of p.parents || []) {
      for (const sibling of childrenOf(parentId)) {
        if (sibling.id !== id) set.add(sibling.id);
      }
    }
    set.delete(id);
    return set;
  }

  function applySelectionStyles() {
    const selected = state.selectedId;
    const related = selected ? relatedIds(selected) : new Set();
    for (const card of els.nodes.children) {
      const id = card.dataset.id;
      card.classList.toggle('is-selected', id === selected);
      card.classList.toggle('is-related', !!selected && related.has(id));
      card.classList.toggle('is-dim', !!selected && id !== selected && !related.has(id));
    }
  }

  function updateStats() {
    const people = state.family.persons.length;
    const generations = people
      ? Math.max.apply(null, Array.from(I.generations(state.family.persons).values())) + 1
      : 0;
    els.stats.textContent =
      people + ' ' + plural(people, 'человек', 'человека', 'человек') + ' · ' +
      generations + ' ' + plural(generations, 'поколение', 'поколения', 'поколений');
  }


  /* ── Свёрнутые ветки (метла) ─────────────────────────────────── */

  function descendantsOf(id) {
    const result = [];
    const queue = [id];
    const seen = new Set([id]);
    while (queue.length) {
      const current = queue.shift();
      for (const child of childrenOf(current)) {
        if (seen.has(child.id)) continue;
        seen.add(child.id);
        result.push(child.id);
        queue.push(child.id);
      }
    }
    return result;
  }

  function hiddenByCollapse() {
    const hidden = new Set();
    for (const id of state.collapsed || []) {
      for (const childId of descendantsOf(id)) hidden.add(childId);
    }
    return hidden;
  }

  function toggleCollapse(id) {
    if (!state.collapsed) state.collapsed = new Set();
    if (state.collapsed.has(id)) state.collapsed.delete(id);
    else state.collapsed.add(id);
    saveCollapsed();
    render();
    const hidden = hiddenByCollapse();
    toast(
      state.collapsed.has(id)
        ? 'Ветка свёрнута: скрыто ' + hidden.size + ' ' + plural(hidden.size, 'человек', 'человека', 'человек')
        : 'Ветка раскрыта'
    );
  }

  function saveCollapsed() {
    try {
      localStorage.setItem('drevo.collapsed.' + (state.treeId || 'local'), JSON.stringify(Array.from(state.collapsed || [])));
    } catch (e) {
      /* ignore */
    }
  }

  function loadCollapsed() {
    state.collapsed = new Set();
    try {
      const raw = localStorage.getItem('drevo.collapsed.' + (state.treeId || 'local'));
      if (raw) JSON.parse(raw).forEach((id) => state.collapsed.add(id));
    } catch (e) {
      /* ignore */
    }
  }

  /* ── Фильтры на самом дереве ─────────────────────────────────── */

  function branchIds(rootId) {
    const byId = new Map(state.family.persons.map((p) => [p.id, p]));
    const set = new Set([rootId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const person of byId.values()) {
        const related = [];
        for (const parentId of person.parents || []) related.push(parentId);
        for (const raw of person.spouses || []) {
          const id = typeof raw === 'string' ? raw : raw && raw.id;
          if (id) related.push(id);
        }
        if (set.has(person.id)) {
          for (const id of related) {
            if (byId.has(id) && !set.has(id)) {
              set.add(id);
              changed = true;
            }
          }
        }
        if (related.some((id) => set.has(id)) && !set.has(person.id)) {
          set.add(person.id);
          changed = true;
        }
      }
    }
    return set;
  }

  const normalizeSurname = (value) =>
    String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[ая]$/, '');

  function visiblePersons() {
    const filter = state.treeFilter;
    let persons = state.family.persons;
    if (filter.surname) {
      // «Смирнов» и «Смирнова» — одна фамилия
      const target = normalizeSurname(filter.surname);
      persons = persons.filter((p) => normalizeSurname(p.last) === target);
    }
    if (filter.branchId) {
      const ids = branchIds(filter.branchId);
      persons = persons.filter((p) => ids.has(p.id));
    }
    const hidden = hiddenByCollapse();
    if (hidden.size) persons = persons.filter((p) => !hidden.has(p.id));
    if ((filter.mode && filter.mode !== 'all') || (filter.depth && filter.depth < 7)) {
      const view = I.treeFilterIds(state.family.persons, {
        mode: filter.mode || 'all',
        depth: filter.depth || 7,
        mainId: state.selfId
      });
      persons = persons.filter((p) => view.ids.has(p.id));
    }
    return persons;
  }

  function treeFilterActive() {
    const filter = state.treeFilter;
    return (
      !!filter.surname ||
      !!filter.branchId ||
      (filter.mode && filter.mode !== 'all') ||
      !!filter.depth && filter.depth < 7
    );
  }

  function updateTreeFilters() {
    const persons = state.family.persons;
    els.treeFilters.hidden = persons.length === 0;

    const surnames = I.topCounts(
      persons.map((p) => (p.last || '').trim()),
      50
    )
      .filter((item) => item.name)
      .map((item) => item.name);

    // одна фамилия в мужской и женской форме — один пункт списка
    const groups = new Map();
    for (const surname of surnames) {
      const key = normalizeSurname(surname);
      const group = groups.get(key) || { key: key, forms: [], count: 0 };
      group.forms.push(surname);
      groups.set(key, group);
    }
    for (const person of persons) {
      const group = groups.get(normalizeSurname(person.last));
      if (group) group.count += 1;
    }

    const currentKey = normalizeSurname(state.treeFilter.surname);
    if (state.treeFilter.surname && !groups.has(currentKey)) state.treeFilter.surname = '';

    els.treeSurname.innerHTML =
      '<option value="">Все фамилии</option>' +
      Array.from(groups.values())
        .sort((a, b) => b.count - a.count || a.forms[0].localeCompare(b.forms[0], 'ru'))
        .map((group) => {
          const label = group.forms.length > 1 ? group.forms.slice(0, 2).join(' / ') : group.forms[0];
          return (
            '<option value="' + attr(group.key) + '"' +
            (group.key === currentKey ? ' selected' : '') + '>' + attr(label) + ' (' + group.count + ')</option>'
          );
        })
        .join('');

    const branchPerson = state.treeFilter.branchId ? personById(state.treeFilter.branchId) : null;
    els.treeBranch.hidden = !state.selectedId && !branchPerson;
    els.treeBranch.classList.toggle('is-active', !!branchPerson);
    els.treeBranch.textContent = branchPerson ? 'Ветка: ' + nameOf(branchPerson) : 'Только ветка';

    const rootPerson = state.rootId ? personById(state.rootId) : null;
    if (state.rootId && !rootPerson) state.rootId = null;
    els.treeRootChip.hidden = !rootPerson;
    els.treeRootChip.textContent = rootPerson ? 'Древо от: ' + nameOf(rootPerson) + ' ✕' : 'От персоны';

    const active = treeFilterActive();
    els.treeReset.hidden = !active;
    if (els.btnTreeView) {
      const modeId = state.treeFilter.mode || 'all';
      const found = VIEW_MODES.find((mode) => mode.id === modeId);
      const depth = state.treeFilter.depth || 7;
      els.btnTreeView.classList.toggle('is-active', modeId !== 'all' || depth < 7);
      if (els.viewDepthBadge) els.viewDepthBadge.textContent = depth < 7 ? String(depth) : '7+';
      if (els.viewCountLabel) {
        els.viewCountLabel.textContent =
          (found && modeId !== 'all' ? found.title + ' · ' : '') +
          visiblePersons().length + ' ' + plural(visiblePersons().length, 'персона', 'персоны', 'персон');
      }
    }
    els.treeCount.textContent = active
      ? 'показано ' + visiblePersons().length + ' из ' + persons.length
      : '';
  }

  function renderTreeSwitcher() {
    if (state.mode !== 'remote') return;
    const options = state.trees.map(
      (t) => '<option value="' + attr(t.id) + '">' + attr(t.title) + '</option>'
    );
    options.push('<option value="__new">＋ Новое древо</option>');
    els.treeSelect.innerHTML = options.join('');
    if (state.treeId) els.treeSelect.value = state.treeId;
  }

  function renderAccount() {
    if (!state.user) return;
    const display = state.user.name || state.user.email;
    els.accountAvatar.textContent = initialsFromName(display);
    els.accountName.textContent = state.user.name || 'Без имени';
    els.accountEmail.textContent = state.user.email;
  }

  /* ── Карточка человека (панель) ──────────────────────────────── */

  function fact(label, value) {
    if (!value) return '';
    return '<dt>' + attr(label) + '</dt><dd>' + attr(value) + '</dd>';
  }

  function chipList(list) {
    if (!list.length) return '<span class="chip chip--muted">нет данных</span>';
    return list
      .map(
        (p) =>
          '<button type="button" class="chip" data-goto="' + attr(p.id) + '">' +
          attr(nameOf(p)) + '</button>'
      )
      .join('');
  }


  /* ── Восстановленные функции (карточка, пикер, вкладки, история) ── */

  let bioReady = false;

  function renderHistorySection() {
    if (state.mode !== 'remote') {
      return '<p class="view__hint">История версий хранится в облаке. В локальном режиме есть только Ctrl+Z в текущей сессии.</p>';
    }
    if (!state.history.length) {
      return '<p class="view__hint">История появится после первого сохранения изменений.</p>';
    }

    const versions = state.history
      .map((item) => {
        const author = item.authorId
          ? (state.members || []).find((member) => member.id === item.authorId)
          : null;
        const authorName = author ? author.name || author.email : item.authorId ? 'участник' : 'система';
        return (
          '<div class="hist-row">' +
            '<div class="hist-row__info">' +
              '<div class="hist-row__title">Версия ' + (item.version || '?') + '</div>' +
              '<div class="hist-row__sub">' + attr(authorName) + ' · ' +
              attr(String(item.createdAt || '').slice(0, 16).replace('T', ' ')) +
              ' · ' + (item.persons || 0) + ' чел.</div>' +
            '</div>' +
            (canEdit()
              ? '<button type="button" class="btn" data-restore="' + attr(item.id) + '">Вернуть</button>'
              : '') +
          '</div>'
        );
      })
      .join('');

    const trash = state.trash || [];
    const trashBlock = trash.length
      ? '<p class="view__subtitle">Удалённые люди</p>' +
        trash
          .map(
            (person) =>
              '<div class="hist-row">' +
                '<div class="hist-row__info">' +
                  '<div class="hist-row__title">' + attr(nameOf(person)) + '</div>' +
                  '<div class="hist-row__sub">' + attr(yearsOf(person) || '—') + '</div>' +
                '</div>' +
                (canEdit()
                  ? '<button type="button" class="btn" data-restore-person="' + attr(person.id) + '">Восстановить</button>'
                  : '') +
              '</div>'
          )
          .join('')
      : '<p class="view__hint">Удалённых людей не найдено.</p>';

    return (
      '<p class="view__hint">Каждое сохранение создаёт версию: можно откатить всё древо или вернуть одного человека.</p>' +
      '<p class="view__subtitle">Версии</p>' + versions +
      trashBlock
    );
  }

  async function restoreHistory(historyId) {
    if (!canEdit()) return;
    if (!window.confirm('Вернуть древо к этой версии? Текущее состояние сохранится в истории.')) return;
    try {
      await Api.restoreVersion(state.treeId, Number(historyId));
      await openTree(state.treeId);
      toast('Древо восстановлено');
    } catch (error) {
      toast(error.message);
    }
  }

  async function restoreTrashedPerson(personId) {
    if (!canEdit()) return;
    const person = (state.trash || []).find((item) => item.id === personId);
    if (!person) return;

    const existing = new Set(state.family.persons.map((p) => p.id));
    if (existing.has(person.id)) {
      toast('Такой человек уже есть в древе');
      return;
    }

    pushHistory();
    const copy = JSON.parse(JSON.stringify(person));
    copy.parents = (copy.parents || []).filter((id) => existing.has(id));
    copy.spouses = (copy.spouses || []).filter((id) => existing.has(id));
    state.family.persons.push(copy);
    save();
    render();
    toast('Человек возвращён в древо');
  }

  async function removeComment(commentId) {
    if (!window.confirm('Удалить комментарий?')) return;
    try {
      await Api.deleteComment(state.treeId, commentId);
      state.extrasLoaded = false;
      await loadExtras();
      toast('Комментарий удалён');
    } catch (error) {
      toast(error.message);
    }
  }

  async function sendComment(personId) {
    const input = document.getElementById('commentInput');
    if (!input) return;
    const body = input.value.trim();
    if (!body) return;
    try {
      await Api.saveComment(state.treeId, personId, body);
      input.value = '';
      state.extrasLoaded = false;
      await loadExtras();
      toast('Комментарий добавлен');
    } catch (error) {
      toast(error.message);
    }
  }

  async function loadExtras() {
    if (state.mode !== 'remote' || !state.treeId) return;
    try {
      const results = await Promise.all([
        Api.events(state.treeId).catch(() => []),
        Api.comments(state.treeId).catch(() => []),
        Api.history(state.treeId).catch(() => []),
        Api.historyLatest(state.treeId).catch(() => null)
      ]);
      state.events = results[0] || [];
      state.comments = results[1] || [];
      state.history = results[2] || [];

      const snapshot = results[3];
      const previous = Array.isArray(snapshot) ? snapshot : (snapshot && snapshot.persons) || [];
      const currentIds = new Set(state.family.persons.map((person) => person.id));
      state.trash = previous.filter((person) => person && person.id && !currentIds.has(person.id));
    } catch (e) {
      /* не критично */
    }
    state.extrasLoaded = true;
    if (state.selectedId) renderPanel();
    if (state.section !== 'tree') renderSection();
  }

  function renderEditorEvents(person) {
    if (!els.editorEvents) return;
    if (!person) {
      els.editorEvents.innerHTML = '<p class="editor__empty">Сначала сохраните человека</p>';
      return;
    }
    if (state.mode === 'remote' && !state.extrasLoaded) {
      els.editorEvents.innerHTML = '<p class="editor__empty">Загружаю события…</p>';
      loadExtras().then(() => renderEditorEvents(personById(person.id)));
      return;
    }
    const all = state.events.filter(
      (event) => event.personId === person.id || (event.mentions || []).indexOf(person.id) !== -1
    );
    if (!all.length) {
      els.editorEvents.innerHTML = '<p class="editor__empty">Событий пока нет — нажмите «Создать новое»</p>';
      return;
    }
    const rows = all
      .map((event) => {
        const people = [event.personId].concat(event.mentions || []).filter(Boolean);
        const mentionsHtml = people
          .map((id) => {
            const rel = personById(id);
            if (!rel) return '';
            return '<span class="event-mention"><b>' + attr(initialsOf(rel)) + '</b> ' + attr(nameOf(rel)) + '</span>';
          })
          .join('');
        const tagsHtml = (event.tags || []).map((tag) => '<span class="event-tag">#' + attr(tag) + '</span>').join(' ');
        return (
          '<tr>' +
            '<td>' + attr(event.date || '—') + '</td>' +
            '<td><b>' + attr(kindLabel(event.kind)) + '</b></td>' +
            '<td>' + attr(event.place || '—') + '</td>' +
            '<td>' + (mentionsHtml || '—') + '</td>' +
            '<td>' + (tagsHtml || '—') + '</td>' +
            '<td class="event-row-actions">' +
              (canEdit() && state.mode === 'remote'
                ? '<button type="button" class="icon-btn" data-editor-event-edit="' + attr(event.id) + '" title="Изменить">✎</button>' +
                  '<button type="button" class="icon-btn icon-btn--danger" data-editor-event-del="' + attr(event.id) + '" title="Удалить">×</button>'
                : '') +
            '</td>' +
          '</tr>'
        );
      })
      .join('');
    els.editorEvents.innerHTML =
      '<table class="events-table"><thead><tr>' +
        '<th>Дата</th><th>Событие</th><th>География события</th><th>Упоминания</th><th>Теги</th><th></th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function renderEditorStories(person) {
    if (!els.editorStories) return;
    if (!person) {
      els.editorStories.innerHTML = '<p class="editor__empty">Сначала сохраните человека</p>';
      return;
    }
    if (state.mode === 'remote' && !state.storiesLoaded) {
      els.editorStories.innerHTML = '<p class="editor__empty">Загружаю истории…</p>';
      loadStories().then(() => renderEditorStories(personById(person.id)));
      return;
    }
    const list = (state.stories || []).filter(
      (story) => story.personId === person.id || (story.personIds || []).indexOf(person.id) !== -1
    );
    els.editorStories.innerHTML = list.length
      ? list
          .map(
            (story) =>
              '<div class="editor__row">' +
                '<span class="editor__row-main">' + attr(story.title) + '</span>' +
                '<span class="editor__row-sub">' + attr(String(story.text || '').slice(0, 90)) + '</span>' +
              '</div>'
          )
          .join('')
      : '<p class="editor__empty">Историй пока нет</p>';
  }

  async function loadSources() {
    if (state.mode !== 'remote' || !state.treeId) {
      state.sources = [];
      return;
    }
    try {
      state.sources = await Api.sources(state.treeId);
    } catch (e) {
      state.sources = [];
    }
  }

  function renderEditorSources(person) {
    if (!els.editorSources) return;
    if (!person) {
      els.editorSources.innerHTML = '<p class="editor__empty">Сначала сохраните человека</p>';
      return;
    }
    if (!state.sourcesLoaded) {
      els.editorSources.innerHTML = '<p class="editor__empty">Загружаю источники…</p>';
      loadSources().then(() => {
        state.sourcesLoaded = true;
        renderEditorSources(personById(person.id));
      });
      return;
    }
    const list = (state.sources || []).filter((source) => source.personId === person.id);
    els.editorSources.innerHTML = list.length
      ? list
          .map(
            (source) =>
              '<div class="editor__row">' +
                '<span class="editor__row-main">' +
                  (source.url
                    ? '<a href="' + attr(source.url) + '" target="_blank" rel="noopener">' + attr(source.title || source.url) + '</a>'
                    : attr(source.title || 'Источник')) +
                '</span>' +
                (source.note ? '<span class="editor__row-sub">' + attr(source.note) + '</span>' : '') +
                (canEdit() && state.mode === 'remote'
                  ? '<button type="button" class="icon-btn icon-btn--danger" data-source-del="' + attr(source.id) + '" title="Удалить">×</button>'
                  : '') +
              '</div>'
          )
          .join('')
      : '<p class="editor__empty">Источников пока нет — добавьте архив или документ</p>';
  }

  function initBioEditors() {
    if (!els.bioText || !els.form.elements.bio) return;
    const raw = String(els.form.elements.bio.value || '');
    const heading = /^#\s*(.+)\n/.exec(raw);
    if (els.bioTitle) els.bioTitle.value = heading ? heading[1].trim() : '';
    els.bioText.value = heading ? raw.slice(heading[0].length) : raw;
    updateBioCount();
    bioReady = true;
  }

  function syncBioField() {
    if (!bioReady || !els.bioText || !els.form.elements.bio) return;
    const heading = String((els.bioTitle && els.bioTitle.value) || '').trim();
    els.form.elements.bio.value = (heading ? '# ' + heading + '\n' : '') + els.bioText.value;
  }

  function openBio() {
    if (!canEdit()) return;
    setEditorTab('bio');
  }

  function updateBioCount() {
    if (els.bioCount) els.bioCount.textContent = els.bioText.value.length + ' / 5000';
  }

  function bioCommand(command) {
    const area = els.bioText;
    const start = area.selectionStart;
    const end = area.selectionEnd;
    const selected = area.value.slice(start, end);
    let next = area.value;
    let caret = end;

    if (command === 'bold' || command === 'italic') {
      const mark = command === 'bold' ? '**' : '_';
      const wrapped = mark + (selected || (command === 'bold' ? 'жирный текст' : 'курсив')) + mark;
      next = area.value.slice(0, start) + wrapped + area.value.slice(end);
      caret = start + wrapped.length;
    } else if (command === 'list') {
      const lineStart = next.lastIndexOf('\n', start - 1) + 1;
      const insert = '• ' + (selected || '');
      next = area.value.slice(0, lineStart) + insert + area.value.slice(lineStart);
      caret = lineStart + insert.length;
    } else if (command === 'para') {
      const insert = next.slice(0, end).endsWith('\n\n') || !next ? '' : '\n\n';
      next = area.value.slice(0, end) + insert + area.value.slice(end);
      caret = end + insert.length;
    }

    area.value = next;
    area.focus();
    area.setSelectionRange(caret, caret);
    updateBioCount();
  }

  function bioBlock(text) {
    const raw = String(text || '');
    const heading = /^#\s*(.+)\n/.exec(raw);
    const body = heading ? raw.slice(heading[0].length) : raw;
    return (
      '<p class="section-title">О человеке</p>' +
      (heading ? '<h4 class="bio__title">' + attr(heading[1].trim()) + '</h4>' : '') +
      '<p class="bio">' + bioHtml(body) + '</p>'
    );
  }

  function bioHtml(text) {
    return attr(text)
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/(^|[^_])_([^_]+)_/g, '$1<i>$2</i>');
  }

  function openKin(anchorId) {
    const anchor = personById(anchorId);
    if (!anchor) return;
    if (!canEdit()) {
      toast('Режим «Только просмотр»: добавление недоступно');
      return;
    }
    state.kinAnchorId = anchorId;
    state.kinTab = 'new';
    els.kinName.innerHTML = [anchor.last, anchor.first, anchor.middle]
      .map((part) => String(part || '').trim())
      .filter(Boolean)
      .map((part) => '<span>' + attr(part) + '</span>')
      .join('') || attr(nameOf(anchor));
    els.kinAvatar.textContent = initialsOf(anchor);
    els.kinAvatar.classList.toggle('kin__avatar--f', anchor.sex === 'f');
    els.kinSearch.hidden = true;
    els.kinList.innerHTML = '';
    els.kinQuery.value = '';
    els.kinChosen.hidden = true;
    state.kinPickedId = null;
    for (const key of ['father', 'mother']) {
      const button = els.kinModal.querySelector('[data-kin-rel="' + key + '"]');
      if (!button) continue;
      const sex = key === 'father' ? 'm' : 'f';
      const reason = parentBlockReason(anchor, sex);
      button.classList.toggle('kin__btn--muted', !!reason);
      button.disabled = !!reason;
      button.title = reason || '';
    }
    setKinTab('new');
    els.kinModal.hidden = false;
  }

  function closeKin() {
    els.kinModal.hidden = true;
    state.kinAnchorId = null;
  }

  function setKinTab(tab) {
    state.kinTab = tab;
    state.kinPickedId = null;
    for (const button of els.kinModal.querySelectorAll('[data-kin-tab]')) {
      button.classList.toggle('is-active', button.dataset.kinTab === tab);
    }
    els.kinSearch.hidden = tab !== 'existing';
    els.kinChosen.hidden = true;
    els.kinList.classList.remove('is-hidden');
    els.kinHint.textContent = 'Найдите человека в древе, затем укажите, кем он приходится.';
    els.kinQuery.value = '';
    els.kinQuery.placeholder = 'Поиск по имени, фамилии…';

    // на вкладке «из базы» родство выбирается после выбора человека
    const anchor = personById(state.kinAnchorId);
    for (const button of els.kinModal.querySelectorAll('[data-kin-rel]')) {
      button.classList.remove('kin__btn--chosen');
      const key = button.dataset.kinRel;
      if (key === 'none') continue;
      if (tab === 'existing') {
        button.disabled = true;
        button.classList.add('kin__btn--muted');
        continue;
      }
      const relation = KIN_RELATIONS[key];
      const reason = relation && relation.kind === 'parent' && anchor
        ? parentBlockReason(anchor, relation.sex)
        : '';
      button.disabled = !!reason;
      button.classList.toggle('kin__btn--muted', !!reason);
      button.title = reason || '';
    }
    if (tab === 'existing') renderKinList('');
  }

  function renderKinList(query) {
    const anchorId = state.kinAnchorId;
    const anchor = personById(anchorId);
    if (!anchor) return;
    const needle = String(query || '').trim().toLowerCase();
    const exclude = new Set([
      anchor.id,
      ...(anchor.parents || []),
      ...spouseIdsOf(anchor),
      ...childrenOf(anchor.id)
    ]);
    const list = state.family.persons
      .filter((person) => !exclude.has(person.id))
      .filter((person) => {
        if (!needle) return true;
        return [person.first, person.last, person.maiden, person.middle]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(needle);
      })
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ru'))
      .slice(0, 40);

    els.kinList.innerHTML = list.length
      ? list
          .map(
            (person) =>
              '<button type="button" class="kin__item" data-kin-pick="' + attr(person.id) + '">' +
              attr(initialsOf(person)) + ' — ' + attr(nameOf(person)) +
              (person.birth ? ' <span>' + attr(String(person.birth)) + '</span>' : '') +
              '</button>'
          )
          .join('')
      : '<p class="view__hint">Не нашлось подходящих людей</p>';
  }

  function pickKinPerson(personId) {
    const person = personById(personId);
    const anchor = personById(state.kinAnchorId);
    if (!person || !anchor) return;
    state.kinPickedId = personId;
    els.kinList.classList.add('is-hidden');
    els.kinChosen.hidden = false;
    els.kinChosenHint.textContent =
      'Кем ' + nameOf(person) + ' приходится для ' + nameOf(anchor) + '?';
    els.kinRoles.innerHTML = Object.keys(KIN_RELATIONS)
      .filter((key) => key !== 'none')
      .map((key) => {
        const relation = KIN_RELATIONS[key];
        const blocked = relation.kind === 'parent' && !!parentBlockReason(anchor, relation.sex);
        return (
          '<button type="button" class="kin__role" data-kin-link="' + key + '"' +
          (blocked ? ' disabled' : '') + '>' + relation.label + '</button>'
        );
      })
      .join('');
  }

  function linkExistingRelative(anchorId, relationKey, personId) {
    const anchor = personById(anchorId);
    const person = personById(personId);
    const relation = KIN_RELATIONS[relationKey];
    if (!anchor || !person || !relation) return;
    pushHistory();

    if (relation.kind === 'parent') {
      const reason = parentBlockReason(anchor, person.sex);
      if (reason) {
        toast(reason);
        return;
      }
      anchor.parents = unique((anchor.parents || []).concat([person.id]));
      const other = (anchor.parents || []).map(personById).filter(Boolean).find((item) => item.id !== person.id);
      if (other) {
        person.spouses = unique((person.spouses || []).concat([other.id]));
        other.spouses = unique((other.spouses || []).concat([person.id]));
      }
    } else if (relation.kind === 'child') {
      person.parents = unique((person.parents || []).concat(parentsForChild(anchor)));
    } else if (relation.kind === 'spouse') {
      person.spouses = unique((person.spouses || []).concat([anchor.id]));
      anchor.spouses = unique((anchor.spouses || []).concat([person.id]));
    } else if (relation.kind === 'sibling') {
      const shared = (anchor.parents || []).filter(Boolean);
      if (!shared.length) {
        toast('Сначала добавьте родителя — без него брат или сестра не свяжутся');
      }
      person.parents = unique((person.parents || []).concat(shared));
    }

    save();
    render();
    closeKin();
    openPerson(person.id);
    toast(nameOf(person) + ' связан(а) с ' + nameOf(anchor));
  }

  function parentsForChild(anchor) {
    const list = [anchor.id];
    const spouse = spouseIdsOf(anchor).map(personById).filter(Boolean)[0];
    if (spouse) list.push(spouse.id);
    return list;
  }

  function handleKinRelation(relationKey) {
    const anchorId = state.kinAnchorId;
    const anchor = personById(anchorId);
    if (!anchor) return;
    const relation = KIN_RELATIONS[relationKey];
    if (!relation) return;

    if (relation.kind === 'parent') {
      const reason = parentBlockReason(anchor, relation.sex);
      if (reason) {
        toast(reason + '. Третьего родителя можно добавить только как опекуна или приёмного.');
        return;
      }
    }

    if (state.kinTab === 'existing') {
      state.kinRelation = relationKey;
      for (const button of els.kinModal.querySelectorAll('[data-kin-rel]')) {
        button.classList.toggle('kin__btn--chosen', button.dataset.kinRel === relationKey);
      }
      els.kinQuery.placeholder = 'Кого добавить как ' + relation.label + '?';
      els.kinSearch.hidden = false;
      renderKinList(els.kinQuery.value);
      els.kinQuery.focus();
      return;
    }

    closeKin();
    if (relationKey === 'none') {
      openForm({ mode: 'create' });
      return;
    }
    openForm({ mode: 'create', kind: relation.kind, anchorId: anchor.id, sex: relation.sex });
  }

  function openViewPop(anchor) {
    const active = state.treeFilter.mode || 'all';
    const counts = treeFilterCounts();
    els.depthRange.value = String(Math.min(7, state.treeFilter.depth || 7));
    els.viewModes.innerHTML = VIEW_MODES.map((mode) => {
      const count = counts[mode.id] !== undefined ? counts[mode.id] : counts.all;
      return (
        '<button type="button" class="view-pop__mode' + (mode.id === active ? ' is-active' : '') +
        '" data-view-mode="' + mode.id + '">' +
        '<span><span class="view-pop__mode-title">' + mode.title + '</span>' +
        (mode.sub ? '<span class="view-pop__mode-sub">' + mode.sub + '</span>' : '') + '</span>' +
        '<span class="view-pop__mode-count">' + count + '</span>' +
        '</button>'
      );
    }).join('');

    els.viewPop.hidden = false;
    const box = anchor ? anchor.getBoundingClientRect() : null;
    const rect = els.viewPop.getBoundingClientRect();
    let left = box ? box.left : 20;
    let top = box ? box.bottom + 8 : 80;
    left = Math.max(8, Math.min(left, window.innerWidth - rect.width - 8));
    top = Math.max(8, Math.min(top, window.innerHeight - rect.height - 8));
    els.viewPop.style.left = Math.round(left) + 'px';
    els.viewPop.style.top = Math.round(top) + 'px';
  }

  function applyViewFilter() {
    state.treeFilter.mode = state.viewModeDraft || state.treeFilter.mode || 'all';
    state.treeFilter.depth = Number(els.depthRange.value) || 7;
    els.viewPop.hidden = true;
    render({ fit: true });
    updateTreeFilters();
    if (state.treeFilter.mode === 'direct' && !state.selfId) {
      toast('Чтобы увидеть прямых предков и потомков, отметьте себя: «Это я»');
      return;
    }
    toast(
      state.treeFilter.mode === 'all' && state.treeFilter.depth === 7
        ? 'Показаны все персоны'
        : 'Показано ' + visiblePersons().length + ' из ' + state.family.persons.length
    );
  }

  function openCardMenu(personId, anchor) {
    const person = personById(personId);
    if (!person) return;
    state.menuPersonId = personId;

    const can = canEdit();
    const items = [
      {
        act: 'invite',
        label: 'Пригласить на сайт',
        icon: '✈',
        show: state.mode === 'remote' && state.role === 'owner'
      },
      { act: 'delete', label: 'Удалить эту персону', icon: '🗑', show: can, danger: true },
      { act: 'main', label: 'Сделать главной персоной', icon: '⚓', show: can, tip: 'Родство будет считаться от него' },
      { act: 'branch', label: 'Перестроить древо от этой персоны', icon: '🌿' },
      { act: 'relations', label: 'Редактировать связи', icon: '✎', tip: 'Родители, супруги и дети — в карточке справа' }
    ].filter((item) => item.show !== false);

    els.cardMenu.innerHTML = items
      .map(
        (item) =>
          '<button type="button" role="menuitem" class="card-menu__item' +
          (item.danger ? ' card-menu__item--danger' : '') +
          '" data-menu-act="' + item.act + '"' +
          (item.tip ? ' data-tip="' + attr(item.tip) + '"' : '') + '>' +
          (item.icon ? '<span class="card-menu__icon">' + item.icon + '</span>' : '') +
          '<span>' + item.label + '</span></button>'
      )
      .join('');

    els.cardMenu.hidden = false;
    const rect = els.cardMenu.getBoundingClientRect();
    const box = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
    let left = box ? box.left : window.innerWidth / 2;
    let top = box ? box.bottom + 6 : window.innerHeight / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - rect.width - 8));
    top = Math.max(8, Math.min(top, window.innerHeight - rect.height - 8));
    els.cardMenu.style.left = Math.round(left) + 'px';
    els.cardMenu.style.top = Math.round(top) + 'px';
  }

  function closeCardMenu() {
    els.cardMenu.hidden = true;
    state.menuPersonId = null;
  }

  function runMenuAction(action) {
    const id = state.menuPersonId;
    closeCardMenu();
    if (!id) return;
    if (action === 'open') openPerson(id);
    else if (action === 'edit') openForm({ mode: 'edit', personId: id });
    else if (action === 'add-parent' || action === 'add-spouse' || action === 'add-child') {
      openForm({ mode: 'create', kind: action.replace('add-', ''), anchorId: id });
    } else if (action === 'main') {
      state.selfId = id;
      try {
        localStorage.setItem('drevo.self', id);
      } catch (e) {
        /* ignore */
      }
      render();
      toast('Главная персона: ' + nameOf(personById(id)));
    } else if (action === 'branch') {
      state.rootId = id;
      closePanel();
      render();
      focusPerson(id, Math.max(state.view.k, 0.8));
      toast('Древо перестроено от ' + nameOf(personById(id)));
    } else if (action === 'relations') {
      openRelations(id);
    } else if (action === 'nonrelatives') {
      state.checkFilter = 'no-family';
      openSection('check');
    } else if (action === 'design') {
      openSettings();
    } else if (action === 'invite') {
      openShare();
    } else if (action === 'history') {
      openSection('history');
    } else if (action === 'share') {
      shareCard(id);
    } else if (action === 'lock') {
      const person = personById(id);
      if (!person) return;
      Api.setPersonLocked(state.treeId, id, !person.locked)
        .then(() => {
          person.locked = !person.locked;
          save();
          render();
          toast(person.locked ? 'Персона заблокирована от правок' : 'Правки снова разрешены');
        })
        .catch((error) => toast(error.message));
    } else if (action === 'delete') {
      deletePerson(id);
    }
  }

  function treeFilterCounts() {
    const base = { mode: 'all', depth: 7, mainId: state.selfId };
    const all = I.treeFilterIds(state.family.persons, base).counts;
    return all;
  }

  const VIEW_MODES = [
    { id: 'all', title: 'Все персоны', sub: '' },
    { id: 'blood-partners', title: 'Только кровные', sub: 'со своими партнёрами' },
    { id: 'blood', title: 'Только кровные', sub: 'без партнёров' },
    { id: 'direct', title: 'Прямые предки и потомки', sub: 'со своими партнёрами' }
  ];

  const KIN_RELATIONS = {
    father: { kind: 'parent', sex: 'm', label: 'отец' },
    mother: { kind: 'parent', sex: 'f', label: 'мать' },
    brother: { kind: 'sibling', sex: 'm', label: 'брат' },
    sister: { kind: 'sibling', sex: 'f', label: 'сестра' },
    'partner-m': { kind: 'spouse', sex: 'm', label: 'партнёр' },
    'partner-f': { kind: 'spouse', sex: 'f', label: 'партнёр' },
    son: { kind: 'child', sex: 'm', label: 'сын' },
    daughter: { kind: 'child', sex: 'f', label: 'дочь' },
    none: { kind: null, sex: '', label: 'человек без связей' }
  };

  function renderPanel() {
    const p = personById(state.selectedId);
    if (!p) {
      closePanel();
      return;
    }
    const parents = (p.parents || []).map(personById).filter(Boolean);
    const spouses = spouseIdsOf(p).map(personById).filter(Boolean);
    const children = childrenOf(p.id);
    const siblings = siblingsOf(p);
    const kin = state.selfId ? I.kinshipTerms(state.family.persons, state.selfId) : new Map();
    const kinLabel = p.id === state.selfId ? 'это вы' : kin.get(p.id) || '';
    const hideDates = !canEdit() && state.hideLiving && I.isAlive(p);

    const personEvents = state.events.filter((event) => event.personId === p.id);
    const eventsBlock =
      (personEvents.length
        ? '<div class="events">' +
          personEvents
            .map(
              (event) =>
                '<div class="event">' +
                  '<span class="event__kind">' + attr(kindLabel(event.kind)) + '</span>' +
                  '<span class="event__text">' +
                    attr([event.date, event.place].filter(Boolean).join(' · ')) +
                    (event.note ? ' — ' + attr(event.note) : '') +
                  '</span>' +
                  (canEdit()
                    ? '<button type="button" class="icon-btn icon-btn--danger" data-event-del="' + attr(event.id) + '" title="Удалить">×</button>'
                    : '') +
                '</div>'
            )
            .join('') +
          '</div>'
        : '<p class="view__hint">Событий пока нет — брак, переезд, служба, учёба</p>') +
      (canEdit() && state.mode === 'remote'
        ? '<button type="button" class="btn btn--block" data-act="add-event">＋ Событие</button>'
        : '');

    const personComments = state.comments.filter((comment) => comment.personId === p.id);
    const commentsBlock =
      (personComments.length
        ? '<div class="comments">' +
          personComments
            .map(
              (comment) =>
                '<div class="comment">' +
                  '<p class="comment__body">' + attr(comment.body) + '</p>' +
                  '<div class="comment__meta">' + attr(String(comment.createdAt || '').slice(0, 10)) +
                    ((state.user && comment.authorId === state.user.id) || state.role === 'owner' || state.mode === 'local'
                      ? ' <button type="button" class="issue__link" data-comment-del="' + attr(comment.id) + '">удалить</button>'
                      : '') +
                  '</div>' +
                '</div>'
            )
            .join('') +
          '</div>'
        : '<p class="view__hint">Пока никто не комментировал</p>') +
      (state.mode === 'remote'
        ? '<div class="comment-add"><textarea id="commentInput" rows="2" maxlength="2000" placeholder="Написать комментарий…"></textarea>' +
          '<button type="button" class="btn btn--primary" data-act="comment-send">Отправить</button></div>'
        : '');

    const facts =
      fact('Рождение', hideDates ? 'скрыто' : [p.birth, p.birthPlace].filter(Boolean).join(' · ')) +
      fact('Проживание', p.residence) +
      fact('Смерть', hideDates ? 'скрыто' : [p.death, p.deathPlace].filter(Boolean).join(' · ')) +
      fact('Захоронение', p.burialPlace) +
      fact('Примечание', p.note) +
      fact('Возраст', hideDates ? 'скрыто' : ageOf(p)) +
      fact('Статус', I.lifeLabel(p));

    const actions = canEdit()
      ? '<div class="panel__actions">' +
          '<button type="button" class="btn btn--block" data-act="edit">Редактировать</button>' +
          '<button type="button" class="btn" data-act="add-parent">＋ Родителя</button>' +
          '<button type="button" class="btn" data-act="add-spouse">＋ Супруга</button>' +
          '<button type="button" class="btn" data-act="add-child">＋ Ребёнка</button>' +
          (state.mode === 'remote'
            ? '<button type="button" class="btn btn--block" data-act="share-person">Поделиться карточкой</button>'
            : '') +
          '<button type="button" class="btn btn--danger btn--block" data-act="delete">Удалить человека</button>' +
        '</div>'
      : '<p class="viewer-note">' +
        (state.mode === 'remote'
          ? 'Вам выдан доступ «Только просмотр»: можно листать древо и открывать карточки, но не менять их. Права выдаёт владелец древа.'
          : 'Режим «Только просмотр»: вы можете листать дерево и открывать карточки, но не можете добавлять или изменять людей.') +
        '</p>';

    const parentChips = parents.length
      ? parents
          .map((parent) => {
            const type = (p.parentTypes || {})[parent.id] || 'blood';
            const control = canEdit()
              ? '<select class="rel-type" data-parent-type="' + attr(parent.id) + '" aria-label="Тип родства">' +
                '<option value="blood"' + (type === 'blood' ? ' selected' : '') + '>кровный</option>' +
                '<option value="adoptive"' + (type === 'adoptive' ? ' selected' : '') + '>усыновление</option>' +
                '<option value="foster"' + (type === 'foster' ? ' selected' : '') + '>неродной</option>' +
                '</select>'
              : '<span class="rel-badge">' +
                (type === 'adoptive' ? 'усыновление' : type === 'foster' ? 'неродной' : 'кровный') +
                '</span>';
            return (
              '<span class="rel">' +
                '<button type="button" class="chip" data-goto="' + attr(parent.id) + '">' + attr(nameOf(parent)) + '</button>' +
                control +
              '</span>'
            );
          })
          .join('')
      : '<span class="chip chip--muted">нет данных</span>';

    const spouseChips = spouses.length
      ? spouses
          .map((spouse) => {
            const type = (p.spouseTypes || {})[spouse.id] || 'married';
            const control = canEdit()
              ? '<select class="rel-type" data-spouse-type="' + attr(spouse.id) + '" aria-label="Статус союза">' +
                '<option value="married"' + (type === 'married' ? ' selected' : '') + '>в браке</option>' +
                '<option value="divorced"' + (type === 'divorced' ? ' selected' : '') + '>развелись</option>' +
                '<option value="partners"' + (type === 'partners' ? ' selected' : '') + '>партнёры</option>' +
                '</select>'
              : '<span class="rel-badge">' +
                (type === 'divorced' ? 'развелись' : type === 'partners' ? 'партнёры' : 'в браке') +
                '</span>';
            return (
              '<span class="rel">' +
                '<button type="button" class="chip" data-goto="' + attr(spouse.id) + '">' + attr(nameOf(spouse)) + '</button>' +
                control +
              '</span>'
            );
          })
          .join('')
      : '<span class="chip chip--muted">нет данных</span>';

    els.panel.hidden = false;
    els.panelTitle.textContent = fullNameOf(p);
    els.panelBody.innerHTML =
      '<div class="person-head">' +
        '<div class="person-head__avatar' + (p.sex === 'f' ? ' person-head__avatar--f' : '') + '">' +
          attr(initialsOf(p)) +
        '</div>' +
        '<div>' +
          '<h3 class="person-head__name">' + attr(fullNameOf(p)) + '</h3>' +
          (p.maiden ? '<p class="person-head__maiden">дев. ' + attr(p.maiden) + '</p>' : '') +
          (kinLabel ? '<p class="person-head__kin">' + attr(kinLabel) + '</p>' : '') +
        '</div>' +
      '</div>' +
      (facts ? '<dl class="facts">' + facts + '</dl>' : '') +
      (p.bio ? bioBlock(p.bio) : '') +
      '<p class="section-title">Родители</p><div class="chips">' + parentChips + '</div>' +
      '<p class="section-title">Супруги</p><div class="chips">' + spouseChips + '</div>' +
      '<p class="section-title">Дети</p><div class="chips">' + chipList(children) + '</div>' +
      '<p class="section-title">Братья и сёстры</p><div class="chips">' + chipList(siblings) + '</div>' +
      '<p class="section-title">События</p>' + eventsBlock +
      '<p class="section-title">Комментарии</p>' + commentsBlock +
      (state.selfId !== p.id
        ? '<button type="button" class="link-btn panel__self" data-act="set-self">Это я — показывать родство от меня</button>'
        : '<p class="viewer-note">Вы отметили этого человека как себя — в карточках показывается, кем он приходится остальным.</p>') +
      actions;

    applySelectionStyles();
  }

  function closePanel() {
    els.panel.hidden = true;
    els.panelBody.innerHTML = '';
  }

  /** Открывает большую карточку человека (как на famiry): клик по карточке. */
  function openPerson(id) {
    const person = personById(id);
    if (!person) return;
    state.selectedId = id;
    closePanel();
    renderLinks();
    applySelectionStyles();
    updateTreeFilters();
    ensureVisible(id);
    openForm({ mode: canEdit() ? 'edit' : 'view', personId: id });
  }

  /** Подсветить человека на дереве, не открывая боковую панель. */
  function highlight(id) {
    state.selectedId = id;
    closePanel();
    renderLinks();
    applySelectionStyles();
    updateTreeFilters();
  }

  function select(id) {
    state.selectedId = id;
    if (!id) {
      closePanel();
      applySelectionStyles();
      renderLinks();
      return;
    }
    renderPanel();
    renderLinks();
    applySelectionStyles();
    updateTreeFilters();
    ensureVisible(id);
  }

  /* ── Вид: зум, панорама, анимация ────────────────────────────── */

  let animId = 0;

  function applyView() {
    const v = state.view;
    els.world.style.transform = 'translate(' + v.x + 'px, ' + v.y + 'px) scale(' + v.k + ')';
  }

  function animateView(target) {
    cancelAnimationFrame(animId);
    const start = { x: state.view.x, y: state.view.y, k: state.view.k };
    const t0 = performance.now();
    const duration = 280;
    const step = (t) => {
      const progress = Math.min(1, (t - t0) / duration);
      const e = 1 - Math.pow(1 - progress, 3);
      state.view.x = start.x + (target.x - start.x) * e;
      state.view.y = start.y + (target.y - start.y) * e;
      state.view.k = start.k + (target.k - start.k) * e;
      applyView();
      if (progress < 1) animId = requestAnimationFrame(step);
    };
    animId = requestAnimationFrame(step);
  }

  function fitView(animate) {
    const b = state.tree.bounds;
    const w = els.canvas.clientWidth;
    const h = els.canvas.clientHeight;
    const pad = 56;
    const k = clamp(Math.min((w - pad) / b.width, (h - pad) / b.height), MIN_SCALE, 1);
    const target = { k: k, x: (w - b.width * k) / 2, y: (h - b.height * k) / 2 };
    if (animate === false) {
      state.view = target;
      applyView();
    } else {
      animateView(target);
    }
  }

  function focusPerson(id, scale) {
    const node = nodeOf(id);
    if (!node) return;
    const w = els.canvas.clientWidth;
    const h = els.canvas.clientHeight;
    const k = clamp(scale || Math.max(state.view.k, 0.9), MIN_SCALE, MAX_SCALE);
    animateView({
      k: k,
      x: w / 2 - (node.x + node.w / 2) * k,
      y: h / 2 - (node.y + node.h / 2) * k
    });
  }

  function ensureVisible(id) {
    const node = nodeOf(id);
    if (!node) return;
    const v = state.view;
    const sx = v.x + (node.x + node.w / 2) * v.k;
    const sy = v.y + (node.y + node.h / 2) * v.k;
    const w = els.canvas.clientWidth;
    const h = els.canvas.clientHeight;
    const margin = 90;
    if (sx < margin || sx > w - margin || sy < margin || sy > h - margin) {
      animateView({
        k: v.k,
        x: w / 2 - (node.x + node.w / 2) * v.k,
        y: h / 2 - (node.y + node.h / 2) * v.k
      });
    }
  }

  function zoomAt(factor, originX, originY) {
    const v = state.view;
    const w = els.canvas.clientWidth;
    const h = els.canvas.clientHeight;
    const mx = originX == null ? w / 2 : originX;
    const my = originY == null ? h / 2 : originY;
    const k = clamp(v.k * factor, MIN_SCALE, MAX_SCALE);
    const ratio = k / v.k;
    v.x = mx - (mx - v.x) * ratio;
    v.y = my - (my - v.y) * ratio;
    v.k = k;
    applyView();
  }

  /* ── Создание и редактирование ───────────────────────────────── */

  const KIND_TITLES = {
    parent: 'Новый родитель',
    child: 'Новый ребёнок',
    sibling: 'Новый брат или сестра',
    spouse: 'Новый супруг(а)'
  };

  function openForm(context) {
    if (context.mode === 'edit' && context.personId) {
      const target = personById(context.personId);
      if (target && target.locked && state.role !== 'owner') {
        toast('Персона заблокирована владельцем — можно только смотреть');
        context = { mode: 'view', personId: context.personId };
      }
    }
    if (!canEdit() && context.mode !== 'view') {
      toast('Режим «Только просмотр»: изменения недоступны');
      return;
    }
    state.ctx = context;
    els.formError.hidden = true;
    els.form.reset();
    bioReady = false;
    els.form.classList.remove('is-readonly');
    for (const element of Array.from(els.form.elements)) element.disabled = false;
    if (els.btnFormEdit) els.btnFormEdit.hidden = true;
    if (els.btnFormSubmit) els.btnFormSubmit.hidden = false;
    if (els.editorBioJump) els.editorBioJump.hidden = false;
    els.btnCancel.textContent = 'Отмена';

    if (context.mode === 'edit' || context.mode === 'view') {
      const p = personById(context.personId);
      if (!p) return;
      els.dialogTitle.textContent = nameOf(p);
      els.linkHint.textContent = '';
      ['first', 'middle', 'last', 'maiden', 'birthPlace', 'residence', 'deathPlace', 'burialPlace', 'note', 'bio'].forEach((key) => {
        els.form.elements[key].value = p[key] || '';
      });
      const birth = I.splitPrecision(p.birth);
      const death = I.splitPrecision(p.death);
      els.form.elements.birth.value = birth.text;
      els.form.elements.birthPrecision.value = birth.precision;
      if (els.form.elements.birth2) els.form.elements.birth2.value = birth.text2 || '';
      els.form.elements.death.value = death.text;
      els.form.elements.deathPrecision.value = death.precision;
      if (els.form.elements.death2) els.form.elements.death2.value = death.text2 || '';
      syncDateFields();
      els.form.elements.alive.checked = I.isAlive(p);
      if (els.form.elements.life) els.form.elements.life.value = I.lifeStatus(p);
      syncAliveFields();
      els.form.elements.sex.value = p.sex === 'f' ? 'f' : p.sex === 'u' ? 'u' : 'm';
    } else {
      const anchor = context.anchorId ? personById(context.anchorId) : null;
      els.dialogTitle.textContent = KIND_TITLES[context.kind] || 'Новый человек';
      els.form.elements.sex.value = context.sex === 'f' ? 'f' : 'm';
      els.form.elements.birthPrecision.value = 'exact';
      els.form.elements.deathPrecision.value = 'exact';
      els.form.elements.alive.checked = true;
      if (els.form.elements.life) els.form.elements.life.value = 'alive';
      syncAliveFields();
      if (anchor) {
        els.linkHint.textContent = hintFor(context.kind, anchor);
        if (context.kind === 'child') els.form.elements.last.value = anchor.last || '';
      } else {
        els.linkHint.textContent = 'Человек будет добавлен в дерево отдельной веткой.';
      }
    }

    if (context.mode === 'view') {
      syncAliveFields();
      for (const element of Array.from(els.form.elements)) {
        if (element.type === 'submit' || element.type === 'button') continue;
        element.disabled = true;
      }
      els.form.classList.add('is-readonly');
      if (els.btnFormSubmit) els.btnFormSubmit.hidden = true;
      if (els.btnFormEdit) els.btnFormEdit.hidden = !canEdit();
      if (els.editorBioJump) els.editorBioJump.hidden = !canEdit();
      els.btnCancel.textContent = 'Закрыть';
      els.dialogTitle.textContent = nameOf(personById(context.personId)) + (els.editorAge.textContent ? '' : '');
    }

    els.modal.hidden = false;
    syncDateFields();
    setEditorTab('main');
    renderEditorSide(
      context.mode === 'edit' || context.mode === 'view'
        ? personById(context.personId)
        : personById(context.anchorId)
    );
    initBioEditors();
    updateEditorProgress();
    const sidePerson = context.mode === 'edit' || context.mode === 'view' ? personById(context.personId) : personById(context.anchorId);
    renderEditorEvents(sidePerson);
    renderEditorStories(sidePerson);
    renderEditorSources(sidePerson);
    requestAnimationFrame(() => els.form.elements.first.focus());
  }

  /* ── Большое окно персоны: вкладки, прогресс, боковые карточки ── */

  function setEditorTab(tab) {
    for (const button of els.modal.querySelectorAll('[data-editor-tab]')) {
      button.classList.toggle('is-active', button.dataset.editorTab === tab);
    }
    for (const pane of els.modal.querySelectorAll('[data-editor-pane]')) {
      pane.hidden = pane.dataset.editorPane !== tab;
    }
    if (tab === 'bio') {
      initBioEditors();
      setTimeout(() => els.bioText && els.bioText.focus(), 50);
    }
  }

  const PROGRESS_FIELDS = ['first', 'last', 'middle', 'sex', 'birth', 'birthPlace', 'residence', 'note', 'bio'];

  function updateEditorProgress() {
    if (!els.form || !els.editorProgressValue) return;
    const form = els.form;
    let filled = 0;
    for (const key of PROGRESS_FIELDS) {
      const element = form.elements[key];
      const value = element ? String(element.value || '').trim() : '';
      if (value && !(key === 'sex' && value === 'u')) filled += 1;
    }
    if (!form.elements.alive.checked) {
      if (String(form.elements.death.value || '').trim()) filled += 1;
      if (String(form.elements.deathPlace.value || '').trim()) filled += 1;
    }
    const total = PROGRESS_FIELDS.length + 2;
    const percent = Math.round((filled / total) * 100);
    els.editorProgressValue.textContent = percent + '%';
    if (els.editorProgressBar) els.editorProgressBar.style.width = percent + '%';
  }


  /** Убирает связь между текущей персоной и указанной. */
  function unlinkRelation(kind, personId) {
    const person = state.ctx && state.ctx.personId ? personById(state.ctx.personId) : null;
    const other = personById(personId);
    if (!person || !other) return;
    pushHistory();
    if (kind === 'parent') {
      person.parents = (person.parents || []).filter((id) => id !== personId);
      if (person.parentTypes) delete person.parentTypes[personId];
    } else if (kind === 'child') {
      other.parents = (other.parents || []).filter((id) => id !== person.id);
      if (other.parentTypes) delete other.parentTypes[person.id];
    } else if (kind === 'spouse') {
      person.spouses = (person.spouses || []).filter((id) => id !== personId);
      other.spouses = (other.spouses || []).filter((id) => id !== person.id);
    }
    save();
    render();
    renderEditorSide(person);
    toast('Связь удалена');
  }

  function renderEditorSide(person) {
    if (!els.editorParents || !els.editorFamily) return;
    const parents = person ? (person.parents || []).map(personById).filter(Boolean) : [];
    const spouses = person ? spouseIdsOf(person).map(personById).filter(Boolean) : [];
    const children = person ? childrenOf(person.id) : [];

    const chip = (item, relation) =>
      '<span class="editor__chip-wrap">' +
      '<button type="button" class="editor__chip' +
      (item.sex === 'f' ? ' editor__chip--f' : '') +
      '" data-editor-person="' + attr(item.id) + '" data-tip="Открыть карточку">' +
      '<span class="editor__chip-avatar">' + attr(I.initials ? I.initials(item) : '') + '</span>' +
      '<span>' + attr(nameOf(item)) + '</span>' +
      '</button>' +
      (canEdit() && relation
        ? '<button type="button" class="editor__chip-del" data-editor-unlink="' + relation + ':' + attr(item.id) +
          '" title="Убрать связь">×</button>'
        : '') +
      '</span>';

    els.editorParents.innerHTML =
      parents.map((item) => chip(item, 'parent')).join('') || '<p class="editor__empty">нет данных</p>';
    els.editorFamily.innerHTML =
      spouses.map((item) => chip(item, 'spouse')).concat(children.map((item) => chip(item, 'child'))).join('') ||
      '<p class="editor__empty">нет данных</p>';

    const photo = person ? initialsOf(person) : '👤';
    if (els.editorInitials) els.editorInitials.textContent = photo;
    const kinChip = document.getElementById('editorKin');
    if (kinChip) {
      const relation = person && state.selfId && person.id !== state.selfId
        ? ((I.kinshipTerms(state.family.persons, state.selfId) || new Map()).get(person.id) || '')
        : person && person.id === state.selfId ? 'это вы' : '';
      kinChip.hidden = !relation;
      kinChip.textContent = relation;
    }
    const years = person ? I.ageNow(person) : null;
    els.editorAge.hidden = !years;
    els.editorAge.textContent = years ? years + ' ' + plural(years, 'год', 'года', 'лет') : '';
  }


  function hintFor(kind, anchor) {
    const name = nameOf(anchor);
    const spouse = spouseIdsOf(anchor).map(personById).filter(Boolean)[0];
    if (kind === 'parent') return 'Будет добавлен(а) как родитель: ' + name + '.';
    if (kind === 'child') {
      return spouse ? 'Родители: ' + name + ' и ' + nameOf(spouse) + '.' : 'Родитель: ' + name + '.';
    }
    if (kind === 'sibling') {
      const shared = (anchor.parents || []).length;
      return shared
        ? 'Будет добавлен(а) как брат или сестра: ' + name + '.'
        : 'Брат или сестра: ' + name + ' — сначала добавьте общего родителя.';
    }
    if (kind === 'spouse') return 'Супруг(а): ' + name + '.';
    return '';
  }

  function syncLife() {
    const life = els.form.elements.life;
    if (!life) return;
    els.form.elements.alive.checked = life.value !== 'dead';
    syncAliveFields();
  }

  function syncAliveFields() {
    const alive = els.form.elements.alive.checked;
    els.form.elements.death.disabled = alive;
    els.form.elements.deathPrecision.disabled = alive;
    if (els.form.elements.death2) els.form.elements.death2.disabled = alive;
    if (alive) {
      els.form.elements.death.value = '';
      els.form.elements.deathPrecision.value = 'exact';
    }
    syncDateFields();
  }

  /** Показывает вторую дату для «между … и …», подсказывает формат для «произвольной». */
  function syncDateFields() {
    for (const key of ['birth', 'death']) {
      const select = els.form.elements[key + 'Precision'];
      const input = els.form.elements[key];
      const second = els.form.elements[key + '2'];
      if (!select || !input) continue;
      const mode = select.value;
      if (second) {
        second.hidden = mode !== 'between';
        if (mode !== 'between') second.value = mode === 'between' ? second.value : '';
      }
      input.placeholder = mode === 'free' ? 'любой текст, например: весна 1942' : '12.03.1901';
      input.maxLength = mode === 'free' || mode === 'between' ? 60 : 60;
    }
  }

  function closeForm() {
    els.modal.hidden = true;
    state.ctx = null;
  }


  /** Проверяет формат даты: 12.03.1901, 03.1901, 1901 или «между … и …». */
  function dateProblem(text, precision, label) {
    const value = String(text || '').trim();
    if (!value) return null;
    if (precision === 'free') return null;
    const single = (raw) => {
      const part = String(raw || '').trim();
      if (!part) return null;
      const ok = /^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{3,4})$/.test(part) ||
        /^(\d{1,2})[.\-/](\d{3,4})$/.test(part) ||
        /^\d{3,4}$/.test(part);
      if (!ok) return label + ': укажите дату как 12.03.1901, 03.1901 или 1901';
      const years = part.match(/\d{3,4}/g) || [];
      const year = Number(years[years.length - 1]);
      if (!year || year < 1000 || year > 2100) return label + ': год должен быть между 1000 и 2100';
      return null;
    };
    if (precision === 'between') return single(value);
    return single(value);
  }

  function validatePerson(form, data) {
    if (!data.first) return { field: 'first', message: 'Укажите хотя бы имя.' };
    if (data.first.length < 2) return { field: 'first', message: 'Имя слишком короткое — минимум 2 символа.' };
    if (data.first.length > 120) return { field: 'first', message: 'Имя длиннее 120 символов.' };

    const birthProblem = dateProblem(form.elements.birth.value, form.elements.birthPrecision.value, 'Дата рождения');
    if (birthProblem) return { field: 'birth', message: birthProblem };
    const deathProblem = form.elements.alive.checked
      ? null
      : dateProblem(form.elements.death.value, form.elements.deathPrecision.value, 'Дата смерти');
    if (deathProblem) return { field: 'death', message: deathProblem };

    const birth = I.parseDate(data.birth);
    const death = I.parseDate(data.death);
    if (birth.year && death.year && death.year < birth.year) {
      return { field: 'death', message: 'Дата смерти раньше даты рождения — проверьте годы.' };
    }
    if (birth.year && birth.year > 2100) return { field: 'birth', message: 'Год рождения из будущего.' };
    return null;
  }

  function showFormError(problem) {
    els.formError.textContent = problem.message;
    els.formError.hidden = false;
    const element = els.form.elements[problem.field];
    if (element) {
      element.setAttribute('aria-invalid', 'true');
      setEditorTab(element.closest('[data-editor-pane="person"]') ? 'person' : 'main');
      element.focus();
    }
  }


  /** Кровные родители (опекуны и приёмные не считаются). */
  function bloodParentPersons(person) {
    const types = (person && person.parentTypes) || {};
    return ((person && person.parents) || [])
      .filter((id) => {
        const type = types[id];
        return type !== 'adoptive' && type !== 'foster';
      })
      .map(personById)
      .filter(Boolean);
  }

  /** Причина запрета добавить кровного родителя пола sex ('m' | 'f' | ''). Пусто — можно. */
  function parentBlockReason(person, sex) {
    const list = bloodParentPersons(person);
    if (list.length >= 2) return 'У этого человека уже есть оба кровных родителя';
    if ((sex === 'm' || sex === 'f') && list.some((item) => item.sex === sex)) {
      return (sex === 'm' ? 'Отец' : 'Мать') + ' уже указан' + (sex === 'f' ? 'а' : '') +
        ' — можно добавить только опекуна или приёмного родителя';
    }
    return '';
  }

  /** Опекун или приёмный родитель не занимает место кровного. */
  function bloodParentsOf(person) {
    const types = (person && person.parentTypes) || {};
    return ((person && person.parents) || []).filter((id) => {
      const type = types[id];
      return type !== 'adoptive' && type !== 'foster';
    });
  }

  function onFormSubmit(event) {
    event.preventDefault();
    if (!canEdit()) {
      closeForm();
      toast('Режим «Только просмотр»: изменения недоступны');
      return;
    }
    const form = els.form;
    const first = form.elements.first.value.trim();
    els.formError.hidden = true;
    for (const element of Array.from(form.elements)) element.removeAttribute('aria-invalid');

    const data = {
      first: first,
      middle: form.elements.middle ? form.elements.middle.value.trim() : '',
      last: form.elements.last.value.trim(),
      maiden: form.elements.maiden.value.trim(),
      sex: form.elements.sex.value === 'f' ? 'f' : form.elements.sex.value === 'u' ? 'u' : 'm',
      birth: I.joinPrecision(
        form.elements.birth.value,
        form.elements.birthPrecision.value,
        form.elements.birth2 ? form.elements.birth2.value : ''
      ),
      lifeStatus: form.elements.life ? form.elements.life.value : '',
      birthPlace: form.elements.birthPlace.value.trim(),
      residence: form.elements.residence ? form.elements.residence.value.trim() : '',
      death: form.elements.alive.checked
        ? ''
        : I.joinPrecision(
            form.elements.death.value,
            form.elements.deathPrecision.value,
            form.elements.death2 ? form.elements.death2.value : ''
          ),
      deathPlace: form.elements.alive.checked ? '' : form.elements.deathPlace.value.trim(),
      burialPlace: form.elements.burialPlace ? form.elements.burialPlace.value.trim() : '',
      note: form.elements.note ? form.elements.note.value.trim().slice(0, 140) : '',
      bio: form.elements.bio.value.trim()
    };

    syncBioField();
    data.bio = String(form.elements.bio.value || '').trim();
    const problem = validatePerson(form, data);
    if (problem) {
      showFormError(problem);
      return;
    }

    if (state.ctx && state.ctx.mode === 'create' && state.ctx.kind === 'parent' && state.ctx.anchorId) {
      const anchor = personById(state.ctx.anchorId);
      const reason = anchor ? parentBlockReason(anchor, data.sex) : '';
      if (reason) {
        showFormError({ field: 'sex', message: reason });
        return;
      }
    }

    if (state.moderate && state.mode === 'remote' && state.role !== 'owner') {
      const ctx = state.ctx || {};
      const personId = ctx.personId || 'new-' + Date.now();
      Api.submitPending(state.treeId, personId, ctx.mode === 'edit' ? 'update' : 'create', data)
        .then(() => {
          toast('Правка отправлена владельцу на подтверждение');
          closeForm();
          openTree(state.treeId);
        })
        .catch((error) => {
          showFormError({ field: 'first', message: error.message });
        });
      return;
    }

    pushHistory();

    if (state.ctx && state.ctx.mode === 'edit') {
      const person = personById(state.ctx.personId);
      if (person) {
        Object.assign(person, data);
        save();
        render();
        highlight(person.id);
        toast('Данные сохранены');
      }
      closeForm();
      return;
    }

    const person = Object.assign(
      {
        id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        parents: [],
        spouses: []
      },
      data
    );
    state.family.persons.push(person);

    const createdKind = state.ctx && state.ctx.kind;
    const createdAnchor = state.ctx && state.ctx.anchorId;
    if (createdKind && createdAnchor) {
      linkNewPerson(person, createdKind, createdAnchor);
    }

    save();
    render();
    closeForm();
    highlight(person.id);
    toast(nameOf(person) + ' добавлен(а) в дерево');

    // брат или сестра без общих родителей: просим добавить родителя, потом свяжем
    if (createdKind === 'sibling' && !(person.parents || []).length && createdAnchor) {
      state.pendingSibling = person.id;
      toast('Теперь добавьте общего родителя — брат или сестра свяжутся автоматически');
      setTimeout(() => {
        openForm({ mode: 'create', kind: 'parent', anchorId: createdAnchor });
      }, 600);
    }
  }

  function linkNewPerson(person, kind, anchorId) {
    const anchor = personById(anchorId);
    if (!anchor) return;

    if (kind === 'parent') {
      anchor.parents = unique((anchor.parents || []).concat([person.id]));
      const parents = (anchor.parents || []).map(personById).filter(Boolean);
      if (parents.length === 2) {
        const [a, b] = parents;
        a.spouses = unique((a.spouses || []).concat([b.id]));
        b.spouses = unique((b.spouses || []).concat([a.id]));
      }
      // брат или сестра ждал общего родителя — связываем
      if (state.pendingSibling) {
        const sibling = personById(state.pendingSibling);
        if (sibling) {
          sibling.parents = unique((sibling.parents || []).concat(anchor.parents.filter((id) => id !== sibling.id)));
        }
        state.pendingSibling = null;
      }
    } else if (kind === 'child') {
      const parentsList = [anchor.id];
      const spouse = spouseIdsOf(anchor).map(personById).filter(Boolean)[0];
      if (spouse) parentsList.push(spouse.id);
      person.parents = unique((person.parents || []).concat(parentsList));
    } else if (kind === 'spouse') {
      person.spouses = unique((person.spouses || []).concat([anchor.id]));
      anchor.spouses = unique((anchor.spouses || []).concat([person.id]));
    } else if (kind === 'sibling') {
      const shared = (anchor.parents || []).filter(Boolean);
      person.parents = unique((person.parents || []).concat(shared));
    }
  }

  function deletePerson(id) {
    if (!canEdit()) {
      toast('Режим «Только просмотр»: изменения недоступны');
      return;
    }
    const person = personById(id);
    if (!person) return;
    const children = childrenOf(id);

    let question = 'Удалить «' + nameOf(person) + '» из дерева?';
    if (children.length) {
      question +=
        '\n\nУ него(неё) ' + children.length + ' ' +
        plural(children.length, 'ребёнок', 'ребёнка', 'детей') +
        ' — связи с ними будут удалены, сами люди останутся.';
    }
    if (!window.confirm(question)) return;

    pushHistory();
    state.family.persons = state.family.persons.filter((p) => p.id !== id);
    for (const other of state.family.persons) {
      other.parents = (other.parents || []).filter((pid) => pid !== id);
      other.spouses = (other.spouses || []).filter(
        (sid) => (typeof sid === 'string' ? sid : sid && sid.id) !== id
      );
    }
    state.selectedId = null;
    closePanel();
    save();
    render();
    toast('Человек удалён. Ctrl+Z — отменить');
  }

  /* ── Поиск ───────────────────────────────────────────────────── */


  /** Поиск людей в других деревьях пользователя. */
  async function searchOtherTrees(term) {
    if (state.mode !== 'remote' || !state.trees || state.trees.length < 2) return;
    let found = [];
    try {
      found = await Api.searchAll(term);
    } catch (e) {
      return;
    }
    const mine = (state.members || []).length ? null : null;
    const list = found.filter((item) => item.treeId !== state.treeId).slice(0, 6);
    if (!list.length) return;
    const block =
      '<p class="search__group">В других деревьях</p>' +
      list
        .map(
          (item) =>
            '<button type="button" class="search__item" data-other-tree="' + attr(item.treeId) +
            '" data-other-person="' + attr(item.personId) + '">' +
            '<span>' + attr([item.last, item.first, item.middle].filter(Boolean).join(' ')) + '</span>' +
            '<em>' + attr(item.treeTitle) + '</em>' +
            '</button>'
        )
        .join('');
    els.searchResults.innerHTML += block;
    els.searchResults.hidden = false;
  }

  async function goToOtherTree(treeId, personId) {
    hideSearch();
    await openTree(treeId);
    if (personById(personId)) {
      select(personId);
      focusPerson(personId, Math.max(state.view.k, 0.95));
      openPerson(personId);
    }
  }

  function runSearch(query) {
    const q = query.trim().toLowerCase();
    if (!q) {
      hideSearch();
      return;
    }
    const words = q.split(/\s+/);
    const matches = state.family.persons.filter((p) => {
      const haystack = [p.first, p.last, p.maiden, p.birth, p.death, p.birthPlace, p.residence, p.deathPlace, p.burialPlace, p.note, p.bio]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return words.every((w) => haystack.indexOf(w) !== -1);
    });

    if (!matches.length) {
      els.searchResults.innerHTML = '<p class="search__empty">Никого не найдено</p>';
      els.searchResults.hidden = false;
      searchOtherTrees(q);
      return;
    }

    els.searchResults.innerHTML = matches
      .slice(0, 8)
      .map(
        (p) =>
          '<button type="button" class="search__item" data-goto="' + attr(p.id) + '">' +
            '<span>' + attr(nameOf(p)) + '</span>' +
            '<span>' + attr(yearsOf(p)) + '</span>' +
          '</button>'
      )
      .join('');
    els.searchResults.hidden = false;
    els.searchResults.dataset.first = matches[0].id;
  }

  function hideSearch() {
    els.searchResults.hidden = true;
    els.searchResults.innerHTML = '';
  }

  function goTo(id) {
    if (!personById(id)) return;
    openPerson(id);
    focusPerson(id, Math.max(state.view.k, 0.95));
    hideSearch();
    els.search.value = '';
  }

  /* ── Разделы: люди, статистика, календарь, проверка, деревья ── */

  const SECTION_TITLES = {
    tree: 'Древо',
    people: 'Люди',
    stats: 'Статистика',
    calendar: 'Календарь',
    places: 'Места',
    stories: 'Истории',
    timeline: 'Хронология',
    check: 'Проверка древа',
    history: 'История изменений',
    trees: 'Мои деревья',
    pending: 'Правки на подтверждение'
  };

  const PEOPLE_FILTERS = [
    { id: 'all', label: 'Все' },
    { id: 'alive', label: 'Живые' },
    { id: 'dead', label: 'Умершие' },
    { id: 'nodates', label: 'Без дат' }
  ];

  const PEOPLE_SORTS = [
    ['name', 'По алфавиту'],
    ['birth', 'По году рождения'],
    ['birth-desc', 'Сначала новые'],
    ['generation', 'По поколениям'],
    ['children', 'По числу детей']
  ];

  function openSection(name) {
    const section = SECTION_TITLES[name] ? name : 'tree';
    state.section = section;
    const isTree = section === 'tree';
    els.canvas.hidden = !isTree;
    els.viewPanel.hidden = isTree;
    const pendingBtn = els.rail.querySelector('[data-view="pending"]');
    if (pendingBtn) pendingBtn.hidden = !(state.mode === 'remote' && state.role === 'owner');
    for (const button of els.rail.querySelectorAll('[data-view]')) {
      button.classList.toggle('is-active', button.dataset.view === section);
    }
    if (isTree) {
      fitView(false);
      return;
    }
    els.viewTitle.textContent = SECTION_TITLES[section];
    els.viewBody.scrollTop = 0;
    renderSection();
  }

  function renderSection() {
    if (state.section === 'tree') return;
    const active = document.activeElement;
    const restoreSearch = active && active.id === 'peopleSearch';
    const caret = restoreSearch ? active.selectionStart : 0;

    let html = '';
    if (state.section === 'people') html = renderPeopleSection();
    else if (state.section === 'stats') html = renderStatsSection();
    else if (state.section === 'calendar') html = renderCalendarSection();
    else if (state.section === 'places') html = renderPlacesSection();
    else if (state.section === 'stories') html = renderStoriesSection();
    else if (state.section === 'timeline') html = renderTimelineSection();
    else if (state.section === 'pending') html = renderPendingSection();
    else if (state.section === 'history') html = renderHistorySection();
    else if (state.section === 'check') html = renderCheckSection();
    else if (state.section === 'trees') html = renderTreesSection();

    els.viewBody.innerHTML = html;

    if (restoreSearch) {
      const input = document.getElementById('peopleSearch');
      if (input) {
        input.focus();
        try {
          input.setSelectionRange(caret, caret);
        } catch (e) {
          /* ignore */
        }
      }
    }
  }

  function renderPeopleSection() {
    const persons = state.family.persons;
    const rows = I.filterPeople(persons, state.people);
    const hideDates = !canEdit() && state.hideLiving;

    const filters = PEOPLE_FILTERS.map(
      (filter) =>
        '<button type="button" class="chip' + (state.people.filter === filter.id ? ' is-active' : '') +
        '" data-filter="' + filter.id + '">' + filter.label + '</button>'
    ).join('');

    const sorts = PEOPLE_SORTS.map(
      (pair) =>
        '<option value="' + pair[0] + '"' + (state.people.sort === pair[0] ? ' selected' : '') + '>' +
        pair[1] + '</option>'
    ).join('');

    const list = rows.length
      ? rows
          .map((row) => {
            const p = row.person;
            return (
              '<button type="button" class="table__row' +
              (p.sex === 'f' ? ' table__row--f' : p.sex === 'u' ? ' table__row--u' : '') +
              '" data-person="' + attr(p.id) + '">' +
                '<span class="table__avatar">' + attr(I.initials(p)) + '</span>' +
                '<span class="table__name">' + attr(fullNameOf(row.person)) + '</span>' +
                '<span class="table__years">' +
                attr(hideDates && row.alive ? 'даты скрыты' : row.years || '—') + '</span>' +
                '<span class="table__meta">' + row.generation + ' пок. · ' + row.children + ' дет.</span>' +
              '</button>'
            );
          })
          .join('')
      : '<p class="view__hint">Никого не найдено.</p>';

    return (
      '<div class="view__tools">' +
        '<input id="peopleSearch" class="view__search" type="search" placeholder="Имя, фамилия, место, год" value="' +
        attr(state.people.query) + '">' +
        '<select id="peopleSort" class="view__select" aria-label="Сортировка">' + sorts + '</select>' +
      '</div>' +
      '<div class="chips" id="peopleFilters">' + filters + '</div>' +
      '<p class="view__hint">Найдено ' + rows.length + ' из ' + persons.length + '</p>' +
      '<div class="table">' + list + '</div>'
    );
  }

  function renderStatsSection() {
    const stats = I.computeStats(state.family.persons);
    if (!stats.total) {
      return '<p class="view__hint">Пока нет людей — статистика появится, когда вы добавите первого человека.</p>';
    }

    const card = (value, label) =>
      '<div class="stat-card"><div class="stat-card__value">' + attr(value) +
      '</div><div class="stat-card__label">' + attr(label) + '</div></div>';

    const bars = (items, empty) =>
      items.length
        ? '<div class="bars">' +
          items
            .map((item) => {
              const width = Math.max(6, Math.round((item.count / items[0].count) * 100));
              return (
                '<div class="bar"><div class="bar__top"><span>' + attr(item.name) +
                '</span><span class="bar__count">' + item.count + '</span></div>' +
                '<div class="bar__track"><div class="bar__fill" style="width:' + width + '%"></div></div></div>'
              );
            })
            .join('') +
          '</div>'
        : '<p class="view__hint">' + empty + '</p>';

    return (
      '<div class="stat-grid">' +
        card(stats.total, 'человек') +
        card(stats.generations, 'поколений') +
        card(stats.men, 'мужчин') +
        card(stats.women, 'женщин') +
        card(stats.alive, 'живых') +
        card(stats.dead, 'умерших') +
        card(stats.earliestBirth || '—', 'самый ранний год') +
        card(stats.latestBirth || '—', 'самый поздний год') +
        card(stats.averageLifespan === null ? '—' : stats.averageLifespan, 'средняя жизнь, лет') +
        card(stats.withoutDates, 'без дат') +
      '</div>' +
      '<p class="view__subtitle">Фамилии</p>' + bars(stats.surnames, 'Фамилии не указаны.') +
      '<p class="view__subtitle">Места рождения</p>' + bars(stats.places, 'Места рождения не указаны.') +
      (stats.oldest
        ? '<p class="view__subtitle">Самый старший</p>' +
          '<p class="view__hint"><button type="button" class="chip" data-person="' + attr(stats.oldest.id) + '">' +
          attr(stats.oldest.name) + ' — ' + stats.oldest.age + ' лет</button></p>'
        : '')
    );
  }

  function renderCalendarSection() {
    const calendar = I.buildCalendar(state.family.persons);
    const hasAny = calendar.months.some((month) => month.items.length);
    if (!hasAny) {
      return '<p class="view__hint">В карточках не указаны даты с месяцем и днём — добавьте их, и здесь появится календарь семьи.</p>';
    }

    const item = (entry, showKind) =>
      '<button type="button" class="cal-item" data-person="' + attr(entry.id) + '">' +
        '<span class="cal-item__day">' + (entry.day ? String(entry.day).padStart(2, '0') : '—') + '</span>' +
        '<span class="cal-item__name">' + attr(entry.name) + '</span>' +
        (showKind
          ? '<span class="cal-item__kind">' +
            (entry.kind === 'birth' ? 'род. ' + (entry.year || '—') : '† ' + (entry.year || '—')) +
            '</span>'
          : '<span class="cal-item__kind">' +
            (entry.kind === 'birth' ? 'день рождения' : 'день памяти') +
            '</span>') +
      '</button>';

    const upcoming =
      '<p class="view__subtitle">Ближайшие 30 дней</p>' +
      (calendar.upcoming.length
        ? '<div class="cal-month">' + calendar.upcoming.map((entry) => item(entry, false)).join('') + '</div>'
        : '<p class="view__hint">В ближайшие 30 дней событий нет.</p>');

    const months = calendar.months
      .filter((month) => month.items.length)
      .map(
        (month) =>
          '<details class="cal-month"><summary class="cal-month__head">' + month.title +
          '<span class="cal-month__count">' + month.items.length + '</span></summary>' +
          month.items.map((entry) => item(entry, true)).join('') +
          '</details>'
      )
      .join('');

    return upcoming + '<p class="view__subtitle">По месяцам</p>' + months;
  }

  function renderRepairBlock() {
    const suspects = I.suspectParents(state.family.persons);
    if (!suspects.length) {
      return '<p class="view__hint">Перевёрнутых связей не нашлось.</p>';
    }
    return (
      '<p class="view__hint">Похоже, связь записана наоборот (так было из-за старого бага). Проверьте и поменяйте местами:</p>' +
      '<div class="editor__list">' +
      suspects
        .map(
          (item) =>
            '<div class="editor__row">' +
              '<span class="editor__row-main">' + attr(item.parentName) + ' (' + item.parentBirth + ') → ' +
                attr(item.childName) + ' (' + item.childBirth + ')</span>' +
              '<span class="editor__row-sub">' + attr(item.reason) + '</span>' +
              (canEdit()
                ? '<button type="button" class="btn btn--small" data-repair="' + attr(item.parentId) + ':' + attr(item.childId) +
                  '">Поменять местами</button>'
                : '') +
            '</div>'
        )
        .join('') +
      '</div>'
    );
  }

  function repairRelation(parentId, childId) {
    if (!canEdit()) return;
    const parent = personById(parentId);
    const child = personById(childId);
    if (!parent || !child) return;
    pushHistory();
    // было: child.parents = [parent]; стало: parent.parents = [child]
    child.parents = (child.parents || []).filter((id) => id !== parentId);
    parent.parents = unique((parent.parents || []).concat([childId]));
    save();
    render();
    renderSection();
    toast('Связь исправлена — обновите, если не видно сразу');
  }

  function renderCheckSection() {
    const repairBlock = renderRepairBlock();

    const report = I.checkTree(state.family.persons);
    if (!report.issues.length) {
      return (
        repairBlock +
        '<div class="issue issue--info"><span class="issue__badge">ок</span>' +
        '<span class="issue__text">Проблем не найдено: даты и связи выглядят согласованно.</span></div>'
      );
    }

    const labels = {
      error: 'ошибка',
      warn: 'проверить',
      info: 'заметка'
    };

    const typeLabels = {
      'no-dates': 'без дат',
      'no-family': 'без связей',
      'no-sex': 'не указан пол',
      'death-before-birth': 'смерть раньше рождения',
      'future-birth': 'дата из будущего',
      'long-life': 'возраст >110',
      'parent-younger': 'родитель младше',
      'parent-too-young': 'разница <12 лет',
      'self-spouse': 'супруг — сам себе',
      'broken-link': 'битая связь',
      duplicate: 'дубликаты',
      'spouse-is-parent': 'супруг — родитель',
      'spouse-is-child': 'супруг — ребёнок'
    };

    const counts = new Map();
    for (const issue of report.issues) {
      counts.set(issue.type, (counts.get(issue.type) || 0) + 1);
    }
    if (state.checkFilter !== 'all' && !counts.has(state.checkFilter)) {
      state.checkFilter = 'all';
    }
    const filterChips =
      '<div class="chips" id="checkFilters" style="margin-bottom:10px">' +
      '<button type="button" class="chip' + (state.checkFilter === 'all' ? ' is-active' : '') +
      '" data-check-filter="all">Все · ' + report.issues.length + '</button>' +
      Array.from(counts.entries())
        .map(
          ([type, count]) =>
            '<button type="button" class="chip' + (state.checkFilter === type ? ' is-active' : '') +
            '" data-check-filter="' + attr(type) + '">' +
            attr(typeLabels[type] || type) + ' · ' + count + '</button>'
        )
        .join('') +
      '</div>';

    const visibleIssues =
      state.checkFilter === 'all'
        ? report.issues
        : report.issues.filter((issue) => issue.type === state.checkFilter);

    const items = visibleIssues
      .map((issue) => {
        const personId = issue.ids && issue.ids.length ? issue.ids[0] : null;
        const canMerge = issue.type === 'duplicate' && canEdit() && issue.ids && issue.ids.length > 1;
        return (
          '<div class="issue issue--' + issue.severity + '">' +
            '<span class="issue__badge">' + labels[issue.severity] + '</span>' +
            '<span class="issue__text">' + attr(issue.message) +
              (personId
                ? ' <button type="button" class="issue__link" data-person="' + attr(personId) + '">открыть</button>'
                : '') +
              (canMerge
                ? ' <button type="button" class="issue__link" data-merge="' + attr(issue.ids.join(',')) +
                  '">объединить</button>'
                : '') +
            '</span>' +
          '</div>'
        );
      })
      .join('');

    return (
      repairBlock +
      filterChips +
      '<div class="chips" style="margin-bottom:10px">' +
        '<span class="chip chip--muted">ошибок: ' + report.errors + '</span>' +
        '<span class="chip chip--muted">предупреждений: ' + report.warnings + '</span>' +
        '<span class="chip chip--muted">заметок: ' + report.notes + '</span>' +
      '</div>' +
      items
    );
  }

  function renderTreesSection() {
    const tools =
      '<div class="view__tools">' +
        '<button type="button" class="btn" data-gedcom-export="1">Скачать GEDCOM</button>' +
        '<button type="button" class="btn" data-gedcom-import="1">Загрузить файл (GEDCOM или архив)</button>' +
        '<span class="view__hint" style="margin:0">GEDCOM — общий формат родословных: famiry, MyHeritage, Gramps, FamilySearch</span>' +
      '</div>';

    if (state.mode !== 'remote') {
      return (
        tools +
        '<p class="view__hint">Сейчас локальный режим: одно древо, данные хранятся в этом браузере.</p>' +
        '<p class="view__hint">Чтобы вести несколько древ и пускать родных по ссылке, подключите Supabase — ключи вставляются в public/js/config.js.</p>'
      );
    }
    if (!state.trees.length) return tools + '<p class="view__hint">Древ пока нет.</p>';

    return (
      tools +
      state.trees
        .map((tree) => {
          const current = tree.id === state.treeId;
          return (
            '<div class="tree-row">' +
              '<div class="tree-row__title">' +
                '<div class="tree-row__name">' + attr(tree.title) + (current ? ' · открыто' : '') + '</div>' +
                '<div class="tree-row__sub">' + roleLabel(tree.role) + '</div>' +
              '</div>' +
              '<div class="tree-row__actions">' +
                (current
                  ? '<span class="chip chip--muted">текущее</span>'
                  : '<button type="button" class="btn" data-open-tree="' + attr(tree.id) + '">Открыть</button>') +
                '<button type="button" class="btn" data-export-tree="' + attr(tree.id) + '" data-tip="Скачать это древо в GEDCOM">Экспорт GEDCOM</button>' +
                '<button type="button" class="btn" data-archive-tree="' + attr(tree.id) + '" data-tip="Полная копия древа файлом .json">Архив</button>' +
                (tree.role === 'owner'
                  ? '<button type="button" class="btn btn--danger" data-delete-tree="' + attr(tree.id) + '">Удалить</button>'
                  : '') +
              '</div>' +
            '</div>'
          );
        })
        .join('') +
      '<button type="button" class="btn btn--block" data-new-tree="1">＋ Новое древо</button>'
    );
  }

  /** Скачивает GEDCOM или JSON-архив любого из своих деревьев. */
  async function exportTreeById(treeId, format) {
    try {
      const data = await Api.getTree(treeId);
      const title = data.tree.title || 'Семейное древо';
      if (format === 'json') {
        downloadBlob(
          'drevo-arhiv-' + todayStamp() + '.json',
          JSON.stringify({ app: 'drevo', title: title, exportedAt: new Date().toISOString(), persons: data.persons }, null, 2),
          'application/json;charset=utf-8'
        );
        toast('Архив сохранён — его можно загрузить обратно через «Загрузить файл»');
        return;
      }
      const Gedcom = window.DrevoGedcom;
      if (!Gedcom) {
        toast('Модуль GEDCOM не загружен');
        return;
      }
      const text = Gedcom.toGedcom({ persons: data.persons });
      downloadBlob('drevo-' + todayStamp() + '.ged', text, 'text/plain;charset=utf-8');
      toast('GEDCOM сохранён — откроется в famiry, MyHeritage, Gramps');
    } catch (error) {
      toast(error.message);
    }
  }

  async function deleteTreeById(treeId, title) {
    const tree = state.trees.find((item) => item.id === treeId);
    if (!tree || tree.role !== 'owner') {
      toast('Удалить древо может только владелец');
      return;
    }
    if (!window.confirm('Удалить древо «' + title + '» со всеми людьми и доступом?\nОтменить это будет нельзя.')) return;
    try {
      await Api.deleteTree(treeId);
      await refreshTrees();
      if (state.treeId === treeId) {
        if (state.trees.length) await openTree(state.trees[0].id);
        else await createTree();
      }
      renderSection();
      toast('Древо удалено');
    } catch (error) {
      toast(error.message);
    }
  }

  /* ── Места на карте ──────────────────────────────────────────── */

  let leafletPromise = null;

  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;
    leafletPromise = new Promise((resolve, reject) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(css);
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
      script.onload = () => resolve(window.L);
      script.onerror = () => reject(new Error('Leaflet не загрузился'));
      document.head.appendChild(script);
    });
    return leafletPromise;
  }

  const GEO_KEY = 'drevo.geo.v1';

  function geoCache() {
    try {
      return JSON.parse(localStorage.getItem(GEO_KEY) || '{}');
    } catch (e) {
      return {};
    }
  }

  function saveGeoCache(cache) {
    try {
      localStorage.setItem(GEO_KEY, JSON.stringify(cache));
    } catch (e) {
      /* переполнение — не критично */
    }
  }

  async function geocode(name, cache) {
    if (cache[name]) return cache[name];
    const url =
      'https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' +
      encodeURIComponent(name);
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) return null;
    const list = await response.json();
    if (!list || !list.length) return null;
    const point = { lat: Number(list[0].lat), lon: Number(list[0].lon) };
    cache[name] = point;
    saveGeoCache(cache);
    return point;
  }

  function renderPlacesSection() {
    const list = I.places(state.family.persons);
    if (!list.length) {
      return '<p class="view__hint">В карточках не указаны места — добавьте место рождения или смерти, и здесь появится карта семьи.</p>';
    }
    const rows = list
      .map(
        (item) =>
          '<div class="place-row">' +
            '<div class="place-row__title">' + attr(item.name) + '</div>' +
            '<div class="place-row__meta">' +
              (item.births ? 'рождений: ' + item.births : '') +
              (item.births && item.deaths ? ' · ' : '') +
              (item.deaths ? 'смертей: ' + item.deaths : '') +
            '</div>' +
            '<button type="button" class="chip" data-place="' + attr(item.name) + '">кто</button>' +
          '</div>'
      )
      .join('');

    return (
      '<div class="view__tools">' +
        '<button type="button" class="btn btn--primary" id="placesMapBtn">Показать на карте</button>' +
        '<span class="view__hint" style="margin:0">Карту и координаты загружает OpenStreetMap при первом открытии</span>' +
      '</div>' +
      '<div id="placesMap"></div>' +
      '<p class="view__subtitle">Всего мест: ' + list.length + '</p>' +
      '<div class="place-list">' + rows + '</div>'
    );
  }

  async function showPlacesMap() {
    const container = document.getElementById('placesMap');
    if (!container) return;
    container.innerHTML = '<p class="view__hint">Загружаю карту…</p>';

    let L;
    try {
      L = await loadLeaflet();
    } catch (e) {
      container.innerHTML =
        '<p class="view__hint">Карта недоступна: CDN Leaflet заблокирован или нет интернета. Список мест ниже работает и без карты.</p>';
      return;
    }

    const list = I.places(state.family.persons).slice(0, 15);
    const cache = geoCache();
    const points = [];

    for (const place of list) {
      container.innerHTML =
        '<p class="view__hint">Ищу на карте: ' + attr(place.name) + '…</p>';
      try {
        const point = await geocode(place.name, cache);
        if (point) points.push({ lat: point.lat, lon: point.lon, place: place });
      } catch (e) {
        /* одно место не нашлось — пропускаем */
      }
      await new Promise((resolve) => setTimeout(resolve, 1100));
    }

    if (!points.length) {
      container.innerHTML =
        '<p class="view__hint">Не удалось найти эти места на карте — проверьте написание в карточках.</p>';
      return;
    }

    container.innerHTML = '<div id="mapBox" class="map"></div>';
    const map = L.map('mapBox', { scrollWheelZoom: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 12,
      attribution: '© OpenStreetMap'
    }).addTo(map);

    const markers = points.map((point) => {
      const marker = L.marker([point.lat, point.lon]).addTo(map);
      marker.bindPopup(
        '<b>' + attr(point.place.name) + '</b><br>рождений: ' + point.place.births +
          ', смертей: ' + point.place.deaths
      );
      return marker;
    });

    if (markers.length === 1) {
      map.setView(markers[0].getLatLng(), 8);
    } else {
      map.fitBounds(L.featureGroup(markers).getBounds().pad(0.25));
    }
    setTimeout(() => map.invalidateSize(), 120);
  }

  /* ── Печать и SVG ────────────────────────────────────────────── */

  function printTree(paper) {
    let styleTag = null;
    if (paper === 'a3' || paper === 'a2') {
      styleTag = document.createElement('style');
      styleTag.textContent = '@page { size: ' + (paper === 'a2' ? 'A2' : 'A3') + ' landscape; margin: 8mm; }';
      document.head.appendChild(styleTag);
    }
    const cleanup = () => {
      if (styleTag) styleTag.remove();
      styleTag = null;
    };
    window.addEventListener('afterprint', cleanup, { once: true });
    setTimeout(cleanup, 4000);
    if (state.section !== 'tree') openSection('tree');
    document.body.classList.add('is-printing');

    const bounds = state.tree.bounds;
    const pageWidth = 1120;
    const scale = Math.min(1, pageWidth / Math.max(1, bounds.width));
    els.world.style.transformOrigin = '0 0';
    els.world.style.transform = 'translate(0px, 0px) scale(' + scale + ')';

    const restore = () => {
      if (!document.body.classList.contains('is-printing')) return;
      document.body.classList.remove('is-printing');
      els.world.style.transformOrigin = '';
      applyView();
    };
    window.addEventListener('afterprint', restore, { once: true });
    setTimeout(restore, 2500);

    window.print();
  }


  /* ── Экспорт и печать ────────────────────────────────────────── */

  const EXPORT_GROUPS = [
    {
      id: 'tree',
      items: [
        { icon: '📄', title: 'PDF: древо', sub: 'Классическая схема как на экране', run: () => printTree() },
        { icon: '📄', title: 'Веерная диаграмма (SVG)', sub: 'Только предки, компактно для печати', run: () => exportRadial('fan') },
        { icon: '📄', title: 'Круговая диаграмма (SVG)', sub: 'Все персоны по кольцам поколений', run: () => exportRadial('circle') },
        { icon: '🖼', title: 'SVG: древо', sub: 'Для презентаций и печати', run: () => downloadSvg() },
        { icon: '🖼', title: 'PNG: древо', sub: 'Картинка для мессенджеров и документов', run: () => downloadPng() },
        { icon: '📄', title: 'PDF: для печати, А3', sub: 'Большой лист — удобно рассматривать', run: () => printTree('a3') },
        { icon: '📄', title: 'PDF: для печати, А2', sub: 'Широкий лист для плоттера', run: () => printTree('a2') }
      ]
    },
    {
      id: 'print',
      items: [
        { icon: '🖨', title: 'Распечатать древо', sub: 'A4, альбомная ориентация', run: () => printTree() },
        { icon: '🖨', title: 'Распечатать древо, A3', sub: 'Большой лист', run: () => printTree('a3') },
        { icon: '📋', title: 'Распечатать список людей', sub: 'Таблица с датами и местами', run: () => printPeople() }
      ]
    },
    {
      id: 'data',
      items: [
        { icon: '💾', title: 'Офлайн-версия древа', sub: 'Копия для просмотра на компьютере — без интернета', badge: 'новое', run: () => downloadOffline() },
        { icon: '📄', title: 'Экспорт GEDCOM', sub: 'Резервная копия древа в формате .GED', run: () => exportGedcom() },
        { icon: '📥', title: 'Импорт из CSV', sub: 'Список людей: фамилия, имя, даты, родители', run: () => pickCsv() },
        { icon: '📄', title: 'Шаблон CSV', sub: 'Скачать пример таблицы для заполнения', run: () => downloadCsvTemplate() },
        { icon: '☁', title: 'Создать копию в облаке', sub: 'Снимок древа на сервере — можно восстановить', run: () => createBackupNow() },
        { icon: '♻', title: 'Восстановить из копии', sub: 'Список сохранённых снимков', run: () => openBackups() }
      ]
    },
    {
      id: 'reports',
      items: [
        { icon: '📊', title: 'Отчёт: Дашборд древа', sub: 'Статистика по древу, география семьи', run: () => { closeExport(); openSection('stats'); } },
        { icon: '📋', title: 'Списки (CSV)', sub: 'Персоны, даты рождения и смерти', run: () => downloadCsv() },
        { icon: '📊', title: 'Списки (Excel)', sub: 'Тот же список в формате .xls', run: () => downloadXls() },
        { icon: '🗺', title: 'География семьи', sub: 'Карта мест рождения и жизни', run: () => { closeExport(); openSection('places'); } }
      ]
    }
  ];

  function openExport(tab) {
    renderExport(tab || state.exportTab || 'tree');
    els.exportModal.hidden = false;
  }

  function closeExport() {
    els.exportModal.hidden = true;
  }

  function renderExport(tab) {
    state.exportTab = tab;
    for (const button of els.exportTabs.querySelectorAll('[data-export-tab]')) {
      button.classList.toggle('is-active', button.dataset.exportTab === tab);
    }
    const group = EXPORT_GROUPS.find((item) => item.id === tab) || EXPORT_GROUPS[0];
    els.exportList.innerHTML = group.items
      .map((item, index) => {
        const soon = item.badge === 'скоро';
        return (
          '<button type="button" class="export-item' + (soon ? ' export-item--soon' : '') +
          '" data-export-item="' + tab + ':' + index + '"' + (soon ? ' aria-disabled="true"' : '') + '>' +
          '<span class="export-item__icon">' + item.icon + '</span>' +
          '<span class="export-item__text">' +
            '<span class="export-item__title">' + item.title + '</span>' +
            '<span class="export-item__sub">' + item.sub + '</span>' +
          '</span>' +
          (item.badge ? '<span class="export-item__badge' + (item.badge === 'новое' ? ' export-item__badge--new' : '') + '">' + item.badge + '</span>' : '') +
          (soon ? '' : '<span class="export-item__arrow">›</span>') +
          '</button>'
        );
      })
      .join('');
  }

  function runExportItem(key) {
    const [tab, index] = String(key).split(':');
    const group = EXPORT_GROUPS.find((item) => item.id === tab);
    const item = group && group.items[Number(index)];
    if (!item || item.badge === 'скоро') {
      toast('Скоро появится');
      return;
    }
    if (typeof item.run === 'function') item.run();
  }





  /* ── Редактирование связей ───────────────────────────────────── */

  function relationsOf(person) {
    const list = [];
    const add = (rel, kind, type) => {
      if (list.some((item) => item.person.id === rel.id && item.type === type)) return;
      list.push({ person: rel, kind: kind, type: type });
    };
    for (const id of person.parents || []) {
      const rel = personById(id);
      if (rel) add(rel, rel.sex === 'f' ? 'Мать' : rel.sex === 'm' ? 'Отец' : 'Родитель', 'parent');
    }
    for (const id of spouseIdsOf(person)) {
      const rel = personById(id);
      if (rel) add(rel, rel.sex === 'f' ? 'Супруга' : rel.sex === 'm' ? 'Супруг' : 'Партнёр', 'spouse');
    }
    for (const child of childrenOf(person.id)) {
      add(child, child.sex === 'f' ? 'Дочь' : child.sex === 'm' ? 'Сын' : 'Ребёнок', 'child');
    }
    for (const parentId of person.parents || []) {
      for (const sibling of childrenOf(parentId)) {
        if (sibling.id === person.id) continue;
        add(sibling, sibling.sex === 'f' ? 'Сестра' : sibling.sex === 'm' ? 'Брат' : 'Брат/сестра', 'sibling');
      }
    }
    return list;
  }

  function openRelations(personId) {
    if (!personById(personId)) return;
    closeForm();
    state.relationsPersonId = personId;
    state.relationsMenu = null;
    els.relationsModal.hidden = false;
    renderRelations();
  }

  function closeRelations() {
    els.relationsModal.hidden = true;
    state.relationsPersonId = null;
    state.relationsMenu = null;
  }

  function renderRelations() {
    const person = personById(state.relationsPersonId);
    if (!person) return;
    const list = relationsOf(person);
    if (!list.length) {
      els.relationsList.innerHTML = '<p class="relations-empty">Связей пока нет — нажмите «＋ Новая связь».</p>';
      return;
    }
    els.relationsList.innerHTML = list
      .map((item, index) => {
        const rel = item.person;
        const menuOpen = state.relationsMenu === index;
        return (
          '<div class="relations-row" data-relation-index="' + index + '">' +
            '<button type="button" class="relations-person" data-relation-open="' + attr(rel.id) + '">' +
              '<span class="relations-avatar' + (rel.sex === 'f' ? ' relations-avatar--f' : '') + '">' + attr(initialsOf(rel)) + '</span>' +
              '<span class="relations-name">' + attr(nameOf(rel)) + '</span>' +
            '</button>' +
            '<span class="relations-kind">' + attr(item.kind) + '</span>' +
            '<button type="button" class="icon-btn" data-relation-menu="' + index + '" aria-label="Действия">⋮</button>' +
            (menuOpen
              ? '<div class="relations-row__menu">' +
                  '<button type="button" data-relation-unlink="' + index + '">🚫 Удалить связь</button>' +
                  '<button type="button" class="danger" data-relation-delete="' + attr(rel.id) + '">👤 Удалить эту персону</button>' +
                  '<button type="button" data-relation-rebuild="' + attr(rel.id) + '">🌿 Перестроить древо от этой персоны</button>' +
                '</div>'
              : '') +
          '</div>'
        );
      })
      .join('');
  }

  function unlinkRelationAt(index) {
    const person = personById(state.relationsPersonId);
    const item = person ? relationsOf(person)[index] : null;
    if (!person || !item) return;
    const rel = item.person;
    if (!canEdit()) {
      toast('Режим «Только просмотр»');
      return;
    }
    pushHistory();
    if (item.type === 'parent') {
      person.parents = (person.parents || []).filter((id) => id !== rel.id);
      if (person.parentTypes) delete person.parentTypes[rel.id];
    } else if (item.type === 'child') {
      rel.parents = (rel.parents || []).filter((id) => id !== person.id);
      if (rel.parentTypes) delete rel.parentTypes[person.id];
    } else if (item.type === 'spouse') {
      person.spouses = (person.spouses || []).filter((id) => id !== rel.id);
      rel.spouses = (rel.spouses || []).filter((id) => id !== person.id);
    } else if (item.type === 'sibling') {
      const shared = (person.parents || []).filter((id) => (rel.parents || []).indexOf(id) !== -1);
      rel.parents = (rel.parents || []).filter((id) => shared.indexOf(id) === -1);
    }
    state.relationsMenu = null;
    save();
    render();
    renderRelations();
    toast('Связь удалена');
  }

  /* ── Определение географии ───────────────────────────────────── */

  let geoMapInstance = null;
  let geoMarker = null;
  let geoPicked = null;

  async function openGeo(fieldKey, input) {
    state.geoField = fieldKey;
    state.geoInput = input;
    geoPicked = null;
    els.geoModal.hidden = false;
    els.geoQuery.value = String(input && input.value || '');
    els.geoResults.innerHTML = '';
    try {
      const L = await loadLeaflet();
      if (!geoMapInstance) {
        geoMapInstance = L.map('geoMap', { center: [56.5, 60.6], zoom: 4, zoomControl: true });
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '© OpenStreetMap',
          maxZoom: 18
        }).addTo(geoMapInstance);
        geoMapInstance.on('click', (event) => {
          geoPicked = { name: '', lat: event.latlng.lat, lon: event.latlng.lng };
          if (geoMarker) geoMarker.setLatLng(event.latlng);
          else geoMarker = L.marker(event.latlng).addTo(geoMapInstance);
          geoPicked.name = event.latlng.lat.toFixed(3) + ', ' + event.latlng.lng.toFixed(3);
        });
      }
      setTimeout(() => geoMapInstance.invalidateSize(), 60);
      if (els.geoQuery.value.trim()) runGeoSearch();
    } catch (e) {
      els.geoResults.innerHTML = '<p class="geo-hint">Карта не загрузилась — можно ввести место вручную.</p>';
    }
  }

  function closeGeo() {
    els.geoModal.hidden = true;
  }

  async function runGeoSearch() {
    const query = String(els.geoQuery.value || '').trim();
    if (query.length < 2) return;
    els.geoResults.innerHTML = '<p class="geo-hint">Ищу…</p>';
    let list = [];
    try {
      const coords = /^(-?\d+(\.\d+)?)\s*[,; ]\s*(-?\d+(\.\d+)?)$/.exec(query);
      if (coords) {
        list = [{ display_name: query, lat: coords[1], lon: coords[3] }];
      } else {
        const res = await fetch(
          'https://nominatim.openstreetmap.org/search?format=json&limit=7&accept-language=ru&q=' + encodeURIComponent(query)
        );
        list = res.ok ? await res.json() : [];
      }
    } catch (e) {
      list = [];
    }
    if (!list.length) {
      els.geoResults.innerHTML = '<p class="geo-hint">Ничего не найдено. Попробуйте «город, область» или координаты.</p>';
      return;
    }
    state.geoResults = list;
    els.geoResults.innerHTML = list
      .map((item, index) => '<button type="button" class="geo-result" data-geo-index="' + index + '">' + attr(item.display_name) + '</button>')
      .join('');
    selectGeoResult(0);
  }

  function selectGeoResult(index) {
    const item = (state.geoResults || [])[index];
    if (!item) return;
    geoPicked = { name: item.display_name, lat: Number(item.lat), lon: Number(item.lon) };
    for (const button of els.geoResults.querySelectorAll('.geo-result')) {
      button.classList.toggle('is-active', Number(button.dataset.geoIndex) === index);
    }
    if (geoMapInstance && window.L) {
      const latlng = [geoPicked.lat, geoPicked.lon];
      geoMapInstance.setView(latlng, 9);
      if (geoMarker) geoMarker.setLatLng(latlng);
      else geoMarker = window.L.marker(latlng).addTo(geoMapInstance);
    }
  }

  function pickGeo() {
    if (!geoPicked) {
      toast('Найдите место или кликните по карте');
      return;
    }
    const input = state.geoInput;
    // короткое имя: первые две части адреса
    const parts = String(geoPicked.name || '').split(',').map((part) => part.trim()).filter(Boolean);
    const shortName = parts.slice(0, 2).join(', ') || geoPicked.name;
    if (input) {
      input.value = shortName;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    // координаты в кэш, чтобы «Места» показали точку
    try {
      const cache = geoCache();
      cache[shortName] = { lat: geoPicked.lat, lon: geoPicked.lon, name: shortName };
      saveGeoCache(cache);
    } catch (e) {
      /* ignore */
    }
    closeGeo();
    toast('Место выбрано');
  }

  /* ── Аккаунт и безопасность ─────────────────────────────────── */

  function openAccount() {
    const user = state.user || {};
    els.accountModal.hidden = false;
    const who = document.getElementById('accountWho');
    if (who) who.textContent = (user.name || user.email || '') + (user.email ? ' · ' + user.email : '');
    const mfaBox = document.getElementById('accountMfaBox');
    if (mfaBox) mfaBox.innerHTML = '';
  }

  async function savePassword() {
    const oldPass = document.getElementById('accountOldPass').value;
    const newPass = document.getElementById('accountNewPass').value;
    if (String(newPass).length < 6) {
      toast('Новый пароль должен быть не короче 6 символов');
      return;
    }
    try {
      await Api.changePassword(oldPass, newPass);
      document.getElementById('accountOldPass').value = '';
      document.getElementById('accountNewPass').value = '';
      toast('Пароль изменён');
    } catch (error) {
      toast(error.message);
    }
  }

  async function saveEmail() {
    const email = document.getElementById('accountNewEmail').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      toast('Укажите почту вида name@gmail.com');
      return;
    }
    try {
      await Api.changeEmail(email);
      toast('Письма с подтверждением отправлены на старую и новую почту');
    } catch (error) {
      toast(error.message);
    }
  }

  async function startMfa() {
    const box = document.getElementById('accountMfaBox');
    try {
      const factor = await Api.mfaEnroll();
      const qr = factor.totp && (factor.totp.qr_code || factor.totp.uri);
      const secret = factor.totp && factor.totp.secret;
      box.innerHTML =
        (qr ? '<img class="mfa-qr" src="' + attr(qr) + '" alt="QR для аутентификатора">' : '') +
        (secret ? '<p class="dialog__hint">Секрет: <b>' + attr(secret) + '</b></p>' : '') +
        '<label class="field"><span>Код из приложения</span><input id="accountMfaCode" inputmode="numeric" maxlength="6"></label>' +
        '<div class="mail-actions"><button type="button" class="btn btn--primary" id="accountMfaConfirm">Подтвердить</button></div>';
      state.mfaFactorId = factor.id;
      document.getElementById('accountMfaConfirm').addEventListener('click', async () => {
        try {
          const challenge = await Api.mfaChallenge(state.mfaFactorId);
          await Api.mfaVerify(state.mfaFactorId, challenge.id, document.getElementById('accountMfaCode').value);
          toast('Двухфакторная защита включена');
          box.innerHTML = '<p class="dialog__hint">2FA включена: при входе попросим код из приложения.</p>';
        } catch (error) {
          toast(error.message);
        }
      });
    } catch (error) {
      toast(error.message);
    }
  }

  async function removeAccount() {
    const word = String(document.getElementById('accountConfirm').value || '').trim().toUpperCase();
    if (word !== 'УДАЛИТЬ') {
      toast('Введите слово УДАЛИТЬ, чтобы подтвердить');
      return;
    }
    if (!window.confirm('Удалить аккаунт и все ваши деревья? Это необратимо.')) return;
    try {
      await Api.deleteAccount();
      Api.logout();
      els.accountModal.hidden = true;
      location.reload();
    } catch (error) {
      toast(error.message);
    }
  }

  /* ── Письма: настройки, отправка, дайджест ───────────────────── */

  const MAIL_KEY = 'drevo.mail.v1';

  function loadMail() {
    state.mail = { provider: '', serviceId: '', templateId: '', publicKey: '', apiKey: '', from: '', digest: false, lastSent: 0 };
    try {
      const raw = localStorage.getItem(MAIL_KEY);
      if (raw) state.mail = Object.assign(state.mail, JSON.parse(raw));
    } catch (e) {
      /* ignore */
    }
  }

  function saveMail() {
    try {
      localStorage.setItem(MAIL_KEY, JSON.stringify(state.mail));
    } catch (e) {
      /* ignore */
    }
  }

  function mailReady() {
    const mail = state.mail || {};
    if (mail.provider === 'emailjs') return !!(mail.serviceId && mail.templateId && mail.publicKey);
    if (mail.provider === 'resend') return !!(mail.apiKey && mail.from);
    return false;
  }

  async function sendEmail(message) {
    const mail = state.mail || {};
    if (!mailReady()) throw new Error('Почтовый сервис не настроен');

    if (mail.provider === 'emailjs') {
      const response = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: mail.serviceId,
          template_id: mail.templateId,
          user_id: mail.publicKey,
          template_params: {
            to_email: message.to,
            subject: message.subject,
            message: message.text
          }
        })
      });
      if (!response.ok) throw new Error('EmailJS: ' + (await response.text()).slice(0, 200));
      return true;
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + mail.apiKey
      },
      body: JSON.stringify({ from: mail.from, to: [message.to], subject: message.subject, text: message.text })
    });
    if (!response.ok) throw new Error('Resend: ' + (await response.text()).slice(0, 200));
    return true;
  }

  function openMail() {
    const mail = state.mail || {};
    els.mailProvider.value = mail.provider || '';
    els.mailService.value = mail.serviceId || '';
    els.mailTemplate.value = mail.templateId || '';
    els.mailPublic.value = mail.publicKey || '';
    els.mailResendKey.value = mail.apiKey || '';
    els.mailFrom.value = mail.from || '';
    els.mailDigest.checked = !!mail.digest;
    syncMailFields();
    updateMailPreview();
    els.mailModal.hidden = false;
  }

  function syncMailFields() {
    const provider = els.mailProvider.value;
    for (const block of els.mailModal.querySelectorAll('[data-mail-provider]')) {
      block.hidden = block.dataset.mailProvider !== provider;
    }
  }

  function collectMail() {
    const mail = {
      provider: els.mailProvider.value,
      serviceId: els.mailService.value.trim(),
      templateId: els.mailTemplate.value.trim(),
      publicKey: els.mailPublic.value.trim(),
      apiKey: els.mailResendKey.value.trim(),
      from: els.mailFrom.value.trim(),
      digest: els.mailDigest.checked,
      lastSent: (state.mail && state.mail.lastSent) || 0
    };
    state.mail = mail;
    saveMail();
    return mail;
  }

  function digestItems() {
    return I.upcoming(state.family.persons, {
      days: 30,
      events: state.events || []
    });
  }

  function digestRecipients() {
    const list = (state.members || [])
      .map((member) => member.email)
      .filter((email) => email && String(email).indexOf('@') !== -1);
    const mine = state.user && state.user.email;
    return Array.from(new Set(mine ? list.concat([mine]) : list));
  }

  function updateMailPreview() {
    const text = I.digestText(digestItems(), { title: state.family.title || 'Семейное древо' });
    if (els.mailPreview) els.mailPreview.value = text;
    const recipients = digestRecipients();
    if (els.mailRecipients) {
      els.mailRecipients.textContent = recipients.length
        ? 'Получатели: ' + recipients.join(', ')
        : 'Получателей нет — пригласите родных с почтой.';
    }
  }

  async function sendDigest(manual) {
    if (!mailReady()) {
      if (manual) {
        toast('Сначала подключите почтовый сервис и сохраните настройки');
        openMail();
      }
      return false;
    }
    const items = digestItems();
    const recipients = digestRecipients();
    if (!recipients.length) {
      if (manual) toast('Некому отправлять — нет участников с почтой');
      return false;
    }
    const text = I.digestText(items, { title: state.family.title || 'Семейное древо' });
    let sent = 0;
    for (const email of recipients) {
      try {
        await sendEmail({ to: email, subject: 'Дни рождения семьи — ' + (state.family.title || 'древо'), text: text });
        sent += 1;
      } catch (error) {
        if (manual) toast(error.message);
      }
    }
    if (sent) {
      state.mail.lastSent = Date.now();
      saveMail();
      toast(manual ? 'Дайджест отправлен: ' + sent : 'Дайджест недели отправлен родным');
    }
    return sent > 0;
  }

  function maybeWeeklyDigest() {
    const mail = state.mail || {};
    if (!mail.digest || !mailReady()) return;
    if (state.mode !== 'remote' || state.role !== 'owner') return;
    const week = 7 * 24 * 60 * 60 * 1000;
    if (Date.now() - (mail.lastSent || 0) < week) return;
    sendDigest(false);
  }

  /* ── Резервные копии в облаке ────────────────────────────────── */

  async function createBackupNow() {
    if (state.mode !== 'remote') {
      toast('Копии хранятся в облаке — нужен вход в аккаунт');
      return;
    }
    try {
      await Api.createBackup(state.treeId, (state.family.title || 'Древо') + ' · ' + new Date().toLocaleString('ru-RU'));
      toast('Копия создана');
    } catch (error) {
      toast(error.message);
    }
  }

  async function openBackups() {
    if (state.mode !== 'remote') {
      toast('Копии хранятся в облаке — нужен вход в аккаунт');
      return;
    }
    els.backupModal.hidden = false;
    els.backupList.innerHTML = '<p class="view__hint">Загружаю копии…</p>';
    try {
      const list = await Api.backups(state.treeId);
      els.backupList.innerHTML = list.length
        ? list
            .map(
              (item) =>
                '<div class="export-item export-item--static">' +
                  '<span class="export-item__icon">☁</span>' +
                  '<span class="export-item__text">' +
                    '<span class="export-item__title">' + attr(item.title || 'Копия') + '</span>' +
                    '<span class="export-item__sub">' + attr(new Date(item.createdAt).toLocaleString('ru-RU')) +
                      ' · ' + item.count + ' ' + plural(item.count, 'человек', 'человека', 'человек') +
                      (item.authorName ? ' · ' + attr(item.authorName) : '') + '</span>' +
                  '</span>' +
                  '<button type="button" class="btn" data-backup-restore="' + attr(item.id) + '">Восстановить</button>' +
                '</div>'
            )
            .join('')
        : '<p class="view__hint">Копий пока нет — создайте первую в разделе «Данные».</p>';
    } catch (error) {
      els.backupList.innerHTML = '<p class="view__hint">' + attr(error.message) + '</p>';
    }
  }

  async function restoreBackup(id) {
    if (!canEdit()) {
      toast('Восстанавливать копию может редактор');
      return;
    }
    if (!window.confirm('Заменить текущее древо этой копией? Текущие изменения сохранятся в истории версий.')) return;
    try {
      const persons = await Api.backupPersons(id);
      if (!Array.isArray(persons)) throw new Error('Копия пустая');
      state.family.persons = persons;
      dirty = true;
      save();
      await flushSave();
      els.backupModal.hidden = true;
      render({ fit: true });
      toast('Древо восстановлено из копии');
    } catch (error) {
      toast(error.message);
    }
  }

  function downloadPng() {
    const svg = I.treeToSvg(state.tree, { title: state.family.title || 'Семейное древо' });
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = image.width * scale;
      canvas.height = image.height * scale;
      const context = canvas.getContext('2d');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((png) => {
        if (!png) {
          toast('Не удалось сделать PNG');
          return;
        }
        const link = document.createElement('a');
        link.href = URL.createObjectURL(png);
        link.download = 'drevo-' + todayStamp() + '.png';
        document.body.appendChild(link);
        link.click();
        link.remove();
        toast('PNG сохранён');
      }, 'image/png');
      URL.revokeObjectURL(url);
    };
    image.onerror = () => toast('Не удалось сделать PNG');
    image.src = url;
  }


  function exportRadial(mode) {
    const mainId = state.selfId || (state.family.persons[0] && state.family.persons[0].id);
    let tree = state.tree;
    let subtitle = 'Все персоны';
    if (mode === 'fan') {
      const ancestors = new Set();
      const queue = mainId ? [mainId] : [];
      while (queue.length) {
        const id = queue.pop();
        const person = personById(id);
        if (!person) continue;
        for (const parentId of person.parents || []) {
          if (ancestors.has(parentId)) continue;
          ancestors.add(parentId);
          queue.push(parentId);
        }
      }
      if (mainId) ancestors.add(mainId);
      const persons = state.family.persons.filter((person) => ancestors.has(person.id));
      tree = TreeLayout.compute({ persons: persons });
      subtitle = 'Предки' + (mainId ? ' — ' + nameOf(personById(mainId)) : '');
    }
    const svg = I.radialSvg(tree, {
      title: state.family.title || 'Семейное древо',
      subtitle: subtitle
    });
    downloadBlob(
      'drevo-' + (mode === 'fan' ? 'veer' : 'krug') + '-' + todayStamp() + '.svg',
      svg,
      'image/svg+xml;charset=utf-8'
    );
    toast(mode === 'fan' ? 'Веерная схема сохранена в SVG' : 'Круговая схема сохранена в SVG');
  }

  function downloadXls() {
    const persons = state.family.persons;
    const head = ['Фамилия', 'Имя', 'Отчество', 'Дата рождения', 'Место рождения', 'Дата смерти', 'Статус', 'Примечание'];
    const rows = persons
      .map(
        (person) =>
          '<tr>' +
          [person.last, person.first, person.middle, person.birth, person.birthPlace, person.death, I.lifeLabel(person), person.note]
            .map((value) => '<td>' + escapeHtml(value || '') + '</td>')
            .join('') +
          '</tr>'
      )
      .join('');
    const html =
      '<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8">' +
      '<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>' +
      '<x:Name>Люди</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>' +
      '</x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]--></head><body>' +
      '<table border="1"><thead><tr>' + head.map((h) => '<th>' + h + '</th>').join('') + '</tr></thead>' +
      '<tbody>' + rows + '</tbody></table></body></html>';
    downloadBlob('drevo-' + todayStamp() + '.xls', html, 'application/vnd.ms-excel;charset=utf-8');
    toast('Файл Excel сохранён (открывается в Excel, LibreOffice, Google Таблицах)');
  }

  function downloadCsv() {
    const persons = state.family.persons;
    const head = ['Фамилия', 'Имя', 'Отчество', 'Девичья фамилия', 'Пол', 'Статус', 'Дата рождения', 'Место рождения', 'Место проживания', 'Дата смерти', 'Место смерти', 'Захоронение', 'Примечание'];
    const rows = persons.map((person) => [
      person.last, person.first, person.middle, person.maiden,
      person.sex === 'f' ? 'женский' : person.sex === 'u' ? 'не указан' : 'мужской',
      I.lifeLabel(person), person.birth, person.birthPlace, person.residence,
      person.death, person.deathPlace, person.burialPlace, person.note
    ]);
    const escape = (value) => '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"';
    const csv = '\ufeff' + [head].concat(rows).map((row) => row.map(escape).join(';')).join('\r\n');
    downloadBlob('drevo-' + todayStamp() + '.csv', csv, 'text/csv;charset=utf-8');
    toast('Список людей сохранён в CSV (открывается в Excel)');
  }

  function downloadOffline() {
    const svg = I.treeToSvg(state.tree, { title: state.family.title || 'Семейное древо' });
    const rows = state.family.persons
      .slice()
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ru'))
      .map((person) => {
        const years = [person.birth, person.death].filter(Boolean).join(' — ');
        return '<li><b>' + escapeHtml(nameOf(person)) + '</b>' + (years ? ' · ' + escapeHtml(years) : '') +
          (person.note ? '<br><span>' + escapeHtml(person.note) + '</span>' : '') + '</li>';
      })
      .join('');
    const html =
      '<!doctype html><html lang="ru"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>' + escapeHtml(state.family.title || 'Семейное древо') + '</title>' +
      '<style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:24px;color:#14201b;background:#f6f8f7}' +
      'h1{font-size:20px;margin:0 0 4px}p{color:#5c6b66;margin:0 0 16px;font-size:13px}' +
      '.tree{background:#fff;border-radius:16px;padding:12px;overflow:auto;box-shadow:0 8px 30px rgba(20,40,32,.08)}' +
      'svg{max-width:100%;height:auto}ul{margin:20px 0 0;padding:0;list-style:none;display:grid;gap:6px}' +
      'li{background:#fff;border-radius:10px;padding:8px 12px;font-size:13px}li span{color:#5c6b66;font-size:12px}' +
      '</style></head><body><h1>' + escapeHtml(state.family.title || 'Семейное древо') + '</h1>' +
      '<p>Офлайн-копия от ' + new Date().toLocaleDateString('ru-RU') + ' · ' + state.family.persons.length + ' человек</p>' +
      '<div class="tree">' + svg + '</div><ul>' + rows + '</ul></body></html>';
    downloadBlob('drevo-offline-' + todayStamp() + '.html', html, 'text/html;charset=utf-8');
    toast('Офлайн-версия сохранена — открывается двойным щелчком');
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }


  /* ── Схемы «бабочка»/«спираль» и плакат ─────────────────────── */

  function exportScheme(mode) {
    const mainRow = (function () {
      if (!state.selfId) return null;
      const node = state.tree.nodes.find((item) => item.id === state.selfId);
      return node ? node.row : null;
    })();
    const svg = I.schemeSvg(state.tree, {
      mode: mode,
      title: state.family.title || 'Семейное древо',
      subtitle: mode === 'spiral' ? 'Спиральная схема' : 'Схема «бабочка»',
      mainRow: mainRow
    });
    downloadBlob('drevo-' + mode + '-' + todayStamp() + '.svg', svg, 'image/svg+xml;charset=utf-8');
    toast(mode === 'spiral' ? 'Спиральная схема сохранена' : 'Схема «бабочка» сохранена');
  }

  function qrUrl(link) {
    return 'https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=' + encodeURIComponent(link);
  }

  function printPoster() {
    const svg = I.treeToSvg(state.tree, { title: state.family.title || 'Семейное древо' });
    const publicLink = location.origin + location.pathname;
    const html =
      '<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>' +
      escapeHtml(state.family.title || 'Древо') + '</title>' +
      '<style>' +
      '@page { size: A2 landscape; margin: 10mm; }' +
      'body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #fff; }' +
      '.poster { border: 14px double #2f5d4b; padding: 22px; border-radius: 6px; }' +
      '.head { display: flex; align-items: center; justify-content: space-between; gap: 18px; margin-bottom: 10px; }' +
      'h1 { margin: 0; font-size: 30px; letter-spacing: .02em; }' +
      'p.sub { margin: 2px 0 0; color: #5c6b66; font-size: 12px; }' +
      '.qr { width: 120px; height: 120px; }' +
      '.tree svg { width: 100%; height: auto; }' +
      '.foot { margin-top: 8px; font-size: 11px; color: #7a8783; display: flex; justify-content: space-between; }' +
      '</style></head><body><div class="poster">' +
      '<div class="head"><div><h1>' + escapeHtml(state.family.title || 'Семейное древо') + '</h1>' +
      '<p class="sub">' + state.family.persons.length + ' человек · составлено ' + new Date().toLocaleDateString('ru-RU') + '</p></div>' +
      '<img class="qr" src="' + qrUrl(publicLink) + '" alt="QR">' +
      '</div><div class="tree">' + svg + '</div>' +
      '<div class="foot"><span>Отсканируйте QR, чтобы открыть древо</span><span>' + escapeHtml(publicLink) + '</span></div>' +
      '</div></body></html>';

    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(frame);
    const doc = frame.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    }, 600);
    setTimeout(() => frame.remove(), 6000);
    toast('Готовлю плакат — в окне печати выберите «Сохранить в PDF»');
  }

  function printPeople() {
    const persons = state.family.persons.slice().sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ru'));
    const rows = persons
      .map((person) => '<tr><td>' + escapeHtml(nameOf(person)) + '</td><td>' + escapeHtml(person.birth) +
        '</td><td>' + escapeHtml(person.death) + '</td><td>' + escapeHtml(person.birthPlace) + '</td></tr>')
      .join('');
    const html = '<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Список людей</title>' +
      '<style>body{font-family:system-ui,sans-serif;padding:16px}table{border-collapse:collapse;width:100%;font-size:12px}' +
      'th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left}h1{font-size:16px}</style></head><body>' +
      '<h1>' + escapeHtml(state.family.title || 'Семейное древо') + ' — список людей</h1>' +
      '<table><thead><tr><th>Человек</th><th>Рождение</th><th>Смерть</th><th>Место рождения</th></tr></thead><tbody>' +
      rows + '</tbody></table></body></html>';
    const frame = document.createElement('iframe');
    frame.style.position = 'fixed';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    document.body.appendChild(frame);
    const doc = frame.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 2000);
  }

  function downloadSvg() {
    const svg = I.treeToSvg(state.tree, { title: state.family.title || 'Семейное древо' });
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'drevo-' + new Date().toISOString().slice(0, 10) + '.svg';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('SVG скачан — откройте его и распечатайте в PDF');
  }

  /* ── Семейные истории ────────────────────────────────────────── */

  function renderStoriesSection() {
    if (state.mode !== 'remote') {
      return (
        '<p class="view__hint">Истории хранятся в облаке, чтобы их видели все родные.</p>' +
        '<p class="view__hint">Сейчас локальный режим — подключите Supabase (public/js/config.js), и раздел заработает.</p>'
      );
    }

    if (!state.storiesLoaded) {
      loadStories();
      return '<p class="view__hint">Загружаю истории…</p>';
    }

    const canAdd = canEdit();
    const list = state.stories.length
      ? state.stories
          .map((story) => {
            const person = story.personId ? personById(story.personId) : null;
            const date = story.updatedAt ? String(story.updatedAt).slice(0, 10) : '';
            return (
              '<article class="story">' +
                '<div class="story__head">' +
                  '<h3 class="story__title">' + attr(story.title || 'Без заголовка') + '</h3>' +
                  '<span class="story__meta">' +
                    (person ? attr(nameOf(person)) + ' · ' : '') + attr(date) +
                  '</span>' +
                '</div>' +
                '<p class="story__body">' + attr(story.body) + '</p>' +
                (canAdd
                  ? '<div class="story__actions">' +
                    '<button type="button" class="btn" data-story-edit="' + attr(story.id) + '">Изменить</button>' +
                    '</div>'
                  : '') +
              '</article>'
            );
          })
          .join('')
      : '<p class="view__hint">Пока нет историй. Запишите то, что помните: как познакомились, где жили, кем работали, семейные шутки.</p>';

    return (
      (canAdd
        ? '<div class="view__tools"><button type="button" class="btn btn--primary" data-story-new="1">＋ Новая история</button></div>'
        : '') +
      list
    );
  }

  async function loadStories() {
    if (state.mode !== 'remote' || !state.treeId) return;
    try {
      state.stories = await Api.stories(state.treeId);
    } catch (error) {
      state.stories = [];
      toast('Не удалось загрузить истории: ' + error.message);
    }
    state.storiesLoaded = true;
    if (state.section === 'stories') renderSection();
  }

  function openStoryForm(story) {
    if (!canEdit()) {
      toast('Режим «Только просмотр»: изменения недоступны');
      return;
    }
    state.storyEdit = story || null;
    els.storyTitle.textContent = story ? 'Изменить историю' : 'Новая история';
    els.storyError.hidden = true;
    els.storyForm.reset();

    const options = state.family.persons
      .slice()
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ru'))
      .map(
        (person) =>
          '<option value="' + attr(person.id) + '"' +
          (story && story.personId === person.id ? ' selected' : '') + '>' + attr(nameOf(person)) + '</option>'
      )
      .join('');
    els.storyForm.elements.person.innerHTML =
      '<option value="">— без привязки к человеку —</option>' + options;

    if (story) {
      els.storyForm.elements.title.value = story.title || '';
      els.storyForm.elements.body.value = story.body || '';
      els.storyForm.elements.person.value = story.personId || '';
    }

    els.storyDelete.hidden = !story;
    els.storyModal.hidden = false;
    requestAnimationFrame(() => els.storyForm.elements.title.focus());
  }

  function closeStoryForm() {
    els.storyModal.hidden = true;
    state.storyEdit = null;
  }

  async function onStorySubmit(event) {
    event.preventDefault();
    const form = els.storyForm;
    const title = form.elements.title.value.trim();
    const body = form.elements.body.value.trim();
    if (!title && !body) {
      els.storyError.textContent = 'Нужен заголовок или текст истории.';
      els.storyError.hidden = false;
      return;
    }

    const story = {
      id: state.storyEdit ? state.storyEdit.id : null,
      title: title,
      body: body,
      personId: form.elements.person.value
    };

    try {
      await Api.saveStory(state.treeId, story);
      closeStoryForm();
      state.storiesLoaded = false;
      await loadStories();
      toast('История сохранена');
    } catch (error) {
      els.storyError.textContent = error.message;
      els.storyError.hidden = false;
    }
  }

  async function removeStory(story) {
    if (!story) return;
    if (!window.confirm('Удалить историю «' + (story.title || 'Без заголовка') + '»?')) return;
    try {
      await Api.deleteStory(state.treeId, story.id);
      closeStoryForm();
      state.storiesLoaded = false;
      await loadStories();
      toast('История удалена');
    } catch (error) {
      els.storyError.textContent = error.message;
      els.storyError.hidden = false;
    }
  }

  /* ── Публичная карточка человека ─────────────────────────────── */

  async function shareCard(personId) {
    if (state.mode !== 'remote') {
      toast('Ссылка на карточку работает в облачном режиме');
      return;
    }
    try {
      const result = await Api.sharePerson(state.treeId, personId, 30);
      const copied = await copyText(result.url);
      if (!copied) {
        window.prompt('Скопируйте ссылку на карточку (действует 30 дней):', result.url);
      }
      toast(copied ? 'Ссылка на карточку скопирована (30 дней)' : 'Ссылка на карточку создана');
    } catch (error) {
      toast(error.message);
    }
  }

  function renderPublicCard(card) {
    if (card && card.kind === 'tree') {
      const persons = Array.isArray(card.persons) ? card.persons : [];
      const tree = TreeLayout.compute({ persons: persons });
      const svg = I.treeToSvg(tree, { title: card.treeTitle || 'Семейное древо' });
      const data = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      return (
        '<div class="public-card__box public-card__box--wide">' +
          '<p class="public-card__tree">' + attr(card.treeTitle || '') + '</p>' +
          '<h1 class="public-card__name">Древо семьи</h1>' +
          '<p class="view__hint">' + persons.length + ' ' +
            plural(persons.length, 'человек', 'человека', 'человек') + ' · просмотр по ссылке</p>' +
          '<img class="public-card__img" src="' + data + '" alt="Древо семьи">' +
          '<div class="public-card__actions">' +
            '<a class="btn" download="drevo.svg" href="' + data + '">Скачать SVG</a>' +
            '<button type="button" class="btn btn--primary" id="publicCardClose">Открыть своё древо</button>' +
          '</div>' +
          '<p class="screen__hint">Ссылка действует до ' + attr(String(card.expiresAt || '').slice(0, 10)) + '</p>' +
        '</div>'
      );
    }

    const person = card.person || {};
    const name = [person.first, person.last].filter(Boolean).join(' ') || 'Без имени';
    const years = I.yearsText(person) || '';
    const initials = I.initials(person);
    const typeLabel = (type) =>
      type === 'adoptive' ? 'усыновление' : type === 'foster' ? 'неродной' : type === 'divorced' ? 'развелись' : type === 'partners' ? 'партнёры' : '';
    const group = (title, list) =>
      list && list.length
        ? '<p class="section-title">' + title + '</p><div class="chips">' +
          list
            .map(
              (item) =>
                '<span class="chip chip--muted">' + attr(item.name) +
                (item.years ? ' · ' + attr(item.years) : '') +
                (typeLabel(item.type) ? ' · ' + typeLabel(item.type) : '') +
                '</span>'
            )
            .join('') +
          '</div>'
        : '';

    return (
      '<div class="public-card__box">' +
        '<p class="public-card__tree">' + attr(card.treeTitle || 'Семейное древо') + '</p>' +
        '<div class="person-head">' +
          '<div class="person-head__avatar' + (person.sex === 'f' ? ' person-head__avatar--f' : '') + '">' +
            attr(initials) +
          '</div>' +
          '<div>' +
            '<h1 class="public-card__name">' + attr(name) + '</h1>' +
            '<p class="public-card__years">' + attr(years) + '</p>' +
            (person.maiden ? '<p class="person-head__maiden">дев. ' + attr(person.maiden) + '</p>' : '') +
          '</div>' +
        '</div>' +
        '<img class="public-card__qr" src="' + qrUrl(location.href) + '" alt="QR на карточку">' +
        '<dl class="facts">' +
          fact('Рождение', [person.birth, person.birthPlace].filter(Boolean).join(' · ')) +
          fact('Проживание', person.residence) +
          fact('Смерть', [person.death, person.deathPlace].filter(Boolean).join(' · ')) +
          fact('Захоронение', person.burialPlace) +
        '</dl>' +
        (person.bio ? bioBlock(person.bio) : '') +
        group('Родители', card.parents) +
        group('Супруги', card.spouses) +
        group('Дети', card.children) +
        '<div class="public-card__actions">' +
          '<button type="button" class="btn btn--primary" id="publicCardClose">Открыть своё древо</button>' +
        '</div>' +
        '<p class="screen__hint">Карточка открыта по ссылке и действует до ' +
          attr(String(card.expiresAt || '').slice(0, 10)) + '</p>' +
      '</div>'
    );
  }

  async function showPublicCard(token) {
    els.publicCard.hidden = false;
    els.publicCard.innerHTML = '<div class="public-card__box"><p class="view__hint">Загружаю карточку…</p></div>';

    try {
      const card = await Api.publicCard(token);
      els.publicCard.innerHTML = renderPublicCard(card);
    } catch (error) {
      els.publicCard.innerHTML =
        '<div class="public-card__box">' +
        '<h2 class="public-card__name">Ссылка недоступна</h2>' +
        '<p class="view__hint">' + attr(error.message) + '</p>' +
        '<div class="public-card__actions"><button type="button" class="btn btn--primary" id="publicCardClose">Открыть своё древо</button></div>' +
        '</div>';
    }

    const close = document.getElementById('publicCardClose');
    if (close) {
      close.addEventListener('click', () => {
        els.publicCard.hidden = true;
        cleanInviteUrl();
      });
    }
  }

  /* ── Восстановление пароля ──────────────────────────────────── */

  function showRecovery() {
    els.recoveryModal.hidden = false;
    els.recoveryForm.reset();
    els.recoveryError.hidden = true;
    setTimeout(() => els.recoveryForm.elements.password.focus(), 60);
  }

  async function onRecoverySubmit(event) {
    event.preventDefault();
    const form = els.recoveryForm;
    const password = form.elements.password.value;
    const repeat = form.elements.password2.value;

    if (password.length < 8) {
      els.recoveryError.textContent = 'Пароль должен быть не короче 8 символов.';
      els.recoveryError.hidden = false;
      return;
    }
    if (password !== repeat) {
      els.recoveryError.textContent = 'Пароли не совпадают.';
      els.recoveryError.hidden = false;
      return;
    }

    try {
      await Api.updatePassword(password);
      els.recoveryModal.hidden = true;
      toast('Пароль обновлён — вы вошли в аккаунт');
      await boot();
    } catch (error) {
      els.recoveryError.textContent = error.message;
      els.recoveryError.hidden = false;
    }
  }

  /* ── Файлы: резервная копия, GEDCOM ─────────────────────────── */

  function downloadBlob(name, content, type) {
    const blob = new Blob([content], { type: type || 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const todayStamp = () => new Date().toISOString().slice(0, 10);

  async function downloadBackup() {
    try {
      let payload;
      if (state.mode === 'remote') {
        const list = await Api.trees();
        const trees = [];
        for (const tree of list.trees) {
          const data = await Api.getTree(tree.id);
          let stories = [];
          try {
            stories = await Api.stories(tree.id);
          } catch (e) {
            stories = [];
          }
          trees.push({
            id: tree.id,
            title: tree.title,
            role: tree.role,
            version: data.tree.version,
            persons: data.persons,
            stories: stories
          });
        }
        payload = { format: 'drevo-backup-1', exportedAt: new Date().toISOString(), trees: trees };
      } else {
        payload = {
          format: 'drevo-backup-1',
          exportedAt: new Date().toISOString(),
          trees: [
            {
              id: 'local',
              title: state.family.title,
              role: state.role,
              persons: state.family.persons,
              stories: []
            }
          ]
        };
      }
      downloadBlob('drevo-backup-' + todayStamp() + '.json', JSON.stringify(payload, null, 2));
      toast('Копия скачана: ' + payload.trees.length + ' древа(в)' + (state.mode === 'remote' ? ' с историями' : ''));
    } catch (error) {
      toast('Не удалось собрать копию: ' + error.message);
    }
  }

  function exportGedcom() {
    const Gedcom = window.DrevoGedcom;
    if (!Gedcom) {
      toast('Модуль GEDCOM не загружен');
      return;
    }
    const text = Gedcom.toGedcom({ persons: state.family.persons });
    downloadBlob('drevo-' + todayStamp() + '.ged', text, 'text/plain;charset=utf-8');
    toast('GEDCOM скачан — его понимают MyHeritage, Gramps, FamilySearch');
  }


  /* ── Импорт из CSV ───────────────────────────────────────────── */

  function downloadCsvTemplate() {
    const text =
      'Фамилия;Имя;Отчество;Девичья;Пол;Дата рождения;Место рождения;Дата смерти;Место смерти;Примечание;Отец;Мать\n' +
      'Иванов;Пётр;Сергеевич;;М;12.03.1960;Казань;;;инженер;Иванов Сергей;Иванова Анна\n' +
      'Иванов;Сергей;;;М;01.01.1935;Казань;10.10.2001;Казань;;;\n' +
      'Иванова;Анна;Ивановна;;Ж;05.05.1938;Зеленодольск;;;;;';
    downloadBlob('drevo-shablon.csv', '\ufeff' + text, 'text/csv;charset=utf-8');
    toast('Шаблон сохранён — открывается в Excel');
  }

  function pickCsv() {
    if (!canEdit()) {
      toast('Импорт доступен редактору');
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv';
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (file) importCsvFile(file);
    };
    input.click();
  }

  function importCsvFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const persons = I.csvToPersons(String(reader.result));
        if (!persons.length) throw new Error('не нашёл ни одного человека — проверьте заголовки');
        if (!window.confirm('Добавить в это древо ' + persons.length + ' ' + plural(persons.length, 'человека', 'человек', 'человек') + '?')) return;
        pushHistory();
        state.family.persons = state.family.persons.concat(persons);
        save();
        render({ fit: true });
        closeExport();
        toast('Импортировано: ' + persons.length);
      } catch (error) {
        toast('CSV не разобран: ' + error.message);
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  function parseImportedFile(text, fileName) {
    const trimmed = String(text || '').trim();
    if (/\.json$/i.test(fileName || '') || trimmed.startsWith('{')) {
      const data = JSON.parse(trimmed);
      if (!data || !Array.isArray(data.persons)) throw new Error('в архиве нет списка людей');
      return { persons: data.persons, title: data.title || 'Импортированное древо' };
    }
    const parsed = window.DrevoGedcom.fromGedcom(trimmed);
    if (!parsed.persons.length) throw new Error('пустой файл');
    return { persons: parsed.persons, title: 'Импортированное древо' };
  }

  function importGedcom(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        if (!canEdit()) {
          toast('Режим «Только просмотр»: импорт недоступен');
          return;
        }
        const result = parseImportedFile(String(reader.result), file.name);
        const persons = result.persons;
        const intoNew = state.mode === 'remote'
          ? window.confirm(
              'Найдено ' + persons.length + ' человек.\n\n' +
              'ОК — создать из файла НОВОЕ древо.\nОтмена — заменить людей в текущем древе.'
            )
          : false;

        if (intoNew) {
          Api.createTree('Импорт: ' + (file.name || 'древо').replace(/\.[^.]+$/, ''))
            .then(async (created) => {
              await refreshTrees();
              await openTree(created.tree.id);
              state.family.persons = persons;
              state.selectedId = null;
              dirty = true;
              save();
              await flushSave();
              render({ fit: true });
              toast('Создано новое древо: ' + persons.length + ' человек');
            })
            .catch((error) => toast(error.message));
          return;
        }

        pushHistory();
        state.family.persons = persons;
        state.selectedId = null;
        closePanel();
        save();
        render({ fit: true });
        toast('Импортировано ' + persons.length + ' человек');
      } catch (error) {
        toast('Не удалось прочитать файл: ' + error.message);
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  /* ── Объединение дублей ─────────────────────────────────────── */

  function mergeDuplicates(ids) {
    if (!canEdit() || !ids || ids.length < 2) return;
    const names = ids.map((id) => nameOf(personById(id))).join(' / ');
    const ok = window.confirm(
      'Объединить записи: ' + names + '?\n\nСвязи и данные перейдут в первую запись, остальные исчезнут. Ctrl+Z отменит.'
    );
    if (!ok) return;

    pushHistory();
    const keepId = ids[0];
    for (const dropId of ids.slice(1)) {
      state.family.persons = I.mergePersons(state.family.persons, keepId, dropId);
    }
    if (state.selectedId && !personById(state.selectedId)) state.selectedId = null;
    save();
    render();
    toast('Записи объединены');
  }

  /* ── События и хронология ────────────────────────────────────── */

  const EVENT_KINDS = {
    birth: 'Рождение',
    baptism: 'Крещение',
    marriage: 'Брак',
    divorce: 'Развод',
    move: 'Переезд',
    education: 'Обучение',
    service: 'Служба',
    work: 'Работа',
    death: 'Смерть',
    burial: 'Похороны',
    other: 'Событие'
  };

  const kindLabel = (kind) => EVENT_KINDS[kind] || EVENT_KINDS.other;

  function niceDateFromParts(day, month, year) {
    const dd = String(day || '').trim();
    const mm = String(month || '').trim();
    const yy = String(year || '').trim();
    if (!yy) return '';
    if (dd && mm) return String(dd).padStart(2, '0') + '.' + String(mm).padStart(2, '0') + '.' + yy;
    if (mm) return String(mm).padStart(2, '0') + '.' + yy;
    return yy;
  }

  function parseDateParts(text) {
    const value = String(text || '').replace(/^(ок\.?|до|после)\s*/i, '').trim();
    const full = /^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{3,4})$/.exec(value);
    if (full) return { day: String(Number(full[1])), month: String(Number(full[2])), year: full[3] };
    const monthOnly = /^(\d{1,2})[.\-/](\d{3,4})$/.exec(value);
    if (monthOnly) return { day: '', month: String(Number(monthOnly[1])), year: monthOnly[2] };
    const yearOnly = /^(\d{3,4})$/.exec(value);
    if (yearOnly) return { day: '', month: '', year: yearOnly[1] };
    return { day: '', month: '', year: '', text: text || '' };
  }

  function fillEventMentions(selectedId) {
    const select = document.getElementById('eventMention');
    if (!select) return;
    select.innerHTML =
      '<option value="">— никто —</option>' +
      state.family.persons
        .slice()
        .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ru'))
        .map((person) => '<option value="' + attr(person.id) + '"' + (person.id === selectedId ? ' selected' : '') + '>' + attr(nameOf(person)) + '</option>')
        .join('');
  }

  function renderEventMainChip(personId) {
    const box = document.getElementById('eventMainChip');
    if (!box) return;
    const person = personById(personId);
    if (!person) {
      box.innerHTML = '<span class="event-main__sub">Главная персона не выбрана</span>';
      return;
    }
    box.innerHTML =
      '<span class="event-main__avatar' + (person.sex === 'f' ? ' relations-avatar--f' : '') + '">' + attr(initialsOf(person)) + '</span>' +
      '<span><span class="event-main__sub">Главная персона</span><br>' +
      '<span class="event-main__name">' + attr(nameOf(person)) + '</span>' +
      (person.birth ? '<br><span class="event-main__sub">' + attr(person.birth) + '</span>' : '') + '</span>';
  }

  function openEventForm(personId, event) {
    if (!canEdit()) {
      toast('Режим «Только просмотр»: изменения недоступны');
      return;
    }
    state.eventEdit = event || null;
    els.eventTitle.textContent = event ? 'Изменить событие' : 'Новое событие';
    els.eventHint.textContent = personId ? 'Человек: ' + nameOf(personById(personId)) : '';
    els.eventError.hidden = true;
    els.eventForm.reset();
    state.eventPersonId = personId || '';

    const daySelect = document.getElementById('eventDay');
    if (daySelect && daySelect.options.length <= 1) {
      let options = '<option value="">—</option>';
      for (let day = 1; day <= 31; day += 1) options += '<option value="' + day + '">' + day + '</option>';
      daySelect.innerHTML = options;
    }
    fillEventMentions(personId);
    renderEventMainChip(personId);

    const form = els.eventForm;
    if (event) {
      form.elements.kind.value = event.kind || 'other';
      const parts = parseDateParts(event.date || '');
      form.elements.dateType.value = /^(ок|до|после)/i.test(String(event.date || '')) ? 'about' : 'exact';
      form.elements.day.value = parts.day || '';
      form.elements.month.value = parts.month || '';
      form.elements.year.value = parts.year || '';
      form.elements.place.value = event.place || '';
      form.elements.note.value = event.note || '';
      form.elements.tags.value = (event.tags || []).join(', ');
    } else {
      form.elements.kind.value = 'marriage';
      const birth = personById(personId) ? parseDateParts(personById(personId).birth) : { day: '', month: '', year: '' };
      if (birth.year) form.elements.year.value = birth.year;
    }

    els.eventModal.hidden = false;
    requestAnimationFrame(() => form.elements.kind.focus());
  }

  function closeEventForm() {
    els.eventModal.hidden = true;
    state.eventEdit = null;
  }

  async function onEventSubmit(event) {
    event.preventDefault();
    const form = els.eventForm;
    const parts = { day: form.elements.day.value, month: form.elements.month.value, year: form.elements.year.value };
    let dateText = niceDateFromParts(parts.day, parts.month, parts.year);
    const dateType = form.elements.dateType.value;
    if (dateText && dateType === 'about') dateText = 'ок. ' + dateText;
    if (dateText && dateType === 'before') dateText = 'до ' + dateText;
    if (dateText && dateType === 'after') dateText = 'после ' + dateText;

    const tags = String(form.elements.tags.value || '')
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 10);
    const mention = form.elements.mention ? form.elements.mention.value : '';
    const mentions = mention && mention !== state.eventPersonId ? [mention] : [];

    const data = {
      id: state.eventEdit ? state.eventEdit.id : null,
      personId: state.eventPersonId || mention || '',
      kind: form.elements.kind.value,
      date: dateText,
      place: form.elements.place.value.trim(),
      note: form.elements.note.value.trim(),
      mentions: mentions,
      tags: tags
    };

    if (!data.date && !data.place && !data.note && !data.personId) {
      els.eventError.textContent = 'Заполните дату, место или выберите человека.';
      els.eventError.hidden = false;
      return;
    }

    try {
      await Api.saveEvent(state.treeId, data);
      closeEventForm();
      state.extrasLoaded = false;
      await loadExtras();
      if (!els.modal.hidden && state.ctx && state.ctx.personId) {
        renderEditorEvents(personById(state.ctx.personId));
      }
      if (state.section === 'timeline' || state.section === 'calendar') renderSection();
      toast('Событие сохранено');
    } catch (error) {
      els.eventError.textContent = error.message;
      els.eventError.hidden = false;
    }
  }

  async function removeEvent(event) {
    if (!event) return;
    if (!window.confirm('Удалить событие «' + kindLabel(event.kind) + ' ' + (event.date || '') + '»?')) return;
    try {
      await Api.deleteEvent(state.treeId, event.id);
      state.extrasLoaded = false;
      await loadExtras();
      toast('Событие удалено');
    } catch (error) {
      toast(error.message);
    }
  }


  /* ── Правки редакторов ───────────────────────────────────────── */

  async function loadPending() {
    if (state.mode !== 'remote') {
      state.pending = [];
      state.pendingLoaded = true;
      return;
    }
    try {
      state.pending = await Api.pendingList(state.treeId);
    } catch (e) {
      state.pending = [];
    }
    state.pendingLoaded = true;
  }

  function renderPendingSection() {
    if (state.mode !== 'remote') {
      return '<p class="view__hint">Правки хранятся в облаке — нужен вход в аккаунт.</p>';
    }
    if (state.role !== 'owner') {
      return '<p class="view__hint">Список правок виден владельцу древа.</p>';
    }
    if (!state.pendingLoaded) {
      loadPending().then(() => renderSection());
      return '<p class="view__hint">Загружаю правки…</p>';
    }
    const list = state.pending || [];
    if (!list.length) {
      return '<p class="view__hint">Нет правок на подтверждение. Включите режим в окне «Доступ» — и правки редакторов будут приходить сюда.</p>';
    }
    return (
      '<p class="view__hint">Правок: ' + list.length + '. Проверьте изменения и примите или отклоните.</p>' +
      '<div class="editor__list">' +
      list
        .map((change) => {
          const person = personById(change.personId);
          const payload = change.payload || {};
          const diff = ['last', 'first', 'middle', 'birth', 'death', 'birthPlace', 'note']
            .filter((key) => payload[key])
            .map((key) => key + ': ' + payload[key])
            .join(' · ');
          return (
            '<div class="pending-card">' +
              '<div class="pending-card__head">' +
                '<b>' + attr((payload.last || '') + ' ' + (payload.first || '')).trim() + '</b>' +
                '<span>' + attr(change.authorName || 'редактор') + '</span>' +
              '</div>' +
              '<div class="pending-card__body">' + attr(diff) + '</div>' +
              '<div class="pending-card__actions">' +
                '<button type="button" class="btn btn--primary" data-pending-approve="' + attr(change.id) + '">Принять</button>' +
                '<button type="button" class="btn" data-pending-reject="' + attr(change.id) + '">Отклонить</button>' +
              '</div>' +
            '</div>'
          );
        })
        .join('') +
      '</div>'
    );
  }

  async function approvePending(id) {
    const change = (state.pending || []).find((item) => item.id === id);
    if (!change) return;
    const payload = change.payload || {};
    const person = personById(change.personId);
    if (person) {
      Object.assign(person, payload);
    } else {
      state.family.persons.push(
        Object.assign({ id: 'p' + Date.now().toString(36), parents: [], spouses: [] }, payload)
      );
    }
    dirty = true;
    save();
    await flushSave();
    await Api.dropPending(id);
    await loadPending();
    render();
    renderSection();
    toast('Правка принята');
  }

  async function rejectPending(id) {
    await Api.dropPending(id);
    await loadPending();
    renderSection();
    toast('Правка отклонена');
  }

  function renderTimelineSection() {
    const persons = state.family.persons;
    const items = [
      {
        act: 'invite',
        label: 'Пригласить на сайт',
        icon: '✈',
        show: state.mode === 'remote' && state.role === 'owner'
      },
      { act: 'delete', label: 'Удалить эту персону', icon: '🗑', show: canEdit(), danger: true },
      {
        act: 'main',
        label: 'Сделать главной персоной',
        icon: '⚓',
        show: canEdit(),
        tip: 'Родство будет считаться от него'
      },
      { act: 'branch', label: 'Перестроить древо от этой персоны', icon: '🌿' },
      { act: 'relations', label: 'Редактировать связи', icon: '✎', tip: 'Родители, супруги и дети — справа в карточке' }
    ].filter((item) => item.show !== false);

    els.cardMenu.innerHTML = items
      .map(
        (item) =>
          '<button type="button" role="menuitem" class="card-menu__item' +
          (item.danger ? ' card-menu__item--danger' : '') +
          '" data-menu-act="' + item.act + '"' +
          (item.tip ? ' data-tip="' + attr(item.tip) + '"' : '') + '>' +
          (item.icon ? '<span class="card-menu__icon">' + item.icon + '</span>' : '') +
          '<span>' + item.label + '</span></button>'
      )
      .join('');

    els.cardMenu.hidden = false;
    const rect = els.cardMenu.getBoundingClientRect();
    const box = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
    let left = box ? box.left : window.innerWidth / 2;
    let top = box ? box.bottom + 6 : window.innerHeight / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - rect.width - 8));
    top = Math.max(8, Math.min(top, window.innerHeight - rect.height - 8));
    els.cardMenu.style.left = Math.round(left) + 'px';
    els.cardMenu.style.top = Math.round(top) + 'px';
  }



  /* ── Подсказки при наведении ────────────────────────────────── */

  function bindTooltips() {
    const tip = els.tip;
    let current = null;

    const hide = () => {
      current = null;
      tip.hidden = true;
    };

    const show = (element) => {
      const text = element.getAttribute('data-tip');
      if (!text) return;
      if (current === element && !tip.hidden) return;
      current = element;
      tip.textContent = text;
      tip.hidden = false;
      const rect = element.getBoundingClientRect();
      const width = tip.offsetWidth;
      const height = tip.offsetHeight;
      let left = rect.left + rect.width / 2 - width / 2;
      let top = rect.bottom + 8;
      if (top + height > window.innerHeight - 8) top = rect.top - height - 8;
      left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
      top = Math.max(8, top);
      tip.style.left = Math.round(left) + 'px';
      tip.style.top = Math.round(top) + 'px';
    };

    document.addEventListener('pointerover', (event) => {
      const element = event.target.closest('[data-tip]');
      if (element) show(element);
    });
    document.addEventListener('pointerout', (event) => {
      const element = event.target.closest('[data-tip]');
      if (element && element === current) hide();
    });
    document.addEventListener('focusin', (event) => {
      const element = event.target.closest('[data-tip]');
      if (element) show(element);
    });
    document.addEventListener('focusout', hide);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    els.canvas.addEventListener('pointerdown', hide);
  }

  /* ── Настройки отображения ──────────────────────────────────── */

  const SETTINGS_KEY = 'drevo.settings.v1';

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      for (const key of Object.keys(state.settings)) {
        if (typeof data[key] === 'boolean') state.settings[key] = data[key];
      }
    } catch (e) {
      /* ignore */
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    } catch (e) {
      /* ignore */
    }
  }

  function openSettings() {
    for (const input of els.settingsModal.querySelectorAll('[data-setting]')) {
      input.checked = !!state.settings[input.dataset.setting];
    }
    els.settingsModal.hidden = false;
  }

  /* ── Тема ────────────────────────────────────────────────────── */

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (e) {
      /* ignore */
    }
  }

  function readTheme() {
    try {
      return (
        localStorage.getItem(THEME_KEY) ||
        (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      );
    } catch (e) {
      return 'light';
    }
  }

  /* ── Экспорт / импорт / пример ───────────────────────────────── */

  function exportJson() {
    const payload = {
      title: state.family.title || 'Семейное древо',
      exportedAt: new Date().toISOString(),
      format: 'drevo-1',
      persons: state.family.persons
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'drevo-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Файл с деревом скачан');
  }

  function importJson(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        const persons = Array.isArray(data) ? data : data && data.persons;
        if (!Array.isArray(persons) || !persons.length) throw new Error('нет массива persons');
        const cleaned = persons
          .filter((p) => p && p.id && (p.first || p.last))
          .map((p) => ({
            id: String(p.id),
            first: p.first || '',
            last: p.last || '',
            maiden: p.maiden || '',
            sex: p.sex === 'f' ? 'f' : 'm',
            birth: p.birth || '',
            birthPlace: p.birthPlace || '',
            death: p.death || '',
            deathPlace: p.deathPlace || '',
            bio: p.bio || '',
            parents: Array.isArray(p.parents) ? p.parents.map(String) : [],
            spouses: Array.isArray(p.spouses)
              ? p.spouses.map((s) => (typeof s === 'string' ? s : s && String(s.id))).filter(Boolean)
              : []
          }));
        if (!cleaned.length) throw new Error('пустой файл');
        pushHistory();
        state.family = { title: (data && data.title) || state.family.title || 'Семейное древо', persons: cleaned };
        state.selectedId = null;
        closePanel();
        save();
        render({ fit: true });
        toast('Загружено ' + cleaned.length + ' ' + plural(cleaned.length, 'человек', 'человека', 'человек'));
      } catch (e) {
        toast('Не удалось прочитать файл: ' + e.message);
      }
    };
    reader.readAsText(file);
  }

  function loadDemoFamily() {
    if (!canEdit()) return;
    const hasPeople = state.family.persons.length > 0;
    const question = hasPeople
      ? 'Заменить текущее содержимое древа примером семьи? Действие можно отменить через Ctrl+Z.'
      : 'Загрузить пример семьи (20 человек, 5 поколений)?';
    if (!window.confirm(question)) return;
    pushHistory();
    state.family = clone(window.DEMO_FAMILY);
    state.selectedId = null;
    closePanel();
    save();
    render({ fit: true });
    toast('Загружен пример семьи');
  }

  /* ── Сервер: вход, деревья, синхронизация, доступ ────────────── */

  const Api = window.DrevoApi;

  function setSaveStatus(text, kind) {
    if (state.mode !== 'remote') return;
    els.saveStatus.textContent = text || '';
    els.saveStatus.dataset.kind = kind || '';
    els.saveStatus.hidden = !text;
  }

  let saveTimer = 0;
  let dirty = false;
  let saveChain = Promise.resolve();

  function scheduleRemoteSave() {
    if (!state.treeId || !canEdit()) return;
    dirty = true;
    setSaveStatus('Сохранение…', 'pending');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = 0;
      queueSave();
    }, 450);
  }

  /** Последовательная очередь: два сохранения никогда не идут параллельно. */
  function queueSave() {
    saveChain = saveChain.then(runSave).catch(() => {});
    return saveChain;
  }

  const draftKey = (treeId) => 'drevo.draft.' + treeId;


  /* ── Офлайн-режим: кэш древа и правки без сети ───────────────── */

  const cacheKey = (treeId) => 'drevo.cache.' + treeId;

  function saveTreeCache() {
    if (state.mode !== 'remote' || !state.treeId) return;
    try {
      localStorage.setItem(
        cacheKey(state.treeId),
        JSON.stringify({
          at: Date.now(),
          title: state.family.title,
          role: state.role,
          version: state.version,
          persons: state.family.persons
        })
      );
    } catch (e) {
      /* переполнение — не критично */
    }
  }

  function readTreeCache(treeId) {
    try {
      const raw = localStorage.getItem(cacheKey(treeId));
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data && Array.isArray(data.persons) ? data : null;
    } catch (e) {
      return null;
    }
  }

  function startOffline(treeId) {
    const cached = readTreeCache(treeId);
    if (!cached) return false;
    state.mode = 'remote';
    state.offline = true;
    state.treeId = treeId;
    state.role = cached.role || 'owner';
    state.version = cached.version || null;
    state.family = { title: cached.title || 'Семейное древо', persons: cached.persons };
    state.members = [];
    state.events = [];
    state.comments = [];
    state.stories = [];
    state.history = [];
    state.trash = [];
    state.extrasLoaded = true;
    state.selectedId = null;
    loadCollapsed();
    applyMode();
    renderAccount();
    renderTreeSwitcher();
    render({ fit: true });
    setSaveStatus('Офлайн-режим · правки сохранятся локально', 'pending');
    toast('Нет сети: открыл сохранённую копию древа. Правки применятся, когда сеть вернётся.');
    return true;
  }

  function syncOfflineChanges() {
    if (!state.offline || !state.treeId) return;
    const draft = takeDraft(state.treeId);
    if (!draft) return;
    Api.getTree(state.treeId)
      .then((data) => {
        state.version = data.tree.version;
        state.offline = false;
        state.family.persons = draft.persons;
        dirty = true;
        setSaveStatus('Синхронизация…', 'pending');
        save();
        flushSave().then(() => {
          dropDraft(state.treeId);
          toast('Правки с офлайна отправлены в облако');
        });
      })
      .catch(() => {});
  }

  function saveDraft(treeId) {
    try {
      localStorage.setItem(
        draftKey(treeId),
        JSON.stringify({ at: Date.now(), persons: state.family.persons })
      );
      return true;
    } catch (e) {
      return false;
    }
  }

  function takeDraft(treeId) {
    try {
      const raw = localStorage.getItem(draftKey(treeId));
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data && Array.isArray(data.persons) ? data : null;
    } catch (e) {
      return null;
    }
  }

  function dropDraft(treeId) {
    try {
      localStorage.removeItem(draftKey(treeId));
    } catch (e) {
      /* ignore */
    }
  }

  async function runSave() {
    if (state.mode !== 'remote' || !state.treeId || !dirty) return;
    const treeId = state.treeId;
    const version = state.version;
    const persons = state.family.persons;
    dirty = false;
    setSaveStatus('Сохранение…', 'pending');
    try {
      const result = await Api.saveTree(treeId, version, persons);
      if (state.treeId !== treeId) return; // пользователь уже переключил древо
      state.version = result.version;
      dropDraft(treeId);
      saveTreeCache();
      state.extrasLoaded = false;
      setSaveStatus(dirty ? 'Сохранение…' : 'Сохранено', dirty ? 'pending' : 'ok');
    } catch (error) {
      if (state.treeId !== treeId) return;
      if (dirty === false) dirty = true; // остались несохранённые правки — повторим позже
      if (error.status === 409) {
        setSaveStatus('Конфликт версий', 'error');
        toast('Древо изменили в другом окне. Загружаю свежую версию.');
        await openTree(treeId);
      } else {
        setSaveStatus('Не сохранено', 'error');
        toast(
          error.status === 403 || error.status === 401
            ? error.message
            : 'Не удалось сохранить: ' + error.message
        );
      }
    }
  }

  /** Дописать несохранённые правки перед сменой древа или уходом со страницы. */
  async function flushSave() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (state.mode !== 'remote' || !dirty) return;
    await queueSave();
    if (dirty) await queueSave();
  }

  function readInviteToken() {
    try {
      const fromQuery = new URLSearchParams(location.search).get('invite');
      if (fromQuery) return fromQuery.trim();

      const fromPath = location.pathname.match(/\/join\/([A-Za-z0-9_-]{8,})/);
      if (fromPath) return fromPath[1];

      const hash = String(location.hash || '').replace(/^#\/?/, '');
      const fromHash = /(?:^|[?&])invite=([A-Za-z0-9_-]{8,})/.exec(hash);
      if (fromHash) return fromHash[1];

      return null;
    } catch (e) {
      return null;
    }
  }

  function cleanInviteUrl() {
    try {
      // возвращаемся к адресу приложения без токена и без привязки к домену
      history.replaceState(null, '', new URL('.', location.href).href);
    } catch (e) {
      /* ignore */
    }
  }

  async function loadInviteInfo(token) {
    try {
      const info = await Api.inviteInfo(token);
      state.invite = info;
      els.inviteBanner.hidden = false;
      els.inviteBanner.classList.toggle('is-error', !info.valid);
      els.inviteBanner.textContent = info.valid
        ? 'Вас приглашают в древо «' + info.treeTitle + '» · роль «' + roleLabel(info.role) + '»'
        : 'Срок этого приглашения истёк — попросите владельца древа создать новую ссылку';
    } catch (error) {
      state.inviteToken = null;
      els.inviteBanner.hidden = false;
      els.inviteBanner.classList.add('is-error');
      els.inviteBanner.textContent = 'Приглашение не найдено или отозвано';
    }
  }

  async function acceptInvite(token) {
    try {
      const result = await Api.acceptInvite(token);
      toast(
        result.alreadyMember
          ? 'У вас уже есть доступ к древу «' + result.treeTitle + '»'
          : 'Доступ к древу «' + result.treeTitle + '» получен: ' + roleLabel(result.role)
      );
      return result;
    } catch (error) {
      toast(error.message);
      return null;
    }
  }

  /* ── Экран входа ─────────────────────────────────────────────── */

  function updateAuthUi() {
    if (els.authCodeBlock) els.authCodeBlock.hidden = !state.awaitingCode;
    const mode = state.authTab;
    const register = mode === 'register';
    const recover = mode === 'recover';

    els.authTitle.textContent = recover
      ? 'Восстановление пароля'
      : register
        ? 'Создать аккаунт'
        : 'Вход в аккаунт';
    els.authSub.textContent = recover
      ? 'Пришлём ссылку на вашу почту — по ней можно задать новый пароль.'
      : register
        ? 'Один аккаунт — ваш семейный архив. Родных пригласите ссылкой.'
        : 'Войдите, чтобы открыть своё древо или принять приглашение.';
    els.nameField.hidden = !register;
    els.authForm.elements.password.parentElement.hidden = recover;
    els.authForgot.hidden = recover || register;
    els.authSubmit.textContent = recover ? 'Прислать ссылку' : register ? 'Создать аккаунт' : 'Войти';
    els.authSwitch.textContent = recover
      ? 'Вернуться ко входу'
      : register
        ? 'У меня уже есть аккаунт'
        : 'Зарегистрироваться';
    els.authSwitchText.textContent = recover ? 'Вспомнили пароль?' : register ? 'Уже зарегистрированы?' : 'Ещё нет аккаунта?';
    els.authForm.elements.password.setAttribute(
      'autocomplete',
      register ? 'new-password' : 'current-password'
    );
    els.authError.hidden = true;
  }

  function showAuth(tab) {
    state.mode = 'remote';
    if (tab) state.authTab = tab;
    els.authScreen.hidden = false;
    document.body.classList.add('is-auth');
    closePanel();
    updateAuthUi();
    setTimeout(() => {
      if (els.authForm.elements.email) els.authForm.elements.email.focus();
    }, 60);
  }

  function hideAuth() {
    els.authScreen.hidden = true;
    document.body.classList.remove('is-auth');
  }

  async function onAuthSubmit(event) {
    event.preventDefault();
    const form = els.authForm;
    const mode = state.authTab;
    const register = mode === 'register';
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    const name = form.elements.name.value.trim();

    els.authError.hidden = true;
    els.authError.classList.remove('is-info');

    const fail = (message) => {
      els.authError.textContent = message;
      els.authError.hidden = false;
    };

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      fail('Укажите почту вида name@mail.ru');
      return;
    }
    if (mode !== 'recover' && String(password).length < 6) {
      fail('Пароль должен быть не короче 6 символов');
      return;
    }
    if (register) {
      const words = name.split(/\s+/).filter(Boolean);
      if (words.length < 2) {
        fail('Укажите настоящее имя и фамилию — так вас увидят родные в древе');
        form.elements.name.focus();
        return;
      }
      if (!/^[А-Яа-яЁёA-Za-z\-\s]{2,60}$/.test(name)) {
        fail('Имя и фамилия — только буквы, пробел и дефис');
        form.elements.name.focus();
        return;
      }
    }

    els.authSubmit.disabled = true;
    const label = els.authSubmit.textContent;
    els.authSubmit.textContent = mode === 'recover' ? 'Отправляю…' : register ? 'Создаю…' : 'Вхожу…';

    try {
      if (mode === 'recover') {
        await Api.recover(email);
        els.authError.classList.add('is-info');
        els.authError.textContent =
          'Письмо отправлено на ' + email + '. Откройте ссылку из письма — она приведёт на этот сайт, где можно задать новый пароль.';
        els.authError.hidden = false;
        return;
      }

      const result = register
        ? await Api.register(email, password, name)
        : await Api.login(email, password);

      if (result && result.needsConfirmation) {
        state.authTab = 'login';
        updateAuthUi();
        els.authError.classList.add('is-info');
        els.authError.textContent =
          'Аккаунт создан. Мы отправили письмо на ' + email + ' — подтвердите адрес и войдите. Письма от Supabase иногда попадают в «Спам».';
        els.authError.hidden = false;
        els.authResend.hidden = false;
        els.authResend.dataset.email = email;
        els.authCodeBlock.hidden = false;
        els.authCodeHint.textContent =
          'Письмо с кодом отправлено на ' + email + '. Введите 6 цифр (если в письме только ссылка — просто нажмите её).';
        els.authCode.value = '';
        els.authCode.dataset.email = email;
        state.awaitingCode = email;
        els.authCode.focus();
        return;
      }

      state.user = result.user;
      state.trees = result.trees;
      hideAuth();
      const draft = takeDraft(id);
      if (draft) {
        const when = new Date(draft.at).toLocaleString('ru-RU');
        if (window.confirm('Есть правки, сохранённые без сети (' + when + '). Применить их к древу?')) {
          state.family.persons = draft.persons;
          dirty = true;
        } else {
          dropDraft(id);
        }
      }
      applyMode();
      renderAccount();
      renderTreeSwitcher();

      if (state.inviteToken) {
        const token = state.inviteToken;
        state.inviteToken = null;
        const accepted = await acceptInvite(token);
        cleanInviteUrl();
        els.inviteBanner.hidden = true;
        await refreshTrees();
        if (accepted) {
          await openTree(accepted.treeId);
          return;
        }
      }

      let target = null;
      try {
        target = localStorage.getItem(LAST_TREE_KEY);
      } catch (e) {
        target = null;
      }
      if (!target || !state.trees.some((t) => t.id === target)) {
        target = state.trees[0] ? state.trees[0].id : null;
      }
      if (!target) {
        await createTree();
        return;
      }
      await openTree(target);
    } catch (error) {
      els.authError.textContent = error.message || 'Не удалось войти';
      els.authError.hidden = false;
    } finally {
      els.authSubmit.disabled = false;
      els.authSubmit.textContent = label;
    }
  }

  /* ── Деревья ─────────────────────────────────────────────────── */

  async function refreshTrees() {
    const me = await Api.me();
    state.user = me.user;
    state.trees = me.trees;
    renderAccount();
    renderTreeSwitcher();
  }

  async function openTree(id) {
    if (!id) return false;
    // не теряем несохранённые правки при переключении на другое древо
    if (state.mode === 'remote' && state.treeId && state.treeId !== id) {
      await flushSave();
    }
    setSaveStatus('Загрузка…', 'pending');
    try {
      const data = await Api.getTree(id);
      state.mode = 'remote';
      state.family = { title: data.tree.title, persons: data.persons };
      state.role = data.tree.role;
      state.version = data.tree.version;
      state.treeId = data.tree.id;
      state.members = data.members || [];
      state.hideLiving = !!data.tree.hideLiving;
      state.moderate = false;
      Api.treeFlags(id)
        .then((flags) => {
          state.moderate = !!flags.moderate;
          if (state.selectedId) renderPanel();
        })
        .catch(() => {});
      state.events = [];
      state.comments = [];
      state.history = [];
      state.trash = [];
      state.extrasLoaded = false;
      state.selectedId = null;
      state.history = [];
      state.treeFilter = { status: 'all', surname: '', branchId: null, mode: 'all', depth: 7 };
      loadCollapsed();
      state.sourcesLoaded = false;
      state.sources = [];
      dirty = false;
      closePanel();
      try {
        localStorage.setItem(LAST_TREE_KEY, id);
      } catch (e) {
        /* ignore */
      }
      applyMode();
      renderAccount();
      renderTreeSwitcher();
      render({ fit: true });
      setSaveStatus('Сохранено', 'ok');
      state.offline = false;
      saveTreeCache();
      setTimeout(maybeWeeklyDigest, 1500);
      loadExtras();
      return true;
    } catch (error) {
      setSaveStatus('', '');
      toast(error.message);
      if (error.status === 401) showAuth('login');
      if (error.status === 404) {
        state.trees = state.trees.filter((t) => t.id !== id);
        renderTreeSwitcher();
      }
      return false;
    }
  }

  async function createTree() {
    try {
      const result = await Api.createTree('Семейное древо');
      state.trees = result.trees;
      renderTreeSwitcher();
      await openTree(result.tree.id);
      toast('Новое древо создано');
    } catch (error) {
      toast(error.message);
    }
  }

  async function renameCurrentTree() {
    if (state.mode !== 'remote' || state.role !== 'owner') return;
    const next = window.prompt('Название древа', state.family.title || '');
    if (next === null) return;
    const title = next.trim();
    if (!title) return;
    try {
      await Api.renameTree(state.treeId, title);
      state.family.title = title;
      els.title.textContent = title;
      document.title = title + ' — Древо семьи';
      await refreshTrees();
      toast('Название сохранено');
    } catch (error) {
      toast(error.message);
    }
  }

  async function deleteCurrentTree() {
    if (state.mode !== 'remote' || state.role !== 'owner') return;
    const ok = window.confirm(
      'Удалить древо «' + state.family.title + '» со всеми людьми и доступом?\nОтменить это будет нельзя.'
    );
    if (!ok) return;
    try {
      await Api.deleteTree(state.treeId);
      closeShare();
      await refreshTrees();
      if (state.trees.length) await openTree(state.trees[0].id);
      else await createTree();
    } catch (error) {
      toast(error.message);
    }
  }

  async function logout() {
    try {
      await Api.logout();
    } catch (e) {
      /* всё равно выходим */
    }
    state.user = null;
    state.trees = [];
    state.members = [];
    state.treeId = null;
    state.version = 1;
    state.family = { title: 'Семейное древо', persons: [] };
    state.selectedId = null;
    els.accountMenu.hidden = true;
    closeShare();
    render();
    showAuth('login');
  }

  /* ── Доступ: участники и приглашения ─────────────────────────── */

  function renderMembers() {
    if (!state.members.length) {
      els.membersList.innerHTML = '<p class="members__empty">Пока только вы.</p>';
      return;
    }
    const isOwner = state.role === 'owner';
    els.membersList.innerHTML = state.members
      .map((m) => {
        const mine = state.user && m.id === state.user.id;
        const canManage = isOwner && m.role !== 'owner' && !mine;
        const control = canManage
          ? '<select class="role-select" data-member="' + attr(m.id) + '" aria-label="Роль участника">' +
              '<option value="editor"' + (m.role === 'editor' ? ' selected' : '') + '>Редактор</option>' +
              '<option value="viewer"' + (m.role === 'viewer' ? ' selected' : '') + '>Только просмотр</option>' +
            '</select>' +
            '<button type="button" class="icon-btn icon-btn--danger" data-remove="' + attr(m.id) +
            '" title="Убрать доступ">×</button>'
          : '<span class="role-pill role-pill--' + attr(m.role) + '">' + roleLabel(m.role) + '</span>';
        return (
          '<div class="member">' +
            '<span class="member__avatar' + (mine ? ' member__avatar--mine' : '') + '">' +
              attr(initialsFromName(m.name || m.email)) +
            '</span>' +
            '<span class="member__info">' +
              '<span class="member__name">' + attr(m.name || m.email) + (mine ? ' · вы' : '') + '</span>' +
              '<span class="member__email">' + attr(m.email) + '</span>' +
            '</span>' +
            control +
          '</div>'
        );
      })
      .join('');
  }

  async function refreshMembers() {
    try {
      const result = await Api.members(state.treeId);
      state.members = result.members;
      renderMembers();
    } catch (e) {
      /* не критично: показываем то, что уже есть */
    }
  }

  function openShare() {
    if (state.mode !== 'remote') {
      toast('Доступ настраивается в облачной версии — сейчас локальный режим');
      return;
    }
    els.shareModal.hidden = false;
    setShareTab('share');
    const moderateRow = document.getElementById('moderateRow');
    moderateRow.hidden = state.role !== 'owner';
    const moderateInput = document.getElementById('treeModerate');
    moderateInput.checked = !!state.moderate;
    moderateInput.onchange = () => {
      Api.setModerate(state.treeId, moderateInput.checked)
        .then(() => {
          state.moderate = moderateInput.checked;
          toast(state.moderate ? 'Правки редакторов будут на подтверждении' : 'Правки применяются сразу');
        })
        .catch((error) => {
          moderateInput.checked = !moderateInput.checked;
          toast(error.message);
        });
    };
    els.inviteLink.hidden = true;
    els.inviteUrl.value = '';
    els.privateUrl = new URL('.', location.href).href;
    document.getElementById('btnDeleteTree').hidden = state.role !== 'owner';
    const canInvite = state.role === 'owner';
    els.inviteEmail.disabled = !canInvite;
    els.btnInviteEmail.disabled = !canInvite;
    els.inviteEmail.placeholder = canInvite ? 'Пригласите по email' : 'Приглашать может только владелец';
    els.shareHint.textContent =
      state.role === 'owner'
        ? 'Владелец приглашает людей и выдаёт права: редактор добавляет и меняет людей, зритель только смотрит.'
        : state.role === 'editor'
          ? 'Вы редактор: можете добавлять и менять людей. Права выдаёт владелец.'
          : 'Вы видите древо в режиме «Только просмотр» — без права что-то менять.';
    els.privacyLiving.checked = !!state.hideLiving;
    els.privacyLiving.disabled = state.role !== 'owner';
    els.btnShareTree.hidden = state.role === 'viewer';
    renderMembers();
    refreshMembers();
  }

  function closeShare() {
    els.shareModal.hidden = true;
  }

  async function copyText(value) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch (e) {
      /* ниже — запасной вариант */
    }
    try {
      const area = document.createElement('textarea');
      area.value = value;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.focus();
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch (e) {
      return false;
    }
  }


  function setShareTab(tab) {
    for (const button of els.shareTabs.querySelectorAll('[data-share-tab]')) {
      button.classList.toggle('is-active', button.dataset.shareTab === tab);
    }
    for (const pane of els.shareModal.querySelectorAll('[data-share-pane]')) {
      pane.hidden = pane.dataset.sharePane !== tab;
    }
  }

  function inviteMailLink(email, url, role) {
    const title = (state.family && state.family.title) || 'семейное древо';
    const subject = 'Приглашение в древо «' + title + '»';
    const roleText = role === 'editor' ? 'с правом редактирования' : 'с правом просмотра';
    const body =
      'Здравствуйте!\n\n' +
      'Вас приглашают в семейное древо «' + title + '» ' + roleText + '.\n' +
      'Откройте ссылку, зарегистрируйтесь — и древо появится в вашем списке:\n\n' +
      url + '\n\n' +
      'Ссылка действует 7 дней.';
    return 'mailto:' + encodeURIComponent(email || '') +
      '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(body);
  }

  async function inviteByEmail() {
    if (state.role !== 'owner' || state.mode !== 'remote') {
      toast('Приглашать может владелец древа в облачном режиме');
      return;
    }
    const email = String(els.inviteEmail.value || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      toast('Укажите почту вида name@mail.ru');
      els.inviteEmail.focus();
      return;
    }
    els.btnInviteEmail.disabled = true;
    try {
      const result = await Api.createInvite(state.treeId, els.inviteRole.value);
      els.inviteUrl.value = result.url;
      els.inviteLink.hidden = false;
      const copied = await copyText(result.url);
      if (mailReady()) {
        const inviter = (state.user && state.user.name) || (state.user && state.user.email) || 'родственник';
        const roleText = els.inviteRole.value === 'editor' ? 'с правом редактирования' : 'с правом просмотра';
        try {
          await sendEmail({
            to: email,
            subject: 'Приглашение в древо «' + (state.family.title || 'семья') + '»',
            text:
              'Здравствуйте!\n\n' + inviter + ' приглашает вас в семейное древо «' +
              (state.family.title || 'семья') + '» ' + roleText + '.\n\n' +
              'Ссылка действует 7 дней:\n' + result.url + '\n\n' +
              'Если ссылка не открывается, скопируйте её в браузер.'
          });
          toast('Приглашение отправлено на ' + email);
          return;
        } catch (error) {
          toast('Письмо не ушло: ' + error.message + ' — открываю почтовую программу');
        }
      }
      window.location.href = inviteMailLink(email, result.url, els.inviteRole.value);
      toast(copied ? 'Ссылка скопирована, письмо открыто в почтовой программе' : 'Письмо открыто в почтовой программе');
    } catch (error) {
      toast(error.message);
    } finally {
      els.btnInviteEmail.disabled = false;
    }
  }

  async function changeMemberRole(userId, role) {
    try {
      await Api.setMemberRole(state.treeId, userId, role);
      await refreshMembers();
      toast('Права обновлены: ' + roleLabel(role));
    } catch (error) {
      toast(error.message);
      await refreshMembers();
    }
  }

  async function removeMember(userId) {
    if (!window.confirm('Убрать доступ у этого участника?')) return;
    try {
      await Api.removeMember(state.treeId, userId);
      await refreshMembers();
      toast('Доступ отозван');
    } catch (error) {
      toast(error.message);
    }
  }

  /* ── События ─────────────────────────────────────────────────── */

  function bindEvents() {
    els.nodes.addEventListener('click', (event) => {
      if (state.suppressClick) {
        state.suppressClick = false;
        return;
      }
      const menuBtn = event.target.closest('[data-menu]');
      if (menuBtn) {
        event.stopPropagation();
        openCardMenu(menuBtn.dataset.menu, menuBtn);
        return;
      }
      const actionBtn = event.target.closest('button[data-act]');
      if (actionBtn) {
        event.stopPropagation();
        const card = actionBtn.closest('.node');
        if (!card) return;
        const act = actionBtn.dataset.act;

        if (act === 'branch') {
          state.treeFilter.branchId = card.dataset.id;
          render({ fit: true });
          toast('Показана только эта ветка');
          return;
        }
        if (act === 'event') {
          if (!canEdit()) {
            toast('Режим «Только просмотр»: изменения недоступны');
            return;
          }
          openEventForm(card.dataset.id, null);
          return;
        }
        if (act === 'collapse') {
          event.stopPropagation();
          toggleCollapse(card.dataset.id);
          return;
        }
        if (act === 'relatives') {
          select(card.dataset.id);
          openKin(card.dataset.id);
          return;
        }

        if (!canEdit()) {
          toast('Режим «Только просмотр»: редактирование недоступно');
          return;
        }
        if (act === 'edit') {
          openForm({ mode: 'edit', personId: card.dataset.id });
          return;
        }
        openForm({
          mode: 'create',
          kind: act.replace('add-', ''),
          anchorId: card.dataset.id
        });
        return;
      }
      const card = event.target.closest('.node');
      if (card) select(card.dataset.id);
    });

    els.nodes.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const card = event.target.closest('.node');
      if (!card) return;
      event.preventDefault();
      select(card.dataset.id);
    });


    els.panelBody.addEventListener('click', (event) => {
      const gotoBtn = event.target.closest('[data-goto]');
      if (gotoBtn) {
        goTo(gotoBtn.dataset.goto);
        return;
      }
      const eventDelete = event.target.closest('[data-event-del]');
      if (eventDelete) {
        removeEvent(state.events.find((item) => item.id === eventDelete.dataset.eventDel));
        return;
      }
      const commentDelete = event.target.closest('[data-comment-del]');
      if (commentDelete) {
        removeComment(commentDelete.dataset.commentDel);
        return;
      }
      const actionBtn = event.target.closest('[data-act]');
      if (!actionBtn) return;
      const action = actionBtn.dataset.act;
      const id = state.selectedId;
      if (!id) return;
      if (!canEdit()) {
        toast('Режим «Только просмотр»: редактирование недоступно');
        return;
      }
      if (action === 'edit') openForm({ mode: 'edit', personId: id });
      else if (action === 'delete') deletePerson(id);
      else if (action === 'set-self') {
        state.selfId = id;
        try {
          localStorage.setItem('drevo.self', id);
        } catch (e) {
          /* ignore */
        }
        renderPanel();
        toast('Теперь родство считается от ' + nameOf(personById(id)));
      } else if (action === 'share-person') {
        shareCard(id);
      } else if (action === 'add-event') {
        openEventForm(id, null);
      } else if (action === 'comment-send') {
        sendComment(id);
      } else if (action.indexOf('add-') === 0) {
        openForm({ mode: 'create', kind: action.replace('add-', ''), anchorId: id });
      }
    });

    els.panelBody.addEventListener('change', (event) => {
      const parentSelect = event.target.closest('[data-parent-type]');
      const spouseSelect = event.target.closest('[data-spouse-type]');
      if (!parentSelect && !spouseSelect) return;

      const person = personById(state.selectedId);
      if (!person || !canEdit()) return;
      pushHistory();

      if (parentSelect) {
        const targetId = parentSelect.dataset.parentType;
        person.parentTypes = person.parentTypes || {};
        if (parentSelect.value === 'blood') delete person.parentTypes[targetId];
        else person.parentTypes[targetId] = parentSelect.value;
      } else {
        const targetId = spouseSelect.dataset.spouseType;
        const value = spouseSelect.value;
        person.spouseTypes = person.spouseTypes || {};
        if (value === 'married') delete person.spouseTypes[targetId];
        else person.spouseTypes[targetId] = value;

        const partner = personById(targetId);
        if (partner) {
          partner.spouseTypes = partner.spouseTypes || {};
          if (value === 'married') delete partner.spouseTypes[person.id];
          else partner.spouseTypes[person.id] = value;
        }
      }

      save();
      render();
      renderPanel();
      toast('Тип связи сохранён');
    });

    $('#panelClose').addEventListener('click', () => select(null));

    els.form.addEventListener('submit', onFormSubmit);
    $('#btnCancel').addEventListener('click', closeForm);
    els.modal.addEventListener('click', (event) => {
      if (event.target === els.modal) closeForm();
    });

    /* доступ */
    els.btnShare.addEventListener('click', openShare);
    $('#btnShareClose').addEventListener('click', closeShare);
    els.shareModal.addEventListener('click', (event) => {
      if (event.target === els.shareModal) closeShare();
    });
    els.shareTabs.addEventListener('click', (event) => {
      const tab = event.target.closest('[data-share-tab]');
      if (tab) setShareTab(tab.dataset.shareTab);
    });
    els.btnInviteEmail.addEventListener('click', inviteByEmail);
    els.inviteEmail.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') inviteByEmail();
    });
    els.btnCopyPrivate.addEventListener('click', async () => {
      const copied = await copyText(els.privateUrl || new URL('.', location.href).href);
      toast(copied ? 'Ссылка на сайт скопирована' : 'Не удалось скопировать');
    });
    els.btnCopyInvite.addEventListener('click', async () => {
      const copied = await copyText(els.inviteUrl.value);
      toast(copied ? 'Ссылка скопирована' : 'Не удалось скопировать');
    });
    els.btnMailInvite.addEventListener('click', () => {
      window.location.href = inviteMailLink(els.inviteEmail.value.trim(), els.inviteUrl.value, els.inviteRole.value);
    });
    els.btnCopyPublic.addEventListener('click', async () => {
      const copied = await copyText(els.publicUrl.value);
      toast(copied ? 'Публичная ссылка скопирована' : 'Не удалось скопировать');
    });
    $('#btnShareNoteHide').addEventListener('click', () => {
      els.shareNote.hidden = true;
    });
    $('#btnDeleteTree').addEventListener('click', deleteCurrentTree);

    els.privacyLiving.addEventListener('change', async () => {
      if (state.mode !== 'remote' || state.role !== 'owner') return;
      try {
        await Api.setPrivacy(state.treeId, els.privacyLiving.checked);
        state.hideLiving = els.privacyLiving.checked;
        render();
        toast(state.hideLiving ? 'Даты живых скрыты от зрителей' : 'Даты живых видны зрителям');
      } catch (error) {
        els.privacyLiving.checked = !!state.hideLiving;
        toast(error.message);
      }
    });

    els.btnShareTree.addEventListener('click', async () => {
      if (state.mode !== 'remote') return;
      try {
        const result = await Api.shareTree(state.treeId, 30);
        els.publicUrl.value = result.url;
        els.publicLink.hidden = false;
        const copied = await copyText(result.url);
        toast(copied ? 'Публичная ссылка создана и скопирована' : 'Публичная ссылка создана');
      } catch (error) {
        toast(error.message);
      }
    });
    els.viewBody.addEventListener('click', (event) => {
      const repair = event.target.closest('[data-repair]');
      if (repair) {
        const parts = String(repair.dataset.repair).split(':');
        repairRelation(parts[0], parts.slice(1).join(':'));
        return;
      }
      const approve = event.target.closest('[data-pending-approve]');
      if (approve) {
        approvePending(approve.dataset.pendingApprove).catch((error) => toast(error.message));
        return;
      }
      const reject = event.target.closest('[data-pending-reject]');
      if (reject) {
        rejectPending(reject.dataset.pendingReject).catch((error) => toast(error.message));
      }
    });
    els.membersList.addEventListener('change', (event) => {
      const select = event.target.closest('.role-select');
      if (select) changeMemberRole(select.dataset.member, select.value);
    });
    els.membersList.addEventListener('click', (event) => {
      const remove = event.target.closest('[data-remove]');
      if (remove) removeMember(remove.dataset.remove);
    });

    /* деревья и аккаунт */
    els.treeSelect.addEventListener('change', async () => {
      const value = els.treeSelect.value;
      if (value === '__new') {
        els.treeSelect.value = state.treeId || '';
        await createTree();
        return;
      }
      if (value && value !== state.treeId) {
        await openTree(value);
      }
    });
    $('#btnNewTree').addEventListener('click', createTree);
    els.title.addEventListener('click', () => {
      if (state.mode === 'remote' && state.role === 'owner') renameCurrentTree();
    });
    els.btnAccount.addEventListener('click', (event) => {
      event.stopPropagation();
      els.accountMenu.hidden = !els.accountMenu.hidden;
    });
    $('#btnLogout').addEventListener('click', logout);

    /* вход */
    els.authForm.addEventListener('submit', onAuthSubmit);
    els.authSwitch.addEventListener('click', () => {
      state.authTab = state.authTab === 'register' ? 'login' : state.authTab === 'recover' ? 'login' : 'register';
      updateAuthUi();
    });

    els.authCodeSubmit.addEventListener('click', async () => {
      const email = els.authCode.dataset.email || els.authForm.elements.email.value.trim();
      const code = String(els.authCode.value || '').replace(/\D/g, '');
      if (code.length !== 6) {
        els.authError.textContent = 'Код состоит из 6 цифр';
        els.authError.hidden = false;
        return;
      }
      els.authCodeSubmit.disabled = true;
      try {
        const result = await Api.verifySignupCode(email, code);
        state.awaitingCode = null;
        state.user = result.user;
        state.trees = result.trees;
        hideAuth();
        applyMode();
        renderAccount();
        renderTreeSwitcher();
        if (!state.trees.length) await createTree();
        else await openTree(state.trees[0].id);
        toast('Почта подтверждена — добро пожаловать!');
      } catch (error) {
        els.authError.textContent = error.message;
        els.authError.hidden = false;
      } finally {
        els.authCodeSubmit.disabled = false;
      }
    });
    els.authCode.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        els.authCodeSubmit.click();
      }
    });

    els.authResend.addEventListener('click', async () => {
      const email = els.authResend.dataset.email || els.authForm.elements.email.value.trim();
      if (!email) return;
      try {
        await Api.resendConfirmation(email);
        els.authError.classList.add('is-info');
        els.authError.textContent = 'Письмо отправлено повторно на ' + email + '. Проверьте «Спам».';
        els.authError.hidden = false;
      } catch (error) {
        els.authError.textContent = error.message;
        els.authError.hidden = false;
      }
    });

    els.authForgot.addEventListener('click', () => {
      state.authTab = 'recover';
      updateAuthUi();
      try {
        els.authForm.elements.email.focus();
      } catch (e) {
        /* ignore */
      }
    });

    els.recoveryForm.addEventListener('submit', onRecoverySubmit);
    els.recoveryModal.addEventListener('click', (event) => {
      if (event.target === els.recoveryModal) els.recoveryModal.hidden = true;
    });

    $('#btnBackup').addEventListener('click', downloadBackup);
    els.gedFile.addEventListener('change', () => {
      const file = els.gedFile.files && els.gedFile.files[0];
      if (file) importGedcom(file);
      els.gedFile.value = '';
    });

    /* пустой экран */
    $('#btnEmptyAdd').addEventListener('click', () => openForm({ mode: 'create', kind: null, anchorId: null }));
    $('#btnEmptyDemo').addEventListener('click', loadDemoFamily);

    /* фон: панорама, снятие выделения, создание */
    let pan = null;
    let moved = false;

    els.canvas.addEventListener('pointerdown', (event) => {
      if (event.target.closest('.node') || event.target.closest('.zoombar')) return;
      if (event.target.closest('.empty-state')) return;
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      pan = { x: event.clientX, y: event.clientY, vx: state.view.x, vy: state.view.y };
      moved = false;
      els.canvas.classList.add('is-panning');
      try {
        els.canvas.setPointerCapture(event.pointerId);
      } catch (e) {
        /* ignore */
      }
    });

    els.canvas.addEventListener('pointermove', (event) => {
      if (!pan) return;
      const dx = event.clientX - pan.x;
      const dy = event.clientY - pan.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      state.view.x = pan.vx + dx;
      state.view.y = pan.vy + dy;
      applyView();
    });

    const endPan = (event) => {
      if (!pan) return;
      pan = null;
      els.canvas.classList.remove('is-panning');
      try {
        els.canvas.releasePointerCapture(event.pointerId);
      } catch (e) {
        /* ignore */
      }
    };
    els.canvas.addEventListener('pointerup', endPan);
    els.canvas.addEventListener('pointercancel', endPan);

    els.canvas.addEventListener('click', (event) => {
      if (moved) return;
      if (event.target.closest('.node') || event.target.closest('.zoombar')) return;
      if (event.target.closest('.empty-state')) return;
      select(null);
    });

    els.canvas.addEventListener('dblclick', (event) => {
      if (event.target.closest('.node') || event.target.closest('.zoombar')) return;
      if (!canEdit()) {
        toast('Режим «Только просмотр»: добавление недоступно');
        return;
      }
      openForm({ mode: 'create', kind: null, anchorId: null });
    });

    els.canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        const rect = els.canvas.getBoundingClientRect();
        const factor = Math.exp(-event.deltaY * 0.0015);
        zoomAt(factor, event.clientX - rect.left, event.clientY - rect.top);
      },
      { passive: false }
    );

    document.querySelectorAll('[data-zoom]').forEach((button) => {
      button.addEventListener('click', () => {
        const kind = button.dataset.zoom;
        if (kind === 'in') zoomAt(1.2);
        else if (kind === 'out') zoomAt(1 / 1.2);
        else fitView(true);
      });
    });

    /* поиск */
    els.search.addEventListener('input', () => runSearch(els.search.value));
    els.search.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        const first = els.searchResults.dataset.first;
        if (first) {
          event.preventDefault();
          goTo(first);
        }
      } else if (event.key === 'Escape') {
        els.search.value = '';
        hideSearch();
        els.search.blur();
      }
    });
    els.searchResults.addEventListener('click', (event) => {
      const other = event.target.closest('[data-other-tree]');
      if (other) {
        goToOtherTree(other.dataset.otherTree, other.dataset.otherPerson).catch((error) => toast(error.message));
        return;
      }
      const item = event.target.closest('[data-goto]');
      if (item) goTo(item.dataset.goto);
    });
    document.addEventListener('click', (event) => {
      if (!event.target.closest('.search')) hideSearch();
      if (!event.target.closest('.account-menu') && !event.target.closest('#btnAccount')) {
        els.accountMenu.hidden = true;
      }
    });

    /* фильтры дерева */
    els.treeFilters.addEventListener('click', (event) => {
      if (event.target.closest('#treeRootChip')) {
        state.rootId = null;
        render({ fit: true });
        toast('Древо разложено как раньше');
        return;
      }
      if (event.target.closest('#treeBranch')) {
        if (!state.selectedId) return;
        state.treeFilter.branchId =
          state.treeFilter.branchId === state.selectedId ? null : state.selectedId;
        render({ fit: true });
        return;
      }
      if (event.target.closest('#treeReset')) {
        state.treeFilter = { status: 'all', surname: '', branchId: null, mode: 'all', depth: 7 };
        state.rootId = null;
        render({ fit: true });
      }
    });

    els.treeSurname.addEventListener('change', () => {
      state.treeFilter.surname = els.treeSurname.value;
      render({ fit: true });
    });

    /* меню карточки и настройки */
    els.cardMenu.addEventListener('click', (event) => {
      const item = event.target.closest('[data-menu-act]');
      if (item) runMenuAction(item.dataset.menuAct);
    });

    document.addEventListener('click', (event) => {
      if (!els.cardMenu.hidden && !event.target.closest('#cardMenu') && !event.target.closest('[data-menu]')) {
        closeCardMenu();
      }
    });

    $('#btnSettings').addEventListener('click', openSettings);
    $('#settingsClose').addEventListener('click', () => {
      els.settingsModal.hidden = true;
    });
    els.settingsModal.addEventListener('click', (event) => {
      if (event.target === els.settingsModal) els.settingsModal.hidden = true;
    });
    els.settingsModal.addEventListener('change', (event) => {
      const input = event.target.closest('[data-setting]');
      if (!input) return;
      state.settings[input.dataset.setting] = !!input.checked;
      saveSettings();
      render();
    });

    /* разделы: люди, статистика, календарь, проверка, деревья */
    els.rail.addEventListener('click', (event) => {
      const button = event.target.closest('[data-view]');
      if (button) openSection(button.dataset.view);
    });
    $('#viewClose').addEventListener('click', () => openSection('tree'));

    els.viewBody.addEventListener('input', (event) => {
      if (event.target.id !== 'peopleSearch') return;
      state.people.query = event.target.value;
      renderSection();
    });

    els.viewBody.addEventListener('change', (event) => {
      if (event.target.id !== 'peopleSort') return;
      state.people.sort = event.target.value;
      renderSection();
    });

    els.viewBody.addEventListener('click', (event) => {
      const filter = event.target.closest('[data-filter]');
      if (filter) {
        state.people.filter = filter.dataset.filter;
        renderSection();
        return;
      }
      const checkFilter = event.target.closest('[data-check-filter]');
      if (checkFilter) {
        state.checkFilter = checkFilter.dataset.checkFilter;
        renderSection();
        return;
      }
      const person = event.target.closest('[data-person]');
      if (person) {
        openSection('tree');
        goTo(person.dataset.person);
        return;
      }
      const openTreeButton = event.target.closest('[data-open-tree]');
      if (openTreeButton) {
        openTree(openTreeButton.dataset.openTree).then(() => openSection('tree'));
        return;
      }
      if (event.target.closest('[data-new-tree]')) createTree();
      const exportBtn = event.target.closest('[data-export-tree]');
      if (exportBtn) {
        exportTreeById(exportBtn.dataset.exportTree, 'ged').catch((error) => toast(error.message));
        return;
      }
      const archiveBtn = event.target.closest('[data-archive-tree]');
      if (archiveBtn) {
        exportTreeById(archiveBtn.dataset.archiveTree, 'json').catch((error) => toast(error.message));
        return;
      }
      const deleteBtn = event.target.closest('[data-delete-tree]');
      if (deleteBtn) {
        const id = deleteBtn.dataset.deleteTree;
        const found = state.trees.find((item) => item.id === id);
        deleteTreeById(id, found ? found.title : '');
        return;
      }
    });

    els.form.elements.alive.addEventListener('change', syncAliveFields);
    if (els.form.elements.life) els.form.elements.life.addEventListener('change', syncLife);

    /* окно биографии */
    els.bioToolbar.addEventListener('click', (event) => {
      const button = event.target.closest('[data-bio-cmd]');
      if (button) bioCommand(button.dataset.bioCmd);
    });
    els.bioText.addEventListener('input', updateBioCount);
    /* пикер родственника */
    els.kinModal.addEventListener('click', (event) => {
      if (event.target.closest('[data-kin-close]')) {
        closeKin();
        return;
      }
      const tab = event.target.closest('[data-kin-tab]');
      if (tab) {
        setKinTab(tab.dataset.kinTab);
        return;
      }
      const pick = event.target.closest('[data-kin-pick]');
      if (pick) {
        pickKinPerson(pick.dataset.kinPick);
        return;
      }
      const link = event.target.closest('[data-kin-link]');
      if (link && state.kinPickedId) {
        linkExistingRelative(state.kinAnchorId, link.dataset.kinLink, state.kinPickedId);
        return;
      }
      const relation = event.target.closest('[data-kin-rel]');
      if (relation) handleKinRelation(relation.dataset.kinRel);
    });
    els.kinQuery.addEventListener('input', () => renderKinList(els.kinQuery.value));

    /* «Вид древа» */
    els.btnTreeView.addEventListener('click', (event) => {
      if (!els.viewPop.hidden) {
        els.viewPop.hidden = true;
        return;
      }
      state.viewModeDraft = state.treeFilter.mode || 'all';
      openViewPop(event.currentTarget);
    });
    els.viewModes.addEventListener('click', (event) => {
      const button = event.target.closest('[data-view-mode]');
      if (!button) return;
      state.viewModeDraft = button.dataset.viewMode;
      for (const mode of els.viewModes.querySelectorAll('[data-view-mode]')) {
        mode.classList.toggle('is-active', mode === button);
      }
    });
    els.depthRange.addEventListener('input', () => {
      const label = els.viewPop.querySelector('.view-pop__sub');
      if (label) {
        label.textContent =
          els.depthRange.value === '7'
            ? 'от главной персоны — без ограничений'
            : 'от главной персоны: ' + els.depthRange.value + ' поколений';
      }
    });
    els.btnViewApply.addEventListener('click', applyViewFilter);
    els.btnViewRemember.addEventListener('click', () => {
      const filter = { mode: state.viewModeDraft || state.treeFilter.mode || 'all', depth: Number(els.depthRange.value) || 7 };
      try {
        localStorage.setItem('drevo.viewfilter', JSON.stringify(filter));
      } catch (e) {
        /* ignore */
      }
      els.btnViewRemember.classList.add('is-saved');
      els.btnViewRemember.textContent = 'Режим запомнен';
      toast('Вид древа будет открываться в этом режиме');
    });

    /* большое окно персоны: вкладки, боковые карточки, прогресс */
    els.modal.addEventListener('click', (event) => {
      const tab = event.target.closest('[data-editor-tab]');
      if (tab) {
        setEditorTab(tab.dataset.editorTab);
        return;
      }
      const personChip = event.target.closest('[data-editor-person]');
      if (personChip) {
        closeForm();
        openPerson(personChip.dataset.editorPerson);
        return;
      }
      const unlink = event.target.closest('[data-editor-unlink]');
      if (unlink) {
        const parts = String(unlink.dataset.editorUnlink).split(':');
        unlinkRelation(parts[0], parts.slice(1).join(':'));
        return;
      }
      const addChip = event.target.closest('[data-editor-add]');
      if (addChip) {
        const anchorId = addChip.dataset.editorAnchor;
        const kind = addChip.dataset.editorAdd;
        closeForm();
        openForm({ mode: 'create', kind: kind, anchorId: anchorId });
        return;
      }
      if (event.target.closest('#btnCancelTop')) {
        closeForm();
        return;
      }
      if (event.target.closest('#btnFormEdit') && state.ctx && state.ctx.personId) {
        openForm({ mode: 'edit', personId: state.ctx.personId });
      }
    });
    els.editorAddEvent.addEventListener('click', () => {
      const person = state.ctx && state.ctx.personId;
      if (!person) {
        toast('Сначала сохраните человека');
        return;
      }
      openEventForm(person, null);
    });
    els.editorAddStory.addEventListener('click', () => {
      openStoryForm(null);
    });
    els.sourceAdd.addEventListener('click', async () => {
      if (state.mode !== 'remote') {
        toast('Источники хранятся в облаке — нужен вход в аккаунт');
        return;
      }
      const person = state.ctx && state.ctx.personId;
      if (!person) {
        toast('Сначала сохраните человека');
        return;
      }
      const title = String(els.sourceTitle.value || '').trim();
      const url = String(els.sourceUrl.value || '').trim();
      if (!title && !url) {
        toast('Укажите название или ссылку');
        return;
      }
      els.sourceAdd.disabled = true;
      try {
        await Api.addSource(state.treeId, person, title, url, '');
        els.sourceTitle.value = '';
        els.sourceUrl.value = '';
        state.sourcesLoaded = false;
        await loadSources();
        state.sourcesLoaded = true;
        renderEditorSources(personById(person));
        toast('Источник добавлен');
      } catch (error) {
        toast(error.message);
      } finally {
        els.sourceAdd.disabled = false;
      }
    });
    els.editorSources.addEventListener('click', async (event) => {
      const del = event.target.closest('[data-source-del]');
      if (!del) return;
      try {
        await Api.deleteSource(del.dataset.sourceDel);
        state.sourcesLoaded = false;
        await loadSources();
        state.sourcesLoaded = true;
        renderEditorSources(personById(state.ctx && state.ctx.personId));
        toast('Источник удалён');
      } catch (error) {
        toast(error.message);
      }
    });
    els.editorEvents.addEventListener('click', async (event) => {
      const editBtn = event.target.closest('[data-editor-event-edit]');
      if (editBtn) {
        const found = state.events.find((item) => item.id === editBtn.dataset.editorEventEdit);
        if (found) openEventForm(found.personId, found);
        return;
      }
      const del = event.target.closest('[data-editor-event-del]');
      if (!del) return;
      await removeEvent(state.events.find((item) => item.id === del.dataset.editorEventDel));
      renderEditorEvents(personById(state.ctx && state.ctx.personId));
    });
    document.getElementById('eventPlaceGeo').addEventListener('click', () => {
      openGeo('eventPlace', document.getElementById('eventPlace'));
    });
    document.getElementById('eventMention').addEventListener('change', (event) => {
      if (!state.eventPersonId && event.target.value) renderEventMainChip(event.target.value);
    });
    els.modal.addEventListener('input', updateEditorProgress);
    els.modal.addEventListener('change', updateEditorProgress);

    if (els.editorBioJump) {
      els.editorBioJump.addEventListener('click', openBio);
    }


    els.form.elements.birthPrecision.addEventListener('change', syncDateFields);
    els.form.elements.deathPrecision.addEventListener('change', syncDateFields);

    /* карта мест, печать, SVG */
    els.viewBody.addEventListener('click', (event) => {
      if (event.target.closest('[data-story-new]')) {
        openStoryForm(null);
        return;
      }
      const editButton = event.target.closest('[data-story-edit]');
      if (editButton) {
        const story = state.stories.find((item) => item.id === editButton.dataset.storyEdit);
        if (story) openStoryForm(story);
        return;
      }
      if (event.target.closest('[data-gedcom-export]')) {
        exportGedcom();
        return;
      }
      if (event.target.closest('[data-gedcom-import]')) {
        if (!canEdit()) {
          toast('Режим «Только просмотр»: импорт недоступен');
          return;
        }
        if (els.gedFile) {
          els.gedFile.accept = '.ged,.gedcom,.json,text/plain,application/json';
          els.gedFile.click();
        }
        return;
      }
      const mergeButton = event.target.closest('[data-merge]');
      if (mergeButton) {
        mergeDuplicates(mergeButton.dataset.merge.split(','));
        return;
      }
      const restoreButton = event.target.closest('[data-restore]');
      if (restoreButton) {
        restoreHistory(restoreButton.dataset.restore);
        return;
      }
      const restorePersonButton = event.target.closest('[data-restore-person]');
      if (restorePersonButton) {
        restoreTrashedPerson(restorePersonButton.dataset.restorePerson);
        return;
      }
      if (!event.target.closest('#placesMapBtn')) return;
      showPlacesMap();
    });

    els.eventForm.addEventListener('submit', onEventSubmit);
    $('#eventCancel').addEventListener('click', closeEventForm);
    els.eventModal.addEventListener('click', (event) => {
      if (event.target === els.eventModal) closeEventForm();
    });

    els.storyForm.addEventListener('submit', onStorySubmit);    $('#storyCancel').addEventListener('click', closeStoryForm);
    els.storyModal.addEventListener('click', (event) => {
      if (event.target === els.storyModal) closeStoryForm();
    });
    els.storyDelete.addEventListener('click', () => removeStory(state.storyEdit));

    $('#btnPrint').addEventListener('click', () => printTree());
    $('#btnSvg').addEventListener('click', () => openExport('tree'));
    els.exportTabs.addEventListener('click', (event) => {
      const tab = event.target.closest('[data-export-tab]');
      if (tab) renderExport(tab.dataset.exportTab);
    });
    els.exportList.addEventListener('click', (event) => {
      const item = event.target.closest('[data-export-item]');
      if (item) runExportItem(item.dataset.exportItem);
    });
    $('#exportClose').addEventListener('click', closeExport);
    $('#backupClose').addEventListener('click', () => { els.backupModal.hidden = true; });
    $('#btnAccountSettings').addEventListener('click', () => {
      els.accountMenu.hidden = true;
      openAccount();
    });
    els.relationsModal.addEventListener('click', (event) => {
      if (event.target.closest('#relationsClose')) {
        closeRelations();
        return;
      }
      if (event.target.closest('#relationsAdd')) {
        const personId = state.relationsPersonId;
        closeRelations();
        openKin(personId);
        return;
      }
      const openBtn = event.target.closest('[data-relation-open]');
      if (openBtn) {
        closeRelations();
        openPerson(openBtn.dataset.relationOpen);
        return;
      }
      const menuBtn = event.target.closest('[data-relation-menu]');
      if (menuBtn) {
        const index = Number(menuBtn.dataset.relationMenu);
        state.relationsMenu = state.relationsMenu === index ? null : index;
        renderRelations();
        return;
      }
      const unlinkBtn = event.target.closest('[data-relation-unlink]');
      if (unlinkBtn) {
        unlinkRelationAt(Number(unlinkBtn.dataset.relationUnlink));
        return;
      }
      const delBtn = event.target.closest('[data-relation-delete]');
      if (delBtn) {
        const personId = state.relationsPersonId;
        deletePerson(delBtn.dataset.relationDelete);
        state.relationsMenu = null;
        renderRelations();
        if (personId && !personById(personId)) closeRelations();
        return;
      }
      const rebuildBtn = event.target.closest('[data-relation-rebuild]');
      if (rebuildBtn) {
        state.rootId = rebuildBtn.dataset.relationRebuild;
        closeRelations();
        render({ fit: true });
        toast('Древо перестроено от персоны');
      }
    });

    els.geoSearchBtn.addEventListener('click', runGeoSearch);
    els.geoQuery.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        runGeoSearch();
      }
    });
    els.geoResults.addEventListener('click', (event) => {
      const item = event.target.closest('[data-geo-index]');
      if (item) selectGeoResult(Number(item.dataset.geoIndex));
    });
    els.geoPick.addEventListener('click', pickGeo);
    $('#geoClose').addEventListener('click', closeGeo);
    els.modal.addEventListener('click', (event) => {
      const geoBtn = event.target.closest('[data-geo-for]');
      if (geoBtn) {
        event.preventDefault();
        const key = geoBtn.dataset.geoFor;
        openGeo(key, els.form.elements[key]);
      }
    });

    $('#accountClose').addEventListener('click', () => { els.accountModal.hidden = true; });
    $('#accountPassSave').addEventListener('click', savePassword);
    $('#accountEmailSave').addEventListener('click', saveEmail);
    $('#accountMfaStart').addEventListener('click', startMfa);
    $('#accountDelete').addEventListener('click', removeAccount);
    $('#btnMailSettings').addEventListener('click', () => {
      els.accountMenu.hidden = true;
      openMail();
    });
    $('#mailClose').addEventListener('click', () => { els.mailModal.hidden = true; });
    els.mailProvider.addEventListener('change', syncMailFields);
    els.mailDigest.addEventListener('change', () => {
      collectMail();
      if (els.mailDigest.checked) {
        toast('Дайджест будет отправляться раз в неделю при вашем входе');
      }
    });
    $('#mailSave').addEventListener('click', () => {
      collectMail();
      toast(mailReady() ? 'Настройки почты сохранены' : 'Сохранено: письма будут открываться в почтовой программе');
      els.mailModal.hidden = true;
    });
    $('#mailTest').addEventListener('click', async () => {
      collectMail();
      if (!mailReady()) {
        toast('Заполните данные сервиса');
        return;
      }
      const to = (state.user && state.user.email) || '';
      if (!to) {
        toast('Не знаю вашу почту');
        return;
      }
      try {
        await sendEmail({ to: to, subject: 'Проверка писем — Древо семьи', text: 'Это тестовое письмо. Если вы его видите, рассылка настроена.' });
        toast('Тестовое письмо отправлено на ' + to);
      } catch (error) {
        toast(error.message);
      }
    });
    $('#mailDigestSend').addEventListener('click', () => {
      collectMail();
      sendDigest(true);
    });
    els.backupList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-backup-restore]');
      if (button) restoreBackup(button.dataset.backupRestore).catch((error) => toast(error.message));
    });

    /* роль (локальный режим) и тема */
    els.roleSelect.addEventListener('change', () => {
      if (state.mode !== 'local') return;
      state.role = els.roleSelect.value === 'viewer' ? 'viewer' : 'editor';
      applyRole();
      saveLocal();
      toast(
        state.role === 'editor'
          ? 'Роль «Редактор»: можно добавлять и изменять людей'
          : 'Роль «Только просмотр»: дерево доступно только для чтения'
      );
    });
    $('#btnTheme').addEventListener('click', () => {
      applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    });

    /* файлы */
    $('#btnExport').addEventListener('click', exportJson);
    $('#btnImport').addEventListener('click', () => {
      if (!canEdit()) {
        toast('Режим «Только просмотр»: импорт недоступен');
        return;
      }
      els.importFile.click();
    });
    els.importFile.addEventListener('change', () => {
      const file = els.importFile.files && els.importFile.files[0];
      if (file) importJson(file);
      els.importFile.value = '';
    });
    $('#btnReset').addEventListener('click', loadDemoFamily);
    $('#btnFit').addEventListener('click', () => fitView(true));

    /* клавиатура */
    document.addEventListener('keydown', (event) => {
      const tag = (event.target.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || tag === 'select';

      if (event.key === 'Escape') {
        if (!els.shareModal.hidden) closeShare();
        else if (!els.storyModal.hidden) closeStoryForm();
        else if (!els.eventModal.hidden) closeEventForm();
        else if (!els.settingsModal.hidden) els.settingsModal.hidden = true;
        else if (!els.cardMenu.hidden) closeCardMenu();
        else if (!els.recoveryModal.hidden) els.recoveryModal.hidden = true;
        else if (!els.accountMenu.hidden) els.accountMenu.hidden = true;
        else if (!els.modal.hidden) closeForm();
        else if (state.section !== 'tree') openSection('tree');
        else if (!els.panel.hidden) select(null);
        return;
      }
      if (typing) return;

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        undo();
      } else if (event.key === '+' || event.key === '=') {
        zoomAt(1.2);
      } else if (event.key === '-' || event.key === '_') {
        zoomAt(1 / 1.2);
      } else if (event.key === '0') {
        fitView(true);
      }
    });

    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(applyView, 120);
    });

    window.addEventListener('beforeunload', (event) => {
      if (state.mode === 'remote' && dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    });
  }

  /* ── Старт ───────────────────────────────────────────────────── */

  function startLocal(message) {
    state.mode = 'local';
    const saved = loadLocal();
    state.family = saved && saved.family ? saved.family : clone(window.DEMO_FAMILY);
    state.role = saved && saved.role === 'viewer' ? 'viewer' : 'editor';
    hideAuth();
    applyMode();
    render({ fit: true });
    requestAnimationFrame(() => fitView(false));
    if (message) toast(message);
  }

  function finishSignIn(result) {
    state.user = result.user;
    state.trees = result.trees;
    hideAuth();
    applyMode();
    renderAccount();
    renderTreeSwitcher();
    if (!state.trees.length) return createTree();
    return openTree(state.trees[0].id);
  }

  async function boot() {
    // ссылка из письма о восстановлении пароля
    if (Api.ready && Api.ready() && Api.acceptRecoveryLink && Api.acceptRecoveryLink()) {
      showRecovery();
      return;
    }

    // подтверждение почты по ссылке из письма: #access_token=…
    if (Api.ready && Api.ready() && Api.acceptAuthHash) {
      const kind = Api.acceptAuthHash();
      if (kind) {
        try {
          const me = await Api.me();
          await finishSignIn({ user: me.user, trees: me.trees });
          toast('Почта подтверждена — добро пожаловать!');
          return;
        } catch (error) {
          showAuth('login');
          return;
        }
      }
    }

    const inviteToken = readInviteToken();
    if (inviteToken) state.inviteToken = inviteToken;

    // ссылка на публичную карточку человека: открывается без входа
    let cardToken = null;
    try {
      cardToken = new URLSearchParams(location.search).get('card');
    } catch (e) {
      cardToken = null;
    }
    if (cardToken && Api.ready()) {
      showPublicCard(cardToken);
      return;
    }

    if (location.protocol === 'file:' || !Api.ready()) {
      startLocal(
        location.protocol === 'file:'
          ? 'Локальный режим: данные сохраняются только в этом браузере'
          : 'Supabase не настроен (public/js/config.js) — включён локальный режим'
      );
      return;
    }

    try {
      const me = await Api.me();
      state.mode = 'remote';
      state.user = me.user;
      state.trees = me.trees;
      hideAuth();
      applyMode();
      renderAccount();
      renderTreeSwitcher();

      if (inviteToken) {
        const accepted = await acceptInvite(inviteToken);
        state.inviteToken = null;
        cleanInviteUrl();
        await refreshTrees();
        if (accepted) {
          await openTree(accepted.treeId);
          return;
        }
      }

      let target = null;
      try {
        target = localStorage.getItem(LAST_TREE_KEY);
      } catch (e) {
        target = null;
      }
      if (!target || !state.trees.some((t) => t.id === target)) {
        target = state.trees[0] ? state.trees[0].id : null;
      }
      if (!target) {
        await createTree();
        return;
      }
      await openTree(target);
    } catch (error) {
      if (error.status === 401) {
        state.mode = 'remote';
        if (inviteToken) await loadInviteInfo(inviteToken);
        showAuth('login');
        return;
      }
      if (error.status === 0) {
        const lastTree = (function () {
          try {
            return localStorage.getItem(LAST_TREE_KEY);
          } catch (e) {
            return null;
          }
        })();
        if (lastTree && startOffline(lastTree)) return;
        startLocal('Сервер недоступен — включён локальный режим. Данные только в этом браузере.');
        return;
      }
      console.error(error);
      startLocal('Ошибка сервера: ' + error.message + '. Открыт локальный режим.');
    }
  }

  window.addEventListener('online', () => {
    if (state.offline) {
      syncOfflineChanges();
      return;
    }
    if (dirty) {
      toast('Сеть появилась — сохраняю изменения');
      flushSave();
    }
  });

  function init() {
    applyTheme(readTheme());
    state.family = { title: 'Семейное древо', persons: [] };
    try {
      state.selfId = localStorage.getItem('drevo.self') || null;
    } catch (e) {
      state.selfId = null;
    }
    bindEvents();
    loadSettings();
    loadMail();
    bindTooltips();
    applyMode();
    registerServiceWorker();
    boot();
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    // новая версия сайта — перезагружаем страницу один раз
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (state.swReloaded) return;
      state.swReloaded = true;
      location.reload();
    });
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    try {
      navigator.serviceWorker.register(new URL('sw.js', location.href).href).catch(() => {
        /* офлайн-режим необязателен */
      });
    } catch (e) {
      /* ignore */
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
