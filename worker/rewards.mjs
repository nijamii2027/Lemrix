const rewardsPrefix='store/v1/rewards/';
const passCookie='__Host-lemrix-pass';
async function passDigest(raw){return hex(await crypto.subtle.digest('SHA-256',encoder.encode(raw)));}
const membershipKey = 'store/v2/rewards/members.json';
const codePattern = /^[a-f0-9]{32}$/;

async function readPass(env, code) {
  if (typeof code !== 'string' || !codePattern.test(code)) return null;
  const id = await passDigest(code);
  const object = await env.BUCKET.get(rewardsPrefix + id + '.json');
  return object ? {code, id, ledger:await object.json()} : null;
}

async function rewardAccount(request, env) {
  const user = await verifiedCustomer(request, env);
  return typeof user?.key === 'string' && user.key ? passDigest(user.key) : null;
}

async function membershipIndex(env) {
  let object = await env.BUCKET.get(membershipKey);
  if (!object) {
    // Older account links only indexed owner -> pass. Import them before allowing
    // a recovery code to claim a pass, including links owned by absent customers.
    const prefix = rewardsPrefix + 'accounts/';
    const members = {};
    let cursor;
    do {
      const page = await env.BUCKET.list({prefix, cursor});
      for (const entry of page.objects) {
        const owner = entry.key.slice(prefix.length);
        if (!/^[a-f0-9]{64}$/.test(owner)) continue;
        const binding = await env.BUCKET.get(entry.key);
        const code = binding && (await binding.json()).code;
        if (!codePattern.test(code || '')) reject(503, 'A legacy pass could not be migrated.');
        members[owner] = code;
      }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    await env.BUCKET.put(membershipKey, JSON.stringify(members), {onlyIf:new Headers({'If-None-Match':'*'})});
    object = await env.BUCKET.get(membershipKey);
    if (!object) reject(503, 'Rewards are temporarily unavailable.');
  }
  return {members:await object.json(), etag:object.etag};
}

function otherOwner(members, owner, code) {
  return Object.entries(members).some(([key, linked]) => key !== owner && linked === code);
}

async function memberPass(env, members, owner) {
  const code = members[owner];
  if (!code) return null;
  if (otherOwner(members, owner, code)) reject(409, 'Please contact Lemrix about access to this rewards balance.');
  const wallet = await readPass(env, code);
  if (!wallet) reject(503, 'Your Lem Points balance is temporarily unavailable.');
  return wallet;
}

async function currentPass(request, env) {
  const owner = await rewardAccount(request, env);
  return owner ? linkPass(env, owner) : null;
}

async function linkPass(env, owner, wantedCode) {
  let wallet;
  for (let attempt = 0; attempt < 8; attempt++) {
    const {members, etag} = await membershipIndex(env);
    if (members[owner]) {
      if (wantedCode && members[owner] !== wantedCode) reject(409, 'This account already has a collector pass.');
      return memberPass(env, members, owner);
    }
    if (!wallet) {
      if (wantedCode) {
        wallet = await readPass(env, wantedCode);
        if (!wallet) reject(400, 'That recovery code could not be linked.');
      } else {
        const code = randomId(), id = await passDigest(code), ledger = {orders:{}};
        const made = await env.BUCKET.put(rewardsPrefix+id+'.json', JSON.stringify(ledger), {onlyIf:new Headers({'If-None-Match':'*'})});
        if (!made) continue;
        wallet = {code, id, ledger};
      }
    }
    if (otherOwner(members, owner, wallet.code)) reject(409, 'That collector pass is already linked to an account.');
    members[owner] = wallet.code;
    // One conditional write enforces both one pass per account and one account
    // per pass, even if two accounts present the same old code simultaneously.
    if (await env.BUCKET.put(membershipKey, JSON.stringify(members), {onlyIf:new Headers({'If-Match':'"'+etag+'"'})})) return wallet;
  }
  reject(503, 'Please try opening your Lem Points balance again.');
}
// The wallet is the single CAS-protected ledger for earnings and redemptions.
const lemPointsPerDollarOff = 50;
function rewardMultiplier(env, now = Date.now()) {
  const local = new Date(now + 10 * 3600000);
  if (![0,6].includes(local.getUTCDay())) return 1;
  const saturday = new Date(local.getTime() - (local.getUTCDay() === 0 ? 86400000 : 0)).toISOString().slice(0,10);
  return String(env.LEM_POINTS_DOUBLE_WEEKENDS || '').split(',').map(x=>x.trim()).includes(saturday) ? 2 : 1;
}
function rewardTotals(ledger) {
  const earned = Math.floor(Object.values(ledger?.orders || {}).reduce((sum, order) =>
    sum + Math.max(0, (order.subtotal || 0) - (order.refund || 0)) * (order.multiplier === 2 ? 2 : 1), 0) / 100);
  let spent = 0, reserved = 0;
  for (const entry of Object.values(ledger?.redemptions || {})) {
    if (entry.status === 'held') reserved += entry.points;
    if (entry.status === 'spent') spent += entry.points - (entry.restored || 0);
  }
  return {points:Math.max(0, earned - spent - reserved), reserved};
}
function rewardView(wallet, member, env) {
  const {points, reserved} = rewardTotals(wallet?.ledger);
  return {member, points, reserved, pointsPerDollarOff:lemPointsPerDollarOff,
    multiplier:rewardMultiplier(env), redemptionEnabled:checkoutMode(env)==='live'};
}
async function changeRewardLedger(env, id, change) {
  const key = rewardsPrefix + id + '.json';
  for (let i=0; i<12; i++) {
    const object = await env.BUCKET.get(key);
    if (!object) reject(503, 'Your Lem Points balance is temporarily unavailable.');
    const ledger = await object.json();
    if (!change(ledger)) return ledger;
    if (await env.BUCKET.put(key,JSON.stringify(ledger),{onlyIf:new Headers({'If-Match':'"'+object.etag+'"'})})) return ledger;
  }
  reject(503, 'Your Lem Points balance is busy. Please try again.');
}
async function holdRewardPoints(env, quote) {
  if (!quote.redeemPoints) return;
  await changeRewardLedger(env,quote.pass,ledger=>{
    const entries = ledger.redemptions ||= {};
    const previous = entries[quote.attempt];
    if (previous) {
      if (previous.points !== quote.redeemPoints || previous.status !== 'held') reject(409,'This rewards checkout has ended. Start again.');
      return false;
    }
    if (rewardTotals(ledger).points < quote.redeemPoints) reject(409,'Not enough available Lem Points. Refresh your cart.');
    entries[quote.attempt] = {points:quote.redeemPoints,status:'held',expires:quote.expires};
    return true;
  });
}
async function releaseRewardPoints(env, quote) {
  if (!quote?.redeemPoints) return;
  await changeRewardLedger(env,quote.pass,ledger=>{
    const entries = ledger.redemptions ||= {};
    const previous = entries[quote.attempt];
    if (previous?.status === 'spent' || previous?.status === 'released') return false;
    entries[quote.attempt] = {points:quote.redeemPoints,status:'released',expires:quote.expires};
    return true;
  });
}
async function settleRewardPoints(env, quote, refunded) {
  if (!quote.pass) return;
  const net = quote.subtotal - (quote.discountCents || 0);
  await changeRewardLedger(env,quote.pass,ledger=>{
    const orders = ledger.orders ||= {};
    const old = orders[quote.attempt] || {};
    const refund = Math.max(old.refund || 0, Math.min(refunded,net));
    const multiplier = quote.multiplier === 2 ? 2 : 1;
    orders[quote.attempt] = {...old,subtotal:net,refund,multiplier};
    if (quote.redeemPoints) {
      const entries = ledger.redemptions ||= {};
      const previous = entries[quote.attempt];
      if (!previous || previous.points !== quote.redeemPoints || !['held','spent'].includes(previous.status)) reject(409,'Rewards payment needs review.');
      // Cash refunds restore the corresponding proportion of redeemed points.
      entries[quote.attempt] = {...previous,status:'spent',restored:Math.min(quote.redeemPoints, Math.floor(quote.redeemPoints * refund / net))};
    }
    return true;
  });
}
async function refreshRewardHolds(env, initial, wallet) {
  if (!wallet || checkoutMode(env)!=='live') return wallet;
  const due = Object.entries(wallet.ledger.redemptions || {}).filter(([id,r])=>attemptId.test(id)&&r.status==='held'&&r.expires<=Date.now()/1000).slice(0,6);
  if (!due.length) return wallet;
  await Promise.allSettled(due.map(([id])=>checkoutState(env,initial,id,true)));
  return await readPass(env,wallet.code) || wallet;
}
async function rewardsRoute(request,env,url,initial) {
  const action=url.pathname.slice('/api/rewards'.length);
  if(request.method==='POST')requireTrustedOrigin(request,url);
  const owner = await rewardAccount(request, env);
  if (!owner) {
    if (request.method === 'GET' && action === '') return json({...rewardView(null, false, env), signedOut:true}, 401);
    reject(401, 'Sign in to your customer account to use Lem Points.');
  }
  if (request.method === 'POST' && (action === '/join' || action === '/recover')) {
    const body = await readForm(request);
    let wantedCode;
    if (action === '/recover') {
      wantedCode = typeof body.code === 'string' ? body.code.replace(/[\s-]/g,'').toLowerCase() : '';
      if (!codePattern.test(wantedCode)) reject(400, 'Enter your collector pass recovery code.');
    } else if (body.useDevicePass === true) {
      wantedCode = readCookie(request, passCookie);
      if (!codePattern.test(wantedCode || '')) reject(400, 'The previous pass could not be found on this device.');
    }
    const wallet = await linkPass(env, owner, wantedCode);
    return json(rewardView(wallet, true, env), 200, {'Set-Cookie':shopCookie(passCookie, '', 0)});
  }
  if(request.method!=='GET')reject(405,'Method unavailable.');
  const {members} = await membershipIndex(env);
  const wallet = await refreshRewardHolds(env,initial,await memberPass(env, members, owner));
  if(action==='') {
    const code = readCookie(request, passCookie);
    const devicePass = !wallet && codePattern.test(code || '') && !otherOwner(members, owner, code) && !!await readPass(env, code);
    return json({...rewardView(wallet, true, env), devicePass});
  }
  if(action==='/code') {
    if(!wallet)reject(404,'No previous rewards record found.');
    return json({code:wallet.code.toUpperCase().match(/.{4}/g).join('-')});
  }
  reject(404,'Reward not found.');
}
