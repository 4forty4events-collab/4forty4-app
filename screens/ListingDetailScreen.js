import { isFromPrice } from '../lib/architect/day';
import React, { useCallback, useEffect, useState } from 'react';
import { leave } from '../lib/leave';
import {
  View,
  Image,
  ScrollView,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Share,
  Linking,
  Platform,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { CATEGORY_COLORS } from '../lib/categories';
import { errorText } from '../lib/i18n/errors';
import { useSession } from '../providers/SessionProvider';
import { fetchListingById } from '../lib/feed';
import { getSaveState, addSave, removeSave, setSaveList as setSaveListRemote } from '../lib/saves';
import { AddToTripSheet } from '../components/coordination/AddToTripSheet';
import { SendToFriendSheet } from '../components/social/SendToFriendSheet';
import { AddToCollectionSheet } from '../components/collections/AddToCollectionSheet';
import { deleteListing, setVenueCurated, VenueHasEventsError } from '../lib/curation';
import { recordInteraction } from '../lib/discovery/interactions';
import { recordDeviceView } from '../lib/taste/deviceSignals';
import { ReviewsSection } from '../components/community/ReviewsSection';
import { QAPanel } from '../components/community/QAPanel';
import { NearThisShelf } from '../components/discovery/NearThisShelf';
import { EveningFromHere } from '../components/moment/EveningFromHere';
import { useLocale } from '../providers/LocaleProvider';
import { useMyOrganizers, useClaimVenue } from '../lib/organizer/hooks';
import { ReportModal } from '../components/safety/ReportModal';
import { askPaid } from '../lib/paidAction';
import { supabase } from '../lib/supabase';
import { AppText, colors, space, radius, useLayout, tint } from '../lib/theme';
import { GettingThere } from '../components/listing/GettingThere';
import { CoverImage } from '../components/ui/CoverImage';
import { imageVariant } from '../lib/images/variants';
import { HeroGallery } from '../components/listing/HeroGallery';
import { GoogleGallery } from '../components/listing/GoogleGallery';
import { PhotoCredit } from '../components/listing/PhotoCredit';
import { PlaceSource } from '../components/listing/PlaceSource';
import { ParentPlace } from '../components/listing/ParentPlace';
import { MenuSource } from '../components/listing/MenuSource';
import { InstagramPosts } from '../components/listing/InstagramPosts';
import { intlLocale } from '../lib/i18n/intl';
import { formatMoney } from '../lib/money';
import { dateUnsure, eventDates, eventStatus, eventPlace, eventWhen, eventWhere, eventTown } from '../lib/events/status';
import { TripFacts } from '../components/events/TripFacts';
import { EventsHere } from '../components/events/EventsHere';
import { isExcursion } from '../lib/events/excursions';
import { DateSlab, isHot } from '../components/events/EventRow';
import { EventVisual } from '../components/events/EventVisual';
import { streetAddress } from '../lib/format';
import { SceneCredit } from '../components/events/SceneCredit';
import { EventStatus } from '../components/events/EventStatus';
import { OpeningHours, OpenLine } from '../components/listing/OpeningHours';
import { shareContent, placeLink } from '../lib/share';
import { Button } from '../components/ui/Button';
import { EnquirySheet } from '../components/enquiry/EnquirySheet';
import { PlaceEssentials } from '../components/discovery/PlaceEssentials';
import { channelsFor } from '../lib/enquiryMessage';
import { SaveMark } from '../components/ui/SaveMark';
import { Icon } from '../components/ui/Icon';
import { getGuestSaveList, setGuestSave } from '../lib/guestSaves';

// Timeout wrapper for Enrich's Edge Function calls. Deliberately NEVER retries:
// each enrich kicks off a *paid* Bright Data snapshot, so a blind retry could
// spawn duplicate scrapes / double bill. On timeout it rejects with an ETIMEDOUT
// code so the caller can show a clean "connection timed out" note instead of
// letting a stalled request hang the button forever.
function invokeWithTimeout(fn, options, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error('Request timed out');
      err.code = 'ETIMEDOUT';
      reject(err);
    }, timeoutMs);
    supabase.functions
      .invoke(fn, options)
      .then((res) => { clearTimeout(timer); resolve(res); })
      .catch((err) => { clearTimeout(timer); reject(err); });
  });
}

// True when an Edge Function call never landed / stalled (vs. an app-level error
// the function actually returned) — the cases that deserve the "check your
// network" message rather than a raw error string.
function isConnectionError(e) {
  return (
    e?.code === 'ETIMEDOUT' ||
    e?.name === 'FunctionsFetchError' ||
    /network|failed to send|fetch|timed? ?out/i.test(String(e?.message ?? e))
  );
}

const ENRICH_TIMEOUT_MESSAGE =
  'Connection timed out. Please check your network and try enriching again.';

// Collapse the flat menu list into ordered section groups for rendering.
function groupMenu(items) {
  const groups = [];
  for (const it of items) {
    const section = it.section ?? null;
    const last = groups[groups.length - 1];
    if (last && last.section === section) last.items.push(it);
    else groups.push({ section, items: [it] });
  }
  return groups;
}

// Bright Data menu prices may be bare numbers or already-formatted strings.
// Append the market currency only when it's a bare number.
function formatMenuPrice(price, market) {
  const cur = market === 'ZW' ? 'USD' : 'DZD';
  const s = String(price).trim();
  return /^[\d.,\s]+$/.test(s) ? `${s} ${cur}` : s;
}

// Same fixed-offset, place-anchored time logic as the feed: an event's
// displayed time is the venue market's wall clock, never the viewer's device tz.
const MARKET_UTC_OFFSET_HOURS = { DZ: 1, ZW: 2 };
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function marketLocalDate(iso, market) {
  const offset = MARKET_UTC_OFFSET_HOURS[market] ?? 0;
  return new Date(new Date(iso).getTime() + offset * 3600 * 1000);
}

const INTL_LOCALE = { en: 'en-GB', fr: 'fr-FR', ar: 'ar-DZ' };

