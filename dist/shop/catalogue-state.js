// One definition of recent listings and available stock for the shop controls.
// Editing a listing does not affect its age: only its original createdAt counts.
var LemrixCatalogueState = (() => {
  const RECENT_DAYS = 7;
  const RECENT_MS = RECENT_DAYS * 24 * 60 * 60 * 1000;
  const clean = value => typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/g, ' ') : '';
  const key = value => clean(value).toLocaleLowerCase('en-AU');

  function createdTime(item) {
    const value = item?.createdAt;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return NaN;
    const [year, month, day] = value.slice(0, 10).split('-').map(Number);
    // Date.parse accepts impossible dates such as February 30 by rolling over.
    // Such a record must not acquire a NEW badge or displace a valid listing.
    const calendar = new Date(Date.UTC(year, month - 1, day));
    if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) return NaN;
    return Date.parse(value);
  }

  function isRecent(item, now = Date.now()) {
    const created = createdTime(item);
    const age = now - created;
    return Number.isFinite(now) && Number.isFinite(created) && age >= 0 && age < RECENT_MS;
  }

  function newestFirst(a, b) {
    const left = createdTime(a), right = createdTime(b);
    const leftValid = Number.isFinite(left), rightValid = Number.isFinite(right);
    if (leftValid !== rightValid) return leftValid ? -1 : 1;
    if (leftValid && left !== right) return right - left;
    return String(a?.id || a?.name || '').localeCompare(String(b?.id || b?.name || ''));
  }

  function stockCount(item) {
    if (!item || item.archived || item.reserved || item.collection === 'pre-orders' ||
        !Number.isSafeInteger(item.quantity) || item.quantity <= 0) return 0;
    if (!item.copies) return item.quantity;
    if (!Array.isArray(item.copies)) return 0;
    // canBuy also reflects checkout configuration. A temporarily disabled
    // payment provider does not mean the shop has sold its physical stock.
    const available = item.copies.filter(copy => copy && !copy.sold && !copy.reserved);
    return Math.min(item.quantity, available.length);
  }

  function stockedSetNames(items) {
    const names = new Map();
    for (const item of items) {
      const name = clean(item?.card?.set), normalized = key(name);
      if (normalized && stockCount(item) > 0 && !names.has(normalized)) names.set(normalized, name);
    }
    return [...names.values()].sort((a, b) => a.localeCompare(b, 'en-AU', {sensitivity:'base', numeric:true}));
  }

  return Object.freeze({RECENT_DAYS, RECENT_MS, createdTime, isRecent, newestFirst, stockCount, stockedSetNames});
})();
