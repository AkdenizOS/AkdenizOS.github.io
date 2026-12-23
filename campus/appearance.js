// A look is one option index per list, in this order. Browsers store and share the indices, so new options go last.
// Index 0 of the first five lists keeps what the chosen character already wears.
const own = { label: "Karaktere göre" };

const gowns = [
  { label: "Siyah", cloth: 0x1b1b21, fold: 0x2a2a32 },
  { label: "Bordo", cloth: 0x6b1626, fold: 0x842437 },
  { label: "Lacivert", cloth: 0x1c2c5e, fold: 0x2a3d78 },
  { label: "Yeşil", cloth: 0x14523a, fold: 0x21694d },
  { label: "Mor", cloth: 0x4a2670, fold: 0x5e378a },
  { label: "Turkuaz", cloth: 0x0b6d78, fold: 0x1a8691 },
  { label: "Gri", cloth: 0x5c626d, fold: 0x727985 },
  { label: "Beyaz", cloth: 0xe9e6dc, fold: 0xd3cfc4 }
];

export const looks = {
  // Each style is drawn like the character with that body number.
  hairStyle: [own, { label: "Kısa", style: 0 }, { label: "At kuyruğu", style: 1 }, { label: "Kıvırcık", style: 2 },
    { label: "Uzun", style: 5 }, { label: "Çok kısa", style: 12 }, { label: "Şapkalı", style: 6 }],
  hairColor: [own, { label: "Siyah", color: 0x22212c }, { label: "Koyu kahverengi", color: 0x412a2d },
    { label: "Kahverengi", color: 0x6d432c }, { label: "Kumral", color: 0x9c6f42 }, { label: "Sarı", color: 0xdcb05c },
    { label: "Kızıl", color: 0x9e4727 }, { label: "Gri", color: 0x9b9ca5 }],
  clothes: [own, { label: "Kolej ceketi", kind: "varsity" }, { label: "Tişört", kind: "tee" }, { label: "Kapüşonlu", kind: "hoodie" }],
  clothesColor: [own, { label: "Kırmızı", color: 0xe93736 }, { label: "Turkuaz", color: 0x008d94 },
    { label: "Sarı", color: 0xffb017 }, { label: "Mor", color: 0x6055d4 }, { label: "Yeşil", color: 0x49a64a },
    { label: "Mavi", color: 0x2674e5 }, { label: "Siyah", color: 0x2b2d38 }, { label: "Beyaz", color: 0xeeeae0 }],
  bag: [own, { label: "Lacivert çanta", fabric: 0x233960 }, { label: "Kahverengi çanta", fabric: 0x7c4837 },
    { label: "Laptop çantası", laptop: true }, { label: "Çantasız", none: true }],
  gown: gowns,
  cap: [gowns[0], { label: "Kep yok" }, ...gowns.slice(1)]
};
const lists = Object.values(looks);

// Storage and other browsers are both untrusted. Anything unknown becomes the default option.
export const readLook = value =>
  lists.map((options, i) => Number.isInteger(value?.[i]) && options[value[i]] ? value[i] : 0);

export const plainLook = readLook();
export const wearing = look => Object.fromEntries(Object.keys(looks).map((name, i) => [name, lists[i][look[i]]]));

// Flight clothes have their own meshes, so they are left out of the wearer's key.
export const wearerKey = (slot, look = plainLook) => {
  let key = slot;
  for (let i = 0; i < 5; i++) key = key * 16 + look[i];
  return key;
};
