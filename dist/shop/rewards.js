(() => {
  'use strict';
  const id = name => document.getElementById(name);
  const dialog = id('rewards-dialog');
  const account = id('deal-dialog');
  const notice = id('reward-notice');
  const signIn = id('reward-signin');
  const retry = id('reward-retry');
  const cartLink = id('reward-use');
  const dollars = new Intl.NumberFormat('en-AU', {style:'currency',currency:'AUD',currencyDisplay:'narrowSymbol',maximumFractionDigits:0});
  const pointsLabel = count => count.toLocaleString('en-AU') + (count === 1 ? ' Lem Point' : ' Lem Points');
  let version = 0, state = null, returnAfterSignIn = false;

  function render() {
    if (!state) return;
    const {member, points, reserved, multiplier, redemptionEnabled} = state;
    const staff = !member && Boolean(window.shopEditor?.authenticated);
    id('reward-promo').hidden = multiplier !== 2;
    signIn.hidden = member || staff;
    cartLink.hidden = !member || !redemptionEnabled;
    id('reward-balance').textContent = member ? 'Your balance · ' + pointsLabel(points) : staff ? 'Shop staff account' : '';
    id('reward-rule').textContent = member
      ? (points >= 50 ? 'You’ve unlocked ' + dollars.format(Math.floor(points/50)) + ' off.' : 'Collect 50 points to unlock $1 off.') +
        (reserved ? ' ' + pointsLabel(reserved) + ' reserved in an open checkout.' : '')
      : staff ? 'Customer accounts earn and redeem Lem Points.' : 'Sign in to earn points and unlock discounts.';
  }

  async function refresh() {
    const current = ++version;
    state = null;
    signIn.hidden = retry.hidden = cartLink.hidden = true;
    id('reward-balance').textContent = '';
    id('reward-rule').textContent = '';
    id('reward-promo').hidden = true;
    notice.textContent = 'Loading your Lem Points…';
    try {
      const response = await fetch('/api/rewards', {cache:'no-store'});
      const result = await response.json();
      if ((!response.ok && response.status !== 401) || typeof result.member !== 'boolean' || !Number.isSafeInteger(result.points) || result.points < 0)
        throw new Error('Rewards unavailable.');
      if (version !== current || !dialog.open) return;
      state = result;
      render();
      notice.textContent = '';
    } catch {
      if (version !== current || !dialog.open) return;
      notice.textContent = 'Could not load your balance. Try again.';
      retry.hidden = false;
      signIn.hidden = Boolean(window.shopEditor?.authenticated);
    }
  }

  function open() {
    if (account.open) account.close();
    if (!dialog.open) dialog.showModal();
    return refresh();
  }
  for (const button of ['nav-rewards', 'rewards-open', 'cart-rewards', 'profile-rewards','staff-rewards']) {
    id(button)?.addEventListener('click', open);
  }
  retry.addEventListener('click', refresh);
  cartLink.addEventListener('click', () => {dialog.close(); location.hash='cart';});
  signIn.addEventListener('click', () => {
    returnAfterSignIn = true;
    dialog.close();
    window.LemrixOffers.openCustomerSignIn();
  });
  account.addEventListener('close', () => { returnAfterSignIn = false; });
  window.addEventListener('lemrix-customer-session', event => {
    if (returnAfterSignIn && event.detail?.user) {
      returnAfterSignIn = false;
      queueMicrotask(open);
    } else if (dialog.open) refresh();
  });
  window.addEventListener('shop-account-change', () => {if(dialog.open)render();});
  window.addEventListener('pageshow', event => {if(event.persisted && dialog.open)refresh();});
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    version++;
    state = null;
  });
})();
