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
  var SHOW_PROGRESS_BAR = false;     // false = hidden, but still updates. true = visible
  var SHOW_CART_LINE = false;        // true = show "Cart: ₹47,800 · Product name"
  var RELOAD_PAGE_AFTER_ADD = false; // true = refresh the page after adding

  // Which products to show, based on the cart total only
  var STRATEGIES = [
    { // Cart under ₹10,000
      name: "under 10K",
      below: 10000,
      show: [
        { band: "premium",    min: 5000, max: 10000, count: 5 },
        { band: "affordable", min: 1000, max: 2500,  count: 5 }
      ]
    },
    { // Cart ₹10,000 and above
      name: "10K and above",
      below: Infinity,
      show: [
        { band: "high", min: 2000, max: 10000, count: 5 }
      ]
    }
  ];

  // Fewer products than this? Fill up with the other recommended products.
  // 0 = never go outside the price ranges above.
  var FILL_TO = 5;

  // Used by the progress bar only
  var MILESTONES = [
    { amount: 15000,  reward: "FREE GIFT",       emoji: 127873 },
    { amount: 30000,  reward: "FLAT ₹1,000 OFF", emoji: 127942 },
    { amount: 50000,  reward: "FLAT ₹2,000 OFF", emoji: 127881 },
    { amount: 100000, reward: "FLAT ₹3,000 OFF", emoji: 129395 },
    { amount: 150000, reward: "FLAT ₹4,000 OFF", emoji: 127775 },
    { amount: 200000, reward: "FLAT ₹5,000 OFF", emoji: 127942 }
  ];
  var START_EMOJI = 10024;

  // =====================================================
  // HELPERS
  // =====================================================
  var CART_RE = /\/cart\/(add|change|update|clear)\b/;
  var ROOT = (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || "/";
  var state = { total: null, items: [], key: null, seq: 0, pending: 0 };

  var each = function (list, fn) { Array.prototype.forEach.call(list, fn); };
  var num = function (n) { return Math.round(n).toLocaleString("en-IN"); };
  // "₹2,498.00" or "Rs. 2,498" -> 2498
  var toPrice = function (text) {
    var m = String(text || "").match(/\d[\d,]*(\.\d+)?/);
    return m ? parseFloat(m[0].replace(/,/g, "")) : 0;
  };
  var cleanTitle = function (text) {
    return String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
  };
  var el = function (tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  // The carousel that contains this element, if any
  var trackOf = function (target) {
    return target && target.closest ? target.closest(".rc-wrap .rc-track") : null;
  };

  // =====================================================
  // 1. LIVE CART VALUE
  // =====================================================
  var refreshTotal = function () {
    var mySeq = ++state.seq;
    state.pending++;
    return fetch(ROOT + "cart.js?t=" + Date.now(), {
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" }
    })
      .then(function (r) { return r.json(); })
      .then(function (cart) {
        state.pending--;
        if (mySeq !== state.seq) return;       // a newer request is running
        state.total = cart.total_price / 100;  // paise -> ₹
        state.items = cart.items || [];
        state.key = state.total + "|" + state.items.map(function (i) {
          return i.variant_id;
        }).join(",");
        paintAll();
      })
      .catch(function (err) {
        state.pending = Math.max(0, state.pending - 1);
        console.warn("[Recommendations] Cart request failed:", err);
        // Still show products if the first cart request fails
        if (state.total === null) {
          state.total = 0;
          state.key = "0|";
          paintAll();
        }
      });
  };

  // =====================================================
  // 2. RECOMMENDATIONS (depend on the cart only)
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
    }).filter(function (p) { return p.id; });
    if (items.length) savedItems = items;
    return savedItems;
  };

  var strategyFor = function (total) {
    return STRATEGIES.filter(function (s) { return total < s.below; })[0];
  };

  // Is this product already in the cart? Checks variant ID, product ID and name
  var isInCart = function (p) {
    return state.items.some(function (i) {
      var variantId = String(i.variant_id), productId = String(i.product_id);
      return p.id === variantId || p.id === productId || p.pid === productId ||
        (p.title && cleanTitle(p.title) === cleanTitle(i.product_title));
    });
  };

  var byPriceHighToLow = function (a, b) { return b.price - a.price; };

  var pickProducts = function (all, total) {
    // Everything WebEngage sent, without repeats or products in the cart
    var seen = {};
    var pool = all.filter(function (p) {
      if (seen[p.id] || isInCart(p)) return false;
      seen[p.id] = true;
      return true;
    }).sort(byPriceHighToLow);

    var list = [];
    strategyFor(total).show.forEach(function (rule) {
      pool.filter(function (p) {
        if (list.indexOf(p) !== -1) return false;
        return p.price > 0 ? p.price >= rule.min && p.price <= rule.max : p.band === rule.band;
      }).slice(0, rule.count).forEach(function (p) { list.push(p); });
    });

    // Too few in the price range? Fill up with the other products
    pool.forEach(function (p) {
      if (list.length < FILL_TO && list.indexOf(p) === -1) list.push(p);
    });

    return list.sort(byPriceHighToLow);
  };

  var buildCard = function (p) {
    var card = el("div", "rc-card");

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
    if (p.price > 0) price.appendChild(el("b", "", "₹" + num(p.price)));
    if (p.price > 0 && p.mrp > p.price) price.appendChild(el("s", "", "₹" + num(p.mrp)));
    card.appendChild(price);

    var btn = el("button", "rc-add", "Add to cart");
    btn.type = "button";
    btn.setAttribute("data-id", p.id);
    btn.setAttribute("data-pid", p.pid);
    btn.setAttribute("aria-label", "Add " + p.title + " to cart");
    card.appendChild(btn);
    return card;
  };

  var paintRecs = function (root, total) {
    var recs = root.querySelector(".rc-recs"), track = root.querySelector(".rc-track");
    if (!recs || !track) return;

    var list = pickProducts(readItems(root), total);
    if (!list.length) {
      track.innerHTML = "";
      track.removeAttribute("data-shown");
      recs.style.display = "none";
      return;
    }
    recs.style.display = "";
    recs.classList.toggle("is-single", list.length < 2);

    // Same products as before? Keep the scroll position
    var shown = list.map(function (p) { return p.id; }).join(",");
    if (track.getAttribute("data-shown") !== shown || !track.children.length) {
      track.setAttribute("data-shown", shown);
      track.innerHTML = "";
      list.forEach(function (p) { track.appendChild(buildCard(p)); });
      track.scrollLeft = 0;
    }
    updateArrows(track);
    if (resizer) resizer.observe(track);
  };

  // =====================================================
  // 3. CAROUSEL: ARROWS
  // =====================================================
  // Width of one card + the gap
  var stepOf = function (track) {
    var c = track.children;
    if (!c.length) return 0;
    return c.length > 1 ? c[1].offsetLeft - c[0].offsetLeft : c[0].offsetWidth;
  };

  // Fades an arrow when there is nothing more on that side
  var updateArrows = function (track) {
    var recs = track.closest(".rc-recs");
    if (!recs || !track.clientWidth) return;   // side cart is still closed
    var max = track.scrollWidth - track.clientWidth;
    var prev = recs.querySelector('[data-dir="-1"]'), next = recs.querySelector('[data-dir="1"]');
    if (prev) prev.classList.toggle("is-off", track.scrollLeft <= 4);
    if (next) next.classList.toggle("is-off", track.scrollLeft >= max - 4);
  };

  var resizer = window.ResizeObserver ? new ResizeObserver(function (entries) {
    entries.forEach(function (e) { updateArrows(e.target); });
  }) : null;

  var slide = function (arrow) {
    var track = arrow.closest(".rc-recs").querySelector(".rc-track");
    var step = stepOf(track);
    if (!step) return;
    var count = Math.max(1, Math.floor(track.clientWidth / step));
    track.scrollBy({ left: Number(arrow.getAttribute("data-dir")) * step * count, behavior: "smooth" });
  };

  window.addEventListener("scroll", function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains("rc-track")) updateArrows(t);
  }, { capture: true, passive: true });
  window.addEventListener("resize", function () {
    each(document.querySelectorAll(".rc-wrap .rc-track"), updateArrows);
  });

  // =====================================================
  // 4. CAROUSEL: DRAG WITH A MOUSE, SWIPE ON A PHONE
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

  // =====================================================
  // 5. PROGRESS BAR
  // Always updates with the cart. SHOW_PROGRESS_BAR only controls
  // whether shoppers can see it.
  // =====================================================
  var MAX = MILESTONES[MILESTONES.length - 1].amount;
  var emojiHTML = function (code) { return '<span class="rp-emoji">&#' + code + ";</span>"; };
  var GIFT_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="3" y="8" width="18" height="4" rx="1"/>' +
    '<path d="M12 8v13"/>' +
    '<path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/>' +
    '<path d="M7.5 8a2.5 2.5 0 0 1 0-5C9.5 3 12 8 12 8s2.5-5 4.5-5a2.5 2.5 0 0 1 0 5"/>' +
    "</svg>";

  var paintBar = function (root, total) {
    var bar = root.querySelector(".reward-progress");
    if (!bar) return;
    bar.style.display = SHOW_PROGRESS_BAR ? "" : "none";   // hidden, but still updates below

    var next = null, unlocked = null;
    MILESTONES.forEach(function (m) {
      if (total >= m.amount) unlocked = m;
      else if (!next) next = m;
    });

    var q = function (sel) { return bar.querySelector(sel); };
    if (next && !unlocked) {
      q(".rp-title").innerHTML = emojiHTML(START_EMOJI) + " You’re close to a <strong>" + next.reward + "</strong>";
      q(".rp-sub").innerHTML = "Add <strong>₹" + num(next.amount - total) + "</strong> more to unlock it";
    } else {
      q(".rp-title").innerHTML = emojiHTML(unlocked.emoji) + " <strong>" + unlocked.reward + "</strong> unlocked!";
      q(".rp-sub").innerHTML = next
        ? "Add <strong>₹" + num(next.amount - total) + "</strong> more to unlock <strong>" + next.reward + "</strong>"
        : "You’ve reached our biggest reward";
    }

    q(".rp-current").textContent = num(total);
    q(".rp-max").textContent = num(MAX);
    q(".progress-fill").style.width = Math.min((total / MAX) * 100, 100) + "%";

    each(bar.querySelectorAll(".reward-marker"), function (m) { m.remove(); });
    MILESTONES.forEach(function (m, idx) {
      var gift = el("span", "reward-marker" +
        (total >= m.amount ? " is-reached" : "") +
        (m === next ? " is-next" : "") +
        (idx === MILESTONES.length - 1 ? " is-last" : ""));
      gift.style.left = (m.amount / MAX) * 100 + "%";
      gift.innerHTML = GIFT_SVG;
      q(".progress-wrapper").appendChild(gift);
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
  // 6. PAINT THE WIDGET
  // =====================================================
  var needsPaint = function (root) { return root.getAttribute("data-rc-key") !== state.key; };

  // If WebEngage added a new copy, remove the one we put back
  var dropDuplicates = function () {
    if (!document.querySelector(".rc-wrap:not([data-rc-restored])")) return;
    each(document.querySelectorAll(".rc-wrap[data-rc-restored]"), function (n) { n.remove(); });
  };

  var paintAll = function () {
    if (state.total === null) return;
    dropDuplicates();
    each(document.querySelectorAll(".rc-wrap"), function (root) {
      if (!needsPaint(root)) return;
      root.setAttribute("data-rc-key", state.key);
      // Each part runs on its own: a problem in one doesn't stop the others
      [paintRecs, paintCartLine, paintBar].forEach(function (paint) {
        try { paint(root, state.total); }
        catch (err) { console.warn("[Recommendations] Update failed:", err); }
      });
    });
  };

  // Fill in the widget whenever it appears or the side cart redraws
  var rafPending = false;
  new MutationObserver(function () {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(function () {
      rafPending = false;
      if (!Array.prototype.some.call(document.querySelectorAll(".rc-wrap"), needsPaint)) return;
      if (state.total !== null) paintAll();
      else if (!state.pending) refreshTotal();
    });
  }).observe(document.documentElement, { childList: true, subtree: true });

  // =====================================================
  // 7. KEEP THE WIDGET ON THE PAGE WHEN THE SIDE CART REDRAWS
  // =====================================================
  var saved = [];

  var rememberWidget = function () {
    // Keep the CSS loaded even if the side cart removes the widget's <link>
    var css = 'link[rel="stylesheet"][href*="in-appjs"]';
    var link = document.querySelector(css);
    if (link && !document.head.querySelector(css)) document.head.appendChild(link.cloneNode(false));

    var found = [];
    each(document.querySelectorAll(".rc-wrap"), function (root) {
      var levels = [], node = root;
      while (node.parentElement && node.parentElement !== document.body && levels.length < 8) {
        var parent = node.parentElement;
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

  var restoreWidget = function () {
    if (!document.querySelector(".rc-wrap")) {
      saved.forEach(function (s) {
        for (var i = 0; i < s.levels.length; i++) {
          var l = s.levels[i];
          if (!l.parent.isConnected) continue;
          var before;
          if (l.next && l.next.parentNode === l.parent) before = l.next;
          else if (l.prev && l.prev.parentNode === l.parent) before = l.prev.nextSibling;
          else before = l.parent.children[l.index] || null;
          s.root.setAttribute("data-rc-restored", "1");
          l.parent.insertBefore(s.root, before);
          return;
        }
      });
    }
    paintAll();
  };

  // =====================================================
  // 8. REACT TO CART CHANGES
  // =====================================================
  var reloadWP = function () {
    if (window.webengage && window.webengage.reload) window.webengage.reload();
  };
  var timers = [];
  var onCartChange = function () {
    refreshTotal();   // update the products and the progress bar right away
    timers.forEach(clearTimeout);
    timers = [
      setTimeout(restoreWidget, 50),
      setTimeout(restoreWidget, 300),
      setTimeout(reloadWP, 500),
      setTimeout(restoreWidget, 1500),
      setTimeout(function () {
        restoreWidget();
        if (!document.querySelector(".rc-wrap")) reloadWP();
      }, 3000)
    ];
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
  // 9. ADD TO CART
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
    if (RELOAD_PAGE_AFTER_ADD) { window.location.reload(); return; }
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

  // Make the button usable again after a short message
  var resetButton = function (btn, ms) {
    setTimeout(function () {
      btn.disabled = false;
      btn.textContent = "Add to cart";
    }, ms);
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
        resetButton(btn, 2000);
        updateSideCart(variantId, productId, data);
      })
      .catch(function (err) {
        console.warn("[Recommendations] Add to cart failed:", err);
        btn.textContent = "Not available";
        resetButton(btn, 2500);
      });
  };

  // "true" = runs first, even if the side cart blocks clicks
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
    if (arrow) {
      e.preventDefault();
      slide(arrow);
    }
  }, true);

  // =====================================================
  // FOR TESTING IN THE BROWSER CONSOLE
  // =====================================================
  window.__weRewardBar = { version: 9, paintAll: paintAll, refreshTotal: refreshTotal };
  window.weCartRefresh = onCartChange;
  window.weRewardDebug = function () {
    var received = { premium: 0, affordable: 0, high: 0 };
    savedItems.forEach(function (p) { received[p.band]++; });
    console.table(savedItems.map(function (p) {
      return { range: p.band, price: p.price, title: p.title, id: p.id, inCart: isInCart(p) };
    }));
    var text = function (sel) {
      var n = document.querySelector(".rc-wrap " + sel);
      return n ? n.textContent.trim() : null;
    };
    return {
      version: 9,
      widgetOnPage: document.querySelectorAll(".rc-wrap").length,
      cartTotal: state.total,
      strategy: state.total === null ? null : strategyFor(state.total).name,
      productsReceived: received,
      productsShown: document.querySelectorAll(".rc-wrap .rc-card").length,
      progressBar: {
        visible: SHOW_PROGRESS_BAR,
        current: text(".rp-current"),
        next: text(".rp-next")
      },
      sideCartSections: cartSectionIds()
    };
  };

  refreshTotal();
})();
