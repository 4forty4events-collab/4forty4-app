import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { leave } from '../lib/leave';
import { View, FlatList, ScrollView, Pressable, Alert, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMarket } from '../providers/MarketProvider';
import { useSession } from '../providers/SessionProvider';
import { useLocation } from '../providers/LocationProvider';
import { discoveryService } from '../lib/discovery/services/discoveryService';
import { useDiscovery } from '../lib/discovery/hooks/useDiscovery';
import { useFeedPosts } from '../lib/community/hooks';
import { setHelpful, fetchMyHelpful } from '../lib/community/communityRepository';
import { useActivityFeed, useMomentPosts, useDeletePost, useFollowList, useActiveTravelers, useActiveStories, useLivePulse } from '../lib/social/hooks';
import { useAllUnread } from '../lib/social/groupHooks';
import { useUnreadCount } from '../lib/notifications/hooks';
import { UnreadBadge } from '../components/ui/UnreadBadge';
import { setPostLike, fetchMyPostLikes } from '../lib/social/postsRepository';
import { setStoryLike, fetchMyStoryLikes } from '../lib/social/storiesRepository';
import { sendMessage } from '../lib/social/messagesRepository';
import { rankFeed, liveNow } from '../lib/social/feedRanking';
import { useDwellTracker } from '../lib/social/useDwellTracker';
import { useProfile } from '../lib/profile/hooks';
import { useSaveToggle } from '../lib/useSaveToggle';
import { GuestSaveToast } from '../components/ui/GuestSaveToast';
import { PostCard } from '../components/social/PostCard';
import { PostCommentsSheet } from '../components/social/PostCommentsSheet';
import { ActivityRow } from '../components/social/ActivityRow';
import { ReportModal } from '../components/safety/ReportModal';
import { PersonSafetySheet } from '../components/safety/PersonSafetySheet';
import { TagPeopleSheet } from '../components/social/TagPeopleSheet';
import { useTagsForPosts } from '../lib/social/tagHooks';
import { useDaysForPosts } from '../lib/social/dayHooks';
import { ExperienceCard } from '../components/discovery/ExperienceCard';
import { Happening, useProgramme } from '../components/feed/Happening';
import { EMPTY, filterExcursions, isExcursion } from '../lib/events/excursions';
import { eventBucket } from '../lib/events/status';
import { EventStory } from '../components/events/EventStory';
import { OpenOutings } from '../components/coordination/OpenOutings';
import { StoriesBar } from '../components/feed/StoriesBar';
import { FeedHeroCard } from '../components/feed/FeedHeroCard';
import { TrendingRow } from '../components/feed/TrendingRow';
import { FriendsActivityCard } from '../components/feed/FriendsActivityCard';
import { CreateMenuSheet } from '../components/feed/CreateMenuSheet';
import { LivePulse } from '../components/feed/LivePulse';
import { StoryViewer } from '../components/feed/StoryViewer';
import { AppText, colors, space, radius, useLayout } from '../lib/theme';
import { FeedSidebar } from '../components/feed/FeedSidebar';
import { Chip } from '../components/ui/Chip';
import { Icon } from '../components/ui/Icon';
import { useLocale } from '../providers/LocaleProvider';
import { errorText } from '../lib/i18n/errors';
import { RequestPlaceModal } from '../components/coordination/RequestPlaceModal';
import { shareContent, placeLink } from '../lib/share';

// The pills. The Feed is what is happening: people's posts, live posts, outings to join, dated
// events, friends. Places to browse are Discover's. "For you" opens with what is on, then posts.
const PILLS = [{ key: 'foryou' }, { key: 'live' }, { key: 'trips' }, { key: 'events' }, { key: 'friends' }];

