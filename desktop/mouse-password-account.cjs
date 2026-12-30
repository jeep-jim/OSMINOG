'use strict';

// Only native account/profile code imports this bridge. Site renderers never
// receive an account password, credential, vault key or account bearer.
const path = require('node:path');
const {PasswordVault} = require('./mouse-password-vault.cjs');

function current(account, accountId, guard) {
  guard();
  if (!Number.isSafeInteger(accountId) || accountId < 1 || account.snapshot()?.accountId !== accountId) {
    throw Object.assign(Error('Войдите в свой Mouse ID перед настройкой сохранённых паролей.'), {code: 'MOUSE_PASSWORD_ACCOUNT'});
  }
}

async function initializeAccountVault({account, accountId, password, directory, safeStorage, vault: liveVault, acceptSession, isAllowed = () => true, report = () => {}}) {
  const guard = () => { if (!isAllowed()) throw Object.assign(Error('Действие отменено.'), {code: 'MOUSE_PASSWORD_CANCELLED'}); };
  current(account, accountId, guard);
  let accepted=false;
  const vault = liveVault || new PasswordVault({file: path.join(directory, 'mouse-credentials.enc'), namespace: directory, accountId, safeStorage,
    isAllowed: () => isAllowed() && account.snapshot()?.accountId === accountId});
  try {
    if (liveVault) vault.adoptAccountId(accountId);
    await vault.init(); current(account, accountId, guard);
    await vault.configureAccount({accountId, password}); current(account, accountId, guard);
    if(!liveVault && acceptSession)acceptSession(vault);
    accepted=true;
    return {configured: true, accountBound: true};
  } catch (error) {
    // A legacy password or a reset account password must never replace data.
    // Account sign-in itself can still succeed; the password panel provides
    // the explicit old-access migration in the selected, isolated profile.
    const reason = error?.code === 'MOUSE_PASSWORD_AUTH' ? 'previous-password' : 'unavailable';
    report('MOUSE_PASSWORD_ACCOUNT_SETUP_DEFERRED ' + reason);
    return {configured: false, accountBound: false, reason};
  } finally {
    // Retain only a successfully authenticated, scoped login session.
    if (!accepted || (!liveVault && !acceptSession)) {if (liveVault) vault.lock('account-ready'); else vault.dispose();}
    await vault.flush();
  }
}

async function bindAccountVault({vault, account, accountId, password, auth, guard = () => {}}) {
  current(account, accountId, guard);
  if (vault.state().accountId !== accountId || typeof password !== 'string') throw Error('Профиль паролей изменился.');
  if (auth !== undefined && (!auth || typeof auth !== 'object' || Array.isArray(auth)
    || Object.keys(auth).some(k => !['method', 'password', 'recoveryCode'].includes(k))
    || auth.method !== undefined && !['system', 'password', 'master'].includes(auth.method)
    || auth.method === 'system' && auth.password !== undefined
    || Object.hasOwn(auth, 'recoveryCode') && (typeof auth.recoveryCode !== 'string' || auth.method !== undefined || auth.password !== undefined))) throw Error('Некорректное подтверждение прежнего доступа.');
  await account.verifyPassword(password, {expectedAccountId: accountId, guard}); current(account, accountId, guard);
  const result = await vault.configureAccount({accountId, password, auth}); current(account, accountId, guard);
  return result;
}

module.exports = {initializeAccountVault, bindAccountVault};
