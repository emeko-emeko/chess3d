import { describe, expect, it } from 'vitest';
import { createRoom } from '../party/room';

function twoPlayers() {
  const room = createRoom();
  const a = room.join();
  const b = room.join();
  if (!a.ok || !b.ok) throw new Error('join failed');
  return { room, a: a.token, b: b.token };
}

describe('комната партии', () => {
  it('первый игрок получает белых, второй чёрных', () => {
    const room = createRoom();
    const a = room.join();
    const b = room.join();
    expect(a.ok && a.seat).toBe('w');
    expect(b.ok && b.seat).toBe('b');
  });

  it('третий игрок не занимает место', () => {
    const { room } = twoPlayers();
    expect(room.join()).toEqual({ ok: false, error: 'Нет свободного места' });
  });

  it('токен выдаётся сервером и уникален', () => {
    const { a, b } = twoPlayers();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(32);
  });

  it('состояние показывает занятость мест, а не токены', () => {
    const room = createRoom();
    const r = room.join('w');
    if (!r.ok) throw new Error();
    expect(JSON.stringify(r.state)).not.toContain(r.token);
    expect(r.state.seats).toEqual({ w: true, b: false });
  });

  it('возврат на место по токену', () => {
    const { room, a } = twoPlayers();
    const r = room.join(undefined, a);
    expect(r.ok && r.seat).toBe('w');
  });

  it('неверный токен не даёт места', () => {
    const { room } = twoPlayers();
    expect(room.join(undefined, 'подделка')).toEqual({ ok: false, error: 'Место не найдено' });
  });

  it('подмена playerId из состояния не даёт ходить за соперника', () => {
    const { room, b } = twoPlayers();
    expect(room.act('не-токен', { type: 'move', from: 'e2', to: 'e4' })).toEqual({
      ok: false,
      error: 'Вы не занимаете место в комнате',
    });
    expect(room.act(b, { type: 'move', from: 'e7', to: 'e5' })).toEqual({ ok: false, error: 'Сейчас ход соперника' });
  });

  it('легальный ход принимается и меняет очерёдность', () => {
    const { room, a } = twoPlayers();
    const r = room.act(a, { type: 'move', from: 'e2', to: 'e4' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.fen).toContain(' b ');
  });

  it('нелегальный ход отклоняется, позиция не меняется', () => {
    const { room, a } = twoPlayers();
    expect(room.act(a, { type: 'move', from: 'e2', to: 'e5' })).toEqual({ ok: false, error: 'Нелегальный ход' });
    expect(room.act(a, { type: 'move', from: 'e2', to: 'e4' }).ok).toBe(true);
  });

  it('сдача завершает партию', () => {
    const { room, b } = twoPlayers();
    const r = room.act(b, { type: 'resign' });
    expect(r.ok && r.state.over).toBe(true);
  });

  it('ничья принимается только соперником предложившего', () => {
    const { room, a, b } = twoPlayers();
    room.act(a, { type: 'offerDraw' });
    expect(room.act(a, { type: 'acceptDraw' }).ok).toBe(false);
    const r = room.act(b, { type: 'acceptDraw' });
    expect(r.ok && r.state.over).toBe(true);
  });

  it('ход снимает предложение ничьи', () => {
    const { room, a, b } = twoPlayers();
    room.act(a, { type: 'offerDraw' });
    room.act(a, { type: 'move', from: 'e2', to: 'e4' });
    expect(room.act(b, { type: 'acceptDraw' }).ok).toBe(false);
  });

  it('после окончания партии ходы отклоняются', () => {
    const { room, a } = twoPlayers();
    room.act(a, { type: 'resign' });
    expect(room.act(a, { type: 'move', from: 'e2', to: 'e4' })).toEqual({ ok: false, error: 'Партия окончена' });
  });
});

describe('комната из поиска', () => {
  /** Комната пары из поиска 3+2; `rnd` решает цвет первого вошедшего. */
  function matched(rnd = 0) {
    let t = 0;
    const room = createRoom(() => t, () => rnd);
    room.forMatch('180+2');
    return { room, wait: (ms: number) => (t += ms) };
  }
  /** То же с двумя игроками: токены по цветам. */
  function seated() {
    const m = matched();
    const a = m.room.join();
    const b = m.room.join();
    if (!a.ok || !b.ok) throw new Error('join failed');
    return { ...m, w: a.token, b: b.token };
  }

  it('цвет первого случайный, второй получает другой, выбор клиента не учитывается', () => {
    for (const [rnd, first, second] of [[0, 'w', 'b'], [0.9, 'b', 'w']] as const) {
      const { room } = matched(rnd);
      const a = room.join(second);
      const b = room.join(first);
      expect([a.ok && a.seat, b.ok && b.seat]).toEqual([first, second]);
    }
  });

  it('время берётся из поиска, а не от игрока', () => {
    const { room } = matched();
    room.join(undefined, undefined, '60+0');
    expect(room.state().pgn).toContain('[TimeControl "180+2"]');
  });

  it('без первого хода за 30 секунд партия отменяется без победителя', () => {
    const { room, wait } = seated();
    wait(29_999);
    expect(room.checkFlag()).toBe(false);
    expect(room.timeLeft()).toBe(1);
    wait(1);
    expect(room.checkFlag()).toBe(true);
    expect(room.state().over).toBe(true);
    expect(room.state().pgn).toContain('[Termination "abandoned"]');
    expect(room.state().pgn).toContain('[Result "*"]');
    expect(room.timeLeft()).toBeNull();
  });

  it('соперник не пришёл — партия тоже отменяется', () => {
    const { room, wait } = matched();
    room.join();
    wait(30_000);
    expect(room.checkFlag()).toBe(true);
  });

  it('первый ход после срока не засчитывается', () => {
    const { room, w, wait } = seated();
    wait(30_000);
    const r = room.act(w, { type: 'move', from: 'e2', to: 'e4' });
    expect(r.ok && r.state.over).toBe(true);
    expect(r.ok && r.state.pgn).not.toContain('e4');
  });

  it('сделанный вовремя ход снимает отмену, дальше идут обычные часы', () => {
    const { room, w, wait } = seated();
    wait(29_000);
    room.act(w, { type: 'move', from: 'e2', to: 'e4' });
    wait(60_000);
    expect(room.checkFlag()).toBe(false);
    expect(room.timeLeft()).toBe(120_000);
  });

  it('в партии по ссылке отмены нет', () => {
    let t = 0;
    const room = createRoom(() => t);
    room.join(undefined, undefined, '180+2');
    t = 600_000;
    expect(room.checkFlag()).toBe(false);
    expect(room.state().over).toBe(false);
  });
});

describe('комната с контролем времени', () => {
  /** Комната с подставными часами; второй игрок просит другое время. */
  function timed(time = '180+2') {
    let t = 0;
    const room = createRoom(() => t);
    const a = room.join(undefined, undefined, time);
    const b = room.join(undefined, undefined, '60+0');
    if (!a.ok || !b.ok) throw new Error('join failed');
    return { room, a: a.token, b: b.token, wait: (ms: number) => (t += ms) };
  }

  it('время задаёт создатель комнаты, время второго игрока не учитывается', () => {
    expect(timed().room.state().pgn).toContain('[TimeControl "180+2"]');
  });

  it('неизвестный контроль — партия без лимита', () => {
    for (const time of ['999999+0', 'мусор', 'none']) {
      const { room } = timed(time);
      expect(room.state().pgn).not.toContain('TimeControl');
      expect(room.timeLeft()).toBeNull();
    }
  });

  it('до первого хода белых часы стоят', () => {
    const { room, wait } = timed();
    wait(600_000);
    expect(room.state().spent).toEqual({ w: 0, b: 0 });
    expect(room.timeLeft()).toBeNull();
  });

  it('время думающего копится, добавка идёт сделавшему ход', () => {
    const { room, a, b, wait } = timed();
    room.act(a, { type: 'move', from: 'e2', to: 'e4' });
    wait(5000);
    expect(room.state().spent).toEqual({ w: 0, b: 5000 });
    expect(room.timeLeft()).toBe(175_000);
    room.act(b, { type: 'move', from: 'e7', to: 'e5' });
    expect(room.timeLeft()).toBe(182_000); // белые: 180 с и добавка за ход
  });

  it('ход после окончания времени не засчитывается, партия окончена по времени', () => {
    const { room, a, b, wait } = timed();
    room.act(a, { type: 'move', from: 'e2', to: 'e4' });
    wait(180_000);
    const r = room.act(b, { type: 'move', from: 'e7', to: 'e5' });
    expect(r.ok && r.state.over).toBe(true);
    expect(r.ok && r.state.pgn).toContain('[Result "1-0"]');
    expect(r.ok && r.state.pgn).not.toContain('e5');
    expect(r.ok && r.state.spent).toEqual({ w: 0, b: 180_000 });
  });

  it('просрочка объявляется и без действий игроков, один раз, дальше часы стоят', () => {
    const { room, a, wait } = timed();
    room.act(a, { type: 'move', from: 'e2', to: 'e4' });
    wait(179_999);
    expect(room.checkFlag()).toBe(false);
    wait(1);
    expect(room.checkFlag()).toBe(true);
    expect(room.checkFlag()).toBe(false);
    wait(60_000);
    expect(room.state().spent.b).toBe(180_000);
    expect(room.timeLeft()).toBeNull();
  });

  it('вернувшийся по токену получает текущее время или итог', () => {
    const { room, a, b, wait } = timed();
    room.act(a, { type: 'move', from: 'e2', to: 'e4' });
    wait(10_000);
    const back = room.join(undefined, b);
    expect(back.ok && back.state.spent.b).toBe(10_000);
    wait(170_000);
    const late = room.join(undefined, b);
    expect(late.ok && late.state.over).toBe(true);
  });

  it('сдача останавливает часы', () => {
    const { room, a, wait } = timed();
    room.act(a, { type: 'move', from: 'e2', to: 'e4' });
    wait(1000);
    room.act(a, { type: 'resign' });
    wait(60_000);
    expect(room.state().spent.b).toBe(1000);
    expect(room.timeLeft()).toBeNull();
  });
});
