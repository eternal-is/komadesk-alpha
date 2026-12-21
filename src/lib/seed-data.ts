import type { SourceId } from "./types";

/**
 * Seed catalog. NOTE: this feeds the *browse/discover* catalog only.
 * The Library is strictly user-curated — nothing here is ever auto-saved,
 * and no chapters are pre-marked as read.
 */
export interface SeedMangaDef {
  sourceId: SourceId;
  externalSlug: string;
  sourceUrl: string;
  title: string;
  altTitles: string;
  author: string;
  artist: string;
  description: string;
  coverUrl: string;
  fallbackCover: string;
  status: string;
  format: string;
  genres: string[];
  rating: number;
  year: number;
  latestChapterText: string;
  latestChapterNum: number;
  isShowcase: boolean;
  chapters: Array<{
    externalId: string;
    sourceUrl: string;
    chapterNumber: number;
    chapterLabel: string;
    title: string;
    scanlator: string;
    publishedText: string;
    daysAgo: number;
    pages?: string[];
  }>;
}

export const SHOWCASE_INK_PAGES = [
  "/images/manga-page-01.png",
  "/images/manga-page-02.png",
  "/images/manga-page-03.png",
  "/images/manga-page-04.png",
  "/images/manga-page-01.png",
  "/images/manga-page-03.png",
  "/images/manga-page-02.png",
  "/images/manga-page-04.png",
];

function buildShowcaseChapters(
  baseUrl: string,
  slug: string,
  count: number,
  titles: string[],
  scanlator: string
) {
  const result = [];
  for (let i = count; i >= 1; i--) {
    const num = i;
    const chTitle = titles[(i - 1) % titles.length];
    const daysAgo = (count - i) * 4 + 1;
    const publishedText =
      daysAgo === 1
        ? "Today"
        : daysAgo < 7
          ? `${daysAgo}d ago`
          : daysAgo < 30
            ? `${Math.floor(daysAgo / 7)}w ago`
            : `${Math.floor(daysAgo / 30)}mo ago`;
    const offset = (i - 1) % 4;
    const pages = [
      SHOWCASE_INK_PAGES[offset],
      SHOWCASE_INK_PAGES[(offset + 1) % 4],
      SHOWCASE_INK_PAGES[(offset + 2) % 4],
      SHOWCASE_INK_PAGES[(offset + 3) % 4],
      "/images/manga-page-02.png",
      "/images/manga-page-03.png",
    ];
    result.push({
      externalId: `chapter-${num}`,
      sourceUrl: `${baseUrl}/chapter/${slug}/chapter-${num}`,
      chapterNumber: num,
      chapterLabel: `Ch. ${num}`,
      title: chTitle,
      scanlator,
      publishedText,
      daysAgo,
      pages,
    });
  }
  return result;
}

export const SEED_SOURCES = [
  {
    id: "mangahub",
    name: "MangaHub",
    displayAlias: "mangahub.io",
    badgeCode: "MH",
    accentColor: "#FF5722",
    baseUrl: "https://mangahub.io",
    apiUrl: "https://api.mghcdn.com/graphql",
    refererUrl: "https://mangahub.io/",
    description:
      "MangaHub GraphQL & web connector. Add an optional x-mhub-access token in Sources to query live GraphQL past Cloudflare, or browse the indexed catalog instantly.",
    enabled: true,
    status: "cached",
    statusNote: "Indexed catalog ready (Cloudflare active on live edge)",
    lastLatencyMs: 142,
  },
  {
    id: "mangageko",
    name: "MangaGeko",
    displayAlias: "mgeko.cc",
    badgeCode: "MG",
    accentColor: "#22C55E",
    baseUrl: "https://www.mgeko.cc",
    apiUrl: null,
    refererUrl: "https://www.mgeko.cc/",
    description:
      "Direct live HTML & CDN proxy connector for MangaGeko (mgeko.cc). Supports instant search, full chapter lists, and high-res webtoon vertical strip images.",
    enabled: true,
    status: "online",
    statusNote: "Direct live scrape verified",
    lastLatencyMs: 185,
  },
  {
    id: "mangakatana",
    name: "MangaKatana",
    displayAlias: "mangakatana.com",
    badgeCode: "MK",
    accentColor: "#38BDF8",
    baseUrl: "https://mangakatana.com",
    apiUrl: null,
    refererUrl: "https://mangakatana.com/",
    description:
      "Direct live connector for MangaKatana / MangaKakatana (mangakatana.com). Extracts full tokenized chapter page arrays with automatic Referer and MIME-type proxying.",
    enabled: true,
    status: "online",
    statusNote: "Direct live scrape verified",
    lastLatencyMs: 164,
  },
];

