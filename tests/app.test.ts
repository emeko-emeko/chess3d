import { describe, expect, it } from 'vitest';
import { HOST, inviteLink, socketUrl } from '../src/net/room';

const at = (url: string) => {
  const { protocol, hostname, search, href } = new URL(url);
  return { protocol, hostname, search, href };
};

describe('адреса в браузере и в приложении', () => {
  it('сокет: https и приложение — wss, локальная разработка — ws', () => {
    expect(socketUrl('/x', at('https://chess3d-two.vercel.app/'))).toBe(`wss://${HOST}/x`);
    expect(socketUrl('/x', at('http://tauri.localhost/'))).toBe(`wss://${HOST}/x`);
    expect(socketUrl('/x', at('http://localhost:5173/'))).toBe(`ws://${HOST}/x`);
  });
  it('приглашение из приложения ведёт на сайт', () => {
    expect(inviteLink(at('http://tauri.localhost/?room=abc'))).toBe('https://chess3d-two.vercel.app/?room=abc');
  });
  it('приглашение в браузере — адрес страницы', () => {
    expect(inviteLink(at('http://localhost:5173/?room=abc'))).toBe('http://localhost:5173/?room=abc');
  });
});
