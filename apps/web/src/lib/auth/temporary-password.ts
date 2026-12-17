import { randomInt } from 'node:crypto';

const lowercase = 'abcdefghijkmnopqrstuvwxyz';
const uppercase = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const digits = '23456789';
const alphabet = `${lowercase}${uppercase}${digits}`;

function pick(characters: string) {
  return characters.charAt(randomInt(characters.length));
}

function shuffle(characters: string[]) {
  for (let index = characters.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    const character = characters[index]!;
    characters[index] = characters[swapIndex]!;
    characters[swapIndex] = character;
  }

  return characters.join('');
}

export function generateTemporaryPassword() {
  return Array.from({ length: 3 }, () =>
    shuffle([pick(lowercase), pick(uppercase), pick(digits), pick(alphabet)]),
  ).join('-');
}
