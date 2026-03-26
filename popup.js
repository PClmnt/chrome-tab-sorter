const statusEl = document.getElementById("status");
const tabCountEl = document.querySelector(".tab-count");

function showStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.className = isError ? "status error" : "status";
  setTimeout(() => statusEl.classList.add("hidden"), 2500);
}

async function getTabs() {
  return chrome.tabs.query({ currentWindow: true });
}

function getDomain(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

// --- Tab count ---

async function updateTabCount() {
  const tabs = await getTabs();
  tabCountEl.textContent = `${tabs.length} tabs in this window`;
}
updateTabCount();

// --- Sort by domain ---

document.getElementById("sort-domain").addEventListener("click", async () => {
  const tabs = await getTabs();
  const unpinned = tabs.filter((t) => !t.pinned);
  const sorted = unpinned.sort((a, b) =>
    getDomain(a.url).localeCompare(getDomain(b.url))
  );
  await chrome.tabs.move(
    sorted.map((t) => t.id),
    { index: -1 }
  );
  showStatus(`Sorted ${sorted.length} tabs by domain`);
});

// --- Sort A-Z by title ---

document.getElementById("sort-title").addEventListener("click", async () => {
  const tabs = await getTabs();
  const unpinned = tabs.filter((t) => !t.pinned);
  const sorted = unpinned.sort((a, b) => a.title.localeCompare(b.title));
  await chrome.tabs.move(
    sorted.map((t) => t.id),
    { index: -1 }
  );
  showStatus(`Sorted ${sorted.length} tabs A → Z`);
});

// --- Group by domain ---

const GROUP_COLORS = [
  "blue",
  "red",
  "yellow",
  "green",
  "pink",
  "purple",
  "cyan",
  "orange",
  "grey",
];

document.getElementById("group-domain").addEventListener("click", async () => {
  const tabs = await getTabs();
  const domains = {};

  for (const tab of tabs) {
    if (tab.pinned) continue;
    const domain = getDomain(tab.url);
    (domains[domain] ??= []).push(tab.id);
  }

  // Sort domains so groups appear in alphabetical order
  const sortedDomains = Object.keys(domains).sort();

  // First, move tabs so same-domain tabs are adjacent
  const orderedIds = sortedDomains.flatMap((d) => domains[d]);
  await chrome.tabs.move(orderedIds, { index: -1 });

  // Group domains with 2+ tabs, leave singletons ungrouped
  let colorIndex = 0;
  let groupCount = 0;

  for (const domain of sortedDomains) {
    const tabIds = domains[domain];
    if (tabIds.length < 2) continue;

    const groupId = await chrome.tabs.group({ tabIds });
    // Shorten label: strip www. and common TLDs for readability
    const label = domain.replace(/^www\./, "");
    await chrome.tabGroups.update(groupId, {
      title: label,
      color: GROUP_COLORS[colorIndex % GROUP_COLORS.length],
      collapsed: false,
    });
    colorIndex++;
    groupCount++;
  }

  showStatus(`Created ${groupCount} groups`);
});

// --- Ungroup all ---

document.getElementById("ungroup-all").addEventListener("click", async () => {
  const tabs = await getTabs();
  const grouped = tabs.filter((t) => t.groupId !== -1);
  if (grouped.length === 0) {
    showStatus("No grouped tabs");
    return;
  }
  await chrome.tabs.ungroup(grouped.map((t) => t.id));
  showStatus(`Ungrouped ${grouped.length} tabs`);
});

// --- Close duplicates ---

document.getElementById("close-dupes").addEventListener("click", async () => {
  const tabs = await getTabs();
  const seen = new Set();
  const dupes = [];

  for (const tab of tabs) {
    if (tab.pinned) continue;
    // Normalize: strip trailing slash and fragment
    const key = tab.url.replace(/#.*$/, "").replace(/\/$/, "");
    if (seen.has(key)) {
      dupes.push(tab.id);
    } else {
      seen.add(key);
    }
  }

  if (dupes.length === 0) {
    showStatus("No duplicates found");
    return;
  }

  await chrome.tabs.remove(dupes);
  showStatus(`Closed ${dupes.length} duplicate${dupes.length > 1 ? "s" : ""}`);
  updateTabCount();
});
