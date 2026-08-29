import { supabase } from '../supabase';

// People in experience posts — the consent layer.
//
// Every call here is an RPC, never a table write. `post_tags` has a read policy and no
// client insert/update/delete policy at all, because each transition carries a rule that
// a direct write would skip: who is a legitimate candidate, that a tag starts pending,
// and that a decline is final.
//
// The distinction this implements, worth keeping in mind when extending it:
//   PARTICIPANT     — already true, from trip_participants. Needs no consent.
//   TAGGED IN POST  — a per-post, opt-IN association with someone's photo and caption.

export const TAG_PREFS = ['everyone', 'participants', 'nobody'];

// Candidates for a post you authored: the experience's roster, minus anyone blocked,
// already-offered, or who does not accept tags. Deliberately NOT user search — tagging
// must not become a people-discovery surface.
export async function fetchTaggablePeople(postId) {
  const { data, error } = await supabase.rpc('taggable_people', { p_post: postId });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.full_name ?? null,
    avatarUrl: r.avatar_url ?? null,
    role: r.role ?? null,
    // null = not offered yet | 'pending' | 'accepted' | 'declined'
    tagStatus: r.already ?? null,
  }));
}

// Offer a tag. Returns the resulting status; idempotent, so a double-tap does not send a
// second notification.
export async function tagPerson(postId, userId, photoIndex = null) {
  const { data, error } = await supabase.rpc('tag_person_in_post', {
    p_post: postId, p_user: userId, p_photo_index: photoIndex,
  });
  if (error) throw error;
  return data;
}

export async function respondToTag(postId, accept) {
  const { data, error } = await supabase.rpc('respond_to_tag', { p_post: postId, p_accept: !!accept });
  if (error) throw error;
  return data;
}

// Leave a tag you had accepted. Recorded as declined rather than deleted, so the author
// cannot re-offer it — leaving is as final as refusing in the first place.
export async function untagSelf(postId) {
  const { error } = await supabase.rpc('untag_self', { p_post: postId });
  if (error) throw error;
}

// The author withdraws an offer. Pending only — an author cannot un-accept for someone.
export async function cancelTag(postId, userId) {
  const { error } = await supabase.rpc('cancel_tag', { p_post: postId, p_user: userId });
  if (error) throw error;
}

export async function fetchMyPendingTags() {
  const { data, error } = await supabase.rpc('my_pending_tags');
  if (error) throw error;
  return (data ?? []).map((r) => ({
    postId: r.post_id,
    authorId: r.tagged_by,
    authorName: r.author_name ?? null,
    authorAvatar: r.author_avatar ?? null,
    body: r.body ?? null,
    photoUrls: Array.isArray(r.photo_urls) ? r.photo_urls.filter(Boolean) : [],
    placeLabel: r.place_label ?? null,
    createdAt: r.created_at,
  }));
}

// Accepted tags only. A pending offer is not an association and must never render as one.
export async function fetchPostTaggedPeople(postId) {
  const { data, error } = await supabase.rpc('post_tagged_people', { p_post: postId });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.full_name ?? null,
    avatarUrl: r.avatar_url ?? null,
    photoIndex: r.photo_index ?? null,
  }));
}

// Batch form for a feed page. One request for every visible card, grouped by post id —
// calling fetchPostTaggedPeople per card would be an N+1 across the whole feed.
export async function fetchTagsForPosts(postIds) {
  const ids = Array.from(new Set((postIds ?? []).filter(Boolean)));
  if (!ids.length) return new Map();
  const { data, error } = await supabase.rpc('posts_tagged_people', { p_posts: ids });
  if (error) throw error;
  const byPost = new Map();
  for (const r of data ?? []) {
    if (!byPost.has(r.post_id)) byPost.set(r.post_id, []);
    byPost.get(r.post_id).push({
      id: r.id, name: r.full_name ?? null, avatarUrl: r.avatar_url ?? null,
      photoIndex: r.photo_index ?? null,
    });
  }
  return byPost;
}
