// The name an account goes by until its player picks one: always the same for
// the same account, and easy to read out. At most 18 characters, like a chosen name.

import { createHash } from 'node:crypto';

const FIRST = ['Amber', 'Ashen', 'Brave', 'Bright', 'Clever', 'Copper', 'Dusky', 'Gentle', 'Gilded', 'Hidden', 'Humble', 'Hushed', 'Lucky', 'Mellow', 'Merry', 'Misty', 'Mossy', 'Nimble', 'Quiet', 'Rowan', 'Rustic', 'Silver', 'Sleepy', 'Solemn', 'Spry', 'Starry', 'Steady', 'Sunny', 'Velvet', 'Wild', 'Windy', 'Wintry'];
const SECOND = ['Acorn', 'Badger', 'Beetle', 'Bramble', 'Candle', 'Cricket', 'Falcon', 'Fern', 'Finch', 'Harbor', 'Hazel', 'Heron', 'Ivy', 'Kettle', 'Lantern', 'Magpie', 'Marten', 'Moth', 'Otter', 'Pebble', 'Pine', 'Raven', 'Reed', 'Robin', 'Sparrow', 'Stoat', 'Thistle', 'Toad', 'Walnut', 'Willow', 'Wren', 'Yarrow'];

export function defaultUsername(id) {
  const hash = createHash('sha256').update(`skirry-name:${id}`).digest();
  return `${FIRST[hash[0] % 32]} ${SECOND[hash[1] % 32]} ${100 + hash.readUInt16BE(2) % 900}`;
}
