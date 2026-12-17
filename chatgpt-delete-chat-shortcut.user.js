// ==UserScript==
// @name         ChatGPT Delete Chat Shortcut
// @namespace    nisc
// @version      2026.12.16-A
// @description  Delete ChatGPT chat with only Cmd/Ctrl+Shift+Delete, auto-confirms popup
// @homepageURL  https://github.com/nisc/chatgpt-userscripts/
// @downloadURL  https://raw.githubusercontent.com/nisc/chatgpt-userscripts/main/chatgpt-delete-chat-shortcut.user.js
// @author       nisc
// @match        https://chatgpt.com/*
// @icon         https://chatgpt.com/favicon.ico
// @run-at       document-end
// @grant        none
// ==/UserScript==

(function() {
  'use strict';

  const IS_MAC = navigator.userAgentData?.platform === 'macOS' || /Mac/i.test(navigator.userAgent);
  const META = IS_MAC ? 'metaKey' : 'ctrlKey';
  let deleting = false;

  const findByText = (root, selector, regex) =>
    Array.from(root.querySelectorAll(selector)).find(el => regex.test(el.textContent.trim()));

  // Allow React time to render menus and confirmation dialogs.
  const waitFor = async (find, url) => {
    for (let i = 0; i < 40 && location.href === url; i++) {
      const element = find();
      if (element) return element;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  };

  document.addEventListener('keydown', async e => {
    const chatId = location.pathname.match(/\/c\/([^/]+)\/?$/)?.[1];
    if ((!chatId && !location.search.includes('temporary-chat=true')) ||
        location.hash.startsWith('#settings')) return;

    const tgt = document.activeElement;
    if (['INPUT', 'TEXTAREA'].includes(tgt.tagName) || tgt.isContentEditable) return;
    if (e.key !== 'Delete' || !e[META] || !e.shiftKey || e.altKey) return;

    e.preventDefault();
    if (deleting || e.repeat || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
    deleting = true;
    const url = location.href;

    try {
      // Find the sidebar row for this exact conversation, including project chats.
      const rows = Array.from(document.querySelectorAll('[data-sidebar-archive-chatgpt-id]'));
      const row = rows.find(el => el.dataset.sidebarArchiveChatgptId === chatId && el.getClientRects().length);
      const trigger = row?.querySelector('button[aria-label="Chat actions"]');
      let deleteAction;

      if (trigger) {
        if (trigger.getAttribute('aria-expanded') !== 'true') {
          // Radix dropdowns open on keyboard or pointerdown, not click alone.
          trigger.focus();
          trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        }
        deleteAction = await waitFor(() => {
          const menu = document.getElementById(trigger.getAttribute('aria-controls'));
          return menu && menu.getAttribute('role') === 'menu' && menu.dataset.state === 'open'
            ? findByText(menu, '[role="menuitem"]', /^delete(?: chat)?$/i)
            : undefined;
        }, url);
      } else {
        // Support the older layout with a direct Delete chat button.
        deleteAction = findByText(document, 'button', /^delete chat$/i);
      }

      if (!deleteAction || location.href !== url) {
        console.warn('[ChatGPT Delete] delete action not found');
        return;
      }
      deleteAction.click();

      const confirmBtn = await waitFor(() =>
        findByText(document, '[role="dialog"] button, [role="alertdialog"] button', /^delete$/i), url);
      if (confirmBtn && location.href === url) confirmBtn.click();
      else console.warn('[ChatGPT Delete] confirmation button not found');
    } finally {
      deleting = false;
    }
  });
})();
