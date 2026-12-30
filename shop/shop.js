const products = [
  [
    "Gayo",
    "Aceh",
    "Cokelat, gula aren",
    100000,
    "#fce5ca",
    "#ffad40",
    "#692a21",
  ],
  ["Kintamani", "Bali", "Jeruk, madu", 125000, "#d6e9ff", "#2357bc", "#fff3cd"],
  [
    "Toraja",
    "Sulawesi",
    "Karamel, rempah",
    110000,
    "#dcebd9",
    "#145646",
    "#fff6cc",
  ],
  [
    "Bajawa",
    "Flores",
    "Kacang, kakao",
    105000,
    "#f9dbd9",
    "#ed684e",
    "#572125",
  ],
].map(([name, origin, flavor, price, bg, pack, print], id) => ({
  id,
  name,
  origin,
  flavor,
  price,
  bg,
  pack,
  print,
}));

const main = document.querySelector("main");
const rupiah = (value) => "Rp" + value.toLocaleString("id-ID");
const vouchers = await fetch("/api/coupons")
  .then((response) => (response.ok ? response.json() : null))
  .catch(() => null);
const key = "lereng-cart-v1";
let stored;
try {
  stored = JSON.parse(localStorage.getItem(key));
} catch {}
const cart = products.map(({ id }) => {
  const n = stored?.cart?.[id];
  return Number.isInteger(n) && n > 0 && n <= 99 ? n : 0;
});
const selected = new Set(
  Object.keys(vouchers || {}).filter((code) => stored?.codes?.includes(code)),
);
let filter = "Semua";
let sending = false;
let failure = "";
let receipt;

function landscape(canvas) {
  const hero = canvas.closest(".hero");
  const ctx = canvas.getContext("2d");
  const width = (canvas.width = hero ? 1800 : 360);
  const height = (canvas.height = hero ? 550 : 260);
  ctx.scale(width / 1000, height / 400);
  const mobile = hero && innerWidth <= 850;
  const colors = hero
    ? ["#9abedb", "#679cc8", "#3978a9", "#245a89", "#133d64"]
    : ["#fff3da99", "#ffffff77", "#0002", "#0003", canvas.dataset.ink];
  ctx.fillStyle = "#ffcc69";
  ctx.beginPath();
  ctx.ellipse(
    hero ? 766 : 600,
    hero ? 137 : 149,
    hero ? ((70 * canvas.clientHeight) / canvas.clientWidth) * 2.5 : 126,
    hero ? 70 : 126,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  colors.forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 400);
    for (let x = 0; x <= 1000; x++) {
      const peak = Math.abs(x - [660, 865, 605, 990, 485][i]);
      const y =
        78 +
        i * 67 +
        Math.min(peak * 0.62, 175) +
        12 * Math.sin(x * 0.027 + i) +
        3 * Math.sin(x * 0.12) -
        (i > 1 ? 105 : 0) +
        (hero && !mobile ? Math.max(0, 535 - x) * 0.86 : 0);
      ctx.lineTo(x, y);
      if (hero && i >= 3 && x % 9 === 0) {
        const top = y - 12 - 22 * Math.abs(Math.sin(x * 63));
        ctx.lineTo(x + 4, top);
        ctx.lineTo(x + 8, y + 4);
      }
    }
    ctx.lineTo(1000, 400);
    ctx.fill();
  });
}

function photo(p) {
  return `<div class="photo" aria-hidden="true" style="--bg:${p.bg};--pack:${p.pack};--print:${p.print}">
    <div class="bag"><strong>Lereng</strong><small>${p.name}</small><canvas data-ink="${p.print}"></canvas></div></div>`;
}
function catalog() {
  return `<section class="hero"><canvas aria-hidden="true"></canvas>
    <h1>Kopi dari lereng<br>Nusantara.</h1>
    <p>Pilih biji kopi favoritmu dan hemat hingga Rp110.000.</p>
    <a class="btn" href="/kupon">Lihat kupon <span>→</span></a></section>
    <div class="line heading"><h2>Pilihan kopi</h2><div class="filters">
    ${["Semua", "Sumatra", "Bali", "Sulawesi", "Flores"]
      .map(
        (region) =>
          `<button data-filter="${region}" aria-pressed="${filter === region}">${region}</button>`,
      )
      .join("")}
    </div></div><div class="products">${products
      .filter(
        (p) =>
          filter === "Semua" || (p.id === 0 ? "Sumatra" : p.origin) === filter,
      )
      .map(
        (p) =>
          `<article>${photo(p)}<h3>${p.origin} ${p.name}</h3>
      <p class="muted">${p.flavor} · 200 g</p>
      <div class="line price"><strong>${rupiah(p.price)}</strong>
      <button class="plus" data-add="${p.id}" aria-label="Tambah ${p.name} ke keranjang">+</button></div></article>`,
      )
      .join("")}</div>`;
}

function coupons() {
  return (
    `<p>Kedua kupon bisa dipakai bersamaan.</p>` +
    Object.entries(vouchers)
      .map(
        ([code, value]) =>
          `<div class="ticket line ${selected.has(code) ? "active" : ""}"><div><h3>${code}</h3>Potongan ${rupiah(value)}</div>
    <button class="outline" data-code="${code}" aria-pressed="${selected.has(code)}">${selected.has(code) ? "Lepas" : "Pakai"}</button></div>`,
      )
      .join("")
  );
}

