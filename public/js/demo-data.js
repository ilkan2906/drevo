/* Демонстрационное семейное древо: 5 поколений, 20 человек.
   Формат совместим с будущим API: { persons: [...] }
   - parents: массив id родителей
   - spouses: массив id супругов (ссылки взаимные) */
(function (global) {
  'use strict';

  const persons = [
    // ── Поколение I ──────────────────────────────────────────────
    {
      id: 'p1', first: 'Пётр', last: 'Смирнов', maiden: '', sex: 'm',
      birth: '14.03.1898', birthPlace: 'с. Верхнее, Тверская губ.',
      death: '02.11.1962', deathPlace: 'Москва',
      bio: 'Кузнец, затем мастер на заводе. Воевал в Первую мировую, вернулся в 1918 году.',
      parents: [], spouses: ['p2']
    },
    {
      id: 'p2', first: 'Анна', last: 'Смирнова', maiden: 'Кузнецова', sex: 'f',
      birth: '07.06.1901', birthPlace: 'Тверь',
      death: '19.01.1978', deathPlace: 'Москва',
      bio: 'Учительница младших классов, 41 год в школе № 12. Вязала всей семье.',
      parents: [], spouses: ['p1']
    },

    // ── Поколение II ─────────────────────────────────────────────
    {
      id: 'p3', first: 'Иван', last: 'Смирнов', maiden: '', sex: 'm',
      birth: '22.09.1925', birthPlace: 'Москва',
      death: '30.04.1994', deathPlace: 'Москва',
      bio: 'Инженер-механик. После войны восстанавливал завод, где работал отец.',
      parents: ['p1', 'p2'], spouses: ['p4']
    },
    {
      id: 'p4', first: 'Мария', last: 'Смирнова', maiden: 'Орлова', sex: 'f',
      birth: '11.02.1927', birthPlace: 'Калуга',
      death: '05.08.2003', deathPlace: 'Москва',
      bio: 'Врач-педиатр. Принимала роды у половины двора на Пресне.',
      parents: [], spouses: ['p3']
    },
    {
      id: 'p5', first: 'Ольга', last: 'Волкова', maiden: 'Смирнова', sex: 'f',
      birth: '03.05.1930', birthPlace: 'Москва',
      death: '17.12.2011', deathPlace: 'Подольск',
      bio: 'Библиотекарь, собирала семейный архив: письма, фотографии, справки.',
      parents: ['p1', 'p2'], spouses: ['p6']
    },
    {
      id: 'p6', first: 'Николай', last: 'Волков', maiden: '', sex: 'm',
      birth: '28.08.1928', birthPlace: 'Ярославль',
      death: '09.03.1999', deathPlace: 'Подольск',
      bio: 'Машинист тепловоза, 34 года на одном участке дороги.',
      parents: [], spouses: ['p5']
    },

    // ── Поколение III ────────────────────────────────────────────
    {
      id: 'p7', first: 'Сергей', last: 'Смирнов', maiden: '', sex: 'm',
      birth: '16.07.1955', birthPlace: 'Москва', death: '', deathPlace: '',
      bio: 'Архитектор. Автор проекта дома, в котором выросла вся семья.',
      parents: ['p3', 'p4'], spouses: ['p8']
    },
    {
      id: 'p8', first: 'Елена', last: 'Смирнова', maiden: 'Зайцева', sex: 'f',
      birth: '04.12.1957', birthPlace: 'Ленинград', death: '', deathPlace: '',
      bio: 'Преподаватель музыки, играет на фортепиано.',
      parents: [], spouses: ['p7']
    },
    {
      id: 'p9', first: 'Татьяна', last: 'Лебедева', maiden: 'Смирнова', sex: 'f',
      birth: '21.01.1960', birthPlace: 'Москва', death: '', deathPlace: '',
      bio: 'Химик-технолог, кандидат наук.',
      parents: ['p3', 'p4'], spouses: ['p10']
    },
    {
      id: 'p10', first: 'Виктор', last: 'Лебедев', maiden: '', sex: 'm',
      birth: '13.09.1958', birthPlace: 'Тула', death: '', deathPlace: '',
      bio: 'Инженер-конструктор, увлечённый рыбак.',
      parents: [], spouses: ['p9']
    },
    {
      id: 'p11', first: 'Андрей', last: 'Волков', maiden: '', sex: 'm',
      birth: '02.04.1958', birthPlace: 'Подольск', death: '', deathPlace: '',
      bio: 'Военный врач, служил в Забайкалье.',
      parents: ['p5', 'p6'], spouses: ['p12']
    },
    {
      id: 'p12', first: 'Ирина', last: 'Волкова', maiden: 'Соколова', sex: 'f',
      birth: '25.10.1960', birthPlace: 'Чита', death: '', deathPlace: '',
      bio: 'Учитель биологии, ведёт школьный музей.',
      parents: [], spouses: ['p11']
    },

    // ── Поколение IV ─────────────────────────────────────────────
    {
      id: 'p13', first: 'Алексей', last: 'Смирнов', maiden: '', sex: 'm',
      birth: '08.05.1983', birthPlace: 'Москва', death: '', deathPlace: '',
      bio: 'Программист. Начал это семейное древо и собирает документы по архивам.',
      parents: ['p7', 'p8'], spouses: ['p14']
    },
    {
      id: 'p14', first: 'Дарья', last: 'Смирнова', maiden: 'Морозова', sex: 'f',
      birth: '30.11.1985', birthPlace: 'Смоленск', death: '', deathPlace: '',
      bio: 'Переводчик, знает четыре языка.',
      parents: [], spouses: ['p13']
    },
    {
      id: 'p15', first: 'Мария', last: 'Смирнова', maiden: '', sex: 'f',
      birth: '19.02.1987', birthPlace: 'Москва', death: '', deathPlace: '',
      bio: 'Фотограф, оцифровывает семейный альбом.',
      parents: ['p7', 'p8'], spouses: []
    },
    {
      id: 'p16', first: 'Павел', last: 'Лебедев', maiden: '', sex: 'm',
      birth: '12.06.1986', birthPlace: 'Москва', death: '', deathPlace: '',
      bio: 'Инженер-электронщик.',
      parents: ['p9', 'p10'], spouses: []
    },
    {
      id: 'p17', first: 'Анна', last: 'Лебедева', maiden: '', sex: 'f',
      birth: '03.08.1990', birthPlace: 'Москва', death: '', deathPlace: '',
      bio: 'Врач-кардиолог.',
      parents: ['p9', 'p10'], spouses: []
    },
    {
      id: 'p18', first: 'Кирилл', last: 'Волков', maiden: '', sex: 'm',
      birth: '27.04.1988', birthPlace: 'Чита', death: '', deathPlace: '',
      bio: 'Геолог, работает в экспедициях на Севере.',
      parents: ['p11', 'p12'], spouses: []
    },

    // ── Поколение V ──────────────────────────────────────────────
    {
      id: 'p19', first: 'Софья', last: 'Смирнова', maiden: '', sex: 'f',
      birth: '14.04.2012', birthPlace: 'Москва', death: '', deathPlace: '',
      bio: 'Учится в музыкальной школе, играет на скрипке.',
      parents: ['p13', 'p14'], spouses: []
    },
    {
      id: 'p20', first: 'Тимофей', last: 'Лебедев', maiden: '', sex: 'm',
      birth: '09.09.2015', birthPlace: 'Москва', death: '', deathPlace: '',
      bio: 'Собирает камни и марки.',
      parents: ['p16'], spouses: []
    }
  ];

  global.DEMO_FAMILY = { title: 'Смирновы — Волковы', persons: persons };
})(typeof window !== 'undefined' ? window : globalThis);
