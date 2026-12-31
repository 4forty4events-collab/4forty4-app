# Security and privacy: what the database must not tell

The permanent record. Every item says what could be learnt, what closes it and what proves it.
Update it in the same commit as any change to access rules, functions, triggers or rights.

## Rules that came out of the work

1. **Checks that run before the access rule must not answer about other people.** In Postgres, `BEFORE` triggers run
   before the row rule. A different refusal for "these two have written to each other" is an answer. Any table people
   may write to, whose triggers look at more than the new row, needs `private.own_name_first('<owner column>')` as its
   first trigger (named `a_…`, because triggers run in name order).
2. **A function that takes somebody else's id answers only the server**, or only about the person asking.
3. **An id is information.** The same private id on two people's rows shows they were together, even if it opens nothing.
   Private links live in a table with its own rule, not on a row everyone reads.
4. **Take away rights nothing uses.** If no rule allows a write, the right to try is taken away too.
5. **A test must be seen failing** with the hole open before it counts.
6. Production keeps some functions with Windows line endings: a migration that replaces text must match within a line.
7. `is_trip_participant` and the like: rules use the copies in the `private` schema, which the API does not serve.

## Record

| What could be learnt or done | Closed by | Proof | State |
|---|---|---|---|
| Move another person's Radar position, send them notices | `20261229120000` | `e2e/radar-rights.mjs` 16 | Live 30 Dec |
| A private Passport; who restricted whom; who edits an outing | `20261230090000` | `e2e/private-rights.mjs` 35, `sql/live-private-rights.sql` 55 | Live 30 Dec |
| Who is on an outing and in what role | `20261230100000`, `20261230110000` | the same | Live 30 Dec |
| Whether two others have written to each other, or accepted a request, or blocked each other; whether someone has earned chat | `20261230120000` | `e2e/contact-post-rights.mjs`, `sql/live-contact-posts.sql` | Live 31 Dec |
| Which private outing a post came from, hence who was there together | `20261230130000` | the same | Live 31 Dec |

**Correction, 30 Dec.** It was first written that the outing id on a post shows only the author's own tie. That was wrong:
two authors' posts with the same id, or a search for the posts of one outing, showed people who were there together.

## How the last two work

- **Writing in someone else's name.** Direct, group and outing messages, follows, likes, comments, story likes and posts
  first ask whether the row is in the writer's own name; if not, they give the access rule's own words, whoever is named.
  Functions of the database (accepting a message request) write as the owner and are not concerned. `message_requests` and
  `post_tags` were never writable by hand; the right to try is gone.
- **Posts and outings.** `post_outings` holds the link (post, outing, stop), readable by the author and the people on the
  outing. `posts.trip_id` is filled only while the outing is public, because the feed shows the day of public outings;
  `posts.trip_item_id` is never kept. Making an outing public or private updates its posts. Naming a private outing one is
  not on links nothing and says nothing.

## Undoing

Newest first, always: `130000`, `120000`, `110000`, `100000`, `090000`. Each undo reopens what it closed; each stops by itself
if the functions are not as expected. The undo of `130000` puts every id back on its post, posts written since included.

## Known and accepted, or still open

- A public outing's id stays on its posts: that is what shows the day. It does not prove its author was there, since anyone
  may post about a public outing.
- `are_friends(a, b)`: first written here as open to guests. **Wrong:** on the live database a guest is refused (asked with the public
  key, 31 Dec: 401). Signed-in people get an answer, and can read follows anyway; a block removes both follows. Nothing to fix (107).
- `get_creator_stats` gives counts without looking at the profile's privacy.
- Writing to someone from one of their posts needs no earned chat, on purpose; the rule does not check that the post is theirs.

## Checking the live database

Each script writes inside one transaction that always cancels itself, and ends with its own count. Run them **one at a time**: every
run of the Supabase command resets the same temporary login, so two at once lock each other out for some minutes.

| Script | Checks | Covers |
|---|---|---|
| `sql/live-contact-posts.sql` | 28 | the last two fixes |
| `sql/live-private-rights.sql` | 55 | outings, roles, Passport, restrictions |
| `sql/live-regression.sql` | 61 | messages, groups, invitations, joining, notifications, Radar, who may call; writing in someone else's name in groups, outing chats, story likes and posts |

Before and after any change: `sql/state.sql` (definitions and rights) and a fingerprint of every table's rows (kept with each backup).
