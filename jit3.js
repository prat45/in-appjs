(function () {

  // Already running on this page? Just refresh the values.
  if (window.__weRewardBar) {
    window.__weRewardBar.paintAll();
    window.__weRewardBar.refreshTotal();
    return;
  }

  // =====================================================
  // SETTINGS
  // =====================================================
  var SHOW_CART_LINE = true;         // "Cart: ₹47,800 · Product name"
  var MAX_CARDS = 8;                 // most products shown in the carousel
  var MIN_CARDS = 3;                 // fewer matches than this? add cheaper products too
  var RELOAD_PAGE_AFTER_ADD = false; // true = refresh the page after adding

  // discount = rupee value of the tier (0 for the gift)
  var MILESTONES = [
    { amount: 15000,  reward: "FREE GIFT",       discount: 0,    emoji: 127873 },
    { amount: 30000,  reward: "FLAT ₹1,000 OFF", discount: 1000, emoji: 127942 },
    { amount: 50000,  reward: "FLAT ₹2,000 OFF", discount: 2000, emoji: 127881 },
    { amount: 100000, reward: "FLAT ₹3,000 OFF", discount: 3000, emoji: 129395 },
    { amount: 150000, reward: "FLAT ₹4,000 OFF", discount: 4000, emoji: 127775 },
    { amount: 200000, reward: "FLAT ₹5,000 OFF", discount: 5000, emoji: 127942 }
  ];
  var START_EMOJI = 10024;

  // =====================================================
  // HELPERS
  // =====================================================
  var MAX = MILESTONES[MILESTONES.length - 1].amount;
  var CART_RE = /\/cart\/(add|change|update|clear)\b/;
  var ROOT = (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || "/";
  var state = { total: null, items: [], key: null, seq: 0 };

  var each = function (list, fn) { Array.prototype.forEach.call(list, fn); };
  var num = function (n) { return Math.round(n).toLocaleString("en-IN"); };
  var emojiHTML = function (code) { return '<span class="rp-emoji">&#' + code + ";</span>"; };
  // "₹2,498.00" or "Rs. 2,498" -> 2498
  var toPrice = function (text) {
    var m = String(text || "").match(/\d[\d,]*(\.\d+)?/);
    return m ? parseFloat(m[0].replace(/,/g, "")) : 0;
  };
  var el = function (tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  var findTiers = function (total) {
    var t = { next: null, unlocked: null };
    MILESTONES.forEach(function (m) {
      if (total >= m.amount) t.unlocked = m;
      else if (!t.next) t.next = m;
    });
    return t;
  };

  var GIFT_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="3" y="8" width="18" height="4" rx="1"/>' +
    '<path d="M12 8v13"/>' +
    '<path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/>' +
    '<path d="M7.5 8a2.5 2.5 0 0 1 0-5C9.5 3 12 8 12 8s2.5-5 4.5-5a2.5 2.5 0 0 1 0 5"/>' +
    "</svg>";

  // =====================================================
  // 1. LIVE CART
  // =====================================================
  var refreshTotal = function () {
    var mySeq = ++state.seq;
    return fetch(ROOT + "cart.js?t=" + Date.now(), {
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" }
    })
      .then(function (r) { return r.json(); })
      .then(function (cart) {
        if (mySeq !== state.seq) return;       // a newer request is running
        state.total = cart.total_price / 100;  // paise -> ₹
        state.items = cart.items || [];
        state.key = state.total + "|" + state.items.map(function (i) {
          return i.variant_id;
        }).join(",");
        paintAll();
      })
      .catch(function (err) { console.warn("[Reward carousel] Cart update failed:", err); });
  };

  // =====================================================
  // 2. PROGRESS BAR
  // =====================================================
  var paintBar = function (root, total, next, unlocked) {
    var q = function (sel) { return root.querySelector(sel); };
    var title = q(".rp-title"), sub = q(".rp-sub"), wrap = q(".progress-wrapper");
    if (!title || !sub || !wrap) return;

    if (next && !unlocked) {
      title.innerHTML = emojiHTML(START_EMOJI) + " You’re close to a <strong>" + next.reward + "</strong>";
      sub.innerHTML = "Add <strong>₹" + num(next.amount - total) + "</strong> more to unlock it";
    } else {
      title.innerHTML = emojiHTML(unlocked.emoji) + " <strong>" + unlocked.reward + "</strong> unlocked!";
      sub.innerHTML = next
        ? "Add <strong>₹" + num(next.amount - total) + "</strong> more to unlock <strong>" + next.reward + "</strong>"
        : "You’ve reached our biggest reward";
    }

    q(".rp-current").textContent = num(total);
    q(".rp-max").textContent = num(MAX);
    q(".progress-fill").style.width = Math.min((total / MAX) * 100, 100) + "%";

    each(root.querySelectorAll(".reward-marker"), function (m) { m.remove(); });
    MILESTONES.forEach(function (m, idx) {
      var gift = el("span", "reward-marker" +
        (total >= m.amount ? " is-reached" : "") +
        (m === next ? " is-next" : "") +
        (idx === MILESTONES.length - 1 ? " is-last" : ""));
      gift.style.left = (m.amount / MAX) * 100 + "%";
      gift.innerHTML = GIFT_SVG;
      wrap.appendChild(gift);
    });

    q(".rp-next").innerHTML = next
      ? "NEXT: " + next.reward + " AT ₹" + num(next.amount)
      : emojiHTML(unlocked.emoji) + " MAX REWARD UNLOCKED";
  };

  var paintCartLine = function (root) {
    var line = root.querySelector(".rc-cart");
    if (!line) return;
    if (!SHOW_CART_LINE || !state.items.length) { line.style.display = "none"; return; }
    var extra = state.items.length - 1;
    line.textContent = "Cart: ";
    line.appendChild(el("strong", "", "₹" + num(state.total)));
    line.appendChild(document.createTextNode(
      " · " + state.items[0].product_title + (extra ? " +" + extra + " more" : "")
    ));
    line.style.display = "";
  };

  // =====================================================
  // 3. CHOOSE PRODUCTS BY THE PENDING AMOUNT
  // =====================================================
  var savedItems = [];
  var readItems = function (root) {
    var items = Array.prototype.map.call(root.querySelectorAll(".rc-item"), function (node) {
      var f = function (name) {
        var n = node.querySelector('[data-f="' + name + '"]');
        return n ? n.textContent.trim() : "";
      };
      return {
        band: node.getAttribute("data-band"),
        id: f("id"), pid: f("pid"), title: f("title"), image: f("image"),
        brand: f("brand"), price: toPrice(f("price")), mrp: toPrice(f("mrp"))
      };
    }).filter(function (p) { return p.id && p.price > 0; });
    if (items.length) savedItems = items;
    return savedItems;
  };

  var pickProducts = function (all, gap) {
    var skip = {};
    state.items.forEach(function (i) { skip[i.variant_id] = skip[i.product_id] = true; });

    // Remove duplicates and anything already in the cart
    var pool = all.filter(function (p) {
      if (skip[p.id] || skip[p.pid]) return false;
      skip[p.id] = true;
      if (p.pid) skip[p.pid] = true;
      return true;
    });

    // Products that unlock the reward, closest to the pending amount first
    var unlocking = pool.filter(function (p) { return p.price >= gap; })
      .sort(function (a, b) { return a.price - b.price; });
    // The rest, highest price first
    var cheaper = pool.filter(function (p) { return p.price < gap; })
      .sort(function (a, b) { return b.price - a.price; });

    var list = unlocking.length >= MIN_CARDS ? unlocking : unlocking.concat(cheaper);
    return { best: unlocking[0] || null, list: list.slice(0, MAX_CARDS) };
  };

  // =====================================================
  // 4. CAROUSEL
  // =====================================================
  var buildCard = function (p, isBest, next, saving) {
    var card = el("div", "rc-card" + (isBest ? " is-best" : ""));
    if (isBest) card.appendChild(el("div", "rc-badge", "UNLOCKS " + next.reward.replace(/^FLAT /, "")));

    var imgBox = el("div", "rc-img");
    if (p.image) {
      var img = el("img");
      img.src = p.image;
      img.alt = p.title;
      img.draggable = false;
      imgBox.appendChild(img);
    }
    card.appendChild(imgBox);
    card.appendChild(el("div", "rc-brand", p.brand));
    card.appendChild(el("div", "rc-name", p.title));

    var price = el("div", "rc-price");
    price.appendChild(el("b", "", "₹" + num(p.price)));
    if (p.mrp > p.price) price.appendChild(el("s", "", "₹" + num(p.mrp)));
    card.appendChild(price);

    card.appendChild(el("div", "rc-eff",
      isBest && saving > 0 && p.price > saving ? "EFFECTIVELY ₹" + num(p.price - saving) : ""));

    var btn = el("button", "rc-add", "Add to cart");
    btn.type = "button";
    btn.setAttribute("data-id", p.id);
    btn.setAttribute("aria-label", "Add " + p.title + " to cart");
    card.appendChild(btn);
    return card;
  };

  // Width of one card + the gap
  var stepOf = function (track) {
    var c = track.children;
    if (!c.length) return 0;
    return c.length > 1 ? c[1].offsetLeft - c[0].offsetLeft : c[0].offsetWidth;
  };

  var updateArrows = function (track) {
    var recs = track.closest(".rc-recs");
    if (!recs) return;
    var max = track.scrollWidth - track.clientWidth;
    recs.classList.toggle("can-scroll", max > 4);
    var prev = recs.querySelector('[data-dir="-1"]'), next = recs.querySelector('[data-dir="1"]');
    if (prev) prev.disabled = track.scrollLeft <= 4;
    if (next) next.disabled = track.scrollLeft >= max - 4;
  };

  var resizer = window.ResizeObserver ? new ResizeObserver(function (entries) {
    entries.forEach(function (e) { updateArrows(e.target); });
  }) : null;

  var justDragged = false;

  // Mouse drag. Touch screens use the browser's own swipe.
  var setupTrack = function (track) {
    if (track.__rcReady) return;
    track.__rcReady = true;

    var snapTimer;
    track.addEventListener("scroll", function () { updateArrows(track); }, { passive: true });
    track.addEventListener("dragstart", function (e) { e.preventDefault(); });
    // Stops the side cart from blocking the swipe
    ["touchstart", "touchmove"].forEach(function (evt) {
      track.addEventListener(evt, function (e) { e.stopPropagation(); }, { passive: true });
    });

    track.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      clearTimeout(snapTimer);
      var startX = e.clientX, startLeft = track.scrollLeft, moved = false;

      var onMove = function (ev) {
        var dx = ev.clientX - startX;
        if (!moved && Math.abs(dx) < 6) return;
        moved = true;
        track.classList.add("is-dragging");
        track.scrollLeft = startLeft - dx;
      };
      var onEnd = function (ev) {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onEnd);
        window.removeEventListener("pointercancel", onEnd);
        if (!moved) { track.classList.remove("is-dragging"); return; }

        // Don't treat the end of a drag as a click
        justDragged = true;
        setTimeout(function () { justDragged = false; }, 50);

        // Glide to the next card in the drag direction
        var step = stepOf(track);
        if (step) {
          var pos = track.scrollLeft / step;
          var idx = ev.clientX < startX ? Math.ceil(pos - 0.15) : Math.floor(pos + 0.15);
          track.scrollTo({ left: idx * step, behavior: "smooth" });
        }
        snapTimer = setTimeout(function () { track.classList.remove("is-dragging"); }, 450);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onEnd);
      window.addEventListener("pointercancel", onEnd);
    });

    if (resizer) resizer.observe(track);
    else window.addEventListener("resize", function () { updateArrows(track); });
  };

  var paintRecs = function (root, total, next, unlocked) {
    var recs = root.querySelector(".rc-recs"), track = root.querySelector(".rc-track");
    if (!recs || !track) return;

    var picked = next ? pickProducts(readItems(root), Math.ceil(next.amount - total)) : { list: [] };
    track.innerHTML = "";
    if (!picked.list.length) { recs.style.display = "none"; return; }

    // Extra discount gained by moving up to the next tier
    var saving = next.discount - (unlocked ? unlocked.discount : 0);
    root.querySelector(".rc-sub").innerHTML =
      (picked.best ? "Add one and get " : "Get closer to ") + "<strong>" + next.reward + "</strong>";
    picked.list.forEach(function (p) {
      track.appendChild(buildCard(p, p === picked.best, next, saving));
    });

    recs.style.display = "";
    setupTrack(track);
    track.scrollLeft = 0;
    updateArrows(track);
  };

  // =====================================================
  // 5. PAINT EVERY COPY OF THE WIDGET
  // =====================================================
  var needsPaint = function (root) { return root.getAttribute("data-rc-key") !== state.key; };

  var paintAll = function () {
    if (state.total === null) return;
    var t = findTiers(state.total);
    each(document.querySelectorAll(".rc-wrap"), function (root) {
      if (!needsPaint(root)) return;
      root.setAttribute("data-rc-key", state.key);
      paintCartLine(root);
      paintBar(root, state.total, t.next, t.unlocked);
      paintRecs(root, state.total, t.next, t.unlocked);
    });
  };

  // Fill in the widget whenever it appears or the side cart re-renders
  var rafPending = false;
  new MutationObserver(function () {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(function () {
      rafPending = false;
      if (!Array.prototype.some.call(document.querySelectorAll(".rc-wrap"), needsPaint)) return;
      if (state.total === null) refreshTotal(); else paintAll();
    });
  }).observe(document.documentElement, { childList: true, subtree: true });

  // =====================================================
  // 6. REACT TO CART CHANGES
  // =====================================================
  var timer;
  var refreshWP = function () {
    clearTimeout(timer);
    timer = setTimeout(function () {
      if (window.webengage && window.webengage.reload) window.webengage.reload();
    }, 500);
  };
  var onCartChange = function () {
    refreshTotal();   // update the bar and products right away
    refreshWP();      // then reload WebEngage
  };

  if (window.fetch) {
    var origFetch = window.fetch;
    window.fetch = function (input) {
      var url = typeof input === "string" ? input : (input && (input.url || input.href)) || "";
      var p = origFetch.apply(this, arguments);
      if (CART_RE.test(url)) {
        p.then(function (res) { if (res && res.ok) onCartChange(); })
         .catch(function () {});
      }
      return p;
    };
  }

  var origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    if (CART_RE.test(url)) {
      this.addEventListener("load", function () {
        if (this.status >= 200 && this.status < 300) onCartChange();
      });
    }
    return origOpen.apply(this, arguments);
  };

  ["cart:update", "cart:updated", "cart:refresh", "cart:change"].forEach(function (evt) {
    document.addEventListener(evt, onCartChange);
  });
  window.addEventListener("hashchange", onCartChange);
  window.addEventListener("pageshow", function (e) {
    if (e.persisted) onCartChange();
  });

  // =====================================================
  // 7. ADD TO CART + ARROWS
  // =====================================================
  // Ask the theme to redraw its side cart
  var syncSideCart = function () {
    if (RELOAD_PAGE_AFTER_ADD) { window.location.reload(); return; }

    var drawer = document.querySelector("cart-drawer");
    if (drawer && drawer.renderContents && drawer.getSectionsToRender) {   // Dawn-based themes
      var ids = drawer.getSectionsToRender().map(function (s) { return s.id; });
      fetch(window.location.pathname + "?sections=" + ids.join(","))
        .then(function (r) { return r.json(); })
        .then(function (sections) {
          drawer.renderContents({ sections: sections });
          refreshWP();   // put the widget back if the redraw removed it
        })
        .catch(function () {});
      return;
    }
    document.documentElement.dispatchEvent(new CustomEvent("cart:refresh", { bubbles: true }));
  };

  var addToCart = function (btn) {
    btn.disabled = true;
    btn.textContent = "Adding...";
    fetch(ROOT + "cart/add.js", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ items: [{ id: btn.getAttribute("data-id"), quantity: 1 }] })
    })
      .then(function (r) {
        if (!r.ok) {
          return r.text().then(function (t) { throw new Error(r.status + " " + t); });
        }
        btn.textContent = "Added";
        syncSideCart();
      })
      .catch(function (err) {
        console.warn("[Reward carousel] Add to cart failed:", err);
        btn.textContent = "Not available";
        setTimeout(function () {
          btn.disabled = false;
          btn.textContent = "Add to cart";
        }, 2500);
      });
  };

  // "true" = runs first, even if the side cart blocks clicks
  document.addEventListener("click", function (e) {
    if (!e.target.closest) return;
    if (justDragged && e.target.closest(".rc-wrap .rc-track")) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    var add = e.target.closest(".rc-wrap .rc-add");
    if (add) {
      e.preventDefault();
      if (!add.disabled) addToCart(add);
      return;
    }
    var arrow = e.target.closest(".rc-wrap .rc-arrow");
    if (arrow && !arrow.disabled) {
      e.preventDefault();
      var track = arrow.closest(".rc-recs").querySelector(".rc-track");
      var step = stepOf(track);
      var count = Math.max(1, Math.floor(track.clientWidth / (step || 1)));
      track.scrollBy({ left: Number(arrow.getAttribute("data-dir")) * step * count, behavior: "smooth" });
    }
  }, true);

  // =====================================================
  // FOR TESTING IN THE BROWSER CONSOLE
  // =====================================================
  window.__weRewardBar = { paintAll: paintAll, refreshTotal: refreshTotal };
  window.weCartRefresh = onCartChange;
  window.weRewardDebug = function () {
    var next = findTiers(state.total || 0).next, count = { p1: 0, p2: 0, p3: 0, p4: 0 };
    savedItems.forEach(function (p) { count[p.band]++; });
    return {
      cartTotal: state.total,
      pendingAmount: next ? next.amount - state.total : 0,
      productsReceived: count
    };
  };

  refreshTotal();
})();
