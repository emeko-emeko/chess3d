/** Готовые дебюты: название и ходы в SAN с первого хода. Правильность ходов проверяет `tests/openings.test.ts`. */
export interface Opening {
  name: string;
  moves: string[];
}

const o = (name: string, line: string): Opening => ({ name, moves: line.split(' ') });

export const OPENINGS: Opening[] = [
  o('Итальянская партия', 'e4 e5 Nf3 Nc6 Bc4 Bc5'),
  o('Испанская партия', 'e4 e5 Nf3 Nc6 Bb5 a6'),
  o('Шотландская партия', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4'),
  o('Защита двух коней', 'e4 e5 Nf3 Nc6 Bc4 Nf6'),
  o('Русская партия', 'e4 e5 Nf3 Nf6'),
  o('Венский гамбит', 'e4 e5 Nc3 Nf6 f4'),
  o('Королевский гамбит', 'e4 e5 f4 exf4'),
  o('Сицилианская защита, вариант Найдорфа', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'),
  o('Сицилианская защита, вариант дракона', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6'),
  o('Французская защита', 'e4 e6 d4 d5'),
  o('Защита Каро-Канн', 'e4 c6 d4 d5'),
  o('Скандинавская защита', 'e4 d5 exd5 Qxd5 Nc3 Qa5'),
  o('Защита Пирца', 'e4 d6 d4 Nf6 Nc3 g6'),
  o('Защита Алёхина', 'e4 Nf6 e5 Nd5 d4 d6'),
  o('Ферзевый гамбит, принятый', 'd4 d5 c4 dxc4'),
  o('Ферзевый гамбит, отказанный', 'd4 d5 c4 e6 Nc3 Nf6'),
  o('Славянская защита', 'd4 d5 c4 c6 Nf3 Nf6'),
  o('Староиндийская защита', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6'),
  o('Защита Нимцовича', 'd4 Nf6 c4 e6 Nc3 Bb4'),
  o('Защита Грюнфельда', 'd4 Nf6 c4 g6 Nc3 d5'),
  o('Голландская защита', 'd4 f5 g3 Nf6 Bg2 e6'),
  o('Лондонская система', 'd4 d5 Bf4 Nf6 e3 e6 Nf3 Bd6'),
  o('Английское начало', 'c4 e5 Nc3 Nf6 Nf3 Nc6'),
  o('Дебют Рети', 'Nf3 d5 c4 e6 g3'),
];
