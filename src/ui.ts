import { CFG } from './config';
import { PRICES, SLOTS, type Progress, type Quest, type QuestId, type Slot } from './progress';
import type { Landed } from './tricks';

const TEXT = {
  ru: { near: 'Впритирку', tricks: ['Бэкфлип', 'Фронтфлип', 'Вертушка 360', 'Бочка', 'Без рук', 'Хлопок', 'Барспин', 'Тейблтоп', 'Супермен', 'Икс-ап', 'Тейлвип', 'Крэнкфлип', 'Ноги в стороны', 'Бег по воздуху', 'Кэн-кэн', 'Подброс велика', 'За седло'], clean: 'Чисто', crash: 'Падение', best: 'Рекорд', record: 'Новый рекорд!', meters: 'Метры', stunts: 'Трюки', air: ['Держи — вращение', 'Тап — трюк', 'Свайп — выбери вращение'], night: 'Ночь догнала', kmh: 'км/ч', m: 'м', mega: 'Мегапрыжок', biomes: ['Лес', 'Каньон', 'Снега', 'Осенняя роща', 'Вулкан', 'Сад сакуры', 'Тропики'],
    weather: ['', 'дождь', 'туман', 'гроза', 'ночь'], snow: 'метель',
    quest: {
      back: 'Сделай бэкфлипы', tricks: 'Сделай трюки', clean: 'Метры без падений', near: 'Проедь впритирку', orbs: 'Собери искры', mega: 'Сделай мегапрыжки',
      combo: 'Два трюка за прыжок', flow: 'Набери множитель', dist: 'Проедь метры', risky: 'Выбери опасную дорогу',
    } as Record<QuestId, string>,
    title: ['Гонка', 'с закатом'], pause: 'Пауза', go: 'Продолжить', restart: 'Заново', next: 'До звания',
    ranks: ['Турист', 'Любитель кочек', 'Гроза трамплинов', 'Укротитель руля', 'Бэкфлип-барон', 'Повелитель заката', 'Легенда склона'],
    loading: 'Загрузка…', menu: 'Меню', sound: ['Звук: выкл', 'Звук: вкл'], garage: 'Гараж', daily: 'Трасса дня', random: 'Случайная трасса', today: 'Сегодня', ride: 'Поехали', coins: 'Монеты', done: 'Задание выполнено', poor: 'Не хватает монет',
    slots: { bike: 'Велосипед', paint: 'Краска', wheel: 'Колёса', bar: 'Руль', glove: 'Перчатки', jacket: 'Куртка', shoe: 'Обувь' } as Record<Slot, string>,
    items: {
      bike: ['Закат', 'Лагуна', 'Лимон с крылом', 'Городской с корзиной', 'Золотой', 'БМХ', 'Даунхилл', 'Фэтбайк', 'Чоппер', 'Электромото', 'Неон'],
      paint: ['Заводская', 'Красная', 'Синяя', 'Розовая', 'Белая', 'Чёрная матовая', 'Хром', 'Хамелеон', 'Пламя'], wheel: ['Обычные', 'Белобокие', 'Красные', 'Литые', 'Золотые', 'Диски', 'Неоновые'],
      bar: ['Обычный', 'Кроссовый', 'С рогами', 'С кисточками', 'С гирляндой', 'БМХ', 'Неоновый', 'С фарами'], glove: ['Графит', 'Красные', 'Мятные', 'Скелет', 'Золотые', 'Синие', 'Кожаные'],
      jacket: ['Под перчатки', 'Жёлтая', 'Джинсовая', 'Гоночная', 'Лётная', 'Полосатая'], shoe: ['Рыжие кеды', 'Белые кеды', 'Красные', 'Ботинки', 'Мятный костюм', 'Фиолетовые'],
    } as Record<Slot, string[]>,
  },
  en: { near: 'Close call', tricks: ['Backflip', 'Frontflip', '360 spin', 'Barrel roll', 'No-hander', 'Clap', 'Barspin', 'Tabletop', 'Superman', 'X-up', 'Tailwhip', 'Crankflip', 'No-footer', 'Air run', 'Can-can', 'Bikeflip', 'Seat grab'], clean: 'Clean', crash: 'Crash', best: 'Best', record: 'New record!', meters: 'Metres', stunts: 'Tricks', air: ['Hold to flip', 'Tap for a pose', 'Swipe to pick a spin'], night: 'Night caught you', kmh: 'km/h', m: 'm', mega: 'Mega jump', biomes: ['Forest', 'Canyon', 'Snowfields', 'Autumn grove', 'Volcano', 'Sakura garden', 'Tropics'],
    weather: ['', 'rain', 'fog', 'storm', 'night'], snow: 'blizzard',
    quest: {
      back: 'Land backflips', tricks: 'Land tricks', clean: 'Metres without a crash', near: 'Close calls', orbs: 'Collect sparks', mega: 'Hit mega jumps',
      combo: 'Two tricks in one jump', flow: 'Reach the multiplier', dist: 'Ride metres', risky: 'Take the risky road',
    } as Record<QuestId, string>,
    title: ['Sunset', 'Race'], pause: 'Paused', go: 'Continue', restart: 'Restart', next: 'Next rank',
    ranks: ['Tourist', 'Bump lover', 'Ramp raider', 'Handlebar tamer', 'Backflip baron', 'Sunset lord', 'Slope legend'],
    loading: 'Loading…', menu: 'Menu', sound: ['Sound: off', 'Sound: on'], garage: 'Garage', daily: 'Daily track', random: 'Random track', today: 'Today', ride: 'Ride', coins: 'Coins', done: 'Quest complete', poor: 'Not enough coins',
    slots: { bike: 'Bike', paint: 'Paint', wheel: 'Wheels', bar: 'Handlebar', glove: 'Gloves', jacket: 'Jacket', shoe: 'Shoes' } as Record<Slot, string>,
    items: {
      bike: ['Sunset', 'Lagoon', 'Lemon with a fender', 'City with a basket', 'Gold', 'BMX', 'Downhill', 'Fat bike', 'Chopper', 'Electric moto', 'Neon'],
      paint: ['Factory', 'Red', 'Blue', 'Pink', 'White', 'Matte black', 'Chrome', 'Chameleon', 'Flame'], wheel: ['Plain', 'Whitewalls', 'Red', 'Cast', 'Gold', 'Discs', 'Neon'],
      bar: ['Plain', 'Motocross', 'Bar ends', 'Streamers', 'Fairy lights', 'BMX', 'Neon', 'Rally lamps'], glove: ['Graphite', 'Red', 'Mint', 'Skeleton', 'Gold', 'Blue', 'Leather'],
      jacket: ['Match gloves', 'Yellow', 'Denim', 'Racing', 'Bomber', 'Striped'], shoe: ['Rust sneakers', 'White sneakers', 'Red', 'Boots', 'Mint suit', 'Purple'],
    } as Record<Slot, string[]>,
  },
};
/** Score needed for every rank. */
const RANKS = [0, 1000, 2500, 4500, 7000, 11000, 18000];
const $ = (id: string) => document.getElementById(id)!;
/** Swatch colours of the garage items. */
const SWATCH: Record<Slot, string[]> = {
  bike: ['#c8502c', '#1f9aa8', '#e8c820', '#7fae8e', '#e0a92e', '#c9cdd8', '#b3202a', '#e07326', '#7a2470', '#f2efe6', '#14161f'],
  paint: ['linear-gradient(135deg,#c8502c 50%,#1f9aa8 50%)', '#c01c1c', '#2257cc', '#e36bb0', '#f2efe6', '#22242b', 'linear-gradient(#fff,#8d93a3)', 'linear-gradient(135deg,#17c0a8,#7a2ac8)', 'linear-gradient(135deg,#ffb52e,#d01a52)'],
  wheel: ['#31343f', '#f2efe6', '#c01c1c', '#565b6b', '#e0b04a', '#d8d2c4', '#28e0ff'],
  bar: ['#30333d', '#d23a2a', '#b9bdc8', '#e36bb0', '#ffd27a', '#2257cc', '#28e0ff', '#ffe9b8'], glove: ['#24282e', '#b3261e', '#4fb79a', '#e8e6df', '#d99a22', '#2a60cc', '#8a5a34'],
  jacket: ['#323c48', '#e0b01e', '#4a6f9f', 'linear-gradient(90deg,#f2efe6 50%,#c01c1c 50%)', '#5a3520', 'linear-gradient(90deg,#d8437f 50%,#2b8fac 50%)'], shoe: ['#8f3a26', '#f2efe6', '#c01c1c', '#6b4526', '#f2d04a', '#7a42cc'],
};

