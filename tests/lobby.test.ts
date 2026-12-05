import { describe, expect, it } from 'vitest';
import { createLobby } from '../party/lobby';
import { matchEvents, matchRoomId, matchTime, SEARCH_TIMES } from '../src/game/match';

const lobby = () => createLobby(() => 'id');

describe('комната из поиска', () => {
  it('время зашито в идентификатор и читается обратно', () => {
    for (const time of SEARCH_TIMES) expect(matchTime(matchRoomId(time, 'abc-1'))).toBe(time);
  });

  it('обычная ссылка и неизвестное время — не из поиска', () => {
    for (const room of ['a1b2c3d4', 'm_7_7_abc', 'm_180_2', 'xm_180_2_abc']) expect(matchTime(room)).toBeNull();
  });

  it('без лимита в поиске нет', () => {
    expect(SEARCH_TIMES).toEqual(['60+0', '180+2', '300+0', '600+0', '900+10']);
  });
});

describe('очередь поиска', () => {
  it('первый ждёт, второй с тем же временем образует пару', () => {
    const l = lobby();
    expect(l.join('a', '180+2')).toEqual({ ok: true, match: null });
    expect(l.count()).toBe(1);
    expect(l.join('b', '180+2')).toEqual({ ok: true, match: { ids: ['a', 'b'], room: 'm_180_2_id' } });
    expect(l.count()).toBe(0);
  });

  it('разное время не соединяется', () => {
    const l = lobby();
    l.join('a', '60+0');
    expect(l.join('b', '180+2')).toEqual({ ok: true, match: null });
    expect(l.count()).toBe(2);
  });

  it('ушедший из очереди не достаётся следующему', () => {
    const l = lobby();
    l.join('a', '60+0');
    l.leave('a');
    expect(l.join('b', '60+0')).toEqual({ ok: true, match: null });
    expect(l.count()).toBe(1);
  });

  it('повторный запрос не соединяет игрока с самим собой и меняет время', () => {
    const l = lobby();
    l.join('a', '60+0');
    expect(l.join('a', '60+0')).toEqual({ ok: true, match: null });
    l.join('a', '300+0');
    expect(l.count()).toBe(1);
    expect(l.join('b', '60+0')).toEqual({ ok: true, match: null });
  });

  it('неизвестное время отклоняется', () => {
    const l = lobby();
    for (const time of ['none', '1+1', '', undefined]) expect(l.join('a', time).ok).toBe(false);
    expect(l.count()).toBe(0);
  });
});

describe('поиск со случайными событиями', () => {
  it('пару получают только игроки с одинаковым положением переключателя', () => {
    const l = lobby();
    l.join('a', '180+2');
    expect(l.join('b', '180+2', true)).toEqual({ ok: true, match: null });
    expect(l.join('c', '180+2', true)).toEqual({ ok: true, match: { ids: ['b', 'c'], room: 'me_180_2_id' } });
    expect(matchEvents('me_180_2_id')).toBe(true);
    expect(matchTime('me_180_2_id')).toBe('180+2');
    expect(matchEvents('m_180_2_id')).toBe(false);
    expect(matchEvents('me_7_7_x')).toBe(false);
  });
});
