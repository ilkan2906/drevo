/* Связность разметки, клиента и стилей: node test/dom.test.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const html = read('public/index.html');
const app = read('public/js/app.js');
const api = read('public/js/api.js');
const config = read('public/js/config.js');
const css = read('public/css/styles.css');

let failed = 0;
const check = (name, cond, extra) => {
  if (cond) console.log('  ok   ' + name);
  else {
    failed++;
    const shown = Array.isArray(extra) ? extra.join(', ') : extra;
    console.log('  FAIL ' + name + (shown !== undefined ? ' -> ' + shown : ''));
  }
};

const grab = (source, re, group = 1) =>
  new Set([...source.matchAll(re)].map((m) => m[group]).filter(Boolean));

/* ── Разметка ──────────────────────────────────────────────── */

const htmlIds = grab(html, /\bid="([^"]+)"/g);
// id, которые создаются динамически внутри разделов
const dynamicIds = new Set([
  'peopleSearch',
  'peopleSort',
  'placesMap',
  'mapBox',
  'publicCardClose',
  'commentInput',
  'accountMfaCode',
  'accountMfaConfirm'
]);

const usedIds = new Set([
  ...grab(app, /\$\('#([\w-]+)'\)/g),
  ...grab(app, /getElementById\('([\w-]+)'\)/g),
  ...grab(api, /\$\('#([\w-]+)'\)/g)
]);
const missingIds = [...usedIds].filter((id) => !htmlIds.has(id) && !dynamicIds.has(id));
check('все $(#id) из кода есть в разметке', missingIds.length === 0, missingIds);

const dupIds = [...htmlIds].filter(
  (id) => (html.match(new RegExp('id="' + id + '"', 'g')) || []).length > 1
);
check('id в разметке уникальны', dupIds.length === 0, dupIds);

const fieldNames = grab(html, /\bname="([^"]+)"/g);
const usedFields = grab(app, /elements\.(\w+)/g);
const unknownFields = [...usedFields].filter((n) => !fieldNames.has(n));
check('все form.elements.* объявлены в форме', unknownFields.length === 0, unknownFields);

const localRefs = [...grab(html, /(?:href|src)="((?!http|#)[^"]+)"/g)];
const missingRefs = localRefs.filter((ref) => !fs.existsSync(path.join(root, 'public', ref.split('?')[0])));
check('локальные скрипты и стили существуют', missingRefs.length === 0, missingRefs);
check('CSS подключён', localRefs.some((ref) => ref.indexOf('css/styles.css') === 0));

const scripts = [...grab(html, /<script src="([^"?]+)/g)];
check(
  'порядок скриптов: данные -> раскладка -> аналитика -> gedcom -> конфиг -> api -> приложение',
  scripts.join(',') ===
    'js/demo-data.js,js/layout.js,js/insights.js,js/gedcom.js,js/config.js,js/api.js,js/app.js',
  scripts.join(',')
);

/* ── Клиент API: app.js вызывает только существующие методы ─── */

