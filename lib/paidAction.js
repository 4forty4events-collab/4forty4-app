import { Alert } from 'react-native';

// Admin actions that use an outside service which can charge money. Nothing starts until the person has
// read which service it is, that it can cost money, and has said yes. We don't know today's price or what
// is left of a free allowance, so the message says where to look and never quotes an amount.
export const PAID = {
  posts: { service: 'Apify', does: 'reads the latest public posts' },
  places: { service: 'Bright Data', does: 'collects places and their details' },
  google: { service: 'Google Places', does: 'searches for places' },
};
export function askPaid(kind, what, onYes) {
  const { service, does } = PAID[kind];
  Alert.alert('This can cost money', `${what}\n\n${service} ${does}. It is a paid service: once its free allowance is used, each run is charged to your ${service} account. See your ${service} account for the price and what is left.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: `Use ${service}`, onPress: onYes },
  ]);
}
