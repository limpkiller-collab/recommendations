(function () {
  "use strict";

  var summaryEl = document.getElementById("summary");
  var statusEl = document.getElementById("status");
  var emptyEl = document.getElementById("empty");
  var searchEl = document.getElementById("search");
  var sortEl = document.getElementById("sort");
  var tabEls = Array.prototype.slice.call(document.querySelectorAll(".tab"));
  var sections = {
    movie: { section: document.getElementById("section-movie"), grid: document.getElementById("grid-movie") },
    book: { section: document.getElementById("section-book"), grid: document.getElementById("grid-book") }
  };

  var state = { items: [], type: "all", query: "", sort: "latest", loaded: false };

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function normalizeType(raw) {
    var t = String(raw || "").trim().toLowerCase();
    if (t === "movie" || t === "영화" || t === "film") return "movie";
    if (t === "book" || t === "책" || t === "도서") return "book";
    return t;
  }

  function pick(obj, keys) {
    for (var i = 0; i < keys.length; i++) {
      if (obj[keys[i]] !== undefined && obj[keys[i]] !== null && obj[keys[i]] !== "") return obj[keys[i]];
    }
    return "";
  }

  function normalizeItem(raw) {
    return {
      type: normalizeType(pick(raw, ["type", "종류", "구분"])),
      title: String(pick(raw, ["title", "제목"]) || "").trim(),
      creator: String(pick(raw, ["creator", "감독", "저자", "작가"]) || "").trim(),
      rating: String(pick(raw, ["rating", "평점"]) || "").trim(),
      recommendedDate: String(pick(raw, ["recommendedDate", "date", "추천일", "날짜"]) || "").trim(),
      reason: String(pick(raw, ["reason", "추천이유", "이유"]) || "").trim(),
      imageUrl: String(pick(raw, ["imageUrl", "image", "이미지", "포스터", "표지"]) || "").trim(),
      sourceUrl: String(pick(raw, ["sourceUrl", "url", "link", "링크"]) || "").trim()
    };
  }

  // "2026-12-19", "2026/12/19", "2026. 12. 19.", ISO datetime 등 처리
  function parseDate(raw) {
    if (!raw) return null;
    var s = String(raw).trim();
    var m = s.match(/(\d{4})[-/.년]\s*(\d{1,2})[-/.월]\s*(\d{1,2})/);
    if (m) {
      var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      if (!isNaN(d.getTime())) return d;
    }
    var parsed = new Date(s);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  function formatDate(raw) {
    var d = parseDate(raw);
    if (!d) return raw ? raw + " 추천" : "";
    return d.getFullYear() + "년 " + (d.getMonth() + 1) + "월 " + d.getDate() + "일 추천";
  }

  function dateTime(item) {
    var d = parseDate(item.recommendedDate);
    return d ? d.getTime() : 0;
  }

  /*
   * 평점 정규화 (0~100)
   * 우선순위: Yes24×10 > 로튼토마토 평론가 % > 네이버(5점×20 / 실관람객 10점×10)
   *           > IMDb×10 > 메타크리틱
   * 키워드 뒤에 붙은 숫자만 읽고, 연도(4자리)·리뷰 건수(개/건/명 등)는 제외한다.
   */
  var RATING_KEYWORDS = /(?:yes\s*24|예스\s*24|로튼\s*토마토|rotten\s*tomatoes?|네이버|실관람객|imdb|메타크리틱|metacritic|메타스코어|metascore)/i;

  // 키워드 뒤 구간에서 조건에 맞는 첫 숫자를 찾는다.
  // 리뷰 건수(개/건/명 등)·연도는 건너뛰고, 다른 평점 키워드가 나오면 구간을 끊는다.
  function scanAfterKeyword(text, keywordRegex, options) {
    var re = new RegExp(keywordRegex.source, "gi");
    var m;
    while ((m = re.exec(text)) !== null) {
      var windowText = text.slice(re.lastIndex, re.lastIndex + 48);
      var other = windowText.search(RATING_KEYWORDS);
      if (other !== -1) windowText = windowText.slice(0, other);
      var numRe = /\d[\d,]*(?:\.\d+)?/g;
      var n;
      while ((n = numRe.exec(windowText)) !== null) {
        var value = parseFloat(n[0].replace(/,/g, ""));
        var after = windowText.slice(numRe.lastIndex, numRe.lastIndex + 8);
        if (/^\s*(개|건|명|편|권|년)/.test(after)) continue; // 리뷰 건수·연도 오인 방지
        if (value >= 1900 && value <= 2100 && n[0].indexOf(".") === -1) continue; // 연도
        if (options.percent && !/^\s*%/.test(after)) continue;
        if (isNaN(value) || value < options.min || value > options.max) continue;
        return { value: value, after: after };
      }
    }
    return null;
  }

  function findScore(text, keywordRegex, min, max, multiplier, percent) {
    var found = scanAfterKeyword(text, keywordRegex, { min: min, max: max, percent: !!percent });
    return found ? found.value * multiplier : null;
  }

  function ratingScore(rating) {
    if (rating === null || rating === undefined) return -1;
    var s = String(rating).trim();
    if (!s) return -1;
    var score;

    // 1. Yes24 (10점 만점)
    score = findScore(s, /(?:yes\s*24|예스\s*24)/i, 0, 10, 10);
    if (score !== null) return score;

    // 2. 로튼토마토 평론가 %
    if (/로튼|rotten/i.test(s)) {
      score = findScore(s, /평론가/, 0, 100, 1, true);
      if (score !== null) return score;
      score = findScore(s, /(?:로튼\s*토마토|rotten\s*tomatoes?|로튼)/i, 0, 100, 1, true);
      if (score !== null) return score;
    }

    // 3. 네이버 실관람객 (10점 만점) → 네이버 (5점 만점)
    score = findScore(s, /실관람객/, 0, 10, 10);
    if (score !== null) return score;
    var naver = scanAfterKeyword(s, /네이버/, { min: 0, max: 10 });
    if (naver) {
      var denom = naver.after.match(/^\s*\/\s*(5|10)\b/);
      if (denom) return naver.value / Number(denom[1]) * 100;
      return naver.value <= 5 ? naver.value * 20 : naver.value * 10;
    }

    // 4. IMDb (10점 만점)
    score = findScore(s, /imdb/i, 0, 10, 10);
    if (score !== null) return score;

    // 5. 메타크리틱 (100점 만점)
    score = findScore(s, /(?:메타크리틱|metacritic|메타스코어|metascore)/i, 0, 100, 1);
    if (score !== null) return score;

    // 키워드 없는 단순 표기 폴백: "9.2/10", "4.5/5", "92%", 숫자만
    var frac = s.match(/^[^0-9]*(\d+(?:\.\d+)?)\s*\/\s*(5|10|100)\b/);
    if (frac) return parseFloat(frac[1]) / Number(frac[2]) * 100;
    var pct = s.match(/^[^0-9]*(\d{1,3})\s*%/);
    if (pct && Number(pct[1]) <= 100) return Number(pct[1]);
    var plain = s.match(/^\s*(?:★\s*)?(\d+(?:\.\d+)?)\s*(?:점)?\s*$/);
    if (plain) {
      var pv = parseFloat(plain[1]);
      if (pv <= 5) return pv * 20;
      if (pv <= 10) return pv * 10;
      if (pv <= 100) return pv;
    }
    return -1;
  }

  function fallbackHtml(item) {
    var label = item.type === "movie" ? "NETFLIX" : "BOOK";
    var cls = item.type === "movie" ? "movie" : "book";
    return '<div class="cover-fallback ' + cls + '">' +
      '<div class="cover-label">' + label + "</div>" +
      "<div>" +
        '<div class="cover-fallback-title">' + escapeHtml(item.title) + "</div>" +
        (item.creator ? '<div class="cover-fallback-creator">' + escapeHtml(item.creator) + "</div>" : "") +
      "</div></div>";
  }

  function cardHtml(item, isNew) {
    var creatorLabel = item.type === "movie" ? "감독" : "저자";
    var titleHtml = item.sourceUrl
      ? '<a href="' + escapeHtml(item.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(item.title) + "</a>"
      : escapeHtml(item.title);
    var coverHtml = item.imageUrl
      ? '<img src="' + escapeHtml(item.imageUrl) + '" alt="' + escapeHtml(item.title) + '" loading="lazy" />'
      : fallbackHtml(item);

    return '<article class="card">' +
      '<div class="cover">' + coverHtml + "</div>" +
      '<div class="card-body">' +
        (isNew ? '<span class="badge-new">새 추천</span>' : "") +
        '<h3 class="card-title">' + titleHtml + "</h3>" +
        (item.creator ? '<div class="creator">' + creatorLabel + " · " + escapeHtml(item.creator) + "</div>" : "") +
        (item.rating ? '<div class="rating">★ ' + escapeHtml(item.rating) + "</div>" : "") +
        (item.reason ? '<p class="reason">' + escapeHtml(item.reason) + "</p>" : "") +
        (item.recommendedDate ? '<div class="card-date">' + escapeHtml(formatDate(item.recommendedDate)) + "</div>" : "") +
      "</div></article>";
  }

  function sortItems(items) {
    var arr = items.slice();
    if (state.sort === "title") {
      arr.sort(function (a, b) { return a.title.localeCompare(b.title, "ko"); });
    } else if (state.sort === "rating") {
      arr.sort(function (a, b) {
        var diff = ratingScore(b.rating) - ratingScore(a.rating);
        return diff !== 0 ? diff : dateTime(b) - dateTime(a); // 동점 시 최신순
      });
    } else {
      arr.sort(function (a, b) {
        var diff = dateTime(b) - dateTime(a);
        return diff !== 0 ? diff : a.title.localeCompare(b.title, "ko");
      });
    }
    return arr;
  }

  function matches(item) {
    if (state.type !== "all" && item.type !== state.type) return false;
    if (!state.query) return true;
    var q = state.query.toLowerCase().replace(/\s+/g, "");
    var haystack = (item.title + " " + item.creator + " " + item.reason).toLowerCase().replace(/\s+/g, "");
    return haystack.indexOf(q) !== -1;
  }

  function render() {
    if (!state.loaded) return;
    var latestTime = state.items.reduce(function (max, item) {
      return Math.max(max, dateTime(item));
    }, 0);

    var visibleCount = 0;
    ["movie", "book"].forEach(function (type) {
      var items = sortItems(state.items.filter(function (item) {
        return item.type === type && matches(item);
      }));
      visibleCount += items.length;
      sections[type].section.hidden = items.length === 0;
      sections[type].grid.innerHTML = items.map(function (item) {
        return cardHtml(item, latestTime > 0 && dateTime(item) === latestTime);
      }).join("");

      // 이미지 로드 실패 시 폴백으로 교체
      var imgs = sections[type].grid.querySelectorAll(".cover img");
      Array.prototype.forEach.call(imgs, function (img, idx) {
        img.addEventListener("error", function () {
          img.parentElement.innerHTML = fallbackHtml(items[idx]);
        });
        if (img.complete && img.naturalWidth === 0 && img.src) {
          img.parentElement.innerHTML = fallbackHtml(items[idx]);
        }
      });
    });

    emptyEl.hidden = visibleCount !== 0;
  }

  function showError(message) {
    statusEl.hidden = false;
    statusEl.className = "status error";
    statusEl.textContent = message;
    summaryEl.textContent = "추천을 불러올 수 없어요.";
  }

  function extractRows(payload) {
    if (Array.isArray(payload)) return payload;
    if (payload && typeof payload === "object") {
      var keys = ["data", "items", "rows", "recommendations", "result"];
      for (var i = 0; i < keys.length; i++) {
        if (Array.isArray(payload[keys[i]])) return payload[keys[i]];
      }
    }
    return null;
  }

  function load() {
    var dataUrl = (typeof DATA_URL !== "undefined" && DATA_URL) ? String(DATA_URL).trim() : "";
    if (!dataUrl) {
      showError("데이터 주소가 설정되지 않았어요. config.js의 DATA_URL에 Apps Script 웹앱 주소를 넣어 주세요.");
      return;
    }
    var separator = dataUrl.indexOf("?") === -1 ? "?" : "&";
    fetch(dataUrl + separator + "sheet=recommendations")
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (payload) {
        var rows = extractRows(payload);
        if (!rows) throw new Error("데이터 형식을 읽을 수 없어요.");
        state.items = rows.map(normalizeItem).filter(function (item) {
          return item.title && (item.type === "movie" || item.type === "book");
        });
        state.loaded = true;
        statusEl.hidden = true;

        var movieCount = state.items.filter(function (i) { return i.type === "movie"; }).length;
        var bookCount = state.items.filter(function (i) { return i.type === "book"; }).length;
        var next = (typeof NEXT_RECOMMENDATION !== "undefined" && NEXT_RECOMMENDATION)
          ? String(NEXT_RECOMMENDATION).trim() : "";
        summaryEl.textContent =
          "지금까지 영화 " + movieCount + "편, 책 " + bookCount + "권" +
          (next ? " · 다음 추천은 " + next : ".");

        render();
      })
      .catch(function (err) {
        showError("추천을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요." +
          (err && err.message ? " (" + err.message + ")" : ""));
      });
  }

  tabEls.forEach(function (tab) {
    tab.addEventListener("click", function () {
      state.type = tab.getAttribute("data-type");
      tabEls.forEach(function (t) {
        var active = t === tab;
        t.classList.toggle("active", active);
        t.setAttribute("aria-selected", active ? "true" : "false");
      });
      render();
    });
  });

  searchEl.addEventListener("input", function () {
    state.query = searchEl.value.trim();
    render();
  });

  sortEl.addEventListener("change", function () {
    state.sort = sortEl.value;
    render();
  });

  load();
})();