const exported = grab(api, /^\s{4}(\w+):/gm);
const called = grab(app, /\bApi\.(\w+)\(/g);
const notExported = [...called].filter((name) => !exported.has(name));
check('app.js вызывает только объявленные методы клиента', notExported.length === 0, notExported);
check('клиент экспортирует ready() для выбора режима', exported.has('ready') && /Api\.ready\(\)/.test(app));

/* ── Стили ─────────────────────────────────────────────────── */

check('в CSS есть [hidden] { display: none !important }', /\[hidden\]\s*\{\s*display:\s*none\s*!important/.test(css));

const keyClasses = [
  'node', 'node__avatar', 'node__name', 'node__years', 'panel', 'dialog', 'toast', 'chip',
  'screen', 'members', 'invite', 'save-status', 'empty-state', 'is-info', 'rail', 'view__body',
  'table__row', 'stat-card', 'bar__fill', 'cal-month', 'cal-item', 'issue--error', 'tree-row',
  'field__row', 'field--check', 'tree-filters', 'place-row', 'map'
];
const missingClasses = keyClasses.filter((c) => css.indexOf('.' + c) === -1);
check('ключевые классы описаны в CSS', missingClasses.length === 0, missingClasses);

check('печать описана в CSS (@media print)', /@media print/.test(css));

/* ── Конфиг ───────────────────────────────────────────────── */

check('config.js объявляет оба поля', /supabaseUrl:/.test(config) && /supabaseAnonKey:/.test(config));
check('клиент включает облако только при URL и ключе', /const ready = \(\) => Boolean\(BASE && ANON\)/.test(api));
check('в конфиге только публикуемый ключ', !/sb_secret_/.test(config) && !/service_role\s*[:=]/.test(config));


/* места проживания/захоронения и перестройка древа */
const mig6 = read('supabase/migrations/0006_places.sql');
check('в форме есть место проживания', html.includes('name="residence"'));
check('в форме есть место захоронения', html.includes('name="burialPlace"'));
check('форма заполняет новые поля', /'birthPlace', 'residence', 'deathPlace', 'burialPlace'/.test(app));
check('карточка человека показывает проживание и захоронение', app.includes("fact('Проживание'") && app.includes("fact('Захоронение'"));
check('API читает residence и burial_place', api.includes('row.residence') && api.includes('row.burial_place'));
check('миграция 0006 добавляет колонки', /add column if not exists residence/.test(mig6) && /add column if not exists burial_place/.test(mig6));
check('в меню нет пункта «Проверить персону»', !/act: 'check'/.test(app));
check('перестройка древа передаёт rootId в раскладку', /TreeLayout\.compute\(\{ persons: personsForTree \}, \{ rootId: state\.rootId \}\)/.test(app) || /TreeLayout\.compute\(\{ persons: visiblePersons\(\) \}, \{ rootId: state\.rootId \}\)/.test(app));
check('чип «Древо от персоны» есть в разметке', html.includes('id="treeRootChip"'));
check('раскладка знает про rootId', read('public/js/layout.js').includes('opts.rootId'));


/* примечание и вторые даты */
check('в форме есть примечание на 140 символов', /name="note"[^>]*maxlength="140"/.test(html));
check('в форме есть вторые даты', html.includes('name="birth2"') && html.includes('name="death2"'));
check('в селекторах точности есть между и произвольная', html.includes('value="between"') && html.includes('value="free"'));
check('форма собирает интервал дат', /joinPrecision\([\s\S]{0,140}birth2/.test(app));
check('API читает примечание', api.includes('row.note'));
check('карточка показывает примечание', app.includes("fact('Примечание'"));
check('миграция 0007 добавляет note', /add column if not exists note/.test(read('supabase/migrations/0007_note.sql')));


/* пикер родственников, большое окно, вид древа */
check('пикер родственников есть в разметке', html.includes('id="kinModal"') && html.includes('data-kin-rel="father"'));
check('в пикере две вкладки', html.includes('data-kin-tab="new"') && html.includes('data-kin-tab="existing"'));
check('в пикере есть неродственники', html.includes('data-kin-rel="none"'));
check('код умеет связывать существующего человека', /function linkExistingRelative/.test(app));
check('окно персоны: прогресс заполнения', html.includes('id="editorProgressBar"'));
check('окно персоны: боковые карточки', html.includes('id="editorParents"') && html.includes('id="editorFamily"'));
check('вид древа: ползунок поколений', html.includes('id="depthRange"') && html.includes('id="viewModes"'));
check('фильтр древа есть в insights', /function treeFilterIds/.test(read('public/js/insights.js')));
check('visiblePersons применяет режим вида', /treeFilterIds\(state\.family\.persons/.test(app));
check('плюс на карточке открывает пикер', /act === 'relatives'[\s\S]{0,120}openKin/.test(app));


/* большое окно по клику на карточку и тёмная тема */
check('большое окно открывается по карандашу', /function openPerson/.test(app) && /act === 'edit'[\s\S]{0,120}openForm/.test(app));
check('есть режим просмотра', /context\.mode !== 'view'/.test(app) && /els\.form\.classList\.add\('is-readonly'\)/.test(app));
check('в окне есть кнопки Редактировать и Сохранить', html.includes('id="btnFormEdit"') && html.includes('id="btnFormSubmit"'));
check('тёмная тема без кислотно-зелёного', !css.includes('--accent: #57b894') && /\[data-theme="dark"\][\s\S]{0,320}--accent: #6ea8ff/.test(css));
check('светлая тема в синей гамме famiry', /:root \{[\s\S]{0,400}--accent: #2f6fed/.test(css));
check('цвета пикера и фото берутся из темы', /\.editor__photo \{[\s\S]{0,200}var\(--accent-soft\)/.test(css));


/* статус жизни, окно биографии, обновление service worker */
check('в «Основном» есть выбор жив/умер', /data-editor-pane="main"[\s\S]{0,4000}name="life"/.test(html));
check('три варианта статуса', /<option value="alive">Жив/.test(html) && /<option value="unknown">Неизвестно/.test(html) && /<option value="dead">Умер/.test(html));
check('статус сохраняется в данных', /lifeStatus: row\.life_status|lifeStatus: form\.elements\.life/.test(api + app));
check('биография внутри окна персоны', html.includes('data-editor-pane="bio"') && html.includes('id="bioText"'));
check('в биографии есть панель форматирования', html.includes('data-bio-cmd="bold"') && html.includes('data-bio-cmd="italic"'));
check('service worker обновляет файлы из сети', /fetch\(request\)[\s\S]{0,300}caches\.match\(request\)/.test(read('public/sw.js')));
check('версия кэша поднята', /drevo-v4/.test(read('public/sw.js')));
check('миграция 0008 добавляет life_status', /add column if not exists life_status/.test(read('supabase/migrations/0008_life_status.sql')));


/* проверки полей, родители, экспорт, биография */
check('родитель добавляется выше ребёнка (связь в правильную сторону)', /kind === 'parent'\) \{\s*anchor\.parents = unique/.test(app));
check('есть проверка формата даты', /function dateProblem/.test(app));
check('проверки применяются при сохранении', /const problem = validatePerson\(form, data\)/.test(app));
check('нельзя добавить второго отца или мать', /function parentBlockReason/.test(app) && /parentBlockReason\(anchor, relation\.sex\)/.test(app));
check('брат без родителей ведёт к добавлению родителя', /pendingSibling/.test(app));
check('пол в «Основном»', /data-editor-pane="main"[\s\S]{0,6000}name="sex"/.test(html));
check('в большом окне нет кнопок ＋ Родитель', !html.includes('data-editor-add'));
check('клик по карточке только подсвечивает', /if \(card\) select\(card\.dataset\.id\)/.test(app));
check('подсветка включает братьев и сестёр', /sibling/.test(app.slice(app.indexOf('function relatedIds'), app.indexOf('function applySelectionStyles'))));
check('окно экспорта с четырьмя вкладками', html.includes('id="exportModal"') && (html.match(/data-export-tab=/g) || []).length === 4);
check('экспорт: офлайн-копия и CSV', /function downloadOffline/.test(app) && /function downloadCsv/.test(app));
check('биография: заголовок и зона загрузки', html.includes('id="bioTitle"') && html.includes('bio-win__upload'));
check('регистрация требует имя и фамилию', /Укажите настоящее имя и фамилию/.test(app));


/* объединённое окно, пикер из базы, без перетаскивания */
check('в окне персоны есть вкладки', (html.match(/data-editor-tab=/g) || []).length === 4);
check('источники в основной панели', /data-editor-pane="main"[\s\S]*Источники и документы/.test(html));
check('пикер: выбор человека из базы, затем родство', html.includes('id="kinChosen"') && html.includes('id="kinRoles"'));
check('код связывает выбранного человека', /function pickKinPerson/.test(app) && /data-kin-link/.test(app));
check('карточки больше не перетаскиваются', !/state\.drag/.test(app) && !/offsetX/.test(read('public/js/layout.js')));
check('версии файлов в разметке', /src="js\/app\.js\?v=/.test(html));


/* вкладки, метла, модерация, копии, схемы */
check('четыре вкладки окна персоны', (html.match(/data-editor-tab=/g) || []).length === 4);
check('кнопка метлы на карточке', /data-act="collapse"/.test(app));
check('счётчик скрытых в ветке', /card__hidden/.test(app));
check('раздел «Правки» в рельсе', html.includes('data-view="pending"'));
check('переключатель модерации', html.includes('id="treeModerate"'));
check('окно копий в облаке', html.includes('id="backupModal"'));
check('веерная и круговая схемы', /function exportRadial/.test(app) && /radialSvg/.test(read('public/js/insights.js')));
check('печать A2', /paper === 'a2'/.test(app));
check('поиск по другим деревьям', /search_persons/.test(read('public/js/api.js')) && /searchOtherTrees/.test(app));
check('офлайн-черновик', /saveDraft\(/.test(app) && /takeDraft\(/.test(app));
check('Excel-выгрузка', /function downloadXls/.test(app));
check('источники: добавление и удаление', /id="sourceAdd"/.test(html) && /source_add/.test(read('public/js/api.js')));


/* письма: подтверждение, приглашения, дайджест */
check('окно «Письма и рассылка» есть', html.includes('id="mailModal"') && html.includes('btnMailSettings'));
check('провайдеры почты переключаются', html.includes('data-mail-provider="emailjs"') && /syncMailFields/.test(app));
check('отправка письма реализована', /async function sendEmail/.test(app) && /api\.emailjs\.com/.test(app));
check('приглашение уходит письмом при настройке', /mailReady\(\)[\s\S]{0,400}sendEmail/.test(app));
check('дайджест считается и отправляется', /function digestItems/.test(app) && /function sendDigest/.test(app));
check('повторное письмо подтверждения', /resendConfirmation/.test(read('public/js/api.js')) && html.includes('id="authResend"'));
check('автоотправка дайджеста раз в неделю', /maybeWeeklyDigest/.test(app));


/* подтверждение почты кодом */
check('поле ввода кода есть', html.includes('id="authCode"') && html.includes('id="authCodeSubmit"'));
check('код проверяется через verify', /verifySignupCode/.test(read('public/js/api.js')));
check('вход по ссылке из письма', /acceptAuthHash/.test(read('public/js/api.js')) && /acceptAuthHash/.test(app));


/* один отец и одна мать */
check('в пикере отец/мать блокируются по полу', /parentBlockReason\(anchor, relation\.sex\)/.test(app) && /button\.disabled = !!reason/.test(app));
check('форма не даст создать второго отца', /state\.ctx\.kind === 'parent'[\s\S]{0,160}parentBlockReason\(anchor, data\.sex\)/.test(app));
check('связывание из базы проверяет пол родителя', /parentBlockReason\(anchor, person\.sex\)/.test(app));


/* окно связей, родство в карточке, география, события */
check('окно редактирования связей есть', html.includes('id="relationsModal"') && /function openRelations/.test(app));
check('меню связи открывает окно', /action === 'relations'[\s\S]{0,80}openRelations\(id\)/.test(app));
check('родство с главной персоной в окне', html.includes('id="editorKin"') && /kinshipTerms\(state\.family\.persons, state\.selfId\)/.test(app));
check('окно определения географии', html.includes('id="geoModal"') && /function openGeo/.test(app) && /nominatim\.openstreetmap\.org/.test(app));
check('кнопки карты у мест', (html.match(/data-geo-for=/g) || []).length === 4);
check('таблица событий как в оригинале', /events-table/.test(app) && html.includes('eventMention') && html.includes('eventTags'));
check('типы событий расширены', /Усыновление\/Удочерение/.test(html) && /Венчание/.test(html));
check('миграция 0012 добавляет упоминания и теги', /add column if not exists mentions/.test(read('supabase/migrations/0012_event_mentions_tags.sql')));

console.log(failed ? `\nПровалено: ${failed}` : '\nВсе проверки пройдены');
process.exit(failed ? 1 : 0);
