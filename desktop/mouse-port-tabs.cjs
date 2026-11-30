'use strict';

// Internal Port tabs join the authoritative desktop bank like local documents.
// Only their placement is part of layout. Captures/grants/QR secrets never are.
function install({browser, port}) {
  const state = browser.state.bind(browser);
  const command = browser.command.bind(browser);
  const dispose = browser.dispose.bind(browser);
  let knownId = '', lastDescriptor = '', disposed = false, observerDetached = false;
  browser.state = () => {
    const current = state(), descriptor = port.descriptor();
    return descriptor ? {...current, tabs: [...current.tabs, descriptor]} : current;
  };
  const changed = () => {
    if (disposed || observerDetached) return;
    const descriptor = port.descriptor(), id = descriptor?.id || '';
    if (id && id !== knownId) browser.mouseAssignDesk?.(id);
    knownId = id;
    const next = JSON.stringify(descriptor);
    if (next === lastDescriptor) return;
    lastDescriptor = next;
    browser.emit();
  };
  port.on('change', changed);
  browser.command = async (action, args = {}) => {
    const descriptor = port.descriptor();
    if (!descriptor || args.id !== descriptor.id) return command(action, args);
    if (action === 'navigate') throw Error('Адрес сайта можно открыть в новой вкладке. Здесь находится Порт.');
    if (['back', 'forward', 'reload', 'mute'].includes(action)) return browser.state();
    if (action !== 'close') return command(action, args);
    port.closeSession();
    await browser.save();
    browser.emit();
    return browser.state();
  };
  browser.dispose = () => {
    if (disposed) return;
    disposed = true;
    port.removeListener('change', changed);
    port.dispose();
    dispose();
  };
  return {dispose: () => { observerDetached = true; port.removeListener('change', changed); }};
}

module.exports = {install};
