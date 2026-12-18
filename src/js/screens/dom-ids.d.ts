// Éléments présents dans le document avant l'exécution des scripts de la PWA.
// La propriété value des champs numériques convertit aussi en texte les nombres qu'on lui affecte.
interface NumericFormInput extends HTMLInputElement {
  get value(): string;
  set value(amount: string | number);
}

interface Document {
  getElementById(id: 'eh-price'): NumericFormInput;
  getElementById(id: 'acc-action-bg' | 'acc-action-del' | 'acc-action-obs' | 'acc-action-obs-lbl' | 'acc-action-order' | 'acc-action-rename'): HTMLDivElement;
  getElementById(id: 'acc-action-sheet' | 'acc-action-title' | 'acc-link-api' | 'acc-modal-bg' | 'acc-modal-close'): HTMLDivElement;
  getElementById(id: 'acc-modal-sheet' | 'acc-obs-tog' | 'bm-bg' | 'bm-sheet' | 'ca-bg' | 'ca-body'): HTMLDivElement;
  getElementById(id: 'ca-sheet' | 'cf-cap' | 'cf-dep-btn' | 'cf-edit-cancel' | 'cf-int-btn' | 'cf-list'): HTMLDivElement;
  getElementById(id: 'cf-modal-bg' | 'cf-modal-close' | 'cf-modal-sheet' | 'cf-title' | 'changelog-modal-bg' | 'changelog-modal-sheet'): HTMLDivElement;
  getElementById(id: 'confirm-bg' | 'confirm-msg' | 'confirm-sheet' | 'cr-bg' | 'cr-close' | 'cr-prev'): HTMLDivElement;
  getElementById(id: 'cr-sheet' | 'cr-title' | 'edit-holding-bg' | 'edit-holding-close' | 'edit-holding-sheet' | 'edit-tx-bg'): HTMLDivElement;
  getElementById(id: 'edit-tx-close' | 'edit-tx-sheet' | 'eh-manual-tog' | 'er-bg' | 'er-close' | 'er-cmp'): HTMLDivElement;
  getElementById(id: 'er-cmp-box' | 'er-ira-val-row' | 'er-mode-row' | 'er-out' | 'er-sheet' | 'er-title'): HTMLDivElement;
  getElementById(id: 'fx-modal-bg' | 'fx-modal-sheet' | 'im-bg' | 'im-close' | 'im-loans' | 'im-prev'): HTMLDivElement;
  getElementById(id: 'im-sheet' | 'im-title' | 'js-changelog-body' | 'js-changelog-close' | 'js-changelog-version' | 'js-fx-modal-body'): HTMLDivElement;
  getElementById(id: 'js-fx-modal-refresh' | 'ls-bg' | 'ls-close'): HTMLDivElement;
  getElementById(id: 'ls-key' | 'ls-list' | 'ls-sheet' | 'ls-status'): HTMLDivElement;
  getElementById(id: 'ls-title' | 'modal-bg' | 'modal-close' | 'modal-sheet' | 'oa-alert-bg' | 'oa-alert-close'): HTMLDivElement;
  getElementById(id: 'oa-alert-dir-btns' | 'oa-alert-plabel' | 'oa-alert-res' | 'oa-alert-sheet' | 'oa-exec-bg' | 'oa-exec-body'): HTMLDivElement;
  getElementById(id: 'oa-exec-sheet' | 'oa-order-bg' | 'oa-order-close' | 'oa-order-sheet' | 'oa-order-title' | 'oa-order-type-btns'): HTMLDivElement;
  getElementById(id: 'pos-ac-list' | 'pos-modal-bg' | 'pos-modal-close' | 'pos-modal-sheet' | 'rename-acc-bg' | 'rename-acc-close'): HTMLDivElement;
  getElementById(id: 'rename-acc-sheet' | 's-account' | 'sym-bg' | 'sym-close' | 'sym-list' | 'sym-manual-box'): HTMLDivElement;
  getElementById(id: 'sym-open' | 'sym-sheet' | 'sym-sub' | 'sym-title' | 'tp-bg' | 'tp-close'): HTMLDivElement;
  getElementById(id: 'tp-list' | 'tp-sheet' | 'wal-bg' | 'wal-close' | 'wal-err' | 'wal-evm-hint'): HTMLDivElement;
  getElementById(id: 'wal-name-row' | 'wal-sheet' | 'watch-ac-list' | 'watch-modal-bg' | 'watch-modal-close' | 'watch-modal-sheet'): HTMLDivElement;
  getElementById(id: 'acc-balance' | 'acc-bank' | 'acc-name' | 'acc-share' | 'acc-start' | 'acc-type-rate'): HTMLInputElement;
  getElementById(id: 'backup-file' | 'cf-amount' | 'cf-date' | 'cf-note' | 'cr-first' | 'cr-name'): HTMLInputElement;
  getElementById(id: 'cr-sign' | 'csv-file' | 'edit-tx-date' | 'edit-tx-price' | 'edit-tx-qty' | 'eh-country'): HTMLInputElement;
  getElementById(id: 'eh-name' | 'eh-ticker' | 'er-amount' | 'er-fees' | 'er-ira-val'): HTMLInputElement;
  getElementById(id: 'er-ret' | 'im-date' | 'im-growth' | 'im-name' | 'im-notary' | 'im-share'): HTMLInputElement;
  getElementById(id: 'modal-date' | 'modal-price' | 'modal-qty' | 'oa-alert-price' | 'oa-alert-q'): HTMLInputElement;
  getElementById(id: 'oa-order-limit' | 'oa-order-qty' | 'pos-country' | 'pos-date' | 'pos-name' | 'pos-pru'): HTMLInputElement;
  getElementById(id: 'pos-qty' | 'pos-ticker' | 'rename-acc-bank' | 'rename-acc-input' | 'rename-acc-share' | 'rename-acc-start'): HTMLInputElement;
  getElementById(id: 'rename-acc-type-rate' | 'sym-manual' | 'sym-q' | 'wal-addr' | 'wal-name' | 'watch-change'): HTMLInputElement;
  getElementById(id: 'watch-name' | 'watch-price' | 'watch-ticker'): HTMLInputElement;
  getElementById(id: 'acc-currency' | 'bm-select' | 'cf-ccy' | 'cr-kind' | 'eh-currency' | 'eh-sector'): HTMLSelectElement;
  getElementById(id: 'eh-type' | 'er-insbasis' | 'er-ira' | 'er-mode' | 'er-regime' | 'im-kind'): HTMLSelectElement;
  getElementById(id: 'oa-alert-tick' | 'oa-order-acc' | 'oa-order-hold' | 'pos-currency' | 'pos-sector' | 'pos-type'): HTMLSelectElement;
  getElementById(id: 'rename-acc-currency' | 'wal-chain'): HTMLSelectElement;
  getElementById(id: 'er-all' | 'im-notary-est' | 'modal-name'): HTMLSpanElement;
  getElementById(id: 'modal-ticker' | 'sym-manual-ccy'): HTMLSpanElement;
  getElementById(id: 'acc-submit' | 'bm-ok' | 'cf-submit' | 'confirm-cancel' | 'confirm-ok' | 'cr-save'): HTMLButtonElement;
  getElementById(id: 'edit-tx-submit' | 'eh-delete' | 'eh-submit' | 'im-loan-add' | 'im-save' | 'js-changelog-ok'): HTMLButtonElement;
  getElementById(id: 'ls-ok' | 'modal-submit' | 'oa-alert-go' | 'oa-alert-submit' | 'oa-order-submit' | 'pos-submit'): HTMLButtonElement;
  getElementById(id: 'rename-acc-submit' | 'sym-go' | 'sym-manual-ok' | 'wal-submit' | 'watch-submit'): HTMLButtonElement;
  getElementById(id: 'im-kind-main'): HTMLElement;
  // Comptes automatiques (fenêtre « Relier le compte », adresse publique, menu du compte)
  getElementById(id: 'acc-action-auto' | 'ls-err' | 'ls-fields' | 'ls-preview' | 'ls-pv-list' | 'ls-pv-sub'): HTMLDivElement;
  getElementById(id: 'ls-pv-total' | 'ls-pv-warn' | 'ls-transit' | 'wal-preview'): HTMLDivElement;
  getElementById(id: 'ls-steps'): HTMLOListElement;
  getElementById(id: 'ls-name'): HTMLInputElement;
  getElementById(id: 'ls-back' | 'ls-create' | 'ls-del' | 'ls-sync' | 'ls-unlink' | 'wal-back'): HTMLButtonElement;
}