function formatDateTime(iso, market, language = 'en') {
  const d = marketLocalDate(iso, market);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${formatDateShort(iso, market, language)} · ${hh}:${mm}`;
}

// Weekday + day + month in the reader's language (the date itself is the market's).
function formatDateShort(iso, market, language = 'en') {
  const d = marketLocalDate(iso, market);
  try {
    return new Intl.DateTimeFormat(INTL_LOCALE[language] ?? 'en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(d);
  } catch {
    return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  }
}

// Same precedence as the feed — never reintroduce a price of 0.
function priceLine(item, free) {
  if (item.price != null) return Number(item.price) === 0 ? free : formatMoney(item.price, item.currency);
  if (item.tags?.includes('free')) return free;
  if (item.priceNote) return item.priceNote;
  return null;
}

// Self-contained image header. Build 2 swaps the single Image for a swipeable
// carousel here without touching the rest of the screen — keep the overlay
// chrome (back, pill, bookmark slot) living at this level so it survives the swap.
//
// Flyers carry critical text (dates/prices) baked in, so the image must show
// WHOLE — never cropped. resizeMode="contain" needs a known aspect ratio or it
// collapses, so we read the natural size with Image.getSize and drive the
// container's aspectRatio from it: a tall flyer renders tall, a wide photo wide.
const DEFAULT_RATIO = 4 / 3; // sane placeholder until getSize resolves (avoids a 0-height jump)

function ImageHeader({ item, onBack, onEdit, onDelete, canEdit, saved, onToggleSave }) {
  const { t } = useLocale();
  const color = CATEGORY_COLORS[item.category] ?? CATEGORY_COLORS.other;
  const isEvent = item.kind === 'event';
  const { height } = useWindowDimensions();
  const { isDesktop, gutter } = useLayout();
  // A place's photo is cropped to leave room for its name and hours on the first screen (tap
  // it to see it whole). An event's poster carries information, so it is always shown whole.
  // On web the app runs at full browser width, so a portrait flyer's natural
  // aspect ratio makes the hero taller than the viewport and buries the rest of
  // the page (you can't reach the details/scroll). Cap the hero on web only —
  // native keeps the full, uncropped flyer at phone width.
  const heroMaxHeight = isDesktop ? Math.min(460, Math.round(height * 0.52)) : isEvent ? (Platform.OS === 'web' ? Math.round(height * 0.7) : undefined) : Math.round(height * 0.42);
  // The cover leads (it is the photo the cards show and the one its credit row describes); the rest follow, without repeating it.
  const gallery = item.imageUrl ? [item.imageUrl, ...(item.imageUrls ?? []).filter((u) => u !== item.imageUrl)] : (item.imageUrls ?? []);
  const [ratio, setRatio] = React.useState(DEFAULT_RATIO);
  const [photoAt, setPhotoAt] = React.useState(0); // which gallery photo is on screen (its credit shows)

  // Hero ratio drives the header height. For a single image (flyers/events) we
  // honor the natural ratio with contain so nothing is cropped; a multi-photo
  // venue gallery uses a fixed-height pager with cover for a clean carousel.
  React.useEffect(() => {
    let active = true;
    const hero = gallery[0];
    if (hero) {
      Image.getSize(
        imageVariant(hero, 'hero'),
        (w, h) => { if (active && w > 0 && h > 0) setRatio(w / h); },
        () => { /* leave the default ratio on error */ },
      );
    }
    return () => { active = false; };
  }, [gallery[0]]);

  return (
    <View style={[styles.headerArea, isDesktop && styles.headerDesk, isDesktop && { marginHorizontal: gutter }]}>
      {gallery.length === 0 && isEvent ? (
        // No poster of its own: a credited photo of where it is, or its drawn identity.
        <EventVisual event={item} size="l" credit={false} style={[styles.headerImage, { height: isDesktop ? 360 : 260 }]} />
      ) : gallery.length === 0 ? (
        // No photo of its own: Google Maps photos (credited, fetched one at a time); failing
        // those, the business's own Instagram posts through Instagram's embed.
        <GoogleGallery
          venueId={isEvent ? null : item.id}
          ratio={DEFAULT_RATIO}
          maxHeight={heroMaxHeight}
          color={color}
          label={t(`now.c_${item.category ?? 'other'}`)}
          fallback={(
        <InstagramPosts
          venueId={isEvent ? null : item.id}
          handle={item.contactInstagram ? `@${item.contactInstagram}` : null}
          variant="hero"
          fallback={(
            <View style={[styles.headerImage, styles.headerPlaceholder, { aspectRatio: DEFAULT_RATIO, maxHeight: heroMaxHeight, backgroundColor: color }]}>
              <AppText variant="title" color="#FFFFFF">{t(`now.c_${item.category ?? 'other'}`)}</AppText>
            </View>
          )}
        />
          )}
        />
      ) : (
        <HeroGallery
          photos={gallery}
          ratio={ratio}
          maxHeight={heroMaxHeight}
          color={color}
          label={t(`now.c_${item.category ?? 'other'}`)}
          title={item.title}
          whole={isEvent}
          onPage={setPhotoAt}
        />
      )}
      {isEvent && gallery.length === 0 ? <SceneCredit event={item} /> : null}
      {!isEvent && gallery.length > 0 ? <PhotoCredit venueId={item.id} url={gallery[photoAt] ?? gallery[0]} isCover={(photoAt ?? 0) === 0} /> : null}

      {/* Overlay sits inside the screen's top safe area (handled at root), so it
          renders below the status bar, not under it. */}
      <View style={styles.overlayRow} pointerEvents="box-none">
        <Pressable style={styles.glassRound} onPress={onBack} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('place.back')}>
          <Icon name="back" size={22} color={colors.onPhoto} />
        </Pressable>

        <View style={styles.overlayRight}>
          {/* Save: shown to everyone — a guest tap routes through sign-in. Edit
              sits alongside it for admins. */}
          <Pressable style={styles.glassRound} onPress={onToggleSave} hitSlop={8} accessibilityRole="button" accessibilityLabel={saved ? t('place.savedRemove') : t('place.save')} aria-pressed={!!saved}>
            <SaveMark saved={saved} />
          </Pressable>
          {canEdit && (
            <Pressable style={styles.glassChip} onPress={onEdit} hitSlop={8}>
              <AppText variant="label" color={colors.onPhoto}>Edit</AppText>
            </Pressable>
          )}
          {canEdit && (
            <Pressable style={[styles.glassChip, styles.deleteChip]} onPress={onDelete} hitSlop={8}>
              <AppText variant="label" color={colors.onPhoto}>Delete</AppText>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

export default function ListingDetailScreen({ route, navigation }) {
  const { session, profile } = useSession();
  const { t, language } = useLocale();
  const { isDesktop, gutter } = useLayout();
  const { data: myOrgs } = useMyOrganizers(session?.user?.id ?? null);
  const myOrganizer = myOrgs?.[0] ?? null;
  const claim = useClaimVenue(session?.user?.id ?? null);
  const [claimedLocal, setClaimedLocal] = useState(false);
  const [shareNote, setShareNote] = useState(null); // 'Link copied' after a clipboard fallback
  const [enquiryOpen, setEnquiryOpen] = useState(false); // booking introduction sheet
  const [reportOpen, setReportOpen] = useState(false);
  const passedItem = route.params?.item ?? null;
  const routeId = route.params?.id ?? null;
  const routeKind = route.params?.kind ?? null;

  // Save state. pendingSave bridges the guest flow: a guest tap sets it, sends
  // them to sign-in, and the effect below completes the save once a session
  // appears on return.
  const [saveList, setSaveListState] = useState(null); // null | 'favorite' | 'wishlist'
  const [pendingSave, setPendingSave] = useState(false);
  // Guest saves live on the device until sign-in (lib/guestSaves); this note says so
  // right where the tap happened, with a way to keep them on every device.
  const [guestSaveNote, setGuestSaveNote] = useState(false);
  const [addToTripOpen, setAddToTripOpen] = useState(false);
  const [collectOpen, setCollectOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);

  // Admin enrichment (place-detail scrape: menu + categorized photos). Same short-
  // invocation async pattern as Seed: trigger -> auto-poll -> refetch on ready.
  const [enriching, setEnriching] = useState(false);
  const [enrichStatus, setEnrichStatus] = useState(null);
  const [curating, setCurating] = useState(false); // admin curation Skip/Reopen
  const enrichPollRef = React.useRef(null);
  const enrichTriesRef = React.useRef(0);
  useEffect(() => () => { if (enrichPollRef.current) clearTimeout(enrichPollRef.current); }, []);

  // Render instantly from a passed FeedItem; otherwise load by id (e.g. landing
  // here right after publish, or a future deep-link). Refetch on focus so a
  // return from the edit flow shows the latest.
  const [item, setItem] = useState(passedItem);
  // Browser tab title = the place's name (web history and bookmarks read well).
  useEffect(() => { if (item?.title) navigation.setOptions({ title: item.title }); }, [item?.title, navigation]);
  const [loading, setLoading] = useState(!passedItem);
  const [error, setError] = useState(null);
  const [tries, setTries] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (passedItem || !routeId) return;
      let active = true;
      setLoading(true);
      fetchListingById(routeKind, routeId)
        .then((row) => { if (active) { setItem(row); setError(null); } })
        .catch(() => { if (active) setError(t('place.loadError')); })
        .finally(() => { if (active) setLoading(false); });
      return () => { active = false; };
    }, [passedItem, routeId, routeKind, tries]),
  );

  // Capture a 'view' once we have a signed-in user and a resolved item — the
  // fuel for Recently Viewed and future personalization. Fire-and-forget.
  useEffect(() => {
    if (session && item) recordInteraction(session.user.id, item, 'view');
    else if (!session && item) recordDeviceView(item); // guests: this device only (lib/taste)
  }, [session, item?.id]);

  // Reflect the real saved state once we have both a session and a resolved item.
  // Skipped while a guest-save is resolving, so its async read can't clobber the
  // resume write below.
  useEffect(() => {
    let active = true;
    if (!item) return;
    if (!session) {
      getGuestSaveList(item.kind, item.id).then((l) => { if (active) setSaveListState(l); });
      return () => { active = false; };
    }
    if (pendingSave) return;
    getSaveState(session.user.id, item.kind, item.id)
      .then((s) => { if (active) setSaveListState(s.saved ? s.list : null); })
      .catch(() => { /* leave as not-saved on a read error */ });
    return () => { active = false; };
  }, [session, item, pendingSave]);

  // Guest-save resume: when the user returns signed in with a save pending,
  // complete it. Await the write before clearing pendingSave so the read effect
  // re-runs against committed data.
  useEffect(() => {
    if (!(pendingSave && session && item)) return;
    let active = true;
    (async () => {
      try {
        await addSave(session.user.id, item.kind, item.id);
        if (active) setSaveListState('favorite');
      } catch {
        if (active) Alert.alert(t('pp.notSaved'), t('pp.tryAgain'));
      } finally {
        if (active) setPendingSave(false);
      }
    })();
    return () => { active = false; };
  }, [pendingSave, session, item]);

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, styles.center]} edges={['top', 'left', 'right']}>
        <ActivityIndicator accessibilityLabel={t('place.loading')} size="large" color={colors.accent} />
      </SafeAreaView>
    );
  }
  if (error || !item) {
    return (
      <SafeAreaView style={[styles.container, styles.center]} edges={['top', 'left', 'right']}>
        <View style={styles.lost}>
          <AppText variant="title" accessibilityRole="header">{t(error ? 'place.loadTitle' : 'place.notFound')}</AppText>
          <AppText variant="body" color={colors.textLo}>{error ?? t('place.notFoundBody')}</AppText>
          <View style={styles.lostRow}>
            {error ? <Button label={t('err.retry')} full={false} onPress={() => setTries((n) => n + 1)} /> : <Button label={t('lost.find')} full={false} onPress={() => navigation.replace('Search')} />}
            <Button label={t('place.goBack')} variant="secondary" full={false} onPress={() => leave(navigation)} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const isEvent = item.kind === 'event';
  const isFavorite = saveList === 'favorite';
  const isWishlist = saveList === 'wishlist';
  const priceRaw = priceLine(item, t('ui.free'));
  const price = priceRaw === 'Free' ? t('ui.free') : priceRaw;
  const status = isEvent ? eventStatus(item) : null;
  const kindName = t(item.category ? `now.c_${item.category}` : isEvent ? 'place.kindEvent' : 'place.kindPlace');
  // Tags that only repeat the category add nothing.
  const tagLabel = (x) => { const k = `tag.${x}`; const v = t(k); return v === k ? x : v; }; // raw tag words translated where known
  const kindLine = [kindName, ...(item.tags ?? []).filter((x) => ![kindName.toLowerCase(), item.category].includes(String(x).toLowerCase())).map(tagLabel)].join(' · ');

  const canEdit = !!profile?.is_admin;
  const onEdit = () => navigation.navigate('ReviewListing', { mode: 'edit', item });

  // Admin delete. Confirm first; then for a venue that still has events the RPC
  // blocks and we re-prompt to cascade (delete the venue AND its events) so we
  // never leave an orphan event pointing at a deleted venue.
  const onDelete = () => {
    const runDelete = async (cascade = false) => {
      try {
        await deleteListing(item.kind, item.id, { cascade });
        leave(navigation);
      } catch (e) {
        if (e instanceof VenueHasEventsError) {
          const n = e.count;
          Alert.alert(
            'This venue has events',
            `${n} event${n === 1 ? '' : 's'} use this venue. Deleting it will also delete ${n === 1 ? 'that event' : `those ${n} events`}.`,
            [
              { text: 'Cancel', style: 'cancel' },
              { text: `Delete venue + ${n} event${n === 1 ? '' : 's'}`, style: 'destructive', onPress: () => runDelete(true) },
            ],
          );
          return;
        }
        Alert.alert('Delete failed', e.message ?? 'Please try again.');
      }
    };
    Alert.alert(
      `Delete this ${item.kind}?`,
      'Delete this permanently? This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => runDelete(false) },
      ],
    );
  };

  // Manual menu link may be a bare domain/handle — make it openable.
  const menuUrlHref = item.menuUrl
    ? (/^https?:\/\//i.test(item.menuUrl) ? item.menuUrl : `https://${item.menuUrl}`)
    : null;
  const hasStructuredMenu = Array.isArray(item.menu) && item.menu.length > 0;

  const onToggleSave = () => {
    // Guest: invite, don't block. On "Sign in", flag the pending save so it
    // completes automatically when they return authenticated.
    if (!session) {
      const next = isFavorite ? null : 'favorite';
      setSaveListState(next);
      setGuestSave(item.kind, item.id, next);
      setGuestSaveNote(!!next);
      return;
    }
    // Logged in: optimistic toggle, write in the background, revert on error. The
    // heart is the Favorite list; tapping it on a wishlisted place reclassifies it.
    const prev = saveList;
    if (isFavorite) {
      setSaveListState(null);
      removeSave(session.user.id, item.kind, item.id).catch(() => { setSaveListState(prev); Alert.alert(t('pp.notUpdated'), t('pp.tryAgain')); });
    } else {
      setSaveListState('favorite');
      recordInteraction(session.user.id, item, 'save');
      setSaveListRemote(session.user.id, item.kind, item.id, 'favorite').catch(() => { setSaveListState(prev); Alert.alert(t('pp.notUpdated'), t('pp.tryAgain')); });
    }
  };

  // Wishlist = "want to go". Mutually exclusive with Favorite (one saved row), so
  // tapping it moves the item onto the wishlist; tapping again un-saves entirely.
  const onToggleWishlist = () => {
    if (!session) {
      const next = isWishlist ? null : 'wishlist';
      setSaveListState(next);
      setGuestSave(item.kind, item.id, next);
      setGuestSaveNote(!!next);
      return;
    }
    const prev = saveList;
    if (isWishlist) {
      setSaveListState(null);
      removeSave(session.user.id, item.kind, item.id).catch(() => { setSaveListState(prev); Alert.alert(t('pp.notUpdated'), t('pp.tryAgain')); });
    } else {
      setSaveListState('wishlist');
      setSaveListRemote(session.user.id, item.kind, item.id, 'wishlist').catch(() => { setSaveListState(prev); Alert.alert(t('pp.notUpdated'), t('pp.tryAgain')); });
    }
  };



  const onShare = async () => {
    const when = isEvent && item.startTime ? t('place.onDate', { date: formatDateShort(item.startTime, item.market, language) }) : '';
    const where = isEvent && eventPlace(item).trip
      ? (eventWhere(item, t) ? ` · ${eventWhere(item, t)}` : '')
      : item.venueName
      ? t('place.atVenue', { venue: item.venueName })
      : item.city
        ? t('place.inCity', { city: item.city })
        : '';
    const r = await shareContent({
      title: item.title,
      text: t('place.shareText', { title: item.title, where, when }),
      url: placeLink(item.kind, item.id),
    });
    if (r === 'copied' || r === 'failed') {
      setShareNote(r === 'copied' ? t('place.linkCopied') : t('place.couldNotShare'));
      setTimeout(() => setShareNote(null), 2200);
    }
  };

  // Render a contact button only for a field that exists; if all three are
  // null the whole section is omitted (no empty header).
  const hasContact = !!(item.contactWhatsapp || item.contactPhone || item.contactInstagram);

  const openLink = (url) => {
    Linking.openURL(url).catch(() => {
      /* scheme unavailable (e.g. WhatsApp not installed) — wa.me/instagram.com
         already fall back to the browser; tel: has no web fallback. */
    });
  };



  // Enrich: collect-by-URL place detail -> menu + categorized gallery onto this
  // venue. Admin-only, scraped venues only; needs the Maps URL or place_id.
  const canEnrich = canEdit && !isEvent && item.source?.startsWith('google') && (item.mapsUrl || item.googlePlaceId);

  const refetchItem = async () => {
    try { const fresh = await fetchListingById(item.kind, item.id); if (fresh) setItem(fresh); } catch { /* keep current */ }
  };

  const enrichPoll = async (snapshotId) => {
    enrichTriesRef.current += 1;
    try {
      const { data, error: fnErr } = await invokeWithTimeout('ingest-brightdata', {
        body: { action: 'enrich', market: item.market, snapshot_id: snapshotId, place_id: item.googlePlaceId ?? undefined },
      });
      if (fnErr) throw fnErr;
      if (data?.error) throw new Error(data.detail ? `${data.error}: ${data.detail}` : data.error);
      if (data?.pending) {
        if (enrichTriesRef.current >= 24) { setEnriching(false); setEnrichStatus('Taking longer than expected — tap Enrich to retry.'); return; }
        setEnrichStatus(`Enriching… (check ${enrichTriesRef.current})`);
        enrichPollRef.current = setTimeout(() => enrichPoll(snapshotId), 15000);
      } else {
        setEnriching(false);
        setEnrichStatus(data.message ?? 'Enriched.');
        await refetchItem();
      }
    } catch (e) {
      setEnriching(false);
      // A dropped/timed-out status poll: the snapshot is still running server-side,
      // so we don't retry — just tell them to try again once they're back online.
      setEnrichStatus(isConnectionError(e) ? ENRICH_TIMEOUT_MESSAGE : (e.message ?? 'Enrich failed'));
    }
  };

  const enrich = () => askPaid('places', `Collect the details of ${item.title ?? 'this place'} again.`, startEnrich);
  const startEnrich = async () => {
    setEnriching(true);
    setEnrichStatus('Starting…');
    enrichTriesRef.current = 0;
    try {
      const { data, error: fnErr } = await invokeWithTimeout('ingest-brightdata', {
        body: { action: 'enrich', market: item.market, maps_url: item.mapsUrl ?? undefined, place_id: item.googlePlaceId ?? undefined },
      });
      if (fnErr) throw fnErr;
      if (data?.error) throw new Error(data.detail ? `${data.error}: ${data.detail}` : data.error);
      if (data?.pending && data.snapshot_id) {
        setEnrichStatus('Enriching (~2 min)… polling automatically.');
        enrichPollRef.current = setTimeout(() => enrichPoll(data.snapshot_id), 15000);
      } else {
        setEnriching(false);
        setEnrichStatus(data.message ?? 'Done');
        await refetchItem();
      }
    } catch (e) {
      setEnriching(false);
      // Timed out / lost connection before the scrape was kicked off — safe to try
      // again (nothing started), so surface the clean prompt. We never auto-retry.
      setEnrichStatus(isConnectionError(e) ? ENRICH_TIMEOUT_MESSAGE : (e.message ?? 'Enrich failed'));
    }
  };

  // Admin curation from Detail: mark this venue reviewed (Skip — even with empty
  // fields) and drop back to the queue, or reopen a reviewed one to pending. Mirrors
  // the edit-form Skip; venues only, since curation is venue-scoped.
  const canCurate = canEdit && !isEvent;
  const isReviewed = !!item.lastCuratedAt;
  const onToggleCurated = async () => {
    setCurating(true);
    try {
      await setVenueCurated(item.id, !isReviewed);
      if (isReviewed) {
        await refetchItem();   // reopened → stay, flip the button
        setCurating(false);
      } else {
        leave(navigation);   // reviewed → back to the queue for the next item
      }
    } catch (e) {
      setCurating(false);
      Alert.alert(t('pp.notUpdated'), t('pp.tryAgain'));
    }
  };

  const perPersonPrice = !isEvent && item.pricePerPerson != null && !(item.priceEstimated && Number(item.pricePerPerson) === 0)
    ? `${item.priceEstimated ? '≈ ' : ''}${formatMoney(item.pricePerPerson, item.currency ?? (item.market === 'ZW' ? 'USD' : 'DZD'))}`
    : null;

  // The things you DO with a place. Phones keep them in the reading flow; desktop
  // pins them in a side panel that stays in view while you read.
  const actionsEl = (
    <>
          {status?.id === 'ended' || status?.id === 'cancelled' ? null : <Button label={t('coordination.addToTrip')} icon="plus" onPress={() => (session ? setAddToTripOpen(true) : navigation.navigate('SignIn'))} style={styles.primaryAction} />}
          <View style={styles.quiet}>
            {[
              { key: 'wish', icon: 'heart', on: isWishlist, label: isWishlist ? t('place.wishlisted') : t('place.wishlist'), go: onToggleWishlist },
              { key: 'collect', icon: 'grid', label: t('place.saveToCollection'), go: () => (session ? setCollectOpen(true) : navigation.navigate('SignIn')) },
              { key: 'moment', icon: 'camera', label: t('place.shareMoment'), go: () => (session ? navigation.navigate('ComposeMoment', { place: { kind: item.kind, id: item.id, name: item.title ?? item.name } }) : navigation.navigate('SignIn')) },
              { key: 'send', icon: 'send', label: t('dm.sendToFriend'), go: () => (session ? setSendOpen(true) : navigation.navigate('SignIn')) },
              { key: 'share', icon: 'share', label: shareNote ?? t('place.share'), go: onShare },
            ].map((a) => (
              <Pressable key={a.key} onPress={a.go} accessibilityRole="button" aria-pressed={a.on} style={({ pressed, hovered }) => [styles.quietItem, (pressed || hovered) && styles.quietOn]}>
                <Icon name={a.icon} size={22} color={colors.accent} fill={!!a.on} />
                <AppText variant="caption" style={styles.quietLabel}>{a.label}</AppText>
              </Pressable>
            ))}
          </View>
          {!session && guestSaveNote ? (
            <View style={styles.guestNote} role="status" aria-live="polite">
              <AppText variant="meta" color={colors.textLo} style={{ flex: 1 }}>{t('travel.deviceSaveNote')}</AppText>
              <TouchableOpacity accessibilityRole="button" onPress={() => navigation.navigate('SignIn')} hitSlop={8}>
                <AppText variant="bodySemi" color={colors.accent2}>{t('travel.signIn')}</AppText>
              </TouchableOpacity>
            </View>
          ) : null}

          {hasContact && (
            <View style={styles.contactSection}>
              <AppText variant="heading" accessibilityRole="header">{t('enq.section')}</AppText>
              {channelsFor(item).length ? (
                <>
                  <AppText variant="meta" color={colors.textLo}>{t('enq.sectionSub')}</AppText>
                  <Button full={false} icon="send" label={t('enq.cta')} onPress={() => setEnquiryOpen(true)} style={{ alignSelf: 'flex-start' }} />
                </>
              ) : null}
              <View style={styles.contactRow}>
                {item.contactPhone && <Button full={false} variant="secondary" icon="phone" label={t('place.call')} onPress={() => openLink(`tel:${item.contactPhone}`)} />}
                {item.contactWhatsapp && <Button full={false} variant="secondary" icon="comment" label="WhatsApp" onPress={() => openLink(`https://wa.me/${item.contactWhatsapp}`)} />}
                {item.contactInstagram && <Button full={false} variant="secondary" icon="image" label="Instagram" onPress={() => openLink(`https://instagram.com/${item.contactInstagram}`)} />}
              </View>
            </View>
          )}

          {/* Organizer: claim an unmanaged venue for your organizer profile. */}
          {!isEvent && myOrganizer && !item.organizerId && !claimedLocal && (
            <Button
              label={t('organizer.claim')}
              variant="secondary"
              textColor={colors.accent2}
              loading={claim.isPending}
              onPress={() => claim.mutate(
                { organizerId: myOrganizer.id, venueId: item.id },
                { onSuccess: () => { setClaimedLocal(true); Alert.alert(t('organizer.claimSuccess')); }, onError: (e) => Alert.alert(t('err.title'), errorText(e, t)) },
              )}
              style={styles.claimButton}
            />
          )}
          {!isEvent && (item.organizerId || claimedLocal) && myOrganizer && (item.organizerId === myOrganizer.id || claimedLocal) && (
            <AppText variant="label" color={colors.success} style={styles.claimedNote}>✓ {t('organizer.claimed')}</AppText>
          )}

      <GettingThere item={item} style={isDesktop ? null : styles.blockBtn} />
      {!isEvent ? <PlaceEssentials place={{ id: item.id, lat: item.latitude, lng: item.longitude }} /> : null}
    </>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        bounces={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <ImageHeader
          item={item}
          onBack={() => leave(navigation)}
          canEdit={canEdit}
          onEdit={onEdit}
          onDelete={onDelete}
          saved={isFavorite}
          onToggleSave={onToggleSave}
        />

        <View style={isDesktop ? [styles.deskRow, { paddingHorizontal: gutter, paddingStart: gutter - space.base }] : null}>
        <View style={[styles.body, isDesktop && styles.deskMain]}>
          <View style={styles.titleRow}>
            {isEvent && item.startTime ? <DateSlab iso={item.startTime} market={item.market} hot={isHot(status)} size="lg" /> : null}
            <View style={styles.titleWords}>
              {isEvent ? <EventStatus status={status} /> : null}
              <AppText variant="display" accessibilityRole="header">{item.title}</AppText>
              <AppText variant="body" color={colors.textLo}>{kindLine}</AppText>
              {!isEvent ? <ParentPlace venueId={item.id} /> : null}
            </View>
          </View>
          {!isEvent ? <OpenLine hours={item.hours} market={item.market} style={styles.metaBlock} /> : null}

          {isEvent ? (
            <View style={styles.metaBlock}>
              {item.startTime && (
                <AppText variant="bodyMed" color={colors.textHi}>{eventWhen(item, intlLocale(language))}</AppText>
              )}
              {eventPlace(item).trip
                ? (eventWhere(item, t) ? <AppText variant="body" color={colors.textLo} style={styles.metaSecondary}>{eventWhere(item, t)}</AppText> : null)
                : eventWhere(item, t) && <AppText variant="body" color={colors.textLo} style={styles.metaSecondary}>{t('place.atVenueMeta', { venue: eventWhere(item, t) })}</AppText>}
              {dateUnsure(item) ? <AppText variant="body" color={colors.textHi} style={styles.metaSecondary}>{t('ev.checkDateB')}</AppText> : null}
              {item.bookingUrl ? (
                <Pressable accessibilityRole="link" onPress={() => Linking.openURL(item.bookingUrl).catch(() => {})} style={styles.metaSecondary}>
                  <AppText variant="label" color={colors.accent2}>{t('ev.book')}</AppText>
                </Pressable>
              ) : null}
              {item.otherDates?.length ? <AppText variant="body" color={colors.textLo} style={styles.metaSecondary}>{t('exc.otherDates', { dates: item.otherDates.slice(0, 5).map((d) => formatDateShort(`${d}T12:00:00Z`, item.market, language)).join(', ') })}</AppText> : null}
              {/* Three different things: who runs it, whose page lists it, who sells it. A listing site is never called the organiser. */}
              {item.organiserId ? (
                <Pressable accessibilityRole="link" onPress={() => navigation.navigate('Organiser', { organiserId: item.organiserId })} style={styles.metaSecondary}>
                  <AppText variant="label" color={colors.accent2}>{item.sourceKind && item.sourceKind !== 'organiser' && item.sourceName ? t('exc.seenOn', { name: item.sourceName }) : item.organiserName ? t('exc.by', { name: item.organiserName }) : t('ev.from')}</AppText>
                </Pressable>
              ) : null}
              {item.organiserName && (!item.organiserId || (item.sourceKind && item.sourceKind !== 'organiser')) ? <AppText variant="body" style={styles.metaSecondary}>{t('exc.by', { name: item.organiserName })}</AppText> : null}
              {item.bookingProvider ? <AppText variant="body" color={colors.textLo} style={styles.metaSecondary}>{t('exc.bookVia', { name: item.bookingProvider })}</AppText> : null}
              {/* Where the listing came from: an ingested event always names its source page. */}
              {item.sourceUrl ? (
                <Pressable accessibilityRole="link" onPress={() => Linking.openURL(item.sourceUrl).catch(() => {})} style={styles.metaSecondary}>
                  <AppText variant="caption" color={colors.accent2}>{t('place.eventSource', { source: item.sourceKind === 'organiser' || !item.sourceName ? t('place.eventSourcePage') : item.sourceName })}</AppText>
                  {item.lastVerifiedAt ? <AppText variant="caption" color={colors.textLo}>{t('ev.checkedOn', { date: formatDateShort(item.lastVerifiedAt, item.market, language) })}</AppText> : null}
                </Pressable>
              ) : null}
            </View>
          ) : (
            item.city && !item.address && (
              <View style={styles.metaBlock}>
                <AppText variant="body" color={colors.textLo}>{item.city}</AppText>
              </View>
            )
          )}

          {/* Utility row: rating + price, magazine style. */}
          <View style={styles.utilityRow}>
            {item.rating != null && (
              <View style={styles.rating}>
                <Icon name="star" size={15} fill color={colors.star} strokeWidth={1.4} />
                <AppText variant="num" color={colors.textHi}>{Number(item.rating).toFixed(1)}</AppText>
                {item.reviewCount || item.source?.startsWith('google') ? (
                  // Say whose rating this is: it sits above Purday's own (often empty) reviews.
                  <AppText variant="caption" color={colors.textLo}>
                    {`  ${item.source?.startsWith('google')
                      ? (item.reviewCount === 1 ? t('place.oneGoogleRating') : item.reviewCount ? t('place.nGoogleRatings', { n: item.reviewCount }) : t('place.googleRatings'))
                      : (item.reviewCount === 1 ? t('place.oneRating') : t('place.nRatings', { n: item.reviewCount }))}`}
                  </AppText>
                ) : null}
              </View>
            )}
            {isEvent && price && <AppText variant="num" color={colors.accent} style={styles.priceNum}>{price}</AppText>}
            {perPersonPrice && (
              <AppText variant="num" color={colors.accent} style={styles.priceNum}>
                {isFromPrice(item) ? t('exc.from', { p: perPersonPrice }) : <>{perPersonPrice} <AppText variant="caption" color={colors.textLo}>{t('place.perPerson')}</AppText></>}
              </AppText>
            )}
          </View>

          {item.description ? <AppText variant="bodyLg" color={colors.textLo} style={styles.description}>{item.description}</AppText> : null}

          {isEvent && isExcursion(item) ? <TripFacts item={item} /> : null}
          {isEvent && eventTown(item) ? <Button full={false} variant="secondary" icon="compass" label={t('exc.explore', { place: eventTown(item) === 'Algiers' ? t('pp.cityDZ') : eventTown(item) })} onPress={() => navigation.navigate('Search', { q: eventTown(item), kind: 'venue' })} style={styles.blockBtn} /> : null}
          {!isEvent ? <EventsHere venueId={item.id} onOpen={(e) => navigation.push('ListingDetail', { id: e.id, kind: 'event' })} /> : null}

          {/* Structured menu (DZD) from enrichment — the real edge over Maps. */}
          {!isEvent && Array.isArray(item.menu) && item.menu.length > 0 && (
            <View style={styles.menuSection}>
              <AppText variant="heading" style={styles.menuHeading}>{t('place.menu')}</AppText>
              <MenuSource venueId={item.id} hasPrices={item.menu.some((mi) => mi.price)} />
              {groupMenu(item.menu).map((grp, gi) => (
                <View key={gi} style={styles.menuGroup}>
                  {grp.section ? <AppText variant="caption" color={colors.textLo} style={styles.menuSectionLabel}>{grp.section}</AppText> : null}
                  {grp.items.map((mi, ii) => (
                    <View key={ii} style={styles.menuItemRow}>
                      <View style={styles.menuItemText}>
                        <AppText variant="bodySemi">{mi.name ?? '—'}</AppText>
                        {mi.description ? <AppText variant="body" color={colors.textLo} style={styles.menuItemDesc}>{mi.description}</AppText> : null}
                      </View>
                      {mi.price ? <AppText variant="num" color={colors.accent}>{formatMenuPrice(mi.price, item.market)}</AppText> : null}
                    </View>
                  ))}
                </View>
              ))}
            </View>
          )}

          {/* Hand-entered menu (Curation Toolkit). Shown only when there's no
              structured scraped menu, so the "Menu" heading never doubles up. */}
          {!isEvent && !hasStructuredMenu && item.menuText ? (
            <View style={styles.menuSection}>
              <AppText variant="heading" style={styles.menuHeading}>{t('place.menu')}</AppText>
              <AppText variant="body" color={colors.textLo} style={styles.menuTextBody}>{item.menuText}</AppText>
            </View>
          ) : null}

          {!isEvent && menuUrlHref ? (
            <Button label={t('place.viewMenu')} variant="secondary" onPress={() => openLink(menuUrlHref)} style={styles.blockBtn} />
          ) : null}

          {!isEvent && (item.imageUrls?.length || item.imageUrl) ? <InstagramPosts venueId={item.id} handle={item.contactInstagram ? `@${item.contactInstagram}` : null} /> : null}

          {/* Admin: pull the full place page (menu + categorized photos) onto this venue. */}
          {canEnrich && (
            <View style={styles.enrichBar}>
              <Button
                label={item.menu?.length ? 'Re-enrich (menu + photos)' : 'Enrich (menu + photos)'}
                variant="secondary"
                loading={enriching}
                onPress={enrich}
              />
              {enrichStatus ? <AppText variant="caption" color={colors.textLo} style={styles.enrichStatus}>{enrichStatus}</AppText> : null}
            </View>
          )}

          {/* Admin curation: Skip (mark reviewed, drop from the queue) or reopen. */}
          {canCurate && (
            <Button
              label={isReviewed ? 'Reopen for curation' : 'Mark reviewed / Skip'}
              variant="secondary"
              loading={curating}
              onPress={onToggleCurated}
              style={styles.blockBtn}
            />
          )}

          {item.address ? (
            <View style={styles.addressBlock}>
              <AppText variant="heading" accessibilityRole="header">{t('place.address')}</AppText>
              <AppText variant="body" color={colors.textLo}>{streetAddress(item.address) ?? item.city}</AppText>
            </View>
          ) : null}

          {!isEvent ? <OpeningHours hours={item.hours} market={item.market} /> : null}
          {!isEvent ? <PlaceSource venueId={item.id} hours={item.hours} /> : null}

          {!isDesktop ? actionsEl : null}

          {/* Contextual cross-sell: what's a short walk from here. Renders nothing
              for coordinate-less items, so it never leaves a dead heading. */}
          {/* From this place, the next stops that will be open when you'd get there. */}
          <EveningFromHere
            item={item}
            onPressItem={(it) => navigation.push('ListingDetail', { item: it })}
            onPlanMore={() => navigation.navigate('Now', { anchorId: item.id, lat: item.latitude, lng: item.longitude, label: item.title })}
          />

          <NearThisShelf
            item={item}
            market={item.market}
            onPressItem={(it) => navigation.push('ListingDetail', { item: it })}
          />

          {/* Community: reviews + Q&A. Both live on the same target (this listing). */}
          <ReviewsSection item={item} navigation={navigation} />
          <QAPanel item={item} navigation={navigation} />

          {/* Report / flag this listing */}
          <TouchableOpacity accessibilityRole="button" style={[styles.reportLink, styles.reportRow]} onPress={() => (session ? setReportOpen(true) : navigation.navigate('SignIn'))}>
            <Icon name="flag" size={15} color={colors.danger} />
            <AppText variant="label" color={colors.danger}>{t('safety.report')}</AppText>
          </TouchableOpacity>

          {/* Required attribution wherever Google-sourced data/photos appear
              (Places API 'google' and the Maps scrape 'google_maps_scrape'). */}
          {item.source?.startsWith('google') && (
            <AppText variant="caption" color={colors.textMute} style={styles.attribution}>{t('place.dataFromGoogle')}</AppText>
          )}
        </View>
        {isDesktop ? (
          <View style={styles.deskSide}>
            <View style={styles.deskSideInner}>{actionsEl}</View>
          </View>
        ) : null}
        </View>
      </ScrollView>

      <ReportModal
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        target={{ type: item.kind, id: item.id }}
        userId={session?.user?.id ?? null}
        market={item.market}
      />

      <SendToFriendSheet
        visible={sendOpen}
        onClose={() => setSendOpen(false)}
        meId={session?.user?.id ?? null}
        listing={item}
      />
      <AddToTripSheet
        visible={addToTripOpen}
        onClose={() => setAddToTripOpen(false)}
        userId={session?.user?.id ?? null}
        venue={{ id: item.id, name: item.title ?? item.name, kind: item.kind, market: item.market, ...(isEvent ? eventDates(item) : null) }}
      />

      <AddToCollectionSheet
        visible={collectOpen}
        onClose={() => setCollectOpen(false)}
        userId={session?.user?.id ?? null}
        item={item}
      />
      <EnquirySheet visible={enquiryOpen} onClose={() => setEnquiryOpen(false)} item={item} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  quietLink: { alignSelf: 'flex-start', paddingVertical: space.sm, marginTop: space.xs },
  guestNote: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  deskRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xl, maxWidth: 1320, width: '100%', alignSelf: 'center' },
  lost: { gap: space.md, padding: space.xl, maxWidth: 560, width: '100%' }, lostRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, paddingTop: space.sm },
  deskMain: { flex: 1, minWidth: 0 },
  deskSide: { width: 360, paddingTop: space.lg, ...(Platform.OS === 'web' ? { position: 'sticky', top: space.base } : null) },
  deskSideInner: { gap: space.sm },
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  center: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.xl, gap: space.base },
  centerText: { textAlign: 'center' },
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: space.huge },

  // Hero: aspectRatio (set inline per image) drives the height. The letterbox
  // shows the elevated surface behind a contained flyer — intentional on dark.
  noPoster: { height: 64, backgroundColor: colors.bgBase },
  headerArea: { position: 'relative', width: '100%', backgroundColor: colors.shade },
  headerDesk: { width: 'auto', borderRadius: radius.sm, overflow: 'hidden', marginTop: space.base },
  headerImage: { width: '100%' },
  headerPlaceholder: { justifyContent: 'center', alignItems: 'center' },

  dotsRow: { position: 'absolute', bottom: 16, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.5)' },
  dotActive: { backgroundColor: '#fff', width: 7, height: 7, borderRadius: 3.5 },

  overlayRow: { position: 'absolute', top: space.sm, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.md },
  overlayRight: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  glassRound: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder, justifyContent: 'center', alignItems: 'center' },
  glassChip: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder, borderRadius: radius.sm, paddingVertical: 6, paddingHorizontal: 10 },
  deleteChip: { borderColor: tint(colors.danger, 0.5) },
  backGlyph: { fontSize: 26, lineHeight: 28, marginTop: -2 },
  saveIcon: { fontSize: 20, lineHeight: 22 },

  body: { paddingHorizontal: space.base, paddingTop: space.lg },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.base, marginBottom: space.md },
  titleWords: { flex: 1, minWidth: 0, gap: 4 },
  metaBlock: { marginBottom: space.sm },
  metaSecondary: { marginTop: 2 },
  utilityRow: { flexDirection: 'row', alignItems: 'center', gap: space.base, marginBottom: space.md, flexWrap: 'wrap' },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  star: { fontSize: 15 },
  priceNum: { fontSize: 16 },

  description: { marginBottom: space.lg },

  menuSection: { marginTop: space.md },
  menuHeading: { marginBottom: space.md },
  menuGroup: { marginBottom: space.base },
  menuSectionLabel: { marginBottom: 6 },
  menuItemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, gap: space.md },
  menuItemText: { flex: 1 },
  menuItemDesc: { marginTop: 2 },
  menuTextBody: {},

  enrichBar: { marginTop: space.base },
  enrichStatus: { marginTop: space.sm, textAlign: 'center' },

  addressBlock: { marginTop: space.xl, gap: 2 },

  contactSection: { marginTop: space.xl, gap: space.sm },
  contactRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },

  primaryAction: { marginTop: space.xl },
  blockBtn: { marginTop: space.md },
  // Four quiet things you might do with a place, on one ruled line.
  quiet: { flexDirection: 'row', marginTop: space.md, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
  quietItem: { flex: 1, minWidth: 0, alignItems: 'center', gap: 6, paddingVertical: space.md, paddingHorizontal: 4 },
  quietOn: { backgroundColor: colors.bgElevated2 },
  quietLabel: { textAlign: 'center' },
  claimButton: { marginTop: space.lg },
  claimedNote: { marginTop: space.lg, textAlign: 'center' },
  reportLink: { alignSelf: 'center', marginTop: space.xl, paddingVertical: 6, paddingHorizontal: space.md },
  reportRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  attribution: { marginTop: space.lg, textAlign: 'center' },
});
