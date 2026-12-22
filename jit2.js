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
  // The carousel that contains this element, if any
  var trackOf = function (target) {
    return target && target.closest ? target.closest(".rc-wrap .rc-track") : null;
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
    btn.setAttribute("data-pid", p.pid);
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
    track.scrollLeft = 0;
    updateArrows(track);
    if (resizer) resizer.observe(track);
  };

  // =====================================================
  // 5. DRAG TO SLIDE
  // Listens on the whole page, so it keeps working after a redraw
  // =====================================================
  var drag = null, justDragged = false;

  window.addEventListener("pointerdown", function (e) {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    var track = trackOf(e.target);
    if (!track) return;
    clearTimeout(track.__rcSnap);
    drag = { track: track, x: e.clientX, left: track.scrollLeft, moved: false };
  }, true);

  var endDrag = function (e) {
    if (!drag) return;
    var d = drag, track = d.track;
    drag = null;
    if (!d.moved) return;

    // Don't treat the end of a drag as a click
    justDragged = true;
    setTimeout(function () { justDragged = false; }, 50);

    // Glide to the next card in the drag direction
    var step = stepOf(track);
    if (step) {
      var pos = track.scrollLeft / step;
      var idx = e.clientX < d.x ? Math.ceil(pos - 0.15) : Math.floor(pos + 0.15);
      track.scrollTo({ left: idx * step, behavior: "smooth" });
    }
    track.__rcSnap = setTimeout(function () {
      track.classList.remove("is-dragging");
      track.style.scrollSnapType = "";
      track.style.scrollBehavior = "";
    }, 500);
  };

  window.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerType !== "mouse") return;
    if (e.buttons === 0) { endDrag(e); return; }   // button was released outside the window
    var dx = e.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) < 6) return;
      drag.moved = true;
      drag.track.classList.add("is-dragging");
      drag.track.style.scrollSnapType = "none";
      drag.track.style.scrollBehavior = "auto";
    }
    drag.track.scrollLeft = drag.left - dx;
  }, true);

  window.addEventListener("pointerup", endDrag, true);
  window.addEventListener("pointercancel", endDrag, true);

  // Stops the browser from dragging the product image instead
  window.addEventListener("dragstart", function (e) {
    if (trackOf(e.target)) e.preventDefault();
  }, true);

  // Phones use the normal swipe. This stops the side cart from blocking it.
  ["touchstart", "touchmove"].forEach(function (evt) {
    window.addEventListener(evt, function (e) {
      if (trackOf(e.target)) e.stopPropagation();
    }, { capture: true, passive: true });
  });

  // Keep the arrows up to date
  window.addEventListener("scroll", function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains("rc-track")) updateArrows(t);
  }, { capture: true, passive: true });
  window.addEventListener("resize", function () {
    each(document.querySelectorAll(".rc-wrap .rc-track"), updateArrows);
  });

  // =====================================================
  // 6. PAINT EVERY COPY OF THE WIDGET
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
  // 7. REACT TO CART CHANGES
  // =====================================================
  var saved = [];

  // Keep the CSS loaded even if the side cart removes the widget's <link>
  var keepCss = function () {
    var link = document.querySelector('link[href*="jit.css"]');
    if (link && !document.head.querySelector('link[href*="jit.css"]')) {
      document.head.appendChild(link.cloneNode(false));
    }
  };

  // Remember where the widget sits before the side cart redraws
  var rememberWidget = function () {
    keepCss();
    var found = [];
    each(document.querySelectorAll(".rc-wrap"), function (root) {
      var levels = [], node = root;
      while (node.parentElement && levels.length < 8) {
        var parent = node.parentElement;
        if (parent === document.body) break;
        levels.push({
          parent: parent,
          next: node.nextElementSibling,
          prev: node.previousElementSibling,
          index: Array.prototype.indexOf.call(parent.children, node)
        });
        node = parent;
      }
      found.push({ root: root, levels: levels });
    });
    if (found.length) saved = found;
  };

  // Put the widget back in the same place if the redraw removed it
  var restoreWidget = function () {
    saved.forEach(function (s) {
      if (s.root.isConnected) return;
      for (var i = 0; i < s.levels.length; i++) {
        var l = s.levels[i];
        if (!l.parent.isConnected) continue;
        if (l.parent.querySelector(".rc-wrap")) return;   // already back

        var before;
        if (l.next && l.next.parentNode === l.parent) before = l.next;
        else if (l.prev && l.prev.parentNode === l.parent) before = l.prev.nextSibling;
        else before = l.parent.children[l.index] || null;

        l.parent.insertBefore(s.root, before);
        return;
      }
    });
    paintAll();
  };

  var checks = [];
  var keepWidget = function () {
    checks.forEach(clearTimeout);
    checks = [50, 300, 800, 1500, 3000].map(function (ms) {
      return setTimeout(function () {
        restoreWidget();
        // Last resort: ask WebEngage to show it again
        if (ms === 3000 && saved.length && !document.querySelector(".rc-wrap") &&
            window.webengage && window.webengage.reload) {
          window.webengage.reload();
        }
      }, ms);
    });
  };

  var onCartChange = function () {
    refreshTotal();   // update the bar and products right away
    keepWidget();     // make sure the widget stays on the page
  };

  if (window.fetch) {
    var origFetch = window.fetch;
    window.fetch = function (input) {
      var url = typeof input === "string" ? input : (input && (input.url || input.href)) || "";
      var isCart = CART_RE.test(url);
      if (isCart) rememberWidget();
      var p = origFetch.apply(this, arguments);
      if (isCart) {
        p.then(function (res) { if (res && res.ok) onCartChange(); })
         .catch(function () {});
      }
      return p;
    };
  }

  var origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    if (CART_RE.test(url)) {
      rememberWidget();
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
  // 8. ADD TO CART
  // =====================================================
  // The theme's cart sections that need redrawing
  var cartSectionIds = function () {
    var ids = [];
    each(document.querySelectorAll("cart-items-component"), function (node) {
      var id = node.getAttribute("data-section-id");
      if (id && ids.indexOf(id) === -1) ids.push(id);
    });
    return ids.slice(0, 5);   // Shopify allows 5 per request
  };

  // Tell the theme's side cart to show the new product
  var updateSideCart = function (variantId, productId, response) {
    if (RELOAD_PAGE_AFTER_ADD || !document.querySelector("cart-items-component")) {
      window.location.reload();   // no side cart to redraw: refresh so the item shows
      return;
    }
    rememberWidget();
    document.dispatchEvent(new CustomEvent("cart:update", {
      bubbles: true,
      detail: {
        resource: {},
        sourceId: String(variantId),
        data: {
          source: "product-form-component",
          itemCount: 1,
          productId: String(productId || ""),
          sections: response.sections || {}
        }
      }
    }));
    restoreWidget();
  };

  var addToCart = function (btn) {
    var variantId = btn.getAttribute("data-id");
    var productId = btn.getAttribute("data-pid");
    btn.disabled = true;
    btn.textContent = "Adding...";

    // Same fields as the website's /cart/add form
    var form = new FormData();
    form.append("form_type", "product");
    form.append("utf8", "✓");
    form.append("id", variantId);
    form.append("quantity", "1");
    var ids = cartSectionIds();
    if (ids.length) {
      form.append("sections", ids.join(","));
      form.append("sections_url", window.location.pathname);
    }

    fetch(ROOT + "cart/add.js", {
      method: "POST",
      credentials: "same-origin",
      headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
      body: form
    })
      .then(function (r) {
        return r.json().then(function (data) {
          if (!r.ok) throw new Error(r.status + " " + (data.description || data.message || ""));
          return data;
        });
      })
      .then(function (data) {
        btn.textContent = "Added";
        updateSideCart(variantId, productId, data);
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

  // =====================================================
  // 9. CLICKS (Add to cart + arrows)
  // "true" = runs first, even if the side cart blocks clicks
  // =====================================================
  document.addEventListener("click", function (e) {
    if (!e.target.closest) return;
    if (justDragged && trackOf(e.target)) {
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
  window.__weRewardBar = { version: 4, paintAll: paintAll, refreshTotal: refreshTotal };
  window.weCartRefresh = onCartChange;
  window.weRewardDebug = function () {
    var next = findTiers(state.total || 0).next, count = { p1: 0, p2: 0, p3: 0, p4: 0 };
    savedItems.forEach(function (p) { count[p.band]++; });
    return {
      version: 4,
      widgetOnPage: document.querySelectorAll(".rc-wrap").length,
      cartTotal: state.total,
      pendingAmount: next ? next.amount - state.total : 0,
      productsReceived: count,
      sideCartSections: cartSectionIds()
    };
  };

  refreshTotal();
})();
