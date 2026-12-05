// Shop-wide choices are edited by staff, including choices that no listing uses yet.
window.LemrixTaxonomy = (() => {
  const fields = {
    category: ['category', 60, ['Singles', 'Slabs', 'Packs', 'Accessories']],
    set: ['set', 120],
    series: ['era / series', 100],
    grader: ['grading company', 24, ['PSA', 'CGC', 'BGS', 'ARK']],
    language: ['language', 40, ['English', 'Japanese', 'Korean', 'Chinese', 'Chinese (Simplified)', 'Chinese (Traditional)', 'Thai', 'Indonesian', 'French', 'German', 'Italian', 'Spanish', 'Portuguese', 'Latin American Spanish', 'Dutch', 'Russian', 'Polish', 'Other']],
    itemCondition: ['item condition', 80, ['Near mint', 'Lightly played', 'Moderately played', 'Heavily played', 'Damaged', 'Sealed']]
  };
  const normalize = value => String(value || '').normalize('NFKC').trim().toLowerCase();
  const addOption = '__lemrix_add_choice__';
  const setControls = new WeakMap(), setSelections = new WeakMap();
  const automaticMetadata = new WeakMap(), manualMetadata = new WeakSet(), applyingMetadata = new WeakSet();
  let stored = {}, loading, loaded = false, source, previous, dialogVersion = 0;
  const dialog = document.getElementById('add-choice');
  const form = dialog.querySelector('form');
  const input = form.elements.choice;
  const status = form.querySelector('[role="status"]');
  const save = form.querySelector('[type="submit"]');
  function choices(field, current) {
    const directory = window.LemrixSets || [];
    let defaults = fields[field][2] || [];
    if (field === 'set') defaults = directory.map(set => set.name);
    if (field === 'series') defaults = directory.map(set => set.series);
    const fromListings = products.map(item => field === 'category' ? item.category : item.card?.[field]);
    const options = new Map();
    for (const value of [...defaults, ...fromListings, ...(stored[field] || []), current]) {
      if (value && value !== addOption && !options.has(normalize(value))) options.set(normalize(value), value);
    }
    return options;
  }
  function fill(select, field, current) {
    const options = choices(field, current);
    // The full reference belongs in the searchable staff picker. Keep the
    // ordinary select short, with current, stocked and custom shop choices.
    const shopSets = new Set([...products.map(item => item.card?.set), ...(stored.set || []), current].filter(Boolean).map(normalize));
    const values = [...options.values()].filter(value => field !== 'set' || shopSets.has(normalize(value)));
    const placeholder = field === 'category' ? [] : [new Option('Choose ' + fields[field][0], '')];
    select.replaceChildren(...placeholder, ...values.map(value => new Option(value, value)), new Option('+ Add ' + fields[field][0], addOption));
    select.value = options.get(normalize(current || '')) || (field === 'category' ? 'Singles' : '');
    select.dataset.choiceValue = select.value;
  }
  function related(select, field) {
    if (select.form) return select.form.elements.namedItem(field);
    if (!select.dataset.productId) return null;
    return document.querySelector('[data-product-id="' + CSS.escape(select.dataset.productId) + '"][data-shop-field="card.' + field + '"]');
  }
  function directoryMatch(value, language) {
    const matches = (window.LemrixSets || []).filter(set => normalize(set.name) === normalize(value));
    return matches.find(set => normalize(set.language) === normalize(language)) || (matches.length === 1 ? matches[0] : null);
  }
  function setDetails(select, before, record) {
    if (!record) return;
    const oldLanguage = related(select, 'language')?.value;
    const old = directoryMatch(before, oldLanguage);
    for (const field of ['language', 'series']) {
      const input = related(select, field);
      if (!input || input.disabled || !record[field]) continue;
      if (manualMetadata.has(input)) continue;
      // Update matching old metadata or a default/photo suggestion. A field
      // the owner deliberately changed stays theirs, even while searching.
      const automatic = automaticMetadata.get(input) === input.value && !manualMetadata.has(input);
      const belongsToOldSet = old && normalize(input.value) === normalize(old[field]) && !manualMetadata.has(input);
      if (input.value && !automatic && !belongsToOldSet) continue;
      if (normalize(input.value) === normalize(record[field])) continue;
      selectValue(input, record[field]);
      applyingMetadata.add(input);
      input.dispatchEvent(new Event('change', {bubbles:true}));
      input.dispatchEvent(new Event('input', {bubbles:true}));
      applyingMetadata.delete(input);
    }
  }
  function mountSetSearch(select) {
    const mount = () => {
      if (!select.isConnected || setControls.has(select)) return;
      const wrap = document.createElement('span');
      wrap.className = 'set-field';
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'set-search-button'; button.textContent = 'Search';
      button.setAttribute('aria-label', 'Search set database');
      button.setAttribute('aria-haspopup', 'dialog');
      button.disabled = select.disabled;
      button.onclick = () => { if (select.isConnected && !select.disabled) openSetSearch(select); };
      select.before(wrap); wrap.append(select, button);
      setControls.set(select, button);
      const observer = new MutationObserver(() => { button.disabled = select.disabled; });
      observer.observe(select, {attributes:true, attributeFilter:['disabled']});
    };
    if (select.isConnected) mount(); else queueMicrotask(mount);
  }
  let setDialog, setQuery, setLanguage, setResults, setStatus, setSource;
  const searchText = value => normalize(value).normalize('NFKD').replace(/\p{M}/gu, '').replace(/[’'‐‑–—-]/g, ' ').replace(/\s+/g, ' ');
  function searchSets(query, language) {
    const tokens = searchText(query).split(' ').filter(Boolean);
    return (window.LemrixSets || []).filter(set => {
      if (language && normalize(set.language) !== normalize(language)) return false;
      const text = searchText([set.name, set.id, set.code, set.series, set.language, ...(set.aliases || [])].join(' '));
      return tokens.every(token => text.includes(token));
    }).sort((a, b) => Number(b.year || 0) - Number(a.year || 0) || a.name.localeCompare(b.name));
  }
  function closeSetSearch() { setDialog.close(); }
  function chooseSet(record) {
    const select = setSource;
    if (!select?.isConnected || select.disabled) { closeSetSearch(); return; }
    setSelections.set(select, {record, previous:select.value});
    selectValue(select, record.name);
    select.dispatchEvent(new Event('change', {bubbles:true}));
    select.dispatchEvent(new Event('input', {bubbles:true}));
    closeSetSearch();
  }
  function renderSets() {
    const matches = searchSets(setQuery.value, setLanguage.value), visible = matches.slice(0, 60);
    setResults.replaceChildren();
    for (const record of visible) {
      const li = document.createElement('li'), button = document.createElement('button');
      const name = document.createElement('strong'), details = document.createElement('span');
      button.type = 'button'; name.textContent = record.name;
      details.textContent = [record.series, record.language, record.code].filter(Boolean).join(' · ');
      button.append(name, details); button.onclick = () => chooseSet(record);
      li.append(button); setResults.append(li);
    }
    setStatus.textContent = !matches.length ? 'No matching sets. Try another name or code, or add a custom set.'
      : matches.length > visible.length ? 'Showing ' + visible.length + ' of ' + matches.length + ' sets. Type to narrow your search.'
      : matches.length + (matches.length === 1 ? ' matching set' : ' matching sets');
  }
  function buildSetSearch() {
    setDialog = document.createElement('dialog');
    setDialog.id = 'staff-set-search'; setDialog.className = 'set-picker';
    setDialog.setAttribute('aria-labelledby', 'staff-set-title');
    const header = document.createElement('header'), title = document.createElement('h2'), close = document.createElement('button');
    title.id = 'staff-set-title'; title.textContent = 'Find a set';
    close.type = 'button'; close.className = 'set-picker-close'; close.textContent = '×'; close.setAttribute('aria-label', 'Close set search'); close.onclick = closeSetSearch;
    header.append(title, close);
    const tools = document.createElement('div'); tools.className = 'set-picker-tools';
    const queryLabel = document.createElement('label'), languageLabel = document.createElement('label');
    queryLabel.append('Set name or code'); languageLabel.append('Language');
    setQuery = document.createElement('input'); setQuery.type = 'search'; setQuery.autocomplete = 'off'; setQuery.placeholder = 'e.g. Fusion Strike or sv5';
    setLanguage = document.createElement('select');
    queryLabel.append(setQuery); languageLabel.append(setLanguage); tools.append(queryLabel, languageLabel);
    setStatus = document.createElement('p'); setStatus.className = 'set-picker-status'; setStatus.setAttribute('role', 'status'); setStatus.setAttribute('aria-live', 'polite');
    setResults = document.createElement('ul'); setResults.className = 'set-picker-results'; setResults.setAttribute('aria-label', 'Matching sets');
    const footer = document.createElement('footer'), custom = document.createElement('button');
    const note = document.createElement('small'); note.textContent = 'The full set database is available only in the shop editor.';
    custom.type = 'button'; custom.className = 'set-picker-custom'; custom.textContent = 'Add a custom set';
    custom.onclick = () => {
      const select = setSource, value = setQuery.value.trim();
      if (!select?.isConnected || select.disabled) { closeSetSearch(); return; }
      closeSetSearch(); openChoice(select, 'set', value);
    };
    footer.append(note, custom); setDialog.append(header, tools, setStatus, setResults, footer); document.body.append(setDialog);
    setQuery.addEventListener('input', renderSets); setLanguage.addEventListener('change', renderSets);
    setQuery.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown') { const first = setResults.querySelector('button'); if (first) { event.preventDefault(); first.focus(); } }
      if (event.key === 'Enter') { event.preventDefault(); if (searchSets(setQuery.value, setLanguage.value).length === 1) chooseSet(searchSets(setQuery.value, setLanguage.value)[0]); }
    });
    setResults.addEventListener('keydown', event => {
      if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
      const buttons = [...setResults.querySelectorAll('button')], index = buttons.indexOf(document.activeElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : index + (event.key === 'ArrowDown' ? 1 : -1);
      event.preventDefault(); if (next < 0) setQuery.focus(); else buttons[Math.min(buttons.length - 1, next)]?.focus();
    });
    setDialog.addEventListener('close', () => {
      const select = setSource; setSource = null;
      if (!dialog.open && select?.isConnected && !select.disabled) (setControls.get(select) || select).focus();
    });
  }
  function openSetSearch(select) {
    if (!setDialog) buildSetSearch();
    setSource = select; setQuery.value = '';
    const languages = [...new Set((window.LemrixSets || []).map(set => set.language).filter(Boolean))].sort();
    setLanguage.replaceChildren(new Option('All languages', ''), ...languages.map(value => new Option(value, value)));
    setLanguage.value = languages.includes(related(select, 'language')?.value) ? related(select, 'language').value : '';
    renderSets(); setDialog.showModal(); setQuery.focus();
  }
  function openChoice(select, field, initial = '') {
    dialogVersion++;
    previous = select.dataset.choiceValue; select.value = previous; source = select;
    const [label, max] = fields[field];
    dialog.querySelector('h2').textContent = 'Add ' + label;
    input.maxLength = max; input.value = initial; input.setCustomValidity('');
    status.textContent = ''; save.disabled = false;
    dialog.showModal(); input.focus();
  }
  function selectValue(select, value) {
    if (!select.dataset.taxonomy) return;
    fill(select, select.dataset.taxonomy, value);
    if (['language', 'series'].includes(select.dataset.taxonomy)) automaticMetadata.set(select, select.value);
  }
  function refresh() {
    for (const select of document.querySelectorAll('select[data-taxonomy]')) {
      fill(select, select.dataset.taxonomy, select.value);
    }
  }
  function load() {
    if (loaded || loading) return;
    loading = fetch('/api/taxonomy', {credentials:'same-origin', cache:'no-store'})
      .then(async response => {
        if (!response.ok) return;
        const options = await response.json();
        // An add request can finish while this earlier read is in flight.
        if (!loaded) { stored = options; loaded = true; refresh(); }
      }).catch(() => {}).finally(() => { loading = null; });
  }
  function attach(select, field, current) {
    if (!Object.hasOwn(fields, field)) return;
    fill(select, field, current);
    if (['language', 'series'].includes(field)) { automaticMetadata.delete(select); manualMetadata.delete(select); }
    if (!select.dataset.taxonomy) {
      select.dataset.taxonomy = field;
      select.addEventListener('input', event => {
        if (select.value === addOption) event.stopImmediatePropagation();
      }, true);
      select.addEventListener('change', event => {
        if (select.value !== addOption) {
          if (['language', 'series'].includes(field) && !applyingMetadata.has(select)) manualMetadata.add(select);
          if (field === 'set') {
            const picked = setSelections.get(select); setSelections.delete(select);
            setDetails(select, picked?.previous ?? select.dataset.choiceValue, picked?.record || directoryMatch(select.value, related(select, 'language')?.value));
          }
          select.dataset.choiceValue = select.value; return;
        }
        event.stopImmediatePropagation();
        openChoice(select, field);
      }, true);
    }
    if (field === 'set') mountSetSearch(select);
    load();
  }
  // The select restores its previous value before the modal opens, including on Escape.
  dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { if (!dialog.open) { source?.focus(); source = null; } });
  input.oninput = () => input.setCustomValidity('');
  form.onsubmit = async event => {
    event.preventDefault();
    const select = source, version = dialogVersion;
    if (!select || save.disabled) return;
    const field = select.dataset.taxonomy, value = input.value.trim();
    if (!value) { input.setCustomValidity('Enter a name.'); input.reportValidity(); return; }
    // Reuse existing spelling for a choice that already exists, including seeded choices.
    let canonical = choices(field, previous).get(normalize(value));
    if (!canonical) {
      status.textContent = 'Saving…'; save.disabled = true;
      try {
        const response = await fetch('/api/taxonomy', {
          method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'}, body:JSON.stringify({field, value})
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not save this choice.');
        stored = data; loaded = true; refresh();
        canonical = choices(field, previous).get(normalize(value));
      } catch (error) {
        if (version === dialogVersion && source === select) { status.textContent = error.message; save.disabled = false; }
        return;
      }
    }
    if (version !== dialogVersion || source !== select || !dialog.open || !select.isConnected) return;
    if (field === 'set') setSelections.set(select, {record:directoryMatch(canonical, related(select, 'language')?.value), previous});
    selectValue(select, canonical);
    dialog.close();
    select.dispatchEvent(new Event('change', {bubbles:true}));
    select.dispatchEvent(new Event('input', {bubbles:true}));
  };
  return {has:field => Object.hasOwn(fields, field), attach, selectValue};
})();
