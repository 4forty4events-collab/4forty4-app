# Development image sample

A fixed, representative set of real venues for building and testing image-dependent UI. It is used
instead of optimising the whole library, which is deferred to the data-population phase.

- **50 venues, 117 photos**, 355 MB of originals. Dimensions were read from each file's own header (not from the database).
- Optimised derivatives (800 px + 1600 px WebP) exist and are verified through their public URLs for **all 117** of these photos (generated 2026-12-15). The app uses a derivative wherever one exists (`lib/images/derivativeIndex.js`) and falls back to the untouched original everywhere else.
- Not in this list but also with derivatives: all 7 R2 event covers, the R2 post photo, the R2 avatar and the R2 merch photo (148 originals in total; see `manifest.csv`).
- Selection: up to 18 top-rated venues per category with coordinates, then a greedy pick that covers every category (weighted to restaurants and hotels), every width band, aspect class (panorama, landscape, square, portrait), format, compression level and gallery size, and Radar distances from central Algiers. The largest, smallest and 8192 px-wide photos are forced in.

## Coverage

- cafe 5, culture 4, entertainment 4, hotel 9, nightlife 4, outdoor 4, restaurant 8, shopping 3, sports 3, tourism 3, wellness 3
- w1600-2999 7, w3000-5999 37, w800-1599 14, w<800 11, w>=6000 5
- pano 5
- landscape 28
- square 4
- portrait 30
- JPEG 49, PNG 2
- q-heavy 25, q-light 6, q-mid 31
- 1 35, 2-3 6, 4+ 9
- 1.5km 12, 5km 26, far 12

## Test anchors

Open these directly at `/p/venue/<id>` (phone and desktop):

- **largest**: Hôtel Ikram El Dhayf (`a20486e3-f1c4-4aec-bd93-7fc6a9dd6d73`)
- **smallest**: Algiers Marriott Hotel Bab Ezzouar (`9002fa44-4d23-469d-9b09-3ed5f6e1509d`)
- **pano**: Atlantis Hotel - Algiers (`99df401c-2b26-4837-be01-1ebe921d2d71`)
- **portrait**: Casbah Museum (`39c96f0a-f80d-46ca-bc9d-532517537c5b`)
- **gallery**: Sofitel Algiers Hamma Garden (`6d416abf-345c-4215-91af-89fa32b819aa`)

## Venues