export class Ui {
  private t = TEXT.en;
  private score = $('score'); private mult = $('mult'); private pips = $('pips'); private speed = $('speed');
  private bar = $('lead'); private dot = $('dot'); private leadM = $('leadm');
  private pops = [...document.querySelectorAll<HTMLElement>('.pop')];
  private zone = this.pops.pop()!;
  private result = $('result');
  private hintDrag = $('hint-drag'); private hintHold = $('hint-hold');
  private hintText = $('hint-text');
  private stickEl = $('stick'); private knob = $('knob');
  private popI = 0; private lesson = -1;
  private last = { score: -1, flow: -1, combo: -1, speed: -1, lead: -1 };

  private rank(score: number) { let i = 0; while (i < RANKS.length - 1 && score >= RANKS[i + 1]) i++; return i; }

  language(tag: string) {
    this.t = /^(ru|uk|be|kk)/i.test(tag) ? TEXT.ru : TEXT.en;
    document.documentElement.lang = this.t === TEXT.ru ? 'ru' : 'en';
    this.lesson = -1;
    $('kmh').textContent = this.t.kmh;
    $('lm').textContent = this.t.m;
    $('b-garage').textContent = this.t.garage;
    $('g-title').textContent = this.t.garage;
    $('g-ride').textContent = $('m-ride').textContent = this.t.ride;
    $('b-menu').textContent = $('g-menu').textContent = this.t.menu;
    $('m-garage').textContent = this.t.garage;
    $('m-daily').textContent = this.t.daily;
    this.t.title.forEach((x, i) => { $('m-title').children[i].textContent = x; });
    $('p-title').textContent = this.t.pause;
    $('load-text').textContent = this.t.loading;
    $('p-go').textContent = this.t.go;
    $('p-again').textContent = this.t.restart;
    $('p-menu').textContent = this.t.menu;
    $('b-again').textContent = this.t.restart;
    $('b-pause').setAttribute('aria-label', this.t.pause);
  }

