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