function cartTotal() {
  return products.reduce((sum, p) => sum + p.price * cart[p.id], 0);
}

function basket() {
  const checkout = location.pathname === "/checkout";
  const picking = location.pathname === "/kupon";
  const subtotal = cartTotal();
  const savings = [...selected].reduce((sum, c) => sum + vouchers[c], 0);
  const title = picking ? "Kupon belanja" : checkout ? "Checkout" : "Keranjang";
  const back =
    checkout || (picking && subtotal)
      ? '<a class="back link" href="/keranjang">← Keranjang</a>'
      : '<a class="back link" href="/">← Produk</a>';
  const items = products
    .filter((p) => cart[p.id])
    .map(
      (p) => `<div class="row">
    ${photo(p)}<div class="grow"><h3>${p.origin} ${p.name}</h3><p class="muted">200 g × ${cart[p.id]}</p>
    <strong>${rupiah(cart[p.id] * p.price)}</strong></div>
    ${
      checkout
        ? ""
        : `<div class="qty"><button data-remove="${p.id}" aria-label="Kurangi ${p.name}">−</button>${cart[p.id]}
    <button data-more="${p.id}" aria-label="Tambah ${p.name}" ${cart[p.id] >= 99 ? "disabled" : ""}>+</button></div>`
    }</div>`,
    )
    .join("");
  if (!subtotal && !picking)
    return (
      back +
      '<h1>Keranjang masih kosong</h1><div class="actions"><a href="/" class="btn">Pilih kopi</a></div>'
    );
  return `${back}<h1>${title}</h1><div class="layout"><section>
    ${picking ? coupons() : items}
    ${
      failure
        ? `<div role="alert" class="message"><h3>Checkout gagal</h3><p>${failure}</p>
      <div class="actions"><a class="link" href="/kupon">Ubah kupon</a></div></div>`
        : ""
    }
    </section><aside><h3>Ringkasan belanja</h3>
    <div class="line">Subtotal <strong>${rupiah(subtotal)}</strong></div>
    ${[...selected].map((code) => `<div class="line">${code}<span>−${rupiah(vouchers[code])}</span></div>`).join("")}
    ${picking ? "" : '<a class="link" href="/kupon">Pilih atau ubah kupon</a>'}
    <div class="line total">Estimasi total <strong>${rupiah(Math.max(0, subtotal - savings))}</strong></div>
    ${
      !subtotal
        ? '<a href="/" class="btn">Pilih kopi</a>'
        : picking
          ? '<a href="/keranjang" class="btn">Kembali ke keranjang</a>'
          : checkout
            ? `<button class="btn" id="order" ${sending ? "disabled" : ""}>${sending ? "Memproses…" : "Buat pesanan"}</button><p class="muted">Transaksi uji tanpa pembayaran asli.</p>`
            : '<a class="btn" href="/checkout">Lanjut checkout →</a>'
    }</aside></div>`;
}

function render() {
  document.querySelector("#count").textContent = cart.reduce(
    (a, b) => a + b,
    0,
  );
  for (const link of document.querySelectorAll("nav a:not(.brand)"))
    link.toggleAttribute("aria-current", link.pathname === location.pathname);
  if (!vouchers) {
    main.innerHTML =
      '<p role="alert">Harga kupon gagal dimuat. <a class="link" href="">Coba lagi</a></p>';
    return;
  }
  main.innerHTML = location.pathname === "/" ? catalog() : basket();
  main.querySelectorAll("canvas").forEach(landscape);
  try {
    localStorage.setItem(key, JSON.stringify({ cart, codes: [...selected] }));
  } catch {}
}
async function order() {
  sending = true;
  failure = "";
  render();
  const id =
    "ORD-" +
    crypto.getRandomValues(new Uint32Array(1))[0].toString(16).toUpperCase();
  try {
    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: id,
        customerRef: "shop-guest",
        amount: cartTotal(),
        couponCodes: [...selected],
      }),
    });
    const data = await response.json();
    if (response.ok && data.status === "confirmed") {
      receipt = data.amount;
      cart.fill(0);
      selected.clear();
    } else {
      failure =
        data.code === "NEGATIVE_CHECKOUT_TOTAL"
          ? "Total pesanan gagal dihitung. Coba lepas salah satu kupon."
          : "Pesanan belum berhasil dibuat. Periksa keranjang dan coba lagi.";
    }
  } catch {
    failure = "Koneksi terputus. Periksa jaringan dan coba lagi.";
  } finally {
    sending = false;
    render();
  }
  if (receipt !== undefined)
    main.innerHTML = `<h1>Pesanan berhasil</h1><p class="message">${id} · Total ${rupiah(receipt)}</p><a class="btn" href="/">Belanja lagi</a>`;
  main.querySelector(".message")?.scrollIntoView({ block: "center" });
}
main.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button || sending) return;
  const { filter: region, add, more, remove, code } = button.dataset;
  if (button.id === "order") return order();
  if (region) filter = region;
  if (code) selected.has(code) ? selected.delete(code) : selected.add(code);
  if (remove !== undefined) cart[remove]--;
  if (more !== undefined) cart[more]++;
  if (add !== undefined) cart[add] = Math.min(99, cart[add] + 1);
  render();
  if (add !== undefined) location.assign("/keranjang");
});
render();
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
