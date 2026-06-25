const express = require('express');
const Parser = require('rss-parser');
const cron = require('node-cron');
const cors = require('cors');
const path = require('path');

const app = express();
const parser = new Parser({
  timeout: 10000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (compatible; NewsBot/1.0)',
  },
  customFields: {
    item: ['description', 'content:encoded', 'summary'],
  },
});

app.use(cors());
app.use(express.static(path.join(__dirname, 'public')));

// 한국 에너지/전력 언론 RSS 소스
const RSS_SOURCES = [
  {
    name: '전기신문',
    url: 'http://www.electimes.com/rss/allArticle.xml',
    logo: '⚡',
  },
  {
    name: '에너지데일리',
    url: 'http://www.energydaily.co.kr/rss/allArticle.xml',
    logo: '🔋',
  },
  {
    name: '투데이에너지',
    url: 'http://www.todayenergy.kr/rss/allArticle.xml',
    logo: '📰',
  },
  {
    name: '에너지경제신문',
    url: 'https://www.ekn.kr/rss/S1N1.xml',
    logo: '💡',
  },
  {
    name: '한국에너지신문',
    url: 'http://www.koenergy.co.kr/rss/allArticle.xml',
    logo: '🌿',
  },
  {
    name: '이투뉴스',
    url: 'http://www.e2news.com/rss/allArticle.xml',
    logo: '🔌',
  },
];

// 전력시장 관련 키워드 (가중치 포함)
const KEYWORDS = [
  { word: '전력시장', score: 10 },
  { word: '전력거래소', score: 10 },
  { word: '계통한계가격', score: 9 },
  { word: 'SMP', score: 9 },
  { word: '전력거래', score: 8 },
  { word: '전력수급', score: 8 },
  { word: '전력계통', score: 7 },
  { word: '도매전력', score: 7 },
  { word: '전력도매', score: 7 },
  { word: '용량요금', score: 7 },
  { word: '전력구매계약', score: 7 },
  { word: 'PPA', score: 6 },
  { word: '재생에너지 시장', score: 6 },
  { word: 'REC', score: 6 },
  { word: '재생에너지공급의무화', score: 6 },
  { word: 'RPS', score: 6 },
  { word: '전력요금', score: 5 },
  { word: '전기요금', score: 5 },
  { word: '발전원가', score: 5 },
  { word: '한전', score: 4 },
  { word: '한국전력', score: 4 },
  { word: '신재생에너지', score: 3 },
  { word: '태양광', score: 2 },
  { word: '풍력', score: 2 },
  { word: '원전', score: 2 },
  { word: '발전소', score: 1 },
  { word: '에너지', score: 1 },
];

function scoreArticle(title, description) {
  const text = (title + ' ' + (description || '')).toLowerCase();
  let score = 0;
  const matched = [];

  for (const kw of KEYWORDS) {
    if (text.includes(kw.word.toLowerCase())) {
      score += kw.score;
      matched.push(kw.word);
    }
  }

  return { score, matched };
}

function cleanDescription(html) {
  if (!html) return '';
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .substring(0, 200);
}

// 캐시
let cache = {
  articles: [],
  updatedAt: null,
};

async function fetchFeed(source) {
  try {
    const feed = await parser.parseURL(source.url);
    return feed.items.map((item) => ({
      title: item.title || '',
      link: item.link || item.guid || '',
      description: cleanDescription(
        item['content:encoded'] || item.content || item.description || item.summary || ''
      ),
      pubDate: item.pubDate || item.isoDate || '',
      source: source.name,
      logo: source.logo,
    }));
  } catch (err) {
    console.warn(`[${source.name}] RSS 수집 실패:`, err.message);
    return [];
  }
}

async function refreshNews() {
  console.log(`[${new Date().toLocaleString('ko-KR')}] 뉴스 수집 시작...`);

  const results = await Promise.allSettled(RSS_SOURCES.map(fetchFeed));

  const allArticles = results
    .filter((r) => r.status === 'fulfilled')
    .flatMap((r) => r.value);

  const scored = allArticles
    .map((article) => {
      const { score, matched } = scoreArticle(article.title, article.description);
      return { ...article, score, matched };
    })
    .filter((a) => a.score > 0)
    .sort((a, b) => {
      // 점수 우선, 동점이면 최신순
      if (b.score !== a.score) return b.score - a.score;
      return new Date(b.pubDate) - new Date(a.pubDate);
    });

  // 중복 링크 제거
  const seen = new Set();
  const unique = scored.filter((a) => {
    if (seen.has(a.link)) return false;
    seen.add(a.link);
    return true;
  });

  cache.articles = unique.slice(0, 20); // 상위 20개 캐시
  cache.updatedAt = new Date().toISOString();

  console.log(`수집 완료: ${unique.length}건 중 상위 20건 캐시 (전체 ${allArticles.length}건)`);
}

// API 엔드포인트
app.get('/api/news', async (req, res) => {
  if (!cache.updatedAt) {
    await refreshNews();
  }
  res.json({
    articles: cache.articles.slice(0, 5),
    updatedAt: cache.updatedAt,
    total: cache.articles.length,
  });
});

app.get('/api/news/refresh', async (req, res) => {
  await refreshNews();
  res.json({
    articles: cache.articles.slice(0, 5),
    updatedAt: cache.updatedAt,
    total: cache.articles.length,
  });
});

// 매일 오전 7시 자동 갱신
cron.schedule('0 7 * * *', refreshNews, { timezone: 'Asia/Seoul' });

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`전력시장 뉴스 서버 시작: http://localhost:${PORT}`);
  // 시작 시 즉시 수집
  refreshNews();
});