| # | Venue | Category | km from centre | Photos (w×h, format, size) | Derivatives |
|---|---|---|---:|---|---|
| 1 | Hôtel Ikram El Dhayf<br>`a20486e3-f1c4-4aec-bd93-7fc6a9dd6d73` | hotel | 0.39 | cover 900×600 JPEG 117 KB<br>gallery 1170×1654 JPEG 321 KB<br>gallery 1080×1920 JPEG 1259 KB<br>gallery 4608×3456 JPEG 4278 KB<br>gallery 1920×1080 JPEG 1780 KB<br>gallery 3000×4000 JPEG 1904 KB<br>gallery 1080×1920 JPEG 1511 KB<br>gallery 655×468 JPEG 42 KB<br>gallery 13312×6656 JPEG 11307 KB | 9/9 |
| 2 | Algiers Marriott Hotel Bab Ezzouar<br>`9002fa44-4d23-469d-9b09-3ed5f6e1509d` | hotel | 12.9 | cover 569×320 JPEG 29 KB | 1/1 |
| 3 | Atlantis Hotel - Algiers<br>`99df401c-2b26-4837-be01-1ebe921d2d71` | hotel | 4.87 | cover 1039×692 JPEG 60 KB<br>gallery 4096×2304 JPEG 5521 KB<br>gallery 2160×3840 JPEG 5669 KB<br>gallery 4096×2304 JPEG 3983 KB<br>gallery 540×540 JPEG 40 KB<br>gallery 4000×1800 JPEG 348 KB<br>gallery 810×1080 JPEG 111 KB<br>gallery 720×540 JPEG 29 KB<br>gallery 1080×720 JPEG 51 KB | 9/9 |
| 4 | Sofitel Algiers Hamma Garden<br>`6d416abf-345c-4215-91af-89fa32b819aa` | hotel | 1.28 | cover 1024×768 JPEG 122 KB<br>gallery 3072×4080 JPEG 1570 KB<br>gallery 1080×1920 JPEG 909 KB<br>gallery 4032×3024 JPEG 1504 KB<br>gallery 1080×1920 JPEG 1457 KB<br>gallery 6864×3776 JPEG 2683 KB<br>gallery 3024×4032 JPEG 1678 KB<br>gallery 1080×1920 JPEG 1600 KB<br>gallery 1024×768 JPEG 106 KB<br>gallery 10240×5120 JPEG 26768 KB | 10/10 |
| 5 | Mûrier Restaurant lounge<br>`b86f3379-7db4-4699-a08f-3731fc0f5572` | nightlife | 2.93 | cover 6720×4480 JPEG 7199 KB<br>gallery 3060×4080 JPEG 1062 KB<br>gallery 720×1280 JPEG 935 KB<br>gallery 3024×3024 JPEG 1832 KB<br>gallery 6720×4480 JPEG 7465 KB<br>gallery 6720×4480 JPEG 22773 KB | 6/6 |
| 6 | Cafe royal مقهى الملوك<br>`fa54ad08-bd96-4776-a58b-a4f3859bc5e4` | cafe | 0.99 | cover 4000×3000 JPEG 3988 KB<br>gallery 3000×4000 JPEG 3656 KB<br>gallery 3000×4000 JPEG 3718 KB | 3/3 |
| 7 | Cheguevara food<br>`248a5aa6-f7b3-4d8a-83ec-a26c7e8ef179` | restaurant | 3.27 | cover 3024×4032 JPEG 1845 KB<br>gallery 3024×4032 JPEG 3037 KB<br>gallery 1170×2532 PNG 2612 KB<br>gallery 1170×2532 PNG 2468 KB<br>gallery 3024×4032 JPEG 2990 KB | 5/5 |
| 8 | Golden Thé<br>`f02c08de-7a0d-409d-9408-ebb5bb03756a` | nightlife | 1.81 | cover 4160×3120 JPEG 3483 KB<br>gallery 1564×1564 JPEG 1357 KB<br>gallery None×None None 0 KB | 3/3 |
| 9 | Hôtel RALF<br>`66ad6a74-2821-4f1d-85be-5b8187a0a3cd` | hotel | 1.85 | cover 5118×3412 JPEG 9124 KB<br>gallery 4284×5712 JPEG 3617 KB<br>gallery 1440×1920 JPEG 2009 KB<br>gallery 7590×5062 JPEG 16308 KB<br>gallery 480×848 JPEG 176 KB<br>gallery 4080×1836 JPEG 1609 KB<br>gallery 6082×4055 JPEG 17930 KB<br>gallery 4000×2252 JPEG 2862 KB<br>gallery 720×1280 JPEG 448 KB<br>gallery 6080×3040 JPEG 10002 KB | 10/10 |
| 10 | Restaurant El Aqiq<br>`2f80f319-68aa-4383-8a5c-8e511a17dd54` | restaurant | 2.15 | cover 4284×5712 JPEG 1744 KB<br>gallery 3024×4032 JPEG 1492 KB | 2/2 |
| 11 | Restaurant les passionnés<br>`3295d15d-a977-49b3-8573-f9946dc854ac` | restaurant | 1.41 | cover 3072×4096 JPEG 4627 KB | 1/1 |
| 12 | Grillades vieux restaurant<br>`0029e7db-8e7c-48ef-8bbb-cb4a7bca6407` | restaurant | 0.78 | cover 3840×2160 JPEG 2704 KB | 1/1 |
| 13 | LE SǑ RESTAURANT<br>`f6f8cec5-b99c-4494-88c4-052073db72f3` | restaurant | 1.24 | cover 1088×613 JPEG 113 KB | 1/1 |
| 14 | Cafe le panorama<br>`ff9d380a-9ca3-4c4e-827c-9e7983fc32d9` | cafe | 4.24 | cover 3000×4000 JPEG 1530 KB<br>gallery 3000×4000 JPEG 1265 KB | 2/2 |
| 15 | Alger center<br>`966654ab-fb22-4ee3-82f1-c488a6f973e6` | hotel | 0.01 | cover 4000×3000 JPEG 4271 KB | 1/1 |
| 16 | Bon Appétit Restaurant بون ابيتي<br>`a9188d67-b802-451d-8f6a-8ffa85910f46` | restaurant | 2.2 | cover 3456×3456 JPEG 2146 KB<br>gallery 3024×4032 JPEG 1738 KB<br>gallery 452×565 JPEG 62 KB<br>gallery 3000×4000 JPEG 3686 KB<br>gallery 658×466 JPEG 31 KB | 5/5 |
| 17 | Stade AC BELOUIZDAD<br>`90489f58-84a8-463e-a6fd-ecf51f64664f` | sports | 1.1 | cover 4032×2268 JPEG 6464 KB | 1/1 |
| 18 | Studio's Megastore<br>`4c0685a2-1cac-49db-9d6b-316b2f2c4d6b` | shopping | 2.34 | cover 1499×954 JPEG 900 KB<br>gallery 1920×1080 JPEG 788 KB<br>gallery 1080×1920 JPEG 1240 KB | 3/3 |
| 19 | Algeria Tours 16<br>`7f2dbb81-982c-400a-bd34-5f4cf9d5b37a` | tourism | 0.02 | cover 3024×4032 JPEG 2040 KB | 1/1 |
| 20 | Salle de Gymnastique El Mouradia RASSEMBLEMENT DES SPORTS EL MOURADIA<br>`ede7f636-8f05-4210-a37f-3ef721cf6c9e` | wellness | 1.49 | cover 4032×3024 JPEG 1637 KB | 1/1 |
| 21 | Idlès Art Gallery<br>`97363069-de7d-4574-a7c2-bc5f96a0b051` | culture | 1.69 | cover 1050×600 PNG 17 KB | 1/1 |
| 22 | Café Le Boulevard (Chez Max)<br>`7105ecec-f478-48ba-a579-08a425238914` | cafe | 0.79 | cover 2048×1536 JPEG 217 KB | 1/1 |
| 23 | Mohammadia rue de Djurdjura Public Garden<br>`e49724bf-5235-40ee-85c3-b5a7761f7cff` | outdoor | 7.14 | cover 4160×3120 JPEG 3972 KB<br>gallery 4160×3120 JPEG 3865 KB<br>gallery 4160×3120 JPEG 3560 KB | 3/3 |
| 24 | Hôtel Saint Eugène<br>`d0c2c70c-0bd5-4bb5-bfd3-9ace7daf8007` | hotel | 4.88 | cover 4267×6401 JPEG 6456 KB<br>gallery 7413×4942 JPEG 10181 KB<br>gallery 720×1280 JPEG 667 KB<br>gallery 1080×1920 JPEG 2015 KB<br>gallery 1080×1152 JPEG 140 KB<br>gallery 4284×5712 JPEG 2590 KB<br>gallery 3024×4032 JPEG 1911 KB<br>gallery 7008×4672 JPEG 7684 KB | 8/8 |
| 25 | Mc Omar restaurant<br>`a5686ca8-9cac-4109-8383-50d13cdfe0a9` | restaurant | 0.17 | cover 1125×844 JPEG 104 KB | 1/1 |
| 26 | L'escape room<br>`6d22615c-47d6-406b-a9dd-332046548b88` | entertainment | 2.11 | cover 3024×4032 JPEG 2865 KB | 1/1 |
| 27 | Casbah Museum<br>`39c96f0a-f80d-46ca-bc9d-532517537c5b` | culture | 3.17 | cover 591×1280 JPEG 79 KB | 1/1 |
| 28 | Escape rooms - Break the Code<br>`04aae6ff-d58b-442e-87c5-94edddc07b1f` | entertainment | 7.13 | cover 3000×4000 JPEG 1260 KB | 1/1 |
| 29 | Place des martyrs<br>`fa524160-686d-4d2f-a9be-e647c5a5c6d7` | outdoor | 20.97 | cover 3024×4032 JPEG 2552 KB | 1/1 |
| 30 | Gallery art elmahroussa<br>`2e44a9ea-968e-4b9b-8719-74eebbaa4698` | shopping | 5.76 | cover 1920×1080 JPEG 516 KB | 1/1 |
| 31 | Reform Studio<br>`78c6d970-ea06-4f6c-ac27-24c67d551c78` | sports | 2.15 | cover 3024×4032 JPEG 1354 KB | 1/1 |
| 32 | Giant flag of Algeria<br>`4026ed89-900a-4e95-b39a-cbd9280ca44d` | tourism | 2.67 | cover 3000×4000 JPEG 850 KB | 1/1 |
| 33 | LKL GYM<br>`13cb524c-2fad-4e51-aa59-41b78cb16343` | wellness | 6.73 | cover 1020×765 JPEG 103 KB | 1/1 |
| 34 | Cafétéria Le Bayard<br>`d4282e75-7809-4395-b25a-a84177901af5` | cafe | 2.21 | cover 1242×2208 JPEG 143 KB<br>gallery 3024×4032 JPEG 1574 KB<br>gallery 480×848 JPEG 316 KB<br>gallery 2448×3264 JPEG 1103 KB | 4/4 |
| 35 | Jidar Gallery<br>`23908a27-3f31-4977-b8c9-0e798f91d5ad` | culture | 1.52 | cover 3024×4032 JPEG 1071 KB | 1/1 |
| 36 | BENKO GAMES<br>`8d95992a-5a4c-4283-acc2-e5f1b7d5e6a8` | entertainment | 7.94 | cover 1129×1720 JPEG 2991 KB | 1/1 |
| 37 | Delybrahim chambre<br>`a3cb861c-c3ff-4643-8e3b-7e89a1ee61e1` | hotel | 6.51 | cover 3024×4032 JPEG 1583 KB | 1/1 |
| 38 | Érudit Connect lounge<br>`faf94bbc-25b3-466b-87df-a40884b6c2fa` | nightlife | 1.97 | cover 576×1024 JPEG 314 KB | 1/1 |
| 39 | Entrée Principale<br>`35a43eaa-1613-43b9-a94e-332ac554acc7` | outdoor | 10.82 | cover 3465×2804 JPEG 1374 KB | 1/1 |
| 40 | مطعم الرحمة restaurant elrahma<br>`df41c66f-3339-4f7f-be64-2dc56cd64c57` | restaurant | 4.08 | cover 3024×4032 JPEG 1842 KB | 1/1 |
| 41 | Galerie d’Art Guessoum<br>`9d17bfdb-3a74-45da-8f00-f5adb0c1e955` | shopping | 1.8 | cover 4624×2136 JPEG 5570 KB | 1/1 |
| 42 | Body zone gym<br>`32888f9b-3aa1-4b64-b8d9-d796a0fd2268` | sports | 4.64 | cover 3000×4000 JPEG 8561 KB | 1/1 |
| 43 | Guide Casbah_houmti<br>`f6ae50cd-bc9b-4887-a9fe-c47026f067cd` | tourism | 3.53 | cover 4080×3072 JPEG 2866 KB | 1/1 |
| 44 | Muscle House Dz<br>`d8f5837a-18eb-4835-9bad-91174f111e40` | wellness | 8.26 | cover 4032×3024 JPEG 3254 KB | 1/1 |
| 45 | Tea Omar Cristiano<br>`2aa2c3e2-c5b6-4b76-9a50-9c2222fb0b48` | cafe | 1.81 | cover 3024×4032 JPEG 1787 KB | 1/1 |
| 46 | الحديقة الخارجية لبيت الداي<br>`1ce7e5ff-239d-4935-b003-416695218d84` | culture | 3.02 | cover 720×590 JPEG 150 KB | 1/1 |
| 47 | L’escape room - The Zone<br>`47826445-b135-46c1-aeec-37cb97766d0b` | entertainment | 16.17 | cover 4032×3024 JPEG 1535 KB | 1/1 |
| 48 | Hôtel La Casbah d'Alger<br>`31e82ab5-492c-4f03-a358-476d9f53cbda` | hotel | 3.48 | cover 3024×4032 JPEG 2769 KB | 1/1 |
| 49 | RMK FITNESS GYM<br>`7d041095-b5f4-40b2-82d3-7c4360692a06` | nightlife | 4.23 | cover 2048×1536 JPEG 249 KB | 1/1 |
| 50 | Square - حديقة سكوار Garden<br>`82188ffd-7aba-4571-8ebb-a65b3b02e252` | outdoor | 13.99 | cover 3024×4032 JPEG 4634 KB | 1/1 |