// Feed — the social surface: "what are people experiencing right now?" Reached from the
// Discover pill (so it can open on a category). Reuses existing data — no new tables:
// reviews-with-photos become posts, useForYou drives Recommended, the follow graph drives
// Friends activity, and listing cards fill in when a query has no user moments yet.
export default function BrowseScreen({ navigation, route }) {
  const { t, isRTL } = useLocale();
  const { market } = useMarket();
  const { isDesktop } = useLayout();
  const { session } = useSession();
  const { data: notifUnread = 0 } = useUnreadCount(session?.user?.id ?? null);
  const dmUnread = useAllUnread(session?.user?.id ?? null);
  const { coords } = useLocation();
  const userId = session?.user?.id ?? null;
  const { savedMap, toggle: onToggleSave, guestNote, dismissNote } = useSaveToggle();

  const initialPill = PILLS.some((p) => p.key === route?.params?.category) ? route.params.category : 'foryou';
  const [pill, setPill] = useState(initialPill);
  const [likedMap, setLikedMap] = useState({}); // `${source}-${id}` -> bool
  const [commentPost, setCommentPost] = useState(null); // open comments sheet for this post
  const [reportPost, setReportPost] = useState(null);   // open report sheet for this post
  const [managePerson, setManagePerson] = useState(null); // mute/block/report this post's author
  const [tagPost, setTagPost] = useState(null);           // author tagging people in their own post
  const [suggestOpen, setSuggestOpen] = useState(false); // suggest-a-missing-place form
  const [createOpen, setCreateOpen] = useState(false);  // FAB create menu
  const [openStories, setOpenStories] = useState(null); // the selected author's story set (array), or null
  const [storyLikes, setStoryLikes] = useState(() => new Set()); // story ids I've liked, for the open set

  // Listing query behind the current pill (also the fallback for an empty "For You").
  const pillQuery = useMemo(() => {
    switch (pill) {
      case 'trending': return discoveryService.trending({ market });
      case 'nearby': return discoveryService.nearby({ market, near: coords });
      case 'weekend': return discoveryService.weekend({ market });
      case 'gems': return discoveryService.hiddenGems({ market });
      case 'live':
      case 'foryou':
      case 'friends': return discoveryService.feed({ market });
      default: return discoveryService.feed({ market, categories: [pill] });
    }
  }, [pill, market, coords]);
  const { items: listingItems = [], isLoading: listingLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useDiscovery(pillQuery, { enabled: false }); // every pill has its own source now; this one is only the empty default

  // The moments feed = real user posts + reviews-with-photos, newest first.
  const { data: reviewPosts = [], isLoading: reviewLoading } = useFeedPosts(market);
  const { data: momentPosts = [], isLoading: momentLoading } = useMomentPosts(market);
  const { data: viewerProfile } = useProfile(userId);
  // The city's heartbeat — counts of what's happening right now, near the viewer when we
  // have a fix, market-wide otherwise. Renders nothing when the city is quiet.
  const { data: pulse } = useLivePulse({ market, coords });
  // Engagement-ranked (likes + comments + watch/dwell), decayed by freshness; cold-start
  // posts fall back to recency + the viewer's favourite-category interest. See feedRanking.
  const posts = useMemo(
    () => rankFeed([...momentPosts, ...reviewPosts], { interestCategories: viewerProfile?.favoriteCategories ?? [] }),
    [momentPosts, reviewPosts, viewerProfile?.favoriteCategories],
  );
  const postsLoading = reviewLoading || momentLoading;

  // Accepted tags for the visible cards, in ONE request rather than one per card.
  // Only real posts can carry tags — a review-post has no `posts` row to attach one to.
  const taggablePostIds = useMemo(
    () => posts.filter((p) => p.source === 'post').map((p) => p.id),
    [posts],
  );
  const { data: tagsByPost } = useTagsForPosts(taggablePostIds, !!userId);
  // Posts made from an outing carry the day — public outings only (dayHooks).
  const dayTripIds = useMemo(() => posts.filter((p) => p.source === 'post' && p.tripId).map((p) => p.tripId), [posts]);
  const { data: daysByTrip } = useDaysForPosts(dayTripIds);
  const onTryDay = useCallback((tripId) => navigation.navigate('BlueprintPreview', { tripId }), [navigation]);
  // Times how long posts sit in the viewport -> content_views (dwell), feeding the ranker.
  const dwellPairs = useDwellTracker({ userId, market });
  const del = useDeletePost();
  const activity = useActivityFeed(!!session);
  const activityRows = useMemo(() => (activity.data?.pages ?? []).flatMap((p) => p.rows), [activity.data]);

  // People for the stories row: who you follow, falling back to recently-active travelers.
  const followList = useFollowList(userId, 'following');
  const followingIds = useMemo(() => new Set((followList.data ?? []).map((p) => p.id)), [followList.data]);
  const travelers = useActiveTravelers(market, userId, !userId || followList.isSuccess && !followList.data?.length);
  const people = useMemo(() => {
    const src = (followList.data?.length ? followList.data : travelers.data) ?? [];
    return src.slice(0, 12).map((p) => ({ id: p.id, name: p.full_name, avatarUrl: p.avatar_url }));
  }, [followList.data, travelers.data]);
  const meta = session?.user?.user_metadata ?? {};
  const me = { name: meta.full_name || meta.name, avatarUrl: meta.avatar_url || meta.picture };

  // Real active stories (24h), grouped per author — the tray's primary content.
  // Excludes my own (I get "Your story" separately). Empty until someone posts one.
  const { data: storyGroups = [] } = useActiveStories(market, userId);

  // Dated things: the same programme Discover and the Events page read.
  const isTrips = pill === 'trips'; const isEvents = pill === 'events';
  const { data: programme, isPending: programmeLoading } = useProgramme(market);
  const dated = useMemo(() => (isTrips ? filterExcursions(programme ?? [], EMPTY) : isEvents ? (programme ?? []).filter((e) => !isExcursion(e) && eventBucket(e)) : []), [isTrips, isEvents, programme]);

  // Real content only (Design Bible: nothing displayed may be fabricated). An empty For
  // You shows the empty state, which invites the first post — never sample people, posts,
  // like counts or "verified" badges.

  // The stories tray, in priority order: real active stories (authors with unexpired
  // stories) → people you follow (open their profile). Real story authors carry a
  // `.stories` array the viewer plays.
  const storyPeople = useMemo(
    () => (storyGroups.length ? storyGroups : people.length ? people : []),
    [storyGroups, people],
  );

  // Split the For You posts into the immersive slots so nothing repeats: a hero, a
  // multi-photo carousel, a Trending strip, a friends-activity feature, then the rest.
  const feed = useMemo(() => {
    if (pill !== 'foryou') return { hero: null, carousel: null, trendingPosts: [], friendsPost: null, recent: posts };
    if (posts.length === 0) return { hero: null, carousel: null, trendingPosts: [], friendsPost: null, recent: [] };
    const key = (p) => `${p.source}-${p.id}`;
    const used = new Set();
    // A post that carries its day keeps the full card, where the route and "Try this day"
    // live; the photo slots have no room for either.
    const withPhoto = posts.filter((p) => p.photoUrls?.length && !(p.tripId && daysByTrip?.has(p.tripId)));
    const hero = withPhoto[0] ?? null;
    if (hero) used.add(key(hero));
    const carousel = withPhoto.find((p) => !used.has(key(p)) && p.photoUrls.length > 1) ?? null;
    if (carousel) used.add(key(carousel));
    const trendingPosts = withPhoto.filter((p) => !used.has(key(p))).slice(0, 6);
    trendingPosts.forEach((p) => used.add(key(p)));
    // Only someone the viewer follows may appear under "Friends' activity".
    const friendsPost = withPhoto.find((p) => !used.has(key(p)) && p.photoUrls.length >= 2 && followingIds.has(p.ownerId ?? p.author?.id)) ?? null;
    if (friendsPost) used.add(key(friendsPost));
    const recent = posts.filter((p) => !used.has(key(p)));
    return { hero, carousel, trendingPosts, friendsPost, recent };
  }, [pill, posts, daysByTrip, followingIds]);

  // Seed like state from the server once posts arrive (keyed by `${source}-${id}` so review
  // "helpful" and post likes never collide). Reviews use helpful-reactions; posts use likes.
  useEffect(() => {
    if (!userId || posts.length === 0) return;
    let cancelled = false;
    const reviewIds = posts.filter((p) => p.source === 'review').map((p) => p.id);
    const postIds = posts.filter((p) => p.source === 'post').map((p) => p.id);
    Promise.all([fetchMyHelpful(userId, reviewIds), fetchMyPostLikes(userId, postIds)])
      .then(([helpful, likes]) => {
        if (cancelled) return;
        setLikedMap((m) => {
          const n = { ...m };
          posts.forEach((p) => {
            const key = `${p.source}-${p.id}`;
            if (!(key in n)) n[key] = p.source === 'review' ? helpful.has(p.id) : likes.has(p.id);
          });
          return n;
        });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [userId, posts]);

  const requireAuth = useCallback(() => {
    if (!userId) { navigation.navigate('SignIn'); return false; }
    return true;
  }, [userId, navigation]);

  const openPlace = useCallback((place) => {
    if (!place) return;
    navigation.navigate('ListingDetail', place.title ? { item: place } : { id: place.id, kind: place.kind });
  }, [navigation]);


  const onToggleLike = useCallback((post, next) => {
    const key = `${post.source}-${post.id}`;
    if (!requireAuth()) return;
    setLikedMap((m) => ({ ...m, [key]: next }));
    const op = post.source === 'post' ? setPostLike(userId, post.id, next) : setHelpful(userId, post.id, next);
    op.catch(() => setLikedMap((m) => ({ ...m, [key]: !next })));
  }, [userId, requireAuth]);

  const onDeletePost = useCallback((post) => {
    del.mutate(post.id, { onError: (e) => Alert.alert(t('feed.delErr'), errorText(e, t)) });
  }, [del, t]);

  const onReport = useCallback((post) => {
    if (!requireAuth()) return;
    setReportPost(post);
  }, [requireAuth]);

  // Acting on the PERSON rather than the post. Review-posts carry their author under
  // `author`, moments under `ownerId`, so both shapes resolve to one id here.
  const onManagePerson = useCallback((post) => {
    if (!requireAuth()) return;
    const id = post?.ownerId ?? post?.author?.id ?? null;
    if (!id || id === userId) return;
    setManagePerson({ id, name: post?.author?.name ?? null });
  }, [requireAuth, userId]);

  const onShare = useCallback((post) => {
    const b = post.body ? `“${post.body}”` : t('feed.aMoment');
    shareContent({
      text: post.place ? t('feed.shareAt', { b, p: post.place.name }) : t('feed.shareOn', { b }),
      url: post.place ? placeLink(post.place.kind, post.place.id) : null,
    });
  }, [t]);

  // "Ask about this experience" — the ONLY way a new conversation starts in Purday.
  // Opens a thread that carries the post as its origin, which is what lets the server
  // allow it without the sender having earned open messaging yet.
  const onAskAboutPost = useCallback((post) => {
    if (!requireAuth()) return;
    if (!post?.ownerId || post.ownerId === userId) return; // nothing to ask yourself
    navigation.navigate('DmThread', {
      otherUserId: post.ownerId,
      otherName: post.author?.name ?? t('feed.explorer'),
      origin: { postId: post.id, placeName: post.placeLabel ?? post.place?.name ?? null },
    });
  }, [navigation, requireAuth, userId, t]);

  const onOpenActor = useCallback((actorId) => {
    if (!actorId) return;
    navigation.navigate('PublicProfile', { userId: actorId });
  }, [navigation]);

  // Tapping a tray entry: a story author plays their story set in the viewer; a followed
  // person with no active story opens their profile (there's nothing to view).
  const onOpenStory = useCallback((p) => {
    if (!p) return;
    if (Array.isArray(p.stories) && p.stories.length) { setOpenStories(p.stories); return; }
    navigation.navigate('PublicProfile', { userId: p.id });
  }, [navigation]);

  // Seed which of the open author's stories I've already liked (real stories only).
  useEffect(() => {
    if (!userId || !openStories?.length) return;
    const ids = openStories.map((s) => s.id);
    let cancelled = false;
    fetchMyStoryLikes(userId, ids).then((set) => { if (!cancelled) setStoryLikes(set); }).catch(() => {});
    return () => { cancelled = true; };
  }, [userId, openStories]);

  // Story like: private reaction (optimistic).
  const onToggleStoryLike = useCallback((storyId, on) => {
    if (!userId) { navigation.navigate('SignIn'); return; }
    setStoryLikes((prev) => { const n = new Set(prev); if (on) n.add(storyId); else n.delete(storyId); return n; });
    setStoryLike(userId, storyId, on).catch(() => {
      setStoryLikes((prev) => { const n = new Set(prev); if (on) n.delete(storyId); else n.add(storyId); return n; });
    });
  }, [userId, navigation]);

  // Story reply: sends a DM to the poster (never a public comment) and opens the thread.
  const onStoryReply = useCallback(({ authorId, storyId, text }) => {
    if (!userId) { navigation.navigate('SignIn'); return; }
    if (!authorId) return;
    const author = storyPeople.find((p) => p.id === authorId);
    sendMessage({ senderId: userId, recipientId: authorId, body: text, storyId })
      .then(() => {
        setOpenStories(null);
        navigation.navigate('DmThread', { otherUserId: authorId, otherName: author?.name ?? t('feed.explorer') });
      })
      .catch((e) => Alert.alert(t('feed.sendErr'), errorText(e, t)));
  }, [userId, navigation, storyPeople, t]);
  const onOpenActivity = useCallback((a) => {
    if (a.verb === 'followed' && a.subject_id) navigation.navigate('PublicProfile', { userId: a.subject_id });
    else if (a.verb === 'shared_collection' && a.collection_id) navigation.navigate('PublicCollection', { collection: { id: a.collection_id, name: a.target_title, emoji: null } });
    else if (a.venue_id) navigation.navigate('ListingDetail', { id: a.venue_id, kind: 'venue' });
    else if (a.event_id) navigation.navigate('ListingDetail', { id: a.event_id, kind: 'event' });
  }, [navigation]);

  const isForYou = pill === 'foryou';
  const isFriends = pill === 'friends';
  const isLive = pill === 'live';
  // The Live pill is the same ranked feed narrowed to posts still in their present tense.
  // It reads from `posts` (not `feed.recent`) so nothing is held back by the For You slots.
  const livePosts = useMemo(() => (isLive ? liveNow(posts) : []), [isLive, posts]);
  // For You always renders the immersive post layout; with no posts it shows the empty state.
  const usePosts = isForYou || isLive;
  const mainData = isTrips || isEvents ? dated : isFriends ? activityRows : isLive ? livePosts : isForYou ? feed.recent : listingItems;
  const renderKind = isTrips || isEvents ? 'dated' : isFriends ? 'activity' : usePosts ? 'post' : 'listing';
  const loading = isTrips || isEvents ? programmeLoading : isFriends ? activity.isLoading : usePosts ? postsLoading : listingLoading;

  // FAB create menu → existing flows. The three experience entries open the composer with
  // its type pre-set (the composer then handles place + location for the live ones).
  // Place-scoped actions route via Search (pick a place).
  const onCreateSelect = useCallback((key) => {
    switch (key) {
      case 'live':
      case 'on_the_way':
      case 'memory': navigation.navigate('ComposeMoment', { experienceType: key }); break;
      case 'event': navigation.navigate('OrganizerHub'); break;
      case 'place': setSuggestOpen(true); break;
      default: navigation.navigate('Search'); break; // review / question: pick the place first
    }
  }, [navigation]);

  const onEndReached = useCallback(() => {
    if (isFriends) { if (activity.hasNextPage && !activity.isFetchingNextPage) activity.fetchNextPage(); return; }
    if (renderKind === 'listing' && hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [isFriends, activity, renderKind, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const renderItem = useCallback(({ item }) => {
    if (renderKind === 'dated') return <View style={{ paddingHorizontal: space.base, marginBottom: space.xl }}><EventStory event={item} wide={isDesktop} onPress={() => navigation.navigate('ListingDetail', { id: item.id, kind: 'event' })} /></View>;
    if (renderKind === 'activity') return <ActivityRow activity={item} onOpen={onOpenActivity} onOpenActor={onOpenActor} />;
    if (renderKind === 'post') {
      const savedKey = item.place ? `${item.place.kind}-${item.place.id}` : null;
      return (
        <PostCard
          post={item}
          liked={!!likedMap[`${item.source}-${item.id}`]}
          saved={savedKey ? !!savedMap[savedKey] : false}
          canDelete={item.source === 'post' && item.ownerId === userId}
          onDelete={onDeletePost}
          onReport={onReport}
          onManagePerson={onManagePerson}
          onTagPeople={setTagPost}
          taggedPeople={item.source === 'post' ? tagsByPost?.get(item.id) : undefined}
          onOpenComments={setCommentPost}
          onToggleLike={onToggleLike}
          onToggleSave={onToggleSave}
          onOpenPlace={openPlace}
          onShare={onShare}
          onAsk={item.ownerId && item.ownerId !== userId ? onAskAboutPost : undefined}
          viewerCoords={coords}
          day={item.source === 'post' && item.tripId ? daysByTrip?.get(item.tripId) : undefined}
          onTryDay={onTryDay}
        />
      );
    }
    return (
      <ExperienceCard
        item={item}
        onPress={() => openPlace(item)}
        onAddToTrip={undefined}
        saved={!!savedMap[`${item.kind === 'event' ? 'event' : 'venue'}-${item.id}`]}
        onToggleSave={onToggleSave}
      />
    );
  }, [renderKind, isDesktop, navigation, likedMap, savedMap, userId, coords, tagsByPost, onDeletePost, onReport, onManagePerson, onToggleLike, onToggleSave, openPlace, onShare, onAskAboutPost, onOpenActivity, onOpenActor]);

  const heroLikeKey = feed.hero ? `${feed.hero.source}-${feed.hero.id}` : null;
  const heroSaveKey = feed.hero?.place ? `${feed.hero.place.kind}-${feed.hero.place.id}` : null;

  const header = (
    <View>
      <View style={styles.titleRow}>
        <View style={styles.titleLeft}>
          {navigation.canGoBack() && !isDesktop ? (
            <Pressable accessibilityRole="button" onPress={() => leave(navigation)} hitSlop={8} accessibilityLabel={t('feed.back')}>
              <Icon name="back" size={24} color={colors.textHi} />
            </Pressable>
          ) : null}
          <View>
            <AppText variant="display" style={styles.title}>{t('feed.title')}</AppText>
            <AppText variant="meta" color={colors.textLo}>{t('feed.sub')}</AppText>
          </View>
        </View>
        <View style={styles.headerIcons}>
          {session ? (
            <>
              <Pressable accessibilityRole="button" style={styles.iconRound} onPress={() => navigation.navigate('Notifications')} hitSlop={6} accessibilityLabel={notifUnread > 0 ? `${t('feed.notifs')}, ${t('nav.unread', { n: notifUnread })}` : t('feed.notifs')}>
                <Icon name="bell" size={19} color={colors.textHi} />
                <UnreadBadge count={notifUnread} style={styles.iconBadge} />
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.iconRound} onPress={() => navigation.navigate('Conversations')} hitSlop={6} accessibilityLabel={dmUnread > 0 ? `${t('feed.messages')}, ${t('nav.unread', { n: dmUnread })}` : t('feed.messages')}>
                <Icon name="comment" size={19} color={colors.textHi} />
                <UnreadBadge count={dmUnread} style={styles.iconBadge} />
              </Pressable>
            </>
          ) : (
            <Pressable accessibilityRole="button" style={styles.iconRound} onPress={() => navigation.navigate('SignIn')} hitSlop={6}>
              <AppText variant="label" color={colors.textHi}>{t('feed.signIn')}</AppText>
            </Pressable>
          )}
        </View>
      </View>

      {(isForYou || isLive) ? <LivePulse pulse={pulse} onPress={() => setPill('live')} /> : null}

      {isForYou ? (
        <StoriesBar
          me={me}
          people={storyPeople}
          onOpenStory={onOpenStory}
          onAddStory={() => navigation.navigate(userId ? 'ComposeStory' : 'SignIn')}
        />
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pills} contentContainerStyle={styles.pillsContent}>
        {PILLS.map((p) => (
          <Chip key={p.key} label={t(`feed.p_${p.key}`)} selected={pill === p.key} onPress={() => setPill(p.key)} />
        ))}
      </ScrollView>

      {isForYou ? <><Happening market={market} navigation={navigation} taste={viewerProfile?.favoriteCategories} /><OpenOutings navigation={navigation} market={market} userId={userId} hideJoined limit={3} style={{ paddingHorizontal: space.base }} /></> : null}

      {isForYou && feed.hero ? (
        <View style={styles.section}>
          <View style={styles.sectionHead}><AppText variant="title" style={styles.sectionTitle}>{t('feed.hero')}</AppText></View>
          <FeedHeroCard
            post={feed.hero}
            liked={!!likedMap[heroLikeKey]}
            saved={heroSaveKey ? !!savedMap[heroSaveKey] : false}
            onToggleLike={onToggleLike}
            onToggleSave={onToggleSave}
            onShare={onShare}
            onOpenPlace={openPlace}
            onOpenComments={(p) => p.source === 'post' && setCommentPost(p)}
          />
        </View>
      ) : null}

      {isForYou && (feed.carousel || feed.trendingPosts.length > 0) ? (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <AppText variant="title" style={styles.sectionTitle}>{t('feed.moreMoments')}</AppText>
            
          </View>
          <TrendingRow
            event={null}
            carousel={feed.carousel}
            posts={feed.trendingPosts}
            onOpenEvent={(ev) => navigation.navigate('ListingDetail', { item: ev })}
            onOpenPost={(p) => openPlace(p.place)}
          />
        </View>
      ) : null}

      {isForYou && (feed.friendsPost || activityRows.length > 0) ? (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <AppText variant="title" style={styles.sectionTitle}>{t('feed.friends')}</AppText>
            <Pressable onPress={() => navigation.navigate('Activity')} hitSlop={8}>
              <AppText variant="label" color={colors.accent2}>{t('feed.all')}</AppText>
            </Pressable>
          </View>
          {feed.friendsPost ? (
            <FriendsActivityCard post={feed.friendsPost} onOpenProfile={onOpenActor} onOpenPost={(p) => openPlace(p.place)} />
          ) : (
            activityRows.slice(0, 3).map((a) => (
              <ActivityRow key={a.id} activity={a} onOpen={onOpenActivity} onOpenActor={onOpenActor} />
            ))
          )}
        </View>
      ) : null}

      {renderKind === 'post' && (isLive || feed.recent.length > 0) ? (
        <View style={styles.sectionHead}>
          <AppText variant="title" style={styles.sectionTitle}>{isLive ? t('feed.happening') : t('feed.recent')}</AppText>
        </View>
      ) : null}
    </View>
  );

  // An empty feed is not a dead end — it's the moment to send someone outside. Every
  // empty state names the situation, then offers the one action that fixes it.
  const EmptyState = ({ glyph, title, line, cta, onCta }) => (
    <View style={styles.center}>
      <Icon name={glyph} size={36} color={colors.accent} />
      <AppText variant="title" style={styles.centerText}>{title}</AppText>
      <AppText variant="body" color={colors.textLo} style={styles.centerText}>{line}</AppText>
      {cta ? (
        <Pressable style={styles.emptyCta} onPress={onCta} accessibilityRole="button">
          <AppText variant="label" color={colors.onAccent}>{cta}</AppText>
        </Pressable>
      ) : null}
    </View>
  );

  // Every post may already be in the slots above; then there is nothing missing to report.
  const empty = !loading && isForYou && posts.length > 0 ? null : loading ? (
    <View style={styles.center}><ActivityIndicator accessibilityLabel={t('err.loading')} size="large" color={colors.accent} /></View>
  ) : isFriends && !session ? (
    <EmptyState
      glyph="people"
      title={t('feed.e1t')}
      line={t('feed.e1l')}
      cta={t('feed.signIn')}
      onCta={() => navigation.navigate('SignIn')}
    />
  ) : isFriends ? (
    <EmptyState
      glyph="user"
      title={t('feed.e2t')}
      line={t('feed.e2l')}
    />
  ) : isTrips || isEvents ? (
    <EmptyState glyph="ticket" title={t(isTrips ? 'exc.none' : 'ev.emptyTitle')} line={t(isTrips ? 'exc.noneB' : 'ev.emptyBody')} cta={t('ev.whoA')} onCta={() => navigation.navigate('Organisers')} />
  ) : isLive ? (
    <EmptyState
      glyph="live"
      title={t('feed.e3t')}
      line={t('feed.e3l')}
      cta={t('feed.e3c')}
      onCta={() => navigation.navigate(userId ? 'Architect' : 'SignIn')}
    />
  ) : (
    <EmptyState
      glyph="camera"
      title={t('feed.e4t')}
      line={t('feed.e4l')}
      cta={t('feed.e4c')}
      onCta={() => (userId ? setCreateOpen(true) : navigation.navigate('SignIn'))}
    />
  );

  const listEl = (
      <FlatList
        data={mainData}
        // Identity, not position. The old key folded in the array index, so re-ranking
        // the feed (which happens on every like, and every two minutes as liveness
        // decays) changed every key below the moving row — remounting cards and
        // defeating PostCard's memo. Keyed by row identity, only what actually changed
        // re-renders.
        keyExtractor={(it, i) => (
          it.source ? `${it.source}-${it.id}` : it.id ? `${it.kind ?? 'x'}-${it.id}` : `row-${i}`
        )}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={(isFetchingNextPage || activity.isFetchingNextPage) ? <ActivityIndicator accessibilityLabel={t('err.loading')} style={styles.footer} color={colors.textLo} /> : <View style={{ height: space.xl }} />}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.6}
        viewabilityConfigCallbackPairs={dwellPairs}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        // Feed cards are tall and image-heavy: render a couple of screens' worth, not
        // the whole list. removeClippedSubviews is Android-only in effect and safe here
        // because rows have no absolute-positioned overflow.
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={7}
        removeClippedSubviews
      />
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {isDesktop ? (
        // Desktop: a readable post column with the context sidebar beside it.
        <View style={styles.deskRow}>
          <View style={styles.deskFeed}>{listEl}</View>
          <FeedSidebar
            navigation={navigation}
            userId={userId}
            market={market}
            onCreate={() => (userId ? setCreateOpen(true) : navigation.navigate('SignIn'))}
          />
        </View>
      ) : listEl}

      {/* Create — the floating action button opens the create menu. */}
      {isDesktop ? null : <Pressable
        style={styles.fab}
        onPress={() => (userId ? setCreateOpen(true) : navigation.navigate('SignIn'))}
        accessibilityRole="button"
        accessibilityLabel={t('feed.create')}
      >
        <Icon name="plus" size={26} color={colors.onAccent} />
      </Pressable>}

      <GuestSaveToast visible={guestNote} onSignIn={() => { dismissNote(); navigation.navigate('SignIn'); }} />

      <RequestPlaceModal visible={suggestOpen} onClose={() => setSuggestOpen(false)} userId={userId} market={market} />
      <CreateMenuSheet visible={createOpen} onClose={() => setCreateOpen(false)} onSelect={onCreateSelect} />
      <StoryViewer
        stories={openStories ?? []}
        index={openStories ? 0 : null}
        onClose={() => setOpenStories(null)}
        likedIds={storyLikes}
        onToggleLike={onToggleStoryLike}
        onReply={onStoryReply}
        onManagePerson={(a) => { setOpenStories(null); setManagePerson(a); }}
      />
      <PostCommentsSheet
        visible={!!commentPost}
        post={commentPost}
        userId={userId}
        onClose={() => setCommentPost(null)}
        onRequireAuth={() => navigation.navigate('SignIn')}
      />
      <ReportModal
        visible={!!reportPost}
        target={reportPost ? { type: 'post', id: reportPost.id } : null}
        userId={userId}
        market={market}
        onClose={() => setReportPost(null)}
      />
      <TagPeopleSheet
        visible={!!tagPost}
        postId={tagPost?.id ?? null}
        onClose={() => setTagPost(null)}
      />
      <PersonSafetySheet
        visible={!!managePerson}
        userId={managePerson?.id ?? null}
        name={managePerson?.name}
        market={market}
        onClose={() => setManagePerson(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  deskRow: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  deskFeed: { flex: 1, maxWidth: 720, minWidth: 0 },
  container: { flex: 1, backgroundColor: colors.bgBase },
  listContent: { paddingTop: space.sm },

  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, marginBottom: space.md },
  titleLeft: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flex: 1 },
  title: { fontSize: 30, lineHeight: 34 },
  headerIcons: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  iconBadge: { top: -4, end: -4 },
  iconRound: { minWidth: 42, height: 42, paddingHorizontal: 10, borderRadius: radius.md, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },

  searchRow: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.base, marginBottom: space.md },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12 },
  filterBtn: { width: 48, borderRadius: radius.md, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },

  pills: { flexGrow: 0, marginBottom: space.lg },
  pillsContent: { paddingHorizontal: space.base, gap: space.sm, alignItems: 'center' },

  section: { marginBottom: space.lg },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, marginBottom: space.sm },
  sectionTitle: { fontSize: 20 },
  recRow: { paddingHorizontal: space.base, gap: space.md },
  recSlot: { width: 230 },

  center: { paddingVertical: space.huge, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl, gap: space.sm },
  centerText: { textAlign: 'center' },
  emptyGlyph: { fontSize: 44, marginBottom: space.xs },
  emptyCta: { marginTop: space.md, backgroundColor: colors.accent, borderRadius: radius.sm, paddingVertical: 12, paddingHorizontal: 24 },
  footer: { paddingVertical: space.lg },

  fab: { position: 'absolute', end: space.base, bottom: space.xl, width: 58, height: 58, borderRadius: 29, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', shadowColor: colors.accent, shadowOpacity: 0.5, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 10 },
});
