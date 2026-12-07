const MENU_ID = 'parent-collections-backfill';
const MENU_LABEL = '补齐已有文献的父分类';
const BATCH_SIZE = 50;

let observerID;
let enabled = false;
let pending = new Map();
let flushTimer;
let flushScheduled = false;
let backfillRunning = false;
let queue = Promise.resolve();

function startup({ id }) {
  Zotero.MenuManager.registerMenu({
    menuID: MENU_ID,
    pluginID: id,
    target: 'main/menubar/tools',
    menus: [{
      menuType: 'menuitem',
      onShowing(_event, { menuElem, setEnabled }) {
        menuElem.setAttribute('label', backfillRunning ? '正在补齐文献的父分类…' : MENU_LABEL);
        setEnabled(!backfillRunning);
      },
      onCommand(event) {
        void backfill(event.currentTarget.ownerGlobal);
      },
    }],
  });

  enabled = true;
  observerID = Zotero.Notifier.registerObserver({ notify }, ['collection-item'], MENU_ID);
}

async function shutdown() {
  enabled = false;
  Zotero.Notifier.unregisterObserver(observerID);
  // Zotero removes menu registrations for the plugin on shutdown.
  clearTimeout(flushTimer);
  pending.clear();
  await queue;
  flushScheduled = false;
}

function addCandidate(candidates, itemID, collectionID) {
  if (!candidates.has(itemID)) {
    candidates.set(itemID, new Set());
  }
  candidates.get(itemID).add(collectionID);
}

function notify(event, _type, ids) {
  if (event !== 'add') return;

  for (const id of ids) {
    const [collectionID, itemID] = String(id).split('-').map(Number);
    if (itemID && Zotero.Collections.get(collectionID)?.parentID) {
      addCandidate(pending, itemID, collectionID);
    }
  }
  scheduleFlush();
}

function enqueue(task) {
  const work = queue.then(task);
  queue = work.catch(error => Zotero.logError(error));
  return work;
}

function scheduleFlush() {
  if (!enabled || flushScheduled || !pending.size) return;

  // Return from the notifier before starting any writes to Zotero's database.
  flushScheduled = true;
  flushTimer = setTimeout(() => {
    void enqueue(async () => {
      const candidates = pending;
      pending = new Map();
      await addMissingParents(candidates);
    }).catch(() => {
      // enqueue already logged the error.
    }).finally(() => {
      flushScheduled = false;
      scheduleFlush();
    });
  }, 50);
}

function missingParents(item, sourceIDs) {
  const current = new Set(item.getCollections(true));
  const visited = new Set();
  const missing = [];

  for (const sourceID of sourceIDs) {
    // The source membership may have been removed since the event or scan.
    if (!current.has(sourceID)) continue;
    const source = Zotero.Collections.get(sourceID);
    if (!source || source.deleted || source.libraryID !== item.libraryID) continue;

    let parentID = source.parentID;
    while (parentID && !visited.has(parentID)) {
      const parent = Zotero.Collections.get(parentID);
      if (!parent || parent.deleted || parent.libraryID !== item.libraryID) break;

      visited.add(parentID);
      if (!current.has(parentID)) missing.push(parentID);
      parentID = parent.parentID;
    }
  }
  return missing;
}

async function addMissingParents(candidates) {
  const itemIDs = Array.from(candidates.keys());
  const result = { items: 0, memberships: 0 };

  for (let offset = 0; enabled && offset < itemIDs.length; offset += BATCH_SIZE) {
    const batch = itemIDs.slice(offset, offset + BATCH_SIZE);
    await Zotero.DB.executeTransaction(async () => {
      const items = await Zotero.Items.getAsync(batch);
      for (const item of items) {
        if (!enabled) break;
        if (item.deleted || !item.isTopLevelItem() || !item.isEditable()) continue;
        if (!(item.isRegularItem() || item.isAttachment())) continue;

        const parents = missingParents(item, candidates.get(item.id));
        if (!parents.length) continue;

        Zotero.DB.addCurrentCallback('rollback', () => item.reload(['primaryData', 'collections'], true));
        item.setCollections(item.getCollections(true).concat(parents));
        await item.save({ skipDateModifiedUpdate: true, skipSelect: true });
        result.items++;
        result.memberships += parents.length;
      }
    });
  }
  return result;
}

async function backfill(window) {
  if (!enabled || backfillRunning) return;

  backfillRunning = true;
  try {
    const result = await enqueue(async () => {
      if (!enabled) return;
      const candidates = new Map();
      for (const library of Zotero.Libraries.getAll()) {
        if (!library.editable || !['user', 'group'].includes(library.libraryType)) continue;

        for (const collection of Zotero.Collections.getByLibrary(library.libraryID, true)) {
          if (!collection.parentID) continue;
          for (const itemID of collection.getChildItems(true)) {
            addCandidate(candidates, itemID, collection.id);
          }
        }
      }
      return addMissingParents(candidates);
    });

    if (enabled) {
      const message = result.items
        ? `已为 ${result.items} 个条目补齐 ${result.memberships} 个父分类归属。`
        : '所有符合条件的条目都已包含在各级父分类中。';
      Services.prompt.alert(window, MENU_LABEL, message);
    }
  } catch {
    if (enabled) {
      Services.prompt.alert(window, MENU_LABEL, '补齐过程遇到错误。已完成的批次已保存，可以再次运行。');
    }
  } finally {
    backfillRunning = false;
  }
}
