import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// jsdom (the fake browser in tests) has no dialog.showModal() / close() yet.
// These stand-ins do the part the tests rely on: the open attribute and the close event.
HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
  this.removeAttribute('open');
  this.dispatchEvent(new Event('close'));
};

// jsdom doesn't scroll; the page calls window.scrollTo() after a page change, and the date
// picker scrolls its calendar into view.
window.scrollTo = () => {};
Element.prototype.scrollIntoView = () => {};

// After every test: remove what was rendered, anything saved in localStorage and any fake fetch.
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});
