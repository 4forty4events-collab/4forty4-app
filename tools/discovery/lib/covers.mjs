// Does a cover show the kind of place it stands for? Uses the content labels the local vision pass
// already wrote. It never decides: a doubtful cover goes to a person, with the reason. Pure.
const EATS = ['food_dish', 'pizza', 'grilled_meat', 'seafood', 'pastries', 'coffee_drinks', 'ice_cream', 'fast_food', 'restaurant_dining'];
// 'spa' is left out for cafes, restaurants and galleries, and 'render' for games rooms: looked at by
// eye on 26 Dec 2026, every one was an ordinary shop front or a decorated room.
const NEVER = { casino: 'gambling', render: 'a computer drawing', collage: 'a collage', logo: 'a logo', printed_text: 'a page of text' };
// Labels that would mislead a visitor choosing this kind of place.
const WRONG = {
  outdoor: [...EATS.slice(0, 8), 'gym', 'hotel_room', 'shop', 'car', 'conference', 'boardroom'], culture: [...EATS.slice(0, 8), 'gym', 'hotel_room', 'car', 'swimming_pool'],
  sports: [...EATS.slice(0, 8), 'hotel_room', 'shop', 'museum'], wellness: [...EATS.slice(0, 8), 'car', 'shop', 'football'], hotel: ['gym', 'shop', 'car', 'football', 'pizza', 'fast_food'],
  restaurant: ['gym', 'hotel_room', 'car', 'football', 'swimming_pool', 'museum'], cafe: ['gym', 'hotel_room', 'car', 'football', 'swimming_pool'], entertainment: ['hotel_room', 'gym', ...EATS.slice(0, 7)],
  shopping: ['hotel_room', 'gym', 'beach'], tourism: ['gym', 'car', ...EATS.slice(0, 7)], nightlife: ['gym', 'car', 'shop'], travel: [],
};
export function coverDoubt(category, c) {
  const top = c.content?.[0]; const lead = top ? top.s - (c.content[1]?.s ?? 0) : 0;
  if (c.stock) return { reason: 'carries a stock library mark', confidence: 0.9 };
  if (c.kind === 'graphic') return { reason: 'a graphic or logo, not a photograph', confidence: 0.7 };
  if (top && NEVER[top.k] && top.s >= 0.4 && !(category === 'entertainment' && top.k === 'render')) return { reason: `looks like ${NEVER[top.k]}`, confidence: 0.6 };
  if (top && top.s >= 0.4 && lead >= 0.1 && WRONG[category]?.includes(top.k)) return { reason: `shows ${top.k.replace(/_/g, ' ')}, unexpected for ${category}`, confidence: 0.5 };
  return null;
}