  update(score: number, flow: number, combo: number, speed: number, lead: number) {
    const L = this.last, kmh = Math.round(speed * 3.6), m = Math.round(lead);
    if (score !== L.score) this.score.textContent = String((L.score = score));
    if (flow !== L.flow) {
      if (flow > L.flow && L.flow > 0) this.replay(this.mult, 'bump');
      this.mult.textContent = '×' + (L.flow = flow);
      this.mult.dataset.level = String(flow);
    }
    if (combo !== L.combo) this.pips.dataset.n = String((L.combo = combo));
    if (kmh !== L.speed) this.speed.textContent = String((L.speed = kmh));
    if (m !== L.lead) {
      L.lead = m;
      this.leadM.textContent = String(m);
      this.dot.style.left = (m / CFG.sunset.maxLead) * 100 + '%';
      this.bar.classList.toggle('danger', m < CFG.sunset.danger);
    }
  }

  private replay(el: HTMLElement, cls: string) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  private pop(text: string, kind: string, el = this.pops[(this.popI = (this.popI + 1) % this.pops.length)]) {
    el.textContent = text;
    el.className = 'pop ' + kind;
    this.replay(el, 'show');
  }
  near(points: number) { this.pop(`${this.t.near} +${points}`, 'near'); }
  tricks(done: Landed[], points: number) {
    const text = done.map((d) => this.t.tricks[d.id] + (d.n > 1 ? ' ×' + d.n : '')).join(' + ');
    this.pop(`${text} +${points}`, done.length > 1 ? 'flip combo' : 'flip');
  }
  clean() { this.pop(this.t.clean + '!', 'clean'); }
  biome(i: number, weather: number, daily: boolean) {
    const w = weather && i === 2 && weather !== 2 && weather !== 4 ? this.t.snow : this.t.weather[weather];
    this.pop((daily ? this.t.daily + ': ' : '') + this.t.biomes[i] + (w ? ', ' + w : ''), 'biome', this.zone);
  }

  // ---- quests, garage ------------------------------------------------

  private questLeft = 0;
  private line(q: Quest, goal: number) { return `<li class="${q.done ? 'done' : ''}" style="--p:${(q.done ? 1 : q.have / goal) * 100}%"><span>${this.t.quest[q.id]}</span> <b>${q.id === 'flow' ? '×' + goal : `${q.have}/${goal}`}</b></li>`; }
  /** The list shows up at the start and whenever something is finished. */
  quests(p: Progress, hold: number) {
    $('quests').innerHTML = p.quests.map((q) => this.line(q, p.goal(q))).join('');
    $('quests').classList.add('on');
    this.questLeft = hold;
  }
  questDone(p: Progress, reward: number) {
    this.pop(`${this.t.done} +${reward}`, 'quest');
    this.quests(p, 3);
  }

