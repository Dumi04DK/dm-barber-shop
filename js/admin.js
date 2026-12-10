(function () {
  "use strict";

  var STORAGE_KEY = "dm_admin_key";
  var TZ_OFFSET_MIN = 120; // Africa/Johannesburg, UTC+2, no DST (matches lib/data.js)

  var gate = document.getElementById("admin-gate");
  var app = document.getElementById("admin-app");
  var keyInput = document.getElementById("admin-key-input");
  var gateError = document.getElementById("admin-gate-error");
  var content = document.getElementById("admin-content");
  var summary = document.getElementById("admin-summary");
  var rangeBar = document.getElementById("admin-ranges");
  var monthInput = document.getElementById("admin-month");
  var searchInput = document.getElementById("admin-search");
  var barberSelect = document.getElementById("admin-barber");

  var currentKey = "";
  var allBookings = [];
  var shopBarbers = []; // every barber the shop has, so the filter lists them even with no bookings
  var view = { range: "upcoming" };

  var savedKey = null;
  try { savedKey = localStorage.getItem(STORAGE_KEY); } catch (e) { /* ignore */ }

  monthInput.value = today().slice(0, 7);

  document.getElementById("admin-signin").addEventListener("click", function () {
    var key = keyInput.value.trim();
    if (!key) return;
    load(key);
  });
  keyInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") document.getElementById("admin-signin").click();
  });

  document.getElementById("admin-refresh").addEventListener("click", function () { load(currentKey); });
  document.getElementById("admin-signout").addEventListener("click", function () {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    currentKey = "";
    allBookings = [];
    app.style.display = "none";
    gate.style.display = "block";
    keyInput.value = "";
  });

  rangeBar.addEventListener("click", function (e) {
    var btn = e.target.closest("button[data-range]");
    if (!btn) return;
    view.range = btn.getAttribute("data-range");
    if (view.range === "month" && !monthInput.value) monthInput.value = today().slice(0, 7);
    render();
  });
  monthInput.addEventListener("change", function () {
    if (!monthInput.value) return;
    view.range = "month";
    render();
  });
  searchInput.addEventListener("input", render);
  barberSelect.addEventListener("change", render);

  // The barber list is public (same data the booking page uses).
  fetch("/api/catalog")
    .then(function (r) { return r.json(); })
    .then(function (d) {
      shopBarbers = (d.barbers || []).map(function (b) { return b.name; });
      fillBarbers();
      if (currentKey) render();
    })
    .catch(function () { /* fall back to barbers found in bookings */ });

  if (savedKey) load(savedKey);

  function load(key) {
    gateError.style.display = "none";
    fetch("/api/admin-bookings?key=" + encodeURIComponent(key))
      .then(function (r) { return r.json().then(function (data) { return { ok: r.ok, status: r.status, data: data }; }); })
      .then(function (res) {
        if (!res.ok) {
          if (gate.style.display !== "none") {
            gateError.textContent = res.data.error || "Sign-in failed.";
            gateError.style.display = "block";
          } else {
            content.innerHTML = '<div class="admin-empty">' + escapeHTML(res.data.error || "Couldn't load bookings.") + "</div>";
            summary.innerHTML = "";
          }
          return;
        }
        try { localStorage.setItem(STORAGE_KEY, key); } catch (e) { /* ignore */ }
        currentKey = key;
        gate.style.display = "none";
        app.style.display = "block";
        allBookings = res.data.bookings || [];
        fillBarbers();
        render();
      })
      .catch(function () {
        gateError.textContent = "Network error. Please try again.";
        gateError.style.display = "block";
      });
  }

  function fillBarbers() {
    var selected = barberSelect.value;
    var names = knownBarbers();
    barberSelect.innerHTML = '<option value="">All barbers</option>' +
      names.map(function (n) { return '<option value="' + escapeHTML(n) + '">' + escapeHTML(n) + "</option>"; }).join("");
    if (names.indexOf(selected) !== -1) barberSelect.value = selected;
  }

  // All shop barbers plus any name found on a booking (e.g. a barber who has since left).
  function knownBarbers() {
    var names = shopBarbers.slice();
    allBookings.forEach(function (b) { if (b.barber && names.indexOf(b.barber) === -1) names.push(b.barber); });
    return names.sort();
  }

  // ---- dates (shop time, Africa/Johannesburg) ----
  function today() {
    return new Date(Date.now() + TZ_OFFSET_MIN * 60000).toISOString().slice(0, 10);
  }
  function addDays(dateStr, n) {
    var d = new Date(dateStr + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function weekStart(dateStr) {
    var dow = new Date(dateStr + "T00:00:00Z").getUTCDay(); // 0 = Sunday
    return addDays(dateStr, -((dow + 6) % 7)); // week runs Monday to Sunday
  }
  function fmtDay(dateStr) {
    return new Date(dateStr + "T00:00:00Z").toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  }
  function fmtMonth(ym) {
    return new Date(ym + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  }
  function money(n) {
    return "R" + String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  // Returns { label, test(dateStr) } for the active date range.
  function rangeFilter() {
    var t = today();
    switch (view.range) {
      case "today":
        return { label: "Today", test: function (d) { return d === t; } };
      case "tomorrow":
        var tm = addDays(t, 1);
        return { label: "Tomorrow", test: function (d) { return d === tm; } };
      case "week":
        var ws = weekStart(t), we = addDays(ws, 6);
        return { label: "This week (" + fmtDay(ws) + " – " + fmtDay(we) + ")", test: function (d) { return d >= ws && d <= we; } };
      case "month":
        var ym = monthInput.value || t.slice(0, 7);
        return { label: fmtMonth(ym), test: function (d) { return d.slice(0, 7) === ym; } };
      case "all":
        return { label: "All bookings", test: function () { return true; } };
      default:
        return { label: "Upcoming", test: function (d) { return d >= t; } };
    }
  }

  function render() {
    // highlight the active range chip
    Array.prototype.forEach.call(rangeBar.querySelectorAll("button[data-range]"), function (b) {
      b.classList.toggle("active", b.getAttribute("data-range") === view.range);
    });

    var range = rangeFilter();
    var q = searchInput.value.trim().toLowerCase();
    var barber = barberSelect.value;
    var t = today();

    var filtered = allBookings.filter(function (b) {
      if (!range.test(b.date)) return false;
      if (barber && b.barber !== barber) return false;
      if (q) {
        var hay = [b.customerName, b.phone, b.email, b.service, b.barber, b.notes].join(" ").toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    renderSummary(filtered, range.label, !!(q || barber), t);

    if (!filtered.length) {
      content.innerHTML = '<div class="admin-empty">No bookings to show.</div>';
      return;
    }

    var rows = filtered
      .map(function (b) {
        return (
          "<tr>" +
          "<td>" + b.date + (b.date === t ? ' <span style="color:var(--gold-light);font-size:0.75rem;">(today)</span>' : "") + "</td>" +
          "<td>" + b.time + (b.afterHours ? ' <span style="color:var(--rust-light);font-size:0.75rem;">(after-hours)</span>' : "") + "</td>" +
          "<td>" + escapeHTML(b.service) + "</td>" +
          "<td>" + escapeHTML(b.barber) + "</td>" +
          "<td>" + escapeHTML(b.customerName) + (b.visitNumber ? ' <span style="color:rgba(245,240,230,0.5);font-size:0.75rem;">(visit #' + b.visitNumber + ")</span>" : "") + "</td>" +
          "<td>R" + b.totalPrice +
            (b.afterHoursFee ? ' <span style="color:rgba(245,240,230,0.5);font-size:0.75rem;">(+R' + b.afterHoursFee + " after-hours)</span>" : "") +
            (b.loyaltyDiscount ? ' <span style="color:var(--gold-light);font-size:0.75rem;">(-R' + b.loyaltyDiscount + " loyalty)</span>" : "") +
            "</td>" +
          "<td><a style=\"color:var(--gold-light);\" href=\"tel:" + escapeHTML(b.phone) + "\">" + escapeHTML(b.phone) + "</a></td>" +
          "<td><a style=\"color:var(--gold-light);\" href=\"mailto:" + escapeHTML(b.email) + "\">" + escapeHTML(b.email) + "</a></td>" +
          '<td class="notes">' + escapeHTML(b.notes || "—") + "</td>" +
          "</tr>"
        );
      })
      .join("");

    content.innerHTML =
      '<table class="admin-table"><thead><tr>' +
      "<th>Date</th><th>Time</th><th>Service</th><th>Barber</th><th>Customer</th><th>Price</th><th>Phone</th><th>Email</th><th>Notes</th>" +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
  }

  function renderSummary(list, label, isFiltered, t) {
    var total = 0;
    var perBarber = {};
    var allPast = list.length > 0;
    list.forEach(function (b) {
      var price = Number(b.totalPrice) || 0;
      total += price;
      var p = perBarber[b.barber] || (perBarber[b.barber] = { count: 0, sum: 0 });
      p.count += 1;
      p.sum += price;
      if (b.date >= t) allPast = false;
    });

    var n = list.length;
    var word = allPast ? "total" : "expected";
    var html =
      '<div class="admin-total">' + escapeHTML(label) + (isFiltered ? " (filtered)" : "") + ": <strong>" +
      n + (n === 1 ? " booking" : " bookings") + "</strong>, <strong>" + money(total) + "</strong> " + word + "</div>";

    var names = knownBarbers();
    Object.keys(perBarber).forEach(function (n) { if (names.indexOf(n) === -1) names.push(n); });
    // Everyone is listed (zero included) so you can see who is free in this range.
    if (!barberSelect.value && names.length > 1) {
      html += '<div class="admin-by-barber">' + names.map(function (name) {
        var p = perBarber[name] || { count: 0, sum: 0 };
        return "<span>" + escapeHTML(name) + ": " + p.count + " · " + money(p.sum) + "</span>";
      }).join("") + "</div>";
    }
    summary.innerHTML = html;
  }

  function escapeHTML(text) {
    return String(text == null ? "" : text).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
})();
