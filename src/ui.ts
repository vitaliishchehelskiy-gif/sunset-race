import { CFG } from './config';
import { PRICES, SLOTS, type Progress, type Quest, type QuestId, type Slot } from './progress';
import type { Landed } from './tricks';

const TEXT = {
  ru: { near: 'Впритирку', tricks: ['Бэкфлип', 'Фронтфлип', 'Вертушка 360', 'Бочка', 'Без рук', 'Хлопок', 'Барспин', 'Тейблтоп', 'Супермен'], clean: 'Чисто', crash: 'Падение', best: 'Рекорд', record: 'Новый рекорд!', meters: 'Метры', stunts: 'Трюки', air: ['Держи — вращение', 'Тап — трюк руками', 'Свайп — выбери вращение'], again: 'Тап — ещё раз', night: 'Ночь догнала', kmh: 'км/ч', m: 'м', mega: 'Мегапрыжок', biomes: ['Лес', 'Каньон', 'Снега', 'Осенняя роща', 'Вулкан'],
    weather: ['', 'дождь', 'туман', 'гроза', 'ночь'], snow: 'метель', danger: 'Коротко и опасно', calm: 'Спокойный объезд',
    quest: {
      back: 'Сделай бэкфлипы', tricks: 'Сделай трюки', clean: 'Метры без падений', near: 'Проедь впритирку', orbs: 'Собери искры', mega: 'Сделай мегапрыжки',
      combo: 'Два трюка за прыжок', flow: 'Набери множитель', dist: 'Проедь метры', risky: 'Выбери опасную дорогу',
    } as Record<QuestId, string>,
    garage: 'Гараж', daily: 'Трасса дня', random: 'Случайная трасса', today: 'Сегодня', ride: 'Поехали', coins: 'Монеты', done: 'Задание выполнено', poor: 'Не хватает монет',
    slots: { bike: 'Велосипед', bar: 'Руль', glove: 'Перчатки' } as Record<Slot, string>,
    items: {
      bike: ['Закат', 'Лагуна', 'Лимон с крылом', 'Городской с корзиной', 'Золотой'], bar: ['Обычный', 'Кроссовый', 'С рогами', 'С кисточками', 'С гирляндой'],
      glove: ['Графит', 'Красные', 'Мятные', 'Скелет', 'Золотые'],
    } as Record<Slot, string[]>,
  },
  en: { near: 'Close call', tricks: ['Backflip', 'Frontflip', '360 spin', 'Barrel roll', 'No-hander', 'Clap', 'Barspin', 'Tabletop', 'Superman'], clean: 'Clean', crash: 'Crash', best: 'Best', record: 'New record!', meters: 'Metres', stunts: 'Tricks', air: ['Hold to flip', 'Tap for a pose', 'Swipe to pick a spin'], again: 'Tap to ride again', night: 'Night caught you', kmh: 'km/h', m: 'm', mega: 'Mega jump', biomes: ['Forest', 'Canyon', 'Snowfields', 'Autumn grove', 'Volcano'],
    weather: ['', 'rain', 'fog', 'storm', 'night'], snow: 'blizzard', danger: 'Short and risky', calm: 'Safe way round',
    quest: {
      back: 'Land backflips', tricks: 'Land tricks', clean: 'Metres without a crash', near: 'Close calls', orbs: 'Collect sparks', mega: 'Hit mega jumps',
      combo: 'Two tricks in one jump', flow: 'Reach the multiplier', dist: 'Ride metres', risky: 'Take the risky road',
    } as Record<QuestId, string>,
    garage: 'Garage', daily: 'Daily track', random: 'Random track', today: 'Today', ride: 'Ride', coins: 'Coins', done: 'Quest complete', poor: 'Not enough coins',
    slots: { bike: 'Bike', bar: 'Handlebar', glove: 'Gloves' } as Record<Slot, string>,
    items: {
      bike: ['Sunset', 'Lagoon', 'Lemon with a fender', 'City with a basket', 'Gold'], bar: ['Plain', 'Motocross', 'Bar ends', 'Streamers', 'Fairy lights'],
      glove: ['Graphite', 'Red', 'Mint', 'Skeleton', 'Gold'],
    } as Record<Slot, string[]>,
  },
};
const $ = (id: string) => document.getElementById(id)!;
/** Swatch colours of the garage items. */
const SWATCH: Record<Slot, string[]> = {
  bike: ['#c8502c', '#1f9aa8', '#e8c820', '#7fae8e', '#e0a92e'], bar: ['#30333d', '#d23a2a', '#b9bdc8', '#e36bb0', '#ffd27a'], glove: ['#24282e', '#b3261e', '#4fb79a', '#e8e6df', '#d99a22'],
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
  private popI = 0; private lesson = -1;
  private last = { score: -1, flow: -1, combo: -1, speed: -1, lead: -1 };

  language(tag: string) {
    this.t = /^(ru|uk|be|kk)/i.test(tag) ? TEXT.ru : TEXT.en;
    document.documentElement.lang = this.t === TEXT.ru ? 'ru' : 'en';
    this.lesson = -1;
    $('kmh').textContent = this.t.kmh;
    $('lm').textContent = this.t.m;
    $('b-garage').textContent = this.t.garage;
    $('g-title').textContent = this.t.garage;
    $('g-ride').textContent = this.t.ride;
    $('f-left').textContent = $('f-right').textContent = '';
    this.wayKey = '';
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

  // ---- quests, forks, garage ------------------------------------------------

  private wayKey = ''; private questHide = 0;
  private line(q: Quest, goal: number) { return `<li class="${q.done ? 'done' : ''}"><span>${this.t.quest[q.id]}</span> <b>${q.id === 'flow' ? '×' + goal : `${q.have}/${goal}`}</b></li>`; }
  /** The list shows up at the start and whenever something is finished. */
  quests(p: Progress, hold: number) {
    $('quests').innerHTML = p.quests.map((q) => this.line(q, p.goal(q))).join('');
    $('quests').classList.add('on');
    clearTimeout(this.questHide);
    this.questHide = window.setTimeout(() => $('quests').classList.remove('on'), hold * 1000);
  }
  questDone(p: Progress, reward: number) {
    this.pop(`${this.t.done} +${reward}`, 'quest');
    this.quests(p, 3);
  }
  /** Which way is which; `side` is the dangerous one, 0 hides the signs. */
  fork(side: number) {
    const key = String(side);
    if (key === this.wayKey) return;
    this.wayKey = key;
    document.body.classList.toggle('fork', side !== 0);
    if (!side) return;
    for (const [id, s] of [['f-left', -1], ['f-right', 1]] as const) {
      $(id).textContent = s === side ? this.t.danger : this.t.calm;
      $(id).classList.toggle('risky', s === side);
    }
  }

  garage(p: Progress, pick: (slot: Slot, i: number) => boolean) {
    $('g-coins').textContent = `${this.t.coins}: ${p.coins}`;
    const box = $('g-rows');
    box.replaceChildren(...SLOTS.map((slot) => {
      const row = document.createElement('div'), name = document.createElement('p');
      name.textContent = `${this.t.slots[slot]}: ${this.t.items[slot][p.use[slot]]}`;
      const line = document.createElement('div');
      line.className = 'items';
      PRICES.forEach((price, i) => {
        const b = document.createElement('button'), own = p.owned.has(slot + i);
        b.className = 'item' + (p.use[slot] === i ? ' used' : '') + (own ? '' : p.coins < price ? ' poor' : ' shop');
        b.style.setProperty('--c', SWATCH[slot][i]);
        b.setAttribute('aria-label', this.t.items[slot][i] + (own ? '' : `, ${price}`));
        b.innerHTML = `<i></i><span>${own ? (p.use[slot] === i ? '✓' : '') : price}</span>`;
        b.onclick = () => {
          if (pick(slot, i)) this.garage(p, pick);
          else name.textContent = `${this.t.items[slot][i]}: ${this.t.poor}`;
        };
        line.append(b);
      });
      row.append(name, line);
      return row;
    }));
    document.body.classList.add('garage', 'over');
    this.result.classList.remove('on');
  }
  closeGarage() { document.body.classList.remove('garage', 'over'); }
  mega() { this.pop(this.t.mega + '!', 'flip'); }
  crash() { this.pop(this.t.crash, 'crash'); }

  /** `air` is the lesson to show in a jump: 0 hold, 1 tap, 2 swipe, -1 none. */
  hints(drag: boolean, air: number) {
    this.hintDrag.classList.toggle('on', drag);
    this.hintHold.classList.toggle('on', air >= 0);
    if (air < 0 || air === this.lesson) return;
    this.lesson = air;
    this.hintHold.dataset.lesson = String(air);
    this.hintText.textContent = this.t.air[air];
  }

  showResult(score: number, p: Progress, meters: number, stunts: number, record: boolean, daily: boolean) {
    const t = this.t;
    $('r-title').textContent = t.night;
    $('r-score').textContent = String(score);
    $('r-best').textContent = (record ? t.record : `${t.best} ${p.best}`) + (daily ? ` · ${t.today} ${p.dayBest}` : '');
    $('r-best').classList.toggle('record', record);
    $('r-m').textContent = String(meters);
    $('r-ml').textContent = t.meters;
    $('r-f').textContent = String(stunts);
    $('r-fl').textContent = t.stunts;
    $('r-c').textContent = '+' + p.earned;
    $('r-cl').textContent = `${t.coins}: ${p.coins}`;
    $('r-quests').innerHTML = p.quests.map((q) => this.line(q, p.goal(q))).join('');
    $('b-daily').textContent = daily ? t.random : t.daily;
    $('r-again').textContent = t.again;
    this.result.classList.add('on');
    document.body.classList.add('over');
  }
  hideResult() {
    this.result.classList.remove('on');
    document.body.classList.remove('over', 'garage');
    this.fork(0);
    this.pops.forEach((p) => (p.className = 'pop'));
    this.zone.className = 'pop';
  }
}
