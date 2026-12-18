// ==UserScript==
// @name         ChatGPT Delete Chat Shortcut
// @namespace    nisc
// @version      2026.12.17-A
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

  window.addEventListener('keydown', async e => {
    const isDeleteKey = e.key === 'Delete' || (IS_MAC && e.key === 'Backspace');
    if (!isDeleteKey || !e[META] || !e.shiftKey || e.altKey) return;
    const chatId = location.pathname.match(/\/c\/([^/]+)\/?$/)?.[1];
    if ((!chatId && !location.search.includes('temporary-chat=true')) ||
        location.hash.startsWith('#settings')) return;

    const tgt = document.activeElement;
    // The floating composer can retain focus even when the chat is collapsed.
    if (['INPUT', 'TEXTAREA'].includes(tgt.tagName) ||
        (tgt.isContentEditable && !tgt.closest('[data-composer-markdown]'))) return;

    e.preventDefault();
    e.stopImmediatePropagation();
    if (deleting || e.repeat || document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"]')) return;
    deleting = true;
    const url = location.href;

    try {
      // Find the sidebar row for this exact conversation, including project chats.
      const rows = Array.from(document.querySelectorAll('[data-sidebar-archive-chatgpt-id]'));
      const row = rows.find(el => el.dataset.sidebarArchiveChatgptId === chatId && el.getClientRects().length);
      let trigger = row?.querySelector('button[aria-label="Chat actions"]');

      // The conversation title also opens its actions menu.
      if (!trigger && chatId) {
        const titleMenus = Array.from(document.querySelectorAll(
          '[data-app-shell-main-titlebar="true"] button[data-chat-title-menu="true"]'
        )).filter(button => button.getClientRects().length && !button.closest('[inert], [aria-hidden="true"]'));
        if (titleMenus.length === 1 && (!row || titleMenus[0].textContent.trim() === row.getAttribute('aria-label'))) {
          trigger = titleMenus[0];
        }
      }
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
    } finally {
      deleting = false;
    }
  }, true);

  // Auto-confirm chat deletion dialogs, including those opened by ChatGPT itself.
  const confirmed = new WeakSet();
  const confirmDeletion = () => {
    const dialogs = document.querySelectorAll('[role="dialog"]:not([aria-modal="false"]), [role="alertdialog"]');
    for (const dialog of dialogs) {
      if (dialog.dataset.state === 'closed' || !dialog.getClientRects().length) continue;
      const title = document.getElementById(dialog.getAttribute('aria-labelledby'));
      if (!/^delete chat\??$/i.test(title?.textContent.trim() || '')) continue;

      const button = findByText(dialog, 'button:not(:disabled):not([aria-disabled="true"])', /^delete(?: chat)?$/i);
      if (button && !confirmed.has(button)) {
        confirmed.add(button);
        button.click();
      }
    }
  };

  new MutationObserver(confirmDeletion).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['disabled', 'aria-disabled', 'data-state', 'aria-modal']
  });
  confirmDeletion();
})();