  private tab: Slot = 'bike';
  /** `look` turns the podium to a slot, `pick` buys or wears an item. */
  garage(p: Progress, look: (slot: Slot) => void, pick: (slot: Slot, i: number) => boolean) {
    $('g-coins').textContent = p.purse;
    const slot = this.tab, names = this.t.items[slot];
    look(slot);
    const title = $('g-name');
    title.textContent = names[p.use[slot]];
    $('g-tabs').replaceChildren(...SLOTS.map((s) => {
      const b = document.createElement('button');
      b.textContent = this.t.slots[s];
      b.className = s === slot ? 'on' : '';
      b.setAttribute('aria-pressed', String(s === slot));
      b.onclick = () => { this.tab = s; this.garage(p, look, pick); $('g-tabs').querySelector<HTMLElement>('.on')?.focus(); };
      return b;
    }));
    $('g-rows').replaceChildren(...PRICES[slot].map((price, i) => {
      const b = document.createElement('button'), own = p.owned.has(slot + i);
      b.className = 'item' + (p.use[slot] === i ? ' used' : '') + (own ? '' : !p.affords(price) ? ' poor' : ' shop');
      b.style.setProperty('--c', SWATCH[slot][i]);
      b.setAttribute('aria-label', names[i] + (own ? '' : `, ${price}`));
      b.innerHTML = `<i></i><span>${own ? (p.use[slot] === i ? '✓' : '') : price}</span>`;
      b.onclick = () => {
        if (pick(slot, i)) { this.garage(p, look, pick); $('g-rows').querySelectorAll('button')[i].focus(); }
        else title.textContent = `${names[i]}: ${this.t.poor}`;
      };
      return b;
    }));
    $('g-tabs').querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    document.body.classList.add('garage', 'over');
    this.result.classList.remove('on');
  }
  menu(p: Progress, sound: boolean) {
    $('m-best').textContent = `${this.t.best}: ${p.best}`;
    $('m-coins').textContent = p.purse;
    $('m-rank').textContent = this.t.ranks[this.rank(p.best)];
    $('m-quests').innerHTML = p.quests.map((q) => this.line(q, p.goal(q))).join('');
    this.sound(sound);
    document.body.classList.add('menu', 'over');
  }
  sound(on: boolean) { $('m-sound').textContent = $('p-sound').textContent = this.t.sound[on ? 1 : 0]; }
  closeGarage() { document.body.classList.remove('garage', 'over'); }
  mega() { this.pop(this.t.mega + '!', 'flip'); }
  crash() { this.pop(this.t.crash, 'crash'); }
  pause(on: boolean) { document.body.classList.toggle('halt', on); }

  /** Joystick under the thumb; it goes back to its corner when let go. */
  stick(held: boolean, x: number, y: number, lean: number) {
    const s = this.stickEl.style;
    this.stickEl.classList.toggle('held', held);
    s.left = held ? `${x}px` : '';
    s.top = held ? `${y}px` : '';
    this.knob.style.transform = held ? `translateX(${lean * CFG.stick.travel}px)` : '';
  }

  /** `air` is the lesson to show in a jump: 0 hold, 1 tap, 2 swipe, -1 none. */
  hints(drag: boolean, air: number) {
    this.hintDrag.classList.toggle('on', drag);
    this.hintHold.classList.toggle('on', air >= 0);
    if (air < 0 || air === this.lesson) return;
    this.lesson = air;
    this.hintHold.dataset.lesson = String(air);
    this.hintText.textContent = this.t.air[air];
  }

  private total = 0; private counted = 1;
  /** Timers of the interface run on game time, so a pause holds them as well. */
  tick(dt: number) {
    if (this.questLeft > 0 && (this.questLeft -= dt) <= 0) $('quests').classList.remove('on');
    if (this.counted < 1) {
      this.counted = Math.min(1, this.counted + dt / 0.7);
      $('r-score').textContent = String(Math.round(this.total * (1 - (1 - this.counted) ** 3)));
    }
  }

  showResult(score: number, p: Progress, meters: number, stunts: number, record: boolean, daily: boolean, calm: boolean) {
    const t = this.t;
    const rank = this.rank(score);
    $('r-title').textContent = t.night;
    $('r-rank').textContent = t.ranks[rank];
    $('r-next').textContent = rank < RANKS.length - 1 ? `${t.next} «${t.ranks[rank + 1]}»: ${RANKS[rank + 1] - score}` : '';
    // The score runs up, unless motion is reduced or another run has begun.
    this.total = score;
    this.counted = calm ? 1 : 0;
    $('r-score').textContent = String(calm ? score : 0);
    $('r-best').textContent = (record ? t.record : `${t.best} ${p.best}`) + (daily ? ` · ${t.today} ${p.dayBest}` : '');
    $('r-best').classList.toggle('record', record);
    $('r-m').textContent = String(meters);
    $('r-ml').textContent = t.meters;
    $('r-f').textContent = String(stunts);
    $('r-fl').textContent = t.stunts;
    $('r-c').textContent = '+' + p.earned;
    $('r-cl').textContent = `${t.coins}: ${p.purse}`;
    $('r-quests').innerHTML = p.quests.map((q) => this.line(q, p.goal(q))).join('');
    $('b-daily').textContent = daily ? t.random : t.daily;
    this.result.classList.add('on');
    document.body.classList.add('over');
  }
  hideResult() {
    this.result.classList.remove('on');
    this.counted = 1;
    document.body.classList.remove('over', 'garage', 'menu', 'halt');
    this.pops.forEach((p) => (p.className = 'pop'));
    this.zone.className = 'pop';
  }
}