export const SEED_MANGA: SeedMangaDef[] = [
  // ========== MANGAHUB INDEXED CATALOG (offline-ready archive + built-in ink pages) ==========
  {
    sourceId: "mangahub",
    externalSlug: "kurogane-rain-protocol",
    sourceUrl: "https://mangahub.io/manga/kurogane-rain-protocol",
    title: "Kurogane: Rain Protocol",
    altTitles: "黒鉄の雨プロトコル ; Iron Rain Blade",
    author: "Renji Takahashi",
    artist: "Renji Takahashi",
    description:
      "In the drowned wards of Neo-Edo 2094, rogue shrine courier Kenji Kurogane carries the last vermilion-forged blade capable of severing neural contracts. Hunted by three syndicate enforcers across perpetual monsoon skies, every unsheathing costs a year of memory.",
    coverUrl: "/images/cover-kurogane.png",
    fallbackCover: "/images/cover-kurogane.png",
    status: "Ongoing",
    format: "Manga",
    genres: ["Seinen", "Action", "Cyberpunk", "Samurai", "Thriller"],
    rating: 4.9,
    year: 2025,
    latestChapterText: "Ch. 18",
    latestChapterNum: 18,
    isShowcase: true,
    chapters: buildShowcaseChapters(
      "https://mangahub.io",
      "kurogane-rain-protocol",
      18,
      [
        "Lanterns Under Ward Nine",
        "Echoes on Wet Slate",
        "The Neural Seal",
        "Vermilion Edge",
        "Bridge of Three Shadows",
        "Split Raindrop",
        "Ash in the Shrine",
        "Contract 04: Night Courier",
        "Silent Torii",
        "Steel Against Static",
        "Red Tide Rooftops",
        "Memory Debt",
        "Broken Scabbard",
        "Monsoon Duel (Part 1)",
        "Monsoon Duel (Part 2)",
        "Full Moon Reckoning",
        "The Seventh Smith",
        "Dawn Over the Spires",
      ],
      "KomaHub Scans"
    ),
  },
  {
    sourceId: "mangahub",
    externalSlug: "abyss-gate-sovereign",
    sourceUrl: "https://mangahub.io/manga/abyss-gate-sovereign",
    title: "Abyss Gate Sovereign",
    altTitles: "심연의 문 군주 ; Sovereign of the Cerulean Rift",
    author: "Han Seojun",
    artist: "Studio Noctis",
    description:
      "Ten years after fractured cerulean gates shattered Seoul's skyline, F-rank cartographer Jin-Woo Baek falls into an unmapped ruin beneath the Han River. Awakening with the sight to read dying dimensions, he charts the forbidden ascent alone.",
    coverUrl: "/images/cover-abyss.png",
    fallbackCover: "/images/cover-abyss.png",
    status: "Ongoing",
    format: "Manhwa",
    genres: ["Action", "Fantasy", "Adventure", "Supernatural"],
    rating: 4.8,
    year: 2025,
    latestChapterText: "Ch. 14",
    latestChapterNum: 14,
    isShowcase: true,
    chapters: buildShowcaseChapters(
      "https://mangahub.io",
      "abyss-gate-sovereign",
      14,
      [
        "Uncharted Fracture",
        "Marble Pillars of Zero",
        "The Cartographer's Compass",
        "Cerulean Ember",
        "Shadow Wisps of Floor 3",
        "First Sovereign Echo",
        "Guild Audit",
        "Gate Collapse",
        "Borrowed Dominion",
        "Riftwalker's Trial",
        "Ashen Citadel",
        "Oath of the Hollow King",
        "Twin Portals",
        "The Sleeping Warden",
      ],
      "MangaHub Archive"
    ),
  },
  {
    sourceId: "mangahub",
    externalSlug: "vermilion-forge-chronicles",
    sourceUrl: "https://mangahub.io/manga/vermilion-forge-chronicles",
    title: "The Vermilion Forge",
    altTitles: "朱の鍛冶場 ; Autumn Blade Smith",
    author: "Aoi Mizuhara",
    artist: "Aoi Mizuhara",
    description:
      "Exiled from the imperial capital, master swordsmith Kazuha sets up an open-air forge inside a maple valley. Warriors, ghosts, and disgraced generals climb the mountain seeking blades forged from iron sand and unspoken regret.",
    coverUrl: "/images/cover-vermilion.png",
    fallbackCover: "/images/cover-vermilion.png",
    status: "Ongoing",
    format: "Manga",
    genres: ["Historical", "Drama", "Seinen", "Fantasy"],
    rating: 4.9,
    year: 2024,
    latestChapterText: "Ch. 12",
    latestChapterNum: 12,
    isShowcase: true,
    chapters: buildShowcaseChapters(
      "https://mangahub.io",
      "vermilion-forge-chronicles",
      12,
      [
        "First Maple Spark",
        "The General's Chipped Wakizashi",
        "Iron Sand of the Riverbed",
        "Bellows at Dusk",
        "Crimson Quench",
        "A Blade Without an Owner",
        "Ghost of the Northern Gate",
        "Autumn Furnace",
        "Folded Seven Times",
        "Winter Envoy",
        "Ember and Snow",
        "The Imperial Commission",
      ],
      "MangaHub Archive"
    ),
  },
  {
    sourceId: "mangahub",
    externalSlug: "starlight-terminus",
    sourceUrl: "https://mangahub.io/manga/starlight-terminus",
    title: "Starlight Terminus",
    altTitles: "星光の終着駅 ; Midnight Ocean Express",
    author: "Haruka Fujimoto",
    artist: "Haruka Fujimoto",
    description:
      "Once every eclipse, an elevated brass railway stretches across the flooded midnight ocean toward a ringed horizon. Young astronomer Sera boards the final carriage with twelve glass lanterns to recover her sister's lost star chart.",
    coverUrl: "/images/cover-starlight.png",
    fallbackCover: "/images/cover-starlight.png",
    status: "Completed",
    format: "Manga",
    genres: ["Sci-Fi", "Adventure", "Mystery", "Slice of Life"],
    rating: 4.85,
    year: 2024,
    latestChapterText: "Ch. 10",
    latestChapterNum: 10,
    isShowcase: true,
    chapters: buildShowcaseChapters(
      "https://mangahub.io",
      "starlight-terminus",
      10,
      [
        "Platform Nine at Low Tide",
        "Ticket Punched in Silver",
        "The Lantern Keeper",
        "Reflections of Saturn",
        "Submerged Observatory",
        "Static on the Telegraph",
        "Aurora Dining Car",
        "The Missing Constellation",
        "Final Whistle",
        "Epilogue: Morning Pier",
      ],
      "KomaHub Scans"
    ),
  },
  {
    sourceId: "mangahub",
    externalSlug: "ashen-vanguard-courier",
    sourceUrl: "https://mangahub.io/manga/ashen-vanguard-courier",
    title: "Ashen Vanguard",
    altTitles: "灰の鉄騎士 ; Relics of the White Valley",
    author: "Daichi Morita",
    artist: "Daichi Morita",
    description:
      "Centuries after the machine crusade froze into silence, a red-scarfed mountain courier reactivates a kneeling iron colossus by delivering an undelivered peace letter sealed three hundred winters ago.",
    coverUrl: "/images/cover-ashen.png",
    fallbackCover: "/images/cover-ashen.png",
    status: "Ongoing",
    format: "Manga",
    genres: ["Mecha", "Sci-Fi", "Drama", "Seinen"],
    rating: 4.75,
    year: 2025,
    latestChapterText: "Ch. 9",
    latestChapterNum: 9,
    isShowcase: true,
    chapters: buildShowcaseChapters(
      "https://mangahub.io",
      "ashen-vanguard-courier",
      9,
      [
        "Postmark 1794",
        "Amber Visor",
        "Footprints in Permafrost",
        "The Rusted Vow",
        "Avalanche Pass",
        "Steam and Oil",
        "Listening Post Four",
        "Old Orders",
        "Iron Kneeling",
      ],
      "MangaHub Archive"
    ),
  },
  {
    sourceId: "mangahub",
    externalSlug: "jade-lotus-ascension",
    sourceUrl: "https://mangahub.io/manga/jade-lotus-ascension",
    title: "Jade Lotus Sword Sect",
    altTitles: "청련검종 ; Cloud Peak Murim",
    author: "Kang Minho",
    artist: "Cloud Ink Studio",
    description:
      "After eighty years tending the bamboo courtyard as an outer-gate sweeper, fallen elder Baek Woon opens his meridian gates one final time when the Nine Blood Banners encircle Mount Qing.",
    coverUrl: "/images/cover-lotus.png",
    fallbackCover: "/images/cover-lotus.png",
    status: "Ongoing",
    format: "Manhwa",
    genres: ["Martial Arts", "Action", "Adventure", "Fantasy"],
    rating: 4.8,
    year: 2025,
    latestChapterText: "Ch. 11",
    latestChapterNum: 11,
    isShowcase: true,
    chapters: buildShowcaseChapters(
      "https://mangahub.io",
      "jade-lotus-ascension",
      11,
      [
        "Sweeping the White Clouds",
        "Bamboo Leaf Edge",
        "Arrival of the Blood Banner",
        "Third Form: Drifting Petal",
        "Tea Before the Duel",
        "Shattered Meridian",
        "Echoes of the Elder",
        "Jade Mist Canyon",
        "Nine Swords of Mount Qing",
        "Heavenly Step",
        "Lotus Blooming at Dawn",
      ],
      "MangaHub Archive"
    ),
  },

  // ========== MANGAGEKO REAL LIVE SLUGS (www.mgeko.cc) ==========
  {
    sourceId: "mangageko",
    externalSlug: "magic-emperor-mg1",
    sourceUrl: "https://www.mgeko.cc/manga/magic-emperor-mg1/",
    title: "Magic Emperor",
    altTitles: "Demonic Emperor ; The Steward Demonic Emperor ; Mo Huang Da Guan Jia",
    author: "Nightingale (Original) + No Two Comics",
    artist: "No Two Comics",
    description:
      "Zhuo Yifan, once the feared Magic Emperor possessing the ancient Book of Nine Secrets, is betrayed and slain by the seven emperors. Reborn into the body of a humble family servant named Zhuo Fan, he plots his ruthless rise back to the summit.",
    coverUrl: "https://imgsrv5.com/avatar/288x412/media/manga_covers/magic-emperor-mg1.webp",
    fallbackCover: "/images/cover-lotus.png",
    status: "Ongoing",
    format: "Manhua",
    genres: ["Action", "Adventure", "Fantasy", "Martial Arts"],
    rating: 4.8,
    year: 2019,
    latestChapterText: "Ch. 945",
    latestChapterNum: 945,
    isShowcase: false,
    chapters: [
      {
        externalId: "magic-emperor-mg1-chapter-945-eng-li",
        sourceUrl: "https://www.mgeko.cc/reader/en/magic-emperor-mg1-chapter-945-eng-li/",
        chapterNumber: 945,
        chapterLabel: "Ch. 945",
        title: "Chapter 945",
        scanlator: "MangaGeko",
        publishedText: "Today",
        daysAgo: 0,
      },
      {
        externalId: "magic-emperor-mg1-chapter-944-eng-li",
        sourceUrl: "https://www.mgeko.cc/reader/en/magic-emperor-mg1-chapter-944-eng-li/",
        chapterNumber: 944,
        chapterLabel: "Ch. 944",
        title: "Chapter 944",
        scanlator: "MangaGeko",
        publishedText: "1d ago",
        daysAgo: 1,
      },
      {
        externalId: "magic-emperor-mg1-chapter-943-eng-li",
        sourceUrl: "https://www.mgeko.cc/reader/en/magic-emperor-mg1-chapter-943-eng-li/",
        chapterNumber: 943,
        chapterLabel: "Ch. 943",
        title: "Chapter 943",
        scanlator: "MangaGeko",
        publishedText: "3d ago",
        daysAgo: 3,
      },
      {
        externalId: "magic-emperor-mg1-chapter-942-eng-li",
        sourceUrl: "https://www.mgeko.cc/reader/en/magic-emperor-mg1-chapter-942-eng-li/",
        chapterNumber: 942,
        chapterLabel: "Ch. 942",
        title: "Chapter 942",
        scanlator: "MangaGeko",
        publishedText: "5d ago",
        daysAgo: 5,
      },
    ],
  },
  {
    sourceId: "mangageko",
    externalSlug: "healing-life-through-camping-in-another-world",
    sourceUrl: "https://www.mgeko.cc/manga/healing-life-through-camping-in-another-world/",
    title: "Healing Life Through Camping in Another World",
    altTitles: "이세계 캠핑으로 힐링 라이프",
    author: "GomGuk",
    artist: "Studio M",
    description:
      "After losing his sense of taste and quitting his career as a star chef, Kang Hyun returns to his grandfather's quiet countryside house — only to discover a hidden doorway to a lush fantasy wilderness ideal for cast-iron cooking and peaceful camping.",
    coverUrl:
      "https://imgsrv5.com/avatar/288x412/media/manga_covers/healing-life-through-camping-in-another-world.webp",
    fallbackCover: "/images/cover-starlight.png",
    status: "Ongoing",
    format: "Manhwa",
    genres: ["Slice of Life", "Fantasy", "Cooking", "Adventure"],
    rating: 4.5,
    year: 2024,
    latestChapterText: "Ch. 124",
    latestChapterNum: 124,
    isShowcase: false,
    chapters: [
      {
        externalId: "healing-life-through-camping-in-another-world-chapter-124-eng-li",
        sourceUrl:
          "https://www.mgeko.cc/reader/en/healing-life-through-camping-in-another-world-chapter-124-eng-li/",
        chapterNumber: 124,
        chapterLabel: "Ch. 124",
        title: "Chapter 124",
        scanlator: "MangaGeko",
        publishedText: "Today",
        daysAgo: 0,
      },
    ],
  },
  {
    sourceId: "mangageko",
    externalSlug: "sl-ragnorak-x1",
    sourceUrl: "https://www.mgeko.cc/manga/sl-ragnorak-x1/",
    title: "Solo Leveling: Ragnarok",
    altTitles: "나 혼자만 레벨업: 라그나로크",
    author: "Daul",
    artist: "REDICE Studio",
    description:
      "The existence of Earth faces a new cosmic threat as Outer Gods shatter the dimensional veil. Sung Suho, son of the Shadow Monarch, awakens his sealed heritage to inherit the throne of shadows.",
    coverUrl: "https://imgsrv5.com/avatar/288x412/media/manga_covers/sl-ragnorak-x1.webp",
    fallbackCover: "/images/cover-abyss.png",
    status: "Ongoing",
    format: "Manhwa",
    genres: ["Action", "Fantasy", "Adventure", "Shounen"],
    rating: 4.9,
    year: 2024,
    latestChapterText: "Live Sync",
    latestChapterNum: 48,
    isShowcase: false,
    chapters: [],
  },

  // ========== MANGAKATANA REAL LIVE SLUGS (mangakatana.com) ==========
  {
    sourceId: "mangakatana",
    externalSlug: "the-witch-and-the-mercenary.27439",
    sourceUrl: "https://mangakatana.com/manga/the-witch-and-the-mercenary.27439",
    title: "The Witch and the Mercenary",
    altTitles: "Majo to Youhei ; 魔女と傭兵",
    author: "Kaeru Chouhoukikan",
    artist: "Miyagi Makoto",
    description:
      "When the era of witch hunts draws to a close, veteran mercenary Zig accepts a final contract — not to slay the feared witch Shasha, but to escort her across the perilous sea to an uncharted continent where magic still breathes.",
    coverUrl: "https://mangakatana.com/imgs/cover/09c/26/7f26f.jpg",
    fallbackCover: "/images/cover-vermilion.png",
    status: "Ongoing",
    format: "Manga",
    genres: ["Action", "Adventure", "Fantasy", "Seinen"],
    rating: 4.85,
    year: 2024,
    latestChapterText: "Ch. 30",
    latestChapterNum: 30,
    isShowcase: false,
    chapters: [
      {
        externalId: "c1",
        sourceUrl: "https://mangakatana.com/manga/the-witch-and-the-mercenary.27439/c1",
        chapterNumber: 1,
        chapterLabel: "Ch. 1",
        title: "Chapter 1",
        scanlator: "MangaKatana",
        publishedText: "Synced on open",
        daysAgo: 2,
      },
    ],
  },
  {
    sourceId: "mangakatana",
    externalSlug: "alya-sometimes-hides-her-feelings-in-russian.26566",
    sourceUrl: "https://mangakatana.com/manga/alya-sometimes-hides-her-feelings-in-russian.26566",
    title: "Alya Sometimes Hides Her Feelings in Russian",
    altTitles: "Tokidoki Bosotto Russia-go de Dereru Tonari no Alya-san ; Roshidere",
    author: "Sunsunsun",
    artist: "Tenamachi Saho",
    description:
      "Alisa Mikhailovna Kujou, the poised silver-haired honor student sitting beside Masachika Kuze, frequently mutters sweet teasing remarks under her breath in Russian — completely unaware that Kuze understands every single word fluently.",
    coverUrl: "/images/cover-starlight.png",
    fallbackCover: "/images/cover-starlight.png",
    status: "Ongoing",
    format: "Manga",
    genres: ["Comedy", "Romance", "School Life", "Slice of Life"],
    rating: 4.7,
    year: 2022,
    latestChapterText: "Ch. 62",
    latestChapterNum: 62,
    isShowcase: false,
    chapters: [
      {
        externalId: "c1",
        sourceUrl:
          "https://mangakatana.com/manga/alya-sometimes-hides-her-feelings-in-russian.26566/c1",
        chapterNumber: 1,
        chapterLabel: "Ch. 1",
        title: "Chapter 1",
        scanlator: "MangaKatana",
        publishedText: "Synced on open",
        daysAgo: 4,
      },
    ],
  },
  {
    sourceId: "mangakatana",
    externalSlug: "amateur-vigilante.27524",
    sourceUrl: "https://mangakatana.com/manga/amateur-vigilante.27524",
    title: "Amateur Vigilante",
    altTitles: "Shirouto Jikeidan",
    author: "Asada Yuuki",
    artist: "Naito Tetsuya",
    description:
      "An unassuming thirty-nine-year-old night worker pushed to the edge discovers an uncanny gift for guerrilla tactics while confronting an entrenched neighborhood syndicate in modern Tokyo.",
    coverUrl: "/images/cover-ashen.png",
    fallbackCover: "/images/cover-ashen.png",
    status: "Ongoing",
    format: "Manga",
    genres: ["Action", "Drama", "Seinen", "Thriller"],
    rating: 4.65,
    year: 2024,
    latestChapterText: "Live Sync",
    latestChapterNum: 24,
    isShowcase: false,
    chapters: [
      {
        externalId: "c1",
        sourceUrl: "https://mangakatana.com/manga/amateur-vigilante.27524/c1",
        chapterNumber: 1,
        chapterLabel: "Ch. 1",
        title: "Chapter 1",
        scanlator: "MangaKatana",
        publishedText: "Synced on open",
        daysAgo: 6,
      },
    ],
  },
];
