// Rows seeded on 2026-07-14 for a promo video: invented reviews, events and a drop with
// invented claims. They must never be shown as real activity. Matched by exact id only.
// The database rows go in migration 20261222120000; once that is applied, delete this file.
const RETIRED = new Set([
  // drop
  '3783f7e5-8c28-4fea-9b25-6c7f98a2d14d',
  // reviews
  '994dea6f-35ea-4086-919c-3989223a16e0', 'cfc7bc85-cc30-4e53-a530-6e487a67d926',
  '371f33f5-8ae1-4ba9-bbc9-03e4d0333297', 'ccc47326-9e87-4364-abd3-e7fc4d0838b7',
  '25b6f690-d2d9-441f-a84c-14b1183a044a',
  // activity written for those reviews
  'f4b69dcb-7908-4843-8660-ea29eb5f4046', '775b7b0f-5a42-4e36-994e-d8967f0435d7',
  '242e49e7-2ccc-4ba8-a8cf-31805b77adc8', 'b865d339-91e3-45d8-b464-61e5494b7ff3',
  '13ec14e4-58ad-4e0b-be66-1a5cbb01368c',
  // events
  'e70e5336-9605-4ca5-8746-7660d47183cb', '01087ba4-11f5-4638-84be-1a554aca2d2c',
  'd25d9efe-a1b6-4611-b95b-c41a9f522c46', 'a1827510-b497-4c3c-b89f-45968c446a83',
  '7c43b07e-6eb2-42c6-98a4-6ba1ecfa066e', '85a8db4a-3757-4b21-afc3-68bd02be8fcc',
  'ee4de752-9b76-4e15-8657-a9243f2b9ee9', '40d2807d-b5e9-407b-ba5e-453819171b93',
]);

export const isRetiredDemo = (id) => RETIRED.has(id);
export const withoutRetiredDemo = (rows) => (rows ?? []).filter((r) => !RETIRED.has(r.id));
