async function loadNews(forceRefresh = false) {
  const list = document.getElementById('news-list');
  const loading = document.getElementById('loading');
  const error = document.getElementById('error');
  const btn = document.getElementById('refresh-btn');

  list.classList.add('hidden');
  error.classList.add('hidden');
  loading.classList.remove('hidden');
  btn.disabled = true;
  btn.classList.add('spinning');

  try {
    const endpoint = forceRefresh ? '/api/news/refresh' : '/api/news';
    const res = await fetch(endpoint);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    renderNews(data.articles);
    updateTimestamp(data.updatedAt);

    loading.classList.add('hidden');
    list.classList.remove('hidden');
  } catch (err) {
    console.error(err);
    loading.classList.add('hidden');
    document.getElementById('error-msg').textContent =
      '뉴스를 불러오지 못했습니다: ' + err.message;
    error.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.classList.remove('spinning');
  }
}

function renderNews(articles) {
  const list = document.getElementById('news-list');
  list.innerHTML = '';

  if (!articles || articles.length === 0) {
    list.innerHTML =
      '<li style="text-align:center;padding:40px;color:#64748b">수집된 전력시장 기사가 없습니다.</li>';
    return;
  }

  articles.forEach((article, i) => {
    const li = document.createElement('li');
    li.className = 'news-item';

    const pubDate = formatDate(article.pubDate);
    const keywords = (article.matched || []).slice(0, 4);

    li.innerHTML = `
      <a href="${escHtml(article.link)}" target="_blank" rel="noopener" class="news-link">
        <div class="news-header">
          <div class="rank rank-${i + 1}">${i + 1}</div>
          <div class="news-body">
            <div class="news-title">${escHtml(article.title)}</div>
            ${article.description ? `<div class="news-desc">${escHtml(article.description)}</div>` : ''}
            <div class="news-meta">
              <span class="source-badge">${escHtml(article.logo)} ${escHtml(article.source)}</span>
              ${pubDate ? `<span class="pub-date">${pubDate}</span>` : ''}
            </div>
            ${
              keywords.length
                ? `<div class="keywords">${keywords
                    .map((k) => `<span class="keyword-tag">${escHtml(k)}</span>`)
                    .join('')}</div>`
                : ''
            }
          </div>
        </div>
      </a>`;

    list.appendChild(li);
  });
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    const now = new Date();
    const diff = Math.floor((now - d) / 60000); // 분

    if (diff < 60) return `${diff}분 전`;
    if (diff < 1440) return `${Math.floor(diff / 60)}시간 전`;
    return d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
  } catch {
    return '';
  }
}

function updateTimestamp(iso) {
  const el = document.getElementById('updated-at');
  if (!iso) return;
  const d = new Date(iso);
  el.textContent = `최종 수집: ${d.toLocaleString('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

function escHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// 페이지 로드 시 뉴스 불러오기
loadNews(false);
