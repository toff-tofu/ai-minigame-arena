// Keeps the names on the map from printing over each other. A name that would
// land on another moves a line up or down, and hides if neither place is free.
export function spreadNames(names, viewport) {
  const shown = names.filter(({ node }) => !node.hidden);
  for (const { text } of shown) { text.style.marginTop = ''; text.style.visibility = ''; }
  const view = viewport.getBoundingClientRect();
  const boxes = shown.map(({ text }) => text.getBoundingClientRect()); // one layout for all of them
  const pins = shown.filter(({ node, text }) => node !== text).map(({ node }) => node.getBoundingClientRect());
  const taken = [];
  shown.forEach(({ node, text }, i) => {
    const { left, right, top, bottom, height } = boxes[i];
    const clear = (shift, others) => !others.some((b) => left < b.right + 3 && right > b.left - 3 && top + shift < b.bottom + 1 && bottom + shift > b.top - 1);
    const free = (shift) => top + shift >= view.top && bottom + shift <= view.bottom && clear(shift, taken);
    // A caption under a pin moves to the far side of the pin.
    const places = (node === text ? [0, -height, height] : [0, -(height + 22)]).filter(free);
    const shift = (node === text ? places.find((place) => clear(place, pins)) : undefined) ?? places[0];
    if (shift === undefined) { text.style.visibility = 'hidden'; return; }
    if (shift) text.style.marginTop = `${shift}px`;
    taken.push({ left, right, top: top + shift, bottom: bottom + shift });
  });
}
